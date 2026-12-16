import { describe, expect, it } from "vitest";
import { blackFriday, feteDesMeres, paques, prochainTempsFort, tempsFortsDe, tempsFortsOuverts, texteTempsFort } from "./tempsForts.ts";

const noms = (jour: string, avance = 0) => tempsFortsOuverts(jour, avance).map((t) => t.id);

describe("dates calculées", () => {
  it("Pâques, fête des mères (reportée si Pentecôte), Black Friday", () => {
    expect([2025, 2026, 2027].map(paques)).toEqual(["2025-04-20", "2026-04-05", "2027-03-28"]);
    expect([2020, 2025, 2026, 2027].map(feteDesMeres)).toEqual(["2020-06-07", "2025-05-25", "2026-05-31", "2027-05-30"]);
    expect([2026, 2027].map(blackFriday)).toEqual(["2026-11-27", "2027-11-26"]);
  });
});

describe("fenêtres de six à huit semaines", () => {
  it("la liste validée par Marc pour 2027", () => {
    expect(tempsFortsDe(2027).map((t) => [t.id.split(":")[0], t.date, t.du, t.au])).toEqual([
      ["resolutions", "2027-01-01", "2026-11-06", "2026-11-20"],
      ["saint-valentin", "2027-02-14", "2026-12-20", "2027-01-03"],
      ["printemps", "2027-03-20", "2027-01-23", "2027-02-06"],
      ["courses", "2027-04-04", "2027-02-07", "2027-02-25"],
      ["fete-des-meres", "2027-05-30", "2027-04-04", "2027-04-18"],
      ["fete-des-peres", "2027-06-20", "2027-04-25", "2027-05-09"],
      ["ete", "2027-07-03", "2027-05-08", "2027-05-22"],
      ["rentree", "2027-09-02", "2027-07-08", "2027-07-22"],
      ["black-friday", "2027-11-26", "2027-10-01", "2027-10-15"],
      ["noel", "2027-12-01", "2027-10-06", "2027-10-20"],
    ]);
  });
  it("ouverture et fermeture, même à cheval sur deux années", () => {
    expect(noms("2026-12-19")).toEqual([]);
    expect(noms("2026-12-20")).toEqual(["saint-valentin:2027"]);
    expect(noms("2027-01-03")).toEqual(["saint-valentin:2027"]);
    expect(noms("2027-01-04")).toEqual([]);
    expect(noms("2026-12-16", 7)).toEqual(["saint-valentin:2027"]);
    expect(noms("2026-12-12", 7)).toEqual([]);
  });
  it("deux fenêtres ouvertes : celle qui se ferme d'abord en tête", () => {
    expect(noms("2027-10-10")).toEqual(["black-friday:2027", "noel:2027"]);
  });
  it("chaque fenêtre contient au moins un lundi, le jour de la prospection", () => {
    for (const a of [2027, 2028, 2029, 2030]) for (const t of tempsFortsDe(a)) {
      const jours = (Date.parse(t.au) - Date.parse(t.du)) / 86_400_000;
      expect(jours).toBeGreaterThanOrEqual(14);
    }
  });
  it("course sans date relevée : « date à vérifier », jamais une date inventée", () => {
    const c = tempsFortsDe(2028).find((t) => t.id === "courses:2028")!;
    expect(c.date).toBeNull();
    expect(texteTempsFort(c)).toMatch(/date à vérifier/);
  });
});

describe("textes", () => {
  it("phrase et prochain temps fort", () => {
    const t = prochainTempsFort("2026-12-16");
    expect(texteTempsFort(t)).toBe("Saint-Valentin, 14 février (beauté, bijoux, lingerie, couple) : à proposer du 20 décembre au 3 janvier");
    expect(prochainTempsFort("2027-12-31").id).toBe("printemps:2028");
  });
});
