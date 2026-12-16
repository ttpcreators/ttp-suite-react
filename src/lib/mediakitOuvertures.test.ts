import { describe, expect, it } from "vitest";
import { ilYAJours, kitsOuvertsHier, ouverturesParCreateur, texteOuvertures } from "./mediakitOuvertures";
import { lienInterne } from "./mediakitSlug";

const CREATEURS = [{ id: "a", name: "LINA TEST" }, { id: "b", name: "NOA EXEMPLE" }, { id: "c", name: "SAM FICTIF" }, { id: "d", name: "EVA INVENTEE" }];
const HIER = "2026-12-15";

describe("ouvertures des media kits", () => {
  it("compte les jours, même au changement de mois", () => {
    expect(ilYAJours("2026-12-16", 1)).toBe(HIER);
    expect(ilYAJours("2027-01-03", 6)).toBe("2026-12-28");
  });
  it("additionne par créateur", () => {
    const m = ouverturesParCreateur([{ creator_id: "a", jour: HIER, n: 2 }, { creator_id: "a", jour: "2026-12-14", n: 3 }]);
    expect(m.get("a")).toBe(5);
    expect([texteOuvertures(1), texteOuvertures(5)]).toEqual(["1 ouverture", "5 ouvertures"]);
  });
  it("une seule ligne pour hier, les plus ouverts d'abord", () => {
    const rows = [["b", 1], ["a", 4], ["c", 2], ["d", 1]].map(([creator_id, n]) => ({ creator_id: creator_id as string, jour: HIER, n: n as number }));
    expect(kitsOuvertsHier(rows, CREATEURS, HIER)).toBe("Lina Test 4 · Sam Fictif 2 · Eva Inventee 1 · et 1 autre");
  });
  it("rien sans ouverture hier ou pour un créateur inconnu", () => {
    expect(kitsOuvertsHier([], CREATEURS, HIER)).toBeNull();
    expect(kitsOuvertsHier([{ creator_id: "a", jour: "2026-12-16", n: 3 }], CREATEURS, HIER)).toBeNull();
    expect(kitsOuvertsHier([{ creator_id: "zz", jour: HIER, n: 3 }], CREATEURS, HIER)).toBeNull();
  });
  it("marque les visites faites depuis l'app", () => {
    expect(lienInterne("https://ttpcreators.pro/mediakit/lina/")).toBe("https://ttpcreators.pro/mediakit/lina/?interne=1");
  });
});
