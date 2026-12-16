// ============================================================================
// _shared/compta.ts : la page Compta côté serveur (connecteur Claude, audit du 2 nov., n° 20).
// Copie fidèle des règles de src/lib/compta.ts et src/lib/comptaRates.ts : chiffre
// d'affaires encaissé, cotisations URSSAF et TVA à mettre de côté, dû aux créateurs.
// Mêmes totaux de facture que l'app (_shared/reversements.ts invoiceTotals).
// ============================================================================
import { amountOf, cashModeFor, cents, invoiceTotals, mandatesFrom, PAYOUT_TOLERANCE_EUR, type Detail, type Payout } from "./reversements.ts";

const ACTIVITIES = {
  bnc: { label: "Activité libérale non réglementée (BNC)", urssaf: 25.6, vl: 2.2, cfp: 0.2 },
  bic_services: { label: "Prestations de services commerciales (BIC)", urssaf: 21.2, vl: 1.7, cfp: 0.1 },
} as const;
type Activity = keyof typeof ACTIVITIES;

export type ComptaSettings = {
  activity: Activity; urssafRate: number; cfpRate: number; vl: boolean; vlRate: number;
  vatRegime: "franchise" | "assujetti"; vatRate: number; declaration: "mois" | "trimestre"; facturation: "agence" | "mandat";
};

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 100 ? v : d);
export function readSettings(raw: unknown): ComptaSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const activity: Activity = r.activity === "bic_services" ? "bic_services" : "bnc";
  const base = ACTIVITIES[activity];
  return {
    activity, urssafRate: num(r.urssafRate, base.urssaf), cfpRate: num(r.cfpRate, base.cfp), vl: r.vl === true, vlRate: num(r.vlRate, base.vl),
    vatRegime: r.vatRegime === "assujetti" ? "assujetti" : "franchise", vatRate: num(r.vatRate, 20),
    declaration: r.declaration === "mois" ? "mois" : "trimestre", facturation: r.facturation === "mandat" ? "mandat" : "agence",
  };
}
export const socialRate = (s: ComptaSettings) => s.urssafRate + s.cfpRate + (s.vl ? s.vlRate : 0);

/** Jour d'un horodatage (« 2026-12-31T23:30:00Z ») à l'heure de Paris : une facture payée le
 *  1er janvier à 0 h 30 compte en janvier, pas sur l'année d'avant. Date seule : inchangée. */
export const parisDay = (v: unknown): string | null => {
  const s = String(v ?? "");
  if (!/^\d{4}-\d{2}-\d{2}T/.test(s)) return isoDay(s);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return isoDay(s);
  return new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
};
const isoDay = (v: unknown): string | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};
const k = (s: unknown) => String(s ?? "").trim().toLowerCase();

export type ComptaInv = { id: string; amount: unknown; status: unknown; creator: unknown; collab_id?: unknown; date?: unknown; paid_at?: unknown };
type Line = { id: string; tvaHorsRegime: number; creator: string; paid: boolean; day: string | null; agencyCA: number; vatDue: number; social: number; cashIn: number; owedCreator: number };

