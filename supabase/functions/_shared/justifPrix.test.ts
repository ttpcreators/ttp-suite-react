import { describe, expect, it } from "vitest";
import { justifDevis, justifFormat, justifPack, justifReel, RUBRIQUES, texteJustif, type Justif } from "./justifPrix.ts";
import { COMPO_VIDE, composer, grillePrix, prixPacks, type FormatCompo, type Grille } from "./prixGrille.ts";

const T = Date.parse("2027-01-01T12:00:00Z");
const posts = (n: number) => Array.from({ length: 12 }, (_, i) => ({ at: new Date(T - (10 + i) * 864e5).toISOString(), likes: n, comments: 0 }));
const g = (abonnes: number, x: { likes?: number | null; vues?: number | null; deals?: number[] } = {}) =>
  grillePrix({ abonnes, posts: x.likes === null ? [] : posts(x.likes ?? abonnes * 0.02), vues: x.vues, deals: x.deals, maintenant: T })!;
const plat = (j: Justif) => Object.values(j).flat().join(" ").replace(/\s/g, " ");
const ditAuCreateur = (j: Justif) => [...j.pourquoi, ...j.bas, ...j.haut, ...j.monter].join(" ").replace(/\s/g, " ");
const FORMATS: FormatCompo[] = ["reel", "post", "carrousel", "stories", "ugc"];
const toutes = (x: Grille): Justif[] => [...FORMATS.map((f) => justifFormat(x, f)), ...prixPacks(x).map((p) => justifPack(x, p)), justifDevis(x, composer(x, { reel: 1 }), { reel: 1 })];
const CAS = [1200, 4208, 7383, 16_518, 23_623, 93_667, 245_202, 900_000].flatMap((n) => [{}, { likes: n * 0.2 }, { likes: 1 }, { likes: null }, { vues: n }, { vues: n * 0.05 }, { deals: [99_000] }, { deals: [60] }].map((x) => g(n, x)));

describe("pourquoi ce prix", () => {
  it("donne toujours une réponse aux deux objections, pour chaque prix et chaque cas", () => {
    for (const x of CAS) for (const j of toutes(x)) for (const k of ["pourquoi", "bas", "haut", "monter"] as const) expect(j[k].length).toBeGreaterThan(0);
  });
  it("ne dit jamais au créateur le plancher, la commission ou la marge, et n'a pas de trou", () => {
    for (const x of CAS) for (const j of toutes(x)) {
      expect(ditAuCreateur(j)).not.toMatch(/plancher|commission|marge|undefined|null|NaN/i);
      expect(plat(j)).not.toMatch(/[—–]/);
    }
  });
  it("explique avec les mêmes chiffres que la grille", () => {
    const fort = g(20_000, { likes: 2000 }), t = plat(justifReel(fort));
    expect(fort.engagement.position).toBe("fort");
    expect(t).toContain("20 000 abonnés");
    expect(t).toContain("620 €");
    expect(t).toContain("10 % d'engagement");
    expect(plat(justifReel(g(20_000, { likes: 1 })))).toContain("on retire 15 %");
  });
  it("le seuil de vues annoncé fait vraiment monter le prix", () => {
    for (const n of [1200, 7383, 23_623, 245_202]) {
      const x = justifReel(g(n)).monter.join(" ").replace(/\s/g, " ");
      const seuil = Number(/habitude ([\d ]+) vues/.exec(x)![1].replace(/ /g, ""));
      expect(g(n, { vues: seuil + 1 }).vues.coef).toBe(1.15);
    }
  });
  it("s'appuie sur les Reels déjà signés, dans les deux sens", () => {
    expect(plat(justifReel(g(10_000, { deals: [900] })))).toContain("on remonte donc ton prix à ce niveau");
    expect(plat(justifReel(g(10_000, { deals: [200] })))).toContain("On te présente donc plus cher qu'avant");
  });
  it("un pack dit l'économie exacte ; un devis dit ses options", () => {
    const x = g(20_000), p = prixPacks(x)[0];
    expect(plat(justifPack(x, p))).toContain(`${p.economie} € de moins`);
    const taux = { rightsPct: 20, paidPct: 30, exclRestrictedPct: 20, exclWidePct: 40, rushPct: 25, rushDays: 5, linkPct: 10 };
    const d = composer(x, { ...COMPO_VIDE, reel: 2 }, { droitsTranches: 0, paidMois: 1, exclusivite: "aucune", exclusiviteMois: 0, urgence: false, lienCode: false }, taux);
    expect(plat(justifDevis(x, d, { reel: 2 }))).toContain("Paid media 1 mois");
  });
  it("le texte d'Alfred garde les rubriques", () => {
    expect(texteJustif("Reel", justifReel(g(20_000)))).toContain(RUBRIQUES[1][1]);
  });
});
