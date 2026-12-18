import { describe, expect, it } from "vitest";
import { ligneSiret, mentionsManquantes, nomAvecEI, parReglement, sirenDe } from "./factureMentions";

describe("mentions d'une facture", () => {
  it("SIREN tiré du SIRET", () => {
    expect(sirenDe("123 456 789 00014")).toBe("123456789");
    expect(sirenDe("1234")).toBe("");
    expect(ligneSiret("123 456 789 00014")).toBe("SIREN\u00a0123456789 · SIRET\u00a012345678900014");
    expect(ligneSiret("123456789")).toBe("SIREN 123456789");
    expect(ligneSiret("BE 0123")).toBe("SIRET BE 0123");
    expect(ligneSiret("")).toBe("");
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
  it("mode de règlement : virement par défaut", () => {
    expect(parReglement(undefined)).toBe("virement");
    expect(parReglement("PayPal")).toBe("PayPal");
  });
});
