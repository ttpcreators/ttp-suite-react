/**
 * Helpers de date partagés — les échéances (`due`) sont saisies via un
 * `<input type="date">` (calendrier natif) qui travaille en "YYYY-MM-DD",
 * mais d'anciennes données peuvent être en texte libre "jj/mm/aaaa".
 */

/** Texte libre ("03/07/2026", "2026-07-03", "—", "") → "YYYY-MM-DD" pour un `<input type="date">`, ou "" si vide/illisible. */
export function toISODate(s: unknown): string {
  const t = String(s ?? "").trim();
  if (!t || t === "—") return "";
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(t);
  if (!fr) return "";
  const y = fr[3].length === 2 ? "20" + fr[3] : fr[3];
  return `${y}-${fr[2].padStart(2, "0")}-${fr[1].padStart(2, "0")}`;
}

/** Date LOCALE du jour en "YYYY-MM-DD" — pas d'UTC (évite le décalage de date en soirée). */
export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** N'importe quel format → "jj/mm/aaaa" pour l'affichage. "—" si vide ; renvoie tel quel si déjà libre. */
export function frDate(s: unknown): string {
  const t = String(s ?? "").trim();
  if (!t || t === "—") return "—";
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return t;
}

/*
 * FORMATS D'AFFICHAGE : un seul format par type d'information, partout dans l'app
 * (règles de Marc, 2026-10-22). Ne pas en inventer d'autre dans une page.
 *   • une date   → « 21 oct. » (année ajoutée hors de l'année en cours : « 21 oct. 2025 ») ;
 *   • une durée  → « 23 j », « 4 mois », « 1 an » ;
 *   • l'heure n'est ajoutée (« 21 oct. à 18:44 ») que là où elle est l'information
 *     (rendez-vous, publication programmée, journal technique) ;
 *   • un état vide → un seul mot, « Aucun », ou un tiret « — ».
 * Restent à part : les documents (PDF, contrats : date longue), les mois (« octobre 2026 »)
 * et les calendriers.
 */

/** Tiret des valeurs vides (colonne, champ de fiche). */
export const EMPTY = "—";

/** Valeur de date (ISO, « AAAA-MM-JJ », horodatage, Date) → Date, ou null si illisible. */
function asDate(v: unknown): Date | null {
  if (v == null || v === "" || v === "—") return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === "number") return new Date(v);
  const s = String(v).trim();
  // « AAAA-MM-JJ » seul = jour local (pas minuit UTC, qui recule d'un jour à l'ouest).
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const d = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), 12) : new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Une date : « 21 oct. », ou « 21 oct. 2025 » hors de l'année en cours. "" si illisible.
 * Autour du Nouvel An : à un mois près, l'année ne se dit pas (fin décembre, « 4 janv. » est la semaine
 * prochaine) ; du coup, le 4 janvier d'il y a presque un an la dit, pour qu'on ne les confonde jamais.
 */
export function fmtDay(v: unknown, locale = "fr-FR", now: Date = new Date()): string {
  const d = asDate(v);
  if (!d) return "";
  const jours = Math.abs(d.getTime() - now.getTime()) / 86_400_000;
  const year = d.getFullYear() === now.getFullYear() ? jours > 333 : jours > 31;
  return d.toLocaleDateString(locale, { day: "numeric", month: "short", ...(year ? { year: "numeric" as const } : {}) });
}

/** « Mardi 29 décembre » : la date du jour en tête d'un accueil (app iPhone). */
export function fmtDayTitle(locale = "fr-FR", now: Date = new Date()): string {
  const d = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" }).format(now);
  return d.charAt(0).toUpperCase() + d.slice(1);
}

/** Une date et l'heure, seulement quand l'heure est l'information : « 21 oct. à 18:44 ». */
export function fmtDayTime(v: unknown, locale = "fr-FR", now: Date = new Date()): string {
  const d = asDate(v);
  if (!d) return "";
  const time = d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  return locale.startsWith("fr") ? `${fmtDay(d, locale, now)} à ${time}` : `${fmtDay(d, locale, now)}, ${time}`;
}

/** L'heure seule, pour une liste de la journée (page Alfred, « Fait aujourd'hui ») : « 18:44 ». */
export function fmtTime(v: unknown, locale = "fr-FR"): string {
  const d = asDate(v);
  return d ? d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) : "";
}

/** Une durée en jours pleins : « 0 j », « 23 j », « 4 mois », « 1 an », « 2 ans ». */
export function fmtAgoDays(days: number): string {
  const n = Math.max(0, Math.floor(days));
  if (n < 30) return `${n} j`;
  if (n < 365) return `${Math.max(1, Math.round(n / 30))} mois`;
  const y = Math.floor(n / 365);
  return `${y} an${y > 1 ? "s" : ""}`;
}

/** Durée écoulée depuis une date (même format que `fmtAgoDays`). "" si illisible. */
export function fmtAgoSince(v: unknown, now: number = Date.now()): string {
  const d = asDate(v);
  return d ? fmtAgoDays((now - d.getTime()) / 86400000) : "";
}

/** La même chose, mais seule dans une ligne : « aujourd'hui » et « hier » plutôt que « 0 j » et « 1 j ». */
export function fmtDepuis(v: unknown, now: number = Date.now()): string {
  const d = asDate(v);
  if (!d) return "";
  const minuit = (t: Date) => new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
  const jours = Math.round((minuit(new Date(now)) - minuit(d)) / 86400000);
  return jours <= 0 ? "aujourd'hui" : jours === 1 ? "hier" : fmtAgoDays(jours);
}

/**
 * Une date saisie sous n'importe quelle forme (« 2026-11-04 », horodatage ISO, « 04/11/2026 »)
 * → « 4 nov. » ; un texte libre (« fin juin ») est rendu tel quel, une valeur vide donne "".
 */
export function fmtDayAny(v: unknown, locale = "fr-FR", now: Date = new Date()): string {
  const t = String(v ?? "").trim();
  if (!t || t === "—") return "";
  if (/^\d{4}-\d{2}-\d{2}T/.test(t)) return fmtDay(t, locale, now) || t;
  const iso = toISODate(t);
  return (iso ? fmtDay(iso, locale, now) : "") || t;
}
