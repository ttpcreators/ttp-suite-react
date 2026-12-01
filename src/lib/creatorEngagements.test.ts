import { describe, expect, it } from "vitest";
import { engagementsEnCours } from "./creatorEngagements";

describe("engagementsEnCours (Collabs)", () => {
  const today = "2026-12-05";
  it("garde les exclusivités et droits en cours, exclusivités d'abord, fin la plus proche d'abord", () => {
    const r = engagementsEnCours(
      {
        exclusivites: [
          { id: "e1", brand: "Marque A", scope: "Beauté", competitors: ["Concurrent 1", "", null], start: "2026-11-01", end: "2027-01-15" },
          { id: "e2", brand: "Marque B", end: "2026-11-30" }, // finie
          { id: "e3", brand: "Marque C", start: "2027-01-01", end: null }, // pas commencée
        ],
        droits: [
          { id: "d1", brand: "Marque D", type: "publicité", start: "2026-12-01", end: "2027-03-01", content: "Reel du 1er déc." },
          { id: "d2", brand: "Marque E", type: "organique", end: "2026-12-20" },
          { id: "d3", brand: "", end: "2027-01-01" }, // sans marque
        ],
      },
      today,
    );
    expect(r.map((x) => x.id)).toEqual(["e1", "d2", "d1"]);
    expect(r[0]).toMatchObject({ kind: "exclu", avoid: ["Concurrent 1"], scope: "Beauté", end: "2027-01-15" });
  });

  it("rien quand il n'y a rien", () => {
    expect(engagementsEnCours({}, today)).toEqual([]);
  });
});
