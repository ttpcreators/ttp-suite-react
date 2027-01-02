// ============================================================================
// ig-inbox/index.ts : les messages privés (DM) du compte Instagram de TTP.
// ----------------------------------------------------------------------------
// Toutes les 5 heures (pg_cron), à chaque DM reçu (ig-webhook) ou bouton « Actualiser » :
//   1. lit les conversations récentes du compte TTP (API Messenger pour Instagram,
//      jeton de la Page liée) et leurs 20 derniers messages (limite Meta)
//      → ig_threads + ig_messages (recherche dans l'app) ;
//   2. note les emails donnés par l'interlocuteur (ig_threads.emails) ;
//   3. relie chaque conversation à la fiche contact qui porte le même @Instagram,
//      remplit l'email de la fiche s'il manque, et ajoute au journal de prospection
//      (contacts.touches) une touche par jour d'échange : canal Instagram.
// Le Radar à marques (page Sourcing) met de côté les marques déjà en conversation.
// { users: [id Instagram…] } : lecture ciblée de ces conversations seulement (appelé
// par ig-webhook à chaque nouveau message : marche aussi avant la validation Meta pour
// les comptes qui ont un rôle sur l'app, ce qui sert à la démo de l'App Review).
// Conservation : conversations et messages de plus de 3 ans supprimés (politique de
// confidentialité, ttpcreators.pro/confidentialite).
//
// À régler une fois : permissions instagram_manage_messages + pages_manage_metadata
// sur le jeton de l'utilisateur système, et dans l'app Instagram de TTP :
// Paramètres → Messages → Outils connectés → « Autoriser l'accès aux messages ».
// Photos, vidéos, vocaux, partages (messages sans texte) : lus à part (25 par passage, les
// plus récents d'abord, anciens compris), fichiers recopiés dans le bucket privé « ig-media »
// (25 Mo max) → ig_messages.media (SQL 2026-10-28-dm-instagram-medias.sql).
// Nouveau DM reçu (moins de 6 h, pas encore enregistré) : notification push à l'agence
// (réglage notifPrefs.dmReceivedPush, activé par défaut), une par conversation, un
// résumé au-delà de 3. Les messages envoyés depuis l'app (ig-send, id « sent:… ») sont
// remplacés par leur version Meta dès qu'elle est lue.
// { action: "backfill", pages?, recommencer? } : une tranche de l'import de TOUT
// l'historique (pages de 25 conversations, curseur gardé dans ig_sync_state.inbox_historique),
// voir _shared/igHistoriqueDb.ts ; aussi lancé par l'outil Claude importer_historique_instagram.
// AUTH : verify_jwt = false (config.toml) ; Bearer CRON_SECRET (cron) OU JWT agence.
// ============================================================================

import { CRON_SECRET, corsHeaders, getServiceClient, timingSafeEqualStr } from "../_shared/google.ts";
import { GRAPH, META_IG_ID, getJson, graphWhy, igUser, metaReady, ownAccount, pageAccess, postGraph, saveState, saveUsage, storePicture } from "../_shared/instagram.ts";
import { dmTouches, NO_TEXT, type DmMsg, type Touch } from "../_shared/inbox.ts";
import { extFor, mediaFromMessage, metaFileUrl, type DmMedia } from "../_shared/igMedia.ts";
import { emailsIn } from "../_shared/signals.ts";
import { loadNotifPrefs, pushReady, sendTo } from "../_shared/push.ts";
import { deepLinkUrl, makePayload, type PushPayload } from "../_shared/pushPayload.ts";
import { trancheHistorique } from "../_shared/igHistoriqueDb.ts";
import { couper, texteSur } from "../_shared/texteSur.ts";
import { ecrireParLots } from "../_shared/ecritureLot.ts";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

/** Lit TOUTES les lignes par pages de 1 000 (au-delà, Supabase coupe sans prévenir). */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<{ data: T[]; error: { message: string } | null }> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) return { data: out, error };
    const rows = (data as T[] | null) ?? [];
    out.push(...rows);
    if (rows.length < 1000) return { data: out, error: null };
  }
}

