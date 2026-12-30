import { describe, expect, it } from "vitest";
import { VITRES_VERRE } from "./fondVerre";
import { COULEURS, contraste, degrade, estPerso, lireCouleur, pourBlanc, teintes, type ThemeCouleur } from "./couleurPrincipale";

const THEMES: ThemeCouleur[] = ["studio", "noir", "verre"];
/** Le fond le moins favorable à un lien, et la carte qui porte un bouton. */
const FOND = { studio: ["#f2f2f7", "#ffffff"], noir: ["#232326", "#18181b"], verre: ["#3a3d40", "#25282b"] };

describe("couleur principale", () => {
  it("garde le bleu de la feuille de style quand rien n'est choisi", () => {
    for (const t of THEMES) expect(teintes("", t)).toBeNull();
  });

  it("ignore un choix abîmé ou l'ancien dégradé", () => {
    expect(lireCouleur("#EC4899,#8b5cf6")).toBe("");
    expect(lireCouleur("rouge")).toBe("");
    expect(lireCouleur("#fff")).toBe("");
    expect(lireCouleur(null)).toBe("");
    expect(lireCouleur(" #FF9500 ")).toBe("#ff9500");
    expect(lireCouleur("bordeaux")).toBe("bordeaux");
    expect(estPerso("#ff9500")).toBe(true);
    expect(estPerso("bordeaux")).toBe(false);
  });

  it("reste lisible avec n'importe quelle couleur, dans les trois thèmes", () => {
    const essais = COULEURS.map((c) => c.id);
    for (const r of [0, 85, 170, 255]) for (const v of [0, 85, 170, 255]) for (const b of [0, 85, 170, 255]) essais.push("#" + [r, v, b].map((n) => n.toString(16).padStart(2, "0")).join(""));
    for (const theme of THEMES) {
      for (const choix of essais) {
        const t = teintes(choix, theme)!;
        const [lien, carte] = FOND[theme];
        expect(contraste(t.sur, t.fond), `texte du bouton, ${choix}, ${theme}`).toBeGreaterThanOrEqual(4.5);
        expect(contraste(t.texte, lien), `lien, ${choix}, ${theme}`).toBeGreaterThanOrEqual(4.5);
        expect(contraste(t.fond, carte), `bouton sur sa carte, ${choix}, ${theme}`).toBeGreaterThanOrEqual(1.7);
      }
    }
  });

  it("se lit aussi à travers le Verre le plus clair qu'une photo puisse donner", () => {
    // fondVerre.ts assombrit la photo jusqu'à 4,7 de contraste sous le texte le plus faible : le fond pris
    // ici pour les liens doit rester plus clair que cette limite.
    const hex = (c: readonly number[]) => "#" + c.map((n) => n.toString(16).padStart(2, "0")).join("");
    const contrastes = Object.values(VITRES_VERRE[0].textes).map((c) => contraste(hex(c), FOND.verre[0]));
    expect(Math.min(...contrastes)).toBeLessThanOrEqual(4.7);
  });

  it("ne touche pas une couleur qui convient déjà", () => {
    expect(teintes("#7d1128", "studio")).toEqual({ fond: "#7d1128", sur: "#ffffff", texte: "#7d1128" });
  });

  it("écrit en foncé sur une couleur claire", () => {
    expect(teintes("#ffcc00", "noir")).toMatchObject({ fond: "#ffcc00", sur: "#111113" });
  });

  it("la jauge va toujours de l'ombre à la lumière, et son bord se voit sur les traits éteints", () => {
    const ETEINT = { studio: "#e8e8e8", noir: "#303033", verre: "#3f4245" };
    for (const theme of THEMES) {
      for (const choix of [...COULEURS.map((c) => c.id), "#0071e3", "#0a84ff", "#ffd60a", "#ff3b30", "#00c7be", "#ffffff", "#000000"]) {
        const [ombre, milieu, lumiere] = degrade(teintes(choix, theme)!.fond, theme);
        const clarte = (c: string) => contraste(c, "#000000");
        for (const c of [ombre, milieu, lumiere]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
        expect(clarte(ombre), `ombre, ${choix}, ${theme}`).toBeLessThanOrEqual(clarte(milieu) + 0.01);
        expect(clarte(lumiere), `lumière, ${choix}, ${theme}`).toBeGreaterThanOrEqual(clarte(milieu) - 0.01);
        expect(contraste(lumiere, ETEINT[theme]), `bord allumé, ${choix}, ${theme}`).toBeGreaterThanOrEqual(1.35);
      }
    }
  });

  it("donne à la barre d'iOS une pastille qui porte un texte blanc", () => {
    for (const c of ["#ffcc00", "#ffffff", "#30c55a", "#0a84ff"]) expect(contraste(pourBlanc(c), "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });
});
