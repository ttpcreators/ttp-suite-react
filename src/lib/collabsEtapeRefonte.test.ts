import { describe, expect, it } from "vitest";
import { collabsParEtape, etapeRefonte } from "./collabs";

describe("étapes de la refonte", () => {
  it("range les 11 étapes en 5", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(etapeRefonte)).toEqual([
      "contrat", "brief", "brief", "contenu", "contenu", "publication", "publication", "facture", "facture", "facture", "facture",
    ]);
  });
  it("ne compte que les collabs en cours", () => {
    const n = collabsParEtape([
      { step: 1, status: "active" },
      { step: 4, status: "gagnee" },
      { step: 4, status: "perdue" },
      { step: 11, status: "active" },
      { step: 9, status: "active" },
    ]);
    expect(n).toEqual({ contrat: 1, brief: 0, contenu: 1, publication: 0, facture: 1 });
  });
});
