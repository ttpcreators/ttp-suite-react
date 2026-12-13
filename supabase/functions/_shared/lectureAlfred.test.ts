import { describe, expect, it } from "vitest";
import { nomsApproches, pageDe, procheDuNom, texteCollabBlob, textePerteRelais, texteRelances, texteSuiviEditorial } from "./lectureAlfred.ts";

describe("texteCollabBlob", () => {
  it("apporteur, origine et conformité lus par id", () => {
    const st = {
      collabApporteur: { c1: "gianni" },
      collabDealOrigin: { c1: "talent" },
      collabConformite: { c1: { contrat: true, mention: true, produits: true } },
    };
    expect(texteCollabBlob("c1", st)).toBe(" · apporteur Gianni · origine : initié par le talent · conformité 3/5 (manque : retouche signalée, mineur vérifié)");
  });
  it("rien de noté : vide ; valeurs inconnues écartées", () => {
    expect(texteCollabBlob("c2", {})).toBe("");
    expect(texteCollabBlob("c1", { collabApporteur: { c1: "inconnu" }, collabDealOrigin: { c1: 3 } })).toBe("");
  });
  it("conformité complète", () => {
    const tout = { contrat: true, mention: true, produits: true, retouche: true, mineur: true };
    expect(texteCollabBlob("c1", { collabConformite: { c1: tout } })).toBe(" · conformité 5/5");
  });
});

describe("textePerteRelais", () => {
  it("raison de la perte et relais", () => {
    const st = { prospectPerte: { p1: "Prix" }, prospectRelais: { p1: { at: "2026-12-03T10:00:00Z", note: "Rappeler la directrice marketing" } } };
    expect(textePerteRelais("p1", st)).toBe(" · suivie par Gianni · raison de la perte : Prix · relais à Marc le 3/12 : Rappeler la directrice marketing");
    expect(textePerteRelais("p2", st)).toBe(" · suivie par Marc");
  });

  it("relais avec ses 4 champs, qui suit, et fin du deal (13/12)", () => {
    const st = {
      prospectSuivi: { p1: "gianni" },
      prospectRelais: { p1: { at: "2026-12-10T09:00:00Z", note: "ancienne note", budget: "3 000 € HT", decideur: "Camille", besoin: "lancement", prochaine: "appel jeudi", par: "Gianni" } },
      prospectIssue: { p1: { resultat: "perdu", at: "2026-12-12T09:00:00Z", brand: "Marque A", par: "Marc", detail: "budget passé sur TikTok" } },
    };
    expect(textePerteRelais("p1", st)).toBe(
      " · suivie par Gianni · relais à Marc le 10/12 par Gianni : Budget : 3 000 € HT · Décideur : Camille · Besoin : lancement · Ensuite : appel jeudi" +
        " · perdue le 12/12 par Marc (budget passé sur TikTok)",
    );
  });
});

describe("texteRelances", () => {
  it("nombre et dernière date", () => {
    expect(texteRelances("f1", { invoiceReminders: { f1: { last: "2026-12-04", count: 2 } } })).toBe(" · relancée 2 fois, dernière le 4/12");
    expect(texteRelances("f2", { invoiceReminders: {} })).toBe("");
    expect(texteRelances("f1", {})).toBe("");
  });
});

describe("pageDe", () => {
  const n = (k: number) => Array.from({ length: k }, (_, i) => i);
  it("tout tient : pas d'en-tête (sortie inchangée)", () => {
    expect(pageDe(n(12), 0, 80)).toEqual({ lignes: n(12), suite: null, entete: "" });
  });
  it("une ligne de plus : la suite", () => {
    const p = pageDe(n(81), 0, 80);
    expect(p.lignes).toHaveLength(80);
    expect(p.suite).toBe(80);
    expect(p.entete).toBe("Lignes 1 à 80 (suite avec depuis = 80)");
  });
  it("dernière page", () => {
    expect(pageDe(n(5), 80, 80).entete).toBe("Lignes 81 à 85 (fin)");
    expect(pageDe([], 160, 80).entete).toBe("Lignes aucune (fin)");
  });
});

