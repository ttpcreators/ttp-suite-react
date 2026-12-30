import { describe, expect, it } from "vitest";
import { brandNames, docDraftKey, docFromDraftKey, docMailKey, docMailText, firstEmail, isEmail, isPdfAttachment, likeExact, pickContactEmail } from "./docMail";

describe("adresses", () => {
  it("isEmail", () => {
    expect(isEmail("compta@marque-test.fr")).toBe(true);
    expect(isEmail(" compta@marque-test.fr ")).toBe(true);
    expect(isEmail("compta@marque")).toBe(false);
    expect(isEmail("")).toBe(false);
  });
  it("firstEmail prend la première adresse valide, en minuscules", () => {
    expect(firstEmail("Compta@Marque-Test.fr")).toBe("compta@marque-test.fr");
    expect(firstEmail("Service compta <factures@marque-test.fr>, autre@marque-test.fr")).toBe("factures@marque-test.fr");
    expect(firstEmail("pas d'adresse")).toBe("");
    expect(firstEmail(null)).toBe("");
  });
  it("pickContactEmail saute les fiches sans adresse valide", () => {
    expect(pickContactEmail([{ email: "" }, { email: "x" }, { email: "alex@marque-test.fr" }, { email: "zoe@marque-test.fr" }])).toBe("alex@marque-test.fr");
    expect(pickContactEmail(null)).toBe("");
  });
  it("brandNames : marque puis nom du client, sans doublon", () => {
    expect(brandNames("Marque Test", "MARQUE TEST", "Marque Test SAS", "", "—", null)).toEqual(["Marque Test", "Marque Test SAS"]);
  });
  it("likeExact échappe les jokers de ilike", () => {
    expect(likeExact(" 100%_bio ")).toBe("100\\%\\_bio");
  });
});

describe("docMailText", () => {
  it("facture : objet, montant et échéance", () => {
    const m = docMailText({ kind: "facture", ref: "2026-185", issuerName: "TTP Creators", amount: "1 273,00 €", date: "30/12/2026" });
    expect(m.subject).toBe("Facture 2026-185 · TTP Creators");
    expect(m.body).toContain("la facture 2026-185 : 1 273,00 €, à régler avant le 30/12/2026.");
    expect(m.body.startsWith("Bonjour,\n\n")).toBe(true);
  });
  it("facture d'acompte : le mail porte le même nom que le document", () => {
    const m = docMailText({ kind: "facture", acompte: true, ref: "2026-186", issuerName: "TTP Creators", amount: "500,00 €", date: "30/12/2026" });
    expect(m.subject).toBe("Facture d'acompte 2026-186 · TTP Creators");
    expect(m.body).toContain("Voici la facture d'acompte 2026-186 : 500,00 €");
  });
  it("devis : validité et bon pour accord", () => {
    const m = docMailText({ kind: "devis", ref: "D-2026-004", issuerName: "", amount: "900,00 € HT", date: "15/12/2026" });
    expect(m.subject).toBe("Devis D-2026-004 · TTP Creators");
    expect(m.body).toContain("notre devis D-2026-004 : 900,00 € HT, valable jusqu'au 15/12/2026.");
    expect(m.body).toContain("« Bon pour accord »");
  });
  it("aucun tiret long dans les textes", () => {
    const f = docMailText({ kind: "facture", ref: "1", issuerName: "TTP Creators", amount: "1 €", date: "01/01/2027" });
    const d = docMailText({ kind: "devis", ref: "1", issuerName: "TTP Creators", amount: "1 €", date: "01/01/2027" });
    expect(`${f.subject}${f.body}${d.subject}${d.body}`).not.toMatch(/[–—]/);
  });
  it("une clé de brouillon par document", () => {
    expect(docMailKey("devis", "q123")).toBe("devis:q123");
  });
  it("clé du brouillon : aller et retour", () => {
    expect(docDraftKey("devis", "q123")).toBe("contact:devis:q123");
    expect(docFromDraftKey(docDraftKey("facture", "f-9"))).toEqual({ kind: "facture", id: "f-9" });
    expect(docFromDraftKey("contact:3f2a")).toBeNull();
    expect(docFromDraftKey("new")).toBeNull();
    expect(docFromDraftKey(undefined)).toBeNull();
  });
});

describe("isPdfAttachment", () => {
  it("seul un PDF s'ouvre", () => {
    expect(isPdfAttachment({ mimeType: "application/pdf" })).toBe(true);
    expect(isPdfAttachment({ mimeType: "Application/PDF" })).toBe(true);
    expect(isPdfAttachment({ mimeType: "text/html" })).toBe(false);
    expect(isPdfAttachment({ mimeType: "image/svg+xml" })).toBe(false);
    expect(isPdfAttachment({ mimeType: "" })).toBe(false);
  });
});

describe("mail d'un avoir", () => {
  it("cite la facture annulée", () => {
    const m = docMailText({ kind: "avoir", ref: "AV-2026-001", factureRef: "2026-010", issuerName: "Agence Essai", amount: "1 200,00 €", date: "16/12/2026" });
    expect(m.subject).toBe("Avoir AV-2026-001 · Agence Essai");
    expect(m.body).toContain("annule la facture 2026-010");
  });
});
