import { describe, expect, it } from "vitest";
import { etatRoster, rangerRoster, texteAlfred } from "./equipe";

describe("Alfred", () => {
  it("dit où en est Alfred", () => {
    expect(texteAlfred({ enLigne: true, jamais: false, passage: "point du soir", passageLe: "17 h 02" })).toBe("Point du soir à 17 h 02");
    expect(texteAlfred({ enLigne: false, jamais: false, passage: null, passageLe: null })).toContain("Hors ligne");
  });
});

describe("roster", () => {
  const base = { inactif: false, attend: false, alertes: [], enCours: 2, prochainPoint: null };
  const silence = { kind: "silence" as const, label: "Aucun échange noté depuis 40 j", level: "warn" as const };
  const baisse = { kind: "sousperf" as const, label: "2 contenus sur 8 prévus", level: "danger" as const };
  it("écrit la première raison, la plus grave", () => {
    expect(etatRoster({ ...base, alertes: [silence, baisse] })).toMatchObject({ groupe: "suivre", texte: "2 contenus sur 8 prévus", plus: 1, rang: 1 });
    expect(etatRoster({ ...base, attend: true, alertes: [silence] })).toMatchObject({ texte: "Attend ta réponse", plus: 1, rang: 0 });
  });
  it("sinon dit ce qui est en cours", () => {
    expect(etatRoster(base)).toMatchObject({ groupe: "bien", texte: "2 collabs en cours", alerte: false });
    expect(etatRoster({ ...base, enCours: 0 }).texte).toBe("Pas de collab en cours");
    expect(etatRoster({ ...base, inactif: true, alertes: [silence] }).groupe).toBe("inactif");
  });
  it("range : à suivre d'abord, sans groupe vide", () => {
    const etats = new Map([["a", etatRoster(base)], ["b", etatRoster({ ...base, alertes: [silence] })], ["c", etatRoster({ ...base, attend: true })]]);
    expect(rangerRoster([{ name: "A" }, { name: "B" }, { name: "C" }], etats).map((g) => [g.groupe, g.lignes.map((l) => l.name)])).toEqual([["suivre", ["C", "B"]], ["bien", ["A"]]]);
  });
});
