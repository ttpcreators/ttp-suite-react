// ============================================================================
// ig-callback/index.ts : connexion Instagram d'une créatrice, départ par lien et retour.
// ----------------------------------------------------------------------------
// 1. Départ par LIEN (envoyé par WhatsApp, préparé par l'agence ou Alfred) :
//    GET ?lien=<jeton signé, 7 jours, une créatrice> → vérifié (signature, date,
//    créatrice encore au roster) → 302 vers la page d'accord d'Instagram, avec un
//    state signé. Sans compte TTP, sans cookie ni localStorage.
// 2. Retour d'Instagram : GET ?code=…&state=<signé> (ou ?error=… si refus).
//    a. verifyState(state) → { origin, sub = id de la créatrice, via }. Temps accepté
//       depuis le départ : 30 min, lien ou app (_shared/igRetour.ts). Le LIEN, lui, vaut
//       7 jours (LIEN_IG_TTL_MS) : un state expiré donne un « Réessayer » qui repart du lien.
//    b. code → jeton + compte (id, @ ; un compte personnel est refusé ; plusieurs comptes
//       partagés : celui du @ de sa fiche). Connexion unifiée (IG_CONFIG_ID posé) ou
//       ancienne connexion Instagram : voir _shared/instagram-login.ts.
//       Même code reçu DEUX FOIS (préchargement du navigateur, double redirection de
//       Meta ; relevé le 30/11/2026) : Meta n'accepte le code qu'une fois, l'appel refusé
//       ne note rien et attend le résultat de l'autre pour finir sur la même page
//       (attendreAutreAppel, règles issueDoublon dans _shared/igRetour.ts).
//    c. Jeton rangé dans ig_accounts (jamais lisible depuis l'app) ; creators.ig.link
//       = { username, at, expires } pour l'affichage « Instagram connecté ».
//    d. Première synchro de ses chiffres (ig-sync, en arrière-plan).
//    e. Ligne « ok » de ig_connexions : message « (fb_user_id <id>) » (connexion unifiée),
//       lu par ig-deauth et ig-data-deletion (_shared/igSuppressionDb.ts).
// 3. CHAQUE tentative, réussie ou non, est notée dans ig_connexions (date, créatrice,
//    étape, raison, message brut de Meta) et l'agence (fondateurs) reçoit un push avec
//    la raison ET ce qu'elle doit faire (actionAgence : ajouter son @ comme testeur…).
//    Un lien expiré (signature bonne) est noté au nom de la créatrice : l'agence sait
//    à qui renvoyer un lien.
//    Après 2 essais ratés en 24 h : en plus, une tâche interne « Aider <prénom> à
//    connecter Instagram » (une seule ouverte), cochée toute seule à la réussite.
// 4. Sortie : page statique app.ttpcreators.pro/instagram-relie/ pour un départ par lien
//    ET depuis l'espace créateur (avec app=1 : bouton « Revenir à mon espace ») : elle
//    marche sans session, donc aussi quand le retour s'ouvre dans un autre navigateur que
//    celui du départ (app installée sur l'écran d'accueil de l'iPhone, navigateur intégré).
//    Depuis la fiche (agence) → 302 <origin>?instagram=connected | error&raison=<code>.
//    Aucune page HTML servie ici : Supabase les affiche en texte brut.
//
// AUTH : verify_jwt = false (redirections du navigateur, sans JWT) ; l'authenticité
// tient au state signé (retour) et au jeton signé (lien).
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { CRON_SECRET, getServiceClient, waitUntil } from "../_shared/google.ts";
import { genNonce, signState, type StatePayload, verifyState } from "../_shared/state.ts";
import { authorizeUrl, exchangeCode, loginReady, SCOPES } from "../_shared/instagram-login.ts";
import { actionAgence, codeDejaUtilise, type EssaiIg, type Etape, handleIg, LIEN_IG_TTL_MS, lireLien, messageBrut, PAGE_FIN_IG, type Raison, RAISON_AGENCE, raisonEchec, signerLien } from "../_shared/igConnexion.ts";
import { aideFaite, DOUBLON_ATTENTE_MS, DOUBLON_FENETRE_MS, DOUBLON_PAS_MS, type EssaiDoublon, fautAide, FENETRE_AIDE_MS, issueDoublon, type IssueDoublon, ligneAide, messageExpire, ratesRecents, stateExpire, titreAide } from "../_shared/igRetour.ts";
import { noteFbUserId } from "../_shared/igSuppression.ts";
import { sendTo } from "../_shared/push.ts";
import { creatorFicheUrl, makePayload } from "../_shared/pushPayload.ts";

