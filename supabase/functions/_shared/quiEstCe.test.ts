import { describe, expect, it } from "vitest";
import { cleMarque, dejaAvecTtp, lireQuiEstCe, partRegistre } from "./quiEstCe.ts";

describe("cleMarque", () => {
  it("ignore la casse, les accents et la ponctuation", () => {
    expect(cleMarque("  Café-Nova ")).toBe("cafe nova");
    expect(cleMarque("CAFE NOVA")).toBe("cafe nova");
  });
});

describe("partRegistre", () => {
  it("taille, catégorie, année, ville, SIREN", () => {
    expect(
      partRegistre({ siren: "123456789", tranche_effectif_salarie: "12", categorie_entreprise: "PME", date_creation: "2016-03-01", etat_administratif: "A", siege: { libelle_commune: "LYON 3E ARRONDISSEMENT" } }),
    ).toEqual({ taille: "20 à 49 salariés", categorie: "PME", creee: "2016", ville: "Lyon", siren: "123456789", fermee: false });
  });
  it("valeurs inconnues : null ; fermée", () => {
    expect(partRegistre({ tranche_effectif_salarie: "NN", etat_administratif: "C" })).toMatchObject({ taille: null, creee: null, fermee: true });
  });
});

describe("lireQuiEstCe", () => {
  it("garde les fiches lisibles", () => {
    const r = lireQuiEstCe({ "cafe nova": { activite: "Torréfacteur de café en ligne", taille: "20 à 49 salariés", maj: "2026-12-18", par: "Alfred" }, vide: {}, x: 3 });
    expect(Object.keys(r)).toEqual(["cafe nova"]);
    expect(r["cafe nova"]).toMatchObject({ activite: "Torréfacteur de café en ligne", taille: "20 à 49 salariés", par: "Alfred", fermee: false });
  });
});

describe("dejaAvecTtp", () => {
  it("compte les collabs non perdues de la marque", () => {
    const r = dejaAvecTtp(
      [
        { brand: "Café Nova", status: "payee", created_at: "2026-03-01" },
        { brand: "cafe nova", status: "active", created_at: "2026-10-01" },
        { brand: "Café Nova", status: "perdue", created_at: "2026-11-01" },
        { brand: "Kiwi", status: "active", created_at: "2026-12-01" },
      ],
      "CAFÉ NOVA",
    );
    expect(r).toEqual({ nombre: 2, derniere: "2026-10-01" });
  });
});
