import { nomAvecEI } from "./factureMentions";
import { cents, eurRateOf } from "./invoice";
import type { ComptaDetail, ComptaInvoice, InvoiceLine } from "./compta";
import { MICRO_CEILING, VAT_FRANCHISE } from "./comptaRates";

/**
 * « L'année en clair » (page Compta, lot 1 de la compta, 2026-12-16). Logique PURE, testée.
 * Part des mêmes lignes que le compte pro (`comptaLines`) : un euro compté ici l'est aussi là-bas.
 *
 * Chaque mois : encaissé = TVA + part des créateurs + part de l'agence, au centime.
 * Un encaissement compte au jour du paiement, un versement au jour où il est noté.
 */

/** « AAAA-MM-JJ… » ou « JJ/MM/AAAA » → « AAAA-MM-JJ », sinon null. */
export function jourIso(v: unknown): string | null {
  const s = String(v ?? "").trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  return fr ? `${fr[3]}-${fr[2].padStart(2, "0")}-${fr[1].padStart(2, "0")}` : null;
}

export type Versement = { amount?: unknown; date?: string | null; note?: string | null };
export type Versements = Record<string, Versement[]>;

export type Montants = {
  /** Arrivé sur le compte de l'agence (TTC). */
  encaisse: number;
  /** TVA comprise dans l'encaissé (celle de l'agence : à déclarer, ou à vérifier en franchise). */
  tva: number;
  /** Part des créateurs sur ces encaissements. */
  createurs: number;
  /** Part de l'agence : encaissé moins la TVA et la part des créateurs. */
  agence: number;
  /** Chiffre d'affaires à déclarer. */
  ca: number;
  /** Cotisations URSSAF sur ce chiffre d'affaires. */
  urssaf: number;
  /** Ce qui reste à l'agence après l'URSSAF (avant les dépenses, pas suivies). */
  reste: number;
  /** Versé aux créateurs dans la période (virements notés). */
  verse: number;
};
export type Mois = Montants & { mois: string };
export type Trimestre = Montants & { trimestre: string };

const CLES = ["encaisse", "tva", "createurs", "agence", "ca", "urssaf", "reste", "verse"] as const;
const zero = (): Montants => ({ encaisse: 0, tva: 0, createurs: 0, agence: 0, ca: 0, urssaf: 0, reste: 0, verse: 0 });
function somme(rows: readonly Montants[]): Montants {
  const out = zero();
  for (const c of CLES) out[c] = cents(rows.reduce((a, r) => a + r[c], 0));
  return out;
}

function listeVersements(payouts: Versements): { createur: string; jour: string | null; montant: number; note: string }[] {
  return Object.entries(payouts ?? {}).flatMap(([createur, list]) =>
    (Array.isArray(list) ? list : [])
      .map((p) => ({ createur, jour: jourIso(p?.date), montant: cents(Number(p?.amount) || 0), note: String(p?.note ?? "") }))
      .filter((p) => p.montant !== 0),
  );
}

/** Années à proposer, la plus récente d'abord : celles où de l'argent est entré ou sorti, une facture émise, et l'année en cours. */
export function anneesConnues(lines: readonly InvoiceLine[], payouts: Versements, today: string): string[] {
  const set = new Set<string>([today.slice(0, 4)]);
  for (const l of lines) if (l.day) set.add(l.day.slice(0, 4));
  for (const v of listeVersements(payouts)) if (v.jour) set.add(v.jour.slice(0, 4));
  return [...set].filter((y) => /^20\d{2}$/.test(y)).sort().reverse();
}

export type Annee = { annee: string; mois: Mois[]; trimestres: Trimestre[]; total: Montants };

