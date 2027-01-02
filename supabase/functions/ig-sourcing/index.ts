// ============================================================================
// ig-sourcing/index.ts : Sourcing de créatrices + Radar à marques (page Sourcing).
// ----------------------------------------------------------------------------
// Toujours via l'outil officiel de Meta (_shared/instagram.ts, comptes PRO) :
//   { mode: "brand", brand: "@gymshark" } → les @ cités dans les 50 derniers posts
//      de la marque (les créatrices avec qui elle travaille), avec leurs chiffres.
//   { mode: "list", handles: [...] } → chiffres d'une liste de @ (30 max par appel).
//   { mode: "collabs", creator: "@lea" } → ses collabs post par post (50 derniers posts) :
//      date, format, likes, commentaires, engagement, payé ou non, marques citées, texte,
//      plus un résumé par marque (fiche « Analyser un créateur » du Scouting).
//   { mode: "similar", creator: "@lea" } → les créatrices qui travaillent avec les
//      mêmes marques qu'elle (« Comme une créatrice »).
// Pour chaque profil : email (bio, sinon page du lien en bio), indice « déjà en
// agence », marques déjà citées en partenariat payé. Chaque réponse inclut le
// relevé du quota Meta (quota), aussi gardé dans ig_quota.
//   { mode: "scan" } (cron chaque nuit, ou bouton « Lancer le radar ») : lit les
//      derniers posts des créatrices du roster et du Scouting, note les marques
//      qu'elles citent (payé ou non), puis lit le profil de ces marques → ig_radar.
// Profils lus gardés dans ig_profiles (7 jours) : on ne redemande pas à Meta.
//   { mode: "rivals", handle? } (bouton de l'onglet Concurrents, et une fois par jour
//      au début du scan) : agences concurrentes (ig_rivals) : abonnés jour par jour,
//      créatrices qu'elles citent ou qui les nomment dans leur bio, marques citées
//      par l'agence ou dans les posts payés de ses créatrices. Le compte TTP est
//      relu aussi, pour comparer.
//
// AUTH : verify_jwt = false (config.toml) ; Bearer CRON_SECRET (cron) OU JWT agence.
// ============================================================================

import { CRON_SECRET, corsHeaders, getServiceClient, timingSafeEqualStr } from "../_shared/google.ts";
import { discover, engagementRate, igUser, metaReady, ownAccount, postsPerWeek, quotaAuDepart, quotaPct, saveUsage, type IgProfile } from "../_shared/instagram.ts";
import { brandAccountOk, handleCandidates, isCommonWord, isPlainWord, proseWords } from "../_shared/mentions.ts";
import { agencyHint, emailsIn, isPaid } from "../_shared/signals.ts";
import { MAX_OCTETS, adressesDans, genreEmail } from "../_shared/siteMarque.ts";
import { brandSummary, postEr, postKind, type CollabPost } from "../_shared/creatorCollabs.ts";
import { couper, texteSur } from "../_shared/texteSur.ts";
import { ecrireParLots } from "../_shared/ecritureLot.ts";
import { readAppState } from "../_shared/appState.ts";
import { toutLire } from "../_shared/toutLire.ts";
import { choisirPool, type ComptePool } from "../_shared/radarPool.ts";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

type Json = Record<string, unknown>;
type ProfileRow = { username: string; data: Json | null; why: string | null; scanned_at: string | null; at: string };
type RadarPost = { c: string; roster: boolean; url: string; at: string; paid: boolean; likes: number | null; comments: number; cap: string };

const DAY = 86400000;
const FRESH_DAYS = 7;
// Le radar lit autant qu'il peut tant que le quota Meta reste sous QUOTA_MAX % (voir inBudget),
// dans la limite de ces plafonds par passage.
const POOL_PER_SCAN = 40; // créatrices du Scouting lues par passage au plus (choix : _shared/radarPool.ts)
const BRANDS_PER_SCAN = 80; // comptes cités vérifiés par passage (les plus probables d'abord)
const QUOTA_MAX = 80; // au-delà, pause : on ne risque pas le blocage par Meta (le cron des 2 h envoie 60)
const DISCOVER_PER_SCAN = 40; // créatrices hors agence lues par passage (découvertes)
const DM_PER_SCAN = 30; // comptes des DM Instagram jamais lus, pris en tête de ces 40
const VERIFY_PER_RUN = 150; // marques en attente vérifiées par passage, dans la limite de MAX_LUS
const age = (iso: string | null | undefined) => (iso ? Date.now() - Date.parse(iso) : Infinity);
/** Écriture refusée par la base : une ligne courte dans les journaux (la table, jamais le contenu). */
const refus = (table: string, e: { message: string } | null) => {
  if (e) console.warn("ig-sourcing écriture refusée", table, e.message);
};


/**
 * Comptes cités dans un texte (Meta retire les @ : voir _shared/mentions.ts), poids ≥ `min`.
 * `prose` = mots de la langue d'après les légendes lues ensemble (proseWords) : un mot
 * ordinaire (« attention », « every ») n'y est pas pris pour un compte sans indice fort.
 */
const KNOWN = new Set<string>(); // marques déjà connues : contacts, radar (rempli par loadKnown)
function cited(caption: string, min = 2, prose?: Set<string>): { u: string; w: number }[] {
  return handleCandidates(caption, KNOWN, isPaid(caption), prose).filter((c) => c.w >= min);
}
/** Poids d'un compte dans un texte (0 = pas cité). */
function citedAll(caption: string, prose?: Set<string>): Map<string, number> {
  return new Map(handleCandidates(caption, KNOWN, isPaid(caption), prose).map((c) => [c.u, c.w]));
}

