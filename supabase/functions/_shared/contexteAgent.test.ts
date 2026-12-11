import { describe, expect, it } from "vitest";
import { cibleContexte, dossierCouvre, motsCible, refusContexte } from "./contexteAgent.ts";

describe("le contexte avant d'écrire", () => {
  it("vise les écritures sur une collab, un brief ou un créateur", () => {
    expect(cibleContexte("avancer_collab", { collab: "c1", etape: 5, createur: "Zoé Test" })).toEqual({ createur: "Zoé Test", collab: "c1" });
    expect(cibleContexte("prevenir_createur", { createur: "Zoé Test", titre: "x", message: "y" })).toEqual({ createur: "Zoé Test" });
    expect(cibleContexte("creer_element", { table: "collabs", champs: { brand: "Nova", creator: "Zoé Test" } })).toEqual({ createur: "Zoé Test", marque: "Nova", collab: undefined });
    expect(cibleContexte("modifier_element", { table: "collabs", id: "c1", champs: { status: "perdue" } })).toEqual({ createur: undefined, marque: undefined, collab: "c1" });
    expect(cibleContexte("remplir_brief", { collab: "c1" })).toEqual({ createur: undefined, marque: undefined, collab: "c1" });
  });

  it("laisse passer le reste", () => {
    expect(cibleContexte("modifier_element", { table: "todos", id: "t1", champs: { status: "En cours" } })).toBeNull();
    expect(cibleContexte("creer_tache", { texte: "x" })).toBeNull();
    expect(cibleContexte("collabs", {})).toBeNull();
  });

  it("le prénom ou la marque suffisent, sans accents ni majuscules", () => {
    const mots = motsCible({ createur: "Zoé Test", marque: "Nova" });
    expect(mots).toEqual(["zoe", "nova"]);
    expect(dossierCouvre('{"createur":"ZOE"}', mots)).toBe(true);
    expect(dossierCouvre('{"marque":"Nova"}', mots)).toBe(true);
    expect(dossierCouvre('{"createur":"Léa Autre"}', mots)).toBe(false);
    expect(dossierCouvre(null, mots)).toBe(false);
  });

  it("un nom trop court ne vaut rien", () => {
    expect(motsCible({ createur: "À choisir (sélection de Marc)" })).toEqual([]);
    expect(motsCible({})).toEqual([]);
  });

  it("le refus dit quoi ouvrir", () => {
    const t = refusContexte("avancer_collab", { createur: "Zoé Test", marque: "Nova" });
    expect(t).toContain("rien n'a été fait");
    expect(t).toContain("dossier_createur « Zoé Test »");
    expect(t).toContain("dossier « Nova »");
  });
});