describe("nomsApproches", () => {
  const roster = ["Léna Exemple", "Zoé Test", "Léna Autre", "Hugo Fictif"];
  it("accent, faute de frappe, nom complet suivi d'autre chose", () => {
    const ecrits = ["Lena Exemple", "Léna Exempel", "Léna Exemple (UGC)", "léna exemple", "Zoé Test", "", "À choisir"];
    expect([...nomsApproches("Léna Exemple", ecrits, roster)].sort()).toEqual(["Lena Exemple", "Léna Exempel", "Léna Exemple (UGC)"].sort());
  });
  it("le même nom (à la casse près) n'est pas « écrit autrement »", () => {
    expect(nomsApproches("Zoé Test", ["ZOÉ TEST", "zoé test"], roster)).toEqual([]);
  });
  it("prénom seul : seulement s'il ne désigne qu'un créateur", () => {
    expect(nomsApproches("Zoé Test", ["Zoé"], roster)).toEqual(["Zoé"]);
    expect(nomsApproches("Léna Exemple", ["Léna"], roster)).toEqual([]);
  });
  it("le nom exact d'un autre créateur n'est jamais pris", () => {
    expect(nomsApproches("Léna Exemple", ["Léna Autre"], roster)).toEqual([]);
  });
  it("espace en trop : rendu tel qu'écrit pour la relecture en base", () => {
    expect(nomsApproches("Hugo Fictif", ["Hugo Fictif "], roster)).toEqual(["Hugo Fictif "]);
  });
  it("procheDuNom : rien pour une autre personne", () => {
    expect(procheDuNom("Paul Martin", "Hugo Fictif")).toBe(0);
    expect(procheDuNom("Hugo  Fictif", "Hugo Fictif")).toBe(3);
  });
});

describe("texteSuiviEditorial", () => {
  it("rien de noté : vide", () => {
    expect(texteSuiviEditorial(undefined, undefined, undefined)).toEqual([]);
  });
  it("fiche, 2 derniers mois, 3 derniers échanges", () => {
    const l = texteSuiviEditorial(
      { piliers: ["Sport", "Cuisine"], tonalite: "Drôle", plateformes: ["instagram"], objectifs90: "Passer 50 k", cadenceReco: { reels: 8, stories: 20 }, dateEntree: "2026-03-04", conformite: "Mention OK" },
      [
        { month: "2026-09", cadence: { reels: 1 } },
        { month: "2026-11", cadence: { reels: 4, tiktoks: 2 }, erInsta: "4,2 %", faits: "Un Reel à 300 k vues", derive: true, deriveNote: "Trop de pub" },
        { month: "2026-10", cadence: {} },
      ],
      [
        { date: "2026-10-01", type: "appel", resume: "Ancien" },
        { date: "2026-11-20", type: "reunion", resume: "Point du mois", decisions: "Plus de TikTok", prochainPoint: "2026-12-20" },
        { date: "2026-11-02", type: "message", resume: "Relance" },
        { date: "2026-11-10", type: "appel", resume: "Brief" },
      ],
    );
    expect(l[0]).toBe("- Fiche : piliers : Sport, Cuisine · ton : Drôle · plateformes : instagram · cadence conseillée par mois : 8 Reels, 20 stories · entré le 4/03/2026");
    expect(l).toContain("- Objectifs à 90 jours : Passer 50 k");
    expect(l).toContain("- Conformité (interne) : Mention OK");
    expect(l).toContain("- Mois 2026-11 : publié : 4 Reels, 2 TikTok · engagement Instagram 4,2 % · faits : Un Reel à 300 k vues · DÉRIVE éditoriale : Trop de pub");
    expect(l).toContain("- Mois 2026-10 : rien de noté");
    expect(l.join("\n")).not.toContain("2026-09");
    expect(l).toContain("- 20/11 réunion : Point du mois · décisions : Plus de TikTok · prochain point le 20/12");
    expect(l.join("\n")).not.toContain("Ancien");
  });
});
