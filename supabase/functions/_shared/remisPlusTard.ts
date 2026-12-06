// ============================================================================
// _shared/remisPlusTard.ts : « Remis à plus tard » (statut « reporte » de agent.actions, lot 4 de
// docs/DONNEES-ET-ALFRED.md, 6 décembre 2026). Marc remet une proposition à plus tard (bouton
// « Plus tard » sur Telegram) : Alfred la passe en « reporte » avec l'heure où la lui remontrer
// (ecarter_proposition), au lieu d'une ligne dans etat/a-valider.md.
// Règles PURES, testées par remisPlusTard.test.ts.
// ============================================================================

/** Une remise à plus tard ne dépasse pas 60 jours (au delà, la situation a changé : on écarte). */
export const REPORT_MAX_JOURS = 60;

/** Décalage de Paris (minutes) à l'instant t. */
function decalageParis(t: number): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(t))
      .map((x) => [x.type, x.value]),
  );
  return (Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute)) - Math.floor(t / 60_000) * 60_000) / 60_000;
}

/** « 2026-12-07 », 9 h, heure de Paris → instant (ms). */
function heureParis(jour: string, h: number, m: number): number {
  const [y, mo, d] = jour.split("-").map(Number);
  const naif = Date.UTC(y, mo - 1, d, h, m);
  const t = naif - decalageParis(naif) * 60_000;
  // Changement d'heure entre les deux : on recale une fois.
  return naif - decalageParis(t) * 60_000;
}

/**
 * L'heure où remontrer une proposition remise à plus tard : « AAAA-MM-JJ HH:MM » (Paris),
 * « AAAA-MM-JJ » (9 h), une date ISO complète, ou rien (demain 9 h). Refusée si elle est déjà
 * passée ou à plus de 60 jours.
 */
export function heureDeReport(v: unknown, maintenant = new Date()): { iso: string } | { erreur: string } {
  const brut = String(v ?? "").trim();
  let t: number;
  if (!brut) {
    const demain = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date(maintenant.getTime() + 86_400_000));
    t = heureParis(demain, 9, 0);
  } else {
    const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2})[:h](\d{2}))?$/.exec(brut);
    if (m) t = heureParis(m[1], m[2] ? Number(m[2]) : 9, m[3] ? Number(m[3]) : 0);
    else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(brut)) t = Date.parse(brut);
    else return { erreur: `jusqu_au illisible : « ${brut.slice(0, 40)} » (AAAA-MM-JJ HH:MM, heure de Paris)` };
  }
  if (!Number.isFinite(t)) return { erreur: "jusqu_au illisible (AAAA-MM-JJ HH:MM, heure de Paris)" };
  if (t <= maintenant.getTime()) return { erreur: "jusqu_au est déjà passé : donne une heure à venir" };
  if (t > maintenant.getTime() + REPORT_MAX_JOURS * 86_400_000) return { erreur: `jusqu_au à plus de ${REPORT_MAX_JOURS} jours : écarte plutôt la proposition` };
  return { iso: new Date(t).toISOString() };
}

/** La remise est arrivée à son heure : Alfred la remontre à Marc. */
export const reportEchu = (reporteJusqu: string | null | undefined, maintenant = new Date()) =>
  !reporteJusqu || !(Date.parse(reporteJusqu) > maintenant.getTime());

/** Le statut « reporte » n'existe pas encore en base (SQL 2026-12-06 pas lancé) : contrainte ou colonne refusée. */
export function reportPasEnPlace(e: { code?: string; message?: string } | null | undefined): boolean {
  if (!e) return false;
  return e.code === "23514" || e.code === "42703" || e.code === "PGRST204" || /actions_statut_check|reporte_jusqu/.test(e.message ?? "");
}
