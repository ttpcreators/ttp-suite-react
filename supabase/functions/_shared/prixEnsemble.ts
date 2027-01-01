// ============================================================================
// _shared/prixEnsemble.ts : le prix d'une campagne avec un, deux ou trois créateurs.
// ----------------------------------------------------------------------------
// Validé par Gianni le 1er janvier 2027. Le tableau donne la remise TOTALE sur les prix à l'unité de la
// grille, remise de volume comprise : elle ne s'ajoute jamais à une autre, et s'arrête à 25 %, le
// plancher du simulateur. Au-delà, la marque reçoit un bonus (une story offerte par créateur), pas une
// baisse. Logique pure, testée par prixEnsemble.test.ts.
// ============================================================================

import { arrondi } from "./prixGrille.ts";

export const REMISE_MAX = 25;
/** Remise totale en %, par formule, pour 1, 2 et 3 créateurs. */
export const REMISES_ENSEMBLE: Readonly<Record<string, readonly [number, number, number]>> = {
  un: [15, 20, 25],
  deux: [20, 25, 25],
  trois: [25, 25, 25],
};
/** À partir de combien de créateurs la formule donne le bonus (elle est déjà à 25 %). */
const BONUS_DES: Readonly<Record<string, number>> = { deux: 3, trois: 2 };

export type Ensemble = { plein: number; remisePct: number; total: number; bonus: boolean };
/** `pleins` : le prix à l'unité de la formule pour chaque créateur coché, sans remise. null si un prix manque. */
export function prixEnsemble(formule: string, pleins: readonly number[]): Ensemble | null {
  const r = REMISES_ENSEMBLE[formule];
  if (!r || !pleins.length || pleins.length > 3 || pleins.some((p) => !Number.isFinite(p) || p <= 0)) return null;
  const plein = pleins.reduce((s, p) => s + p, 0), remisePct = r[pleins.length - 1];
  // Jamais sous le plancher : l'arrondi ne peut pas dépasser 25 % de remise.
  const total = Math.max(arrondi(plein * (1 - remisePct / 100)), Math.ceil(plein * (1 - REMISE_MAX / 100)));
  return { plein, remisePct, total: Math.min(total, plein), bonus: pleins.length >= (BONUS_DES[formule] ?? 99) };
}
