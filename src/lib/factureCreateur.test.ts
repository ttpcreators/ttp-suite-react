import { describe, expect, it } from "vitest";
import { annulees, apercuHTML, clientConnu, dejaFactureeParAgence, erreursInfos, etatFacture, factureActive, factureCreateurHTML, ibanLisible, ibanValide, JOURS_ACCEPTATION, mailFacture, manqueCreateur, manqueFacture, montants, nomVendeur, TEXTE_ACCORD, type Brouillon, type FactureCreateur, type InfosFacturation, type SaisieInfos } from "./factureCreateur";

// Données inventées. IBAN d'exemple publié dans la documentation bancaire.
const IBAN = "FR76 3000 6000 0112 3456 7890 189";
const infos: InfosFacturation = { creator_id: "c", nom: "Camille Test", societe: false, mentions: "", regime_tva: "franchise", numero_tva: "", titulaire: "Camille Test", iban: ibanLisible(IBAN), bic: "", iban_at: "", accord_at: "2026-12-01", accord_texte: "" };
const fiche = { name: "CAMILLE TEST", address: "1 rue Inventée, 75000 Paris", siren: "123456789" };
const b: Brouillon = { client: { nom: "Marque SAS", adresse: "2 rue Exemple", siret: "", tva: "", email: "" }, lignes: [{ label: "1 Reel", qty: 1, unit: 1500 }], prestation: "2026-12-10", echeance: "2027-01-16" };
const f = (x: Partial<FactureCreateur> = {}): FactureCreateur => ({
  id: "f1", type: "facture", ref: "TTP-CAM-2026-001", creator_id: "c", creator: "CAMILLE TEST", collab_id: "k", facture_id: null, date_emission: "2026-12-17", echeance: "2027-01-16", ht: 1500, tva: 0, ttc: 1500, envoyee_at: null, payee_le: null,
  contenu: { marque: "Marque", prestation: "2026-12-10", taux_tva: 0, vendeur: { nom: "Camille Test", societe: false, mentions: "", adresse: "1 rue Inventée", siren: "123456789", numero_tva: "" }, banque: { titulaire: "Camille Test", iban: "FR7630006000011234567890189", bic: "AGRIFRPP" }, client: b.client, lignes: b.lignes, emetteur: { nom: "TTP Creators", siret: "" } },
  ...x,
});

describe("RIB", () => {
  it("accepte un IBAN juste, refuse une faute de frappe", () => {
    expect(ibanValide(IBAN)).toBe(true);
    expect(ibanValide("GB82 WEST 1234 5698 7654 32")).toBe(true);
    for (const x of ["", "FR76", "FR76 3000 6000 0112 3456 7890 188", "FR76 0300 6000 0112 3456 7890 189"]) expect(ibanValide(x)).toBe(false);
    expect(ibanLisible("FR7630006000011234567890189")).toBe(IBAN);
  });
});

describe("saisie du créateur", () => {
  const s: SaisieInfos = { nom: "Camille Test", societe: false, mentions: "", regime: "franchise", numeroTva: "", titulaire: "Camille Test", iban: IBAN, bic: "", accord: true };
  it("complète : aucune erreur ; l'accord peut attendre", () => {
    expect(erreursInfos(s)).toEqual({});
    expect(erreursInfos({ ...s, accord: false })).toEqual({});
  });
  it("TVA et société demandent leurs mentions", () => {
    expect(Object.keys(erreursInfos({ ...s, regime: "assujetti", societe: true }))).toEqual(["mentions", "numeroTva"]);
    expect(Object.keys(erreursInfos({ ...s, regime: "", nom: "", titulaire: "", iban: "" }))).toEqual(["nom", "regime", "titulaire", "iban"]);
  });
  it("le délai du texte est celui de la règle", () => expect(TEXTE_ACCORD).toContain(`sous ${JOURS_ACCEPTATION} jours`));
});

describe("avant d'émettre", () => {
  it("dit ce qui manque au créateur", () => {
    expect(manqueCreateur(infos, fiche)).toEqual([]);
    expect(manqueCreateur(null, null)).toEqual(["son RIB et sa TVA", "son accord", "son SIREN", "son adresse"]);
    expect(manqueCreateur({ ...infos, accord_at: null }, { ...fiche, siren: "12" })).toEqual(["son accord", "son SIREN"]);
  });
  it("dit ce qui manque dans la facture ; le SIRET d'une marque étrangère ne bloque pas", () => {
    expect(manqueFacture(b, "2026-12-17")).toEqual([]);
    expect(manqueFacture({ client: { ...b.client, nom: "", adresse: "" }, lignes: [{ label: "", qty: 1, unit: 0 }], prestation: "", echeance: "2026-12-01" }, "2026-12-17"))
      .toEqual(["nom du client", "adresse du client", "désignation", "montant", "date de la prestation", "échéance"]);
  });
  it("calcule au centime, comme la base", () => {
    expect(montants([{ qty: 1, unit: 1500.5 }], 20)).toEqual({ ht: 1500.5, tva: 300.1, ttc: 1800.6 });
    expect(montants([{ qty: 3, unit: 33.333 }], 0)).toEqual({ ht: 100, tva: 0, ttc: 100 });
  });
});