const LINK_IN_BIO = /(linktr\.ee|beacons\.ai|linkin\.bio|lnk\.bio|solo\.to|campsite\.bio|bio\.site|tap\.bio|msha\.ke|hoo\.be|snipfeed|stan\.store|allmylinks|linkbio|later\.com|flowcode|komi\.io|direct\.me|instabio)/i;
const BRANDISH = /(shop|store|boutique|officiel|official|marque|brand|livraison|delivery|e-?shop|collection|®|™|since \d{4}|depuis \d{4}|made in|fabriqué|cosm[eé]ti|skincare|nutrition|restaurant|hôtel|hotel|studio|maison|atelier|paris \d|\.com|\.fr)/i;
const PERSONISH = /(she\/her|il\/lui|elle\/she|maman|mum|mom|ugc|influenc|créatrice|creatrice|content creator|créateur de contenu|collab ?(dm|📩)|contact pro|management|📍)/i;

/** Devine si un compte est une marque (score ≥ 2) : site, bio, ratio abonnés/abonnements. */
function brandScore(p: IgProfile): number {
  let s = 0;
  if (p.website && !LINK_IN_BIO.test(p.website)) s += 2;
  if (BRANDISH.test(`${p.name} ${p.bio}`)) s += 1;
  if (p.followers >= 3000 && p.following * 5 < p.followers) s += 1;
  if (PERSONISH.test(p.bio)) s -= 2;
  return s;
}

// ── Email et agence : dans la bio, puis sur le lien du profil (Linktree, site) ──
const DATA_V = 3; // version des données gardées : la monter fait relire les profils
/** Pas d'adresse interne (anti-rebond vers le réseau du serveur). */
function safeHost(h: string): boolean {
  const host = h.toLowerCase();
  if (host === "localhost" || /\.(local|internal|localhost)$/.test(host)) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":") || host.startsWith("[")) return false;
  return host.includes(".");
}
/**
 * La page du lien en bio (6 s max, 1,5 Mo max, 3 redirections) : ses adresses e-mail, les plus
 * « pro » d'abord, et le début de son texte (pour l'indice d'agence). Les adresses sont lues
 * autour de chaque « @ » (adressesDans) et les balises ne sont retirées que du début : nettoyer
 * 2 Mo de page par motifs à chaque profil coûtait l'essentiel du temps de calcul du radar.
 */
async function sitePage(raw: string): Promise<{ emails: string[]; debut: string } | null> {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  for (let hop = 0; hop < 4; hop++) {
    if (!/^https?:$/.test(u.protocol) || !safeHost(u.hostname)) return null;
    let r: Response;
    try {
      r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(6000), headers: { "User-Agent": "Mozilla/5.0 (compatible; TTPCreators/1.0)", Accept: "text/html" } });
    } catch {
      return null;
    }
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get("location");
      await r.body?.cancel();
      if (!loc) return null;
      try {
        u = new URL(loc, u);
      } catch {
        return null;
      }
      continue;
    }
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !type.includes("text/html") || Number(r.headers.get("content-length") ?? 0) > 2_000_000) {
      await r.body?.cancel();
      return null;
    }
    // Le site coupe en pleine lecture : la fiche se garde sans lui. Avant, elle était perdue, et le profil relu
    // chez Meta au passage suivant, pour rien (environ 25 fois par jour).
    const octets = await r.arrayBuffer().catch(() => null);
    if (!octets) return null;
    const html = new TextDecoder().decode(octets.slice(0, MAX_OCTETS));
    const pro = /(collab|contact|booking|partenariat|business|hello|pr)/;
    // Sans les adresses de robots, techniques ou d'exemple (noreply@, test@test.com).
    const emails = adressesDans(html).filter((e) => genreEmail(e) !== null).sort((a, b) => Number(pro.test(b)) - Number(pro.test(a)));
    const debut = html.slice(0, 80_000).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ");
    return { emails, debut };
  }
  return null;
}

/** Chiffres utiles d'un profil (gardés dans ig_profiles.data), + email et indice d'agence. */
async function toData(p: IgProfile): Promise<Json> {
  const last12 = p.media.slice(0, 12);
  const score = brandScore(p);
  let email = emailsIn(p.bio)[0] ?? "";
  let emailFrom = email ? "bio" : "";
  let agency = agencyHint(`${p.name} ${p.bio}`, email);
  if (p.website && (!email || !agency)) {
    const page = await sitePage(p.website);
    if (page) {
      const siteEmail = page.emails[0] ?? "";
      if (!email && siteEmail) {
        email = siteEmail;
        emailFrom = "lien";
      }
      agency = agency ?? agencyHint(page.debut.slice(0, 20000), siteEmail);
    }
  }
  // Marques citées dans ses posts : « payé » (#ad, code promo…) = elle a déjà fait des partenariats.
  const me = p.username.toLowerCase();
  const deals = new Set<string>();
  const cites = new Set<string>();
  const prose = proseWords(p.media.map((m) => m.caption));
  for (const m of p.media) {
    for (const { u } of cited(m.caption, 3, prose)) {
      if (u === me) continue;
      cites.add(u);
      if (isPaid(m.caption)) deals.add(u);
    }
  }
  return {
    v: DATA_V, name: texteSur(p.name), followers: p.followers, following: p.following, posts: p.posts,
    deals: [...deals].slice(0, 8), cites: [...cites].slice(0, 15),
    er: engagementRate(p.media, p.followers),
    perWeek: last12.length ? postsPerWeek(last12) : null,
    lastPost: p.media[0]?.at ?? null,
    bio: couper(p.bio, 300), website: p.website, email, emailFrom, agency,
    // Une marque : bio, site et abonnés le disent (brandScore), et un @ fait d'un simple
    // mot (« every », « attention ») doit en plus porter ce nom (voir brandAccountOk).
    picture: p.picture, brandScore: score, isBrand: score >= 2 && brandAccountOk(p.username, p),
  };
}

