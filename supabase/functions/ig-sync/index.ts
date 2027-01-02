// ============================================================================
// ig-sync/index.ts : chiffres Instagram mis à jour tout seuls, chaque jour.
// ----------------------------------------------------------------------------
// Via l'outil officiel de Meta (_shared/instagram.ts, comptes PRO seulement) :
//   0. Jetons des comptes connectés (passage complet) : prolongés pour TOUS avant le
//      reste (prolongerJetons), date recopiée dans creators.ig.link.expires.
//   1. Roster : abonnés, engagement public (12 derniers posts), posts/semaine,
//      dernier post, relevé quotidien des abonnés → creators.ig. Les abonnés
//      remplacent aussi creators.followers (si Instagram est le réseau principal)
//      et la ligne Instagram du media kit (mediakit.platforms).
//      Si la créatrice a connecté SON Instagram (ig-connect) : couverture, vues,
//      interactions (28 j) et audience (âge, genre, villes, pays), reportées
//      aussi dans son media kit.
//   2. Collabs (étape 4 et plus) : repère dans les derniers posts de la créatrice
//      ceux qui citent la marque (@, # ou nom) depuis le début de la collab →
//      collabs.ig.posts (lien, date, likes, commentaires ; + couverture,
//      enregistrements, partages, vues si elle a connecté son compte).
//   3. Marques (contacts avec un @Instagram) : abonnés, rythme, dernier post →
//      contacts.ig (une fois par semaine, 20 marques par passage).
//   4. Conformité (passage complet) : les posts lus à l'étape 1 passent la règle de
//      _shared/conformite.ts (mention « Collaboration commerciale » manquante, marque
//      concurrente pendant une exclusivité). Chaque nouvel incident (une fois par post et
//      par type) devient une tâche interne de priorité haute et entre dans le journal
//      `conformiteIncidents` du blob agence (compté par le tableau du lundi).
//
// Entrée (POST JSON) : {} = tout (cron quotidien) ; { scope: "creator" |
// "collab" | "contact", id } = une seule fiche (bouton « Actualiser » de l'app),
// la réponse contient alors { ig } à jour.
// AUTH : verify_jwt = false (config.toml) ; Bearer CRON_SECRET (cron) OU JWT agence.
// ============================================================================

import { lienDuCompte, type CompteRelie } from "../_shared/igConnexion.ts";
import { igSansDonneesPrivees } from "../_shared/igSuppression.ts";
import { ratioPct } from "../_shared/engagementRate.ts";
import { ajouterMarques, ETAPE_PUBLIEE } from "../_shared/mediakitMarques.ts";
import { CRON_SECRET, corsHeaders, getServiceClient, timingSafeEqualStr } from "../_shared/google.ts";
import { discover, postsAvant, discoverImages, engagementRate, igUser, metaReady, postsPerWeek, saveUsage, type IgPost, type IgProfile, type IgResult } from "../_shared/instagram.ts";
import { accountTotals, audience, freshToken, loginReady, ownMediaImages, postInsights, recentReels, refreshIfDue, type IgAccount, type Split } from "../_shared/instagram-login.ts";
import { buildFeed, feedDir, feedThumbPath, missingThumbs, staleThumbs, type FeedPost, type PostStats } from "../_shared/igFeed.ts";
import { brandMatcher } from "../_shared/collabPosts.ts";
import { isMain, markStatsMonth, recordAutoMeasure } from "../_shared/autoStats.ts";
import { readAppState } from "../_shared/appState.ts";
import { readExclusivites } from "../_shared/exclusivites.ts";
import { couper, texteSur } from "../_shared/texteSur.ts";
import { incidentsConformite, journalEntry, journalStale, readJournal, tacheBloc, tacheTitre, JOURNAL_KEY, type Incident, type JournalEntry, type MarqueConnue } from "../_shared/conformite.ts";
import { aRemonter, remonteAssez, vuesDuJour } from "../_shared/vuesReels.ts";
import { planDemandes, TITRE_DEMANDE, type CreateurPublic } from "../_shared/demandesPublic.ts";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { toutLire } from "../_shared/toutLire.ts";
import { marquesDuPassage } from "../_shared/igPassage.ts";

// Motif ilike EXACT : « _ » et « % » d'un nom ne servent pas de jokers.
const exactName = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

type Json = Record<string, unknown>;
type CreatorRow = { id: string; name: string; handle: string | null; platform: string | null; instagram: string | null; status: string | null; mediakit: Json | null; ig: Json | null };
type CollabRow = { id: string; brand: string; creator: string | null; step: number; status: string; created_at: string; ig: Json | null };
type ContactRow = { id: string; brand: string; instagram: string | null; ig: Json | null };

const DAY = 86400000;
const CREATOR_COLS = "id, name, handle, platform, instagram, status, mediakit, ig";
const COLLAB_COLS = "id, brand, creator, step, status, created_at, ig";
const BRANDS_PER_RUN = 20; // Meta limite les demandes par heure

