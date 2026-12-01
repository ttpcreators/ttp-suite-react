/**
 * Pilotage de l'agence (lot 5 de la feuille de route, 2026-12-01). Logique PURE, testée :
 *   - `rentabilite` : sur les 12 derniers mois, ce que chaque créateur rapporte à l'agence
 *     (commission) et ce que chaque marque a payé (HT), factures payées seulement ;
 *   - `bilanPerdus` : les deals perdus du pipeline, par raison notée (blob `prospectPerte`).
 */
import { partyBrand, sameBrand } from "./brandRecord";
import { invoiceTotals, type InvoiceDetailLike } from "./invoice";
import { parseAmount } from "./money";

export type InvoiceRow = { id: string; party: string | null; creator: string | null; amount: string | null; status: string | null; paid_at?: string | null; date?: string | null };

const jour = (v: string | null | undefined) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const ecart = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000);

export type LigneCreateur = { name: string; factures: number; ht: number; commission: number };
export type LigneMarque = { brand: string; factures: number; ht: number };

export function rentabilite(
  invoices: InvoiceRow[],
  details: Record<string, InvoiceDetailLike | undefined>,
  rateOf: (creator: string | null) => number,
  today: string,
): { createurs: LigneCreateur[]; marques: LigneMarque[]; totalHt: number; totalCommission: number } {
  const createurs = new Map<string, LigneCreateur>();
  const marques: LigneMarque[] = [];
  let totalHt = 0;
  let totalCommission = 0;
  for (const i of invoices) {
    if (i.status !== "payee") continue;
    const d = details[i.id];
    if ((d as { kind?: string } | undefined)?.kind === "commission") continue;
    const day = jour(i.paid_at) ?? jour(i.date);
    if (!day || ecart(day, today) > 365 || ecart(day, today) < 0) continue;
    const t = invoiceTotals(parseAmount(i.amount ?? "") || 0, d, rateOf(i.creator));
    if (!(t.ht > 0)) continue;
    totalHt += t.ht;
    totalCommission += t.commission;
    if (i.creator) {
      const k = i.creator.trim().toLowerCase();
      const c = createurs.get(k) ?? { name: i.creator.trim(), factures: 0, ht: 0, commission: 0 };
      c.factures += 1;
      c.ht += t.ht;
      c.commission += t.commission;
      createurs.set(k, c);
    }
    const brand = partyBrand(i.party);
    if (brand) {
      const m = marques.find((x) => sameBrand(x.brand, brand));
      if (m) {
        m.factures += 1;
        m.ht += t.ht;
      } else marques.push({ brand, factures: 1, ht: t.ht });
    }
  }
  const r = (n: number) => Math.round(n);
  return {
    createurs: [...createurs.values()].map((c) => ({ ...c, ht: r(c.ht), commission: r(c.commission) })).sort((a, b) => b.commission - a.commission),
    marques: marques.map((m) => ({ ...m, ht: r(m.ht) })).sort((a, b) => b.ht - a.ht),
    totalHt: r(totalHt),
    totalCommission: r(totalCommission),
  };
}

export const RAISONS_PERTE = ["Prix", "Budget de la marque", "Timing", "Créateur pas adapté", "Pas de réponse", "Concurrent", "Autre"] as const;
export type RaisonPerte = (typeof RAISONS_PERTE)[number];
export type ProspectPerdu = { id: string; brand: string | null; value: string | null; stage: string | null; updated_at?: string | null };

export function bilanPerdus(prospects: ProspectPerdu[], raisons: Record<string, RaisonPerte> | null | undefined): { total: number; sansRaison: number; parRaison: { raison: RaisonPerte; n: number; valeur: number }[] } {
  const perdus = prospects.filter((p) => String(p.stage ?? "").trim().toLowerCase() === "perdu");
  const m = new Map<RaisonPerte, { n: number; valeur: number }>();
  let sansRaison = 0;
  for (const p of perdus) {
    const r = raisons?.[p.id];
    if (!r) {
      sansRaison += 1;
      continue;
    }
    const cur = m.get(r) ?? { n: 0, valeur: 0 };
    cur.n += 1;
    cur.valeur += parseAmount(p.value ?? "") || 0;
    m.set(r, cur);
  }
  return {
    total: perdus.length,
    sansRaison,
    parRaison: [...m.entries()].map(([raison, v]) => ({ raison, n: v.n, valeur: Math.round(v.valeur) })).sort((a, b) => b.n - a.n || b.valeur - a.valeur),
  };
}
