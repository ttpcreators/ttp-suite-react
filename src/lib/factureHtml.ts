import type { LineItem, Totals } from "./invoice";
import { titleCase } from "./utils";
import { docHead, pdfFileTitle, ttpLogoImg } from "./pdfDoc";
import { numeroAffiche } from "../../supabase/functions/_shared/factureNumero.ts";
import { lignesSiret, nomAvecEI, parReglement } from "./factureMentions";

/*
 * Le document d'une facture, d'un devis ou d'un avoir (PDF). Une facture émise s'imprime à partir de
 * la copie gardée par la base (factureFigee.ts).
 */

export type BankAccount = { id: string; label: string; holder: string; bank: string; iban: string; bic: string };

export type Issuer = {
  name: string;
  legalForm: string;
  address: string;
  siret: string;
  ape: string;
  rcs: string;
  vat: string;
  email: string;
  phone: string;
};

export type Details = {
  clientName: string;
  clientEmail: string;
  clientAddress: string;
  clientSiret: string;
  clientVat: string;
  /** Référence TPO du client (ex. Tanke) — ex. « TPO20261470 ». Vide par défaut,
   *  saisie manuellement avant de générer la facture. */
  tpoRef: string;
  issueDate: string;
  dueDate: string;
  items: LineItem[];
  franchise: boolean;
  vatRate: number;
  commissionRate: number;
  bankId: string;
  notes: string;
  /** « commission » : facture de la commission de l'agence au créateur (page Compta). */
  kind?: "commission";
  /** Facture à la marque établie au nom et pour le compte du créateur (mandat de facturation). */
  onBehalf?: boolean;
  /** Devise de la facture (absente = EUR) et valeur d'une unité en euros, pour le CA et la commission. */
  currency?: string;
  fxRate?: number;
  /** Jour de la prestation (vide : pas écrit sur la facture) et mode de règlement (lot 2 de la compta). */
  serviceDate?: string;
  reglement?: string;
  /** Devis : acompte demandé à la signature (% du total), affiché sur le devis (lot 1, 2026-12-01). */
  acompte?: number;
  /** Facture d'acompte : le devis (id) dont elle facture une partie. La facture finale la retire (devisPlus.ts). */
  acompteDevis?: string;
};

/** Copie de la facture et de l'émetteur gardée dans un avoir : son PDF ne change plus. */
export type AvoirContenu = { issuer: Issuer; details: Details; brand: string; creator: string | null; creatorLegal?: { address?: string | null; siren?: string | null } | null };

export const DEFAULT_ISSUER: Issuer = {
  name: "TTP Creators",
  legalForm: "",
  address: "Lyon, France",
  siret: "",
  ape: "",
  rcs: "",
  vat: "",
  email: "partnerships@ttpcreators.pro",
  phone: "",
};

/** Montant fr-FR à 2 décimales avec séparateur de milliers (« 1 273,00 € »).
 *  Les espaces fines insécables (U+202F) sont normalisées en U+00A0 : certaines
 *  polices/moteurs mobiles ne les affichent pas et collaient les milliers. */
export const EURO2_FMT = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true });
export function euro2(n: number): string {
  return EURO2_FMT.format(Number.isFinite(n) ? n : 0).replace(/[\u202f\s]/g, "\u00a0") + "\u00a0€";
}
/** Montant dans la devise de la facture (euros : euro2). */
export function money(n: number, currency?: string): string {
  const cur = (currency || "EUR").toUpperCase();
  if (cur === "EUR") return euro2(n);
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: cur, minimumFractionDigits: 2 }).format(Number.isFinite(n) ? n : 0).replace(/[\u202f]/g, "\u00a0");
}
export function fmtRate(n: number): string {
  return String(n).replace(".", ",");
}
export function fmtQty(n: number): string {
  return Number.isInteger(n) ? String(n) : String(n).replace(".", ",");
}

