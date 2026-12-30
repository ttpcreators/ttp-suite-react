// ============================================================================
// _shared/rappelsCreateursDb.ts : lectures et envoi des rappels du matin aux créateurs.
// ----------------------------------------------------------------------------
// Règles : _shared/rappelsCreateurs.ts. Appelée par daily-digest au passage de 8 h à Paris
// (jamais sous `force`), avec le client serveur. Seuls les créateurs qui ont activé les
// notifications (push_subscriptions) sont lus. Ne lève jamais : une lecture indispensable
// ratée (fiches, briefs, collabs, journal) arrête tout et rien ne part.
//
// Avant le SQL 2026-11-30-rappels-createurs.sql :
//   • colonne creators.rappels_matin absente : tous les rappels sont actifs ;
//   • table rappels_createurs absente : pas de journal, l'unicité vient du seul passage de
//     8 h (le cron tape à 6 h et 7 h UTC, un seul des deux tombe à 8 h à Paris).
// Avec le SQL, chaque rappel est d'abord noté (clé créateur + jour) : un second passage le
// même jour ne renvoie rien.
// ============================================================================

import { CONTENU_JOURS, choisirRappel, messageRappel, type Rappel, type RappelType, type RcBrief, type RcCollab, type RcDoc, type RcEtape, type RcPost } from "./rappelsCreateurs.ts";
import { lireAvecPublication } from "./publication.ts";

// deno-lint-ignore no-explicit-any
type Sb = { from: (table: string) => any };
type DbError = { code?: string; message?: string } | null;
type Res<T> = { data: T[] | null; error: DbError };
type Langue = "fr" | "en";

export type MessageRappel = { title: string; body: string; url: string; tag: string };
/** Envoi au créateur (daily-digest : pushToCreator). */
export type EnvoiRappel = (createur: string, lang: Langue, msg: MessageRappel) => Promise<{ sent: number; total: number }>;

export type RappelPrevu = { createur: string; lang: Langue; rappel: Rappel };

export type BilanRappels = {
  /** Créateurs avec au moins un appareil abonné. */
  abonnes: number;
  /** Créateurs qui ont coupé les rappels (creators.rappels_matin). */
  coupes: number;
  /** Rappels choisis ce matin. */
  rappels: number;
  /** Notifications parties (appareils). */
  envoyes: number;
  /** Déjà notés dans le journal aujourd'hui. */
  dejaFaits: number;
  erreurs: number;
  /** Journal anti-doublon présent (table rappels_createurs). */
  journal: boolean;
  parType: Partial<Record<RappelType, number>>;
  arret?: string;
};

const TOUS = "id,brand,due,status,creator";
const LECTURE = ",read_at,concept,concept_status";

/** Colonne pas encore créée en prod. */
export const colonneAbsente = (e: DbError, col: string) =>
  !!e && (e.code === "42703" || e.code === "PGRST204" || (new RegExp(col).test(e.message ?? "") && /column|schema cache|does not exist/i.test(e.message ?? "")));
/** Table pas encore créée en prod. */
export const tableAbsente = (e: DbError, table: string) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || (new RegExp(table).test(e.message ?? "") && /does not exist|schema cache|could not find/i.test(e.message ?? "")));

export function isoMoins(aujourdhui: string, jours: number): string {
  const [y, m, d] = aujourdhui.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - jours)).toISOString();
}
export const groupe = <T extends { creator?: string | null }>(rows: T[]) => {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = String(r.creator ?? "");
    m.set(k, [...(m.get(k) ?? []), r]);
  }
  return m;
};

/** Dépôts « contenu » des 30 derniers jours de ces créateurs ; null : illisibles. */
export async function lireContenus(sb: Sb, createurs: string[], aujourdhui: string): Promise<(RcDoc & { creator: string })[] | null> {
  const COLS = "creator,type,name,path,created_at";
  const lire = (cols: string) =>
    sb.from("documents").select(cols).in("creator", createurs).eq("type", "contenu").gte("created_at", isoMoins(aujourdhui, CONTENU_JOURS)).limit(5000);
  let r = (await lire(`${COLS},collab_id`)) as Res<RcDoc & { creator: string }>;
  if (colonneAbsente(r.error, "collab_id")) r = (await lire(COLS)) as Res<RcDoc & { creator: string }>;
  return r.error ? null : r.data ?? [];
}

/**
 * Le rappel de chaque créateur abonné, ce matin. `seul` : un seul créateur (essai).
 * Renvoie aussi le nombre d'abonnés et de créateurs qui ont coupé les rappels.
 */
