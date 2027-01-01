import { describe, expect, it } from "vitest";
import { nomPersonne, parPersonne, phraseSuivi, type LigneSuivi } from "./suiviLiens";

const l = (o: Partial<LigneSuivi>): LigneSuivi => ({ email: "lea@halto.example", page: "mediakit/lina", premier_envoi: "2027-01-04T08:00:00Z", dernier_envoi: "2027-01-04T08:00:00Z", envois: 1, ouvertures: 0, premiere: null, derniere: null, ...o });
const jour = (v: string) => v.slice(5, 10);

describe("suivi des liens", () => {
  it("dit ce qui s'est passé, même des mois après", () => {
    expect(phraseSuivi(l({}), jour)).toBe("envoyé le 01-04");
    expect(phraseSuivi(l({ ouvertures: 1, derniere: "2027-04-02T10:00:00Z" }), jour)).toBe("ouvert le 04-02");
    expect(phraseSuivi(l({ ouvertures: 3, derniere: "2027-04-02T10:00:00Z" }), jour)).toBe("ouvert 3 fois · 04-02");
    expect(phraseSuivi(l({ dernier_envoi: null, envois: 0 }), jour)).toBe("");
  });
  it("une ligne par personne, la dernière ouverture en haut, sa fiche retrouvée sans tenir compte des majuscules", () => {
    const p = parPersonne([
      l({ email: "b@nori.example", dernier_envoi: "2027-01-05T08:00:00Z" }),
      l({}),
      l({ page: "mediakit/agence", ouvertures: 2, derniere: "2027-01-06T08:00:00Z" }),
    ], [{ id: "1", email: "Lea@Halto.example", brand: "Halto", person: "Léa" }]);
    expect(p.map((x) => [nomPersonne(x), x.ouvertures, x.pages.map((y) => y.page)])).toEqual([["Halto", 2, ["mediakit/agence", "mediakit/lina"]], ["b@nori.example", 0, ["mediakit/lina"]]]);
    expect(p[0].envoye).toBe("2027-01-04T08:00:00Z");
  });
});
