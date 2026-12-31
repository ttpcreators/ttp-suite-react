/**
 * Les calculs de `ListeLongue` (src/components/ui/liste-longue.tsx) : quelles lignes d'une longue liste dessiner,
 * et la place à laisser au-dessus et en dessous. Les lignes vont par paquets ; la hauteur d'un paquet déjà vu est
 * connue, celle des autres est supposée.
 */

/** Lignes par paquet : peu, pour qu'un paquet se dessine le temps d'une image. */
export const PAQUET = 5;
/** En dessous de ce nombre de lignes, la liste est dessinée en entier : rien à gagner. */
export const SEUIL = 40;
/** Pixels à garder dessinés de chaque côté de l'écran, et la distance où un paquet s'enlève. */
export const RESERVE = 1000;
export const AVANCE = 1800;

export type Etendue = readonly [debut: number, fin: number];

export const nbPaquets = (lignes: number) => Math.ceil(lignes / PAQUET);

/** Hauteur d'un paquet : mesurée, sinon supposée (le dernier peut être incomplet). */
function hauteur(k: number, lignes: number, mesures: readonly (number | undefined)[], ligne: number): number {
  return mesures[k] ?? Math.min(PAQUET, lignes - k * PAQUET) * ligne;
}

/** La place des paquets `de` à `a` (exclu). */
export function place(de: number, a: number, lignes: number, mesures: readonly (number | undefined)[], ligne: number): number {
  let total = 0;
  for (let k = de; k < a; k += 1) total += hauteur(k, lignes, mesures, ligne);
  return total;
}

/** Les paquets qui touchent la bande de `haut` à `bas`, en pixels depuis le début de la liste (toujours un au moins). */
export function paquetsEntre(haut: number, bas: number, lignes: number, mesures: readonly (number | undefined)[], ligne: number): Etendue {
  const n = nbPaquets(lignes);
  let y = 0;
  let debut = -1;
  let fin = n;
  for (let k = 0; k < n; k += 1) {
    const suite = y + hauteur(k, lignes, mesures, ligne);
    if (debut < 0 && suite > haut) debut = k;
    if (y >= bas) { fin = k; break; }
    y = suite;
  }
  if (debut < 0) debut = Math.max(0, n - 1);
  return [debut, Math.max(debut + 1, fin)];
}

/**
 * Les paquets à dessiner quand l'écran montre la bande `haut` à `bas`. Rend `actuels` quand la réserve est pleine des
 * deux côtés. Sinon un seul paquet de plus par côté : dessinés tous d'un coup, ils retenaient la page sous le doigt.
 * Un trou à l'écran (saut, retour en haut) se comble, lui, en une fois.
 */
export function paquetsADessiner(haut: number, bas: number, actuels: Etendue, lignes: number, mesures: readonly (number | undefined)[], ligne: number): Etendue {
  const vus = paquetsEntre(haut, bas, lignes, mesures, ligne);
  if (actuels[1] > nbPaquets(lignes) || vus[0] < actuels[0] || vus[1] > actuels[1]) return vus;
  const besoin = paquetsEntre(haut - RESERVE, bas + RESERVE, lignes, mesures, ligne);
  if (besoin[0] >= actuels[0] && besoin[1] <= actuels[1]) return actuels;
  const loin = paquetsEntre(haut - AVANCE, bas + AVANCE, lignes, mesures, ligne);
  return [
    Math.max(loin[0], besoin[0] < actuels[0] ? actuels[0] - 1 : actuels[0]),
    Math.min(loin[1], besoin[1] > actuels[1] ? actuels[1] + 1 : actuels[1]),
  ];
}
