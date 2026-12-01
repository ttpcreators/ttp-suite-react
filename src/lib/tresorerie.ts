/**
 * Encaisser plus vite (lot 2 de la feuille de route, 2026-12-01). Logique PURE, testée :
 *   - `tresorerie90` : ce qui doit rentrer et sortir dans les 90 prochains jours, par tranche
 *     de 30 jours (factures pas payées à leur échéance, devis acceptés pas encore facturés,
 *     part des créateurs à verser, URSSAF et TVA à payer) ;
 *   - `concentration` : la marque qui pèse le plus dans le chiffre des 12 derniers mois ;
 *   - `delaisParMarque` : de combien de jours chaque marque paie après l'échéance.
 * Les montants viennent des lignes de la page Compta (compta.ts, `comptaLines`).
 */
import { partyBrand, sameBrand } from "./brandRecord";
import type { InvoiceLine, PendingDeclaration } from "./compta";
import { parseDueDate } from "./relance";

const cents = (n: number) => Math.round(n * 100) / 100;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const days = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000);
const dueDay = (v: string | null | undefined) => {
  const d = parseDueDate(v ?? null);
  return d ? iso(d) : null;
};
const paidDay = (v: string | null | undefined) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

export type InvoiceMeta = { id: string; party?: string | null; date?: string | null; status?: string | null; paid_at?: string | null };
export type Mouvement = { label: string; amount: number; day: string | null; sure: boolean };
export type Tranche = { label: string; in: number; out: number; net: number; entrees: Mouvement[]; sorties: Mouvement[] };

/** Tranche d'un jour : 0 = d'ici 30 jours (en retard compris), 1 = 31 à 60, 2 = 61 à 90, null = plus tard. */
function trancheOf(day: string | null, today: string): number | null {
  if (!day) return 0;
  const d = days(today, day);
  if (d <= 30) return 0;
  if (d <= 60) return 1;
  if (d <= 90) return 2;
  return null;
}

export function tresorerie90(x: {
  lines: InvoiceLine[];
  invoices: InvoiceMeta[];
  /** Devis acceptés pas encore facturés : TTC attendu, facturé à la livraison (compté à 31-60 j). */
  accepted?: { label: string; ttc: number; owedCreator: number }[];
  /** Part des créateurs déjà due (factures payées, pas encore versée). */
  owedNow: number;
  pending: PendingDeclaration[];
  /** TVA encaissée pas encore déclarée (sans date connue : comptée d'ici 30 jours). */
  tvaAside: number;
  today: string;
}): Tranche[] {
  const t: Tranche[] = ["D'ici 30 jours", "Dans 31 à 60 jours", "Dans 61 à 90 jours"].map((label) => ({ label, in: 0, out: 0, net: 0, entrees: [], sorties: [] }));
  const meta = new Map(x.invoices.map((i) => [i.id, i]));
  for (const l of x.lines) {
    if (l.paid) continue;
    const m = meta.get(l.id);
    if (!m || m.status === "brouillon" || m.status === "annulee") continue;
    // L'agence encaisse (ou facture sa commission) : le TTC arrive sur son compte.
    const cash = l.kind === "commission" || l.mode === "agence" ? l.ttc : 0;
    if (cash <= 0) continue;
    const day = dueDay(m.date);
    const k = trancheOf(day, x.today);
    if (k === null) continue;
    const brand = partyBrand(m.party) || "Facture";
    t[k].entrees.push({ label: brand, amount: cents(cash), day, sure: true });
    // Sa part au créateur repart quand la marque a payé (même tranche).
    if (l.kind === "marque" && l.mode === "agence" && l.owedCreator > 0) t[k].sorties.push({ label: `Part du créateur (${brand})`, amount: cents(l.owedCreator), day, sure: true });
  }
  for (const q of x.accepted ?? []) {
    if (q.ttc <= 0) continue;
    t[1].entrees.push({ label: `${q.label} (devis accepté, à facturer)`, amount: cents(q.ttc), day: null, sure: false });
    if (q.owedCreator > 0) t[1].sorties.push({ label: `Part du créateur (${q.label})`, amount: cents(q.owedCreator), day: null, sure: false });
  }
  if (x.owedNow > 0) t[0].sorties.push({ label: "Créateurs : factures déjà payées, à verser", amount: cents(x.owedNow), day: null, sure: true });
  for (const p of x.pending) {
    if (p.kind === "tva") continue; // TVA : montant global ci-dessous
    const k = trancheOf(p.deadline, x.today);
    if (k === null || !(p.amount > 0)) continue;
    t[k].sorties.push({ label: p.title, amount: cents(p.amount), day: p.deadline, sure: true });
  }
  if (x.tvaAside > 0) t[0].sorties.push({ label: "TVA encaissée à déclarer", amount: cents(x.tvaAside), day: null, sure: true });
  for (const r of t) {
    r.in = cents(r.entrees.reduce((s, m) => s + m.amount, 0));
    r.out = cents(r.sorties.reduce((s, m) => s + m.amount, 0));
    r.net = cents(r.in - r.out);
    r.entrees.sort((a, b) => b.amount - a.amount);
    r.sorties.sort((a, b) => b.amount - a.amount);
  }
  return t;
}

/** Marque qui pèse le plus dans le chiffre encaissé des 365 derniers jours (HT). null si rien. */
export function concentration(lines: InvoiceLine[], invoices: InvoiceMeta[], today: string): { brand: string; share: number; ht: number; total: number } | null {
  const meta = new Map(invoices.map((i) => [i.id, i]));
  const byBrand: { brand: string; ht: number }[] = [];
  let total = 0;
  for (const l of lines) {
    if (!l.paid || l.kind !== "marque" || !l.day || days(l.day, today) > 365 || l.ht <= 0) continue;
    const brand = partyBrand(meta.get(l.id)?.party);
    if (!brand) continue;
    total += l.ht;
    const cur = byBrand.find((b) => sameBrand(b.brand, brand));
    if (cur) cur.ht += l.ht;
    else byBrand.push({ brand, ht: l.ht });
  }
  if (!(total > 0) || !byBrand.length) return null;
  const top = byBrand.sort((a, b) => b.ht - a.ht)[0];
  return { brand: top.brand, ht: cents(top.ht), total: cents(total), share: Math.round((top.ht / total) * 100) };
}

/** Seuil de l'alerte de concentration (% du chiffre sur 12 mois). */
export const CONCENTRATION_MAX = 30;

export type DelaiMarque = { brand: string; factures: number; retardMoyen: number; retardMax: number };

/** Retard moyen de paiement (jours après l'échéance, 0 si à l'heure) par marque, factures payées. */
export function delaisParMarque(invoices: InvoiceMeta[]): DelaiMarque[] {
  const acc: { brand: string; n: number; sum: number; max: number }[] = [];
  for (const i of invoices) {
    if (i.status !== "payee") continue;
    const due = dueDay(i.date);
    const paid = paidDay(i.paid_at);
    const brand = partyBrand(i.party);
    if (!due || !paid || !brand) continue;
    const late = Math.max(0, days(due, paid));
    const cur = acc.find((a) => sameBrand(a.brand, brand));
    if (cur) {
      cur.n += 1;
      cur.sum += late;
      cur.max = Math.max(cur.max, late);
    } else acc.push({ brand, n: 1, sum: late, max: late });
  }
  return acc
    .map((a) => ({ brand: a.brand, factures: a.n, retardMoyen: Math.round(a.sum / a.n), retardMax: a.max }))
    .sort((a, b) => b.retardMoyen - a.retardMoyen || b.factures - a.factures);
}
