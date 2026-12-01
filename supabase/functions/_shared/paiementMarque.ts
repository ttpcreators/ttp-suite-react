// ============================================================================
// _shared/paiementMarque.ts : comment une marque paie (demande de Marc, 1er décembre 2026, lot B
// de la feuille de route d'Alfred) : délai moyen entre la facture et le paiement, factures encore
// dues et le total facturé. Ajouté au dossier d'une marque. Logique PURE, testée.
// ============================================================================

import { amountOf } from "./reversements.ts";

export type FactureMarque = { amount?: unknown; date?: unknown; paid_at?: unknown; status?: unknown };

const jour = (v: unknown): number | null => {
  const t = Date.parse(String(v ?? "").slice(0, 10));
  return Number.isFinite(t) ? t : null;
};

export function lignePaiement(fs: FactureMarque[], maintenant: number): string | null {
  if (!fs.length) return null;
  const delais: number[] = [];
  let dues = 0;
  let total = 0;
  for (const f of fs) {
    total += amountOf(f.amount) || 0;
    const d = jour(f.date);
    const p = jour(f.paid_at);
    if (d !== null && p !== null && p >= d) delais.push(Math.round((p - d) / 86400000));
    else if (!/pay/i.test(String(f.status ?? "")) && d !== null && maintenant - d > 30 * 86400000) dues++;
  }
  const moyen = delais.length ? Math.round(delais.reduce((a, b) => a + b, 0) / delais.length) : null;
  const parts = [
    moyen !== null ? `paie en ${moyen} jours en moyenne (${delais.length} facture(s) payée(s))` : "aucun paiement daté",
    dues ? `${dues} facture(s) de plus de 30 jours pas encore payée(s)` : "",
    total ? `${Math.round(total).toLocaleString("fr-FR")} € facturés en tout` : "",
  ].filter(Boolean);
  return `Paiements : ${parts.join(" · ")}.`;
}
