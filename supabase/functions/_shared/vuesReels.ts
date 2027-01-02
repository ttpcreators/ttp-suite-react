// ============================================================================
// _shared/vuesReels.ts : les vues HABITUELLES d'un créateur, et son coût pour 1 000 vues (CPM).
// ----------------------------------------------------------------------------
// Demande de Gianni et Marc (1er janvier 2027) : aucun chiffre faux chez une marque, et des chiffres
// LISSÉS : ni un gros Reel, ni un mauvais, ni une bonne semaine ne doivent les faire bouger. Une seule
// façon de compter, la même partout (relève quotidienne ig-sync, pages de vente, points forts) :
//   - TOUS les Reels des trois derniers mois, pas les 12 derniers : un créateur qui publie deux fois par
//     jour en fait 12 en une semaine. L'app garde donc chaque Reel lu (`archiverReels`) ;
//   - publiés depuis 7 jours au moins : une vidéo neuve n'a pas fini de tourner ;
//   - la MÉDIANE, jamais la moyenne ni la meilleure vidéo ;
//   - sans les vidéos de marque : leurs vues peuvent avoir été achetées en publicité ;
//   - moins de 6 Reels, ou moins de 4 semaines couvertes : pas de chiffre du tout.
// Les vues viennent du champ public `view_count` de Meta (_shared/instagram.ts). Il compte aussi les
// vues payées, d'où la règle des vidéos de marque. Logique pure, testée par vuesReels.test.ts.
// ============================================================================

export const REELS_MIN = 6;
export const AGE_MIN_JOURS = 7;
export const AGE_MAX_JOURS = 90;
/** Du plus ancien au plus récent Reel compté, au moins. */
export const ETENDUE_MIN_JOURS = 28;
const ARCHIVE_MAX = 400;
const JOUR = 864e5;

export type ReelLu = { id?: string; at: string; type?: string; product?: string; url?: string; views?: number | null; caption?: string };
/** Un Reel gardé dans creators.ig.reels : id, date, vues à la dernière lecture, 1 si c'est une vidéo de marque. */
export type ReelGarde = { i: string; d: string; v: number; m?: 1 };
export type VuesHabituelles = {
  mediane: number;
  /** Nombre de Reels comptés. */
  reels: number;
  /** Semaines couvertes, du premier au dernier Reel compté. */
  semaines: number;
  /** La moins vue et la plus vue de ces vidéos : pour l'équipe, jamais pour la marque. */
  min: number; max: number;
  /** Vidéos entre la moitié et le double de la médiane. */
  proches: number;
  /** Jours de la plus ancienne et de la plus récente vidéo comptée (AAAA-MM-JJ). */
  du: string; au: string;
};
export type LectureVues = { vues: VuesHabituelles | null; /** Pourquoi il n'y a pas de chiffre. */ raison: string | null };

const plier = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const MARQUE = /collab(?:oration)? ?commerciale|offerte?s? par\b|partenariat|paid partnership|publicite|produits? offerts?|sponsori|code promo|gifting|\binvitation\b|\bcode\s+[a-z]*\d|#(?:ad|pub|sponsored|collab)\b/;
/** La légende dit que la vidéo est faite pour une marque. */
export const videoDeMarque = (legende: string | null | undefined): boolean => MARQUE.test(plier(legende ?? ""));

export function mediane(valeurs: readonly number[]): number {
  const t = [...valeurs].sort((a, b) => a - b), m = Math.floor(t.length / 2);
  return t.length % 2 ? t[m] : Math.round((t[m - 1] + t[m]) / 2);
}

const lireArchive = (v: unknown): ReelGarde[] => (Array.isArray(v) ? v : []).filter((x): x is ReelGarde =>
  !!x && typeof x === "object" && typeof x.i === "string" && !!x.i && typeof x.d === "string" && !Number.isNaN(Date.parse(x.d)) && typeof x.v === "number" && x.v > 0);