const PAGE_SIZE = 25; // conversations par demande (liste seule : rapide)
const MAX_PAGES = 6; // 150 conversations max par passage
const CATCH_UP_PAGES = 20; // rattrapage (conversations laissées au passage précédent) : 500 max
const MAX_CHAIN = 8; // rattrapage enchaîné tout seul : 8 passages de plus au maximum
const SELF = `${Deno.env.get("SUPABASE_URL") ?? ""}/functions/v1/ig-inbox`;
const MEDIA_PER_RUN = 25; // messages sans texte dont on lit les photos / vidéos par passage
const MEDIA_MAX_BYTES = 25 * 1024 * 1024;

/** Photos, vidéos et partages d'un message ; fichiers recopiés dans « ig-media ». null = Meta n'a pas répondu. */
async function readMedia(sb: SupabaseClient, token: string, id: string): Promise<DmMedia[] | null> {
  let m = await getJson(`${GRAPH}/${enc(id)}?fields=attachments,shares,story,sticker&access_token=${enc(token)}`, 15_000);
  // Un champ refusé par Meta : on retente avec les pièces jointes seules.
  if (m.error) m = await getJson(`${GRAPH}/${enc(id)}?fields=attachments&access_token=${enc(token)}`, 15_000);
  if (m.error) return null;
  const media = mediaFromMessage(m);
  for (const [i, it] of media.entries()) {
    if (!it.src || !metaFileUrl(it.src)) continue;
    try {
      const r = await fetch(it.src, { signal: AbortSignal.timeout(30_000) });
      const len = Number(r.headers.get("content-length") ?? 0);
      if (!r.ok || len > MEDIA_MAX_BYTES) continue;
      const bytes = new Uint8Array(await r.arrayBuffer());
      if (!bytes.length || bytes.length > MEDIA_MAX_BYTES) continue;
      const type = r.headers.get("content-type") ?? "application/octet-stream";
      const path = `${id.replace(/[^A-Za-z0-9_-]/g, "_").slice(-120)}/${i}.${extFor(type)}`;
      const up = await sb.storage.from("ig-media").upload(path, bytes, { upsert: true, contentType: type });
      if (!up.error) {
        it.path = path;
        delete it.src;
      }
    } catch {
      /* fichier non recopié : l'adresse Meta reste (elle peut expirer) */
    }
  }
  return media;
}
const PROFILES_PER_RUN = 20; // fiches (nom, photo, abonnés) lues par passage
const BUDGET_MS = 100_000; // au-delà, la suite au passage suivant (les fonctions sont coupées à 150 s)
const MSG_FIELDS = "id,created_time,from,to,message";

type GraphError = { code?: number; error_subcode?: number; message?: string };
type Person = { id?: string; username?: string; name?: string };
type Conv = { id: string; updated_time?: string; participants?: { data?: Person[] }; messages?: { data?: (Person & { created_time?: string; message?: string; from?: Person })[] } };
type ThreadRow = { id: string; username: string | null; contact_id: string | null; emails: string[] | null; picture: string | null; updated_at: string | null; hidden?: boolean };
type ContactRow = { id: string; instagram: string | null; email: string | null; touches: unknown; last_contacted: string | null };

async function caller(req: Request, sb: SupabaseClient): Promise<"cron" | "agency" | null> {
  const authz = req.headers.get("Authorization") ?? "";
  const bearer = authz.startsWith("Bearer ") ? authz.slice(7).trim() : "";
  if (!bearer) return null;
  if (CRON_SECRET && timingSafeEqualStr(bearer, CRON_SECRET)) return "cron";
  const { data, error } = await sb.auth.getUser(bearer);
  if (error || !data?.user) return null;
  const { data: prof } = await sb.from("profiles").select("role").eq("user_id", data.user.id).maybeSingle<{ role: string }>();
  return prof?.role === "agency" ? "agency" : null;
}