type Ctx = { sb: SupabaseClient; stop: string; t0: number; cache: Map<string, ProfileRow>; quotaMax: number; lus: number };
// Profils demandés à Meta par passage. Au-delà, la fonction dépassait son temps de calcul
// (« CPU Time exceeded », réponse 546, quatre nuits de suite le 24/11/2026) : la nuit, le quota
// est libre et le radar lisait sans s'arrêter. La suite attend le passage suivant (toutes les 2 h).
const MAX_LUS = 120;
function inBudget(ctx: Ctx): boolean {
  if (!ctx.stop && (quotaPct() ?? 0) >= ctx.quotaMax) ctx.stop = "quota_proche";
  if (!ctx.stop && ctx.lus >= MAX_LUS) ctx.stop = "passage_plein";
  return !ctx.stop && Date.now() - ctx.t0 < 110_000;
}

/** Profil d'un @ : depuis ig_profiles s'il est frais, sinon demandé à Meta (et gardé). */
async function profile(ctx: Ctx, user: string, mediaLimit: number, force = false): Promise<{ row: ProfileRow; media?: IgProfile["media"] }> {
  const u = user.toLowerCase();
  const known = ctx.cache.get(u);
  const freshDays = known?.why === "compte_perso" ? 30 : FRESH_DAYS;
  const current = !!known && (!!known.why || known.data?.v === DATA_V);
  if (!force && known && current && age(known.at) < freshDays * DAY) return { row: known };
  if (ctx.stop) return { row: known ?? { username: u, data: null, why: ctx.stop, scanned_at: null, at: new Date().toISOString() } };
  ctx.lus++;
  const r = await discover(u, mediaLimit);
  const now = new Date().toISOString();
  if (!r.ok) {
    if (r.stop) ctx.stop = r.why;
    const row: ProfileRow = { username: u, data: known?.data ?? null, why: r.why, scanned_at: known?.scanned_at ?? null, at: now };
    if (!r.stop && r.why !== "reseau") {
      ctx.cache.set(u, row);
      refus("ig_profiles", (await ctx.sb.from("ig_profiles").upsert({ username: u, data: row.data, why: row.why, at: now })).error);
    }
    return { row };
  }
  const row: ProfileRow = { username: u, data: await toData(r.profile), why: null, scanned_at: known?.scanned_at ?? null, at: now };
  ctx.cache.set(u, row);
  refus("ig_profiles", (await ctx.sb.from("ig_profiles").upsert({ username: u, data: row.data, why: null, at: now })).error);
  return { row, media: r.profile.media };
}

