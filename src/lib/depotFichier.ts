/**
 * Envoi d'un fichier par le créateur dans le bucket « documents » (logique PURE, testée par
 * depotFichier.test.ts) : la vraie limite de taille, et le bon message quand l'envoi échoue.
 *
 * Le bucket est plafonné à 26 214 400 octets par fichier (25 Mo, `file_size_limit`, SQL
 * 2026-11-27-securite-lot2 et 2026-11-28-stockage-types-dossiers, redit dans SETUP.sql). Un
 * fichier plus lourd part en entier puis se fait refuser : l'app le bloque AVANT l'envoi et,
 * si le stockage répond quand même « trop gros », elle le dit au lieu de « Vérifie ta
 * connexion ». Les messages sont des clés françaises (+ variables) traduites à l'affichage.
 */

/** Taille maximale d'un fichier du bucket « documents » : 25 Mo (26 214 400 octets). */
export const DOCUMENTS_MAX_OCTETS = 26_214_400;
/** La même limite en Mo, pour les textes (« 25 Mo au plus par fichier »). */
export const DOCUMENTS_MAX_MO = DOCUMENTS_MAX_OCTETS / (1024 * 1024);

const MO = 1024 * 1024;
const EXT_VIDEO = ["mp4", "mov", "m4v", "webm"];

export type FichierDepot = { name?: string | null; type?: string | null; size: number };

/** Une vidéo (type `video/…`, sinon l'extension du nom) : le message propose d'exporter en 1080p. */
export function estVideo(f: Pick<FichierDepot, "name" | "type">): boolean {
  if (String(f.type ?? "").toLowerCase().startsWith("video/")) return true;
  const nom = String(f.name ?? "");
  const ext = nom.includes(".") ? (nom.split(".").pop() ?? "").toLowerCase() : "";
  return EXT_VIDEO.includes(ext);
}

/**
 * Taille lisible en Mo : entière quand elle dépasse nettement la limite (« 38 »), avec une
 * décimale sinon (« 25,3 »), pour ne jamais écrire « fait 25 Mo, la limite est 25 Mo ».
 */
export function tailleMo(octets: number, maxOctets = DOCUMENTS_MAX_OCTETS, locale = "fr-FR"): string {
  const mo = Math.max(0, octets) / MO;
  // Au-dessus de la limite, l'arrondi ne retombe jamais sur la limite elle-même.
  const decimale = octets > maxOctets && Math.round(mo) <= maxOctets / MO;
  return new Intl.NumberFormat(locale, { maximumFractionDigits: decimale ? 1 : 0 }).format(decimale ? Math.ceil(mo * 10) / 10 : Math.round(mo));
}

/** Le plus lourd des fichiers qui dépassent la limite, et combien la dépassent. */
export function tropLourds<T extends FichierDepot>(files: readonly T[], maxOctets = DOCUMENTS_MAX_OCTETS): { plusLourd: T; nombre: number } | null {
  const trop = files.filter((f) => f.size > maxOctets);
  if (!trop.length) return null;
  return { plusLourd: trop.reduce((a, b) => (b.size > a.size ? b : a)), nombre: trop.length };
}

export type MessageDepot = { key: string; vars: Record<string, string | number> };

/**
 * « Ta vidéo fait 38 Mo, la limite est 25 Mo. Exporte-la en 1080p ou envoie un lien
 * WeTransfer. » Plusieurs fichiers trop lourds : un seul message, avec le plus lourd.
 */
export function messageTropLourd(f: FichierDepot, maxOctets = DOCUMENTS_MAX_OCTETS, locale = "fr-FR", nombre = 1): MessageDepot {
  const vars = { size: tailleMo(f.size, maxOctets, locale), max: tailleMo(maxOctets, maxOctets, locale) };
  if (nombre > 1) {
    return { key: "{n} fichiers dépassent {max} Mo (le plus lourd fait {size} Mo). Exporte tes vidéos en 1080p ou envoie un lien WeTransfer.", vars: { ...vars, n: nombre } };
  }
  return estVideo(f)
    ? { key: "Ta vidéo fait {size} Mo, la limite est {max} Mo. Exporte-la en 1080p ou envoie un lien WeTransfer.", vars }
    : { key: "Ton fichier fait {size} Mo, la limite est {max} Mo. Envoie-le par WeTransfer.", vars };
}

/** Pourquoi le stockage a refusé un envoi : trop gros, type refusé, autre refus, ou réseau. */
export type EchecStockage = "trop-gros" | "type" | "refuse" | "reseau";

type ErreurLue = { status?: unknown; statusCode?: unknown; code?: unknown; error?: unknown; message?: unknown };

/**
 * Raison d'un échec, lue dans l'erreur de la librairie Supabase (StorageApiError :
 * `status`, `statusCode`, `code`, `message`) ou dans la réponse d'un envoi signé (statut HTTP
 * et corps JSON `{ statusCode, error, message }`). Le stockage dit « trop gros » de plusieurs
 * façons selon la version : statut 413, `statusCode` « 413 », code `EntityTooLarge`,
 * « Payload too large », « The object exceeded the maximum allowed size ».
 * Sans réponse du serveur (statut 0, erreur inconnue) : réseau.
 */
export function raisonEchecStockage(err: unknown): EchecStockage {
  if (!err || typeof err !== "object") return "reseau";
  const e = err as ErreurLue;
  const status = Number(e.status) || 0;
  const statusCode = String(e.statusCode ?? "");
  const code = String(e.code ?? "");
  const texte = `${String(e.error ?? "")} ${String(e.message ?? "")}`.toLowerCase();
  if (status === 413 || statusCode === "413" || /entitytoolarge/i.test(code) || /payload too large|entity too large|exceeded the maximum allowed size|too large/.test(texte)) return "trop-gros";
  if (status === 415 || statusCode === "415" || /invalidmimetype/i.test(code) || /mime type|not supported/.test(texte)) return "type";
  const http = status || Number(statusCode) || 0;
  return http >= 400 ? "refuse" : "reseau";
}

/** Raison d'un envoi signé (PUT) qui a échoué : statut HTTP (0 : pas de réponse) et corps. */
export function raisonEchecEnvoi(status: number, corps: string): EchecStockage {
  if (!status) return "reseau";
  let lu: ErreurLue = {};
  try {
    const j = JSON.parse(corps) as unknown;
    if (j && typeof j === "object") lu = j as ErreurLue;
  } catch {
    lu = { message: corps };
  }
  return raisonEchecStockage({ ...lu, status });
}

/** Le message juste pour un envoi refusé, avec une solution. */
export function messageEchecDepot(raison: EchecStockage, f: FichierDepot, maxOctets = DOCUMENTS_MAX_OCTETS, locale = "fr-FR"): MessageDepot {
  if (raison === "trop-gros") {
    if (f.size > maxOctets) return messageTropLourd(f, maxOctets, locale);
    return estVideo(f)
      ? { key: "Vidéo trop lourde pour l'envoi. Exporte-la en 1080p ou envoie un lien WeTransfer.", vars: {} }
      : { key: "Fichier trop lourd pour l'envoi. Envoie-le par WeTransfer.", vars: {} };
  }
  if (raison === "type") {
    return { key: "« {file} » : type de fichier non accepté (PDF, photo, vidéo, son, Office, texte, CSV ou zip)", vars: { file: String(f.name ?? "") } };
  }
  if (raison === "refuse") return { key: "Envoi refusé. Réessaie dans un instant ou préviens ton agence.", vars: {} };
  return { key: "Envoi interrompu. Vérifie ta connexion et réessaie.", vars: {} };
}
