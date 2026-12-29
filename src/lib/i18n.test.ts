// @isole : ce test vérifie le premier chargement des textes anglais, il lui faut un module neuf (vite.config.ts).
import { describe, expect, it } from "vitest";
import { enDict, loadLang, translate } from "./i18n";
import { EN } from "./i18n/en";

describe("traduction de l'espace créateur", () => {
  it("français par défaut, anglais si traduit, sinon repli sur le français", () => {
    expect(translate("fr", "Bonjour {name}", { name: "Léa" })).toBe("Bonjour Léa");
    expect(translate("en", "texte jamais traduit")).toBe("texte jamais traduit");
  });

  it("un nom hérité d'objet (constructor…) n'est ni une traduction ni une variable", () => {
    expect(translate("en", "constructor")).toBe("constructor");
    expect(translate("fr", "{toString} et {name}", { name: "Léa" })).toBe("{toString} et Léa");
  });

  it("chaque traduction garde exactement les mêmes variables {…}", () => {
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
    const bad = Object.entries(EN).filter(([fr, en]) => vars(fr) !== vars(en) || !en.trim());
    expect(bad).toEqual([]);
  });

  it("aucun texte passé par t() ne reste sans anglais", () => {
    const fichiers = import.meta.glob<string>(["../**/*.{ts,tsx}", "!../**/*.test.*", "!./i18n/**", "!./i18n.tsx", "!./demo/**"], { query: "?raw", import: "default", eager: true });
    const lire = (s: string) => JSON.parse(`"${s}"`) as string;
    const oublis = Object.entries(fichiers).flatMap(([f, s]) => {
      if (!/useT\b|translate\b/.test(s)) return [];
      return [...s.matchAll(/\bt\(\s*"((?:[^"\\\n]|\\.)*)"/g)].map((m) => lire(m[1])).filter((k) => !Object.hasOwn(EN, k) && !/^(Instagram|TikTok|YouTube)$/.test(k)).map((k) => `${f} : ${k}`);
    });
    expect(oublis).toEqual([]);
  });

  it("les textes anglais ne sont chargés qu'à la demande, puis servis", async () => {
    const [fr, en] = Object.entries(EN).find(([f, e]) => f !== e && !/\{/.test(f))!;
    expect(enDict()).toBeNull();
    expect(translate("en", fr)).toBe(fr);
    await loadLang("fr");
    expect(enDict()).toBeNull();
    await loadLang("en");
    expect(enDict()).not.toBeNull();
    expect(translate("en", fr)).toBe(en);
    expect(translate("fr", fr)).toBe(fr);
  });
});
