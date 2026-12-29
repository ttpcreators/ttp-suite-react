/*
 * Balayage d'une ligne (components/mobile/swipe-row.tsx) : ce que veut dire la position du doigt.
 * Mêmes repères que Mail : un petit balayage ouvre les boutons, un grand fait la dernière action,
 * vers la droite l'action rapide se fait en lâchant.
 */

/** Doigt posé à moins de ça du bord gauche : le geste « retour » (edgeSwipe.ts), pas la ligne. */
export const DEPART_BORD = 26;
/** Vers la droite, à partir de là l'action rapide se fait en lâchant. */
export const SEUIL_AVANT = 72;
/** Part de la ligne à parcourir pour tout faire d'un coup. */
const PART_GRAND = 0.62;
const VITE = 350;

export type Mesures = { /** Largeur des boutons de droite. */ boutons: number; ligne: number; avant: boolean };
export type Seuil = "rien" | "ouvre" | "grand" | "avant";

/** Le seuil passé à cette position (négatif : ligne tirée vers la gauche). */
export function passeSeuil(x: number, m: Mesures): Seuil {
  if (m.avant && x > SEUIL_AVANT) return "avant";
  if (!m.boutons || x > -m.boutons / 3) return "rien";
  return -x > Math.max(m.ligne * PART_GRAND, m.boutons + 40) ? "grand" : "ouvre";
}

export type Issue = "fermer" | "ouvrir" | "grand" | "avant";

/** Au doigt levé : ce que fait la ligne. `vitesse` en px par seconde. */
export function issueBalayage(x: number, vitesse: number, m: Mesures & { ouverte: boolean }): Issue {
  const s = passeSeuil(x, m);
  if (s === "avant") return "avant";
  if (s === "grand") return "grand";
  if (!m.boutons || x >= 0) return "fermer";
  if (m.ouverte) return x > (-m.boutons * 3) / 4 || vitesse > VITE ? "fermer" : "ouvrir";
  return s === "ouvre" || vitesse < -VITE ? "ouvrir" : "fermer";
}