function lineOf(inv: ComptaInv, d: (Detail & { issueDate?: string; dueDate?: string }) | undefined, rate: number, mode: "agence" | "createur", s: ComptaSettings, billing: "agence" | "mandat"): Line {
  const billed = d?.onBehalf === true ? "mandat" : d?.onBehalf === false ? "agence" : billing;
  const commissionKind = d?.kind === "commission";
  const t = invoiceTotals(amountOf(inv.amount), d, commissionKind ? 0 : rate);
  const paid = inv.status === "payee";
  const day = (paid ? parisDay(inv.paid_at) : null) ?? isoDay(d?.issueDate) ?? isoDay(inv.date) ?? isoDay(d?.dueDate);
  let cashIn = 0, agencyCA = 0, vatDue = 0, owedCreator = 0;
  if (commissionKind) {
    if (paid) { cashIn = t.ttc; agencyCA = t.ht; vatDue = t.tva; }
  } else if (mode === "agence" && paid) {
    cashIn = t.ttc;
    if (billed === "agence") { agencyCA = t.ht; vatDue = t.tva; owedCreator = t.reversal; }
    else { agencyCA = t.commission; vatDue = s.vatRegime === "assujetti" ? cents((t.commission * s.vatRate) / 100) : 0; owedCreator = cents(t.reversal + t.tva); }
  }
  if (s.vatRegime === "franchise") vatDue = 0; // franchise : aucune TVA comptée (comme l'app)
  // TVA écrite sur une facture de l'agence en franchise : à vérifier, pas disponible (comme l'app).
  const tvaHorsRegime = s.vatRegime === "franchise" && (commissionKind || billed === "agence") ? t.tva : 0;
  return { id: String(inv.id), tvaHorsRegime: cents(tvaHorsRegime), creator: k(inv.creator), paid, day, agencyCA: cents(agencyCA), vatDue: cents(vatDue), social: cents((agencyCA * socialRate(s)) / 100), cashIn: cents(cashIn), owedCreator: cents(owedCreator) };
}

const periodOf = (day: string, decl: ComptaSettings["declaration"]) => (decl === "mois" ? day.slice(0, 7) : `${day.slice(0, 4)}-T${Math.ceil(Number(day.slice(5, 7)) / 3)}`);
function periodDeadline(p: string): string {
  const y = Number(p.slice(0, 4));
  const last = p.includes("-T") ? Number(p.slice(6)) * 3 : Number(p.slice(5, 7));
  return new Date(Date.UTC(y, last + 1, 0)).toISOString().slice(0, 10);
}
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « 4e trimestre 2026 », « 1er trimestre 2027 », « octobre 2026 ». */
export function periodName(p: string): string {
  if (p.includes("-T")) { const q = Number(p.slice(6)); return `${q === 1 ? "1er" : `${q}e`} trimestre ${p.slice(0, 4)}`; }
  return `${MONTHS[Number(p.slice(5, 7)) - 1] ?? p.slice(5, 7)} ${p.slice(0, 4)}`;
}
const urssafTitle = (p: string) => {
  const name = periodName(p);
  return p.includes("-T") ? `URSSAF du ${name}` : /^[aeiou]/i.test(name) ? `URSSAF d'${name}` : `URSSAF de ${name}`;
};

// « C'est déclaré » de la page Compta : clés `declared:<urssaf|tva>:<période>` de `comptaSettings`.
// Une période échue n'est plus supposée déclarée, sauf si sa date limite est passée avant le
// 1er décembre 2026 (avant cette nouveauté, rien n'était enregistré). Même règle que l'app.
const DECLARATIONS_FROM = "2026-12-01";
const DECLARED_RE = /^declared:(urssaf|tva):(\d{4}-(?:T[1-4]|0[1-9]|1[0-2]))$/;
function declaredOf(raw: unknown): Set<string> {
  const out = new Set<string>();
  if (!raw || typeof raw !== "object") return out;
  for (const [key, v] of Object.entries(raw as Record<string, unknown>)) {
    const m = DECLARED_RE.exec(key);
    if (m && v) out.add(`${m[1]}:${m[2]}`);
  }
  return out;
}
const isDeclared = (declared: Set<string>, kind: "urssaf" | "tva", p: string, today: string) => {
  if (declared.has(`${kind}:${p}`)) return true;
  const deadline = periodDeadline(p);
  return deadline < DECLARATIONS_FROM && deadline < today;
};
/** Déclaration URSSAF pas encore faite (« C'est déclaré » pas touché dans la page Compta). */
export type DeclarationDue = { titre: string; ca: number; cotisations: number; dateLimite: string; enRetard: boolean };

