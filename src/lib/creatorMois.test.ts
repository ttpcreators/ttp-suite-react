import { describe, expect, it } from "vitest";
import { ceMois } from "./creatorMois";
import type { OwedLine } from "./creatorOwed";

const l = (key: string, status: OwedLine["status"], amount: number, date: string | null): OwedLine => ({ key, collabId: null, brand: key, amount, status, date });

describe("ceMois (Gains, ce mois-ci)", () => {
  it("compte le versement qui arrive, les échéances du mois (et en retard), et ce qui est déjà versé ce mois", () => {
    const m = ceMois(
      [
        l("A", "arrive", 300, "2026-11-20"),
        l("B", "marque", 200, "2026-12-15"),
        l("C", "marque", 100, "2026-11-30"), // en retard : compte
        l("D", "marque", 500, "2027-01-10"), // mois prochain : ne compte pas
        l("E", "marque", 80, null), // échéance inconnue : on ne promet rien
        l("F", "verse", 150, "2026-12-02"),
        l("G", "verse", 999, "2026-11-28"),
      ],
      "2026-12-05",
    );
    expect(m).toMatchObject({ mois: "2026-12", arrive: 300, marques: 300, verse: 150, total: 600 });
    expect(m.lignes.map((x) => x.key)).toEqual(["A", "C", "B"]);
  });

  it("rien à afficher sans lignes", () => {
    expect(ceMois(null, "2026-12-05")).toMatchObject({ total: 0, verse: 0, lignes: [] });
  });
});
