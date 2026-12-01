import { describe, expect, it } from "vitest";
import { bilanPerdus, rentabilite } from "./pilotage";

describe("pilotage", () => {
  it("rentabilité sur 12 mois, factures payées seulement", () => {
    const r = rentabilite(
      [
        { id: "1", party: "Nike × Léa", creator: "Léa", amount: "1000", status: "payee", paid_at: "2026-11-10T10:00:00Z" },
        { id: "2", party: "Adidas × Léa", creator: "Léa", amount: "500", status: "payee", paid_at: "2026-10-10T10:00:00Z" },
        { id: "3", party: "Nike × Tom", creator: "Tom", amount: "2000", status: "payee", paid_at: "2026-09-10T10:00:00Z" },
        { id: "4", party: "Puma × Tom", creator: "Tom", amount: "9000", status: "attente", date: "2026-11-10" },
        { id: "5", party: "Asics × Tom", creator: "Tom", amount: "9000", status: "payee", paid_at: "2025-01-10T10:00:00Z" },
      ],
      {},
      (c) => (c === "Tom" ? 30 : 20),
      "2026-12-01",
    );
    expect(r.createurs.map((c) => [c.name, c.commission])).toEqual([
      ["Tom", 600],
      ["Léa", 300],
    ]);
    expect(r.marques.map((m) => [m.brand, m.ht])).toEqual([
      ["Nike", 3000],
      ["Adidas", 500],
    ]);
    expect(r).toMatchObject({ totalHt: 3500, totalCommission: 900 });
  });

  it("deals perdus par raison", () => {
    const b = bilanPerdus(
      [
        { id: "a", brand: "A", value: "1 000 €", stage: "Perdu" },
        { id: "b", brand: "B", value: "500", stage: "perdu" },
        { id: "c", brand: "C", value: "800", stage: "Perdu" },
        { id: "d", brand: "D", value: "800", stage: "Contact" },
      ],
      { a: "Prix", b: "Prix" },
    );
    expect(b).toEqual({ total: 3, sansRaison: 1, parRaison: [{ raison: "Prix", n: 2, valeur: 1500 }] });
  });
});
