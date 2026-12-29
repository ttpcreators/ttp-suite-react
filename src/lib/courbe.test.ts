import { describe, expect, it } from "vitest";
import { debutPeriode, echelle, periodesUtiles, pointSous, resumer, type PointCourbe } from "./courbe";

const mois = (...v: number[]): PointCourbe[] => v.map((value, i) => ({ label: `m${i}`, value }));
const J = 86_400_000;

describe("courbe", () => {
  it("propose seulement les périodes plus courtes que l'historique", () => {
    expect(periodesUtiles(mois(1, 2))).toEqual([]);
    expect(periodesUtiles(mois(1, 2, 3, 4, 5))).toEqual(["3M", "tout"]);
    expect(periodesUtiles(mois(...Array(14).fill(1)))).toEqual(["3M", "6M", "1A", "tout"]);
  });

  it("compte en jours quand les points sont datés", () => {
    const p = [0, 60, 80, 100].map((j) => ({ label: "", value: j + 1, t: j * J }));
    expect(debutPeriode(p, "1M")).toBe(2);
    expect(periodesUtiles(p)).toEqual(["1M", "3M", "tout"]);
  });

  it("compare un total à la période d'avant, et se tait sans période complète avant", () => {
    const p = mois(100, 100, 200, 200, 300, 300);
    expect(resumer(p, 4, "somme")).toMatchObject({ valeur: 600, ecart: 200, pct: 50 });
    expect(resumer(p, 0, "somme")).toMatchObject({ valeur: 1200, ecart: null, pct: null });
    expect(resumer(mois(0, 0, 5, 5), 2, "somme").pct).toBeNull();
  });

  it("compare un niveau au début de la période", () => {
    expect(resumer(mois(100, 90, 110), 0, "niveau")).toMatchObject({ valeur: 110, ecart: 10, pct: 10 });
    expect(resumer(mois(100), 0, "niveau").ecart).toBeNull();
    expect(resumer([], 0, "niveau").valeur).toBe(0);
  });

  it("part de zéro pour des montants, et garde de l'air autour d'un niveau", () => {
    expect(echelle(mois(50, 100), "somme").min).toBe(0);
    const e = echelle(mois(100, 200), "niveau");
    expect(e.min).toBeLessThan(100);
    expect(e.max).toBeGreaterThan(200);
    expect(echelle(mois(0, 0), "somme").max).toBe(1);
  });

  it("trouve le point sous le doigt, sans sortir du tracé", () => {
    expect(pointSous(0, 300, 10, 5)).toBe(0);
    expect(pointSous(150, 300, 10, 5)).toBe(2);
    expect(pointSous(999, 300, 10, 5)).toBe(4);
    expect(pointSous(50, 300, 10, 1)).toBe(0);
  });
});
