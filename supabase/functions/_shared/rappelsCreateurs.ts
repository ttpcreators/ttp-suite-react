// ============================================================================
// _shared/rappelsCreateurs.ts : le rappel du matin d'un créateur (règles pures).
// ----------------------------------------------------------------------------
// Chaque matin (passage de 8 h de daily-digest), au plus UNE notification par créateur,
// la plus urgente, dans cet ordre :
//   1. « rendu »      : contenu à rendre aujourd'hui, puis demain (échéance du brief), tant
//                       que rien n'est déposé ; trois jours avant aussi, mais après les
//                       rappels 2 à 4 (eux n'ont qu'un jour pour partir) ;
//   2. « publication » : contenu validé, à publier aujourd'hui ou demain (collabs.publication_le) ;
//   3. « stats-post » : stats à 7 jours d'un post dues aujourd'hui (table collab_posts) ;
//   4. « brief »      : brief pas lu (« J'ai lu ») 2 jours après sa transmission, puis une
//                       seconde fois à 5 jours, jamais plus (seulement si le suivi de lecture
//                       existe : colonne briefs.read_at) ;
//   5. « stats-mois » : du 1er au 3 du mois, envoyer ses stats du mois.
// Les règles sont celles de l'espace créateur, recopiées ici parce que le serveur ne lit pas
// src/ : openBriefs, pairCollabBriefs, briefKey, BRIEF_DUE_LAST_STEP (src/lib/creatorNextStep.ts,
// creatorMissions.ts), conceptState (briefConcept.ts), monthlyStatsSent (creatorNextStep.ts),
// statsDueDay et hasStats (collabPosts.ts), contenuDejaEnvoye (contenuEnvoye.ts). src/lib/rappelsCreateursSync.test.ts vérifie que
// les deux copies disent la même chose.
// Jamais de tâche ni de rendez-vous : une tâche ou un rendez-vous interne de l'agence ne
// doit jamais apparaître chez un créateur, et ce rappel ne lit ni todos ni events.
// Textes courts, tutoiement, sans emoji ni montant, en français ou en anglais (creators.lang).
// Sans réseau ni API Deno : testé par rappelsCreateurs.test.ts.
// ============================================================================

import { deepLinkUrl } from "./pushPayload.ts";
import { aPublier } from "./publication.ts";

export type RcBrief = {
  id: string;
  brand: string | null;
  due: string | null;
  status: string | null;
  /** « J'ai lu » (SQL 2026-11-23) ; absent quand les colonnes ne sont pas lues. */
  read_at?: string | null;
  concept?: string | null;
  concept_status?: string | null;
};
export type RcCollab = { id: string; brand: string | null; step: number | null; status: string | null; brief_id: string | null; publication_le?: string | null };
/** Historique daté des étapes (collab_steps). */
export type RcEtape = { collab_id: string; step: number; reached_at: string | null };
export type RcPost = {
  id: string;
  collab_id: string;
  created_at: string | null;
  views?: number | null;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  saves?: number | null;
};
/** Un fichier de son dossier (table documents) ; `collab_id` absent tant que la colonne manque. */
export type RcDoc = { type: string | null; name: string | null; path: string | null; created_at: string | null; collab_id?: string | null };

export type RappelType = "rendu" | "publication" | "stats-post" | "brief" | "stats-mois";

export type Rappel = {
  type: RappelType;
  /** Objet visé (id du brief, du post, ou « AAAA-MM » pour les stats du mois). */
  ref: string;
  /** Marque citée ("" si inconnue). */
  marque: string;
  /** Rendu et publication : 0 aujourd'hui, 1 demain ; rendu aussi : 3 dans trois jours. */
  jours?: number;
  /** Onglet de l'espace créateur ouvert au toucher. */
  onglet: "missions" | "accueil";
  /** Id passé au lien (brief pour « rendu » et « brief », collab pour « publication » et « stats-post »). */
  item?: string;
};