const enc = encodeURIComponent;

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("Origin"));
  const res = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return res({ error: "methode" }, 405);

  const sb = getServiceClient();
  const who = await caller(req, sb);
  if (!who) return res({ error: "non_autorise" }, 401);
  const probe = await sb.from("ig_threads").select("id").limit(1);
  if (probe.error) return res({ error: "migration_manquante" });
  if (!metaReady()) return res({ error: "meta_non_configure" });
  let body: { users?: unknown; chain?: unknown; action?: unknown; pages?: unknown; recommencer?: unknown } = {};
  try {
    body = (await req.json()) ?? {};
  } catch {
    body = {};
  }
  // Import de tout l'historique, par tranches reprenables (_shared/igHistoriqueDb.ts).
  if (body.action === "backfill") {
    const r = await trancheHistorique(sb, { pages: Number(body.pages) || undefined, recommencer: body.recommencer === true });
    return res({ ok: r.ok, why: r.why ?? null, etat: r.etat, tranche: r.tranche, texte: r.texte, quota: r.quota });
  }
  const targets = Array.isArray(body.users) ? [...new Set(body.users.map(String).filter((x) => /^\d{5,25}$/.test(x)))].slice(0, 10) : [];
  const stateKey = targets.length ? "inbox_direct" : "inbox";
  const chain = Math.max(0, Math.min(MAX_CHAIN, Number(body.chain) || 0));
  // En attente de la validation Meta : le cron ne réessaie qu'une fois par jour (le bouton, toujours).
  if (who === "cron" && !targets.length) {
    const { data: st } = await sb.from("ig_sync_state").select("data, at").eq("key", "inbox").maybeSingle<{ data: { why?: string }; at: string }>();
    if (st?.data?.why === "meta_validation" && Date.now() - Date.parse(st.at) < 24 * 3600e3) return res({ ok: false, skipped: "meta_validation" });
  }
  const t0 = Date.now();
  const fail = async (why: string, detail?: string) => {
    console.log("ig-inbox échec", why, detail ?? "");
    await saveState(sb, stateKey, { ok: false, why, detail: detail ?? null });
    return res({ error: why, detail, quota: await saveUsage(sb) });
  };

  // 1. Jeton de la Page liée au compte TTP, et le @ de TTP (pour savoir qui parle).
  const page = await pageAccess();
  if (!page.ok) return fail(page.why, page.detail);
  const me = await ownAccount(page.token);
  const meUser = me?.username ?? "";
  const isMe = (p?: Person) => !!p && (p.id === META_IG_ID || (!!meUser && (p.username ?? "").toLowerCase() === meUser));

  // Réception en direct (ig-webhook) : la Page doit avoir l'app installée. Une fois suffit.
  if (!targets.length) {
    const { data: st } = await sb.from("ig_sync_state").select("data").eq("key", "webhook").maybeSingle<{ data: { subscribed?: boolean } }>();
    if (!st?.data?.subscribed) {
      // Les messages Instagram arrivent par l'objet « Instagram » réglé dans le tableau de bord
      // Meta ; la Page n'a qu'à avoir l'app installée. Le champ Page « messages » est celui de
      // Messenger (autorisation pages_messaging, que l'app n'a pas) : on installe l'app avec un
      // champ Page sans bruit (« name », puis « feed » en secours), couverts par pages_manage_metadata.
      let sub: Record<string, unknown> = {};
      let used = "";
      for (const fields of ["name", "feed"]) {
        sub = await postGraph(`${page.pageId}/subscribed_apps`, { subscribed_fields: fields }, page.token);
        used = fields;
        if (!sub.error && sub.success) break;
      }
      await saveState(sb, "webhook", {
        subscribed: !sub.error && !!sub.success,
        fields: used,
        detail: sub.error ? (sub.error as GraphError).message ?? "erreur" : null,
      });
    }
  }

  // 2. Conversations récentes (liste seule, sans les messages : Meta met trop de temps
  //    à tout renvoyer d'un coup). On s'arrête dès qu'une page entière n'a rien de neuf.
  const { data: knownRaw, error: knownErr } = await readAll<ThreadRow>((a, b) => sb.from("ig_threads").select("id, username, contact_id, emails, picture, updated_at, hidden").order("id").range(a, b));
  // Lecture ratée : on s'arrête (sinon les emails déjà notés seraient remplacés par les seuls nouveaux).
  if (knownErr) return fail("reseau", `conversations connues illisibles : ${knownErr.message}`);
  const known = new Map(((knownRaw as ThreadRow[] | null) ?? []).map((t) => [t.id, t]));
  // Parcours complet de la liste (au lieu de s'arrêter à la 1re page sans nouveauté) :
  // bouton « Actualiser », passages enchaînés, ou conversations laissées au passage
  // précédent (« left »). Avant : 111 conversations sur 149 n'étaient jamais lues.
  const { data: prevInbox } = await sb.from("ig_sync_state").select("data").eq("key", "inbox").maybeSingle<{ data: { left?: number } }>();
  const catchUp = !targets.length && (who === "agency" || chain > 0 || Number(prevInbox?.data?.left) > 0);
  let url: string | null = targets.length ? null : `${GRAPH}/${page.pageId}/conversations?platform=instagram&limit=${PAGE_SIZE}&fields=${enc("id,updated_time,participants")}&access_token=${enc(page.token)}`;
  const todo: Conv[] = [];
  // Lecture ciblée : la conversation de chaque compte signalé par le webhook.
  for (const uid of targets) {
    const one = await getJson(`${GRAPH}/${page.pageId}/conversations?platform=instagram&user_id=${enc(uid)}&fields=${enc("id,updated_time,participants")}&access_token=${enc(page.token)}`, 20_000);
    if (one.error) {
      const e = one.error as GraphError;
      console.log("ig-inbox ciblé", uid, e.code, e.message);
      continue;
    }
    for (const conv of (one.data as Conv[] | undefined) ?? []) if (!todo.some((c) => c.id === conv.id)) todo.push(conv);
  }
  for (let n = 0; url && n < (catchUp ? CATCH_UP_PAGES : MAX_PAGES) && Date.now() - t0 < 40_000; n++) {
    const body = await getJson(url, 30_000);
    if (body.error) {
      const e = body.error as GraphError;
      // Code -2 « Timeout » (sous-code 2534084) : trop de conversations avec des comptes sans rôle
      // sur l'app → Meta exige l'accès avancé à instagram_manage_messages (App Review).
      const why = e.message === "reseau" ? "reseau" : e.code === -2 || e.error_subcode === 2534084 ? "meta_validation" : graphWhy(e).why;
      if (n === 0) return fail(why, `liste des conversations : ${e.message === "reseau" ? "pas de réponse de Meta en 30 s" : `${e.message ?? ""} (code ${e.code ?? "?"}${e.error_subcode ? `/${e.error_subcode}` : ""})`}`);
      break;
    }
    const list = (body.data as Conv[] | undefined) ?? [];
    let fresh = 0;
    for (const conv of list) {
      const prev = known.get(conv.id);
      if (prev?.updated_at && conv.updated_time && Date.parse(prev.updated_at) >= Date.parse(conv.updated_time)) continue;
      fresh++;
      todo.push(conv);
    }
    if (!fresh && !catchUp) break;
    url = ((body.paging as { next?: string } | undefined)?.next) ?? null;
  }

  //    Puis les 20 derniers messages de chaque conversation nouvelle ou modifiée, 3 à la
  //    fois, les plus récentes d'abord. Ce qui ne tient pas dans le temps : au passage suivant.
  const changed: { conv: Conv; other: Person; msgs: DmMsg[] }[] = [];
  let skipped = 0;
  const readOne = async (conv: Conv) => {
    const body = await getJson(`${GRAPH}/${conv.id}?fields=${enc(`messages.limit(20){${MSG_FIELDS}}`)}&access_token=${enc(page.token)}`, 25_000);
    if (body.error) {
      skipped++;
      return;
    }
    let raw = ((body.messages as Conv["messages"]) ?? {}).data ?? [];
    // Si Meta ne détaille pas les messages, on les lit un par un.
    if (raw.length && raw.every((m) => m.message === undefined && !m.from)) {
      const full = await Promise.all(raw.slice(0, 20).map((m) => getJson(`${GRAPH}/${m.id}?fields=${MSG_FIELDS}&access_token=${enc(page.token)}`)));
      raw = full.filter((m) => !m.error) as typeof raw;
    }
    const other = (conv.participants?.data ?? []).find((p) => !isMe(p)) ?? {};
    const msgs: DmMsg[] = raw
      .filter((m) => m.id && m.created_time)
      .map((m) => ({ id: String(m.id), at: new Date(String(m.created_time)).toISOString(), me: isMe(m.from), text: String(m.message ?? "").trim() || NO_TEXT }));
    changed.push({ conv, other, msgs });
  };
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      if (Date.now() - t0 > BUDGET_MS - 30_000) {
        skipped += todo.length - next;
        next = todo.length;
        return;
      }
      await readOne(todo[next++]);
    }
  };
  await Promise.all([worker(), worker(), worker()]);

  // 3. Enregistre conversations et messages.
  const now = new Date().toISOString();
  let saved = 0;
  let refus = 0; // conversations, messages et fiches contact refusés par la base (relevé du passage)
  // Nouveaux DM reçus (pour la notification) : messages de l'interlocuteur pas encore
  // enregistrés et récents (une première lecture d'anciennes conversations ne sonne pas).
  const incoming: { conv: string; who: string; text: string; count: number }[] = [];
  const fresh = Date.now() - 6 * 3600e3;
  for (const { conv, other, msgs } of changed) {
    const prev = known.get(conv.id);
    const username = igUser(other.username).toLowerCase() || prev?.username || null;
    const last = [...msgs].sort((a, b) => b.at.localeCompare(a.at))[0];
    const emails = [...new Set([...(prev?.emails ?? []), ...msgs.filter((m) => !m.me).flatMap((m) => emailsIn(m.text))])].slice(0, 10);
    // Conversation masquée qui reçoit un NOUVEAU message de l'interlocuteur : elle revient
    // dans « Toutes » (une marque qui relance ne doit pas rester cachée).
    const prevAt = prev?.updated_at ? Date.parse(prev.updated_at) : 0;
    const unhide = !!prev?.hidden && msgs.some((m) => !m.me && Date.parse(m.at) > prevAt);
    const row = {
      ...(unhide ? { hidden: false } : {}),
      id: conv.id, username, igsid: other.id ?? null,
      updated_at: conv.updated_time ? new Date(conv.updated_time).toISOString() : last?.at ?? now,
      last_text: last ? couper(last.text, 300) : null, last_from_me: last ? last.me : null,
      emails, synced_at: now,
    };
    // Messages déjà connus (avant l'enregistrement) : seuls les autres peuvent notifier.
    const theirs = msgs.filter((m) => !m.me && Date.parse(m.at) > fresh);
    const { data: seenRows } = theirs.length
      ? await sb.from("ig_messages").select("id").in("id", theirs.map((m) => m.id))
      : { data: [] };
    const seen = new Set(((seenRows as { id: string }[] | null) ?? []).map((r) => r.id));
    const { error } = await sb.from("ig_threads").upsert(row);
    if (error) {
      // Relue au passage suivant si son dernier message change ; l'id dit laquelle (pas son texte).
      refus++;
      console.warn("ig-inbox conversation refusée", conv.id, error.message);
      continue;
    }
    if (msgs.length) {
      // Les 20 messages en une requête ; refusée, elle est refaite message par message (_shared/ecritureLot.ts).
      const lignes = msgs.map((m) => ({ id: m.id, thread_id: conv.id, at: m.at, me: m.me, text: couper(m.text, 4000) }));
      const r = await ecrireParLots(lignes, lignes.length, (lot) => sb.from("ig_messages").upsert(lot));
      if (r.refusees.length) {
        refus += r.refusees.length;
        console.warn("ig-inbox messages refusés", conv.id, `${r.refusees.length}/${lignes.length}`, r.erreur);
      }
    }
    // Envoyés depuis l'app (ig-send) : la version Meta est là, on retire la copie provisoire.
    const mine = new Set(msgs.filter((m) => m.me).map((m) => m.text.trim()));
    if (mine.size) {
      const { data: pending } = await sb.from("ig_messages").select("id, text").eq("thread_id", conv.id).like("id", "sent:%");
      const done = ((pending as { id: string; text: string }[] | null) ?? []).filter((m) => mine.has(m.text.trim())).map((m) => m.id);
      if (done.length) await sb.from("ig_messages").delete().in("id", done);
    }
    const added = theirs.filter((m) => !seen.has(m.id)).sort((a, b) => a.at.localeCompare(b.at));
    if (added.length && !(prev?.hidden && !unhide)) {
      incoming.push({ conv: conv.id, who: username ? `@${username}` : "Instagram", text: added[added.length - 1].text, count: added.length });
    }
    known.set(conv.id, { id: conv.id, username, contact_id: prev?.contact_id ?? null, emails, picture: prev?.picture ?? null, updated_at: row.updated_at, hidden: unhide ? false : prev?.hidden });
    saved++;
  }

  // 4. Fiche de l'interlocuteur (nom, photo, abonnés) pour les nouvelles conversations.
  const noPic = changed.filter(({ conv, other }) => other.id && !known.get(conv.id)?.picture).slice(0, PROFILES_PER_RUN);
  await Promise.all(noPic.map(async ({ conv, other }) => {
    const p = await getJson(`${GRAPH}/${other.id}?fields=name,username,profile_pic,follower_count&access_token=${enc(page.token)}`);
    if (p.error) return;
    const user = igUser(String(p.username ?? "")).toLowerCase() || known.get(conv.id)?.username || "";
    const pic = user && p.profile_pic ? await storePicture(sb, user, String(p.profile_pic)) : { url: null };
    const patch: Record<string, unknown> = { name: p.name ? texteSur(String(p.name)) : null, followers: typeof p.follower_count === "number" ? p.follower_count : null };
    if (user) patch.username = user;
    if (pic.url) patch.picture = pic.url;
    await sb.from("ig_threads").update(patch).eq("id", conv.id);
  }));

  // 4 bis. Photos, vidéos et partages des messages sans texte (nouveaux et anciens).
  let mediaMore = false; // il en reste : le passage suivant continue
  if (Date.now() - t0 < BUDGET_MS - 25_000) {
    const { data: noText, error: ntErr } = await sb.from("ig_messages").select("id").eq("text", NO_TEXT).is("media", null)
      .not("id", "like", "sent:%").order("at", { ascending: false }).limit(MEDIA_PER_RUN);
    if (!ntErr) {
      mediaMore = ((noText as unknown[] | null) ?? []).length === MEDIA_PER_RUN;
      for (const { id } of (noText as { id: string }[] | null) ?? []) {
        if (Date.now() - t0 > BUDGET_MS - 15_000) break;
        const media = await readMedia(sb, page.token, id);
        // Rien chez Meta (ou message supprimé) : liste vide, pour ne pas le relire sans fin.
        await sb.from("ig_messages").update({ media: media ?? [] }).eq("id", id);
      }
    }
  }

  // 5. Fiches contact : même @Instagram → conversation reliée, email, journal de prospection.
  const { data: contacts, error: ctErr } = await readAll<ContactRow>((a, b) => sb.from("contacts").select("id, instagram, email, touches, last_contacted").not("instagram", "is", null).order("id").range(a, b));
  const byHandle = new Map<string, ContactRow>();
  for (const c of contacts) {
    const u = igUser(c.instagram).toLowerCase();
    if (u && !byHandle.has(u)) byHandle.set(u, c);
  }
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const { data: allThreads, error: allErr } = await readAll<ThreadRow>((a, b) => sb.from("ig_threads").select("id, username, contact_id, emails, picture, updated_at").order("id").range(a, b));
  // Carnet ou conversations illisibles : rien n'est rapproché (le prochain passage complet le fera), mais les
  // messages reçus gardent leur notification, qui ne part qu'une fois.
  const illisible = ctErr ?? allErr;
  if (illisible) console.error("ig-inbox fiches non rapprochées", illisible.message);
  // Message reçu en direct (webhook) : seules les conversations lues à l'instant sont
  // rapprochées des fiches (pas tout le carnet à chaque DM : moins d'écritures croisées).
  const scope = targets.length ? new Set(changed.map(({ conv }) => conv.id)) : null;
  const pairs: { t: ThreadRow; c: ContactRow }[] = [];
  for (const t of illisible ? [] : ((allThreads as ThreadRow[] | null) ?? [])) {
    if (scope && !scope.has(t.id)) continue;
    const c = (t.contact_id && byId.get(t.contact_id)) || (t.username ? byHandle.get(t.username) : undefined);
    if (c) pairs.push({ t, c });
  }
  let linked = 0;
  let touchesAdded = 0;
  let emailsAdded = 0;
  for (let i = 0; i < pairs.length; i += 50) {
    const chunk = pairs.slice(i, i + 50);
    // Lu par pages : 50 conversations peuvent dépasser 1 000 messages, et la coupure
    // silencieuse retirait les PLUS RÉCENTS (tri par date) du suivi des contacts.
    const { data: msgRaw, error: msgErr } = await readAll<DmMsg & { thread_id: string }>((a, b) =>
      sb.from("ig_messages").select("id, thread_id, at, me, text").in("thread_id", chunk.map((p) => p.t.id)).order("at").order("id").range(a, b));
    if (msgErr) continue; // ce lot sera repris au prochain passage
    const msgsOf = new Map<string, DmMsg[]>();
    for (const m of (msgRaw as (DmMsg & { thread_id: string })[] | null) ?? []) {
      const l = msgsOf.get(m.thread_id) ?? [];
      l.push(m);
      msgsOf.set(m.thread_id, l);
    }
    for (const { t, c } of chunk) {
      if (!t.contact_id) {
        const { error } = await sb.from("ig_threads").update({ contact_id: c.id }).eq("id", t.id);
        if (!error) linked++;
      }
      const existing: Touch[] = Array.isArray(c.touches) ? (c.touches as Touch[]) : [];
      const add = dmTouches(t.id, msgsOf.get(t.id) ?? [], existing, c.last_contacted);
      const patch: Record<string, unknown> = {};
      if (add.length) {
        const next = [...add.reverse(), ...existing];
        patch.touches = next;
        const newest = Math.max(...add.map((x) => Date.parse(x.date)));
        if (!c.last_contacted || newest > Date.parse(c.last_contacted)) patch.last_contacted = new Date(newest).toISOString();
      }
      if (!c.email?.trim() && t.emails?.length) patch.email = t.emails[0];
      if (!Object.keys(patch).length) continue;
      const { error } = await sb.from("contacts").update(patch).eq("id", c.id);
      if (error) {
        refus++;
        console.warn("ig-inbox fiche contact refusée", c.id, error.message);
        continue;
      }
      if (patch.touches) {
        c.touches = patch.touches;
        touchesAdded += add.length;
      }
      if (patch.last_contacted) c.last_contacted = patch.last_contacted as string;
      if (patch.email) {
        c.email = patch.email as string;
        emailsAdded++;
      }
    }
  }

  // 6. Conservation : rien au-delà de 3 ans après le dernier échange.
  if (!targets.length) {
    const limit = new Date(Date.now() - 3 * 365 * 86400000).toISOString();
    await sb.from("ig_threads").delete().lt("updated_at", limit);
    await sb.from("ig_messages").delete().lt("at", limit);
  }

  // 7. Notification : un push par conversation (3 max), sinon un résumé.
  let notified = 0;
  if (incoming.length && pushReady()) {
    const prefs = await loadNotifPrefs(sb).catch(() => ({} as Record<string, boolean | undefined>));
    if (prefs.dmReceivedPush !== false) {
      // Un DM : sa conversation ; le résumé : la liste.
      const url = (conv?: string) => deepLinkUrl({ open: "view", view: "messages", ...(conv ? { item: conv } : {}) });
      const payloads: PushPayload[] = incoming.length <= 3
        ? incoming.map((d) => makePayload({
          kind: "dm", title: `DM Instagram · ${d.who}`, body: d.text === NO_TEXT ? "Nouveau message (photo, vidéo ou réaction)" : d.text,
          url: url(d.conv), tag: `dm-${d.conv.slice(-40)}`, count: d.count,
        }))
        : [makePayload({
          kind: "dm", title: `${incoming.length} nouveaux DM Instagram`,
          body: incoming.slice(0, 4).map((d) => d.who).join(", ") + (incoming.length > 4 ? "…" : ""), url: url(), tag: "dm-resume",
        })];
      await sendTo(sb, { agency: true }, payloads).catch((e) => console.log("ig-inbox push", (e as Error).message));
      notified = incoming.length;
    }
  }

  const out = { ok: true, threads: changed.length, left: skipped, saved, linked, touches: touchesAdded, emails: emailsAdded, notified, refus, me: meUser || null, ms: Date.now() - t0 };
  await saveState(sb, stateKey, out);
  console.log("ig-inbox", JSON.stringify(out));
  // Il en reste : le passage suivant est lancé tout de suite, en arrière-plan (8 au plus).
  if (!targets.length && (skipped > 0 || mediaMore) && chain < MAX_CHAIN && CRON_SECRET && SELF.startsWith("http")) {
    const next = fetch(SELF, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify({ chain: chain + 1 }),
    }).catch((e) => console.log("ig-inbox relance", (e as Error).message));
    const rt = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
    if (rt?.waitUntil) rt.waitUntil(next);
  }
  return res({ ...out, quota: await saveUsage(sb) });
});
