import { describe, expect, it } from "vitest";
import { ORIGINES, lireOrigine, origineAbsente, origineLabel, origineTitre } from "./contactOrigine.ts";

describe("lireOrigine", () => {
  it("clés connues", () => {
    expect(lireOrigine("FullEnrich")).toBe("fullenrich");
    expect(lireOrigine(" linkedin ")).toBe("linkedin");
    expect(lireOrigine("Full-Enrich")).toBe("fullenrich");
  });
  it("alias", () => {
    expect(lireOrigine("site web")).toBe("site");
    expect(lireOrigine("internet")).toBe("web");
    expect(lireOrigine("email")).toBe("mail");
  });
  it("inconnue ou vide : null", () => {
    expect(lireOrigine("salon")).toBeNull();
    expect(lireOrigine(undefined)).toBeNull();
  });
});

describe("origineAbsente", () => {
  it("colonne manquante", () => {
    expect(origineAbsente({ code: "PGRST204", message: "Could not find the 'origine' column" })).toBe(true);
    expect(origineAbsente({ code: "42703", message: "column \"origine_detail\" does not exist" })).toBe(true);
  });
  it("autre erreur", () => {
    expect(origineAbsente({ code: "23505", message: "duplicate key" })).toBe(false);
    expect(origineAbsente(null)).toBe(false);
  });
});

describe("libellés", () => {
  it("connus, vides, inconnus", () => {
    expect(origineLabel("fullenrich")).toBe("FullEnrich");
    expect(origineLabel(" LinkedIn ")).toBe("LinkedIn");
    expect(origineLabel(null)).toBeNull();
    expect(origineLabel("salon")).toBe("salon");
  });
  it("titre avec la précision", () => {
    expect(origineTitre("web", "liste Marques de France (bijoux)")).toBe("Recherche web : liste Marques de France (bijoux)");
    expect(origineTitre("app", "  ")).toBe("Ajouté dans l'app");
    expect(origineTitre(undefined, "x")).toBeNull();
  });
  it("clés uniques et en minuscules", () => {
    const keys = ORIGINES.map((o) => o.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.every((k) => k === k.toLowerCase())).toBe(true);
  });
});