/** Les 12 mois de l'année, ses trimestres et son total. */
export function anneeEnClair(lines: readonly InvoiceLine[], payouts: Versements, annee: string): Annee {
  const mois: Mois[] = Array.from({ length: 12 }, (_, i) => ({ mois: `${annee}-${String(i + 1).padStart(2, "0")}`, ...zero() }));
  const de = (jour: string | null) => (jour?.startsWith(`${annee}-`) ? mois[Number(jour.slice(5, 7)) - 1] : undefined);
  for (const l of lines) {
    if (!(l.cashIn > 0)) continue;
    const m = de(l.day);
    if (!m) continue;
    const tva = l.vatDue + l.tvaHorsRegime;
    const agence = l.cashIn - l.owedCreator - tva;
    m.encaisse += l.cashIn;
    m.tva += tva;
    m.createurs += l.owedCreator;
    m.agence += agence;
    m.ca += l.agencyCA;
    m.urssaf += l.social;
    m.reste += agence - l.social;
  }
  for (const v of listeVersements(payouts)) {
    const m = de(v.jour);
    if (m) m.verse += v.montant;
  }
  for (const m of mois) for (const c of CLES) m[c] = cents(m[c]);
  const trimestres = [0, 1, 2, 3].map((q) => ({ trimestre: `${annee}-T${q + 1}`, ...somme(mois.slice(q * 3, q * 3 + 3)) }));
  return { annee, mois, trimestres, total: somme(mois) };
}

// ── Livre des recettes ──────────────────────────────────────────────────────────
export type Recette = { id: string; jour: string; numero: string; client: string; createur: string; nature: string; reglement: string; ht: number; tva: number; encaisse: number; ca: number };

/** Chaque encaissement de l'année, dans l'ordre des dates (livre des recettes). */
export function livreDesRecettes(lines: readonly InvoiceLine[], invoices: readonly ComptaInvoice[], details: Record<string, ComptaDetail | undefined>, annee: string): Recette[] {
  const parId = new Map(invoices.map((i) => [i.id, i]));
  return lines
    .filter((l) => l.cashIn > 0 && l.day?.startsWith(`${annee}-`))
    .map((l) => {
      const iv = parId.get(l.id);
      return {
        id: l.id, jour: l.day as string, numero: String(iv?.ref ?? ""), client: clientDe(iv, details[l.id]), createur: l.creator ?? "",
        nature: l.kind === "commission" ? "Commission d'agence" : "Prestation d'influence", reglement: champ(details[l.id], "reglement"), ht: l.ht, tva: l.tva, encaisse: l.cashIn, ca: l.agencyCA,
      };
    })
    .sort((a, b) => a.jour.localeCompare(b.jour) || a.numero.localeCompare(b.numero, "fr", { numeric: true }));
}

const champ = (d: ComptaDetail | undefined, cle: string) => String((d as Record<string, unknown> | undefined)?.[cle] ?? "").trim();
const clientDe = (iv: ComptaInvoice | undefined, d: ComptaDetail | undefined) => champ(d, "clientName") || String(iv?.party ?? "").trim();

// ── Seuils ──────────────────────────────────────────────────────────────────────
export type Seuils = {
  ca: number;
  base: number;
  majore: number;
  plafondMicro: number;
  /** Jour de l'encaissement qui a fait passer le seuil majoré (TVA due dès ce jour), sinon null. */
  majoreLe: string | null;
  /** L'année d'avant a dépassé le seuil de base : la franchise n'est en principe plus possible cette année. */
  anneeAvantDepassee: boolean;
};

/** Position de l'année face aux seuils 2026 (comptaRates.ts), d'après les encaissements. */
export function seuilsDeLAnnee(lines: readonly InvoiceLine[], annee: string): Seuils {
  const de = (y: string) => lines.filter((l) => l.agencyCA > 0 && l.day?.startsWith(`${y}-`)).sort((a, b) => String(a.day).localeCompare(String(b.day)));
  let cumul = 0;
  let majoreLe: string | null = null;
  for (const l of de(annee)) {
    cumul = cents(cumul + l.agencyCA);
    if (!majoreLe && cumul > VAT_FRANCHISE.majore) majoreLe = l.day;
  }
  const avant = cents(de(String(Number(annee) - 1)).reduce((a, l) => a + l.agencyCA, 0));
  return { ca: cumul, base: VAT_FRANCHISE.base, majore: VAT_FRANCHISE.majore, plafondMicro: MICRO_CEILING, majoreLe, anneeAvantDepassee: avant > VAT_FRANCHISE.base };
}

// ── À vérifier ──────────────────────────────────────────────────────────────────
export type TvaAVerifier = { id: string; numero: string; client: string; jour: string | null; tva: number; encaissee: boolean; reglee: boolean };

