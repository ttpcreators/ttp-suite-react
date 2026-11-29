import { describe, expect, it } from "vitest";
import {
  CACHET_AFFILIATION, CACHET_GIFTING, CACHET_ILLISIBLE, CACHET_MONTANT_MANQUANT,
  cachetDeNature, ecrireCachet, lireCachet, natureDuCachet, normaliserCachet, refusCachetOutil, verifierCachet,
} from "./cachet.ts";

describe("ecrireCachet", () => {
  it("écrit le montant HT et le signe de la devise", () => {
    expect(ecrireCachet({ montant: 550, devise: "EUR", affiliation: false })).toBe("550 € HT");
    expect(ecrireCachet({ montant: 1500, devise: "USD", affiliation: false })).toBe("1 500 $ HT");
    expect(ecrireCachet({ montant: 300, devise: "GBP", affiliation: false })).toBe("300 £ HT");
    expect(ecrireCachet({ montant: 800, devise: "CHF", affiliation: false })).toBe("800 CHF HT");
    expect(ecrireCachet({ montant: 1250.5, devise: "EUR", affiliation: false })).toBe("1 250,50 € HT");
  });
  it("affiliation seule ou en plus, gifting", () => {
    expect(ecrireCachet({ montant: null, devise: "EUR", affiliation: true })).toBe(CACHET_AFFILIATION);
    expect(ecrireCachet({ montant: 1500, devise: "EUR", affiliation: true })).toBe("1 500 € HT + affiliation");
    expect(ecrireCachet({ montant: null, devise: "EUR", affiliation: false, gifting: true })).toBe(CACHET_GIFTING);
  });
  it("rien de saisi : null ; 0 reste un montant", () => {
    expect(ecrireCachet({ montant: null, devise: "EUR", affiliation: false })).toBeNull();
    expect(ecrireCachet({ montant: 0, devise: "EUR", affiliation: false })).toBe("0 € HT");
    expect(ecrireCachet({ montant: -5, devise: "EUR", affiliation: false })).toBeNull();
  });
});

