// ============================================================================
// _shared/absencesPrevues.ts : ce qui manque à la base, et dont l'app se passe en attendant le SQL.
// ----------------------------------------------------------------------------
// Une fonction ou une colonne dont le SQL attend encore l'accord de Marc : ce n'est pas un bug, et
// l'alerte « Bug dans l'app » se répétait chaque jour sur Telegram. Liste fermée, et pour l'absence
// seulement : toute autre panne au même endroit est signalée. À retirer d'ici quand le SQL est lancé.
// Lue deux fois : par l'app avant d'envoyer (src/lib/bugSignal.ts), et par `report-error` à l'arrivée,
// car une app iPhone déjà installée garde son ancien code et continue d'envoyer.
// Testé par src/lib/bugSignal.test.ts.
// ============================================================================

const ABSENCES: { codes: string[]; ressource: string; mot?: string }[] = [
  { codes: ["PGRST202"], ressource: "rpc/nouvelles_vues" }, // sql/2026-12-29-mail-du-soir.sql
  { codes: ["42703", "PGRST204"], ressource: "creators", mot: "mail_du_soir" }, // même fichier
];

export const absencePrevue = (code: string, ressource: string, message: string): boolean =>
  ABSENCES.some((a) => a.ressource === ressource && a.codes.includes(code) && (!a.mot || new RegExp(`\\b${a.mot}\\b`).test(message)));

/** Le même refus, déjà mis en phrase par l'app : « [base] PGRST202 Could not find… · POST rpc/nouvelles_vues ». */
export function signalementPrevu(phrase: string): boolean {
  const m = /^\[base\] (\S+)([\s\S]*) · [A-Z]+ (\S+)$/.exec(phrase.trim());
  return !!m && absencePrevue(m[1], m[3], m[2]);
}
