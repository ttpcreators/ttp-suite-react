import { describe, expect, it } from "vitest";
import { nichesQuiRapportent, signalTalent } from "./talentScore";

describe("signalTalent", () => {
  it("potentiel et alertes", () => {
    expect(signalTalent({ followers: null, er: 3 })).toEqual({ score: null, alertes: [] });
    const bon = signalTalent({ followers: 25_000, er: 3, perWeek: 3 });
    expect(bon.alertes).toEqual([]);
    expect(bon.score).toBeGreaterThan(70);
    const achete = signalTalent({ followers: 200_000, er: 0.2, perWeek: 3 });
    expect(achete.alertes[0]).toContain("abonnés achetés");
    expect(achete.score).toBeLessThan(40);
    expect(signalTalent({ followers: 50_000, er: 20 }).alertes[0]).toContain("groupes d'engagement");
    expect(signalTalent({ followers: 13_000, er: 3, growth: 5_000 }).alertes.some((a) => a.includes("Croissance brutale"))).toBe(true);
  });
});

describe("nichesQuiRapportent", () => {
  it("HT par niche et par créateur", () => {
    const r = nichesQuiRapportent(
      [
        { name: "Léa", niche: "Sport" },
        { name: "Tom", niche: "Sport" },
        { name: "Zoé", niche: "Beauté" },
        { name: "Max", niche: null },
      ],
      new Map([["léa", 3000], ["tom", 1000], ["zoé", 3000]]),
    );
    expect(r).toEqual([
      { niche: "Beauté", createurs: 1, ht: 3000, parCreateur: 3000 },
      { niche: "Sport", createurs: 2, ht: 4000, parCreateur: 2000 },
    ]);
  });
});
