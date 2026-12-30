import { describe, expect, it } from "vitest";

// La feuille de style est lue sur le disque : dans les tests, Vitest remplace tout import d'un
// fichier .css par une chaîne vide (même avec ?raw). Le nom du module est assemblé pour que
// TypeScript ne cherche pas les types de Node, absents du projet de l'app.
const { readFileSync } = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync: (fichier: URL, encodage: "utf8") => string };
const css = readFileSync(new URL("../index.css", import.meta.url), "utf8");

/*
 * Le bord fin des cartes en sombre. Jusqu'au 22/12/2026 :
 * - la règle qui donne aux anciennes cartes très arrondies (CardB, EmptyState, les blocs
 *   `rounded-[24px] bg-surface`…) leur arrondi de 20 px et leur trait fin ne valait qu'en clair ;
 * - `--shadow-card` valait « none » en sombre. Or `shadow-card` se combine aux traits et aux
 *   anneaux (`ring-1`, anneau de focus) dans une seule liste d'ombres, et « none » dans une liste
 *   annule toute la déclaration : les onglets et les éléments choisis perdaient leur trait.
 */

/** Chaque valeur donnée à `nom` dans la feuille de style, dans l'ordre. */
function valeurs(nom: string): string[] {
  return [...css.matchAll(new RegExp(`^\\s*${nom}:\\s*([^;]+);`, "gm"))].map((m) => m[1].trim());
}

describe("bord fin des cartes, en clair comme en sombre", () => {
  it("l'ombre des cartes est une vraie ombre dans chaque thème, jamais « none »", () => {
    const ombres = valeurs("--shadow-card").filter((v) => !v.startsWith("var("));
    // Une par thème : clair, sombre, verre ; plus celle de l'app iPhone (cartes à plat : une ombre
    // vide « 0 0 #0000 », qui se combine sans rien annuler, contrairement à « none »).
    expect(ombres).toHaveLength(4);
    for (const v of ombres) {
      expect(v).not.toBe("none");
      expect(v).toMatch(/^-?[\d.]+(px)? -?[\d.]+(px)? /);
    }
  });

  it("la règle des anciennes cartes vaut pour tous les thèmes", () => {
    const debut = css.indexOf(":is(.rounded-\\[20px\\], .rounded-\\[22px\\], .rounded-\\[24px\\], .rounded-\\[26px\\], .rounded-3xl):is(.bg-surface, .bg-card):not(.border) {");
    expect(debut).toBeGreaterThan(-1);
    // Le sélecteur entier, depuis la fin de la règle (ou du commentaire) qui précède.
    const avant = css.slice(0, debut);
    const fin = Math.max(avant.lastIndexOf("}") + 1, avant.lastIndexOf("*/") + 2);
    const selecteur = avant.slice(fin).replace(/\s+/g, " ").trim();
    expect(selecteur).toBe(".shell-panel");
    const corps = css.slice(css.indexOf("{", debut) + 1, css.indexOf("}", debut)).replace(/\s+/g, " ").trim();
    expect(corps).toBe("border-radius: 20px; box-shadow: 0 0 0 1px var(--border), var(--shadow-card);");
  });
});
