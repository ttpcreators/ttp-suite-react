import { describe, expect, it } from "vitest";
import type { Details } from "./factureHtml";
import { cheminPdf, detailsDepuis, docAvoir, docFigee, htmlAvoir, htmlFigee, nomPdf, REMPLACE, type FactureFigee } from "./factureFigee";

const details: Details = {
  clientName: "Marque Essai SAS", clientEmail: "compta@marque.test", clientAddress: "1 rue de l'Essai, 69000 Lyon", clientSiret: "12345678900014", clientVat: "",
  tpoRef: "TPO-1", issueDate: "2026-12-30", dueDate: "2027-01-29", items: [{ id: "a", label: "Reel Instagram", qty: 2, unit: 300 }],
  franchise: true, vatRate: 20, commissionRate: 20, bankId: "b1", notes: "Merci", serviceDate: "2026-12-20",
};
const figee: FactureFigee = {
  invoice_id: "f1", ref: "2026-014", figee_at: "2026-12-30T10:00:00Z", pdf_path: null,
  contenu: {
    issuer: { name: "Agence Essai", legalForm: "", address: "Lyon", siret: "", ape: "", rcs: "", vat: "", email: "", phone: "" },
    bank: { id: "b1", label: "Pro", holder: "Agence Essai", bank: "Banque Essai", iban: "FR00 TEST", bic: "TESTFRPP" },
    details, brand: "Marque Essai", creator: "léna essai", creatorLegal: null,
  },
};
const avoir = { id: "a1", ref: "AV-2026-001", invoice_id: "f1", invoice_ref: "2026-014", motif: "Erreur sur la facture", date_emission: "2026-12-31", ht: 600, tva: 0, ttc: 600, contenu: figee.contenu as never, created_at: "2026-12-31T09:00:00Z", pdf_path: null };

describe("facture figée", () => {
  it("s'imprime depuis sa copie : émetteur, compte, lignes et numéro du jour de l'émission", () => {
    const html = htmlFigee(figee);
    for (const x of ["Agence Essai", "FR00 TEST", "Reel Instagram", "2026-014", "30/12/2026", "600,00"]) expect(html).toContain(x);
  });
  it("sans émetteur enregistré à l'époque : celui de l'agence par défaut", () => {
    expect(htmlFigee({ ...figee, contenu: { ...figee.contenu, issuer: null } })).toContain("TTP Creators");
  });
  it("un avoir cite la facture annulée, sans coordonnées bancaires", () => {
    const html = htmlAvoir(avoir);
    expect(html).toContain("annule en totalité la facture n° 2026-014 du 30/12/2026");
    expect(html).not.toContain("FR00 TEST");
  });
});

describe("fichier rangé", () => {
  it("nom lisible, puis chemin par année de numéro (même forme que le contrôle de la base)", () => {
    const f = docFigee(figee);
    expect(nomPdf(f.html)).toBe("Facture 2026-014 - Marque Essai x Léna Essai.pdf");
    expect(cheminPdf(f)).toBe("factures/2026/facture-2026-014-marque-essai-x-lena-essai-f1.pdf");
    expect(cheminPdf(docAvoir(avoir))).toBe("factures/2026/avoir-av-2026-001-marque-essai-x-lena-essai-a1.pdf");
    // L'année est celle du numéro, même si la date du document est de l'année suivante.
    expect(cheminPdf({ ...f, jour: "2027-01-02" })).toMatch(/^factures\/2026\//);
    // Ancien numéro libre : l'année de la date.
    expect(cheminPdf({ ...f, ref: "A12" })).toMatch(/^factures\/2026\//);
  });
  it("deux factures qui ont porté le même numéro n'ont jamais le même fichier", () => {
    const id = "7c1f0a9e-0000-4000-8000-00000000e001";
    expect(cheminPdf(docFigee({ ...figee, invoice_id: id }))).toBe("factures/2026/facture-2026-014-marque-essai-x-lena-essai-7c1f0a9e.pdf");
    expect(cheminPdf(docFigee({ ...figee, invoice_id: id }))).not.toBe(cheminPdf(docFigee(figee)));
  });
  it("le chemin passe toujours le contrôle de la base, quel que soit le nom de la marque", () => {
    const regle = /^factures\/\d{4}\/[a-z0-9][a-z0-9-]{0,150}\.pdf$/;
    for (const brand of ["R&D / « Été » : ça <va>", "日本", "É".repeat(300), "-"]) {
      const d = docFigee({ ...figee, contenu: { ...figee.contenu, brand } });
      expect(cheminPdf(d)).toMatch(regle);
    }
  });
});

describe("nouvelle facture tirée d'une ancienne", () => {
  let n = 0;
  const o = { jour: "2027-01-02", echeance: "2027-02-01", id: () => `n${++n}` };
  it("« Corriger » reprend tout et cite la facture remplacée, une seule fois", () => {
    const d = detailsDepuis({ ...details, acompteDevis: "q1" }, { ...o, remplace: { facture: "2026-014", avoir: "AV-2026-001" } });
    expect(d).toMatchObject({ issueDate: "2027-01-02", dueDate: "2027-02-01", serviceDate: "2026-12-20", tpoRef: "TPO-1", acompteDevis: "q1", notes: "Remplace la facture n° 2026-014 (avoir n° AV-2026-001).\nMerci" });
    expect(d.items[0]).toMatchObject({ label: "Reel Instagram", qty: 2, unit: 300 });
    expect(d.items[0].id).not.toBe("a");
    const encore = detailsDepuis(d, { ...o, remplace: { facture: "2027-001", avoir: "AV-2027-001" } });
    expect(encore.notes.match(new RegExp(REMPLACE, "g"))).toHaveLength(1);
    expect(encore.notes).toContain("2027-001");
  });
  it("« Dupliquer » repart sans la date de prestation, la commande ni l'acompte", () => {
    const d = detailsDepuis({ ...details, acompteDevis: "q1" }, o);
    expect(d).toMatchObject({ tpoRef: "", notes: "Merci", clientName: "Marque Essai SAS" });
    expect(d).not.toHaveProperty("serviceDate");
    expect(d).not.toHaveProperty("acompteDevis");
    // L'ancienne facture n'est pas modifiée.
    expect(details.serviceDate).toBe("2026-12-20");
  });
});
