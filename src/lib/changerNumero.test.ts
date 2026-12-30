import { describe, expect, it } from "vitest";
import { cite, decouper, lireNumero, renumeroterContrat, suitesNumero } from "./changerNumero";
import { apDefaultConfig, apporteurHTML } from "./apporteurContract";
import { contractHTML } from "./brandContract";

const autres = [{ ref: "2026-012", nom: "Kora" }, { ref: "2026-013", nom: "Nova" }];
const lire = (annee: string, numero: string, o: Partial<Parameters<typeof lireNumero>[0]> = {}) => lireNumero({ actuel: "2026-014", tete: "", annee, numero, autres, ...o });

describe("changer un numéro", () => {
  it("découpe les trois séries, et laisse un ancien numéro libre", () => {
    expect(decouper("2026-014")).toEqual({ tete: "", annee: "2026", numero: "014" });
    expect(decouper(" D-2026-007 ")).toEqual({ tete: "D-", annee: "2026", numero: "007" });
    expect(decouper("TTP-AA-2026-1024")).toEqual({ tete: "TTP-AA-", annee: "2026", numero: "1024" });
    expect(decouper("A12")).toBeNull();
    expect(decouper("")).toBeNull();
  });
  it("complète à trois chiffres et garde la tête de la série", () => {
    expect(lire("2026", "15")).toEqual({ ref: "2026-015", erreur: "" });
    expect(lire(" 2026 ", " 0127 ").ref).toBe("2026-127");
    expect(lire("2026", "8", { tete: "D-", actuel: "D-2026-007" }).ref).toBe("D-2026-008");
  });
  it("rien à changer : champ vide ou même numéro", () => {
    expect(lire("2026", "")).toEqual({ ref: "", erreur: "" });
    expect(lire("2026", "14")).toEqual({ ref: "", erreur: "" });
  });
  it("refuse un numéro pris, en disant par qui, et une saisie qui n'est pas un numéro", () => {
    expect(lire("2026", "13")).toEqual({ ref: "", erreur: "Le 2026-013 est déjà pris : Nova." });
    for (const [a, n] of [["26", "15"], ["1999", "15"], ["2026", "0"], ["2026", "1a"], ["2026", "1234567"]]) expect(lire(a, n)).toMatchObject({ ref: "", erreur: expect.stringMatching(/\S/) });
  });
});

describe("ce que le changement entraîne", () => {
  const suites = (nouveau: string, o: Partial<Parameters<typeof suitesNumero>[0]> = {}) => suitesNumero({ quoi: "facture", actuel: "2026-014", nouveau, autres, annee: "2026", ...o });
  it("la suivante repart du plus grand numéro, et les numéros manquants sont dits", () => {
    expect(suites("2026-015")).toEqual(["La prochaine facture sera la 2026-016.", "Le 2026-014 manquera dans la suite : garde l'explication pour ton comptable."]);
    expect(suites("2026-127")).toEqual(["La prochaine facture sera la 2026-128.", "113 numéros manqueront dans la suite : garde l'explication pour ton comptable."]);
  });
  it("une correction qui comble un trou ne dit que le numéro suivant", () => {
    expect(suites("2026-014", { actuel: "2026-041" })).toEqual(["La prochaine facture sera la 2026-015."]);
  });
  it("une autre année ne change pas la suite de celle-ci, si le numéro n'était pas le dernier", () => {
    expect(suites("2025-030", { actuel: "2026-011" })).toEqual([]);
  });
  it("devis et contrats : pas de trou à expliquer, et un numéro déjà donné ne revient pas", () => {
    expect(suites("D-2026-009", { quoi: "devis", actuel: "D-2026-007", autres: [] })).toEqual(["Le prochain devis sera le D-2026-010."]);
    expect(suites("TTP-2026-003", { quoi: "contrat", actuel: "TTP-2026-004", autres: [], compteurs: { "TTP-2026-": 4 } })).toEqual([]);
    expect(suites("TTP-2026-020", { quoi: "contrat", actuel: "TTP-2026-004", autres: [], compteurs: { "TTP-2026-": 4 } })).toEqual(["Le prochain contrat sera le TTP-2026-021."]);
  });
});

describe("là où l'ancien numéro est écrit", () => {
  it("reconnaît un document qui cite ce numéro exact", () => {
    expect(cite("Acompte déjà facturé (facture n° 2026-014)", "2026-014")).toBe(true);
    expect(cite("2026-014", "2026-014")).toBe(true);
    expect(cite("devis D-2026-014", "2026-014")).toBe(false);
    expect(cite("facture 2026-0145", "2026-014")).toBe(false);
    expect(cite("facture", "")).toBe(false);
  });
  it("le contrat renuméroté est exactement celui qu'on aurait fait avec ce numéro", () => {
    const o = { meta: { label: "MARQUE × CRÉATEUR", title: "Contrat" }, ctName: "Léa", brand: "Nova", parties: "Entre Nova et Léa.", terms: [{ l: "Livrables", v: "1 Reel, réf. client TTP-2026-014" }], clauses: [] };
    const attendu = contractHTML({ ...o, ref: "TTP-2026-020" });
    expect(renumeroterContrat(contractHTML({ ...o, ref: "TTP-2026-014" }), "TTP-2026-014", "TTP-2026-020")).toBe(attendu);
    expect(attendu).toContain("réf. client TTP-2026-014"); // le texte du contrat n'est pas touché
    const ap = { ...apDefaultConfig(), apporteurNom: "Studio Test" };
    expect(renumeroterContrat(apporteurHTML(ap, null, "TTP-AA-2026-001"), "TTP-AA-2026-001", "TTP-AA-2026-002")).toBe(apporteurHTML(ap, null, "TTP-AA-2026-002"));
  });
});
