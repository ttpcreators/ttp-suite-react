// ============================================================================
// _shared/lienCourt.ts : les liens que l'agence envoie, propres et courts (règles pures).
// ----------------------------------------------------------------------------
// Demande de Marc (29 décembre 2026) : un lien qui inspire confiance. Au lieu d'une adresse
// technique (…supabase.co/storage/…?token=…), le nom de domaine de l'agence, un mot lisible et un
// code : app.ttpcreators.pro/document/?contrat-halto-3fa9c1d27b60. Le mot n'ouvre rien, seul le
// code compte. Table liens_courts, fonction `lien`, pages public/document/ et public/relier/.
// Sans réseau ni API Deno : testé par lienCourt.test.ts, partagé avec l'app.
// ============================================================================

export const PAGE_DOCUMENT = "https://app.ttpcreators.pro/document/";
export const PAGE_RELIER = "https://app.ttpcreators.pro/relier/";
/** Durée d'un lien : celle demandée, 31 jours au plus (la base le garantit aussi). */
export const LIEN_JOURS_DEFAUT = 7;

export type TypeLien = "fichier" | "gmail" | "instagram";
export type GenreLien = "contrat" | "pdf" | "image" | "video" | "fichier";

/** Un nom écrit pour une adresse : « Côte & Mer » → « cote-mer », 30 signes au plus, coupé entre deux mots. */
export function dansAdresse(s: string): string {
  const mots = String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (mots.length <= 30) return mots;
  const coupe = mots.slice(0, 31);
  return (coupe.lastIndexOf("-") > 9 ? coupe.slice(0, coupe.lastIndexOf("-")) : mots.slice(0, 30)).replace(/-$/, "");
}

/** Le code à la fin d'un lien (« halto-3fa9c1d27b60 » → « 3fa9c1d27b60 »), ou null. */
export const lireCode = (p: unknown): string | null => /^(?:[a-z0-9-]{1,30}-)?([0-9a-f]{12})$/.exec(String(p ?? ""))?.[1] ?? null;

export const lienCourt = (type: TypeLien, titre: string, code: string) =>
  `${type === "fichier" ? PAGE_DOCUMENT : PAGE_RELIER}?${[dansAdresse(type === "fichier" ? titre : `${type} ${titre}`), code].filter(Boolean).join("-")}`;

/** Le nom montré à celui qui ouvre le lien : sans extension, tirets bas ni préfixe technique. */
export function titreFichier(nom: string): string {
  const t = String(nom ?? "").replace(/^(?:\d{10,}|[0-9a-f]{8}-[0-9a-f-]{27})[-_]/i, "").replace(/\.[a-z0-9]{2,5}$/i, "").replace(/_+/g, " ").replace(/\s+/g, " ").trim();
  return t.slice(0, 120) || "Document";
}

/** Ce que la page montre, d'après le chemin de stockage. Un HTML n'est affiché que s'il vient des contrats. */
export function genreLien(bucket: string, chemin: string): GenreLien {
  const ext = /\.([a-z0-9]+)$/i.exec(chemin)?.[1]?.toLowerCase() ?? "";
  if (/^html?$/.test(ext)) return bucket === "documents" && /^contracts\/[A-Za-z0-9._-]+$/.test(chemin) ? "contrat" : "fichier";
  if (ext === "pdf") return "pdf";
  if (["jpg", "jpeg", "png", "webp", "gif", "avif"].includes(ext)) return "image";
  return ["mp4", "mov", "m4v", "webm"].includes(ext) ? "video" : "fichier";
}

/** Nom du fichier téléchargé : le titre, avec la vraie extension du chemin. */
export function nomTelecharge(titre: string, chemin: string): string {
  const ext = /\.[a-z0-9]+$/i.exec(chemin)?.[0] ?? "";
  return `${titre.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim() || "Document"}${ext}`;
}
