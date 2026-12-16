import { parseAmount, parseAmountStrict } from "./money";
import { cents, invoiceTotals, PAYOUT_TOLERANCE_EUR, totalsOf, type InvoiceDetailLike } from "./invoice";
import { ACTIVITIES, MICRO_CEILING, VAT_FRANCHISE, type Activity } from "./comptaRates";
import { guessCollabId } from "./collabLinks";

/**
 * Compta de l'agence en micro-entreprise (logique PURE, testée par compta.test.ts).
 * Mêmes totaux que Facturation, Reversements et les gains du créateur (src/lib/invoice.ts).
 *
 * Deux façons d'encaisser une collab (`CashMode`) :
 *  • « agence »  : la marque paie l'agence, qui garde sa commission et reverse le reste ;
 *  • « createur » : la marque paie le créateur, qui reverse la commission à l'agence
 *    (facture de commission de l'agence au créateur, `kind: "commission"`).
 *
 * Chiffre d'affaires de l'agence (base des cotisations URSSAF, recettes ENCAISSÉES) :
 *  • facture de commission payée : son HT ;
 *  • facture marque encaissée par l'agence : tout le HT si l'agence facture en son nom
 *    (`facturation: "agence"`, c'est ce que font les factures de l'app aujourd'hui), la
 *    seule commission si elle facture au nom et pour le compte du créateur (« mandat ») ;
 *  • facture marque encaissée par le créateur : rien (la commission arrive par la facture
 *    de commission).
 * Date d'encaissement : la date de paiement (`paid_at`) ; à défaut, la date d'émission
 * de la facture (sinon son échéance).
 */

export type CashMode = "agence" | "createur";
/**
 * Au nom de qui la facture à la marque est établie : « agence » (en son nom : tout le HT est
 * son chiffre d'affaires) ou « mandat » (au nom et pour le compte du créateur : seule la
 * commission l'est). Choix par collab (blob `collabCashMode` = « mandat »), par facture
 * (`onBehalf` de son détail), sinon le réglage par défaut de la page Compta.
 */
export type Billing = "agence" | "mandat";
export type ComptaSettings = {
  activity: Activity;
  /** % de cotisations sociales (réglable, défaut : taux officiel de l'activité). */
  urssafRate: number;
  cfpRate: number;
  /** Versement libératoire de l'impôt sur le revenu (option). */
  vl: boolean;
  vlRate: number;
  vatRegime: "franchise" | "assujetti";
  vatRate: number;
  declaration: "mois" | "trimestre";
  facturation: "agence" | "mandat";
  /**
   * Qui encaisse sur une NOUVELLE collab (écrit sur la collab à sa création, blob
   * `collabCashMode`). Défaut « createur » (choix de Marc, 2 nov. 2026) : la marque paie
   * le créateur, qui reverse la commission. Les collabs déjà créées gardent leur réglage.
   */
  encaissement: CashMode;
  /** Réglages enregistrés au moins une fois (sinon : valeurs par défaut, à confirmer). */
  saved?: boolean;
};

export const DEFAULT_SETTINGS: ComptaSettings = {
  // BNC par défaut : le taux le plus haut, donc la provision la plus prudente (activité à confirmer).
  activity: "bnc",
  urssafRate: ACTIVITIES.bnc.urssaf,
  cfpRate: ACTIVITIES.bnc.cfp,
  vl: false,
  vlRate: ACTIVITIES.bnc.vl,
  vatRegime: "franchise",
  vatRate: 20,
  declaration: "trimestre",
  facturation: "agence",
  encaissement: "createur",
};

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 100 ? v : d);

/** Réglages lus dans le blob (valeurs bizarres → défaut). */
export function readSettings(raw: unknown): ComptaSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<ComptaSettings>;
  const activity: Activity = r.activity === "bic_services" ? "bic_services" : "bnc";
  const base = ACTIVITIES[activity];
  return {
    activity,
    urssafRate: num(r.urssafRate, base.urssaf),
    cfpRate: num(r.cfpRate, base.cfp),
    vl: r.vl === true,
    vlRate: num(r.vlRate, base.vl),
    vatRegime: r.vatRegime === "assujetti" ? "assujetti" : "franchise",
    vatRate: num(r.vatRate, 20),
    declaration: r.declaration === "mois" ? "mois" : "trimestre",
    facturation: r.facturation === "mandat" ? "mandat" : "agence",
    encaissement: r.encaissement === "agence" ? "agence" : "createur",
    saved: r.saved === true,
  };
}

