import { describe, expect, it } from "vitest";
import { designeCreateur, nomDuRoster, nomProvisoire } from "./nomRoster.ts";

const ROSTER = ["Léna Exemple", "Zoé Fictive", "Lina Exemple", "Hugo"];

describe("nomProvisoire", () => {
  it("reconnaît les noms en attente", () => {
    for (const n of ["À choisir (sélection de Marc)", "a definir", "À confirmer", "TBD", "?", "—", "inconnu", "créateur", "XXX"]) expect(nomProvisoire(n)).toBe(true);
  });
  it("laisse les vrais noms et le vide", () => {
    for (const n of ["Léna Exemple", "Hugo", "", null, "Aurore"]) expect(nomProvisoire(n)).toBe(false);
  });
});

describe("nomDuRoster", () => {
  it("vide : pas de créateur", () => expect(nomDuRoster("  ", ROSTER)).toBeNull());
  it("même nom sans casse ni accents", () => expect(nomDuRoster("lena exemple", ROSTER)).toEqual({ nom: "Léna Exemple" }));
  it("le seul nom qui contient les mots tapés", () => expect(nomDuRoster("zoe", ROSTER)).toEqual({ nom: "Zoé Fictive" }));
  it("plusieurs : erreur", () => expect(nomDuRoster("Exemple", ROSTER)).toHaveProperty("erreur"));
  it("provisoire : erreur", () => expect(nomDuRoster("À choisir (sélection de Marc)", ROSTER)).toHaveProperty("erreur"));
  it("inconnu : erreur", () => expect(nomDuRoster("Personne Inconnue", ROSTER)).toHaveProperty("erreur"));
  it("un « à » seul ne trouve rien", () => expect(nomDuRoster("à", ROSTER)).toHaveProperty("erreur"));
});

describe("designeCreateur", () => {
  it("même nom ou prénom", () => {
    expect(designeCreateur("Léna", "Léna Exemple")).toBe(true);
    expect(designeCreateur("lena exemple", "Léna Exemple")).toBe(true);
  });
  it("un autre créateur", () => expect(designeCreateur("Lina", "Léna Exemple")).toBe(false));
  it("jamais une fiche provisoire ni un « à »", () => {
    expect(designeCreateur("à", "À définir")).toBe(false);
    expect(designeCreateur("À définir", "À définir")).toBe(false);
    expect(designeCreateur("Léna", "")).toBe(false);
  });
});
