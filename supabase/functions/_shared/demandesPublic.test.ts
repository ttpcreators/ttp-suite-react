import { describe, expect, it } from "vitest";
import { aDemander, planDemandes, texteDemande, type CreateurPublic } from "./demandesPublic.ts";

const J = "2027-04-01";
const c = (nom: string, jours: number | null): CreateurPublic => ({ nom, public: jours === null ? null : new Date(Date.parse(`${J}T12:00:00Z`) - jours * 864e5).toISOString().slice(0, 10) });
const noms = (l: CreateurPublic[]) => l.map((x) => x.nom);
const T = { id: "t1", descr: "", done: false, done_at: null };

describe("redemander l'âge et les villes du public", () => {
  it("rien avant 80 jours ; ensuite tout le monde à la même date", () => {
    expect(noms(aDemander([c("A", 79), c("B", 65), c("C", 5)], J))).toEqual([]);
    expect(noms(aDemander([c("Muet", null), c("B", 65), c("Vieux", 200)], J))).toEqual(["Muet", "Vieux"]);
    expect(noms(aDemander([c("A", 80), c("B", 65), c("C", 5)], J))).toEqual(["A", "B"]);
    expect(noms(aDemander([c("A", null), c("B", 10)], J))).toEqual(["A"]);
  });
  it("une seule tâche : créée, mise à jour, puis cochée toute seule", () => {
    const p = planDemandes([c("NOVA EXEMPLE", null), c("B", 85)], [], J);
    expect(p).toMatchObject({ action: "creer", due: "2027-04-08" });
    expect(planDemandes([c("A", 3), c("B", 85)], [T], J)).toMatchObject({ action: "modifier", id: "t1" });
    expect(planDemandes([c("B", 85)], [{ ...T, descr: texteDemande([c("B", 85)]) }], J)).toEqual({ action: "rien" });
    expect(planDemandes([c("A", 3), c("B", 2)], [T], J)).toEqual({ action: "cocher", id: "t1" });
  });
  it("cochée par Marc : elle ne revient qu'au bout de trois semaines sans capture", () => {
    const faite = (le: string) => [{ ...T, done: true, done_at: `${le}T09:00:00Z` }];
    expect(planDemandes([c("A", null)], faite("2027-03-20"), J)).toEqual({ action: "rien" });
    expect(planDemandes([c("A", null)], faite("2027-03-01"), J)).toMatchObject({ action: "creer" });
  });
  it("sur un an, au plus cinq demandes quand les captures arrivent", () => {
    let dernier = [0, 20, 45].map((x) => -x), demandes = 0;
    for (let j = 0; j < 365; j++) {
      const jour = new Date(Date.parse(`${J}T12:00:00Z`) + j * 864e5).toISOString().slice(0, 10);
      const l = dernier.map((d, i) => ({ nom: String(i), public: new Date(Date.parse(`${J}T12:00:00Z`) + d * 864e5).toISOString().slice(0, 10) }));
      const qui = aDemander(l, jour);
      if (qui.length) { demandes++; dernier = dernier.map((d, i) => (qui.some((x) => x.nom === String(i)) ? j : d)); }
    }
    expect(demandes).toBeLessThanOrEqual(5);
  });
});
