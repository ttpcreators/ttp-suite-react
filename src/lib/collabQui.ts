/**
 * Livraison des collabs (lot 7 de la feuille de route, 2026-12-01) : pour chaque étape des
 * 11 étapes d'une collab (collabs.ts), qui doit agir pour l'atteindre et en combien de jours
 * c'est normal. La carte de la collab affiche « Prochaine étape · à faire par … » et passe en
 * rouge quand l'attente dépasse ce délai. Logique PURE, testée.
 */
export type Qui = "agence" | "createur" | "marque";
export const QUI_LABEL: Record<Qui, string> = { agence: "l'agence", createur: "le créateur", marque: "la marque" };

/** Étape à atteindre → qui la fait avancer, et délai normal (jours) depuis l'étape d'avant. */
export const PROCHAINE: Record<number, { qui: Qui; delai: number }> = {
  1: { qui: "marque", delai: 7 }, // signature
  2: { qui: "agence", delai: 2 }, // brief transmis au créateur
  3: { qui: "createur", delai: 4 }, // concept validé (le créateur propose, la marque valide)
  4: { qui: "createur", delai: 7 }, // tournage
  5: { qui: "marque", delai: 3 }, // validation marque
  6: { qui: "createur", delai: 3 }, // publication
  7: { qui: "createur", delai: 9 }, // stats à 7 jours
  8: { qui: "agence", delai: 2 }, // facture envoyée
  9: { qui: "marque", delai: 30 }, // paiement de la marque
  10: { qui: "agence", delai: 5 }, // créateur payé
  11: { qui: "agence", delai: 7 }, // bilan et renouvellement
};

export function prochaineAction(step: number, joursALEtape: number | null): { step: number; qui: Qui; enRetard: boolean; delai: number } | null {
  const p = PROCHAINE[step + 1];
  if (!p) return null;
  return { step: step + 1, qui: p.qui, delai: p.delai, enRetard: joursALEtape !== null && joursALEtape > p.delai };
}
