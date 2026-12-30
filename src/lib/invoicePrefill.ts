/*
 * « Créer le devis » (page Tarifs) ou « Créer la facture » (fiche collab) : la page Facturation s'ouvre sur une nouvelle facture
 * en brouillon, lignes déjà remplies. Le passage se fait par le stockage de l'onglet
 * (lu une fois, puis effacé).
 */
import type { QuoteLine } from "./pricingForm";
import type { LineItem } from "./invoice";

/**
 * `collabId` : facture créée depuis une collab (reliée à l'enregistrement).
 * `kind: "commission"` : facture de la commission de l'agence AU CRÉATEUR (la marque a payé
 * le créateur, page Compta) ; `brand` porte alors le nom du créateur facturé, `creator` est vide
 * (aucun reversement, invisible dans l'espace du créateur), `franchise` suit le régime de TVA.
 */
/** `onBehalf` : facture à la marque établie au nom et pour le compte du créateur (mandat), choix de la collab. */
/**
 * `doc: "devis"` : ouvre un nouveau DEVIS (onglet Devis) au lieu d'une facture (« Créer le devis » de Tarifs).
 * `fromQuote` + `details` : facture créée depuis un devis accepté, avec tout son contenu (client,
 * lignes, TVA, commission, notes) ; le devis est marqué « Accepté » et relié à l'enregistrement.
 */
export type InvoicePrefill = {
  creator: string;
  brand: string;
  lines: QuoteLine[];
  collabId?: string;
  kind?: "commission";
  franchise?: boolean;
  onBehalf?: boolean;
  doc?: "devis";
  /** Devise du cachet de la collab (« 550 USD ») : la facture s'ouvre dans cette devise, taux à saisir. */
  currency?: string;
  /** Taux de commission de la collab (contrat selon l'origine du deal) : prioritaire sur celui de la fiche. */
  commissionRate?: number;
  fromQuote?: string;
  /** Devis en 3 options (page Tarifs) : un devis en brouillon par option, créés d'un coup. */
  options?: { titre: string; resume: string; lines: QuoteLine[] }[];
  details?: {
    clientName: string;
    clientEmail: string;
    clientAddress: string;
    clientSiret: string;
    clientVat: string;
    tpoRef: string;
    items: LineItem[];
    vatRate: number;
    commissionRate: number;
    notes: string;
    /** Facture d'acompte de ce devis. */
    acompteDevis?: string;
  };
};

const KEY = "ttp:invoice-prefill";

export function putInvoicePrefill(p: InvoicePrefill): boolean {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}

/** Regarde ce qui est préparé sans l'effacer (l'onglet Factures cède la place à l'onglet Devis, et inversement). */
export function peekInvoicePrefill(): InvoicePrefill | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as InvoicePrefill | null;
    return v && Array.isArray(v.lines) ? v : null;
  } catch {
    return null;
  }
}

/** Lit le devis préparé et l'efface (null s'il n'y en a pas ou s'il est illisible). */
export function takeInvoicePrefill(): InvoicePrefill | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    const v = JSON.parse(raw) as InvoicePrefill;
    return v && Array.isArray(v.lines) ? v : null;
  } catch {
    return null;
  }
}
