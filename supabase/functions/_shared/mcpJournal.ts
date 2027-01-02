// ============================================================================
// _shared/mcpJournal.ts : la ligne écrite dans `mcp_log` à chaque appel d'un outil du
// connecteur Claude (ttp-mcp/tools.ts, callTool).
// ----------------------------------------------------------------------------
// Audit du 24 novembre 2026 (point M1) : le journal gardait la demande et « réussi ou non »,
// pas la raison de l'échec. Résultat : 15 brouillons de mail ratés sur 89 en 3 jours, retentés
// jusqu'à 5 fois de suite, sans qu'on puisse dire pourquoi. La raison est maintenant gardée
// dans la colonne `error` (SQL 2026-11-24-mcp-log-erreur).
// Règles PURES, testées par mcpJournal.test.ts. Textes coupés sans casser d'emoji (couper,
// _shared/texteSur.ts) : une moitié d'emoji seule faisait refuser la ligne du journal.
// ============================================================================

import { OUTILS_APPELS, raconteUnAppel, REFUS_JOURNAL } from "./appels.ts";
import { normaliserArgs } from "./argsAlias.ts";
import { couper } from "./texteSur.ts";

/** Longueur gardée de la demande (arguments de l'outil). */
export const MAX_RESUME = 300;
/** Longueur gardée de la raison d'un échec. */
export const MAX_ERREUR = 400;

export type LigneJournal = {
  user_id: string;
  grant_id: string;
  tool: string;
  summary: string;
  ok: boolean;
  error?: string;
};

/** Raison d'un appel raté, sur une ligne et bornée. null si l'appel a réussi ou n'a rien dit. */
export function erreurJournal(res: { text?: unknown; isError?: boolean }): string | null {
  if (!res.isError) return null;
  const texte = String(res.text ?? "").replace(/\s+/g, " ").trim();
  return texte ? couper(texte, MAX_ERREUR) || null : null;
}

/** La ligne du journal : la colonne `error` n'est posée que pour un appel raté. */
export function ligneJournal(p: { userId: string; grantId: string; tool: string; args: unknown; res: { text?: unknown; isError?: boolean } }): LigneJournal {
  // Les appels de Marc : trois fondateurs lisent ce journal, deux seulement lisent les appels.
  if ((OUTILS_APPELS as readonly string[]).includes(p.tool)) {
    const id = String((p.args as { id?: unknown } | null)?.id ?? "");
    p = { ...p, args: /^[0-9a-f-]{36}$/i.test(id) ? { id } : {}, res: p.res.isError ? { text: REFUS_JOURNAL, isError: true } : {} };
  }
  // Le débrief d'un appel ou d'une visio : pas davantage ici.
  const dits = (p.args ?? {}) as Record<string, unknown>;
  if (p.tool === "noter_visio") p = { ...p, args: { rdv: dits.rdv, resultat: dits.resultat } };
  if (p.tool === "noter_journal") {
    // Le titre sous le nom que l'outil lira (« titre », « sujet »), ou le début du texte quand il n'y en a pas.
    const lus = normaliserArgs(["agent", "action", "detail"], dits, p.tool).args;
    if (raconteUnAppel(lus.action) || (!String(lus.action ?? "").trim() && raconteUnAppel(lus.detail))) p = { ...p, args: { agent: dits.agent, action: "Appel traité" } };
  }
  // Un échange au téléphone : sa note reste dans la fiche du contact.
  if (p.tool === "noter_echange_contact") {
    const { contact, canal, type, date, note } = normaliserArgs(["contact", "canal", "type", "note", "date"], dits, p.tool).args;
    if (canal === "tel" || raconteUnAppel(note)) p = { ...p, args: { contact, canal, type, date } };
  }
  let summary = "";
  try {
    // Les valeurs courtes d'abord (1er décembre 2026) : le résumé est coupé à MAX_RESUME, et un long
    // texte de mail en tête faisait disparaître les champs utiles (angle, createur, fil).
    const args = p.args && typeof p.args === "object" && !Array.isArray(p.args)
      ? Object.fromEntries(Object.entries(p.args as Record<string, unknown>).sort((x, y) => (JSON.stringify(x[1]) ?? "").length - (JSON.stringify(y[1]) ?? "").length))
      : p.args ?? {};
    summary = couper(JSON.stringify(args), MAX_RESUME);
  } catch {
    summary = "";
  }
  const ligne: LigneJournal = { user_id: p.userId, grant_id: p.grantId, tool: p.tool, summary, ok: !p.res.isError };
  const erreur = erreurJournal(p.res);
  if (erreur) ligne.error = erreur;
  return ligne;
}

/** La même ligne sans la raison : repli tant que la colonne `error` n'existe pas en prod. */
export function sansErreur(l: LigneJournal): LigneJournal {
  return { user_id: l.user_id, grant_id: l.grant_id, tool: l.tool, summary: l.summary, ok: l.ok };
}

/** L'écriture a été refusée parce que la colonne `error` n'existe pas encore (SQL pas lancé). */
export function colonneErreurAbsente(e: { code?: string; message?: string } | null | undefined): boolean {
  if (!e) return false;
  if (e.code === "42703" || e.code === "PGRST204") return true;
  return /column/i.test(e.message ?? "") && /\berror\b/.test(e.message ?? "");
}
