import { describe, expect, it } from "vitest";
import { decalerMois, hauteursBarres, serieMois } from "./serieMois";

describe("les barres du chiffre du mois", () => {
  it("passe d'une année à l'autre", () => {
    expect(decalerMois("2027-01", -1)).toBe("2026-12");
    expect(decalerMois("2026-12", 1)).toBe("2027-01");
    expect(decalerMois("2026-12", -12)).toBe("2025-12");
  });

  it("donne un total par mois, zéro compris, et laisse les autres mois de côté", () => {
    const s = serieMois([{ date: "2026-12-04", montant: 100 }, { date: "2026-12-20", montant: 50 }, { date: "2026-10-01", montant: 30 }, { date: "2025-12-01", montant: 999 }, { date: null, montant: 5 }], "2026-12", 3);
    expect(s).toEqual([{ mois: "2026-10", total: 30 }, { mois: "2026-11", total: 0 }, { mois: "2026-12", total: 150 }]);
  });

  it("suit les totaux, un mois vide garde un petit pied", () => {
    expect(hauteursBarres([{ mois: "a", total: 0 }, { mois: "b", total: 100 }, { mois: "c", total: 50 }])).toEqual([0.08, 1, 0.5]);
  });

  it("ne dessine rien quand il n'y a rien", () => {
    expect(hauteursBarres([{ mois: "a", total: 0 }, { mois: "b", total: 0 }])).toEqual([]);
    expect(hauteursBarres([{ mois: "a", total: 10 }])).toEqual([]);
  });
});