/** % total prélevé sur le chiffre d'affaires : cotisations + formation (+ versement libératoire). */
export const socialRate = (s: ComptaSettings) => s.urssafRate + s.cfpRate + (s.vl ? s.vlRate : 0);

export type ComptaInvoice = { id: string; ref?: string | null; amount: string | null; status: string | null; creator: string | null; collab_id?: string | null; date?: string | null; party?: string | null; paid_at?: string | null };
export type ComptaDetail = InvoiceDetailLike & { issueDate?: string | null; dueDate?: string | null; kind?: string | null; onBehalf?: boolean | null };

export type InvoiceLine = {
  id: string;
  collabId: string | null;
  creator: string | null;
  kind: "marque" | "commission";
  mode: CashMode;
  paid: boolean;
  /** Jour retenu pour l'encaissement (AAAA-MM-JJ), null si inconnu. */
  day: string | null;
  ht: number;
  tva: number;
  ttc: number;
  /** Commission de l'agence (HT). */
  commission: number;
  /** Ce qui arrive sur le compte de l'agence (TTC, factures payées). */
  cashIn: number;
  /** Chiffre d'affaires de l'agence, encaissé. */
  agencyCA: number;
  /** TVA encaissée à reverser à l'État. */
  vatDue: number;
  /** Cotisations sur ce chiffre d'affaires. */
  social: number;
  /** Ce que l'agence doit au créateur pour cette facture. */
  owedCreator: number;
  /**
   * TVA écrite sur une facture de l'agence alors qu'elle est en franchise (0 sinon) : en
   * principe due à l'État du seul fait d'être facturée (docs/compta-micro.md). À vérifier.
   */
  tvaHorsRegime: number;
};

const ISO = /^(\d{4})-(\d{2})-(\d{2})/;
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
  const m = ISO.exec(String(v ?? ""));
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};

/** Une facture vue par la compta. `mode` : celui de sa collab (ou le défaut de son créateur) ; `billing` : celui de sa collab. */
export function invoiceLine(inv: ComptaInvoice, detail: ComptaDetail | null | undefined, rate: number, mode: CashMode, s: ComptaSettings, billing?: Billing): InvoiceLine {
  const billed: Billing = detail?.onBehalf === true ? "mandat" : detail?.onBehalf === false ? "agence" : (billing ?? s.facturation);
  const kind = detail?.kind === "commission" ? "commission" : "marque";
  const t = invoiceTotals(parseAmount(inv.amount), detail, kind === "commission" ? 0 : rate);
  const paid = inv.status === "payee";
  // Jour de l'encaissement : la date de paiement (`paid_at`, posée au passage en « Payée »),
  // sinon l'émission, sinon l'échéance.
  const day = (paid ? parisDay(inv.paid_at) : null) ?? isoDay(detail?.issueDate) ?? isoDay(inv.date) ?? isoDay(detail?.dueDate);
  let cashIn = 0;
  let agencyCA = 0;
  let vatDue = 0;
  let owedCreator = 0;
  let commission = t.commission;
  if (kind === "commission") {
    commission = t.ht;
    if (paid) {
      cashIn = t.ttc;
      agencyCA = t.ht;
      vatDue = t.tva;
    }
  } else if (mode === "agence" && paid) {
    cashIn = t.ttc;
    if (billed === "agence") {
      agencyCA = t.ht;
      vatDue = t.tva;
      owedCreator = t.reversal;
    } else {
      // Au nom et pour le compte du créateur : la TVA de la facture est la sienne, l'agence
      // ne doit que celle de sa commission (si elle y est soumise).
      agencyCA = t.commission;
      vatDue = s.vatRegime === "assujetti" ? cents((t.commission * s.vatRate) / 100) : 0;
      owedCreator = cents(t.reversal + t.tva);
    }
  }
  // Franchise de TVA (choix de Marc, 2 nov. 2026) : aucune TVA n'est comptée, y compris celle
  // portée par d'anciennes factures.
  // Elle n'entre dans aucune déclaration, mais elle est signalée à part (`tvaHorsRegime`).
  if (s.vatRegime === "franchise") vatDue = 0;
  const tvaHorsRegime = s.vatRegime === "franchise" && (kind === "commission" || billed === "agence") ? t.tva : 0;
  return {
    id: inv.id,
    collabId: inv.collab_id ?? null,
    creator: inv.creator,
    kind,
    mode,
    paid,
    day,
    ht: t.ht,
    tva: t.tva,
    ttc: t.ttc,
    commission,
    cashIn: cents(cashIn),
    agencyCA: cents(agencyCA),
    vatDue: cents(vatDue),
    social: cents((agencyCA * socialRate(s)) / 100),
    owedCreator: cents(owedCreator),
    tvaHorsRegime: cents(tvaHorsRegime),
  };
}