const today = () => new Date().toISOString().slice(0, 10);
const fmtInt = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const frPct = (n: number) => String(n).replace(".", ",");
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const age = (iso: unknown) => (typeof iso === "string" && iso ? Date.now() - Date.parse(iso) : Infinity);

/** @ Instagram d'une créatrice : colonne instagram, sinon handle si son réseau principal est Instagram. */
function creatorHandle(c: CreatorRow): string {
  // Le @ de la fiche sert aussi quand la plateforme n'est pas renseignée (sinon « sans handle »
  // alors que le @ est là). Plateforme TikTok ou YouTube : le @ n'est pas un compte Instagram.
  const p = (c.platform ?? "").toLowerCase();
  return igUser(c.instagram) || (!p || p.includes("insta") ? igUser(c.handle) : "");
}
function mainIsInstagram(c: CreatorRow): boolean {
  const p = (c.platform ?? "").toLowerCase();
  return p ? p.includes("insta") : !!igUser(c.instagram);
}

/** Relevé d'abonnés : un point par jour, 400 jours max. */
function pushDay(hist: unknown, n: number): { d: string; f: number }[] {
  const d = today();
  const list = Array.isArray(hist) ? (hist as { d?: string; f?: number }[]).filter((x) => x?.d && x.d !== d) : [];
  return [...(list as { d: string; f: number }[]), { d, f: n }].slice(-400);
}

type Ctx = {
  sb: SupabaseClient;
  stop: string; // raison d'arrêt (jeton Meta, limite) : plus aucun appel ensuite
  t0: number;
  profiles: Map<string, Promise<IgResult>>;
  accounts: Map<string, IgAccount>;
  brandHandles: Map<string, string[]>;
  /** Pages de posts anciens lues dans ce passage (vues lissées sur trois mois). */
  pages: number;
  /** Posts lus à l'instant, par créatrice (id) : pour la conformité. */
  media: Map<string, IgPost[]>;
  /** Marques des collabs publiées, par créateur (nom en minuscules) : lues une fois par passage. */
  marques?: Promise<Map<string, string[]>>;
};

/** Marques des collabs publiées (étape 7 ou plus), par créateur. Vide si la lecture échoue. */
function marquesPubliees(ctx: Ctx): Promise<Map<string, string[]>> {
  ctx.marques ??= (async () => {
    const out = new Map<string, string[]>();
    const { data, error } = await ctx.sb.from("collabs").select("brand, creator, step").gte("step", ETAPE_PUBLIEE);
    if (error) {
      console.error("ig-sync marques", error.message);
      return out;
    }
    for (const r of (data ?? []) as { brand: string | null; creator: string | null }[]) {
      const k = (r.creator ?? "").trim().toLowerCase();
      if (!k || !r.brand?.trim()) continue;
      out.set(k, [...(out.get(k) ?? []), r.brand.trim()]);
    }
    return out;
  })();
  return ctx.marques;
}
const inBudget = (ctx: Ctx) => !ctx.stop && Date.now() - ctx.t0 < 110_000; // marge sous la limite de 150 s

/** business discovery, une fois par @ et par passage (créatrice + ses collabs). */
function profileOf(ctx: Ctx, handle: string): Promise<IgResult> {
  const key = handle.toLowerCase();
  if (ctx.stop) return Promise.resolve({ ok: false, why: ctx.stop });
  let p = ctx.profiles.get(key);
  if (!p) {
    p = discover(handle, 25).then((r) => {
      if (!r.ok && r.stop) ctx.stop = r.why;
      return r;
    });
    ctx.profiles.set(key, p);
  }
  return p;
}