/** Résumé de la page Compta (mêmes chiffres que l'app). */
export function comptaSummary(input: {
  invoices: ComptaInv[]; details: Record<string, Detail>; settings: unknown; payouts: Record<string, Payout[]>;
  collabModes: Record<string, string>; contractHistory: unknown; rateOf: (creator: unknown) => number; today: string;
}) {
  const s = readSettings(input.settings);
  const mandates = mandatesFrom(input.contractHistory);
  const lines = input.invoices
    .filter((iv) => iv.status !== "brouillon" && iv.status !== "annulee")
    .map((iv) => {
      const set = iv.collab_id ? input.collabModes[String(iv.collab_id)] : undefined;
      const billing = set === "mandat" ? "mandat" : set === "agence" ? "agence" : s.facturation;
      return lineOf(iv, input.details[iv.id] as Detail & { issueDate?: string }, input.rateOf(iv.creator), cashModeFor(iv.collab_id, iv.creator, input.collabModes, mandates), s, billing);
    });
  const encaisse = cents(lines.reduce((a, l) => a + l.cashIn, 0));
  let verse = 0;
  const paidBy = new Map<string, number>();
  for (const [name, list] of Object.entries(input.payouts ?? {})) {
    if (!Array.isArray(list)) continue;
    const sum = list.reduce((a, p) => a + (Number(p?.amount) || 0), 0);
    verse += sum;
    paidBy.set(k(name), (paidBy.get(k(name)) ?? 0) + sum);
  }
  const owed = new Map<string, number>();
  for (const l of lines) if (l.owedCreator > 0 && l.creator) owed.set(l.creator, (owed.get(l.creator) ?? 0) + l.owedCreator);
  let createurs = 0;
  for (const [name, due] of owed) {
    const rest = due - (paidBy.get(name) ?? 0);
    if (rest > PAYOUT_TOLERANCE_EUR) createurs += rest;
  }
  // Par période : à mettre de côté tant que la déclaration n'est pas notée faite, même échue.
  const declared = declaredOf(input.settings);
  const byPeriod = new Map<string, { ca: number; social: number; vat: number }>();
  for (const l of lines) {
    if (!l.day || (!l.social && !l.vatDue)) continue;
    const p = periodOf(l.day, s.declaration);
    const acc = byPeriod.get(p) ?? { ca: 0, social: 0, vat: 0 };
    acc.ca += l.agencyCA; acc.social += l.social; acc.vat += l.vatDue;
    byPeriod.set(p, acc);
  }
  const open = new Set<string>();
  const declarations: DeclarationDue[] = [];
  let urssaf = 0, tva = 0, openCA = 0;
  for (const [p, acc] of [...byPeriod].sort(([a], [b]) => a.localeCompare(b))) {
    if (acc.social > 0 && !isDeclared(declared, "urssaf", p, input.today)) {
      const dateLimite = periodDeadline(p);
      open.add(p); urssaf += acc.social; openCA += acc.ca;
      declarations.push({ titre: urssafTitle(p), ca: cents(acc.ca), cotisations: cents(acc.social), dateLimite, enRetard: dateLimite < input.today });
    }
    if (acc.vat > 0 && !isDeclared(declared, "tva", p, input.today)) { open.add(p); tva += acc.vat; }
  }
  const caYear = cents(lines.reduce((a, l) => a + (l.day?.startsWith(input.today.slice(0, 4)) ? l.agencyCA : 0), 0));
  const solde = cents(encaisse - cents(verse));
  // « Réglée » de la page Compta : clés `tva-reglee:<id>` de `comptaSettings`.
  const reglages = (input.settings && typeof input.settings === "object" ? input.settings : {}) as Record<string, unknown>;
  const tvaHorsRegime = cents(lines.reduce((a, l) => a + (l.cashIn > 0 && !reglages[`tva-reglee:${l.id}`] ? l.tvaHorsRegime : 0), 0));
  const aside = { createurs: cents(createurs), urssaf: cents(urssaf), tva: cents(tva), tvaHorsRegime };
  return {
    settings: s, rate: socialRate(s), encaisse, verse: cents(verse), solde, aside, openCA: cents(openCA), openPeriods: [...open].sort(), caYear, declarations,
    dispo: cents(solde - aside.createurs - aside.urssaf - aside.tva - aside.tvaHorsRegime), activity: ACTIVITIES[s.activity].label,
  };
}