/**
 * « Réglée » (page Compta, « TVA à vérifier ») : une entrée par facture dans `comptaSettings`
 * (`"tva-reglee:<id>": { at, by }`), comme les « C'est déclaré ». La facture n'est pas modifiée.
 */
export const TVA_REGLEE_PREFIX = "tva-reglee:";
export const tvaRegleeKey = (invoiceId: string) => `${TVA_REGLEE_PREFIX}${invoiceId}`;
export function readTvaReglees(raw: unknown): Set<string> {
  const out = new Set<string>();
  if (!raw || typeof raw !== "object") return out;
  for (const [key, v] of Object.entries(raw as Record<string, unknown>)) if (v && key.startsWith(TVA_REGLEE_PREFIX)) out.add(key.slice(TVA_REGLEE_PREFIX.length));
  return out;
}

// ── Périodes de déclaration URSSAF ──────────────────────────────────────────────
/** Période d'un jour : « 2026-10 » (mois) ou « 2026-T4 » (trimestre). */
export function periodOf(day: string, declaration: ComptaSettings["declaration"]): string {
  const y = day.slice(0, 4);
  const m = Number(day.slice(5, 7));
  return declaration === "mois" ? day.slice(0, 7) : `${y}-T${Math.ceil(m / 3)}`;
}

/** Dernier jour pour déclarer et payer une période : fin du mois qui suit (mois ou trimestre). */
export function periodDeadline(period: string): string {
  const y = Number(period.slice(0, 4));
  const last = period.includes("-T") ? Number(period.slice(6)) * 3 : Number(period.slice(5, 7));
  const end = new Date(Date.UTC(y, last + 1, 0)); // dernier jour du mois suivant
  return end.toISOString().slice(0, 10);
}

/** Dernier jour de la période elle-même (31 déc. pour « 2026-T4 », 31 oct. pour « 2026-10 »). */
export function periodEnd(period: string): string {
  const y = Number(period.slice(0, 4));
  const last = period.includes("-T") ? Number(period.slice(6)) * 3 : Number(period.slice(5, 7));
  return new Date(Date.UTC(y, last, 0)).toISOString().slice(0, 10);
}

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « 4e trimestre 2026 », « 1er trimestre 2027 », « octobre 2026 » (au lieu de « 2026-T4 »). */
export function periodName(period: string): string {
  const y = period.slice(0, 4);
  if (period.includes("-T")) {
    const q = Number(period.slice(6));
    return `${q === 1 ? "1er" : `${q}e`} trimestre ${y}`;
  }
  return `${MONTHS[Number(period.slice(5, 7)) - 1] ?? period.slice(5, 7)} ${y}`;
}

// ── Déclarations (URSSAF, TVA) ──────────────────────────────────────────────────
export type DeclKind = "urssaf" | "tva";

/** « URSSAF du 4e trimestre 2026 », « URSSAF d'octobre 2026 », « TVA de mai 2026 ». */
export function declarationTitle(kind: DeclKind, period: string): string {
  const who = kind === "urssaf" ? "URSSAF" : "TVA";
  const name = periodName(period);
  if (period.includes("-T")) return `${who} du ${name}`;
  return /^[aeiou]/i.test(name) ? `${who} d'${name}` : `${who} de ${name}`;
}

/**
 * « C'est déclaré » (page Compta) : une entrée par déclaration dans la clé d'argent
 * `comptaSettings` (fondateurs seulement, pas de SQL), à côté des réglages :
 * `"declared:urssaf:2026-T4": { at: "2026-12-03T…", by: "Marc" }`. Une entrée par clé, pour
 * que deux fondateurs qui déclarent en même temps ne s'effacent pas (app_state_merge).
 */
