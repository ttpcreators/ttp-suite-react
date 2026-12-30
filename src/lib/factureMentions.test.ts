import { describe, expect, it } from "vitest";
import { lignesSiret, mentionsManquantes, nomAvecEI, parReglement, sirenDe } from "./factureMentions";

describe("mentions d'une facture", () => {
  it("SIREN tiré du SIRET", () => {
    expect(sirenDe("123 456 789 00014")).toBe("123456789");
    expect(sirenDe("1234")).toBe("");
    expect(lignesSiret("123 456 789 00014")).toEqual(["SIREN 123456789", "SIRET 12345678900014"]);
    expect(lignesSiret("123456789")).toEqual(["SIREN 123456789"]);
    expect(lignesSiret("BE 0123")).toEqual(["SIRET BE 0123"]);
    expect(lignesSiret("")).toEqual([]);
  });
  it("« EI » ajouté une seule fois, et seulement pour une micro-entreprise", () => {
    expect(nomAvecEI("Agence Essai", "Micro-entreprise")).toBe("Agence Essai EI");
    expect(nomAvecEI("Agence Essai EI", "Micro-entreprise")).toBe("Agence Essai EI");
    expect(nomAvecEI("Agence Essai", "Entrepreneur individuel (micro)")).toBe("Agence Essai");
    expect(nomAvecEI("Agence Essai", "SAS")).toBe("Agence Essai");
  });
  it("liste ce qui manque", () => {
    const ok = { clientName: "M", clientAddress: "1 rue", clientSiret: "12345678900014", serviceDate: "2026-12-01", items: [{ label: "Reel", unit: 1 }], vendeur: { address: "Lyon", siret: "12345678900014" } };
    expect(mentionsManquantes(ok)).toEqual([]);
    expect(mentionsManquantes({ ...ok, clientAddress: " ", clientSiret: "12", items: [{ label: "" }] })).toEqual(["adresse du client", "SIRET du client", "désignation"]);
  });
  it("facture d'acompte : pas de date de prestation réclamée, elle n'a pas encore eu lieu", () => {
    const f = { clientName: "M", clientAddress: "1 rue", clientSiret: "12345678900014", serviceDate: "", items: [{ label: "Acompte", unit: 1 }], vendeur: { address: "Lyon", siret: "12345678900014" } };
    expect(mentionsManquantes(f)).toEqual(["date de la prestation"]);
    expect(mentionsManquantes({ ...f, acompteDevis: "q1" })).toEqual([]);
  });
  it("mode de règlement : virement par défaut", () => {
    expect(parReglement(undefined)).toBe("virement");
    expect(parReglement("PayPal")).toBe("PayPal");
  });
});
