// ============================================================================
// _shared/vuesReels.ts : les vues HABITUELLES d'un créateur, et son coût pour 1 000 vues (CPM).
// ----------------------------------------------------------------------------
// Demande de Gianni et Marc (1er janvier 2027) : aucun chiffre faux chez une marque. Une seule façon de
// compter, la même partout (relève quotidienne ig-sync, pages de vente, points forts) :
//   - la MÉDIANE, jamais la moyenne ni la meilleure vidéo : un seul Reel viral ne change rien ;
//   - les 12 derniers Reels publiés depuis 7 jours au moins (une vidéo neuve n'a pas fini de tourner)
//     et 90 jours au plus ;
//   - sans les vidéos de marque : leurs vues peuvent avoir été achetées en publicité ;
//   - moins de 6 Reels : pas de chiffre du tout.
// Les vues viennent du champ public `view_count` de Meta (_shared/instagram.ts). Il compte aussi les
// vues payées, d'où la règle des vidéos de marque. Logique pure, testée par vuesReels.test.ts.
// ============================================================================

export const REELS_MAX = 12;
export const REELS_MIN = 6;
export const AGE_MIN_JOURS = 7;
export const AGE_MAX_JOURS = 90;

export type ReelLu = { at: string; type?: string; product?: string; url?: string; views?: number | null; caption?: string };
export type VuesHabituelles = {
  mediane: number;
  /** Nombre de Reels comptés (6 à 12). */
  reels: number;
  /** La moins vue et la plus vue de ces vidéos : pour l'équipe, jamais pour la marque. */
  min: number; max: number;
  /** Vidéos entre la moitié et le double de la médiane. */
  proches: number;
  /** Jours de la plus ancienne et de la plus récente vidéo comptée (AAAA-MM-JJ). */
  du: string; au: string;
};
export type LectureVues = { vues: VuesHabituelles | null; /** Pourquoi il n'y a pas de chiffre. */ raison: string | null };

const plier = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const MARQUE = /collaboration commerciale|collab commerciale|partenariat|paid partnership|publicite|produits? offerts?|sponsori|code promo|#(?:ad|pub|sponsored|collab)\b/;
/** La légende dit que la vidéo est faite pour une marque. */
export const videoDeMarque = (legende: string | null | undefined): boolean => MARQUE.test(plier(legende ?? ""));

export function mediane(valeurs: readonly number[]): number {
  const t = [...valeurs].sort((a, b) => a - b), m = Math.floor(t.length / 2);
  return t.length % 2 ? t[m] : Math.round((t[m - 1] + t[m]) / 2);
}

const reelsVus = (posts: readonly ReelLu[], maintenant: number) => posts.filter((p) => {
  const age = (maintenant - Date.parse(p.at)) / 864e5;
  return age >= AGE_MIN_JOURS && age <= AGE_MAX_JOURS && (p.product === "REELS" || p.type === "VIDEO") && typeof p.views === "number" && Number.isFinite(p.views) && p.views > 0;
}).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

export function vuesHabituelles(posts: readonly ReelLu[] | null | undefined, maintenant: number): LectureVues {
  const lus = reelsVus(posts ?? [], maintenant).filter((p) => !videoDeMarque(p.caption)).slice(0, REELS_MAX);
  if (lus.length < REELS_MIN) return { vues: null, raison: `${lus.length} Reel${lus.length > 1 ? "s" : ""} utilisable${lus.length > 1 ? "s" : ""}, il en faut ${REELS_MIN}` };
  const v = lus.map((p) => p.views as number), med = mediane(v);
  return {
    raison: null,
    vues: {
      mediane: med, reels: v.length, min: Math.min(...v), max: Math.max(...v),
      proches: v.filter((x) => x >= med / 2 && x <= med * 2).length,
      du: lus[lus.length - 1].at.slice(0, 10), au: lus[0].at.slice(0, 10),
    },
  };
}

/** Médiane des vidéos de marque de la même période : pour savoir si une publicité casse ses vues. null sous 3 vidéos. */
export function vuesDeMarque(posts: readonly ReelLu[] | null | undefined, maintenant: number): { mediane: number; reels: number } | null {
  const v = reelsVus(posts ?? [], maintenant).filter((p) => videoDeMarque(p.caption)).map((p) => p.views as number);
  return v.length < 3 ? null : { mediane: mediane(v), reels: v.length };
}

/** Coût pour 1 000 vues, au centime ; null sans prix ou sans vues. */
export const cpm = (prixHt: number | null | undefined, vues: number | null | undefined): number | null =>
  prixHt && vues && prixHt > 0 && vues > 0 ? Math.round((prixHt / vues) * 100_000) / 100 : null;

/**
 * Ce qu'ig-sync range chaque jour dans creators.ig. Aucune vue donnée par Meta : l'ancien relevé reste,
 * avec sa date d'origine (il cessera de s'afficher tout seul). Assez de vues lues mais trop peu de Reels :
 * plus de chiffre, avec la raison.
 */
export function vuesDuJour(posts: readonly ReelLu[], avant: unknown, maintenant: string): { vues: unknown; vuesMarque: unknown; vuesWhy: string | null } | Record<string, never> {
  if (!posts.some((p) => typeof p.views === "number")) return avant === undefined ? {} : { vues: avant, vuesMarque: null, vuesWhy: "Meta n'a pas donné les vues" };
  const t = Date.parse(maintenant), { vues, raison } = vuesHabituelles(posts, t);
  return { vues: vues && { ...vues, le: maintenant.slice(0, 10) }, vuesMarque: vuesDeMarque(posts, t), vuesWhy: raison };
}
