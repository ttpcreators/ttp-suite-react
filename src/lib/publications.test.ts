import { describe, expect, it } from "vitest";
import { phraseHabitude, publicationsQuiMarchent, type CompteCreateur } from "./publications";

const maintenant = new Date("2026-12-30T12:00:00Z");
const il_y_a = (j: number) => new Date(maintenant.getTime() - j * 86_400_000).toISOString();
const post = (id: string, jours: number, views: number) => ({ id, url: `https://www.instagram.com/p/${id}/`, at: il_y_a(jours), views, likes: 1, comments: 0, caption: ` Légende \n ${id} ` });
const compte = (id: string, posts: unknown[]): CompteCreateur => ({ id, nom: `Créateur ${id}`, posts: { instagram: posts } });

describe("publications qui marchent", () => {
  it("compare chaque publication à l'habitude du compte : le petit compte qui explose passe devant", () => {
    const l = publicationsQuiMarchent([
      compte("gros", [post("g1", 1, 200_000), post("g2", 5, 100_000), post("g3", 9, 100_000), post("g4", 12, 100_000)]),
      compte("petit", [post("p1", 2, 5_000), post("p2", 6, 1_000), post("p3", 8, 1_000), post("p4", 11, 1_000)]),
    ], maintenant);
    expect(l.map((p) => [p.cle, p.ratio])).toEqual([["instagram:p1", 5], ["instagram:g1", 2]]);
    expect(l[0].texte).toBe("Légende p1");
  });
  it("deux par créateur au plus, un mois quand deux semaines ne suffisent pas", () => {
    const l = publicationsQuiMarchent([compte("a", [post("1", 1, 900), post("2", 2, 800), post("3", 3, 700), post("4", 20, 100), post("5", 21, 100), post("6", 22, 100), post("7", 23, 100)])], maintenant);
    expect(l.map((p) => p.cle)).toEqual(["instagram:1", "instagram:2"]);
    const vieux = publicationsQuiMarchent([compte("b", [post("1", 20, 900), post("2", 21, 100), post("3", 22, 100), post("4", 23, 100)])], maintenant);
    expect(vieux.map((p) => p.cle)).toEqual(["instagram:1"]);
  });
  it("rien d'ordinaire, rien sans assez de recul, jamais une adresse qui n'est pas en https", () => {
    expect(publicationsQuiMarchent([compte("a", [post("1", 1, 110), post("2", 2, 100), post("3", 3, 100), post("4", 4, 100)])], maintenant)).toEqual([]);
    expect(publicationsQuiMarchent([compte("a", [post("1", 1, 900), post("2", 2, 100)])], maintenant)).toEqual([]);
    const piege = { ...post("x", 1, 900), url: "javascript:alert(1)" };
    expect(publicationsQuiMarchent([compte("a", [piege, post("2", 2, 100), post("3", 3, 100), post("4", 4, 100)])], maintenant)).toEqual([]);
    expect(publicationsQuiMarchent([{ id: "a", nom: "A", posts: { tiktok: null } }], maintenant)).toEqual([]);
  });
  it("dit l'écart en mots, sans l'exagérer", () => {
    expect([1.3, 1.9, 2, 4.2, 4.9, 12].map(phraseHabitude)).toEqual(["Mieux que d'habitude", "Mieux que d'habitude", "2 fois plus que d'habitude", "4 fois plus que d'habitude", "4 fois plus que d'habitude", "12 fois plus que d'habitude"]);
  });
});
