// ============================================================================
// _shared/suiviClaude.ts : les suivis sortis de la to-do (2 janvier 2027).
// ----------------------------------------------------------------------------
// La to-do ne garde que ce qu'une personne doit faire elle-même. Les relances à reprogrammer et les
// attentes de réponse en sont sorties : 212 tâches cochées « Fait » d'un coup par le Claude de Gianni,
// avec une marque en tête de leur détail : « [SUIVI CLAUDE] … Pas encore faite : Claude la reprend à son
// échéance. » Close, la marque devient « [SUIVI TERMINÉ] ».
// Partout ailleurs, elles passaient pour faites : Alfred pouvait les recréer à côté, annoncer « c'est
// fait », ou classer « Perdu » une vente encore suivie. Ici : les reconnaître, les lire, les clore.
// Pur (ni Supabase ni réseau), importé aussi par l'app. Testé par suiviClaude.test.ts.
// ============================================================================

export const MARQUE_SUIVI = "[SUIVI CLAUDE]";
export const MARQUE_TERMINE = "[SUIVI TERMINÉ]";
const MARQUE_RENDUE = "[REMISE DANS LA TO-DO]";
/** Qui reprend un suivi à sa date. */
export const QUI_SUIT = "le Claude de Gianni";

type Tache = { done?: unknown; descr?: unknown; due?: unknown };

/** Le motif de la marque, pour `ilike`. */
export const MOTIF_SUIVI = `%${MARQUE_SUIVI}%`;
/** PostgREST, pour `.or()` : une tâche ouverte, ou un suivi. */
export const OUVERTE_OU_SUIVIE = `done.eq.false,descr.ilike.${JSON.stringify(MOTIF_SUIVI)}`;

/** Cochée dans l'app, mais pas faite : un suivi à reprendre à sa date. */
export const estSuivi = (t: Tache): boolean => t.done === true && String(t.descr ?? "").includes(MARQUE_SUIVI);

/** La date de reprise (AAAA-MM-JJ), ou "" sans échéance. */
export const reprise = (t: Tache): string => String(t.due ?? "").match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? "";

const jjmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** « reprise le 12/01 », ou « en suivi » sans date : pour une ligne courte. */
export const ditReprise = (t: Tache): string => (reprise(t) ? `reprise le ${jjmm(reprise(t))}` : "en suivi");
/** « suivi par le Claude de Gianni, reprise le 12/01 ». */
export const ditSuivi = (t: Tache): string => `suivi par ${QUI_SUIT}${reprise(t) ? `, ${ditReprise(t)}` : ""}`;

/** Les suivis, le plus ancien d'abord ; ceux sans date à la fin. */
export function parReprise<T extends Tache>(l: readonly T[]): T[] {
  return [...l].sort((a, b) => (reprise(a) || "9999").localeCompare(reprise(b) || "9999"));
}

/** Ceux à reprendre ce jour-là, ou qui l'étaient déjà, le plus ancien d'abord. */
export const duJour = <T extends Tache>(l: readonly T[], jour: string): T[] => parReprise(l.filter((t) => reprise(t) && reprise(t) <= jour));
export const aReprendre = (l: readonly Tache[], jour: string): number => duJour(l, jour).length;

/** Le détail d'un suivi fait pour de bon. */
export const detailClos = (descr: unknown): string => String(descr ?? "").split(MARQUE_SUIVI).join(MARQUE_TERMINE);
/** Le détail d'un suivi remis dans la to-do. */
export const detailRendu = (descr: unknown): string => String(descr ?? "").split(MARQUE_SUIVI).join(MARQUE_RENDUE);