describe("lireCachet", () => {
  it("relit ce que l'app écrit", () => {
    for (const c of [
      { montant: 550, devise: "EUR", affiliation: false, gifting: false },
      { montant: 12000, devise: "USD", affiliation: true, gifting: false },
      { montant: 300.25, devise: "GBP", affiliation: false, gifting: false },
      { montant: 800, devise: "CHF", affiliation: true, gifting: false },
      { montant: null, devise: "EUR", affiliation: true, gifting: false },
      { montant: null, devise: "EUR", affiliation: false, gifting: true },
    ] as const) {
      expect(lireCachet(ecrireCachet(c))).toEqual({ ...c, lisible: true });
    }
  });
  it("lit les quatre formes du formulaire", () => {
    expect(lireCachet("1 500 € HT")).toMatchObject({ montant: 1500, devise: "EUR", affiliation: false, gifting: false, lisible: true });
    expect(lireCachet("gifting")).toMatchObject({ montant: null, gifting: true, affiliation: false, lisible: true });
    expect(lireCachet("affiliation")).toMatchObject({ montant: null, affiliation: true, gifting: false, lisible: true });
    expect(lireCachet("1 500 € HT + affiliation")).toMatchObject({ montant: 1500, affiliation: true, lisible: true });
  });
  it("lit les anciennes saisies propres", () => {
    expect(lireCachet("500€")).toMatchObject({ montant: 500, devise: "EUR", lisible: true });
    expect(lireCachet("$550")).toMatchObject({ montant: 550, devise: "USD", lisible: true });
    expect(lireCachet("550 usd")).toMatchObject({ montant: 550, devise: "USD", lisible: true });
    expect(lireCachet("1.500 €")).toMatchObject({ montant: 1500, devise: "EUR", lisible: true });
    expect(lireCachet("1 500,50 €")).toMatchObject({ montant: 1500.5, lisible: true });
    expect(lireCachet("1,5k €")).toMatchObject({ montant: 1500, lisible: true });
    expect(lireCachet("400 € HT")).toMatchObject({ montant: 400, lisible: true });
    expect(lireCachet("1200")).toMatchObject({ montant: 1200, devise: "EUR", lisible: true });
    expect(lireCachet("Affiliation seule")).toMatchObject({ montant: null, affiliation: true, lisible: true });
    expect(lireCachet("500 € et affiliation")).toMatchObject({ montant: 500, affiliation: true, lisible: true });
    expect(lireCachet("Gifting")).toMatchObject({ gifting: true, lisible: true });
    expect(lireCachet("Gifting (produit offert)")).toMatchObject({ gifting: true, lisible: true });
    expect(lireCachet("Produits offerts")).toMatchObject({ gifting: true, lisible: true });
  });
  it("lit les montants courants à virgule ou à point", () => {
    expect(lireCachet("1,500.50")).toMatchObject({ montant: 1500.5, lisible: true });
    expect(lireCachet("1,500")).toMatchObject({ montant: 1500, lisible: true });
    expect(lireCachet("12,000,000")).toMatchObject({ montant: 12000000, lisible: true });
    expect(lireCachet("1.500,50")).toMatchObject({ montant: 1500.5, lisible: true });
    expect(lireCachet("1 500,50")).toMatchObject({ montant: 1500.5, lisible: true });
    expect(lireCachet("1500,5")).toMatchObject({ montant: 1500.5, lisible: true });
    expect(lireCachet("1,5")).toMatchObject({ montant: 1.5, lisible: true });
    for (const t of ["1,50,0", "1.2.3,4", "1,500,50", "12,34.5"]) expect(lireCachet(t).lisible).toBe(false);
  });
  it("ne devine pas : texte gardé tel quel", () => {
    for (const t of ["300 € + produits offerts", "2 x 500 €", "800 / 1 000 €", "Affiliation + Repas", "500 € ou 600 $", "Affiliation seule, 30 % sur l'abonnement", "gifting + affiliation", "gifting 200 €"]) {
      expect(lireCachet(t).lisible).toBe(false);
    }
  });
  it("vide : lisible, rien à pré-remplir", () => {
    expect(lireCachet("")).toEqual({ montant: null, devise: "EUR", affiliation: false, gifting: false, lisible: true });
    expect(lireCachet(null).lisible).toBe(true);
    expect(lireCachet("—").montant).toBeNull();
  });
});

describe("normaliserCachet", () => {
  it("met à la forme de l'app ce qui se lit, garde le reste", () => {
    expect(normaliserCachet("1500 euros")).toBe("1 500 € HT");
    expect(normaliserCachet("550 usd + affiliation")).toBe("550 $ HT + affiliation");
    expect(normaliserCachet("affiliation seule")).toBe(CACHET_AFFILIATION);
    expect(normaliserCachet("Gifting")).toBe(CACHET_GIFTING);
    expect(normaliserCachet("Affiliation + Repas")).toBe("Affiliation + Repas");
    expect(normaliserCachet("  ")).toBeNull();
  });
});

describe("verifierCachet (connecteur)", () => {
  it("accepte les formes lisibles, à la forme de l'app", () => {
    expect(verifierCachet("1 500 € HT")).toEqual({ valeur: "1 500 € HT" });
    expect(verifierCachet("1500 € + affiliation")).toEqual({ valeur: "1 500 € HT + affiliation" });
    expect(verifierCachet("Gifting")).toEqual({ valeur: CACHET_GIFTING });
    expect(verifierCachet("affiliation")).toEqual({ valeur: CACHET_AFFILIATION });
    expect(verifierCachet("")).toEqual({ valeur: null });
    expect(verifierCachet(null)).toEqual({ valeur: null });
  });
  it("refuse un cachet illisible en donnant les formes acceptées", () => {
    for (const t of ["Affiliation + Repas", "2 x 500 €", "300 € + produits offerts"]) {
      const r = verifierCachet(t);
      expect("erreur" in r && r.erreur).toContain("Formes acceptées");
      expect("erreur" in r && r.erreur).toContain("« 1 500 € HT + affiliation »");
    }
  });
});

