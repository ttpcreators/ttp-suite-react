import { describe, expect, it } from "vitest";
import { erreurBase, garderPour, ligneQui, pourDuTitre, resoudrePour, type PersonneMcp } from "../../supabase/functions/_shared/tacheResponsable.ts";

const equipe: PersonneMcp[] = [
  { user_id: "a", nom: "Alex", freelance: false },
  { user_id: "b", nom: "Béa", freelance: false },
  { user_id: "f", nom: "Fanny Test", freelance: true },
];

describe("resoudrePour", () => {
  it("moi, libre, un prénom (sans accent ni majuscule)", () => {
    expect(resoudrePour("moi", equipe, "a")).toEqual({ assignee: "a" });
    expect(resoudrePour("Libre", equipe, "a")).toEqual({ assignee: null });
    expect(resoudrePour("bea", equipe, "a")).toEqual({ assignee: "b" });
    expect(resoudrePour("fanny", equipe, "a")).toEqual({ assignee: "f" });
  });
  it("inconnu : donne les choix", () => {
    const r = resoudrePour("Zoé", equipe, "a");
    expect("erreur" in r && r.erreur).toMatch(/moi, libre, Alex, Béa, Fanny Test/);
  });
});

describe("pourDuTitre", () => {
  it("« Prénom : … » va à ce prénom de l'agence, jamais à une freelance", () => {
    expect(pourDuTitre("Béa : relancer la marque", equipe)).toBe("b");
    expect(pourDuTitre("Fanny Test : relancer", equipe)).toBeNull();
    expect(pourDuTitre("Relancer : la marque", equipe)).toBeNull();
    expect(pourDuTitre("Sans deux-points", equipe)).toBeNull();
  });
});

describe("ligneQui et garderPour", () => {
  const nom = (id: string) => equipe.find((p) => p.user_id === id)?.nom ?? "?";
  it("affiche libre, pour, et de", () => {
    expect(ligneQui({ assignee: null }, nom)).toBe(" · libre");
    expect(ligneQui({ assignee: "b", assigned_by: "a" }, nom)).toBe(" · pour Béa (de Alex)");
    expect(ligneQui({ assignee: "b", assigned_by: "b" }, nom)).toBe(" · pour Béa");
    expect(ligneQui({}, nom)).toBe("");
    expect(ligneQui({ source: "creator", assignee: null }, nom)).toBe("");
  });
  it("filtre", () => {
    expect(garderPour({ assignee: null }, { libre: true })).toBe(true);
    expect(garderPour({ assignee: "b", assigned_by: "a" }, { donneesPar: "a" })).toBe(true);
    expect(garderPour({ assignee: "a", assigned_by: "a" }, { donneesPar: "a" })).toBe(false);
    expect(garderPour({ assignee: "b" }, { assignee: "b" })).toBe(true);
  });
  it("erreurs de la base en clair", () => {
    expect(erreurBase("createur_non_assigne")).toMatch(/ne suit pas ce créateur/);
  });
});
