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

/** Nombre de chiffres d'un morceau de texte. */
const digitCount = (s: string) => s.replace(/\D/g, "").length;

/**
 * Séparateurs possibles entre deux numéros d'un même champ : tous ensemble d'abord, puis un
 * par un (« 06/12/34/56/78 ou 07/11/22/33/44 » ne se coupe bien que sur « ou »).
 */
const SEPARATEURS = [/\s*(?:[/,;|]|\bou\b)\s*/i, /\s*,\s*/, /\s*;\s*/, /\s*\|\s*/, /\s+ou\s+/i, /\s*\/\s*/];

/**
 * Premier numéro d'un champ qui en contient plusieurs (« 06 12 34 56 78 / 01 23 45 67 89 »,
 * « 06… ou 07… ») : sinon les chiffres des deux numéros se colleraient. On ne coupe que si
 * chaque morceau compte au moins 8 chiffres : « 06/12/34/56/78 » reste un seul numéro.
 */
export function firstPhone(raw?: string | null): string {
  const v = filledValue(raw);
  for (const sep of SEPARATEURS) {
    const parts = v.split(sep);
    if (parts.length > 1 && parts.every((p) => digitCount(p) >= 8)) return (parts[0] ?? "").trim();
  }
  return v;
}

/**
 * Lien « tel: » : seuls restent les chiffres et le « + » (« Tél : », espaces, points,
 * parenthèses retirés), « 00 » devient « + ». Un numéro sans indicatif reste local : le
 * téléphone l'appelle comme on le compose ; un numéro français de 9 chiffres saisi sans le 0
 * (« 6 12 34 56 78 ») le retrouve. null si moins de 4 chiffres.
 */
export function telHref(raw?: string | null): string | null {
  const v = firstPhone(raw);
  if (!v) return null;
  // « +33 (0)6 … » : le (0) facultatif ne se compose pas. L'indicatif se lit après nettoyage :
  // « (+33) 6… » ou « Tél : +33 6… » restent internationaux.
  const clean = v.replace(/\(\s*0\s*\)/g, "").replace(/[^\d+]/g, "");
  const intl = clean.startsWith("+") || clean.startsWith("00");
  let digits = clean.replace(/\D/g, "");
  if (clean.startsWith("00")) digits = digits.slice(2);
  else if (!intl && digits.length === 9 && !digits.startsWith("0")) digits = `0${digits}`;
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