const SECRET = () => Deno.env.get("STATE_SIGNING_SECRET") ?? "";

/** Adresse de retour autorisée (APP_ALLOWED_ORIGINS) + paramètres ; null sinon. */
function retour(rawOrigin: string, params: Record<string, string>): string | null {
  const allowed = (Deno.env.get("APP_ALLOWED_ORIGINS") ?? "").split(",").map((o) => o.trim()).filter(Boolean);
  try {
    const u = new URL(rawOrigin);
    if (!allowed.includes(u.origin)) return null;
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    return u.toString();
  } catch {
    return null;
  }
}
/** Page de fin statique (lien, ou retour illisible). */
const pageFin = (params: Record<string, string>) => Response.redirect(`${PAGE_FIN_IG}?${new URLSearchParams(params)}`, 302);

type Essai = { creatorId: string | null; via: string; etape: Etape; ok: boolean; message?: string; username?: string; accountType?: string };
type Fiche = { name: string; instagram: string | null; handle: string | null; platform: string | null; ig: Record<string, unknown> | null };

/** Fiche du créateur (nom, @ connus) ; null si absente. */
async function lireFiche(sb: SupabaseClient, creatorId: string): Promise<Fiche | null> {
  const { data } = await sb.from("creators").select("name, instagram, handle, platform, ig").eq("id", creatorId).maybeSingle<Fiche>();
  return data ?? null;
}
/** Les @ Instagram connus d'une fiche (relevé ig-sync, colonne instagram, @ principal si Instagram). */
function handlesFiche(f: Fiche | null): string[] {
  if (!f) return [];
  const p = (f.platform ?? "").toLowerCase();
  const link = (f.ig?.link ?? null) as { username?: string } | null;
  return [f.ig?.username, link?.username, f.instagram, !p || p.includes("insta") ? f.handle : null].map(handleIg).filter(Boolean);
}

/** Note la tentative (ig_connexions + journal de la fonction) et prévient l'agence. */
async function noter(sb: SupabaseClient, e: Essai): Promise<Raison | null> {
  const raison = e.ok ? null : raisonEchec(e.etape, e.message ?? "");
  const message = e.message ? messageBrut(e.message) : null;
  console[e.ok ? "log" : "error"]("ig-callback", JSON.stringify({ creator: e.creatorId, via: e.via, etape: e.etape, raison, message }));
  const { error } = await sb.from("ig_connexions").insert({
    creator_id: e.creatorId, via: e.via, etape: e.etape, ok: e.ok, raison, message,
    ig_username: e.username || null, account_type: e.accountType || null,
  });
  if (error) console.error("ig-callback ig_connexions", error.message); // SQL pas encore passé : on continue
  if (e.creatorId) {
    const fiche = await lireFiche(sb, e.creatorId).catch(() => null);
    const handle = e.username || handlesFiche(fiche)[0] || "";
    waitUntil(prevenir(sb, e.creatorId, fiche?.name, raison, handle, e.ok ? e.username : undefined, message));
    waitUntil(suivreAide(sb, e.creatorId, fiche?.name, e.ok, raison, handle));
  }
  return raison;
}

/**
 * Même code reçu deux fois : attend le résultat de l'autre appel (ig_connexions, ou
 * ig_accounts s'il a réussi), 10 s au plus. null : rien trouvé, l'échec est noté comme avant.
 */
