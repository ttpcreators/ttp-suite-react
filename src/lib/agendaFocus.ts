/**
 * Ouvrir l'agenda SUR un rendez-vous (logique PURE, testée par agendaFocus.test.ts).
 *
 * Espace créateur : toucher un rendez-vous dans l'Accueil (« Prochains rendez-vous », « Ta
 * prochaine étape », Aujourd'hui) ouvre le Planning centré sur ce rendez-vous, avec sa fiche
 * ouverte (`EventCalendar`, prop `focusId`). Ici : quel rendez-vous ouvrir, et où placer
 * l'agenda (mois du rendez-vous, ou lundi de sa semaine en vue Semaine), y compris quand on
 * change de vue (Jour, Semaine, Mois, Liste).
 */

export type VueAgenda = "day" | "month" | "week" | "list";

/** Date locale d'une clé « AAAA-MM-JJ », null si illisible. */
function jourLocal(iso: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? "").trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 ? d : null;
}

/** Lundi de la semaine de ce jour, à minuit. */
const lundiDe = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));

/**
 * Curseur de l'agenda quand on passe d'une vue à l'autre, au téléphone comme sur ordinateur.
 * - Jour, Semaine : aujourd'hui s'il est dans la semaine ou le mois qu'on regardait, sinon le premier
 *   jour qu'on regardait. Depuis la liste, qui n'a pas de date à elle : toujours aujourd'hui.
 * - Mois : celui qu'on regardait (une semaine à cheval compte pour le mois de son jeudi).
 */
export function curseurPourVue(vers: VueAgenda, depuis: VueAgenda, curseur: Date, maintenant: Date): Date {
  if (vers === "list") return curseur;
  const lundi = lundiDe(curseur);
  if (vers === "month") {
    const ref = depuis === "week" ? new Date(lundi.getFullYear(), lundi.getMonth(), lundi.getDate() + 3) : curseur;
    return new Date(ref.getFullYear(), ref.getMonth(), 1);
  }
  const auj = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
  const aujVisible =
    depuis === "list" ||
    (depuis === "week" && lundiDe(auj).getTime() === lundi.getTime()) ||
    (depuis === "month" && auj.getFullYear() === curseur.getFullYear() && auj.getMonth() === curseur.getMonth());
  const jour = aujVisible ? auj : depuis === "week" ? lundi : curseur;
  return vers === "week" ? lundiDe(jour) : jour;
}

/** Curseur de l'agenda pour montrer ce jour : 1er du mois (Mois, Liste) ou lundi de la semaine (Semaine). */
export function curseurAgenda(iso: string | null | undefined, vue: VueAgenda): Date | null {
  const d = jourLocal(iso);
  if (!d) return null;
  if (vue === "day") return d;
  if (vue === "week") {
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d;
  }
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/**
 * Rendez-vous à ouvrir : un VRAI rendez-vous (pas une échéance superposée : brief, facture…)
 * de la liste de l'agenda. null : rien à ouvrir (l'agenda s'ouvre simplement).
 */
export function rdvAOuvrir<E extends { id: string; kind?: string | null }>(events: readonly E[], id: string | null | undefined): E | null {
  if (!id) return null;
  return events.find((e) => e.id === id && (!e.kind || e.kind === "event")) ?? null;
}
