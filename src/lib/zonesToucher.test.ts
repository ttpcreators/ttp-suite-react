import { describe, expect, it } from "vitest";

// La feuille de style est lue sur le disque (Vitest remplace tout import d'un .css par une
// chaîne vide). Le nom du module est assemblé pour que TypeScript ne cherche pas les types
// de Node, absents du projet de l'app.
const { readFileSync } = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync: (fichier: URL, encodage: "utf8") => string };
const lire = (chemin: string) => readFileSync(new URL(chemin, import.meta.url), "utf8");

/*
 * Sur téléphone, une zone invisible (`::after` en `position: absolute`) agrandit les petits boutons
 * sous le doigt. Elle se cale sur le premier élément positionné autour d'elle : si le bouton ne l'est
 * pas lui-même, elle s'échappe et recouvre la page entière. C'est arrivé aux onglets, du 29 au
 * 31/12/2026 : dans le Planning, « Jour », « Semaine » et « Mois » ouvraient tous « Liste », et dans
 * Contrats › Modèles les champs ne se touchaient plus.
 */

/** Coupe une liste de sélecteurs à ses virgules, sauf celles de `:is(…)` et `:not(…)`. */
function selecteurs(liste: string): string[] {
  const out: string[] = [];
  let profondeur = 0;
  let courant = "";
  for (const c of liste) {
    if (c === "(") profondeur++;
    if (c === ")") profondeur--;
    if (c === "," && !profondeur) {
      out.push(courant);
      courant = "";
    } else courant += c;
  }
  return [...out, courant].map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
}

/** Le même bouton, sans les exceptions de ceux qui sont déjà positionnés. */
const bouton = (s: string) => s.replace("::after", "").replace(/:not\(\.(absolute|fixed|sticky)\)/g, "");

const css = lire("../index.css").replace(/\/\*[\s\S]*?\*\//g, "");
const regles = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)]
  .filter((m) => m[1].includes(".ios-ui"))
  .flatMap((m) => selecteurs(m[1]).map((selecteur) => ({ selecteur, corps: m[2] })));

describe("zones de toucher invisibles du téléphone", () => {
  const zones = regles.filter((r) => r.selecteur.endsWith("::after") && /content:\s*""/.test(r.corps) && /position:\s*absolute/.test(r.corps) && /inset:\s*(-\d|0 -)/.test(r.corps));
  const positionnes = new Set(regles.filter((r) => /position:\s*relative/.test(r.corps)).map((r) => bouton(r.selecteur)));

  it("la feuille de style en contient (sinon ce test ne vérifie rien)", () => {
    expect(zones.length).toBeGreaterThanOrEqual(6);
    expect(zones.map((z) => z.selecteur)).toContain('.ios-ui :is(main, .ios-sheet) [role="tab"]::after');
  });

  it("chacune reste accrochée à son bouton, qui est positionné lui aussi", () => {
    // Le « ? » d'aide porte `relative` dans son composant.
    expect(lire("../components/ui/help-tip.tsx")).toContain("help-tip relative");
    const echappees = zones.map((z) => bouton(z.selecteur)).filter((b) => !positionnes.has(b) && b !== ".ios-ui .help-tip");
    expect(echappees).toEqual([]);
  });
});
