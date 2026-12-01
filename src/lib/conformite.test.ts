import { describe, expect, it } from "vitest";
import { conformiteEtat, sponsosRapproches } from "./conformite";

describe("conformité loi influence", () => {
  it("compte les points cochés, contrat bloquant au-delà de 1 000 € HT", () => {
    expect(conformiteEtat({ mention: true }, 1500)).toEqual({ faits: 1, total: 5, bloquant: "Contrat écrit obligatoire (plus de 1000 € HT)" });
    expect(conformiteEtat({ contrat: true }, 1500).bloquant).toBeNull();
    expect(conformiteEtat(null, 800).bloquant).toBeNull();
  });
});

describe("sponsos rapprochés", () => {
  it("même créateur, deux marques à moins de 2 jours, à venir seulement", () => {
    const r = sponsosRapproches(
      [
        { id: "1", brand: "Nike", creator: "Léa", due: "2026-12-10" },
        { id: "2", brand: "Adidas", creator: "léa ", due: "2026-12-11" },
        { id: "3", brand: "Puma", creator: "Léa", due: "2026-12-20" },
        { id: "4", brand: "Nike", creator: "Tom", due: "2026-12-10" },
        { id: "5", brand: "Asics", creator: "Tom", due: "2026-11-10" },
        { id: "6", brand: "Nike", creator: "Zoé", due: "2026-12-10" },
        { id: "7", brand: "nike", creator: "Zoé", due: "2026-12-10" },
      ],
      "2026-12-01",
    );
    expect(r).toEqual([{ creator: "léa", brands: ["Nike", "Adidas"], days: ["2026-12-10", "2026-12-11"] }]);
  });
});
