import { describe, expect, it } from "vitest";
import { dansAdresse, genreLien, lienCourt, lireCode, nomTelecharge, titreFichier } from "./lienCourt.ts";

const C = "3fa9c1d27b60";
describe("liens courts", () => {
  it("un nom lisible, coupé entre deux mots", () => {
    expect(dansAdresse("Côte & Mer !")).toBe("cote-mer");
    expect(dansAdresse("Contrat de représentation Marque Exemple")).toBe("contrat-de-representation");
    expect(dansAdresse("a".repeat(50))).toHaveLength(30);
    expect(dansAdresse("東京")).toBe("");
  });
  it("le lien mène à la bonne page et son code se relit", () => {
    expect(lienCourt("fichier", "Contrat Halto", C)).toBe(`https://app.ttpcreators.pro/document/?contrat-halto-${C}`);
    expect(lienCourt("gmail", "Léa", C)).toBe(`https://app.ttpcreators.pro/relier/?gmail-lea-${C}`);
    for (const titre of ["Contrat Halto", "東京", "x".repeat(90)]) expect(lireCode(lienCourt("fichier", titre, C).split("?")[1])).toBe(C);
    for (const non of ["", "contrat", `${C}%`, C.slice(1), "a_b-" + C, null]) expect(lireCode(non)).toBeNull();
  });
  it("le titre sans détail technique", () => {
    expect(titreFichier("1766999999999-Contrat_Halto_v2.html")).toBe("Contrat Halto v2");
    expect(titreFichier("")).toBe("Document");
    expect(nomTelecharge("Devis 12/2026", "creators/x.pdf")).toBe("Devis 12 2026.pdf");
  });
  it("seul un contrat de l'agence s'affiche comme une page", () => {
    expect(genreLien("documents", "contracts/a-1.html")).toBe("contrat");
    for (const c of ["creator-uploads/a.html", "contracts/x/a.html", "contracts/../a.html"]) expect(genreLien("documents", c)).toBe("fichier");
    expect(genreLien("transferts", "contracts/a.html")).toBe("fichier");
    expect([genreLien("documents", "a.PDF"), genreLien("documents", "a.mov"), genreLien("documents", "a.jpg"), genreLien("documents", "a.zip")]).toEqual(["pdf", "video", "image", "fichier"]);
  });
});
