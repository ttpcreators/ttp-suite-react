import { describe, expect, it } from "vitest";
import { brouillonsOublies, collabsSansFacture, texteArgent } from "./argentSuivi.ts";

const NOW = Date.parse("2026-12-01T10:00:00Z");

describe("collabsSansFacture", () => {
  it("publiée sans facture : oui ; reliée ou même marque et créateur : non ; perdue ou pas publiée : non", () => {
    const collabs = [
      { id: "c1", brand: "Nova", creator: "zoé test", step: 6, updated_at: "2026-11-25T10:00:00Z" },
      { id: "c2", brand: "Fitaya", creator: "léo test", step: 7 },
      { id: "c3", brand: "Opera", creator: "zoé test", step: 9 },
      { id: "c4", brand: "Glash", creator: "léo test", step: 4 },
      { id: "c5", brand: "Cuure", creator: "léo test", step: 6, status: "perdue" },
    ];
    const factures = [{ collab_id: "c2", status: "attente" }, { party: "OPERA SAS", creator: "Zoé Test", status: "payee" }];
    const r = collabsSansFacture(collabs, factures, NOW);
    expect(r.map((x) => x.collab.id)).toEqual(["c1"]);
    expect(r[0].jours).toBe(6);
  });
  it("une facture annulée ne compte pas", () => {
    expect(collabsSansFacture([{ id: "c1", brand: "Nova", creator: "x", step: 6 }], [{ collab_id: "c1", status: "annulee" }], NOW)).toHaveLength(1);
  });
});

describe("brouillonsOublies et texte", () => {
  it("brouillon de plus de 2 jours, et une page sans plafond", () => {
    const b = brouillonsOublies([{ ref: "", party: "Nova", status: "brouillon", created_at: "2026-11-25T10:00:00Z" }, { status: "brouillon", created_at: "2026-11-30T10:00:00Z" }], NOW);
    expect(b).toHaveLength(1);
    const t = texteArgent({ sansFacture: [], brouillons: b, retard: "", reversements: "" });
    expect(t).toContain("sans numéro · Nova");
    expect(t).toContain("Factures en retard\nAucune.");
  });
});
