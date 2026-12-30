import { describe, expect, it } from "vitest";
import { lireMailsPourToi, MAILS_MIN, rangerTraits } from "./mailsPourToi";

const p = (mails: number, marques = 3, reponses = 1) => ({ mails, marques, reponses });

describe("mails envoyés pour un créateur", () => {
  it("lit les nombres de la fonction", () => {
    expect(lireMailsPourToi({ j30: p(128, 74, 12), j7: p(34, 29, 3) })).toEqual({ j30: p(128, 74, 12), j7: p(34, 29, 3) });
  });
  it("rien à montrer : pas de carte", () => {
    expect(lireMailsPourToi(null)).toBeNull(); // fonction pas encore en ligne
    expect(lireMailsPourToi([])).toBeNull();
    expect(lireMailsPourToi({ j30: p(12) })).toBeNull();
    expect(lireMailsPourToi({ j30: { mails: "12", marques: 1, reponses: 0 }, j7: p(1) })).toBeNull();
    expect(lireMailsPourToi({ j30: p(-1), j7: p(0) })).toBeNull();
    expect(lireMailsPourToi({ j30: p(0, 0, 0), j7: p(0, 0, 0) })).toBeNull();
    expect(lireMailsPourToi({ j30: p(MAILS_MIN - 1), j7: p(0) })).toBeNull();
    expect(lireMailsPourToi({ j30: p(MAILS_MIN), j7: p(0) })).not.toBeNull();
  });
});

describe("un trait par mail", () => {
  it("un seul rang quand il y en a peu, sans traits trop larges", () => {
    expect(rangerTraits(19, 14)).toEqual({ traits: 19, vifs: 14, colonnes: 40, rangs: 1, exact: true });
    expect(rangerTraits(60, 0)).toEqual({ traits: 60, vifs: 0, colonnes: 60, rangs: 1, exact: true });
  });
  it("des rangs presque pleins au-delà", () => {
    expect(rangerTraits(171, 41)).toEqual({ traits: 171, vifs: 41, colonnes: 57, rangs: 3, exact: true });
    for (let n = 1; n <= 240; n++) {
      const r = rangerTraits(n, 5);
      expect(r.traits).toBe(n);
      expect(Math.ceil(n / r.colonnes)).toBeLessThanOrEqual(r.rangs);
      expect(r.rangs).toBeLessThanOrEqual(4);
    }
  });
  it("très gros mois : quatre rangs pleins, et la part de la semaine reste juste", () => {
    expect(rangerTraits(480, 120)).toEqual({ traits: 240, vifs: 60, colonnes: 60, rangs: 4, exact: false });
    expect(rangerTraits(9000, 1).vifs).toBe(1);
  });
  it("jamais plus de récents que de mails", () => expect(rangerTraits(10, 12).vifs).toBe(10));
});