async function attendreAutreAppel(sb: SupabaseClient, creatorId: string, debut: number): Promise<IssueDoublon> {
  const depuis = new Date(debut - DOUBLON_FENETRE_MS).toISOString();
  while (true) {
    const [{ data: essais }, { data: compte }] = await Promise.all([
      sb.from("ig_connexions").select("at, ok, etape, raison, message, ig_username").eq("creator_id", creatorId).gte("at", depuis).order("at", { ascending: false }).limit(10),
      sb.from("ig_accounts").select("username, connected_at").eq("creator_id", creatorId).gte("connected_at", depuis).maybeSingle<{ username: string | null; connected_at: string }>(),
    ]);
    const liste: EssaiDoublon[] = [...((essais as EssaiDoublon[] | null) ?? [])];
    if (compte?.connected_at) liste.push({ at: compte.connected_at, ok: true, etape: "ok", ig_username: compte.username });
    liste.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const issue = issueDoublon(liste, debut);
    if (issue || Date.now() - debut > DOUBLON_ATTENTE_MS) return issue;
    await new Promise((r) => setTimeout(r, DOUBLON_PAS_MS));
  }
}

/**
 * Tâche interne « Aider <prénom> à connecter Instagram » (règles : _shared/igRetour.ts) :
 * créée après 2 essais ratés en 24 h, en plus du push ; une seule ouverte par créateur ;
 * cochée toute seule quand la connexion réussit. Ne bloque jamais le retour.
 */
async function suivreAide(sb: SupabaseClient, creatorId: string, name: string | undefined, ok: boolean, raison: Raison | null, handle: string) {
  try {
    const nom = (name ?? "").trim();
    if (!nom) return;
    const { data: ouvertes, error } = await sb.from("todos").select("id, descr").eq("text", titreAide(nom)).eq("creator", nom).eq("done", false).limit(1);
    if (error) return console.error("ig-callback tâche d'aide", error.message);
    const ouverte = ((ouvertes as { id: string; descr: string | null }[] | null) ?? [])[0];
    const now = new Date();
    if (ok) {
      if (!ouverte) return;
      const { error: e } = await sb.from("todos").update(aideFaite(ouverte.descr, now)).eq("id", ouverte.id).eq("done", false);
      if (e) console.error("ig-callback tâche d'aide faite", e.message);
      return;
    }
    if (ouverte) return;
    const { data: essais } = await sb.from("ig_connexions").select("at, ok")
      .eq("creator_id", creatorId).gte("at", new Date(now.getTime() - FENETRE_AIDE_MS).toISOString())
      .order("at", { ascending: false }).limit(20);
    const liste = (essais as EssaiIg[] | null) ?? [];
    if (!fautAide(liste, now.getTime())) return;
    const { error: e2 } = await sb.from("todos").insert(ligneAide({ nom, rates: ratesRecents(liste, now.getTime()), now, raison, handle }));
    if (e2) console.error("ig-callback tâche d'aide", e2.message);
  } catch (err) {
    console.error("ig-callback tâche d'aide", (err as Error).message);
  }
}

/** Push aux fondateurs : connexion ratée (la raison et quoi faire) ou réussie. */
async function prevenir(sb: SupabaseClient, creatorId: string, name: string | undefined, raison: Raison | null, handle: string, username?: string, message?: string | null) {
  try {
    const nom = name || "Une créatrice";
    await sendTo(sb, { agency: true, audience: "founders" }, makePayload({
      title: raison ? "Instagram : connexion ratée" : "Instagram connecté",
      body: raison ? `${nom} · ${RAISON_AGENCE[raison]}. À faire : ${actionAgence(raison, handle, message)}.` : `${nom}${username ? ` · @${username}` : ""}`,
      url: creatorFicheUrl(creatorId) ?? "/",
      tag: `ig-connexion-${creatorId}`,
      kind: raison ? "error" : "creator-activity",
    }));
  } catch (err) {
    console.error("ig-callback push", (err as Error).message);
  }
}

