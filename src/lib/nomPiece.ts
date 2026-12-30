/*
 * Titre d'une pièce jointe : renommer une capture ou un PDF avant de l'envoyer, pour que le
 * destinataire lise « Stats de Zoé, décembre.png » au lieu de « Capture d'écran 2026… ».
 * L'extension reste celle du fichier : c'est elle qui dit à l'ordinateur comment l'ouvrir.
 */
import { pdfFileTitle } from "./pdfDoc";

/**
 * « Stats.png » → « Stats » et « .png ». Une extension : la dernière, courte, avec au moins
 * une lettre (« 10.42.13 » ou « v1.2 » n'en ont pas).
 */
export function decouperNom(nom: string): { base: string; ext: string } {
  const m = /^(.+)(\.(?=[0-9]*[A-Za-z])[A-Za-z0-9]{1,8})$/.exec(nom);
  return m ? { base: m[1], ext: m[2] } : { base: nom, ext: "" };
}

/**
 * Le nom du fichier avec ce titre. Titre vide, fait de signes refusés, ou resté celui du
 * fichier : le nom ne change pas (pas même un tiret ou une espace).
 */
export function renommerPiece(nom: string, titre: string): string {
  const { base: actuel, ext } = decouperNom(nom);
  const saisi = ext && titre.trim().toLowerCase().endsWith(ext.toLowerCase()) ? titre.trim().slice(0, -ext.length) : titre.trim();
  if (saisi === actuel) return nom;
  const base = pdfFileTitle(saisi);
  return base ? base + ext : nom;
}
