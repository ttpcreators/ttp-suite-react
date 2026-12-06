/*
 * Ce qu'Alfred sait revient dans l'app (lot 4 de docs/DONNEES-ET-ALFRED.md, 6 décembre 2026) :
 * ses rappels et délégations en cours (table agent.rappels, remplie par alfred-pont depuis
 * etat/rappels.md et etat/delegations.md de l'iMac) et les propositions que Marc a remises à
 * plus tard (statut « reporte » de agent.actions). Logique pure, testée par agentRappels.test.ts ;
 * l'accès base est dans agentRappelsDb.ts.
 */

export type Rappel = {
  id: string;
  genre: "rappel" | "delegation";
  quand: string | null;
  echeance: string | null;
  texte: string;
  envoi_autorise: boolean;
  ordre: number;
  maj_le: string;
};

const t = (iso: string | null | undefined) => {
  const n = Date.parse(String(iso ?? ""));
  return Number.isFinite(n) ? n : null;
};

/**
 * Délégations dans l'ordre du fichier de l'iMac, rappels du plus proche au plus lointain (sans
 * date à la fin), et la dernière mise à jour envoyée par Alfred (null si rien).
 */
export function grouperRappels(rows: Rappel[]): { delegations: Rappel[]; rappels: Rappel[]; majLe: string | null } {
  const delegations = rows.filter((r) => r.genre === "delegation").sort((a, b) => a.ordre - b.ordre);
  const rappels = rows
    .filter((r) => r.genre === "rappel")
    .sort((a, b) => (t(a.echeance) ?? Infinity) - (t(b.echeance) ?? Infinity) || a.ordre - b.ordre);
  const majLe = rows.reduce<string | null>((m, r) => ((t(r.maj_le) ?? 0) > (t(m) ?? 0) ? r.maj_le : m), null);
  return { delegations, rappels, majLe };
}

/** Les propositions remises à plus tard, de la plus proche à remontrer à la plus lointaine. */
export function rangerReportees<T extends { statut: string; reporte_jusqu?: string | null; cree_le: string }>(rows: T[]): T[] {
  return rows
    .filter((r) => r.statut === "reporte")
    .sort((a, b) => (t(a.reporte_jusqu) ?? Infinity) - (t(b.reporte_jusqu) ?? Infinity) || (t(a.cree_le) ?? 0) - (t(b.cree_le) ?? 0));
}

/** La table agent.rappels n'existe pas encore (SQL 2026-12-06 pas lancé) : la section se cache. */
export function rappelsAbsents(e: { code?: string; message?: string } | null | undefined): boolean {
  if (!e) return false;
  return e.code === "42P01" || e.code === "PGRST205" || e.code === "PGRST106" || /agent\.rappels|relation .*rappels/i.test(e.message ?? "");
}
