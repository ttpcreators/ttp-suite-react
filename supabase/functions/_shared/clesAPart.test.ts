import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLES_A_PART, CLES_FONDATEURS, appliquerLignesAPart, cleDeModule, estCleAPart, moduleDeCle, valeurDeLigne } from "./clesAPart.ts";

describe("clés rangées à part (idée 2 du 13/12)", () => {
  it("nom de ligne aller-retour, et rien d'autre n'est reconnu", () => {
    for (const c of CLES_A_PART) expect(cleDeModule(moduleDeCle(c))).toBe(c);
    expect(cleDeModule("__app_state__")).toBeNull();
    expect(cleDeModule("__finance_state__")).toBeNull();
    expect(cleDeModule("__app_state__:notes")).toBeNull();
    expect(cleDeModule(null)).toBeNull();
    expect(estCleAPart("athleteTracking")).toBe(false);
  });

  it("le coffre est une clé à part réservée aux fondateurs", () => {
    expect(CLES_FONDATEURS).toEqual(["credVault"]);
    for (const c of CLES_FONDATEURS) expect(estCleAPart(c)).toBe(true);
  });

  it("valeur d'une ligne : absente, sans la clé, illisible", () => {
    expect(valeurDeLigne("feHistory", undefined)).toEqual({ existe: false });
    expect(valeurDeLigne("feHistory", { a: "{}" })).toEqual({ existe: true, valeur: undefined });
    expect(valeurDeLigne("feHistory", { a: "{pas du json" })).toEqual({ existe: true, valeur: undefined });
    expect(valeurDeLigne("feHistory", { a: JSON.stringify({ feHistory: { p: 1 } }) })).toEqual({ existe: true, valeur: { p: 1 } });
  });

  it("la ligne la plus récente d'une clé fait foi ; les autres lignes sont ignorées", () => {
    const etat = { notes: 1, poolTracking: { vieux: 1 } };
    const out = appliquerLignesAPart(etat, [
      { module: "__app_state__:poolTracking", a: JSON.stringify({ poolTracking: { recent: 1 } }) },
      { module: "__app_state__:poolTracking", a: JSON.stringify({ poolTracking: { ancien: 1 } }) },
      { module: "__app_state__", a: JSON.stringify({ notes: 9 }) },
    ]);
    expect(out).toEqual({ notes: 1, poolTracking: { recent: 1 } });
    expect(etat).toEqual({ notes: 1, poolTracking: { vieux: 1 } });
  });

  it("même liste que les fonctions SQL (migration et SETUP.sql)", () => {
    const liste = (fichier: string) => {
      const sql = readFileSync(new URL(fichier, import.meta.url), "utf8");
      const m = sql.match(/function public\.app_cles_a_part\(\)[\s\S]*?array\[([^\]]*)\]/);
      return (m?.[1] ?? "").split(",").map((s) => s.trim().replace(/^'|'$/g, "")).filter(Boolean);
    };
    expect(liste("../../sql/2026-12-13-blob-decoupe.sql")).toEqual([...CLES_A_PART]);
    expect(liste("../../SETUP.sql")).toEqual([...CLES_A_PART]);
  });
});