export async function prevoirRappels(sb: Sb, aujourdhui: string, seul?: string): Promise<{ prevus: RappelPrevu[]; abonnes: number; coupes: number } | { arret: string }> {
  // 1) Comptes avec un appareil abonné, puis leurs fiches créateur.
  const subs = (await sb.from("push_subscriptions").select("user_id").not("user_id", "is", null).limit(5000)) as Res<{ user_id: string | null }>;
  if (subs.error) return { arret: `abonnements illisibles (${subs.error.message ?? "?"})` };
  const ids = [...new Set((subs.data ?? []).map((s) => s.user_id).filter((x): x is string => !!x))];
  if (!ids.length) return { prevus: [], abonnes: 0, coupes: 0 };
  const prof = (await sb.from("profiles").select("user_id,creator_name").eq("role", "creator").in("user_id", ids)) as Res<{ creator_name: string | null }>;
  if (prof.error) return { arret: `profils illisibles (${prof.error.message ?? "?"})` };
  let noms = [...new Set((prof.data ?? []).map((p) => String(p.creator_name ?? "")).filter((n) => n.trim()))];
  if (seul !== undefined) noms = noms.filter((n) => n === seul);
  if (!noms.length) return { prevus: [], abonnes: 0, coupes: 0 };

  // 2) Fiches : langue, statut, stats du mois, réglage (colonne absente : tout est actif).
  type Fiche = { name: string; lang: string | null; status: string | null; stats_month: string | null; rappels_matin?: boolean | null };
  const COLS_FICHE = "name,lang,status,stats_month";
  let fiches = (await sb.from("creators").select(`${COLS_FICHE},rappels_matin`).in("name", noms)) as Res<Fiche>;
  if (colonneAbsente(fiches.error, "rappels_matin")) fiches = (await sb.from("creators").select(COLS_FICHE).in("name", noms)) as Res<Fiche>;
  if (fiches.error) return { arret: `fiches illisibles (${fiches.error.message ?? "?"})` };
  const actives = (fiches.data ?? []).filter((f) => noms.includes(f.name) && String(f.status ?? "actif").toLowerCase() !== "inactif");
  const coupes = actives.filter((f) => f.rappels_matin === false).length;
  const suivies = actives.filter((f) => f.rappels_matin !== false);
  const abonnes = actives.length;
  if (!suivies.length) return { prevus: [], abonnes, coupes };
  const cibles = suivies.map((f) => f.name);

  // 3) Briefs (avec « J'ai lu » si les colonnes existent) et collabs : indispensables.
  let briefs = (await sb.from("briefs").select(TOUS + LECTURE).in("creator", cibles).limit(5000)) as Res<RcBrief & { creator: string }>;
  let suiviLecture = true;
  if (colonneAbsente(briefs.error, "read_at|concept")) {
    suiviLecture = false;
    briefs = (await sb.from("briefs").select(TOUS).in("creator", cibles).limit(5000)) as Res<RcBrief & { creator: string }>;
  }
  if (briefs.error) return { arret: `briefs illisibles (${briefs.error.message ?? "?"})` };
  // La date de publication : relu sans elle tant que son SQL n'est pas lancé.
  const collabs = await lireAvecPublication("id,brand,creator,step,status,brief_id", (cols) =>
    sb.from("collabs").select(cols).in("creator", cibles).limit(5000) as PromiseLike<Res<RcCollab & { creator: string }>>);
  if (collabs.error) return { arret: `collabs illisibles (${collabs.error.message ?? "?"})` };

  // 4) Arrivée à l'étape 2 (brief transmis) des collabs qui y sont : pour « brief pas lu ».
  let etapes: RcEtape[] = [];
  const aBrief = (collabs.data ?? []).filter((c) => c.step === 2).map((c) => c.id);
  if (suiviLecture && aBrief.length) {
    const r = (await sb.from("collab_steps").select("collab_id,step,reached_at").in("collab_id", aBrief).eq("step", 2).limit(5000)) as Res<RcEtape>;
    if (!r.error) etapes = r.data ?? [];
    else suiviLecture = false; // sans date de transmission, pas de rappel « brief »
  }

  // 5) Posts publiés ces 9 derniers jours (stats à 7 jours) ; table absente ou illisible : aucun.
  let posts: (RcPost & { creator: string })[] | null = null;
  {
    const r = (await sb.from("collab_posts").select("id,collab_id,creator,created_at,views,likes,comments,shares,saves")
      .in("creator", cibles).gte("created_at", isoMoins(aujourdhui, 9)).limit(5000)) as Res<RcPost & { creator: string }>;
    if (!r.error) posts = r.data ?? [];
  }

  // 6) Du 1er au 3 : ses captures « stats du mois » (dossier illisible : pas de rappel des stats).
  let docs: (RcDoc & { creator: string })[] | null = null;
  if (Number(aujourdhui.slice(8, 10)) <= 3) {
    const depuis = isoMoins(`${aujourdhui.slice(0, 7)}-01`, 1);
    const COLS_DOC = "creator,type,name,path,created_at";
    const lire = (cols: string) => sb.from("documents").select(cols).in("creator", cibles).eq("type", "stats").gte("created_at", depuis).limit(5000);
    let r = (await lire(`${COLS_DOC},collab_id`)) as Res<RcDoc & { creator: string }>;
    if (colonneAbsente(r.error, "collab_id")) r = (await lire(COLS_DOC)) as Res<RcDoc & { creator: string }>;
    if (!r.error) docs = r.data ?? [];
  }

  // 7) Contenus déjà déposés (le rappel « à rendre » s'arrête) ; illisibles : il part quand même.
  const contenus = await lireContenus(sb, cibles, aujourdhui);
  const contenusDe = contenus ? groupe(contenus) : null;

  const briefsDe = groupe(briefs.data ?? []);
  const collabsDe = groupe(collabs.data ?? []);
  const postsDe = posts ? groupe(posts) : null;
  const docsDe = docs ? groupe(docs) : null;
  const prevus: RappelPrevu[] = [];
  for (const f of suivies) {
    const rappel = choisirRappel({
      aujourdhui,
      briefs: briefsDe.get(f.name) ?? [],
      collabs: collabsDe.get(f.name) ?? [],
      etapes,
      posts: postsDe ? postsDe.get(f.name) ?? [] : null,
      docs: docsDe ? docsDe.get(f.name) ?? [] : null,
      contenus: contenusDe ? contenusDe.get(f.name) ?? [] : null,
      statsMois: f.stats_month,
      suiviLecture,
    });
    if (rappel) prevus.push({ createur: f.name, lang: f.lang === "en" ? "en" : "fr", rappel });
  }
  return { prevus, abonnes, coupes };
}