/** Départ par lien : vérifie le jeton, puis envoie vers la page d'accord d'Instagram. */
async function depuisLien(sb: SupabaseClient, jeton: string): Promise<Response> {
  const l = await lireLien(SECRET(), jeton);
  if (!l.ok) {
    // Lien expiré mais bien signé : on sait pour qui. Noté à son nom, l'agence reçoit le
    // push « envoie-lui un nouveau lien » (la créatrice n'a rien d'autre à faire).
    const { data: c } = l.raison === "expire" && l.creatorId
      ? await sb.from("creators").select("id").eq("id", l.creatorId).maybeSingle<{ id: string }>()
      : { data: null };
    await noter(sb, { creatorId: c?.id ?? null, via: "lien", etape: "lien", ok: false, message: `lien ${l.raison}${l.creatorId && !c ? ` (créatrice ${l.creatorId})` : ""}` });
    return pageFin({ statut: "erreur", raison: "lien_invalide" });
  }
  const { data: c } = await sb.from("creators").select("id, status").eq("id", l.creatorId).maybeSingle<{ id: string; status: string | null }>();
  if (!c || (c.status ?? "").toLowerCase() === "inactif") {
    await noter(sb, { creatorId: null, via: "lien", etape: "lien", ok: false, message: `créatrice absente ou inactive (${l.creatorId})` });
    return pageFin({ statut: "erreur", raison: "lien_invalide" });
  }
  if (!loginReady()) {
    await noter(sb, { creatorId: c.id, via: "lien", etape: "configuration", ok: false, message: "secrets de connexion Instagram absents (IG_REDIRECT_URI, IG_CONFIG_ID + META_APP_SECRET ou IG_APP_ID + IG_APP_SECRET)" });
    return pageFin({ statut: "erreur", raison: "agence" });
  }
  // La date du lien voyage dans le state : un « Réessayer » garde la même fin de validité.
  const state = await signState({ origin: PAGE_FIN_IG, nonce: genNonce(), sub: c.id, via: `lien:${l.iat}` });
  return Response.redirect(authorizeUrl(state), 302);
}

/**
 * State du retour : valide, expiré (signature bonne, temps dépassé) ou illisible.
 * Signature et forme d'abord, sans limite de temps ; puis le temps (30 min, _shared/igRetour.ts).
 */
