import { describe, expect, it } from "vitest";
import { cibleDuMois, resultatsMois } from "./apporteurs";

describe("résultats commerciaux du mois", () => {
  it("cible : la dernière connue à cette date", () => {
    expect(cibleDuMois("2026-11")).toBeNull();
    expect(cibleDuMois("2026-12")).toBe(8000);
    expect(cibleDuMois("2027-01")).toBe(8000);
    expect(cibleDuMois("2027-04")).toBe(15000);
  });

  it("collabs signées dans le mois, hors perdues, par apporteur", () => {
    const r = resultatsMois(
      [
        { id: "a", brand: "Nike", ht: 2000, created_at: "2026-12-03T10:00:00Z", status: "en_cours" },
        { id: "b", brand: "Adidas", ht: 400, created_at: "2026-12-05T10:00:00Z", status: "en_cours" },
        { id: "c", brand: "Puma", ht: 1600, created_at: "2026-12-07T10:00:00Z", status: null },
        { id: "d", brand: "Asics", ht: 9000, created_at: "2026-12-08T10:00:00Z", status: "perdue" },
        { id: "e", brand: "Fila", ht: 9000, created_at: "2026-11-28T10:00:00Z", status: null },
      ],
      { a: "gianni", b: "gianni", c: "marc" },
      "2026-12",
    );
    expect(r).toMatchObject({ cible: 8000, signeHt: 4000, avancement: 50, deals: 3, panierMoyen: 1333, sousMinimum: 1 });
    expect(r.parApporteur.map((p) => [p.label, p.deals, p.ht])).toEqual([
      ["Gianni", 2, 2400],
      ["Marc", 1, 1600],
    ]);
  });
});