export const DECLARED_PREFIX = "declared:";
export const declaredKey = (kind: DeclKind, period: string) => `${DECLARED_PREFIX}${kind}:${period}`;
/** Déclarations enregistrées, par « urssaf:2026-T4 ». */
export type Declared = Record<string, { at: string; by?: string }>;
const DECLARED_RE = /^declared:(urssaf|tva):(\d{4}-(?:T[1-4]|0[1-9]|1[0-2]))$/;

/** Déclarations lues dans `comptaSettings` (clés inconnues ou abîmées ignorées). */
export function readDeclared(raw: unknown): Declared {
  const out: Declared = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, v] of Object.entries(raw as Record<string, unknown>)) {
    const m = DECLARED_RE.exec(key);
    if (!m || !v) continue;
    const o = (typeof v === "object" ? v : {}) as { at?: unknown; by?: unknown };
    const by = typeof o.by === "string" ? o.by.trim() : "";
    out[`${m[1]}:${m[2]}`] = { at: typeof o.at === "string" ? o.at : "", ...(by ? { by } : {}) };
  }
  return out;
}

/**
 * Jusqu'au 30 novembre 2026, l'app supposait déclarée et payée toute période dont la date
 * limite était passée, sans rien enregistrer. Pour ne pas faire surgir d'alertes « en retard »
 * sur un passé déjà réglé, une période dont la date limite est passée AVANT le 1er décembre
 * 2026 reste considérée comme déclarée. Les suivantes (à commencer par le 4e trimestre 2026,
 * à déclarer avant le 31 janvier 2027) ne sortent de « À mettre de côté » que par
 * « C'est déclaré ».
 */
export const DECLARATIONS_FROM = "2026-12-01";

/** La déclaration de cette période est-elle faite (enregistrée, ou ancienne période réglée) ? */
export function isDeclared(declared: Declared, kind: DeclKind, period: string, today: string): boolean {
  if (declared[`${kind}:${period}`]) return true;
  const deadline = periodDeadline(period);
  return deadline < DECLARATIONS_FROM && deadline < today;
}

/** Jours entre deux dates « AAAA-MM-JJ » (b − a). */
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** Une déclaration pas encore faite. */
export type PendingDeclaration = {
  kind: DeclKind;
  period: string;
  /** « URSSAF du 4e trimestre 2026 ». */
  title: string;
  /**
   * Date limite. URSSAF : fin du mois qui suit la période. TVA : null, son calendrier dépend
   * du régime de TVA (mensuel, trimestriel, annuel), que l'app ne connaît pas.
   */
  deadline: string | null;
  /** Jours avant la date limite (négatif : dépassée) ; null sans date. */
  daysLeft: number | null;
  /** Période terminée : on peut la déclarer. */
  ended: boolean;
  /** Date limite passée sans « C'est déclaré ». */
  late: boolean;
  /** Chiffre d'affaires de l'agence sur la période. */
  ca: number;
  /** Cotisations (URSSAF) ou TVA encaissée (TVA). */
  amount: number;
};

export type RecentDeclaration = { kind: DeclKind; period: string; title: string; at: string; by?: string };