export type RappelIn = {
  /** Jour à Paris, « AAAA-MM-JJ ». */
  aujourdhui: string;
  briefs: RcBrief[];
  collabs: RcCollab[];
  etapes: RcEtape[];
  /** null : table collab_posts absente ou illisible (aucun rappel de stats à 7 jours). */
  posts: RcPost[] | null;
  /** null : dossier illisible (aucun rappel des stats du mois, faute de savoir s'il les a envoyées). */
  docs: RcDoc[] | null;
  /** Ses dépôts « contenu » récents ; null ou absent : illisibles (le rappel part quand même). */
  contenus?: RcDoc[] | null;
  /** creators.stats_month (« 2026-11 ») : stats du mois cochées par l'agence. */
  statsMois: string | null;
  /** Colonnes de lecture du brief (read_at, concept) lues. */
  suiviLecture: boolean;
};

/** Jours avant l'échéance où l'on rappelle un contenu à rendre (règle validée par Marc, 16/12/2026). */
export const JOURS_RENDU = [0, 1, 3] as const;
/** Un dépôt couvre le contenu à rendre au plus 30 jours (miroir de CONTENU_JOURS). */
export const CONTENU_JOURS = 30;
/** Jours (après la transmission du brief) où un brief pas lu fait l'objet d'un rappel. */
export const JOURS_BRIEF_NON_LU = [2, 5] as const;
/** Jours du mois où l'on rappelle d'envoyer ses stats du mois. */
export const JOURS_STATS_MOIS = [1, 2, 3] as const;
/** Dernière étape où l'échéance du brief concerne encore le créateur (miroir de BRIEF_DUE_LAST_STEP). */
export const ETAPE_BRIEF_MAX = 4;
const MARQUE_MAX = 40;

// ─── Dates (Paris) ───────────────────────────────────────────────────────────
const JOUR_PARIS = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" });

/** Jour à Paris (« AAAA-MM-JJ ») d'un instant ; "" s'il est illisible. */
export function jourParis(t: string | number | Date | null | undefined): string {
  const ms = typeof t === "number" ? t : t instanceof Date ? t.getTime() : Date.parse(String(t ?? ""));
  return Number.isFinite(ms) ? JOUR_PARIS.format(new Date(ms)) : "";
}

/** Texte libre ou ISO → « AAAA-MM-JJ », "" si illisible (miroir de toISODate, src/lib/dates.ts). */
export function dateIso(s: unknown): string {
  const t = String(s ?? "").trim();
  if (!t || t === "—") return "";
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(t);
  if (!fr) return "";
  const y = fr[3].length === 2 ? "20" + fr[3] : fr[3];
  return `${y}-${fr[2].padStart(2, "0")}-${fr[1].padStart(2, "0")}`;
}