/** Ajoute les Reels lus à l'instant à ceux déjà gardés : les vues se mettent à jour, ceux de plus de 90 jours s'en vont. */
export function archiverReels(avant: unknown, posts: readonly ReelLu[], maintenant: number): ReelGarde[] {
  const m = new Map(lireArchive(avant).map((r) => [r.i, r]));
  for (const p of posts) {
    if (!p.id || !(p.product === "REELS" || p.type === "VIDEO") || Number.isNaN(Date.parse(p.at))) continue;
    if (typeof p.views !== "number" || !Number.isFinite(p.views) || p.views <= 0) continue;
    m.set(p.id, { i: p.id, d: new Date(p.at).toISOString().slice(0, 16) + "Z", v: p.views, ...(videoDeMarque(p.caption) ? { m: 1 as const } : {}) });
  }
  return [...m.values()].filter((r) => maintenant - Date.parse(r.d) <= AGE_MAX_JOURS * JOUR).sort((a, b) => b.d.localeCompare(a.d)).slice(0, ARCHIVE_MAX);
}

const comptes = (reels: unknown, maintenant: number) => lireArchive(reels).filter((r) => {
  const age = (maintenant - Date.parse(r.d)) / JOUR;
  return age >= AGE_MIN_JOURS && age <= AGE_MAX_JOURS;
});

export function vuesHabituelles(reels: unknown, maintenant: number): LectureVues {
  const lus = comptes(reels, maintenant).filter((r) => !r.m).sort((a, b) => a.d.localeCompare(b.d));
  if (lus.length < REELS_MIN) return { vues: null, raison: `${lus.length} Reel${lus.length > 1 ? "s" : ""} utilisable${lus.length > 1 ? "s" : ""} sur trois mois, il en faut ${REELS_MIN}` };
  const du = lus[0].d.slice(0, 10), au = lus[lus.length - 1].d.slice(0, 10), etendue = Math.round((Date.parse(au) - Date.parse(du)) / JOUR);
  if (etendue < ETENDUE_MIN_JOURS) return { vues: null, raison: `Ses Reels lus ne couvrent que ${etendue} jours, il en faut ${ETENDUE_MIN_JOURS}` };
  const v = lus.map((r) => r.v), med = mediane(v);
  return { raison: null, vues: { mediane: med, reels: v.length, semaines: Math.floor(etendue / 7), min: Math.min(...v), max: Math.max(...v), proches: v.filter((x) => x >= med / 2 && x <= med * 2).length, du, au } };
}

/** Médiane des vidéos de marque de la même période : pour savoir si une publicité casse ses vues. null sous 3 vidéos. */
export function vuesDeMarque(reels: unknown, maintenant: number): { mediane: number; reels: number } | null {
  const v = comptes(reels, maintenant).filter((r) => r.m).map((r) => r.v);
  return v.length < 3 ? null : { mediane: mediane(v), reels: v.length };
}

/** Coût pour 1 000 vues, au centime ; null sans prix ou sans vues. */
export const cpm = (prixHt: number | null | undefined, vues: number | null | undefined): number | null =>
  prixHt && vues && prixHt > 0 && vues > 0 ? Math.round((prixHt / vues) * 100_000) / 100 : null;

/** Faut-il relire ses posts plus anciens ? Une seule fois, puis seulement après une longue panne de lecture. */
export const aRemonter = (ig: { reelsComplet?: unknown; ok?: unknown } | null | undefined, maintenant: number): boolean =>
  ig?.reelsComplet !== true || typeof ig.ok !== "string" || maintenant - Date.parse(ig.ok) > 7 * JOUR;
/** Cette page de posts remonte au-delà de trois mois : inutile d'aller plus loin. */
export const remonteAssez = (posts: readonly ReelLu[], maintenant: number): boolean =>
  posts.length > 0 && Math.min(...posts.map((p) => Date.parse(p.at) || maintenant)) < maintenant - AGE_MAX_JOURS * JOUR;

/**
 * Ce qu'ig-sync range chaque jour dans creators.ig. Aucune vue donnée par Meta : l'ancien relevé reste,
 * avec sa date d'origine (il cessera de s'afficher tout seul).
 */
export function vuesDuJour(posts: readonly ReelLu[], ig: { vues?: unknown; reels?: unknown }, maintenant: string): { reels?: ReelGarde[]; vues?: unknown; vuesMarque?: unknown; vuesWhy?: string | null } {
  if (!posts.some((p) => typeof p.views === "number")) return ig.vues === undefined ? {} : { vues: ig.vues, vuesMarque: null, vuesWhy: "Meta n'a pas donné les vues" };
  const t = Date.parse(maintenant), reels = archiverReels(ig.reels, posts, t), { vues, raison } = vuesHabituelles(reels, t);
  return { reels, vues: vues && { ...vues, le: maintenant.slice(0, 10) }, vuesMarque: vuesDeMarque(reels, t), vuesWhy: raison };
}