/** Déclarations enregistrées depuis `days` jours au plus (pour pouvoir annuler un « C'est déclaré »). */
export function recentDeclarations(declared: Declared, today: string, days = 30): RecentDeclaration[] {
  const out: RecentDeclaration[] = [];
  for (const [key, d] of Object.entries(declared)) {
    const day = parisDay(d.at);
    if (!day || dayDiff(day, today) > days) continue;
    const [kind, period] = key.split(":") as [DeclKind, string];
    out.push({ kind, period, title: declarationTitle(kind, period), at: d.at, ...(d.by ? { by: d.by } : {}) });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

// ── Compte pro ──────────────────────────────────────────────────────────────────
export type Payout = { amount: number; date?: string };
export type ComptePro = {
  /** Encaissé sur le compte (factures payées à l'agence + commissions reçues). */
  encaisse: number;
  /** Versé aux créateurs. */
  verse: number;
  /** Ce qu'il devrait y avoir sur le compte, si rien d'autre n'est entré ou sorti. */
  solde: number;
  aside: {
    /** Dû aux créateurs, pas encore versé. */
    createurs: number;
    /** Cotisations des périodes pas encore déclarées (même échues : un oubli reste à payer). */
    urssaf: number;
    /** TVA encaissée des périodes pas encore déclarées. */
    tva: number;
    /** TVA encaissée sur des factures faites avec TVA alors que l'agence est en franchise, pas encore réglée. */
    tvaHorsRegime: number;
  };
  /** Solde moins tout ce qui est à mettre de côté. */
  dispo: number;
  /** Chiffre d'affaires de l'agence encaissé sur l'année civile en cours. */
  caYear: number;
  /** Périodes pas encore déclarées prises en compte (« 2026-T4 »…). */
  openPeriods: string[];
  /** Chiffre d'affaires des périodes URSSAF pas encore déclarées (base des cotisations à mettre de côté). */
  openCA: number;
  /** TVA des périodes déjà déclarées de l'année. */
  tvaDeclared: number;
  /** Déclarations à faire, par période (les plus anciennes, donc les retards, d'abord). */
  pending: PendingDeclaration[];
};

const k = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/**
 * `declared` : les « C'est déclaré » enregistrés (readDeclared). Une période sort de « À mettre
 * de côté » quand elle est déclarée, jamais parce que sa date limite est passée (sauf les
 * anciennes périodes, voir DECLARATIONS_FROM).
 */
export function comptePro(lines: InvoiceLine[], payouts: Record<string, Payout[]>, s: ComptaSettings, today: string, declared: Declared = {}, tvaReglees: ReadonlySet<string> = new Set()): ComptePro {
  const encaisse = cents(lines.reduce((a, l) => a + l.cashIn, 0));
  let verse = 0;
  const paidBy = new Map<string, number>();
  for (const [name, list] of Object.entries(payouts ?? {})) {
    if (!Array.isArray(list)) continue;
    const sum = list.reduce((a, p) => a + (Number(p?.amount) || 0), 0);
    verse += sum;
    paidBy.set(k(name), (paidBy.get(k(name)) ?? 0) + sum);
  }
  verse = cents(verse);
  // Dû aux créateurs : par créateur, jamais négatif (un créateur trop payé ne compense pas un autre).
  const owed = new Map<string, number>();
  for (const l of lines) if (l.owedCreator > 0 && k(l.creator)) owed.set(k(l.creator), (owed.get(k(l.creator)) ?? 0) + l.owedCreator);
  let createurs = 0;
  for (const [name, due] of owed) {
    const rest = due - (paidBy.get(name) ?? 0);
    if (rest > PAYOUT_TOLERANCE_EUR) createurs += rest;
  }
  const year = today.slice(0, 4);
  // Totaux par période de déclaration.
  const byPeriod = new Map<string, { ca: number; social: number; vat: number }>();
  let tvaDeclared = 0;
  for (const l of lines) {
    if (!l.day || (!l.social && !l.vatDue)) continue;
    const p = periodOf(l.day, s.declaration);
    const acc = byPeriod.get(p) ?? { ca: 0, social: 0, vat: 0 };
    acc.ca += l.agencyCA;
    acc.social += l.social;
    acc.vat += l.vatDue;
    byPeriod.set(p, acc);
    // TVA déjà déclarée cette année (affichée à part).
    if (l.vatDue && l.day.startsWith(year) && isDeclared(declared, "tva", p, today)) tvaDeclared += l.vatDue;
  }
  const open = new Set<string>();
  const pending: PendingDeclaration[] = [];
  let urssaf = 0;
  let tva = 0;
  let openCA = 0;
  for (const [p, acc] of byPeriod) {
    const ended = periodEnd(p) < today;
    if (acc.social > 0 && !isDeclared(declared, "urssaf", p, today)) {
      const deadline = periodDeadline(p);
      open.add(p);
      urssaf += acc.social;
      openCA += acc.ca;
      pending.push({ kind: "urssaf", period: p, title: declarationTitle("urssaf", p), deadline, daysLeft: dayDiff(today, deadline), ended, late: deadline < today, ca: cents(acc.ca), amount: cents(acc.social) });
    }
    if (acc.vat > 0 && !isDeclared(declared, "tva", p, today)) {
      open.add(p);
      tva += acc.vat;
      pending.push({ kind: "tva", period: p, title: declarationTitle("tva", p), deadline: null, daysLeft: null, ended, late: false, ca: cents(acc.ca), amount: cents(acc.vat) });
    }
  }
  pending.sort((a, b) => a.period.localeCompare(b.period) || (a.kind === b.kind ? 0 : a.kind === "urssaf" ? -1 : 1));
  const caYear = cents(lines.reduce((a, l) => a + (l.day?.startsWith(year) ? l.agencyCA : 0), 0));
  const solde = cents(encaisse - verse);
  const tvaHorsRegime = cents(lines.reduce((a, l) => a + (l.cashIn > 0 && !tvaReglees.has(l.id) ? l.tvaHorsRegime : 0), 0));
  const aside = { createurs: cents(createurs), urssaf: cents(urssaf), tva: cents(tva), tvaHorsRegime };
  return { encaisse, verse, solde, aside, dispo: cents(solde - aside.createurs - aside.urssaf - aside.tva - aside.tvaHorsRegime), caYear, openPeriods: [...open].sort(), openCA: cents(openCA), tvaDeclared: cents(tvaDeclared), pending };
}

// ── Seuils ──────────────────────────────────────────────────────────────────────
export type Alert = { level: "info" | "wait" | "late"; text: string };

export function thresholdAlerts(caYear: number, s: ComptaSettings): Alert[] {
  const out: Alert[] = [];
  if (s.vatRegime === "franchise") {
    if (caYear > VAT_FRANCHISE.majore) out.push({ level: "late", text: "Seuil majoré de la franchise de TVA dépassé : la TVA est due dès le jour du dépassement." });
    else if (caYear > VAT_FRANCHISE.base) out.push({ level: "wait", text: "Seuil de la franchise de TVA dépassé : TVA à facturer à partir du 1er janvier prochain." });
    else if (caYear >= VAT_FRANCHISE.base * 0.8) out.push({ level: "info", text: "Plus de 80 % du seuil de la franchise de TVA." });
  }
  if (caYear > MICRO_CEILING) out.push({ level: "wait", text: "Plafond de la micro-entreprise dépassé cette année : à surveiller (sortie du régime après deux années de suite)." });
  else if (caYear >= MICRO_CEILING * 0.8) out.push({ level: "info", text: "Plus de 80 % du plafond de la micro-entreprise." });
  return out;
}

// ── Ce que je prends, par collab ───────────────────────────────────────────────
export type CollabLite = { id: string; brand: string; creator: string | null; cachet: string | null };
export type CollabTake = {
  collabId: string;
  mode: CashMode;
  /** Commission HT : factures de la collab, sinon estimée sur le cachet. */
  commission: number;
  estimated: boolean;
  social: number;
  net: number;
  /** Commission déjà encaissée (facture payée à l'agence ou commission reçue). */
  received: boolean;
  /** Mode « créateur » sans facture de commission : à faire. */
  commissionToBill: boolean;
};

export function collabTake(c: CollabLite, lines: InvoiceLine[], rate: number, mode: CashMode, s: ComptaSettings): CollabTake {
  const own = lines.filter((l) => l.collabId === c.id);
  const brandLines = own.filter((l) => l.kind === "marque");
  const comLines = own.filter((l) => l.kind === "commission");
  let commission: number;
  let estimated = false;
  if (mode === "createur" && comLines.length) commission = cents(comLines.reduce((a, l) => a + l.commission, 0));
  else if (brandLines.length) commission = cents(brandLines.reduce((a, l) => a + l.commission, 0));
  else {
    // Estimation seulement sur un cachet PROPRE (un seul montant en euros) : « 30 % sur
    // l'abonnement à 69,99 € » était lu 306 999 €. Sinon, pas d'estimation (0).
    const cachet = parseAmountStrict(c.cachet);
    if (cachet !== null && cachet > 0) {
      estimated = true;
      commission = totalsOf([{ id: "c", label: "", qty: 1, unit: cachet }], true, 0, rate).commission;
    } else commission = 0;
  }
  // Cotisations sur ce que l'agence gagne vraiment sur cette collab (sa commission).
  const social = cents((commission * socialRate(s)) / 100);
  const received = mode === "createur" ? comLines.some((l) => l.paid) : brandLines.length > 0 && brandLines.every((l) => l.paid);
  return { collabId: c.id, mode, commission, estimated, social, net: cents(commission - social), received, commissionToBill: mode === "createur" && commission > 0 && comLines.length === 0 };
}

/**
 * Mode d'encaissement : le réglage de la collab, sinon « agence ». Chaque nouvelle collab
 * reçoit son réglage à sa création (page Compta, défaut « createur ») ; une collab plus
 * ancienne sans réglage a été encaissée par l'agence. Le contrat de représentation n'est
 * plus lu ici : un nouveau contrat (« le talent encaisse ») ne doit pas réécrire le passé.
 */
export function cashModeFor(collabId: string | null | undefined, _creator: string | null | undefined, collabModes: Record<string, string>, _creatorMandates: Record<string, boolean>): CashMode {
  const set = collabId ? collabModes[collabId] : undefined;
  if (set === "agence" || set === "createur") return set;
  return "agence"; // « mandat » : l'agence encaisse, facture au nom du créateur
}

/** Au nom de qui facturer la marque pour cette collab : son choix, sinon le réglage par défaut. */
export function billingFor(collabId: string | null | undefined, collabModes: Record<string, string>, s: ComptaSettings): Billing {
  const set = collabId ? collabModes[collabId] : undefined;
  if (set === "mandat") return "mandat";
  if (set === "agence") return "agence";
  return s.facturation;
}

/** Collab telle que la lit la page Compta. */
export type ComptaCollab = { id: string; brand: string; creator: string | null; cachet: string | null; status: string };

/**
 * Les factures vues par la compta (même calcul pour la page Compta et le rappel de l'Accueil) :
 * hors brouillons et annulées ; une ancienne facture sans collab enregistrée est reliée à LA
 * collab de même marque et même créateur (sinon la commission était estimée, et la facture
 * payée restait « à recevoir ») ; une facture de commission prend le créateur de sa collab.
 */
export function comptaLines(input: {
  invoices: readonly ComptaInvoice[];
  collabs: readonly ComptaCollab[];
  details: Record<string, ComptaDetail | undefined>;
  modes: Record<string, string>;
  mandates: Record<string, boolean>;
  rateOf: (creator: string | null) => number;
  settings: ComptaSettings;
}): InvoiceLine[] {
  const { collabs, details, modes, mandates, settings } = input;
  const collabById = new Map(collabs.map((c) => [c.id, c]));
  return input.invoices
    .map((iv) => (iv.collab_id ? iv : { ...iv, collab_id: guessCollabId("invoices", iv, collabs) }))
    .filter((iv) => iv.status !== "brouillon" && iv.status !== "annulee")
    .map((iv) => {
      const who = iv.creator ?? collabById.get(iv.collab_id ?? "")?.creator ?? null;
      return invoiceLine(iv, details[iv.id], input.rateOf(who), cashModeFor(iv.collab_id, who, modes, mandates), settings, billingFor(iv.collab_id, modes, settings));
    });
}

/** Contrats de représentation (blob `contractHistory`) → mandat d'encaissement par créateur (le plus récent). */
export function mandatesFrom(history: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!Array.isArray(history)) return out;
  const sorted = [...history].sort((a, b) => String(a?.createdAt ?? "").localeCompare(String(b?.createdAt ?? "")));
  for (const h of sorted) {
    const name = k(h?.creator);
    const v = h?.config?.mandatEncaissement;
    if (!name || v === undefined) continue;
    out[name] = v === true || v === "true";
  }
  return out;
}

/**
 * Factures qui ne donnent lieu à aucun reversement : factures de commission, et factures
 * d'une collab où la marque paie le créateur. Partagé par Reversements et la page Compta.
 */
export function noPayoutIds(
  invoices: ComptaInvoice[],
  details: Record<string, ComptaDetail | undefined>,
  collabModes: Record<string, string>,
  mandates: Record<string, boolean>,
): Set<string> {
  const out = new Set<string>();
  for (const iv of invoices) {
    if (details[iv.id]?.kind === "commission" || cashModeFor(iv.collab_id, iv.creator, collabModes, mandates) === "createur") out.add(iv.id);
  }
  return out;
}

/** Ligne de la facture de commission (mode « créateur »). */
export function commissionInvoiceLabel(brand: string, rate: number): string {
  return `Commission d'agence, collab ${brand.trim() || "marque"} (${String(rate).replace(".", ",")} %)`;
}