/** Applique `fn` à chaque élément, 4 à la fois, tant qu'il reste du temps. */
async function each<T>(ctx: Ctx, items: T[], fn: (t: T) => Promise<unknown>) {
  let i = 0;
  const worker = async () => {
    while (i < items.length && inBudget(ctx)) {
      const t = items[i++];
      try {
        await fn(t);
      } catch (e) {
        console.error("ig-sourcing", e);
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
}

async function loadCache(ctx: Ctx, users: string[]) {
  const list = [...new Set(users.map((u) => u.toLowerCase()))].filter((u) => !ctx.cache.has(u));
  for (let i = 0; i < list.length; i += 200) {
    const { data } = await ctx.sb.from("ig_profiles").select("username, data, why, scanned_at, at").in("username", list.slice(i, i + 200));
    for (const r of (data as ProfileRow[] | null) ?? []) ctx.cache.set(r.username, r);
  }
}

/**
 * Marques déjà connues, reconnues même sans @ dans un texte : contacts avec un @ et
 * marques que l'agence a mises au Pipeline depuis le radar (validées à la main, pour
 * qu'une erreur du radar ne s'auto-entretienne pas). Passe au passage en « ignorée »
 * les mots courants pris à tort pour une marque (« notre » → @notre).
 */
async function loadKnown(ctx: Ctx) {
  if (KNOWN.size) return;
  const [ct, mises, rd] = await Promise.all([
    toutLire<{ instagram: string | null }>((de, a) => ctx.sb.from("contacts").select("instagram").not("instagram", "is", null).order("id").range(de, a)),
    ctx.sb.from("ig_radar").select("brand").eq("status", "pipeline").limit(1000),
    // Le radar garde 75 000 marques : ce ménage en relit mille par passage, cela lui suffit.
    ctx.sb.from("ig_radar").select("brand, status").limit(1000),
  ]);
  for (const c of ct.data) {
    const u = igUser(c.instagram).toLowerCase();
    if (u && !isCommonWord(u)) KNOWN.add(u);
  }
  const rows = (rd.data as { brand: string; status: string }[] | null) ?? [];
  for (const r of (mises.data as { brand: string }[] | null) ?? []) if (!isCommonWord(r.brand)) KNOWN.add(r.brand);
  const junk = rows.filter((r) => r.status === "nouveau" && isCommonWord(r.brand)).map((r) => r.brand);
  // Passées en « ignorée » (rien n'est supprimé : l'agence peut les remettre).
  if (junk.length) await ctx.sb.from("ig_radar").update({ status: "ignore" }).in("brand", junk);
}

/** Additionne les poids d'un compte sur plusieurs textes : garde ceux qui atteignent 2. */
function tally(captions: { text: string; at?: string; url?: string }[], skip: Set<string>) {
  const seen = new Map<string, { count: number; weight: number; lastAt: string; url: string }>();
  const prose = proseWords(captions.map((p) => p.text));
  for (const p of captions) {
    for (const [u, w] of citedAll(p.text, prose)) {
      if (skip.has(u)) continue;
      const cur = seen.get(u);
      if (cur) {
        cur.count++;
        cur.weight += w;
      } else seen.set(u, { count: 1, weight: w, lastAt: p.at ?? "", url: p.url ?? "" });
    }
  }
  return new Map([...seen.entries()].filter(([, v]) => v.weight >= 2));
}

// ── Sourcing : depuis une marque, ou une liste de @ ──────────────────────────
async function fromBrand(ctx: Ctx, brand: string) {
  const b = igUser(brand).toLowerCase();
  if (!b) return { error: "nom_invalide" };
  await loadKnown(ctx);
  await loadCache(ctx, [b]);
  const r = await discover(b, 50);
  if (!r.ok) return { error: r.why };
  const now = new Date().toISOString();
  const brandData = await toData(r.profile);
  refus("ig_profiles", (await ctx.sb.from("ig_profiles").upsert({ username: b, data: brandData, why: null, at: now })).error);
  // Qui la marque cite (sans @ : voir cited), combien de fois, et quand pour la dernière fois.
  const seen = tally(r.profile.media.map((p) => ({ text: p.caption, at: p.at, url: p.url })), new Set([b]));
  const users = [...seen.entries()].sort((x, y) => y[1].weight - x[1].weight || y[1].count - x[1].count).slice(0, 30).map(([u]) => u);
  await loadCache(ctx, users);
  await each(ctx, users, (u) => profile(ctx, u, 12));
  return {
    brand: { username: b, ...brandData },
    candidates: users.map((u) => ({ username: u, count: seen.get(u)?.count, lastAt: seen.get(u)?.lastAt, url: seen.get(u)?.url, data: ctx.cache.get(u)?.data ?? null, why: ctx.cache.get(u)?.why ?? (ctx.stop || null) })),
    stopped: ctx.stop || undefined,
  };
}

async function fromList(ctx: Ctx, handles: unknown[]) {
  const users = [...new Set(handles.map((h) => igUser(String(h ?? "")).toLowerCase()).filter(Boolean))].slice(0, 30);
  await loadCache(ctx, users);
  await each(ctx, users, (u) => profile(ctx, u, 12));
  return {
    candidates: users.map((u) => ({ username: u, data: ctx.cache.get(u)?.data ?? null, why: ctx.cache.get(u)?.why ?? (ctx.stop || null) })),
    stopped: ctx.stop || undefined,
  };
}

/** Ses collabs, post par post : les posts qui citent une marque ou sont payés (#ad…). */
async function collabs(ctx: Ctx, creator: string) {
  const c = igUser(creator).toLowerCase();
  if (!c) return { error: "nom_invalide" };
  await loadKnown(ctx);
  const r = await discover(c, 50);
  if (!r.ok) return { error: r.why };
  const followers = r.profile.followers;
  const prose = proseWords(r.profile.media.map((p) => p.caption));
  const posts: CollabPost[] = r.profile.media
    .map((p) => ({
      id: p.id, url: p.url, at: p.at, kind: postKind(p.type, p.product), likes: p.likes, comments: p.comments,
      er: postEr(p.likes, p.comments, followers), paid: isPaid(p.caption),
      brands: cited(p.caption, 2, prose).map((x) => x.u).filter((u) => u !== c).slice(0, 5),
      caption: p.caption.replace(/\s+/g, " ").trim().slice(0, 400),
    }))
    .filter((p) => p.brands.length || p.paid);
  return { creator: c, followers, scanned: r.profile.media.length, posts, brands: brandSummary(posts) };
}

/**
 * « Comme une créatrice » : les marques qu'elle cite (payées d'abord), puis les
 * créatrices que ces marques citent. Plus une créatrice partage de marques avec
 * elle, plus elle lui ressemble (même niche, mêmes clients).
 */
async function similar(ctx: Ctx, creator: string) {
  const c = igUser(creator).toLowerCase();
  if (!c) return { error: "nom_invalide" };
  await loadKnown(ctx);
  await loadCache(ctx, [c]);
  const { row, media } = await profile(ctx, c, 25, true);
  if (!media) return { error: row.why ?? "erreur" };
  // Ses marques : citées dans ses posts (les posts payés comptent double).
  const weight = new Map<string, number>();
  const prose = proseWords(media.map((p) => p.caption));
  for (const p of media) {
    for (const [m, w] of citedAll(p.caption, prose)) if (m !== c) weight.set(m, (weight.get(m) ?? 0) + w * (isPaid(p.caption) ? 2 : 1));
  }
  const brands = [...weight.entries()].filter(([, w]) => w >= 2).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([b]) => b);
  const via = new Map<string, Set<string>>();
  await each(ctx, brands, async (b) => {
    const r = await discover(b, 50);
    if (!r.ok) {
      if (r.stop) ctx.stop = r.why;
      return;
    }
    const seen = tally(r.profile.media.map((p) => ({ text: p.caption })), new Set([b, c]));
    for (const m of seen.keys()) {
      const set = via.get(m) ?? new Set<string>();
      set.add(b);
      via.set(m, set);
    }
  });
  const users = [...via.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 30).map(([u]) => u);
  await loadCache(ctx, users);
  await each(ctx, users, (u) => profile(ctx, u, 12));
  return {
    creator: { username: c, ...(row.data ?? {}) },
    brands,
    candidates: users.map((u) => ({ username: u, count: via.get(u)?.size ?? 0, via: [...(via.get(u) ?? [])], data: ctx.cache.get(u)?.data ?? null, why: ctx.cache.get(u)?.why ?? (ctx.stop || null) })),
    stopped: ctx.stop || undefined,
  };
}

/**
 * Vérifie un compte cité (est-ce une marque ?) et, si c'en est une, met en file les
 * créatrices qu'elle cite dans ses posts : elles seront lues aux passages suivants
 * (« hors agence »). Le réseau du radar grandit ainsi tout seul. 1 demande Meta.
 */
async function verifyBrand(ctx: Ctx, b: string) {
  const { row, media } = await profile(ctx, b, 12);
  if (!media || !row.data?.isBrand) return;
  const cited = [...tally(media.map((p) => ({ text: p.caption })), new Set([b])).keys()].filter((u) => !ctx.cache.has(u));
  if (!cited.length) return;
  await loadCache(ctx, cited);
  const fresh = cited.filter((u) => !ctx.cache.has(u)).slice(0, 15);
  if (fresh.length) {
    refus("ig_profiles", (await ctx.sb.from("ig_profiles").upsert(
      fresh.map((u) => ({ username: u, data: { pending: true, from: b }, why: null, at: new Date(0).toISOString() })),
      { onConflict: "username", ignoreDuplicates: true },
    )).error);
  }
}

/**
 * « Vérifier » : lit le profil des comptes du radar pas encore vérifiés (les plus
 * cités d'abord), sans relire les créatrices. S'arrête à QUOTA_MAX % du quota Meta.
 */
async function verify(ctx: Ctx) {
  // Les plus citées d'abord, sans charger leurs posts (39 000 lignes en attente, 36 Mo) : on
  // demande à la base les marques qui ont au moins 10 posts, puis 5, 3, 2, puis les autres
  // (« posts->9 » existe = au moins 10 posts), 1 000 noms par palier, les plus récentes d'abord.
  const todo: string[] = [];
  const vues = new Set<string>();
  for (const rang of [9, 4, 2, 1, 0]) {
    // Deux pages par palier : quand les premières marques sont déjà vérifiées, on regarde plus loin.
    for (let page = 0; page < 2 && todo.length < VERIFY_PER_RUN; page++) {
      const { data } = await ctx.sb.from("ig_radar").select("brand").eq("status", "nouveau").not(`posts->${rang}`, "is", null)
        .order("last_seen", { ascending: false }).order("brand").range(page * 1000, page * 1000 + 999);
      const lignes = (data as { brand: string }[] | null) ?? [];
      const noms = lignes.map((r) => r.brand).filter((b) => !vues.has(b));
      for (const b of noms) vues.add(b);
      await loadCache(ctx, noms);
      for (const b of noms) {
        const k = ctx.cache.get(b);
        if ((!k || (!k.why && k.data?.v !== DATA_V)) && todo.length < VERIFY_PER_RUN) todo.push(b);
      }
      if (lignes.length < 1000) break;
    }
  }
  let verified = 0;
  await each(ctx, todo, async (b) => {
    await verifyBrand(ctx, b);
    verified++;
  });
  return { verified, left: Math.max(0, todo.length - verified), stopped: ctx.stop || undefined };
}

// ── Agences concurrentes ─────────────────────────────────────────────────────
type Pt = { d: string; f: number; p?: number };
const RIVAL_EVERY_H = 20; // relue au plus une fois par jour par le scan

/** Relevé du jour (un point par jour, 400 max). */
function pushDay(hist: unknown, f: number, p: number): Pt[] {
  const d = new Date().toISOString().slice(0, 10);
  const list = Array.isArray(hist) ? (hist as Pt[]).filter((x) => x?.d && x.d !== d) : [];
  return [...list, { d, f, p }].slice(-400);
}

/** Lit une agence : chiffres, créatrices mises en avant, marques. ~1 à 30 demandes Meta (profils gardés 7 j). */
async function refreshRival(ctx: Ctx, u: string, self: boolean) {
  const r = await discover(u, 50);
  const now = new Date().toISOString();
  if (!r.ok) {
    if (r.stop) ctx.stop = r.why;
    else await ctx.sb.from("ig_rivals").update({ why: r.why, read_at: now }).eq("username", u);
    return;
  }
  const p = r.profile;
  const data = await toData(p);
  ctx.cache.set(u, { username: u, data, why: null, scanned_at: null, at: now });
  refus("ig_profiles", (await ctx.sb.from("ig_profiles").upsert({ username: u, data, why: null, at: now })).error);
  const { data: cur } = await ctx.sb.from("ig_rivals").select("history").eq("username", u).maybeSingle<{ history: unknown }>();
  const history = pushDay(cur?.history, p.followers, p.posts);
  const paidOf = new Map<string, number>();
  const prose = proseWords(p.media.map((m) => m.caption));
  for (const m of p.media) if (isPaid(m.caption)) for (const [x] of citedAll(m.caption, prose)) paidOf.set(x, (paidOf.get(x) ?? 0) + 1);
  // Comptes cités dans ses posts (sans @ : voir cited), les plus cités d'abord.
  const seen = tally(p.media.map((m) => ({ text: m.caption, at: m.at, url: m.url })), new Set([u]));
  const users = [...seen.entries()].sort((a, b) => b[1].weight - a[1].weight || b[1].count - a[1].count).slice(0, self ? 0 : 30).map(([x]) => x);
  await loadCache(ctx, users);
  await each(ctx, users, (x) => profile(ctx, x, 12));
  // Créatrices qui nomment l'agence dans leur bio ou leur site (« géré par … »).
  const nameKey = p.name.toLowerCase().replace(/\b(agency|agence|management|mgmt|talents?|group|paris)\b/g, "").replace(/[^a-z0-9 ]/g, "").trim();
  const ors = [`data->>agency.ilike."*${u}*"`];
  if (nameKey.length >= 5) ors.push(`data->>agency.ilike."*${nameKey}*"`);
  const { data: bioRows } = self ? { data: [] } : await ctx.sb.from("ig_profiles").select("username, data, why, scanned_at, at").or(ors.join(",")).limit(80);
  for (const b of (bioRows as ProfileRow[] | null) ?? []) if (!ctx.cache.has(b.username)) ctx.cache.set(b.username, b);

  type C = { u: string; n: number; src: "posts" | "bio"; last: string; url: string; name: string; followers: number | null; er: number | null; picture: string; deals: string[] };
  const creators: C[] = [];
  const brandMap = new Map<string, { u: string; n: number; paid: number; via: Set<string>; last: string; url: string }>();
  const asCreator = (x: string, src: C["src"]): C | null => {
    const row = ctx.cache.get(x);
    const d = row?.data;
    if (!d || row?.why || d.isBrand || d.pending || x === u) return null;
    const s = seen.get(x);
    return {
      u: x, n: s?.count ?? 0, src, last: s?.lastAt ?? "", url: s?.url ?? "", name: String(d.name ?? ""),
      followers: typeof d.followers === "number" ? d.followers : null, er: typeof d.er === "number" ? d.er : null,
      picture: String(d.picture ?? ""), deals: Array.isArray(d.deals) ? (d.deals as string[]) : [],
    };
  };
  for (const x of users) {
    const row = ctx.cache.get(x);
    if (row?.data?.isBrand) {
      const s = seen.get(x)!;
      brandMap.set(x, { u: x, n: s.count, paid: paidOf.get(x) ?? 0, via: new Set(), last: s.lastAt, url: s.url });
      continue;
    }
    const c = asCreator(x, "posts");
    if (c) creators.push(c);
  }
  for (const b of (bioRows as ProfileRow[] | null) ?? []) {
    if (creators.some((c) => c.u === b.username)) continue;
    const c = asCreator(b.username, "bio");
    if (c) creators.push(c);
  }
  // Marques payées par ses créatrices (posts #ad, codes promo…) : ses clients probables.
  for (const c of creators) {
    for (const b of c.deals) {
      if (b === u || creators.some((x) => x.u === b)) continue;
      const e = brandMap.get(b) ?? { u: b, n: 0, paid: 0, via: new Set<string>(), last: "", url: "" };
      e.via.add(c.u);
      brandMap.set(b, e);
    }
  }
  await loadCache(ctx, [...brandMap.keys()]);
  const brands = [...brandMap.values()]
    .map((b) => {
      const d = ctx.cache.get(b.u)?.data;
      return { u: b.u, n: b.n, paid: b.paid, via: [...b.via].slice(0, 6), last: b.last, url: b.url, sure: !!d?.isBrand, name: String(d?.name ?? ""), followers: typeof d?.followers === "number" ? d.followers : null, picture: String(d?.picture ?? "") };
    })
    .sort((a, b) => Number(b.sure) - Number(a.sure) || (b.n + b.paid + b.via.length) - (a.n + a.paid + a.via.length))
    .slice(0, 60);
  const { error: rivalErr } = await ctx.sb.from("ig_rivals").upsert({
    username: u, self, data: { ...data, picture: p.picture }, history,
    creators: creators.sort((a, b) => (b.src === "bio" ? 1 : 0) - (a.src === "bio" ? 1 : 0) || b.n - a.n || (b.followers ?? 0) - (a.followers ?? 0)).slice(0, 60).map(({ deals: _d, ...c }) => c),
    brands, why: null, read_at: now,
  });
  refus("ig_rivals", rivalErr);
}

/**
 * Agences suivies : celle demandée (bouton), sinon celles pas relues depuis 20 h.
 * Le compte TTP est ajouté tout seul (ligne « self ») pour comparer la croissance.
 */
async function rivals(ctx: Ctx, handle?: string) {
  const want = handle ? igUser(handle).toLowerCase() : "";
  let { data, error } = await ctx.sb.from("ig_rivals").select("username, self, read_at");
  if (error) return { read: 0, left: 0, error: "migration_manquante" }; // SQL pas encore lancé
  let rows = (data as { username: string; self: boolean; read_at: string | null }[] | null) ?? [];
  if (!rows.some((r) => r.self)) {
    const own = await ownAccount();
    if (own) {
      await ctx.sb.from("ig_rivals").upsert({ username: own.username, self: true });
      ({ data, error } = await ctx.sb.from("ig_rivals").select("username, self, read_at"));
      rows = (data as typeof rows | null) ?? rows;
    }
  }
  const todo = rows
    .filter((r) => (want ? r.username === want || (r.self && age(r.read_at) > RIVAL_EVERY_H * 3600e3) : age(r.read_at) > RIVAL_EVERY_H * 3600e3))
    .sort((a, b) => Number(b.username === want) - Number(a.username === want) || age(b.read_at) - age(a.read_at));
  await loadKnown(ctx);
  let read = 0;
  for (const r of todo) {
    if (!inBudget(ctx)) break;
    await refreshRival(ctx, r.username, r.self);
    read++;
  }
  return { read, left: todo.length - read, stopped: ctx.stop || undefined };
}

// ── Radar : marques citées par les créatrices ────────────────────────────────
/**
 * Comptes des DM Instagram sans réponse (notre message en dernier) qui n'ont encore aucune
 * ligne dans ig_profiles, les conversations les plus récentes d'abord. Une lecture ratée de la
 * base rend une liste vide : on ne relit jamais des profils déjà connus par erreur.
 */
async function comptesDmJamaisLus(ctx: Ctx, ours: Set<string>, max: number): Promise<string[]> {
  const { data, error } = await ctx.sb.from("ig_threads").select("username").eq("last_from_me", true).not("username", "is", null)
    .order("updated_at", { ascending: false }).limit(1000);
  if (error) return [];
  const comptes = [...new Set(((data as { username: string | null }[] | null) ?? []).map((r) => igUser(r.username).toLowerCase()).filter(Boolean))].filter((u) => !ours.has(u));
  const out: string[] = [];
  for (let i = 0; i < comptes.length && out.length < max; i += 200) {
    const lot = comptes.slice(i, i + 200);
    const connus = await ctx.sb.from("ig_profiles").select("username").in("username", lot);
    if (connus.error) return out;
    const deja = new Set(((connus.data as { username: string }[] | null) ?? []).map((k) => k.username));
    for (const u of lot) if (!deja.has(u) && out.length < max) out.push(u);
  }
  return out;
}

async function scan(ctx: Ctx) {
  type P = { id: string | number; handle: string | null; created_at: string | null };
  const [cr, pool] = await Promise.all([
    ctx.sb.from("creators").select("name, handle, platform, instagram, status"),
    toutLire<P>((de, a) => ctx.sb.from("creator_pool").select("id, handle, created_at").order("id").range(de, a)),
  ]);
  type C = { name: string; handle: string | null; platform: string | null; instagram: string | null; status: string | null };
  const roster = ((cr.data as C[] | null) ?? [])
    .filter((c) => (c.status ?? "actif").toLowerCase() !== "inactif")
    .map((c) => igUser(c.instagram) || ((c.platform ?? "").toLowerCase().includes("insta") ? igUser(c.handle) : ""))
    .filter(Boolean).map((u) => u.toLowerCase());
  const poolRows = pool.data;
  const poolUsers = poolRows.map((p) => igUser(p.handle).toLowerCase()).filter(Boolean);
  // Statuts du Scouting (blob agence). Lecture ratée : tout le monde est traité comme
  // « en observation » (relu au plus tous les 7 jours), jamais comme écarté.
  let suivi: Record<string, { status?: unknown } | undefined> = {};
  try {
    suivi = ((await readAppState(ctx.sb, ["poolTracking"])).poolTracking ?? {}) as typeof suivi;
  } catch (e) {
    console.warn("ig-sourcing : suivi du Scouting illisible", e instanceof Error ? e.message : e);
  }
  const comptesPool: ComptePool[] = poolRows.map((p) => ({
    username: igUser(p.handle).toLowerCase(),
    ajoute: p.created_at,
    statut: typeof suivi[String(p.id)]?.status === "string" ? String(suivi[String(p.id)]?.status) : null,
  }));
  const ours = new Set([...roster, ...poolUsers, "ttp.creators"]);
  await loadKnown(ctx);
  // Agences concurrentes : une fois par jour, avant le reste (quelques demandes).
  const rivalsRead = await rivals(ctx).then((r) => r.read).catch(() => 0);
  await loadCache(ctx, [...ours]);
  // Scouting : jamais les écartées ; les nouvelles d'abord, les autres au plus tous les
  // 7 jours (_shared/radarPool.ts). Le quota Meta ainsi gardé sert à trouver de nouvelles créatrices.
  const poolTodo = choisirPool(comptesPool, (u) => ctx.cache.get(u), new Set(roster), POOL_PER_SCAN);
  const rosterSet = new Set(roster);
  // Hors agence : créatrices découvertes (Sourcing, ou citées par les marques du radar),
  // les moins récemment lues d'abord. Les comptes qui s'avèrent être des marques sont sautés.
  const { data: disc } = await ctx.sb.from("ig_profiles").select("username, data, why, scanned_at, at")
    .or("data->>pending.eq.true,data->>isBrand.eq.false").is("why", null)
    .order("scanned_at", { ascending: true, nullsFirst: true }).limit(300);
  // En tête : les comptes à qui l'agence a écrit en DM sans réponse et dont le profil n'a
  // jamais été lu (audit du 24/11, point M5). Une fois lus, on sait si c'est une marque, son
  // site et son e-mail, et l'outil dm_sans_reponse peut les proposer.
  const dmTodo = await comptesDmJamaisLus(ctx, ours, DM_PER_SCAN);
  const discovered = ((disc as ProfileRow[] | null) ?? [])
    .filter((r) => !ours.has(r.username) && (r.data?.pending || Number(r.data?.followers ?? 0) >= 3000))
    .slice(0, Math.max(0, DISCOVER_PER_SCAN - dmTodo.length));
  for (const r of discovered) if (!ctx.cache.has(r.username)) ctx.cache.set(r.username, r);
  const discoveredSet = new Set([...dmTodo, ...discovered.map((r) => r.username)]);
  let discoveredRead = 0;

  const found = new Map<string, RadarPost[]>();
  const scanned: string[] = [];
  // Compteurs pour comprendre un radar vide : posts reçus, avec texte, avec un @.
  // radarRefus : marques du radar refusées par la base (reviennent seules au passage suivant).
  const diag = { posts: 0, withText: 0, withAt: 0, withName: 0, radarRefus: 0 };
  const weightOf = new Map<string, number>();
  const strongOf = new Map<string, number>(); // meilleur poids dans un seul post
  const citedBy = new Map<string, Set<string>>(); // créatrices qui citent ce nom
  const read: { u: string; media: IgProfile["media"] }[] = [];
  await each(ctx, [...new Set(roster), ...poolTodo, ...discoveredSet], async (u) => {
    const { row, media } = await profile(ctx, u, 25, true);
    if (!media) return;
    scanned.push(u);
    if (discoveredSet.has(u)) {
      if (row.data?.isBrand) return; // une marque, pas une créatrice
      discoveredRead++;
    }
    read.push({ u, media });
  });
  // Mots de la langue d'après toutes les légendes lues (« Attention », « Every » avec une
  // majuscule) : sans indice fort, ils ne sont pas pris pour un compte.
  const prose = proseWords(read.flatMap((r) => r.media.map((p) => p.caption)));
  // Ni les créatrices lues (roster, Scouting, découvertes) ni l'agence ne sont des marques.
  const notBrands = new Set([...ours, ...read.map((r) => r.u)]);
  for (const { u, media } of read) {
    for (const p of media) {
      diag.posts++;
      if (p.caption.trim()) diag.withText++;
      if (p.caption.includes("@")) diag.withAt++;
      const names = citedAll(p.caption, prose);
      if ([...names.values()].some((w) => w >= 2)) diag.withName++;
      for (const [m, w] of names) {
        if (notBrands.has(m) || m === u) continue;
        weightOf.set(m, (weightOf.get(m) ?? 0) + w);
        strongOf.set(m, Math.max(strongOf.get(m) ?? 0, w));
        const by = citedBy.get(m) ?? new Set<string>();
        by.add(u);
        citedBy.set(m, by);
        const list = found.get(m) ?? [];
        list.push({ c: u, roster: rosterSet.has(u), url: p.url, at: p.at, paid: isPaid(p.caption), likes: p.likes, comments: p.comments, cap: couper(p.caption, 300) });
        found.set(m, list);
      }
    }
  }
  const now = new Date().toISOString();
  if (scanned.length) await ctx.sb.from("ig_profiles").update({ scanned_at: now }).in("username", scanned);

  // Fusion avec le radar existant (un post n'est compté qu'une fois). Un nom n'est gardé
  // que si ses indices atteignent 2 ; un simple mot vu seulement avec des indices faibles
  // (préposition, mot long, hashtag) doit en plus être cité par deux créatrices.
  const keep = (b: string) => {
    if (KNOWN.has(b)) return true;
    if ((weightOf.get(b) ?? 0) < 2) return false;
    return !isPlainWord(b) || (strongOf.get(b) ?? 0) >= 2 || (citedBy.get(b)?.size ?? 0) >= 2;
  };
  const brands = [...found.keys()].filter(keep);
  const existing = new Map<string, { posts: RadarPost[] }>();
  for (let i = 0; i < brands.length; i += 200) {
    const { data } = await ctx.sb.from("ig_radar").select("brand, posts").in("brand", brands.slice(i, i + 200));
    for (const r of (data as { brand: string; posts: RadarPost[] }[] | null) ?? []) existing.set(r.brand, r);
  }
  const rows = brands.map((b) => {
    const byUrl = new Map<string, RadarPost>();
    for (const p of [...(existing.get(b)?.posts ?? []), ...(found.get(b) ?? [])]) byUrl.set(p.url || `${p.c}:${p.at}`, p);
    const posts = [...byUrl.values()].sort((x, y) => y.at.localeCompare(x.at)).slice(0, 40);
    return { brand: b, posts, last_seen: now };
  });
  // Par paquets de 200 ; un paquet refusé est réécrit marque par marque (_shared/ecritureLot.ts) :
  // seule la marque fautive est perdue, et elle revient au passage suivant (recalculée).
  const radar = await ecrireParLots(rows, 200, (lot) => ctx.sb.from("ig_radar").upsert(lot));
  diag.radarRefus = radar.refusees.length;
  if (radar.refusees.length) console.warn("ig-sourcing ig_radar", `${radar.refusees.length}/${rows.length} marque(s) refusée(s)`, radar.erreur);

  // Profil des marques (est-ce vraiment une marque ?), les plus citées d'abord.
  await loadCache(ctx, brands);
  const todo = brands
    .filter((b) => { const k = ctx.cache.get(b); return !k || age(k.at) > (k.why === "compte_perso" ? 30 : FRESH_DAYS) * DAY; })
    .sort((a, b) => (weightOf.get(b) ?? 0) - (weightOf.get(a) ?? 0))
    .slice(0, BRANDS_PER_SCAN);
  await each(ctx, todo, (b) => verifyBrand(ctx, b));
  // Puis les marques en attente des passages précédents, avec le quota qui reste.
  const backlog = inBudget(ctx) ? await verify(ctx) : null;
  return { creators: scanned.length, discovered: discoveredRead, dm: dmTodo.length, brands: brands.length, profiles: todo.length + (backlog?.verified ?? 0), rivals: rivalsRead, diag, stopped: ctx.stop || undefined };
}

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

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("Origin"));
  const res = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return res({ error: "methode" }, 405);

  const sb = getServiceClient();
  if (!(await caller(req, sb))) return res({ error: "non_autorise" }, 401);
  let body: { mode?: string; brand?: string; creator?: string; handles?: unknown; handle?: string; quota?: number } = {};
  try {
    body = (await req.json()) ?? {};
  } catch {
    body = {};
  }
  if (!metaReady()) return res({ error: "meta_non_configure" });
  // Seuil de pause : 80 % à la main ; le passage automatique toutes les 2 h envoie 60 pour
  // laisser de la marge aux recherches de l'agence pendant la journée.
  const quotaMax = Math.min(85, Math.max(30, Number(body.quota) || QUOTA_MAX));
  const ctx: Ctx = { sb, stop: "", t0: Date.now(), cache: new Map(), quotaMax, lus: 0 };
  // Table absente (SQL pas encore lancé) : on le dit clairement.
  const probe = await sb.from("ig_profiles").select("username").limit(1);
  if (probe.error) return res({ error: "migration_manquante" });

  const done = async (b: Record<string, unknown>) => res({ ...b, quota: await saveUsage(sb) });
  // Passages de fond (scan, vérification) : avant toute demande, le dernier relevé du quota
  // (ig_quota) dit si Meta bloque ou si le quota de l'heure dépasse déjà le plafond du radar.
  // La lecture des profils et l'import passent avant lui (_shared/quotaMeta.ts, audit du 24/11, M3).
  if (body.mode === "verify" || !body.mode || body.mode === "scan") {
    const attendre = await quotaAuDepart(sb, quotaMax);
    if (attendre) ctx.stop = attendre;
  }
  if (body.mode === "brand") return done(await fromBrand(ctx, String(body.brand ?? "")));
  if (body.mode === "list") return done(await fromList(ctx, Array.isArray(body.handles) ? body.handles : []));
  if (body.mode === "similar") return done(await similar(ctx, String(body.creator ?? "")));
  if (body.mode === "collabs") return done(await collabs(ctx, String(body.creator ?? "")));
  if (body.mode === "verify") return done(await verify(ctx));
  if (body.mode === "rivals") return done(await rivals(ctx, body.handle ? String(body.handle) : undefined));
  const out = await scan(ctx);
  console.log("ig-sourcing scan", JSON.stringify({ ...out, ms: Date.now() - ctx.t0 }));
  return done(out);
});