/** Applique `fn` à chaque élément, 3 à la fois, tant qu'il reste du temps. */
async function each<T>(ctx: Ctx, items: T[], fn: (t: T) => Promise<unknown>): Promise<number> {
  let i = 0;
  let done = 0;
  const worker = async () => {
    while (i < items.length && inBudget(ctx)) {
      const t = items[i++];
      try {
        await fn(t);
        done++;
      } catch (e) {
        console.error("ig-sync", e);
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return done;
}

// ── Media kit : abonnés (+ vues et audience si compte connecté) ──────────────
const COUNTRY = (() => {
  try {
    return new Intl.DisplayNames(["fr"], { type: "region" });
  } catch {
    return null;
  }
})();
const top = (s: Split | undefined, n: number) => (s ?? []).filter((x) => x.pct > 0).slice(0, n);

function updateKit(mk: Json, ig: Json): Json | null {
  if (!Array.isArray(mk.platforms)) return null;
  const platforms = [...(mk.platforms as Json[])];
  const i = platforms.findIndex((p) => p?.key === "instagram");
  if (i === -1) return null; // pas de ligne Instagram dans ce kit : on n'en crée pas
  const block: Json = { ...platforms[i] };
  if (typeof ig.followers === "number" && ig.followers > 0) block.followers = String(ig.followers);
  const ins = ig.insights as Json | undefined;
  let audienceOut = mk.audience as Json | undefined;
  if (ins) {
    if (typeof ins.views === "number" && ins.views > 0) block.views30j = String(ins.views);
    if (typeof ins.reelViews === "number" && ins.reelViews > 0) block.avgViews = String(ins.reelViews);
    // Engagement : interactions ÷ vues sur 28 jours, la même mesure que le calculateur
    // (recordAutoMeasure plus bas), écrite chaque jour comme pour TikTok.
    const er = typeof ins.interactions === "number" && typeof ins.views === "number" ? ratioPct(ins.interactions, ins.views) : null;
    if (er != null && er > 0) block.er = `${er.toFixed(2).replace(".", ",")}%`;
    const ages = top(ins.age as Split, 5);
    if (ages[0]) block.ageBracket = ages[0].label.replace("-", "–");
    const g = (ins.gender as Split | undefined) ?? [];
    const pct = (k: string) => g.find((x) => x.label === k)?.pct;
    const aud: Json = { ...(audienceOut ?? {}) };
    if (ages.length) aud.age = ages.map((a) => ({ label: `${a.label.replace("-", "–")} ans`, pct: frPct(a.pct) }));
    if (pct("F") !== undefined || pct("M") !== undefined) aud.gender = { femmes: frPct(pct("F") ?? 0), hommes: frPct(pct("M") ?? 0) };
    const cities = top(ins.city as Split, 5);
    if (cities.length) aud.villes = cities.map((c) => ({ name: c.label.split(",")[0].trim(), pct: frPct(c.pct) }));
    const countries = top(ins.country as Split, 5);
    if (countries.length) aud.pays = countries.map((c) => ({ name: COUNTRY?.of(c.label) ?? c.label, pct: frPct(c.pct) }));
    audienceOut = aud;
  }
  platforms[i] = block;
  const next = { ...mk, platforms, ...(audienceOut ? { audience: audienceOut } : {}) };
  return JSON.stringify(next) === JSON.stringify(mk) ? null : next;
}

// ── Ses posts plus anciens, pour lisser ses vues ─────────────────────────────
const PAGES_PAR_PASSAGE = 24;
/** Remonte jusqu'à trois mois, une seule fois par créateur ; les jours suivants, ses 25 derniers posts suffisent. */
async function postsAnciens(ctx: Ctx, handle: string, p: IgProfile, prev: Json): Promise<{ posts: IgPost[]; complet: boolean }> {
  if (!aRemonter(prev, Date.now())) return { posts: [], complet: true };
  const posts: IgPost[] = [];
  let lus = p.media, suite = p.suite ?? null;
  while (suite && !remonteAssez(lus, Date.now())) {
    if (!inBudget(ctx) || ctx.pages >= PAGES_PAR_PASSAGE) return { posts, complet: false };
    ctx.pages++;
    const r = await postsAvant(handle, suite);
    if ("why" in r) {
      if (r.stop) ctx.stop = r.why;
      return { posts, complet: false }; // repris au prochain passage
    }
    posts.push(...r.posts);
    lus = r.posts;
    suite = r.suite;
  }
  return { posts, complet: true };
}

// ── 1. Roster ────────────────────────────────────────────────────────────────
async function syncCreator(ctx: Ctx, c: CreatorRow): Promise<Json> {
  const prev = (c.ig ?? {}) as Json;
  const now = new Date().toISOString();
  const h = creatorHandle(c);
  const patch: Json = {};
  let next: Json;
  let media: IgPost[] | null = null; // derniers posts lus à l'instant (feed de « Mes stats »)
  if (!h) next = { ...prev, at: now, why: "sans_handle" };
  else {
    const r = await profileOf(ctx, h);
    if (!r.ok) next = { ...prev, at: now, why: r.why };
    else {
      const p = r.profile;
      media = p.media;
      ctx.media.set(c.id, p.media);
      const anciens = await postsAnciens(ctx, h, r.profile, prev);
      const last12 = p.media.slice(0, 12);
      next = {
        ...prev, at: now, ok: now, why: null,
        username: p.username, followers: p.followers, following: p.following, posts: p.posts,
        er: engagementRate(p.media, p.followers), perWeek: postsPerWeek(last12), lastPost: p.media[0]?.at ?? null,
        history: pushDay(prev.history, p.followers),
        // Les 25 derniers posts lus (chiffres seulement, sans légende ni image) : engagement
        // lissé de la grille de prix (page Tarifs, src/lib/prixGrille.ts). Le feed ne garde que 12 posts.
        recents: p.media.map((m) => ({ at: m.at, likes: m.likes, comments: m.comments })),
        // Ses vues habituelles, lissées sur trois mois (_shared/vuesReels.ts) : la seule base du coût pour
        // 1 000 vues montré à une marque. Meta n'a rien donné ce jour : le dernier relevé garde SA date.
        ...vuesDuJour([...p.media, ...anciens.posts], prev, now),
        reelsComplet: anciens.complet,
      };
      if (mainIsInstagram(c) && p.followers > 0) patch.followers = fmtInt(p.followers);
    }
  }
  // Statistiques privées : seulement si la créatrice a connecté son compte.
  const acc = ctx.accounts.get(c.id);
  let own: { token: string; igId: string } | null = null;
  if (acc && loginReady()) {
    const token = await freshToken(ctx.sb, acc);
    own = { token, igId: acc.ig_user_id };
    const [tot, aud, reels] = await Promise.all([accountTotals(token, acc.ig_user_id), audience(token, acc.ig_user_id), recentReels(token, acc.ig_user_id)]);
    if ("error" in tot) {
      next.insightsWhy = /token|session|oauth/i.test(tot.error) ? "jeton" : "insights";
      // Message de Meta gardé pour la carte Instagram de la fiche (vue agence seulement) :
      // sans lui, « insights » ne disait pas pourquoi (relevé le 01/12/2026 sur les deux
      // comptes reliés : autorisation instagram_manage_insights absente de la configuration).
      next.insightsErr = couper(tot.detail, 200);
      console.error("ig-sync statistiques privées", c.id, tot.detail);
    } else {
      next.insights = { at: now, reach: tot.reach, views: tot.views, interactions: tot.interactions, engaged: tot.engaged, ...(aud ?? {}), ...(reels ?? {}) };
      next.insightsWhy = null;
      next.insightsErr = null;
    }
  }
  if (media && inBudget(ctx)) {
    try {
      next.feed = await syncFeed(ctx, c, h, media, prev.feed, own);
    } catch (e) {
      console.error("ig-sync feed", c.name, e); // le feed d'hier reste affiché
    }
  }
  // État de la connexion relu juste avant d'écrire : le créateur a pu se connecter ou se déconnecter
  // pendant ce passage. Lecture ratée : on garde ce que la fiche disait.
  const { data: compte, error: eCompte } = await ctx.sb.from("ig_accounts").select("username, connected_at, expires_at").eq("creator_id", c.id).maybeSingle<CompteRelie>();
  if (eCompte) console.error("ig-sync état de connexion", c.id, eCompte.message);
  else if (compte) next.link = lienDuCompte(prev.link, compte);
  else if (acc) next = igSansDonneesPrivees(next); // déconnecté pendant le passage : rien de privé ne revient
  else if (prev.link) next.link = null;
  if (c.mediakit && typeof c.mediakit === "object") {
    // Marques des collabs publiées (une seule fois chacune), puis chiffres Instagram.
    const avecMarques = ajouterMarques(c.mediakit, (await marquesPubliees(ctx)).get(c.name.trim().toLowerCase()) ?? []);
    const base = avecMarques ?? (c.mediakit as Json);
    const kit = updateKit(base, next) ?? avecMarques;
    if (kit) patch.mediakit = kit;
  }
  patch.ig = next;
  const { error } = await ctx.sb.from("creators").update(patch).eq("id", c.id);
  if (error) console.error("ig-sync creators", c.name, error.message);

  // Compte CONNECTÉ (statistiques privées reçues à l'instant) : mesure d'engagement du mois
  // sur les vues, comme le calculateur, et « stats du mois à jour » si Instagram est son
  // réseau principal (couverture, vues et audience arrivent toutes seules : rien à demander).
  const ins = next.insights as Json | undefined;
  if (!error && ins && ins.at === now && typeof ins.views === "number" && ins.views > 0 && typeof ins.interactions === "number") {
    await recordAutoMeasure(ctx.sb, { id: c.id, name: c.name, platform: c.platform ?? null }, {
      platform: "instagram", er: ratioPct(ins.interactions, ins.views) ?? 0,
      followers: typeof next.followers === "number" ? next.followers : null,
      detail: "Relevé automatique Instagram : interactions ÷ vues sur les 28 derniers jours (statistiques du compte connecté)",
    });
    if (isMain(c.platform, "instagram")) await markStatsMonth(ctx.sb, c.id);
  }
  return next;
}

// ── 1 bis. Feed de « Mes stats » : 12 derniers posts, chiffres et images ──────
const FEED_BUCKET = "avatars"; // public, images seulement (les posts sont publics sur Instagram)
const THUMB_MAX = 3 * 1024 * 1024;

/** Copie une image de Meta (adresse qui expire) dans le bucket ; false si rien n'est copié. */
async function copyImage(sb: SupabaseClient, src: string, path: string): Promise<boolean> {
  try {
    const r = await fetch(src, { signal: AbortSignal.timeout(10_000) });
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !type.startsWith("image/")) return false;
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (!bytes.length || bytes.length > THUMB_MAX) return false;
    const { error } = await sb.storage.from(FEED_BUCKET).upload(path, bytes, { contentType: type, upsert: true });
    return !error;
  } catch {
    return false;
  }
}

async function syncFeed(ctx: Ctx, c: CreatorRow, handle: string, media: IgPost[], prevFeed: unknown, own: { token: string; igId: string } | null): Promise<FeedPost[]> {
  const posts = media.slice(0, 12);
  // Chiffres privés de chaque post : seulement si la créatrice a connecté son compte.
  const stats = new Map<string, PostStats | null>();
  if (own) {
    const got = await Promise.all(posts.map(async (p) => [p.id, await postInsights(own.token, p.id)] as const));
    for (const [id, s] of got) stats.set(id, s);
  }
  // Images : seulement celles des nouveaux posts (déjà copiées sinon).
  const thumbs = new Map<string, string>();
  const need = missingThumbs(posts, prevFeed);
  if (need.length) {
    const images = own ? await ownMediaImages(own.token, own.igId) : new Map<string, string>();
    if (need.some((id) => !images.has(id)) && !ctx.stop) for (const [k, v] of await discoverImages(handle)) if (!images.has(k)) images.set(k, v);
    const todo = need.filter((id) => images.has(id));
    for (let i = 0; i < todo.length; i += 4) {
      await Promise.all(todo.slice(i, i + 4).map(async (id) => {
        const path = feedThumbPath(c.id, id);
        if (await copyImage(ctx.sb, images.get(id) as string, path)) thumbs.set(id, path);
      }));
    }
  }
  const feed = buildFeed(posts, prevFeed, stats, thumbs);
  // Ménage : les images des posts sortis du feed.
  const dir = feedDir(c.id);
  const { data: files } = await ctx.sb.storage.from(FEED_BUCKET).list(dir, { limit: 100 });
  const drop = staleThumbs(dir, (files ?? []).map((f) => f.name), feed);
  if (drop.length) await ctx.sb.storage.from(FEED_BUCKET).remove(drop);
  return feed;
}

// ── 2. Collabs : publications de la marque ───────────────────────────────────
// Le post cite-t-il la marque ? Règle dans _shared/collabPosts.ts (brandMatcher).

async function syncCollab(ctx: Ctx, col: CollabRow, creator: CreatorRow | undefined): Promise<Json> {
  const prev = (col.ig ?? {}) as Json;
  const now = new Date().toISOString();
  const h = creator ? creatorHandle(creator) : "";
  let next: Json;
  if (!creator) next = { ...prev, at: now, why: "sans_createur" };
  else if (!h) next = { ...prev, at: now, why: "sans_handle" };
  else {
    const r = await profileOf(ctx, h);
    if (!r.ok) next = { ...prev, at: now, why: r.why };
    else {
      const since = (Date.parse(col.created_at) || 0) - 3 * DAY;
      const match = brandMatcher(col.brand, ctx.brandHandles.get(norm(col.brand).trim()) ?? []);
      const posts = new Map(((prev.posts as Json[] | undefined) ?? []).map((p) => [String(p.id), p]));
      for (const p of r.profile.media as IgPost[]) {
        if (Date.parse(p.at) < since || !match(p.caption)) continue;
        posts.set(p.id, {
          ...(posts.get(p.id) ?? {}),
          id: p.id, url: p.url, at: p.at, type: p.type, product: p.product,
          likes: p.likes, comments: p.comments, caption: couper(p.caption, 160), // sans casser d'emoji (_shared/texteSur.ts)
        });
      }
      const list = [...posts.values()].sort((a, b) => String(a.at).localeCompare(String(b.at)));
      const acc = ctx.accounts.get(creator.id);
      if (acc && loginReady() && list.length) {
        const token = await freshToken(ctx.sb, acc);
        for (const p of list.slice(-10)) {
          const ins = await postInsights(token, String(p.id));
          // Seules les mesures reçues remplacent les anciennes (une réponse partielle n'efface rien).
          if (ins) Object.assign(p, Object.fromEntries(Object.entries(ins).filter(([, v]) => v !== undefined)), { insAt: now });
        }
      }
      next = { at: now, ok: now, why: null, posts: list };
    }
  }
  const { error } = await ctx.sb.from("collabs").update({ ig: next }).eq("id", col.id);
  if (error) console.error("ig-sync collabs", col.id, error.message);
  return next;
}

// ── 3. Marques ───────────────────────────────────────────────────────────────
/** À rafraîchir ? 7 j si trouvée, 30 j si compte perso / nom invalide, 1 j sinon. */
function brandStale(ig: Json | null): boolean {
  if (!ig?.at) return true;
  const why = String(ig.why ?? "");
  const wait = !why ? 7 : why === "compte_perso" || why === "nom_invalide" ? 30 : 1;
  return age(ig.at) > wait * DAY - 3600000;
}

async function syncContact(ctx: Ctx, ct: ContactRow): Promise<Json> {
  const prev = (ct.ig ?? {}) as Json;
  const now = new Date().toISOString();
  const h = igUser(ct.instagram);
  let next: Json;
  if (!h) next = { at: now, why: "nom_invalide" };
  else {
    const r = await profileOf(ctx, h);
    if (!r.ok) next = { ...prev, at: now, why: r.why };
    else {
      const p = r.profile;
      const last12 = p.media.slice(0, 12);
      next = {
        at: now, ok: now, why: null, username: p.username, name: texteSur(p.name), website: p.website,
        followers: p.followers, posts: p.posts, er: engagementRate(p.media, p.followers), perWeek: postsPerWeek(last12),
        lastPost: p.media[0] ? { at: p.media[0].at, url: p.media[0].url } : null,
      };
    }
  }
  const { error } = await ctx.sb.from("contacts").update({ ig: next }).eq("id", ct.id);
  if (error) console.error("ig-sync contacts", ct.id, error.message);
  return next;
}

// ── 4. Conformité : mention manquante, conflit d'exclusivité ─────────────────
// Règle dans _shared/conformite.ts. Tâche INTERNE (sans créateur, comme « Tâche agence » de
// la to-do) : une seule tâche ouverte par créatrice, marque et type ; un nouveau post fautif
// s'ajoute à sa description. Journal : clé `conformiteIncidents` du blob (id = post:type).
const sansColonne = (msg: string) => /creators|attachments/i.test(msg);
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" });

async function writeTodo(sb: SupabaseClient, titre: string, list: Incident[]): Promise<boolean> {
  const { data: open } = await sb.from("todos").select("id, descr").eq("text", titre).eq("done", false).limit(1);
  const cur = ((open as { id: string; descr: string | null }[] | null) ?? [])[0];
  if (cur) {
    const add = list.filter((i) => !(cur.descr ?? "").includes(i.url)).map(tacheBloc);
    if (!add.length) return true;
    const { error } = await sb.from("todos").update({ descr: [cur.descr ?? "", ...add].filter(Boolean).join("\n\n") }).eq("id", cur.id);
    if (error) console.error("ig-sync conformité tâche", error.message);
    return !error;
  }
  const { data: top } = await sb.from("todos").select("sort_order").order("sort_order", { ascending: true }).limit(1);
  const row: Record<string, unknown> = {
    text: titre,
    descr: list.map(tacheBloc).join("\n\n"),
    due: today(),
    priority: "haute",
    tag: "AGENCE",
    creator: null,
    creators: [],
    source: "agency",
    status: "À faire",
    done: false,
    sort_order: ((top as { sort_order: number }[] | null)?.[0]?.sort_order ?? 0) - 1,
    attachments: list.map((i) => ({ name: `Post du ${shortDay(i.at)}`, size: "", path: i.url })),
  };
  let { error } = await sb.from("todos").insert(row);
  if (error && sansColonne(error.message)) {
    delete row.creators;
    delete row.attachments;
    ({ error } = await sb.from("todos").insert(row));
  }
  if (error) console.error("ig-sync conformité tâche", error.message);
  return !error;
}

async function syncConformite(ctx: Ctx, creators: CreatorRow[]): Promise<{ incidents: number; error?: string }> {
  const now = new Date();
  let st: Record<string, unknown>;
  try {
    st = await readAppState(ctx.sb); // fail-closed : sans journal lisible, pas de tâche (sinon doublons)
  } catch (e) {
    return { incidents: 0, error: (e as Error).message };
  }
  const journal = readJournal(st[JOURNAL_KEY]);
  const exclusivites = readExclusivites(st.exclusivites);
  const [cols, cts] = await Promise.all([
    ctx.sb.from("collabs").select("brand, creator, created_at").in("status", ["active", "gagnee"]).gte("created_at", new Date(Date.now() - 365 * DAY).toISOString()),
    toutLire<{ brand: string; instagram: string | null; tag: string | null }>((de, a) => ctx.sb.from("contacts").select("brand, instagram, tag").not("brand", "is", null).order("id").range(de, a)),
  ]);
  if (cols.error || cts.error) return { incidents: 0, error: (cols.error ?? cts.error)?.message };
  const marques: MarqueConnue[] = ((cts.data as { brand: string; instagram: string | null; tag: string | null }[] | null) ?? [])
    .map((b) => ({ brand: b.brand, handles: igUser(b.instagram) ? [igUser(b.instagram)] : [], tags: b.tag ? [b.tag] : [] }));
  const collabs = (cols.data as { brand: string; creator: string | null; created_at: string }[] | null) ?? [];

  const found: Incident[] = [];
  for (const c of creators) {
    const media = ctx.media.get(c.id);
    if (!media?.length) continue;
    found.push(...incidentsConformite({
      creator: c.name,
      posts: media.map((p) => ({ id: p.id, url: p.url, at: p.at, caption: p.caption, product: p.product })),
      collabs: collabs.filter((x) => sameName(x.creator, c.name)).map((x) => ({ brand: x.brand, since: x.created_at })),
      exclusivites, marques, now,
    }));
  }
  const fresh = found.filter((i) => !journal[i.id]);
  const byTitle = new Map<string, Incident[]>();
  for (const i of fresh) byTitle.set(tacheTitre(i), [...(byTitle.get(tacheTitre(i)) ?? []), i]);
  const set: Record<string, JournalEntry> = {};
  for (const [titre, list] of byTitle) {
    if (await writeTodo(ctx.sb, titre, list)) for (const i of list) set[i.id] = journalEntry(i, now);
  }
  // Toujours écrit (même vide) : la clé existe, le tableau du lundi affiche 0 et non « non mesuré ».
  const { error } = await ctx.sb.rpc("app_state_merge", { p_key: JOURNAL_KEY, p_set: set, p_remove: journalStale(journal, now) });
  if (error) return { incidents: Object.keys(set).length, error: error.message };
  return { incidents: Object.keys(set).length };
}

// ── 5. Âge et villes du public : demander une capture quand la dernière a trop vieilli ──
// Meta ne donne le public qu'au compte connecté. Règle dans _shared/demandesPublic.ts : UNE tâche pour
// Marc, qui se met à jour et se coche toute seule. Avant le SQL 2027-01-01-dossiers-createurs : rien.
async function syncDemandesPublic(sb: SupabaseClient, creators: CreatorRow[]): Promise<string> {
  const [rel, ta, pr] = await Promise.all([
    sb.from("releves_createurs").select("creator_id, releve_le").eq("reseau", "instagram").eq("chiffre", "public").order("releve_le", { ascending: false }).limit(2000),
    sb.from("todos").select("id, descr, done, done_at").eq("text", TITRE_DEMANDE).order("created_at", { ascending: false }).limit(20),
    sb.from("profiles").select("user_id, display_name").eq("role", "agency"),
  ]);
  if (rel.error || ta.error) return "attente"; // jamais de tâche sur une lecture ratée
  const dernier = new Map<string, string>();
  for (const r of (rel.data ?? []) as { creator_id: string; releve_le: string }[]) if (!dernier.has(r.creator_id)) dernier.set(r.creator_id, r.releve_le);
  const liste: CreateurPublic[] = creators.filter((c) => creatorHandle(c) && !/^zzz/i.test(c.name)).map((c) => {
    const ins = c.ig?.insights as Json | undefined;
    return { nom: c.name, public: [dernier.get(c.id) ?? "", Array.isArray(ins?.age) && typeof ins.at === "string" ? ins.at.slice(0, 10) : ""].sort().pop() || null };
  });
  const plan = planDemandes(liste, (ta.data ?? []) as { id: string; descr: string | null; done: boolean | null; done_at: string | null }[], today());
  if (plan.action === "rien") return "rien";
  const t = sb.from("todos");
  let r: { error: { message: string } | null };
  if (plan.action === "creer") {
    const marc = ((pr.data ?? []) as { user_id: string; display_name: string | null }[]).filter((x) => /^marc\b/i.test(x.display_name ?? ""));
    const ligne = { text: TITRE_DEMANDE, descr: plan.descr, due: plan.due, priority: "moyenne", tag: "AGENCE", creator: null, creators: [], source: "agency", status: "À faire", done: false };
    r = await t.insert(marc.length === 1 ? { ...ligne, assignee: marc[0].user_id } : ligne);
  } else if (plan.action === "modifier") r = await t.update({ descr: plan.descr }).eq("id", plan.id);
  else r = await t.update({ done: true, status: "Fait", done_at: new Date().toISOString() }).eq("id", plan.id);
  if (r.error) console.error("ig-sync demandes de captures", r.error.message);
  return r.error ? "erreur" : plan.action;
}

// ── 0. Jetons des comptes connectés ──────────────────────────────────────────
/**
 * Prolonge, à CHAQUE passage du cron, le jeton de TOUS les comptes connectés (même
 * créatrice inactive, même si Meta coupe la lecture des profils ou si le temps
 * manque ensuite) et recopie la nouvelle date dans creators.ig.link.expires. Un jeton
 * que Meta refuse de prolonger garde sa date : l'espace créatrice affiche « Reconnecte
 * ton Instagram » à moins de 7 jours, et la fiche agence l'état (_shared/igConnexion).
 */
async function prolongerJetons(ctx: Ctx): Promise<{ prolonges: number; refus: number }> {
  let prolonges = 0;
  let refus = 0;
  if (!loginReady()) return { prolonges, refus };
  for (const acc of ctx.accounts.values()) {
    const r = await refreshIfDue(ctx.sb, acc);
    if (r.error) {
      refus++;
      console.error("ig-sync jeton", acc.creator_id, r.error);
    }
    if (!r.refreshed) continue;
    prolonges++;
    const { data: c } = await ctx.sb.from("creators").select("ig").eq("id", acc.creator_id).maybeSingle<{ ig: Json | null }>();
    const link = c?.ig?.link;
    if (link && typeof link === "object") {
      await ctx.sb.from("creators").update({ ig: { ...(c?.ig ?? {}), link: { ...(link as Json), expires: acc.expires_at } } }).eq("id", acc.creator_id);
    }
  }
  return { prolonges, refus };
}

// ── Chargements communs ──────────────────────────────────────────────────────
async function loadShared(ctx: Ctx) {
  const [acc, brands] = await Promise.all([
    ctx.sb.from("ig_accounts").select("creator_id, ig_user_id, username, token, expires_at, refreshed_at"),
    toutLire<{ brand: string; instagram: string }>((de, a) => ctx.sb.from("contacts").select("brand, instagram").not("instagram", "is", null).order("id").range(de, a)),
  ]);
  for (const a of (acc.data as IgAccount[] | null) ?? []) ctx.accounts.set(a.creator_id, a);
  for (const b of brands.data) {
    const u = igUser(b.instagram);
    if (!u) continue;
    const k = norm(b.brand ?? "").trim();
    ctx.brandHandles.set(k, [...new Set([...(ctx.brandHandles.get(k) ?? []), u])]);
  }
}
const sameName = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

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
  let body: { scope?: string; id?: string } = {};
  try {
    body = (await req.json()) ?? {};
  } catch {
    body = {};
  }
  if (!metaReady()) return res({ error: "meta_non_configure" });

  const ctx: Ctx = { sb, stop: "", t0: Date.now(), profiles: new Map(), accounts: new Map(), brandHandles: new Map(), media: new Map(), pages: 0 };
  await loadShared(ctx);
  const id = typeof body.id === "string" ? body.id : "";

  // ── Une seule fiche (bouton « Actualiser ») ──
  if (body.scope === "creator" && id) {
    const { data: c, error } = await sb.from("creators").select(CREATOR_COLS).eq("id", id).maybeSingle<CreatorRow>();
    if (error || !c) return res({ error: error ? "migration_manquante" : "introuvable" }, error ? 500 : 404);
    const ig = await syncCreator(ctx, c);
    const { data: cols } = await sb.from("collabs").select(COLLAB_COLS).in("status", ["active", "gagnee"]).gte("step", 4);
    for (const col of ((cols as CollabRow[] | null) ?? []).filter((x) => sameName(x.creator, c.name))) await syncCollab(ctx, col, c);
    return res({ ig, stopped: ctx.stop || undefined, quota: await saveUsage(sb) });
  }
  if (body.scope === "collab" && id) {
    const { data: col, error } = await sb.from("collabs").select(COLLAB_COLS).eq("id", id).maybeSingle<CollabRow>();
    if (error || !col) return res({ error: error ? "migration_manquante" : "introuvable" }, error ? 500 : 404);
    const { data: cs } = await sb.from("creators").select(CREATOR_COLS).ilike("name", exactName((col.creator ?? "").trim()) || "∅");
    const ig = await syncCollab(ctx, col, ((cs as CreatorRow[] | null) ?? [])[0]);
    return res({ ig, stopped: ctx.stop || undefined, quota: await saveUsage(sb) });
  }
  if (body.scope === "contact" && id) {
    const { data: ct, error } = await sb.from("contacts").select("id, brand, instagram, ig").eq("id", id).maybeSingle<ContactRow>();
    if (error || !ct) return res({ error: error ? "migration_manquante" : "introuvable" }, error ? 500 : 404);
    const ig = await syncContact(ctx, ct);
    return res({ ig, stopped: ctx.stop || undefined, quota: await saveUsage(sb) });
  }

  // ── Passage complet (cron) ──
  const jetons = await prolongerJetons(ctx); // avant tout le reste : ne dépend ni du temps ni de Meta
  const { data: cr, error: crErr } = await sb.from("creators").select(CREATOR_COLS);
  if (crErr) return res({ error: "migration_manquante", detail: crErr.message }, 500);
  const creators = ((cr as CreatorRow[] | null) ?? []).filter((c) => (c.status ?? "actif").toLowerCase() !== "inactif");
  // Les plus anciennes d'abord : si le temps manque, les suivantes passent demain en tête.
  creators.sort((a, b) => age(b.ig?.at) - age(a.ig?.at));
  const nCreators = await each(ctx, creators, (c) => syncCreator(ctx, c));

  const { data: cols } = await sb.from("collabs").select(COLLAB_COLS).in("status", ["active", "gagnee"]).gte("step", 4)
    .gte("created_at", new Date(Date.now() - 365 * DAY).toISOString());
  const byName = new Map(creators.map((c) => [c.name.trim().toLowerCase(), c]));
  const nCollabs = await each(ctx, (cols as CollabRow[] | null) ?? [], (col) => syncCollab(ctx, col, byName.get((col.creator ?? "").trim().toLowerCase())));

  // Conformité : aucun appel à Meta (les posts sont déjà lus), donc même si le temps manque.
  let conformite: { incidents: number; error?: string };
  try {
    conformite = await syncConformite(ctx, creators);
  } catch (e) {
    conformite = { incidents: 0, error: (e as Error).message };
  }
  if (conformite.error) console.error("ig-sync conformité", conformite.error);

  const captures = await syncDemandesPublic(sb, creators).catch((e) => (console.error("ig-sync demandes de captures", e), "erreur"));

  const { data: cts } = await toutLire<ContactRow>((de, a) => sb.from("contacts").select("id, brand, instagram, ig").not("instagram", "is", null).order("id").range(de, a));
  const brands = cts.filter((c) => igUser(c.instagram) && brandStale(c.ig));
  const nContacts = await each(ctx, marquesDuPassage(brands, (c) => age(c.ig?.at), BRANDS_PER_RUN), (ct) => syncContact(ctx, ct));

  const out = { jetons, creators: nCreators, collabs: nCollabs, contacts: nContacts, conformite, captures, pages: ctx.pages, stopped: ctx.stop || undefined, ms: Date.now() - ctx.t0 };
  console.log("ig-sync", JSON.stringify(out));
  return res({ ...out, quota: await saveUsage(sb) });
});
