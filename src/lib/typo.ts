/**
 * Espaces insécables à la française, pour l'affichage : jamais un « : » ou un « » » seul au début
 * d'une ligne, ni un nombre séparé de son mot (« 5 avancent », « 8 000 € »).
 */
export function insecable(t: string): string {
  return t
    .replace(/« /g, "«\u00a0")
    .replace(/ (?=[»:;?!%€])/g, "\u00a0")
    .replace(/(\d) (?=[\p{L}\d])/gu, "$1\u00a0");
}