/** Jours de a à b (b − a), deux dates « AAAA-MM-JJ » (miroir de daysBetween). */
export function ecartJours(a: string, b: string): number {
  const [ya, ma, da] = a.split("-").map(Number);
  const [yb, mb, db] = b.split("-").map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

// ─── Règles recopiées de l'espace créateur ───────────────────────────────────
/** Statut de brief normalisé (miroir de briefKey). */
export function cleBrief(status: string | null | undefined): "terminé" | "cours" | "valider" | "attente" {
  const s = String(status ?? "attente").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  if (s.includes("termin")) return "terminé";
  if (s.includes("cours")) return "cours";
  if (s.includes("valider")) return "valider";
  return "attente";
}

const norm = (s: string | null | undefined) => String(s ?? "").trim().toLowerCase();
const collabVisible = (c: Pick<RcCollab, "status">) => c.status !== "perdue" && c.status !== "archivee";

/** Brief de chaque collab visible (miroir de pairCollabBriefs) : `brief_id`, sinon le premier brief libre de la même marque. */
export function apparierBriefs<B extends Pick<RcBrief, "id" | "brand">>(collabs: readonly RcCollab[], briefs: readonly B[]): Map<string, B> {
  const pris = new Set<string>();
  const out = new Map<string, B>();
  for (const c of collabs.filter(collabVisible)) {
    let b = c.brief_id ? briefs.find((x) => x.id === c.brief_id && !pris.has(x.id)) ?? null : null;
    if (!b) b = briefs.find((x) => !pris.has(x.id) && norm(x.brand) === norm(c.brand) && norm(x.brand) !== "") ?? null;
    if (!b) continue;
    pris.add(b.id);
    out.set(c.id, b);
  }
  return out;
}

/** Briefs qui demandent encore quelque chose au créateur, avec leur collab (miroir de openBriefs). */
export function briefsOuverts(briefs: readonly RcBrief[], collabs: readonly RcCollab[]): { brief: RcBrief; collab: RcCollab | null }[] {
  const collabDe = new Map<string, RcCollab>();
  for (const [collabId, b] of apparierBriefs(collabs, briefs)) {
    const c = collabs.find((x) => x.id === collabId);
    if (c) collabDe.set(b.id, c);
  }
  const out: { brief: RcBrief; collab: RcCollab | null }[] = [];
  for (const b of briefs) {
    const k = cleBrief(b.status);
    if (k === "terminé" || k === "valider") continue;
    const collab = collabDe.get(b.id) ?? null;
    if (collab && ((collab.step ?? 1) < 2 || (collab.step ?? 1) > ETAPE_BRIEF_MAX)) continue;
    out.push({ brief: b, collab });
  }
  return out;
}

/** Concept proposé par le créateur (miroir de conceptState). */
export function etatConcept(b: Pick<RcBrief, "concept" | "concept_status">): "aucun" | "propose" | "valide" {
  if (!String(b.concept ?? "").trim()) return "aucun";
  return b.concept_status === "valide" ? "valide" : "propose";
}

const CHIFFRES = ["views", "likes", "comments", "shares", "saves"] as const;

/** Le post a-t-il au moins un chiffre (miroir de hasStats) ? */
export function aDesStats(p: RcPost): boolean {
  return CHIFFRES.some((k) => typeof p[k] === "number");
}

/** Jour (Paris) où les stats à 7 jours d'un post sont attendues (miroir de statsDueDay sur un téléphone à l'heure de Paris). */
export function jourStatsPost(createdAt: string | null | undefined): string {
  const t = Date.parse(String(createdAt ?? ""));
  return Number.isFinite(t) ? jourParis(t + 7 * 86_400_000) : "";
}

/** Captures « Stats · … » du mois envoyées depuis son espace (miroir de monthlyStatsSent). */
export function statsDuMoisEnvoyees(docs: readonly RcDoc[], mois: string): boolean {
  return docs.some((d) => {
    if (d.type !== "stats" || d.collab_id || !String(d.path ?? "").startsWith("creator-uploads/")) return false;
    if (!/^Stats\s+[·—–-]\s/.test(d.name ?? "")) return false;
    return jourParis(d.created_at).slice(0, 7) === mois;
  });
}

/** Dernière arrivée (instant) de la collab à une étape, null si l'historique ne la connaît pas. */
export function arriveeEtape(etapes: readonly RcEtape[], collabId: string, step: number): string | null {
  let best: string | null = null;
  let bestMs = -Infinity;
  for (const e of etapes) {
    if (e.collab_id !== collabId || e.step !== step) continue;
    const ms = Date.parse(String(e.reached_at ?? ""));
    if (Number.isFinite(ms) && ms > bestMs) {
      bestMs = ms;
      best = e.reached_at;
    }
  }
  return best;
}

const plie = (s: unknown) =>
  String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Le créateur a-t-il déjà déposé ce contenu (miroir de contenuDejaEnvoye, src/lib/contenuEnvoye.ts) ? */
export function contenuDepose(docs: readonly RcDoc[], cible: { brand: string; collabId: string | null }, now: number): boolean {
  const b = plie(cible.brand);
  return docs.some((d) => {
    if (d.type !== "contenu" || !String(d.path ?? "").startsWith("creator-uploads/")) return false;
    const at = Date.parse(String(d.created_at ?? ""));
    if (!Number.isFinite(at) || now - at > CONTENU_JOURS * 86_400_000) return false;
    if (d.collab_id) return d.collab_id === cible.collabId;
    const m = /^(?:Contenu|Content)\b(.*?)(?:\s+·\s|$)/.exec(String(d.name ?? "").trim());
    return b.length >= 2 && ` ${plie(m?.[1])} `.includes(` ${b} `);
  });
}

export type ARendre = { brief: RcBrief; collab: RcCollab | null; due: string; jours: number };

/**
 * Contenus encore à rendre, avec leur échéance : brief ouvert, rien de déposé, et pas relié à
 * une collab perdue ou archivée. `jours` négatif : échéance passée.
 */
export function contenusARendre(e: { aujourdhui: string; briefs: readonly RcBrief[]; collabs: readonly RcCollab[]; contenus: readonly RcDoc[] | null }, now: number): ARendre[] {
  const out: ARendre[] = [];
  for (const { brief, collab } of briefsOuverts(e.briefs, e.collabs)) {
    const due = dateIso(brief.due);
    if (!due) continue;
    if (!collab && e.collabs.some((c) => c.brief_id === brief.id && !collabVisible(c))) continue;
    if (e.contenus && contenuDepose(e.contenus, { brand: brief.brand ?? "", collabId: collab?.id ?? null }, now)) continue;
    out.push({ brief, collab, due, jours: ecartJours(e.aujourdhui, due) });
  }
  return out;
}

const marque = (...s: (string | null | undefined)[]) => (s.map((x) => String(x ?? "").trim()).find(Boolean) ?? "").slice(0, MARQUE_MAX);

const ORDRE: Record<RappelType, number> = { rendu: 0, publication: 1, "stats-post": 2, brief: 3, "stats-mois": 5 };
/** Un rendu dans trois jours laisse passer les rappels qui n'ont qu'un seul jour pour partir. */
const rang = (r: Rappel) => (r.type === "rendu" && (r.jours ?? 0) > 1 ? 4 : ORDRE[r.type]);

/** Tous les rappels possibles ce matin, du plus urgent au moins urgent. */
export function rappelsPossibles(e: RappelIn, now = Date.now()): Rappel[] {
  const auj = e.aujourdhui;
  const out: Rappel[] = [];
  const ouverts = briefsOuverts(e.briefs, e.collabs);

  // 1. Contenu à rendre aujourd'hui, demain ou dans trois jours, rien de déposé.
  for (const { brief, collab, jours } of contenusARendre({ ...e, contenus: e.contenus ?? null }, now)) {
    if (!(JOURS_RENDU as readonly number[]).includes(jours)) continue;
    out.push({ type: "rendu", ref: brief.id, marque: marque(brief.brand, collab?.brand), jours, onglet: "missions", item: brief.id });
  }

  // 2. Contenu validé, à publier aujourd'hui ou demain.
  for (const c of e.collabs) {
    const le = aPublier(c);
    const jours = le ? ecartJours(auj, le) : -1;
    if (jours !== 0 && jours !== 1) continue;
    out.push({ type: "publication", ref: c.id, marque: marque(c.brand), jours, onglet: "missions", item: c.id });
  }

  // 3. Stats à 7 jours dues aujourd'hui (post sans aucun chiffre, collab toujours suivie).
  if (e.posts) {
    const visibles = new Map(e.collabs.filter(collabVisible).map((c) => [c.id, c]));
    for (const p of e.posts) {
      const c = visibles.get(p.collab_id);
      if (!c || aDesStats(p) || jourStatsPost(p.created_at) !== auj) continue;
      out.push({ type: "stats-post", ref: p.id, marque: marque(c.brand), onglet: "missions", item: c.id });
    }
  }

  // 4. Brief transmis (étape 2) pas lu, sans concept : à 2 jours, puis à 5 jours.
  if (e.suiviLecture) {
    for (const { brief, collab } of ouverts) {
      if (!collab || collab.step !== 2 || brief.read_at || etatConcept(brief) !== "aucun") continue;
      const depuis = jourParis(arriveeEtape(e.etapes, collab.id, 2));
      if (!depuis) continue;
      const jours = ecartJours(depuis, auj);
      if (!(JOURS_BRIEF_NON_LU as readonly number[]).includes(jours)) continue;
      out.push({ type: "brief", ref: brief.id, marque: marque(brief.brand, collab.brand), onglet: "missions", item: brief.id });
    }
  }

  // 5. Du 1er au 3 du mois : stats du mois pas encore cochées par l'agence ni envoyées.
  const mois = auj.slice(0, 7);
  if ((JOURS_STATS_MOIS as readonly number[]).includes(Number(auj.slice(8, 10))) && e.docs && (e.statsMois ?? "") !== mois && !statsDuMoisEnvoyees(e.docs, mois)) {
    out.push({ type: "stats-mois", ref: mois, marque: "", onglet: "accueil" });
  }

  return out.sort((a, b) => {
    if (rang(a) !== rang(b)) return rang(a) - rang(b);
    if ((a.jours ?? 0) !== (b.jours ?? 0)) return (a.jours ?? 0) - (b.jours ?? 0);
    return a.marque.localeCompare(b.marque) || a.ref.localeCompare(b.ref);
  });
}

/** Le rappel du matin (le plus urgent), ou null si rien ne presse. */
export function choisirRappel(e: RappelIn, now = Date.now()): Rappel | null {
  return rappelsPossibles(e, now)[0] ?? null;
}

type Texte = { title: string; body: string };
type Langue = "fr" | "en";

/** Titre et texte de la notification (sans emoji ni montant). */
export function texteRappel(r: Rappel, lang: Langue): Texte {
  const m = r.marque;
  const en = lang === "en";
  switch (r.type) {
    case "rendu":
      if (r.jours === 0) {
        return en
          ? { title: m ? `Today: your ${m} content` : "Today: your content is due", body: "It's due today. Tap to open your mission." }
          : { title: m ? `Aujourd'hui : ton contenu ${m}` : "Aujourd'hui : ton contenu à rendre", body: "C'est le jour du rendu. Touche pour ouvrir ta mission." };
      }
      if ((r.jours ?? 0) > 1) {
        return en
          ? { title: m ? `In ${r.jours} days: your ${m} content` : `In ${r.jours} days: your content is due`, body: "Tap to open your mission and send it." }
          : { title: m ? `Dans ${r.jours} jours : ton contenu ${m}` : `Dans ${r.jours} jours : ton contenu à rendre`, body: "Touche pour ouvrir ta mission et l'envoyer." };
      }
      return en
        ? { title: m ? `Tomorrow: your ${m} content` : "Tomorrow: your content is due", body: "Your content is due tomorrow." }
        : { title: m ? `Demain : ton contenu ${m}` : "Demain : ton contenu à rendre", body: "Ton contenu est à rendre demain." };
    case "publication":
      if (r.jours === 0) {
        return en
          ? { title: m ? `Today: post your ${m} content` : "Today: post your content", body: "Once it's live, add your link in your mission." }
          : { title: m ? `Aujourd'hui : publie ton contenu ${m}` : "Aujourd'hui : publie ton contenu", body: "Une fois en ligne, ajoute ton lien dans ta mission." };
      }
      return en
        ? { title: m ? `Tomorrow: post your ${m} content` : "Tomorrow: post your content", body: "It's approved. You post it tomorrow." }
        : { title: m ? `Demain : publie ton contenu ${m}` : "Demain : publie ton contenu", body: "Il est validé. Tu le publies demain." };
    case "stats-post":
      return en
        ? { title: m ? `Your 7-day stats for ${m}` : "Your 7-day stats", body: "Due today: views, likes and comments on your post." }
        : { title: m ? `Tes stats à 7 jours pour ${m}` : "Tes stats à 7 jours", body: "C'est aujourd'hui : vues, likes et commentaires de ton post." };
    case "brief":
      return en
        ? { title: m ? `Your ${m} brief is waiting` : "A brief is waiting for you", body: "Read it, then tap “I've read it”: your agency will see it." }
        : { title: m ? `Le brief ${m} t'attend` : "Un brief t'attend", body: "Lis-le puis touche « J'ai lu » : ton agence le voit." };
    case "stats-mois":
      return en
        ? { title: "New month: send your stats", body: "Your agency uses them to pitch you to brands." }
        : { title: "Début de mois : envoie tes stats", body: "Ton agence s'en sert pour te proposer aux marques." };
  }
}

/** Adresse ouverte au toucher (onglet de l'espace créateur, lien de src/lib/deepLink.ts). */
export function lienRappel(r: Rappel): string {
  return deepLinkUrl({ open: "cs-tab", tab: r.onglet, ...(r.item ? { item: r.item } : {}) });
}

/** Tag de la notification : une seule par jour sur l'appareil (une seconde la remplacerait). */
export const tagRappel = (aujourdhui: string) => `ttp-rappel-${aujourdhui}`;

/** La notification prête à partir (titre, texte, adresse, tag). */
export function messageRappel(r: Rappel, lang: Langue, aujourdhui: string): Texte & { url: string; tag: string } {
  return { ...texteRappel(r, lang), url: lienRappel(r), tag: tagRappel(aujourdhui) };
}
