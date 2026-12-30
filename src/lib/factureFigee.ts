import type { Avoir } from "./avoir";
import { DEFAULT_ISSUER, invoiceHTML, type AvoirContenu, type BankAccount, type Details } from "./factureHtml";
import { totalsOf } from "./invoice";
import { pdfAttachmentName } from "./pdfLayout";

/*
 * Une facture émise ne change plus (supabase/sql/2026-12-30-factures-figees.sql) : la base garde une copie
 * de tout ce qu'elle imprime, et son PDF est rangé une seule fois. Pour la corriger : un avoir, puis une
 * nouvelle facture ; seul un numéro faux se change, et le PDF est refait. Logique PURE, testée ; lectures
 * et écritures : factureFigeeDb.ts.
 */

/** La copie faite par la base (fonction facture_contenu). */
export type ContenuFige = Omit<AvoirContenu, "issuer"> & { issuer: AvoirContenu["issuer"] | null; bank: BankAccount | null };
export type FactureFigee = {
  invoice_id: string; ref: string; contenu: ContenuFige; figee_at: string; pdf_path: string | null;
  /** Ses numéros d'avant, corrigés par « Changer le numéro » (`le` : date et heure). */
  anciens?: { ref: string; pdf_path: string | null; le: string }[];
};

const totauxDe = (d: Details) => totalsOf(d.items, d.franchise, d.vatRate, d.commissionRate);

/** Le document d'une facture émise, tel qu'il était à l'émission. */
export function htmlFigee(f: Pick<FactureFigee, "ref" | "contenu">): string {
  const c = f.contenu;
  return invoiceHTML({ ...c, issuer: c.issuer ?? DEFAULT_ISSUER, ref: f.ref, totals: totauxDe(c.details) });
}

/** Le document d'un avoir, avec la facture qu'il annule. */
export function htmlAvoir(a: Pick<Avoir<AvoirContenu>, "ref" | "contenu" | "date_emission" | "motif" | "invoice_ref">): string {
  const c = a.contenu;
  return invoiceHTML({
    ...c, bank: null, ref: a.ref, totals: totauxDe(c.details),
    avoir: { date: a.date_emission, motif: a.motif, factureRef: a.invoice_ref, factureDate: c.details.issueDate },
  });
}

/** Un document émis et son PDF. `chemin` : null tant qu'il n'est pas rangé, undefined si la base n'est pas à jour. */
export type DocEmis = { id: string; ref: string; jour: string; html: string; chemin: string | null | undefined };
export const docFigee = (f: FactureFigee): DocEmis => ({ id: f.invoice_id, ref: f.ref, jour: f.contenu.details.issueDate, html: htmlFigee(f), chemin: f.pdf_path });
export const docAvoir = (a: Avoir<AvoirContenu>): DocEmis => ({ id: a.id, ref: a.ref, jour: a.date_emission, html: htmlAvoir(a), chemin: a.pdf_path });

/** Nom du fichier : le titre du document (« Facture 2026-014 - Nike x Sarah.pdf »). */
export const nomPdf = (html: string): string => pdfAttachmentName(/<title>([^<]*)<\/title>/i.exec(html)?.[1].replace(/&amp;/g, "&"));

/**
 * Où ranger le PDF dans le stockage : « factures/2026/facture-2026-014-nike-x-sarah-1a2b3c4d.pdf ». L'année
 * vient du numéro, sinon de la date du document. La fin vient de l'identifiant : un numéro libéré par une
 * correction peut revenir à une autre facture, qui ne doit pas retrouver l'ancien fichier. Même forme que
 * le contrôle de la base (fonction facture_pdf).
 */
export function cheminPdf(d: Pick<DocEmis, "id" | "html" | "ref" | "jour">): string {
  const annee = /(20\d{2})-\d+$/.exec(d.ref.trim())?.[1] ?? /^\d{4}/.exec(d.jour)?.[0] ?? String(new Date().getFullYear());
  const nom = nomPdf(d.html).replace(/\.pdf$/i, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 140).replace(/^-+|-+$/g, "");
  return `factures/${annee}/${nom || "facture"}-${d.id.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8)}.pdf`;
}

/** Première ligne écrite par « Corriger » dans les notes de la nouvelle facture. */
export const REMPLACE = "Remplace la facture n° ";

/**
 * Détails d'une nouvelle facture tirés d'une ancienne. « Corriger » (avec l'avoir) reprend tout et cite la
 * facture remplacée ; « Dupliquer » repart sans la date de prestation, la référence de commande ni l'acompte.
 */
export function detailsDepuis(d: Details, o: { jour: string; echeance: string; id: () => string; remplace?: { facture: string; avoir: string } }): Details {
  const notes = (d.notes ?? "").split("\n").filter((l) => !l.startsWith(REMPLACE)).join("\n").trim();
  const base: Details = { ...d, tpoRef: d.tpoRef ?? "", items: d.items.map((i) => ({ ...i, id: o.id() })), issueDate: o.jour, dueDate: o.echeance, notes };
  if (o.remplace) return { ...base, notes: [`${REMPLACE}${o.remplace.facture} (avoir n° ${o.remplace.avoir}).`, notes].filter(Boolean).join("\n") };
  delete base.serviceDate;
  delete base.acompteDevis;
  return { ...base, tpoRef: "" };
}