/**
 * Le passage du matin : un rappel par créateur, noté d'abord dans le journal quand il existe
 * (un second passage le même jour ne renvoie rien). Réponse sans aucun nom (journaux du cron).
 */
export async function envoyerRappels(sb: Sb, aujourdhui: string, envoyer: EnvoiRappel): Promise<BilanRappels> {
  const bilan: BilanRappels = { abonnes: 0, coupes: 0, rappels: 0, envoyes: 0, dejaFaits: 0, erreurs: 0, journal: false, parType: {} };
  try {
    // Journal du jour : table absente → sans journal ; illisible pour une autre raison → arrêt (jamais de doublon).
    const deja = new Set<string>();
    const j = (await sb.from("rappels_createurs").select("creator").eq("jour", aujourdhui).limit(5000)) as Res<{ creator: string }>;
    if (j.error && !tableAbsente(j.error, "rappels_createurs")) return { ...bilan, arret: `journal illisible (${j.error.message ?? "?"})` };
    bilan.journal = !j.error;
    for (const r of j.data ?? []) deja.add(r.creator);

    const p = await prevoirRappels(sb, aujourdhui);
    if ("arret" in p) return { ...bilan, arret: p.arret };
    bilan.abonnes = p.abonnes;
    bilan.coupes = p.coupes;
    bilan.rappels = p.prevus.length;
    for (const { createur, lang, rappel } of p.prevus) {
      if (deja.has(createur)) {
        bilan.dejaFaits++;
        continue;
      }
      if (bilan.journal) {
        const { error } = (await sb.from("rappels_createurs").insert({ creator: createur, jour: aujourdhui, type: rappel.type, ref: rappel.ref })) as { error: DbError };
        if (error?.code === "23505") {
          bilan.dejaFaits++;
          continue;
        }
        if (error) {
          bilan.erreurs++;
          continue;
        }
      }
      try {
        const r = await envoyer(createur, lang, messageRappel(rappel, lang, aujourdhui));
        bilan.envoyes += r.sent;
        bilan.parType[rappel.type] = (bilan.parType[rappel.type] ?? 0) + 1;
      } catch {
        bilan.erreurs++;
      }
    }
    return bilan;
  } catch (e) {
    return { ...bilan, arret: e instanceof Error ? e.message : String(e) };
  }
}

/** Ce qui partirait ce matin, sans rien envoyer (essai par l'agence). */
export async function apercuRappels(sb: Sb, aujourdhui: string): Promise<{ apercu: { createur: string; type: RappelType; titre: string; texte: string; lien: string }[]; abonnes: number; coupes: number } | { arret: string }> {
  try {
    const p = await prevoirRappels(sb, aujourdhui);
    if ("arret" in p) return p;
    const apercu = p.prevus.map(({ createur, lang, rappel }) => {
      const m = messageRappel(rappel, lang, aujourdhui);
      return { createur, type: rappel.type, titre: m.title, texte: m.body, lien: m.url };
    });
    return { apercu, abonnes: p.abonnes, coupes: p.coupes };
  } catch (e) {
    return { arret: e instanceof Error ? e.message : String(e) };
  }
}

/** Compte de test « ZZZ… » seulement : son rappel de ce matin, envoyé tout de suite, hors journal. */
export const nomEssaiValide = (nom: string) => /^zzz/i.test(nom.trim());

export async function essaiRappel(sb: Sb, aujourdhui: string, nom: string, envoyer: EnvoiRappel): Promise<{ type: RappelType | null; envoyes: number } | { arret: string }> {
  if (!nomEssaiValide(nom)) return { arret: "essai réservé aux comptes de test ZZZ" };
  try {
    const p = await prevoirRappels(sb, aujourdhui, nom);
    if ("arret" in p) return p;
    const prevu = p.prevus[0];
    if (!prevu) return { type: null, envoyes: 0 };
    const r = await envoyer(prevu.createur, prevu.lang, messageRappel(prevu.rappel, prevu.lang, aujourdhui));
    return { type: prevu.rappel.type, envoyes: r.sent };
  } catch (e) {
    return { arret: e instanceof Error ? e.message : String(e) };
  }
}
