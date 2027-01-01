// ============================================================================
// _shared/prixEnsemble.ts : le prix d'une campagne avec un, deux ou trois créateurs.
// ----------------------------------------------------------------------------
// Validé par Gianni le 1er janvier 2027. Le tableau donne la remise TOTALE sur les prix à l'unité de la
// grille, remise de volume comprise : elle ne s'ajoute jamais à une autre, et s'arrête à 25 %, le
// plancher du simulateur. Au-delà, la marque reçoit un bonus (une story offerte par créateur), pas une
// baisse. Logique pure, testée par prixEnsemble.test.ts.
// ============================================================================

import { arrondi, remiseVolume } from "./prixGrille.ts";

export const REMISE_MAX = 25;
/**
 * La règle derrière le tableau validé : la remise de volume du simulateur (selon le nombre de contenus par
 * créateur), plus 5 points par créateur en plus, 25 % au plus. Ce qui dépasse devient une story offerte.
 * La même règle sert à la campagne sur mesure, côté page : public/proposition/calcul.js.
 */
export function remiseCampagne(contenus: number, createurs: number): { pct: number; bonus: boolean } {
  const r = remiseVolume(contenus) + 5 * (createurs - 1);
  return { pct: Math.min(REMISE_MAX, r), bonus: r > REMISE_MAX };
}
/** Contenus par créateur dans chaque formule (un lot de 3 stories compte pour un). */
const CONTENUS: Readonly<Record<string, number>> = { un: 2, lancement: 3, deux: 4, trois: 6 };
/** Remise totale en %, par formule, pour 1, 2 et 3 créateurs : un 15/20/25, deux 20/25/25, trois 25/25/25. */
export const REMISES_ENSEMBLE: Readonly<Record<string, readonly number[]>> = Object.fromEntries(Object.entries(CONTENUS).map(([f, u]) => [f, [1, 2, 3].map((n) => remiseCampagne(u, n).pct)]));

export type Ensemble = { plein: number; remisePct: number; total: number; bonus: boolean };
/** `pleins` : le prix à l'unité de la formule pour chaque créateur coché, sans remise. null si un prix manque. */
export function prixEnsemble(formule: string, pleins: readonly number[]): Ensemble | null {
  const u = CONTENUS[formule];
  return u ? prixCampagne(u, pleins) : null;
}
/** Pareil pour n'importe quel nombre de contenus, le même pour chaque créateur. Ajouter un créateur ne fait jamais baisser le total.
 *  Un contenu différent par créateur se calcule seulement sur la page (public/proposition/calcul.js), au même prix quand ils sont égaux. */
export function prixCampagne(contenus: number, pleins: readonly number[]): Ensemble | null {
  if (!contenus || !pleins.length || pleins.length > 3 || pleins.some((p) => !Number.isFinite(p) || p <= 0)) return null;
  const plein = pleins.reduce((s, p) => s + p, 0), { pct: remisePct, bonus } = remiseCampagne(contenus, pleins.length);
  const sans = pleins.length > 1 ? pleins.map((_, i) => prixCampagne(contenus, pleins.filter((_, j) => j !== i))?.total ?? 0) : [];
  // Jamais sous le plancher : l'arrondi ne peut pas dépasser 25 % de remise.
  const total = Math.max(arrondi((plein * (100 - remisePct)) / 100), Math.ceil((plein * (100 - REMISE_MAX)) / 1000) * 10, ...sans);
  return { plein, remisePct, total: Math.min(total, plein), bonus };
}