/** Factures de l'agence portant de la TVA alors qu'elle est en franchise, toutes années, les plus récentes d'abord. */
export function tvaAVerifier(lines: readonly InvoiceLine[], invoices: readonly ComptaInvoice[], details: Record<string, ComptaDetail | undefined>, reglees: ReadonlySet<string>): TvaAVerifier[] {
  const parId = new Map(invoices.map((i) => [i.id, i]));
  return lines
    .filter((l) => l.tvaHorsRegime > 0)
    .map((l) => {
      const iv = parId.get(l.id);
      return { id: l.id, numero: String(iv?.ref ?? ""), client: clientDe(iv, details[l.id]), jour: emiseLe(iv, details[l.id]), tva: l.tvaHorsRegime, encaissee: l.cashIn > 0, reglee: reglees.has(l.id) };
    })
    .sort((a, b) => String(b.jour ?? "").localeCompare(String(a.jour ?? "")) || b.numero.localeCompare(a.numero, "fr", { numeric: true }));
}

const emiseLe = (iv: ComptaInvoice | undefined, d: ComptaDetail | undefined) => jourIso(d?.issueDate) ?? jourIso(iv?.date);
const anneeFacture = (iv: ComptaInvoice, d: ComptaDetail | undefined) => /^(20\d{2})-\d+$/.exec(String(iv.ref ?? "").trim())?.[1] ?? emiseLe(iv, d)?.slice(0, 4) ?? null;

export type Point = { cle: string; titre: string; detail: string; items: string[] };
export type Emetteur = { name?: string | null; legalForm?: string | null; address?: string | null; siret?: string | null } | null | undefined;

/**
 * Ce qui manque ou étonne dans les factures de l'année, à régler avant de donner le dossier au
 * comptable. Constate seulement : rien n'est corrigé, aucune facture émise n'est renumérotée.
 */
export function pointsAVerifier(x: {
  annee: string;
  invoices: readonly ComptaInvoice[];
  details: Record<string, ComptaDetail | undefined>;
  lines: readonly InvoiceLine[];
  payouts: Versements;
  emetteur: Emetteur;
  /** Factures annulées par un avoir ; absent : avoirs pas lus, rien n'est signalé. */
  avoirs?: readonly { invoice_id: string }[] | null;
}): Point[] {
  const out: Point[] = [];
  const ajoute = (cle: string, titre: string, detail: string, items: string[]) => {
    if (items.length) out.push({ cle, titre, detail, items });
  };
  const nom = (iv: ComptaInvoice) => String(iv.ref ?? "").trim() || clientDe(iv, x.details[iv.id]) || "Sans numéro";
  const del = x.invoices.filter((iv) => anneeFacture(iv, x.details[iv.id]) === x.annee);
  const emises = del.filter((iv) => iv.status !== "brouillon");
  const actives = emises.filter((iv) => iv.status !== "annulee");

  // Trous de numérotation : entre le plus petit et le plus grand numéro émis de l'année.
  const numeros = (list: ComptaInvoice[]) =>
    list.flatMap((iv) => {
      const m = new RegExp(`^${x.annee}-(\\d+)$`).exec(String(iv.ref ?? "").trim());
      return m ? [Number(m[1])] : [];
    });
  const pris = new Set(numeros(emises));
  const brouillons = new Set(numeros(del.filter((iv) => iv.status === "brouillon")));
  if (pris.size) {
    const trous: string[] = [];
    const max = Math.max(...pris);
    for (let n = Math.min(...pris); n < max; n++) if (!pris.has(n)) trous.push(`${x.annee}-${String(n).padStart(3, "0")}${brouillons.has(n) ? " (brouillon)" : ""}`);
    ajoute("trous", "Numéros manquants", "La suite doit être continue. Note pourquoi chaque numéro manque, sans renuméroter.", trous);
  }

  ajoute("date", "Date de paiement inconnue", "Comptées à leur date d'émission, faute de mieux.", actives.filter((iv) => iv.status === "payee" && !jourIso(iv.paid_at)).map(nom));
  const sansJour = new Set(x.lines.filter((l) => l.cashIn > 0 && !l.day).map((l) => l.id));
  // Sans aucune date, une facture n'est dans aucune année : signalée dans toutes.
  ajoute("sans-jour", "Payées sans aucune date", "Absentes des totaux par mois.", x.invoices.filter((iv) => sansJour.has(iv.id)).map(nom));
  if (x.avoirs) {
    const avec = new Set(x.avoirs.map((a) => a.invoice_id));
    ajoute("avoir", "Annulées sans avoir", "Si la facture a été envoyée, un avoir doit l'annuler (Facturation, « Créer l'avoir »).", emises.filter((iv) => iv.status === "annulee" && String(iv.ref ?? "").trim() && !avec.has(iv.id)).map(nom));
  }
  const client = (cle: string) => actives.filter((iv) => x.details[iv.id]?.kind !== "commission" && !champ(x.details[iv.id], cle)).map(nom);
  ajoute("adresse", "Adresse du client absente", "Mention obligatoire sur une facture.", client("clientAddress"));
  ajoute("siret", "SIRET du client absent", "Son SIREN devient obligatoire avec la facture électronique.", client("clientSiret"));
  ajoute("devise", "Taux de change absent", "Comptées comme si c'étaient des euros.", actives.filter((iv) => eurRateOf(x.details[iv.id]) === null).map(nom));
  const sansDate = listeVersements(x.payouts).filter((v) => !v.jour).map((v) => v.createur);
  ajoute("versements", "Versements sans date", "Absents des totaux par mois.", [...new Set(sansDate)]);
  const e = x.emetteur ?? {};
  const manque = [
    !String(e.siret ?? "").trim() && "SIRET",
    !String(e.address ?? "").trim() && "Adresse",
    !/\bEI\b|entrepreneur individuel/i.test(`${nomAvecEI(e.name, e.legalForm)} ${e.legalForm ?? ""}`) && "Mention « EI »",
  ].filter((v): v is string => !!v);
  ajoute("emetteur", "Tes mentions d'émetteur", "À compléter dans Facturation, « Émetteur ».", manque);
  return out;
}

