import { describe, expect, it } from "vitest";
import { jourParis, lundiDuPoint, plusJours, pointLundi, pointLundiTexte } from "./pointLundi.ts";

// 14/12/2026 est un lundi.
const LUNDI_MATIN = Date.parse("2026-12-14T08:00:00Z");
const JEUDI = Date.parse("2026-12-17T15:00:00Z");

describe("le lundi du point", () => {
  it("aujourd'hui si on est lundi, sinon le lundi qui vient (heure de Paris)", () => {
    expect(lundiDuPoint(LUNDI_MATIN)).toBe("2026-12-14");
    expect(lundiDuPoint(JEUDI)).toBe("2026-12-21");
    // Dimanche 23 h 30 à Paris : encore dimanche, le point est le lendemain.
    expect(lundiDuPoint(Date.parse("2026-12-20T22:30:00Z"))).toBe("2026-12-21");
    // Lundi 0 h 30 à Paris (dimanche 23 h 30 UTC) : c'est déjà lundi.
    expect(lundiDuPoint(Date.parse("2026-12-20T23:30:00Z"))).toBe("2026-12-21");
    expect(jourParis(Date.parse("2026-12-20T23:30:00Z"))).toEqual({ jour: "2026-12-21", rang: 1 });
    expect(plusJours("2026-12-28", 7)).toBe("2027-01-04");
  });
});

describe("à se dire", () => {
  const st = {
    prospectRelais: {
      p1: { at: "2026-12-11T09:00:00Z", note: "ancienne note", brand: "Marque A", par: "Gianni", budget: "3 000 € HT", decideur: "Camille" },
      p2: { at: "2026-12-10T09:00:00Z", note: "déjà signée", brand: "Marque B", par: "Gianni" },
      p3: { at: "2026-11-02T09:00:00Z", note: "relais d'avant, sans marque" },
    },
    prospectIssue: {
      p2: { resultat: "signe", at: "2026-12-12T09:00:00Z", brand: "Marque B", par: "Marc" },
      p4: { resultat: "perdu", at: "2026-12-09T09:00:00Z", brand: "Marque C", par: "Marc", detail: "budget gelé" },
      p5: { resultat: "perdu", at: "2026-11-20T09:00:00Z", brand: "Marque D", par: "Marc" },
      p6: { resultat: "perdu", at: "2026-12-08T09:00:00Z", brand: "Marque E" },
    },
    prospectPerte: { p4: "Budget de la marque" },
    commentaires: {
      s1: { cible: "lundi:2026-12-14", texte: "Parler des tarifs de janvier", at: "2026-12-12T10:00:00Z", par: "Gianni" },
      s2: { cible: "lundi:2026-12-07", texte: "Sujet de la semaine d'avant", at: "2026-12-05T10:00:00Z", par: "Marc" },
      s3: { cible: "prospect:p1", texte: "Un commentaire de fiche", at: "2026-12-12T11:00:00Z", par: "Marc" },
    },
  };

  it("à closer, signés et perdus de la semaine, sujets du point", () => {
    const p = pointLundi(st, LUNDI_MATIN);
    expect(p.lundi).toBe("2026-12-14");
    expect(p.depuis).toBe("2026-12-07");
    expect(p.aCloser).toEqual([
      { id: "p1", brand: "Marque A", par: "Gianni", at: "2026-12-11T09:00:00Z", note: "Budget : 3 000 € HT · Décideur : Camille" },
    ]);
    expect(p.signes.map((d) => d.brand)).toEqual(["Marque B"]);
    expect(p.perdus.map((d) => [d.brand, d.raison, d.detail])).toEqual([
      ["Marque C", "Budget de la marque", "budget gelé"],
      ["Marque E", "", ""],
    ]);
    expect(p.sujets.map((c) => c.id)).toEqual(["s1"]);
  });

  it("vide sans données, et le texte pour Alfred", () => {
    const vide = pointLundi(null, JEUDI);
    expect(vide).toMatchObject({ lundi: "2026-12-21", depuis: "2026-12-14", aCloser: [], signes: [], perdus: [], sujets: [] });
    const t = pointLundiTexte(vide);
    expect(t).toContain("## Point du lundi 21/12 : à se dire (depuis le lundi 14/12)");
    expect(t).toContain("titre « Point du lundi »");
    expect(t).toContain("- Aucune.");
    expect(t).toContain("- Aucun pour l'instant.");

    const plein = pointLundiTexte(pointLundi(st, LUNDI_MATIN));
    expect(plein).toContain("- Marque A, passée par Gianni le 11/12 : Budget : 3 000 € HT · Décideur : Camille");
    expect(plein).toContain("- Marque B le 12/12 (Marc)");
    expect(plein).toContain("- Marque C le 09/12 : Budget de la marque (budget gelé), noté par Marc");
    expect(plein).toContain("- Marque E le 08/12 : raison pas notée");
    expect(plein).toContain("- Gianni (12/12) : Parler des tarifs de janvier");
  });
});
