/**
 * Ouvrir l'agenda SUR un rendez-vous (logique PURE, testée par agendaFocus.test.ts).
 *
 * Espace créateur : toucher un rendez-vous dans l'Accueil (« Prochains rendez-vous », « Ta
 * prochaine étape », Aujourd'hui) ouvre le Planning centré sur ce rendez-vous, avec sa fiche
 * ouverte (`EventCalendar`, prop `focusId`). Ici : quel rendez-vous ouvrir, et où placer
 * l'agenda (mois du rendez-vous, ou lundi de sa semaine en vue Semaine).
 */

export type VueAgenda = "day" | "month" | "week" | "list";

/** Date locale d'une clé « AAAA-MM-JJ », null si illisible. */
function jourLocal(iso: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? "").trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 ? d : null;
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
