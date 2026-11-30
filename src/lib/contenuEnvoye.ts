import { normalizeLink } from "./collabPosts";

/**
 * « C'est fait » sur un contenu à rendre, page Aujourd'hui du créateur (logique PURE, testée
 * par contenuEnvoye.test.ts). Le créateur dit comment il a envoyé son contenu hors de l'app
 * (lien WeTransfer, Drive… ou par mail) ; l'agence en est prévenue par le canal des dépôts
 * qui existe déjà : un petit fichier texte dans SON dossier (`creator-uploads/<compte>/…`,
 * type « contenu », relié à la collab), qui apparaît dans « Les créateurs attendent » de la
 * page Aujourd'hui de l'agence et dans Documents, avec le push « contenu envoyé ».
 * Écriture : src/lib/contenuEnvoyeDb.ts.
 */

export type ContenuEnvoi = { via: "lien"; url: string } | { via: "mail" };

/**
 * Lien collé : adresse propre en http(s), 500 caractères au plus ; null s'il est illisible.
 * Un message collé en entier (« Je t'ai envoyé… https://we.tl/… ») : sa première adresse.
 */
export function lienContenu(raw: string | null | undefined): string | null {
  const s = String(raw ?? "").trim();
  const m = /https?:\/\/\S+/i.exec(s);
  return normalizeLink(m ? m[0].replace(/[)\].,;:!?»"'’]+$/, "") : s);
}

/** Service reconnu d'après l'adresse, pour nommer le dépôt (« lien » sinon). */
export function serviceDuLien(url: string): string {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "lien";
  }
  const is = (d: string) => host === d || host.endsWith(`.${d}`);
  if (is("wetransfer.com") || is("we.tl")) return "WeTransfer";
  if (is("drive.google.com") || is("docs.google.com")) return "Drive";
  if (is("dropbox.com") || is("db.tt")) return "Dropbox";
  if (is("icloud.com")) return "iCloud";
  if (is("swisstransfer.com")) return "SwissTransfer";
  if (is("smash.gg") || is("fromsmash.com")) return "Smash";
  if (is("frame.io") || is("f.io")) return "Frame.io";
  if (is("onedrive.live.com") || is("1drv.ms") || is("sharepoint.com")) return "OneDrive";
  return "lien";
}

/** Nom du dépôt, vu par l'agence (Documents, « Les créateurs attendent ») : « Contenu Nova · lien WeTransfer · 30 nov. ». */
export function nomDepotContenu(brand: string, envoi: ContenuEnvoi, jour: string): string {
  const b = brand.trim();
  const head = b && b !== "—" ? `Contenu ${b}` : "Contenu";
  if (envoi.via === "mail") return `${head} · envoyé par mail · ${jour}`;
  const service = serviceDuLien(envoi.url);
  return `${head} · ${service === "lien" ? "lien" : `lien ${service}`} · ${jour}`;
}

/** Texte du fichier déposé (ce que l'agence lit en l'ouvrant), en français pour l'agence. */
export function texteDepotContenu(input: { creator: string; brand: string; envoi: ContenuEnvoi; quand: string }): string {
  const b = input.brand.trim();
  const pour = b && b !== "—" ? ` pour ${b}` : "";
  const lignes = [`${input.creator.trim() || "Le créateur"} dit avoir envoyé son contenu${pour} (${input.quand}).`];
  if (input.envoi.via === "lien") lignes.push(`Lien : ${input.envoi.url}`);
  else lignes.push("Envoyé par mail : regarde dans la boîte de l'agence.");
  return `${lignes.join("\n")}\n`;
}

/** Fichier d'un dépôt de lien (nom posé par contenuEnvoyeDb) : l'agence l'ouvre directement sur le lien. */
export const LIEN_DEPOT = /\/contenu-lien-[^/]*\.txt$/;

/** Le lien d'un dépôt de lien, lu dans son texte (première adresse http(s) après « Lien : ») ; null sinon. */
export function lienDuDepot(texte: string): string | null {
  const m = /^Lien : (\S+)\s*$/m.exec(texte);
  return m ? lienContenu(m[1]) : null;
}
