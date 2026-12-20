/**
 * Reversements créateurs : ce que l'agence doit à chaque créateur, au centime.
 * La règle vit dans UN seul fichier, supabase/functions/_shared/reversements.ts, partagé
 * avec le connecteur Claude (outil `reversements` d'Alfred) et le résumé du matin : la page
 * et Alfred donnent toujours le même reste à verser. Ce module la réexporte avec les types
 * de l'app.
 *   - dû = part créateur (HT moins commission) des factures PAYÉES par la marque ;
 *   - versé = virements enregistrés (blob `creatorPayouts`) ;
 *   - reste = dû moins versé.
 * L'argent dû à un ancien créateur (sorti du roster) reste dû : il garde sa ligne.
 */
import {
  activeRosterNames,
  allocate,
  overpaid,
  owesMoney,
  reversementRows as sharedRows,
  reversementTotals,
  type RevLine,
  type RevRow as SharedRow,
} from "../../supabase/functions/_shared/reversements.ts";

export { activeRosterNames, allocate, overpaid, owesMoney, reversementTotals, type RevLine };

export type RevInvoice = {
  id: string; amount: string | null; status: string | null; creator: string | null;
  /** Pour le détail (facultatifs) : marque, numéro, dates, collab. */
  party?: string | null; ref?: string | null; date?: string | null; paid_at?: string | null; collab_id?: string | null;
};
export type Payout = { id: string; date: string; amount: number; note?: string };
export type PayoutsMap = Record<string, Payout[]>;
export type RevRow = SharedRow<Payout>;

export const reversementRows = (input: Parameters<typeof sharedRows<Payout>>[0]): RevRow[] => sharedRows<Payout>(input);

/**
 * Note d'un virement en version courte pour la ligne (le texte entier reste au clic) :
 * sans parenthèses, coupée à la première virgule, « : » ou « · », puis à `max` caractères
 * sur un mot. `coupee` dit s'il y a plus à lire.
 */
export function noteCourte(note: string | undefined, max = 40): { court: string; coupee: boolean } {
  const plein = String(note ?? "").replace(/\s+/g, " ").trim();
  if (!plein) return { court: "", coupee: false };
  let court = plein.replace(/\s*\([^)]*\)/g, "").split(/\s*[,;:·]\s|\s[–—-]\s/)[0].trim();
  if (court.length > max) {
    const cut = court.slice(0, max);
    court = `${(cut.lastIndexOf(" ") > max / 2 ? cut.slice(0, cut.lastIndexOf(" ")) : cut).replace(/[\s,.;:]+$/, "")}…`;
  }
  return { court, coupee: court !== plein };
}
