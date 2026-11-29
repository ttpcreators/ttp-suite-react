import { describe, expect, it } from "vitest";
import { marquesDormantes } from "./marquesDormantes.ts";

const c = (o: Record<string, unknown>) => ({ brand: "Nova", creator: "Léa", step: 11, status: "active", updated_at: "2026-06-10T10:00:00Z", ...o });
const auj = "2026-11-29";

describe("marquesDormantes", () => {
  it("une collab bouclée il y a plus de 4 mois : la marque dort", () => {
    expect(marquesDormantes([c({})], { aujourdhui: auj })).toEqual([{ marque: "Nova", collabs: 1, createurs: ["Léa"], derniere: "2026-06-10", mois: 5, pipeline: "" }]);
  });
  it("trop récente, ou seuil réglable", () => {
    expect(marquesDormantes([c({ updated_at: "2026-09-01" })], { aujourdhui: auj })).toEqual([]);
    expect(marquesDormantes([c({ updated_at: "2026-09-01" })], { aujourdhui: auj, mois: 2 })).toHaveLength(1);
  });
  it("une collab en cours chez la marque : elle ne dort pas", () => {
    expect(marquesDormantes([c({}), c({ step: 3, updated_at: "2026-11-20" })], { aujourdhui: auj })).toEqual([]);
  });
  it("jamais publiée ou perdue : pas une vraie collab", () => {
    expect(marquesDormantes([c({ step: 4, status: "archivee" }), c({ status: "perdue" })], { aujourdhui: auj })).toEqual([]);
  });
  it("négociation ouverte au pipeline ou échange de moins de 30 jours : déjà suivie", () => {
    expect(marquesDormantes([c({})], { aujourdhui: auj, prospects: [{ name: "NOVA", stage: "Discussion" }] })).toEqual([]);
    expect(marquesDormantes([c({})], { aujourdhui: auj, contacts: [{ brand: "Nova", touches: [{ date: "2026-11-15", canal: "email" }] }] })).toEqual([]);
    expect(marquesDormantes([c({})], { aujourdhui: auj, contacts: [{ brand: "Nova", touches: [{ date: "2026-09-15" }] }], prospects: [{ name: "Nova", stage: "Signée" }] })[0].pipeline).toBe("Signée");
  });
  it("regroupe par marque (accents, casse) et classe les plus fidèles d'abord", () => {
    const r = marquesDormantes([c({ brand: "Kora" }), c({ brand: "Nova" }), c({ brand: "nova", creator: "Zélie", updated_at: "2026-05-01" })], { aujourdhui: auj });
    expect(r.map((x) => x.marque)).toEqual(["Nova", "Kora"]);
    expect(r[0]).toMatchObject({ collabs: 2, createurs: ["Léa", "Zélie"], derniere: "2026-06-10" });
  });
});
