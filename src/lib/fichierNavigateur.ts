import { toast } from "@/components/ui/toast";
import { estAppNative } from "./appNative";
import { natif } from "./natif";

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

/** Contenu du fichier en base64, sans l'en-tête « data: ». */
function enBase64(fichier: Blob): Promise<string> {
  return new Promise((ok, non) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] ?? "");
    r.onerror = () => non(r.error);
    r.readAsDataURL(fichier);
  });
}

/** App iPhone : le fichier s'ouvre dans la visionneuse d'iOS (lire, partager, enregistrer, imprimer). */
export async function montrerFichierIphone(fichier: File): Promise<boolean> {
  const contenu = await enBase64(fichier).catch(() => "");
  const r = contenu ? await natif((p) => p.fichier({ nom: fichier.name, contenu })) : null;
  if (!r?.ouvert) toast("Fichier non ouvert, réessaie");
  return !!r?.ouvert;
}

/**
 * Télécharge le fichier sous son nom. Seule façon de donner un fichier dans l'app : iOS ignore un
 * lien de téléchargement dans l'app iPhone, le fichier s'y ouvre dans la visionneuse.
 */
export function telechargerFichier(fichier: File): void {
  if (estAppNative()) return void montrerFichierIphone(fichier);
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
