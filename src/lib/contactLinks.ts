/**
 * Coordonnées actives d'une fiche (marque ou créateur) : appeler, WhatsApp, profil Instagram
 * ou TikTok d'un toucher. Pur : ni React ni Supabase (testé par contactLinks.test.ts).
 */
import { waLink } from "./touches";

/** Valeur vide d'une fiche : rien, des espaces, ou le tiret de remplissage « — ». */
export function filledValue(raw?: string | null): string {
  const v = (raw ?? "").trim();
  return v === "—" || v === "-" ? "" : v;
}

/**
 * Premier numéro d'un champ qui en contient plusieurs (« 06 12 34 56 78 / 01 23 45 67 89 »,
 * « 06… ou 07… ») : sinon les chiffres des deux numéros se colleraient.
 */
export function firstPhone(raw?: string | null): string {
  const v = filledValue(raw);
  return (v.split(/\s*(?:[/,;|]|\bou\b)\s*/i)[0] ?? "").trim();
}

/**
 * Lien « tel: » : le numéro tel qu'il est saisi, sans espaces ni points, « 00 » devenu « + ».
 * Un numéro sans indicatif reste local : le téléphone l'appelle comme on le compose. null si
 * moins de 4 chiffres.
 */
export function telHref(raw?: string | null): string | null {
  const v = firstPhone(raw);
  if (!v) return null;
  const intl = v.startsWith("+") || /^00/.test(v.replace(/[\s.\-()]/g, ""));
  // « +33 (0)6 … » : le (0) facultatif ne se compose pas après l'indicatif.
  let digits = (intl ? v.replace(/\(\s*0\s*\)/g, "") : v).replace(/\D/g, "");
  if (intl && digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length < 4) return null;
  return `tel:${intl ? "+" : ""}${digits}`;
}

/**
 * Lien WhatsApp (wa.me) au format international : un numéro français à 10 chiffres
 * (« 06 12 34 56 78 ») devient +33 6 12 34 56 78. null si le numéro est illisible.
 */
export function whatsappHref(raw?: string | null): string | null {
  return waLink(firstPhone(raw));
}

/** Pseudo d'un réseau (« @marque », « marque », ou l'adresse complète du profil) → « marque ». */
function handleOf(raw: string | null | undefined, host: RegExp): string {
  return filledValue(raw)
    .replace(/^(https?:\/\/)?(www\.|m\.)?/i, "")
    .replace(host, "")
    .replace(/^@/, "")
    .replace(/[/?#].*$/, "")
    .replace(/\s+/g, "");
}

/** Profil Instagram à ouvrir, ou null si le champ est vide. */
export function instagramUrl(raw?: string | null): string | null {
  const h = handleOf(raw, /^instagram\.com\//i);
  return /^[A-Za-z0-9._]+$/.test(h) ? `https://www.instagram.com/${h}/` : null;
}

/** Profil TikTok à ouvrir, ou null si le champ est vide. */
export function tiktokUrl(raw?: string | null): string | null {
  const h = handleOf(raw, /^tiktok\.com\/@?/i);
  return /^[A-Za-z0-9._]+$/.test(h) ? `https://www.tiktok.com/@${h}` : null;
}
