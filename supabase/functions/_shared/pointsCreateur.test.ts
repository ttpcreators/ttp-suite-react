import { describe, expect, it } from "vitest";
import { pointsDuCreateur, type Donnees } from "./pointsCreateur.ts";

const jour = "2027-01-01";
const ig = { ok: `${jour}T05:00:00Z`, followers: 20_000, history: [{ d: "2026-10-13", f: 18_000 }, { d: "2026-12-30", f: 19_990 }], vues: { mediane: 60_000, reels: 10, proches: 9, le: jour } };
const d = (x: Partial<Donnees> = {}): Donnees => ({ jour, ig, prixReel: 700, ...x });
const tous = (x: Donnees) => { const r = pointsDuCreateur(x); return [...r.montres, ...r.reserve].map((p) => `${p.chiffre} ${p.texte}`.replace(/\s/g, " ")); };

describe("le public du media kit", () => {
  const depot = (j: string) => `https://exemple.co/avatars/x/stat-0-${Date.parse(`${j}T10:00:00Z`)}.jpg`;
  const kit = (shots: string[]) => ({ audience: { age: [{ label: "18-24", pct: "44,7" }, { label: "25 - 34 ", pct: "36,1" }], pays: [{ name: "France ", pct: "71,5" }], gender: { femmes: "79,7", hommes: "20,3" } }, platforms: [{ key: "instagram", avgViews: "999000" }], statsShots: shots });
  it("sert 90 jours après le dépôt de la capture, jamais sans capture", () => {
    expect(tous(d({ mediakit: kit([depot("2026-09-01"), depot("2026-11-02")]) }))).toEqual(expect.arrayContaining(["80 % ont entre 18 et 34 ans dans son public", "79 % de femmes dans son public", "71 % en France dans son public"]));
    for (const s of [[], [depot("2026-09-20")], [depot("2027-02-01")], ["photo.jpg"]]) expect(tous(d({ mediakit: kit(s) })).join()).not.toContain("dans son public");
  });
  it("ne prend jamais ses vues", () => {
    expect(tous(d({ mediakit: kit([depot("2026-12-20")]) })).join()).not.toContain("999");
  });
});

describe("points forts d'un créateur", () => {
  it("part de la relève du jour et dit depuis quand il grandit", () => {
    expect(tous(d())).toEqual(expect.arrayContaining(["11,67 € pour 1 000 vues une estimation, à partir de ses vues habituelles", "60 000 vues par Reel d'habitude, plus que son nombre d'abonnés", "+ 11 % d'abonnés depuis le 13 octobre 2026"]));
  });
  it("prend la capture la plus récente quand l'app n'a pas relevé les vues", () => {
    const sans = { ...ig, vues: undefined };
    const releves = [{ reseau: "instagram", chiffre: "vues_habituelles", valeur: "30000", releve_le: "2026-12-20" }, { reseau: "instagram", chiffre: "vues_habituelles", valeur: 90_000, releve_le: "2026-11-01" }];
    expect(tous(d({ ig: sans, releves })).join()).toContain("23,33 €");
    expect(tous(d({ ig: sans, releves: [releves[1]] })).join()).not.toContain("1 000 vues"); // trop vieille
    expect(tous(d({ ig: sans, releves: [{ ...releves[0], chiffre: "vues" }] })).join()).not.toContain("1 000 vues"); // un total n'est pas une moyenne
  });
  it("lit le public d'une capture, jamais des valeurs impossibles", () => {
    const detail = { ages: [{ nom: "18-24", pct: "35,2" }, { nom: "25-34", pct: 42.2 }, { nom: "35-44", pct: 420 }], villes: [{ nom: "Marseille", pct: "17,2 %" }], femmes: "72,8" };
    expect(tous(d({ releves: [{ reseau: "instagram", chiffre: "public", valeur: null, detail, releve_le: "2026-12-20" }] }))).toEqual(expect.arrayContaining(["77 % ont entre 18 et 34 ans dans son public", "72 % de femmes dans son public"]));
  });
  it("ne donne rien quand rien n'est prouvé", () => {
    for (const x of [null, {}, { followers: 20_000 }, { ...ig, ok: "2026-11-01", vues: { mediane: 60_000, le: "2026-11-01" } }]) expect(tous(d({ ig: x }))).toEqual([]);
  });
});