describe("suivi", () => {
  const avoir = f({ id: "a", type: "avoir", facture_id: "f1", ref: "TTP-CAM-AV-2026-001" });
  it("état d'une facture", () => {
    const e = (x: Partial<FactureCreateur>, jour = "2026-12-20") => etatFacture(f(x), new Set(), jour);
    expect(e({})).toBe("a-envoyer");
    expect(e({ envoyee_at: "x" })).toBe("attendue");
    expect(e({ envoyee_at: "x" }, "2027-01-17")).toBe("retard");
    expect(e({ payee_le: "2027-01-02" }, "2027-02-01")).toBe("payee");
    expect(etatFacture(f(), annulees([f(), avoir]), "2026-12-20")).toBe("annulee");
  });
  it("une facture annulée ne compte plus pour sa collab", () => {
    expect(factureActive([f(), avoir], "k")).toBeNull();
    expect(factureActive([f(), avoir, f({ id: "f2" })], "k")?.id).toBe("f2");
    expect(factureActive([f()], "autre")).toBeNull();
  });
});

describe("document", () => {
  it("porte le nom du créateur, son RIB, le mandat, et pas l'identité de l'agence en vendeur", () => {
    const h = factureCreateurHTML(f());
    for (const x of ["Camille Test EI", IBAN, "au nom et pour le compte de Camille Test EI", "art. 293 B", "TTP-CAM-2026-001", "Prestation réalisée le", "SIREN 123456789"]) expect(h).toContain(x);
    expect(h).not.toContain("logo.png");
  });
  it("assujetti : la TVA est écrite, sans la mention de franchise", () => {
    const x = f({ ht: 1000, tva: 200, ttc: 1200 });
    const h = factureCreateurHTML({ ...x, contenu: { ...x.contenu, taux_tva: 20, vendeur: { ...x.contenu.vendeur, numero_tva: "FR12123456789" } } });
    expect(h).toContain("TVA (20 %)");
    expect(h).toContain("TVA FR12123456789");
    expect(h).not.toContain("293 B");
  });
  it("avoir : cite la facture, sans RIB", () => {
    const x = f({ type: "avoir", ref: "TTP-CAM-AV-2026-001", facture_id: "f1" });
    const h = factureCreateurHTML({ ...x, contenu: { ...x.contenu, facture_ref: "TTP-CAM-2026-001", facture_date: "2026-12-17", motif: "Erreur" } });
    expect(h).toContain("annule en totalité la facture n° TTP-CAM-2026-001");
    expect(h).not.toContain("IBAN");
  });
  it("aperçu sans numéro ; une société garde son nom tel quel", () => {
    expect(apercuHTML(b, infos, fiche, { marque: "Marque", emetteur: {}, aujourdhui: "2026-12-17" })).toContain("Brouillon");
    expect(nomVendeur({ nom: "Camille SASU", societe: true })).toBe("Camille SASU");
    expect(nomVendeur({ nom: "Camille Test EI", societe: false })).toBe("Camille Test EI");
  });
  it("le mail dit à qui payer", () => expect(mailFacture(f(), { montant: "1 500,00 €", echeance: "16/01/2027" }).body).toContain("directement sur le compte de Camille Test"));
});

describe("préremplir", () => {
  const details = { i1: { clientName: "Marque SAS", clientAddress: "9 rue Agence", clientSiret: "1" }, i2: { kind: "commission" as const, clientAddress: "x" } };
  it("reprend le client de la dernière facture de la marque", () => {
    expect(clientConnu("MARQUE", [f()], [], {}).adresse).toBe("2 rue Exemple");
    expect(clientConnu("Marqué", [], [{ id: "i1", party: "Marque × Camille" }, { id: "i2", party: "Marque" }], details).adresse).toBe("9 rue Agence");
    expect(clientConnu("Autre", [f()], [{ id: "i1", party: "Marque × Camille" }], details)).toEqual({ nom: "Autre", adresse: "", siret: "", tva: "", email: "" });
  });
  it("jamais deux factures à la marque ; la commission ne compte pas", () => {
    expect(dejaFactureeParAgence("k", [{ id: "i1", collab_id: "k", status: "attente" }], details)?.id).toBe("i1");
    expect(dejaFactureeParAgence("k", [{ id: "i1", collab_id: "k", status: "annulee" }, { id: "i2", collab_id: "k", status: "brouillon" }], details)).toBeNull();
  });
});
