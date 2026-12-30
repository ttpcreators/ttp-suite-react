// Retrouver une pièce jointe par son nom (30 décembre 2026 : « Capture d’écran, le … .png » restait
// introuvable). Un Mac écrit les accents en deux caractères, l'apostrophe courbe et des espaces
// insécables : le nom recopié par Alfred n'était jamais identique au caractère près.

/** Le nom sans accents, majuscules, ponctuation ni espaces spéciaux. */
export function cleNom(nom: string): string {
  return String(nom ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/**
 * La place de la pièce voulue dans la liste (la plus récente d'abord), ou -1 : le nom exact, puis le
 * même nom aux accents et signes près, puis un morceau du nom s'il ne désigne qu'un seul fichier.
 */
export function placePiece(noms: string[], voulu: string): number {
  const exact = noms.findIndex((n) => n.trim().toLowerCase() === voulu.trim().toLowerCase());
  if (exact >= 0) return exact;
  const cle = cleNom(voulu);
  if (!cle) return -1;
  const cles = noms.map(cleNom);
  const proche = cles.indexOf(cle);
  if (proche >= 0) return proche;
  const partiels = cles.map((c, i) => ({ c, i })).filter(({ c }) => c.includes(cle));
  return new Set(partiels.map(({ c }) => c)).size === 1 ? partiels[0].i : -1;
}