export function frDate(iso: string): string {
  const t = String(iso ?? "").trim();
  if (!t || t === "—") return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`; // ISO "AAAA-MM-JJ" → "JJ/MM/AAAA"
  return t; // déjà lisible : on ne réinterprète pas (pas de new Date qui inverse jour/mois)
}
export const esc = (s: unknown) =>
  String(s ?? "").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c] ?? c);

// ─── Le document (conforme droit français) ───────────────────────────────────

export function invoiceHTML(o: {
  issuer: Issuer;
  bank: BankAccount | null;
  details: Details;
  ref: string;
  brand: string;
  creator: string | null;
  totals: Totals;
  /** Identité du créateur (facture au nom et pour le compte du créateur). */
  creatorLegal?: { address?: string | null; siren?: string | null } | null;
  /** « devis » : même document, titré Devis, avec la date de validité et le « Bon pour accord ». */
  doc?: "devis";
  /** Avoir : même document, titré Avoir, qui cite la facture annulée. */
  avoir?: { date: string; motif: string; factureRef: string; factureDate: string };
}): string {
  const { issuer, details: d, brand, creator, totals } = o;
  // Brouillon : pas encore de numéro (il est donné à l'émission).
  const ref = numeroAffiche(o.ref);
  const quote = o.doc === "devis";
  const avoir = o.avoir;
  const titre = avoir ? "Avoir" : quote ? "Devis" : d.acompteDevis ? "Facture d'acompte" : "Facture";
  // Un devis et un avoir ne se règlent pas : pas de coordonnées bancaires.
  const bank = quote || avoir ? null : o.bank;
  // Mandat : le créateur est le vendeur, l'agence émet la facture pour son compte.
  const mandat = !!d.onBehalf && !!creator && d.kind !== "commission";
  const sellerName = mandat ? titleCase(creator as string) : nomAvecEI(issuer.name, issuer.legalForm);
  const sellerLegal = mandat
    ? [o.creatorLegal?.address ?? "", o.creatorLegal?.siren ? `SIREN ${o.creatorLegal.siren}` : ""].filter(Boolean).map((l) => `<div>${esc(l)}</div>`).join("")
    : "";
  const mandatLine = mandat
    ? `${avoir ? "Avoir émis" : quote ? "Devis émis" : "Facture émise"} par ${issuer.name}${issuer.siret ? ` (SIRET ${issuer.siret})` : ""} au nom et pour le compte de ${titleCase(creator as string)}, en vertu d'un mandat de facturation.`
    : "";

  const issuerLegal = [
    issuer.legalForm,
    issuer.address,
    ...lignesSiret(issuer.siret),
    issuer.rcs ? `RCS ${issuer.rcs}` : "",
    issuer.ape ? `APE ${issuer.ape}` : "",
    issuer.vat ? `TVA ${issuer.vat}` : "",
    issuer.email,
    issuer.phone,
  ]
    .filter(Boolean)
    .map((l) => `<div>${esc(l)}</div>`)
    .join("");

  const clientLegal = [
    d.clientAddress,
    ...lignesSiret(d.clientSiret),
    d.clientVat ? `TVA ${d.clientVat}` : "",
    d.clientEmail,
  ]
    .filter(Boolean)
    .map((l) => `<div>${esc(l)}</div>`)
    .join("");

  const itemRows =
    d.items
      .map((it) => {
        const lineHT = (it.qty || 0) * (it.unit || 0);
        return `<tr><td>${esc(it.label || "—")}</td><td class="num">${fmtQty(it.qty)}</td><td class="num">${money(
          it.unit, d.currency,
        )}</td><td class="num">${money(lineHT, d.currency)}</td></tr>`;
      })
      .join("") || `<tr><td colspan="4" class="muted">Aucune ligne</td></tr>`;

  const line = (l: string, v: string, cls = "") =>
    `<div class="tr${cls}"><span>${l}</span><span class="lead"></span><span class="v">${v}</span></div>`;
  const vatBlock = d.franchise
    ? `<div class="tr note">TVA non applicable, art. 293 B du CGI</div>`
    : line(`TVA (${fmtRate(d.vatRate)} %)`, money(totals.tva, d.currency));

  // À gauche du total, pour qu'une facture courte tienne sur une page.
  const bankBlock = bank
    ? `<div class="banque"><h3>Coordonnées bancaires</h3>
       <div>${esc(bank.holder || issuer.name)}${bank.bank ? " · " + esc(bank.bank) : ""}</div>
       <div class="iban">IBAN ${esc(bank.iban)}</div>${bank.bic ? `<div class="iban">BIC ${esc(bank.bic)}</div>` : ""}</div>`
    : "<div></div>";

  const notesBlock =
    !avoir && d.notes && d.notes.trim()
      ? `<section class="sec"><h2>Notes</h2><div class="pre">${esc(d.notes)}</div></section>`
      : "";

  // Devis : cadre de signature du client (acceptation).
  const accordBlock = quote
    ? `<section class="sec accord"><h2>Bon pour accord</h2><div class="sign">
       <div>Date</div><div>Nom, signature et cachet du client, précédés de la mention « Bon pour accord »</div></div></section>`
    : "";
  // Devis avec acompte : montant demandé à la signature, solde à la livraison.
  const acompteText =
    quote && d.acompte
      ? ` Un acompte de ${d.acompte} % (${money(Math.round(totals.ttc * d.acompte) / 100, d.currency)}${d.franchise ? "" : " TTC"}) est demandé à la signature ; le solde est facturé à la livraison.`
      : "";
  const legalText = avoir
    ? `Cet avoir annule en totalité la facture n° ${esc(avoir.factureRef)} du ${frDate(avoir.factureDate)}.${avoir.motif ? ` Motif : ${esc(avoir.motif)}.` : ""}${d.franchise ? " TVA non applicable, art. 293 B du CGI." : ""}`
    : quote
    ? `Devis valable jusqu'au ${frDate(d.dueDate)}. Pour l'accepter, retournez-le daté et signé, précédé de la mention
  « Bon pour accord ». Les prestations acceptées seront facturées aux montants indiqués ci-dessus.${acompteText}${d.franchise ? " TVA non applicable, art. 293 B du CGI." : ""}`
    : `Conditions de règlement : paiement par ${esc(parReglement(d.reglement))} au plus tard le ${frDate(d.dueDate)}.
  En cas de retard de paiement, application de pénalités égales à trois fois le taux d'intérêt légal, ainsi qu'une
  indemnité forfaitaire pour frais de recouvrement de 40 € (art. L441-10 et D441-5 du Code de commerce).
  Pas d'escompte pour paiement anticipé.${d.franchise ? " TVA non applicable, art. 293 B du CGI." : ""}`;

  // Espaces serrés : une facture de quelques lignes tient sur une page. Un bloc ne se coupe jamais en deux.
  const css = `
.kicker{margin-top:8mm}
.meta{margin-top:6mm}
.meta .row{padding:1.4mm 0}
.sec{margin-top:7mm;padding-top:4mm}
.parties,.legal,.bas{break-inside:avoid}
.parties{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6mm;margin-top:7mm}
.parties h3,.banque h3{margin:0 0 2.5mm;font-size:7pt;font-weight:600;letter-spacing:.24em;text-transform:uppercase;color:var(--grey)}
.parties .name{font-family:var(--serif);font-size:14pt;line-height:1.15;margin-bottom:1.5mm}
.parties .addr{font-size:8.2pt;line-height:1.55;color:var(--grey)}
.parties .tpo{margin-top:2mm;font-size:8.2pt}
.parties .tpo span{color:var(--grey)}
table.lines{width:100%;border-collapse:collapse;margin-top:7mm}
table.lines th{text-align:left;font-size:7pt;font-weight:600;letter-spacing:.2em;text-transform:uppercase;color:var(--grey);
  padding:0 0 2.5mm;border-bottom:.8pt solid var(--ink)}
table.lines td{padding:2.5mm 0;border-bottom:.5pt solid var(--soft);font-size:9.6pt;vertical-align:top}
table.lines td+td,table.lines th+th{padding-left:5mm}
table.lines .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
table.lines tr{break-inside:avoid}
.bas{display:grid;grid-template-columns:1fr 82mm;gap:10mm;margin-top:4mm}
.banque{padding-top:1.6mm;font-size:9pt}
.tr{display:flex;align-items:baseline;gap:3mm;padding:1.6mm 0;font-size:9.6pt}
.tr .lead{flex:1;border-bottom:.7pt dotted var(--faint);transform:translateY(-.9mm)}
.tr .v{font-variant-numeric:tabular-nums;white-space:nowrap}
.tr.note{display:block;font-size:8.2pt;color:var(--grey)}
.tr.total{margin-top:2mm;padding-top:3mm;border-top:.8pt solid var(--ink);align-items:flex-end}
.tr.total span:first-child{font-size:7pt;font-weight:600;letter-spacing:.24em;text-transform:uppercase}
.tr.total .v{font-family:var(--serif);font-size:24pt;line-height:1;color:var(--accent)}
.iban{font-variant-numeric:tabular-nums;letter-spacing:.02em}
.accord{break-inside:avoid}
.sign{display:grid;grid-template-columns:1fr 2fr;gap:5mm;margin-top:2mm}
.sign div{height:26mm;border:.5pt solid var(--soft);border-radius:2mm;padding:2.5mm 3mm;font-size:7.6pt;line-height:1.5;color:var(--grey)}
.legal{margin-top:7mm;padding-top:3.5mm;border-top:.5pt solid var(--soft);font-size:7.6pt;line-height:1.5;color:var(--grey)}
`;

  // Nom de fichier proposé : « Facture TTP-2026-004 - Nike x Sarah ». Aucun statut
  // (« En retard », « Payée »…) sur le document : c'est une info interne.
  const who = brand || d.clientName || "";
  const first = creator ? titleCase(creator).split(" ")[0].toLowerCase() : "";
  const withCreator = creator && !who.toLowerCase().includes(first) ? `${who} x ${titleCase(creator)}` : who;
  const fileTitle = pdfFileTitle(`${titre} ${ref}`, withCreator);
  return `${docHead(fileTitle, css)}<body><div class="wrap">
<header class="mast"><span class="id">${ttpLogoImg(30)}<span><span class="wm">${esc(issuer.name)}</span></span></span>
<span class="r"><b>N° ${esc(ref)}</b></span></header>
<p class="kicker">${titre}</p>
<h1>N° <i>${esc(ref)}</i></h1>
<dl class="meta">
  <div class="row"><dt>${quote || avoir ? "Émis le" : "Émise le"}</dt><span class="lead"></span><dd>${frDate(avoir ? avoir.date : d.issueDate)}</dd></div>
  ${!quote && !avoir && d.serviceDate ? `<div class="row"><dt>Prestation réalisée le</dt><span class="lead"></span><dd>${frDate(d.serviceDate)}</dd></div>` : ""}
  <div class="row"><dt>${avoir ? "Facture annulée" : quote ? "Valable jusqu'au" : "Échéance"}</dt><span class="lead"></span><dd>${avoir ? `N° ${esc(avoir.factureRef)} du ${frDate(avoir.factureDate)}` : frDate(d.dueDate)}</dd></div>
</dl>

<div class="parties">
  <div><h3>${mandat ? "Vendeur" : "Émetteur"}</h3><div class="name">${esc(sellerName)}</div><div class="addr">${mandat ? sellerLegal : issuerLegal}</div>
    ${mandat ? `<div class="addr" style="margin-top:2mm">Émise par ${esc(issuer.name)}, mandataire</div>` : ""}</div>
  <div><h3>${quote ? "Client" : "Facturé à"}</h3><div class="name">${esc(d.clientName || brand)}</div><div class="addr">${clientLegal}</div>
    ${d.tpoRef && d.tpoRef.trim() ? `<div class="tpo"><span>Réf. TPO</span> ${esc(d.tpoRef)}</div>` : ""}</div>
  <div><h3>Prestation</h3><div class="name">${d.kind === "commission" ? "Commission d'agence" : esc(brand)}</div>
    <div class="addr">Prestation de services</div>
    ${creator ? `<div class="addr">Créateur : ${esc(titleCase(creator))}</div>` : ""}</div>
</div>

<table class="lines">
  <thead><tr><th>Désignation</th><th class="num">Qté</th><th class="num">PU HT</th><th class="num">Total HT</th></tr></thead>
  <tbody>${itemRows}</tbody>
</table>

<div class="bas">
  ${bankBlock}
  <div>
  ${line("Total HT", money(totals.ht, d.currency))}
  ${vatBlock}
  ${line(avoir ? "Montant de l'avoir" : "Total TTC", money(totals.ttc, d.currency), " total")}
  </div>
</div>

${notesBlock}
${accordBlock}

<div class="legal">
  ${legalText}${mandatLine ? `<br>${esc(mandatLine)}` : ""}
  <br>Document généré par TTP Suite.
</div>
</div></body></html>`;
}