// ── Créateurs ───────────────────────────────────────────────────────────────────
export type AnneeCreateur = { createur: string; part: number; verse: number };

/** Par créateur : sa part des encaissements de l'année, et ce qui lui a été versé dans l'année. */
export function createursDeLAnnee(lines: readonly InvoiceLine[], payouts: Versements, annee: string): AnneeCreateur[] {
  const map = new Map<string, AnneeCreateur>();
  const de = (nom: string) => {
    const cle = nom.trim().toLowerCase();
    let r = map.get(cle);
    if (!r) map.set(cle, (r = { createur: nom.trim(), part: 0, verse: 0 }));
    return r;
  };
  for (const l of lines) if (l.owedCreator > 0 && l.day?.startsWith(`${annee}-`)) de(l.creator ?? "Sans créateur").part += l.owedCreator;
  for (const v of listeVersements(payouts)) if (v.jour?.startsWith(`${annee}-`)) de(v.createur).verse += v.montant;
  return [...map.values()].map((r) => ({ ...r, part: cents(r.part), verse: cents(r.verse) })).sort((a, b) => b.verse - a.verse || b.part - a.part);
}

/** Versements de l'année, dans l'ordre des dates. */
export function versementsDeLAnnee(payouts: Versements, annee: string) {
  return listeVersements(payouts).filter((v) => v.jour?.startsWith(`${annee}-`)).sort((a, b) => String(a.jour).localeCompare(String(b.jour)));
}

/** Factures émises l'année (annulées comprises), par numéro. */
export function facturesEmises(invoices: readonly ComptaInvoice[], details: Record<string, ComptaDetail | undefined>, annee: string) {
  return invoices
    .filter((iv) => iv.status !== "brouillon" && anneeFacture(iv, details[iv.id]) === annee)
    .map((iv) => ({ iv, numero: String(iv.ref ?? ""), client: clientDe(iv, details[iv.id]), emise: emiseLe(iv, details[iv.id]), siret: champ(details[iv.id], "clientSiret"), adresse: champ(details[iv.id], "clientAddress") }))
    .sort((a, b) => a.numero.localeCompare(b.numero, "fr", { numeric: true }));
}