describe("natureDuCachet", () => {
  it("donne la nature d'un cachet lisible", () => {
    expect(natureDuCachet(lireCachet("1 500 € HT"))).toBe("fixe");
    expect(natureDuCachet(lireCachet("550 $"))).toBe("fixe");
    expect(natureDuCachet(lireCachet("gifting"))).toBe("gifting");
    expect(natureDuCachet(lireCachet("0 €"))).toBe("gifting");
    expect(natureDuCachet(lireCachet("Affiliation seule"))).toBe("affiliation");
    expect(natureDuCachet(lireCachet("1 500 € HT + affiliation"))).toBe("fixe_affiliation");
  });
  it("vide ou illisible : pas de nature", () => {
    expect(natureDuCachet(lireCachet(""))).toBe("");
    expect(natureDuCachet(lireCachet("Affiliation + Repas"))).toBe("");
  });
});

describe("cachetDeNature (formulaire)", () => {
  it("écrit les quatre formes", () => {
    expect(cachetDeNature("fixe", "1500", "EUR")).toEqual({ valeur: "1 500 € HT" });
    expect(cachetDeNature("fixe", "1,500.50", "USD")).toEqual({ valeur: "1 500,50 $ HT" });
    expect(cachetDeNature("gifting", "1500", "EUR")).toEqual({ valeur: CACHET_GIFTING });
    expect(cachetDeNature("affiliation", "", "EUR")).toEqual({ valeur: CACHET_AFFILIATION });
    expect(cachetDeNature("fixe_affiliation", "1 500", "EUR")).toEqual({ valeur: "1 500 € HT + affiliation" });
  });
  it("montant manquant ou illisible : erreur, jamais de cachet vidé", () => {
    expect(cachetDeNature("fixe", "  ", "EUR", "Ancien")).toEqual({ erreur: CACHET_MONTANT_MANQUANT });
    expect(cachetDeNature("fixe_affiliation", "1.50.0", "EUR")).toEqual({ erreur: CACHET_ILLISIBLE });
    expect(cachetDeNature("fixe", "0", "EUR")).toEqual({ erreur: CACHET_ILLISIBLE });
  });
  it("sans nature : l'ancien texte est gardé tel quel", () => {
    expect(cachetDeNature("", "", "EUR", "Affiliation + Repas")).toEqual({ valeur: "Affiliation + Repas" });
    expect(cachetDeNature("", "", "EUR")).toEqual({ valeur: "" });
  });
});

describe("refusCachetOutil (avant le verrou des agents)", () => {
  it("refuse un cachet illisible sur une collab, laisse passer le reste", () => {
    expect(refusCachetOutil("creer_element", { table: "collabs", champs: { brand: "Marque test", cachet: "Affiliation + Repas" } })).toContain("Formes acceptées");
    expect(refusCachetOutil("modifier_element", { table: "collabs", id: "x", champs: { cachet: "2 x 500 €" } })).toContain("Formes acceptées");
    expect(refusCachetOutil("modifier_element", { table: "collabs", id: "x", champs: { cachet: "1 500 € HT" } })).toBeNull();
    expect(refusCachetOutil("modifier_element", { table: "collabs", id: "x", champs: { step: 3 } })).toBeNull();
    expect(refusCachetOutil("modifier_element", { table: "briefs", id: "x", champs: { cachet: "n'importe quoi" } })).toBeNull();
    expect(refusCachetOutil("avancer_collab", { table: "collabs", champs: { cachet: "n'importe quoi" } })).toBeNull();
  });
});
