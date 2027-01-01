import { describe, expect, it } from "vitest";
import { pointsForts, type EntreePoints } from "./pointsForts.ts";

const jour = "2027-01-01";
const releve = { source: "releve", date: jour } as const;
const base: EntreePoints = {
  jour, prixReel: 4000, abonnesCitables: true,
  abonnes: { n: 200_000, ...releve },
  abonnesAvant: { n: 180_000, source: "releve", date: "2026-10-03" },
  vues: { mediane: 320_000, reels: 12, proches: 11, ...releve },
  public: { ages: [{ nom: "18-24 ans", pct: 9.5 }, { nom: "25-34", pct: 40.1 }, { nom: "35 - 44", pct: 28.3 }], villes: [{ nom: "Paris", pct: 22.8 }], femmes: 79.7, hommes: 20.3, source: "capture", date: "2026-12-10" },
};
const cles = (e: EntreePoints) => pointsForts(e).montres.map((p) => p.cle);
const tous = (e: EntreePoints) => { const r = pointsForts(e); return [...r.montres, ...r.reserve]; };

describe("points forts", () => {
  it("montre trois points au plus, du plus fort au moins fort, chacun avec source et date", () => {
    const r = pointsForts(base);
    expect(r.montres).toHaveLength(3);
    expect(r.montres[0]).toMatchObject({ cle: "croissance", texte: "depuis le 3 octobre 2026", source: "relevé Instagram", date: jour });
    expect(r.montres.every((p) => p.source && p.date)).toBe(true);
    expect(tous(base).find((p) => p.cle === "cpm")!.chiffre).toBe("12,50\u00a0€ pour 1\u00a0000 vues");
  });
  it("masque un CPM élevé et dit pourquoi à l'équipe", () => {
    const r = pointsForts({ ...base, vues: { mediane: 50_000, reels: 12, proches: 11, ...releve } });
    expect([...r.montres, ...r.reserve].some((p) => p.cle === "cpm")).toBe(false);
    expect(r.masques.find((m) => m.cle === "cpm")!.raison).toContain("80,00 €");
  });
  it("n'affiche jamais un chiffre sans preuve, trop vieux ou daté dans le futur", () => {
    for (const date of ["2026-12-20", "2027-02-01", "hier"]) expect(tous({ ...base, vues: { mediane: 320_000, source: "releve", date } }).some((p) => ["cpm", "portee"].includes(p.cle))).toBe(false);
    expect(tous({ ...base, vues: null }).some((p) => p.cle === "cpm")).toBe(false);
    expect(tous({ ...base, public: { ...base.public!, date: "2026-10-01" } }).some((p) => ["ages", "genre", "ville"].includes(p.cle))).toBe(false);
  });
  it("accepte une capture 30 jours pour les vues", () => {
    expect(tous({ ...base, vues: { mediane: 320_000, source: "capture", date: "2026-12-05" } }).find((p) => p.cle === "cpm")!.source).toBe("statistiques de son compte");
    expect(tous({ ...base, vues: { mediane: 320_000, source: "capture", date: "2026-11-20" } }).some((p) => p.cle === "cpm")).toBe(false);
  });
  it("ne cite pas les abonnés d'un créateur dont c'est la règle", () => {
    const p = tous({ ...base, abonnesCitables: false }).map((x) => `${x.chiffre} ${x.texte}`).join(" ");
    expect(p).not.toContain("200");
  });
  it("arrondit toujours vers le bas, jamais à l'avantage du créateur", () => {
    const e = { ...base, abonnesAvant: null, vues: null };
    expect(tous(e).map((p) => p.chiffre)).toEqual(expect.arrayContaining(["68\u00a0% ont entre 25 et 44 ans", "79\u00a0% de femmes", "22\u00a0% à Paris"]));
  });
  it("suit la cible de la marque", () => {
    const r = pointsForts({ ...base, cible: { ages: ["18-24"], genre: "hommes" } });
    expect(r.masques.map((m) => m.cle)).toEqual(expect.arrayContaining(["ages", "genre"]));
  });
  it("ne montre pas l'âge et le genre ensemble", () => {
    const m = cles({ ...base, vues: null, abonnesAvant: null });
    expect(m.filter((c) => c === "ages" || c === "genre")).toHaveLength(1);
  });
});
