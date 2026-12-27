/*
 * Petits outils du navigateur autour d'un fichier fabriqué par l'app (PDF de stats, fiche
 * tarifs) : le fichier à partir de son contenu en base64, son téléchargement, et savoir si
 * l'écran se touche (téléphone : on propose « Partager » au lieu de télécharger d'office).
 */

/** Contenu en base64 (pièce jointe de l'app) → fichier du navigateur. */
export function base64EnFichier(b64: string, nom: string, type: string): File {
  const bin = atob(b64);
  const octets = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) octets[i] = bin.charCodeAt(i);
  return new File([octets], nom, { type });
}

/** Télécharge le fichier sous son nom. */
export function telechargerFichier(fichier: File): void {
  const url = URL.createObjectURL(fichier);
  const a = document.createElement("a");
  a.href = url;
  a.download = fichier.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** Écran tactile (téléphone, tablette). */
export function pointeurTactile(): boolean {
  try {
    return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}
