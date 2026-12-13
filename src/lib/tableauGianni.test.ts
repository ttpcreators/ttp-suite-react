import { describe, expect, it } from "vitest";
import { commission, lireTaux, relaisDuMois, tauxCommission } from "./tableauGianni";

describe("tableau de Gianni", () => {
  it("le taux vient du réglage seul : jamais deviné", () => {
    expect(tauxCommission(12.5)).toBe(12.5);
    expect(tauxCommission(0)).toBe(0);
    expect(tauxCommission(undefined)).toBeNull();
    expect(tauxCommission(null)).toBeNull();
    expect(tauxCommission("10")).toBeNull();
    expect(tauxCommission(120)).toBeNull();
    expect(tauxCommission(Number.NaN)).toBeNull();
  });

  it("la commission du mois, arrondie à l'euro ; rien sans taux", () => {
    expect(commission(3000, 10)).toBe(300);
    expect(commission(1234, 12.5)).toBe(154);
    expect(commission(3000, null)).toBeNull();
    expect(commission(0, 10)).toBe(0);
  });

  it("lit un taux saisi à la française", () => {
    expect(lireTaux("12,5")).toBe(12.5);
    expect(lireTaux(" 10 ")).toBe(10);
    expect(lireTaux("")).toBeNull();
    expect(lireTaux("dix")).toBeNull();
    expect(lireTaux("101")).toBeNull();
    expect(lireTaux("-1")).toBeNull();
  });

  it("compte les marques passées à Marc dans le mois (heure de Paris)", () => {
    const relais = {
      p1: { at: "2026-12-02T10:00:00Z", brand: "Marque A" },
      p2: { at: "2026-11-30T23:30:00Z", brand: "Marque B" }, // 0 h 30 le 1er décembre à Paris
      p3: { at: "2026-11-20T10:00:00Z", brand: "Marque C" },
      p4: { brand: "Sans date" },
      p5: "pas un objet",
    };
    expect(relaisDuMois(relais, "2026-12")).toBe(2);
    expect(relaisDuMois(relais, "2026-11")).toBe(1);
    expect(relaisDuMois(null, "2026-12")).toBe(0);
    expect(relaisDuMois([], "2026-12")).toBe(0);
  });
});
