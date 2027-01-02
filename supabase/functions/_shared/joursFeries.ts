// ============================================================================
// _shared/joursFeries.ts : les jours fériés en France (logique PURE, sans IO).
// ----------------------------------------------------------------------------
// Constat du 23/12/2026 : la file d'envoi et la page de réservation ne connaissaient que les jours
// de la semaine. Des mails de prospection seraient partis le jour de Noël, et une visio avait été
// réservée ce jour-là. Un jour férié compte maintenant comme un dimanche : aucun premier mail de
// la file (_shared/fileEnvoi.ts), aucun créneau de visio (_shared/rdv.ts).
// Les onze jours fériés du code du travail (article L3133-1), sans ceux d'Alsace-Moselle.
// ============================================================================

import { decale, paques } from "./tempsForts.ts";

const FIXES: Record<string, string> = {
  "01-01": "jour de l'an",
  "05-01": "fête du Travail",
  "05-08": "8 mai",
  "07-14": "14 juillet",
  "08-15": "Assomption",
  "11-01": "Toussaint",
  "11-11": "11 novembre",
  "12-25": "Noël",
};

/** Le nom du jour férié de cette date (AAAA-MM-JJ), ou null : un jour ordinaire. */
export function jourFerie(jour: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) return null;
  const fixe = FIXES[jour.slice(5)];
  if (fixe) return fixe;
  const p = paques(Number(jour.slice(0, 4)));
  if (jour === decale(p, 1)) return "lundi de Pâques";
  if (jour === decale(p, 39)) return "Ascension";
  if (jour === decale(p, 50)) return "lundi de Pentecôte";
  return null;
}

const plusUn = (jour: string) => new Date(Date.parse(`${jour}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Un jour où l'on travaille : du lundi au vendredi, et pas férié. */
export const jourOuvre = (jour: string): boolean => ![0, 6].includes(new Date(`${jour}T12:00:00Z`).getUTCDay()) && !jourFerie(jour);

/** `n` jours ouvrés après `jour` (0 : ce jour là s'il est ouvré, sinon le suivant qui l'est). */
export function plusOuvres(jour: string, n: number): string {
  let j = jour;
  while (!jourOuvre(j)) j = plusUn(j);
  for (let i = 0; i < n; i++) do j = plusUn(j); while (!jourOuvre(j));
  return j;
}
