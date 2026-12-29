import { describe, expect, it } from "vitest";
import { decalerMois, hauteursTirets, serieMois } from "./serieMois";

describe("la courbe de la tuile du mois", () => {
  it("passe d'une année à l'autre", () => {
    expect(decalerMois("2027-01", -1)).toBe("2026-12");
    expect(decalerMois("2026-12", 1)).toBe("2027-01");
    expect(decalerMois("2026-12", -12)).toBe("2025-12");
  });

  it("donne un total par mois, zéro compris, et laisse les autres mois de côté", () => {
    const s = serieMois([{ date: "2026-12-04", montant: 100 }, { date: "2026-12-20", montant: 50 }, { date: "2026-10-01", montant: 30 }, { date: "2025-12-01", montant: 999 }, { date: null, montant: 5 }], "2026-12", 3);
    expect(s).toEqual([{ mois: "2026-10", total: 30 }, { mois: "2026-11", total: 0 }, { mois: "2026-12", total: 150 }]);
  });

  it("suit les totaux, du premier au dernier mois", () => {
    const h = hauteursTirets([{ mois: "a", total: 0 }, { mois: "b", total: 100 }, { mois: "c", total: 50 }], 21);
    expect(h).toHaveLength(21);
    expect(h[0]).toBe(0);
    expect(h[10]).toBe(1);
    expect(h[20]).toBe(0.5);
    expect(h.every((v) => v >= 0 && v <= 1)).toBe(true);
  });

  it("ne dessine rien quand il n'y a rien", () => {
    expect(hauteursTirets([{ mois: "a", total: 0 }, { mois: "b", total: 0 }])).toEqual([]);
    expect(hauteursTirets([{ mois: "a", total: 10 }])).toEqual([]);
  });
});
