import { describe, expect, it } from "vitest";
import { dealsDepuis, formatDe, prixConseille, textePrix } from "./prixConseil.ts";

describe("le prix conseillé", () => {
  it("reconnaît un seul format", () => {
    expect(formatDe("1 Reel Instagram")).toBe("reel");
    expect(formatDe("3 stories")).toBe("story");
    expect(formatDe("1 reel + 3 stories")).toBeNull();
  });
  it("donne la fourchette des vrais deals", () => {
    const deals = dealsDepuis(
      [
        { brand: "Marque A", cachet: "1 000 €", deliverables: "1 reel", updated_at: "2026-10-01" },
        { brand: "Marque B", cachet: 1200, deliverables: "1 Reel", updated_at: "2026-11-01" },
        { brand: "Marque C", cachet: 300, deliverables: "2 stories", updated_at: "2026-11-05" },
      ],
      [{ marque: "Marque D", prix_obtenu: 1400, livrables: "1 reel", issue: "signé", maj_le: "2026-11-20" }],
    );
    const r = prixConseille(deals, "reel");
    expect(r).toMatchObject({ n: 3, min: 1000, mediane: 1200, max: 1400 });
    expect(r?.derniers[0].marque).toBe("Marque D");
    expect(textePrix("Zoé Test", "reel", r)).toContain("médiane");
    expect(textePrix("Zoé Test", "ugc", prixConseille(deals, "ugc"))).toContain("Aucun deal");
  });
});