async function lireState(raw: string): Promise<{ payload: StatePayload; expire: boolean } | null> {
  try {
    const payload = await verifyState(raw, Number.POSITIVE_INFINITY);
    return { payload, expire: stateExpire(payload) };
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  const debut = Date.now();
  const url = new URL(req.url);
  const sb = getServiceClient();
  const lien = url.searchParams.get("lien");
  if (lien !== null) return await depuisLien(sb, lien);

  const st = await lireState(url.searchParams.get("state") ?? "");
  // Seuls les jetons émis pour Instagram (ig-connect ou un lien) sont acceptés ici.
  const viaOk = (v?: string) => v === "espace" || v === "agence" || v === "lien" || /^lien:\d+$/.test(v ?? "");
  if (!st?.payload.sub || !viaOk(st.payload.via)) {
    await noter(sb, { creatorId: null, via: "inconnu", etape: "etat", ok: false, message: "state absent ou signature invalide" });
    return pageFin({ statut: "erreur", raison: "expire" });
  }
  const { payload } = st;
  const creatorId = payload.sub!;
  const viaLien = payload.via === "lien" || payload.via!.startsWith("lien:");
  const via = viaLien ? "lien" : payload.via!;
  // Date du lien d'origine (absente des anciens jetons : pas de lien neuf pour eux).
  const lienIat = viaLien ? Number(payload.via!.split(":")[1]) || null : null;

  // Sortie : page de fin (lien, espace créateur) ou retour dans l'app (fiche, agence).
  const sortie = async (r: { ok: true; username: string } | { ok: false; raison: Raison }): Promise<Response> => {
    const compte: Record<string, string> = r.ok && handleIg(r.username) ? { compte: handleIg(r.username) } : {};
    if (viaLien) {
      if (r.ok) return pageFin({ statut: "ok", ...compte });
      // « Réessayer » sur la page de fin : un lien neuf pour la même créatrice.
      // Il garde la date du lien de départ : refuser chez Instagram ne prolonge jamais le lien.
      // Lien de départ lui-même expiré : pas de « Réessayer » qui mènerait à « lien expiré ».
      const lienVivant = !!lienIat && Date.now() - lienIat < LIEN_IG_TTL_MS;
      const neuf = r.raison === "lien_invalide" || !lienVivant ? null : await signerLien(SECRET(), creatorId, lienIat!).catch(() => null);
      return pageFin({ statut: "erreur", raison: r.raison, ...(neuf ? { r: neuf } : {}) });
    }
    if (via === "espace") return pageFin(r.ok ? { statut: "ok", app: "1", ...compte } : { statut: "erreur", raison: r.raison, app: "1" });
    const to = retour(payload.origin, r.ok ? { instagram: "connected" } : { instagram: "error", raison: r.raison });
    return to ? Response.redirect(to, 302) : pageFin(r.ok ? { statut: "ok" } : { statut: "erreur", raison: r.raison });
  };
  const echec = async (etape: Etape, message: string, extra: Partial<Essai> = {}) =>
    sortie({ ok: false, raison: (await noter(sb, { creatorId, via, etape, ok: false, message, ...extra })) ?? "agence" });

  if (st.expire) return echec("etat", messageExpire(payload.via));

  const code = url.searchParams.get("code");
  if (!code) {
    // Refus de la créatrice, compte pas pro, ou erreur d'Instagram.
    const detail = ["error", "error_reason", "error_description"].map((k) => url.searchParams.get(k)).filter(Boolean).join(" · ");
    return echec("autorisation", detail || "retour sans code");
  }
  if (!loginReady()) return echec("configuration", "secrets de connexion Instagram absents (IG_REDIRECT_URI, IG_CONFIG_ID + META_APP_SECRET ou IG_APP_ID + IG_APP_SECRET)");

  const fiche = await lireFiche(sb, creatorId).catch(() => null);
  const r = await exchangeCode(code.replace(/#_$/, ""), handlesFiche(fiche));
  if (!r.ok && r.etape === "echange" && codeDejaUtilise(r.message)) {
    // Même retour reçu deux fois : l'autre appel a le code. Rien de noté ici (ni faux
    // échec, ni push), même page de fin que lui.
    const autre = await attendreAutreAppel(sb, creatorId, debut);
    if (autre) {
      console.log("ig-callback", JSON.stringify({ creator: creatorId, via, doublon: autre.ok ? "ok" : autre.raison }));
      return sortie(autre);
    }
  }
  if (!r.ok) return echec(r.etape, r.message, { username: r.username, accountType: r.accountType });

  const now = new Date();
  // Connexion unifiée avec un jeton sans fin (configuration « Jamais ») : pas de date.
  const expires = r.expiresIn ? new Date(now.getTime() + r.expiresIn * 1000).toISOString() : null;
  const { error } = await sb.from("ig_accounts").upsert({
    creator_id: creatorId, ig_user_id: r.userId, username: r.username, token: r.token,
    expires_at: expires, scopes: SCOPES, connected_at: now.toISOString(), refreshed_at: now.toISOString(),
  });
  if (error) return echec("enregistrement", `ig_accounts : ${error.message}`, { username: r.username, accountType: r.accountType });
  const { data: c } = await sb.from("creators").select("ig").eq("id", creatorId).maybeSingle<{ ig: Record<string, unknown> | null }>();
  const { error: e2 } = await sb.from("creators").update({ ig: { ...(c?.ig ?? {}), link: { username: r.username, at: now.toISOString(), expires }, insightsWhy: null, insightsErr: null } }).eq("id", creatorId);
  if (e2) return echec("enregistrement", `creators.ig : ${e2.message}`, { username: r.username, accountType: r.accountType });
  // L'identifiant Facebook de la personne (connexion unifiée) : Meta l'envoie aux rappels
  // ig-deauth et ig-data-deletion, qui retrouvent la créatrice grâce à cette note.
  await noter(sb, { creatorId, via, etape: "ok", ok: true, username: r.username, accountType: r.accountType, message: r.fbUserId ? noteFbUserId(r.fbUserId) : undefined });

  // Ses chiffres tout de suite, sans attendre le passage de la nuit.
  waitUntil(
    fetch("https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/ig-sync", {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify({ scope: "creator", id: creatorId }),
    }),
  );
  return sortie({ ok: true, username: r.username });
});
