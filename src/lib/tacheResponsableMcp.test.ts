import { describe, expect, it } from "vitest";
import { texteDejaLa } from "../../supabase/functions/_shared/todoDoublon.ts";
import { aRendre, erreurBase, estAAlfred, garderPour, ligneQui, messageLinkedIn, parDefaut, pourDuTitre, resoudrePour, TAG_ALFRED, type PersonneMcp } from "../../supabase/functions/_shared/tacheResponsable.ts";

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
    expect("erreur" in r && r.erreur).toMatch(/moi, libre, alfred, Alex, Béa, Fanny Test/);
  });
});

describe("une tâche qu'Alfred suivait déjà, redemandée pour quelqu'un", () => {
  const suivie = { id: "t1", text: "Relancer Nova", tag: TAG_ALFRED, assignee: null, source: "agency" };
  it("elle passe chez lui ; demandée pour Alfred, sans préciser, ou déjà à quelqu'un : rien ne bouge", () => {
    expect(aRendre(suivie, { assignee: "a" })).toBe(true);
    expect(aRendre(suivie, { assignee: null })).toBe(true); // « libre »
    for (const pour of [null, { assignee: null, alfred: true as const }]) expect(aRendre(suivie, pour)).toBe(false);
    expect(aRendre({ ...suivie, tag: "Claude · Alex", assignee: "a" }, { assignee: "b" })).toBe(false);
  });
  it("sinon la réponse dit qu'elle n'est pas sur la liste de Marc", () => {
    expect(texteDejaLa(suivie)).toContain("Alfred s'en charge : elle n'est pas sur la liste de Marc");
    expect(texteDejaLa({ ...suivie, assignee: "a", tag: "Claude · Alex" })).not.toContain("Alfred s'en charge");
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
  it("Alfred s'en charge : ni libre, ni à quelqu'un ; jamais la tâche d'un créateur", () => {
    const t = { assignee: null, tag: TAG_ALFRED };
    expect(resoudrePour("Alfred", equipe, "a")).toEqual({ assignee: null, alfred: true });
    expect(ligneQui(t, nom)).toBe(" · Alfred s'en charge");
    expect(garderPour(t, { libre: true })).toBe(false);
    expect(garderPour(t, { alfred: true })).toBe(true);
    expect(garderPour({ assignee: null }, { alfred: true })).toBe(false);
    expect(estAAlfred({ ...t, assignee: "b" })).toBe(false);
    expect(estAAlfred({ ...t, source: "creator" })).toBe(false);
  });
  it("un suivi qu'Alfred se note est à lui ; une décision, un appel, le titre d'un autre ou une autre connexion : non", () => {
    const alfred = { agent: true, nomAgent: null, valideur: null };
    expect(parDefaut(alfred, "Nova × Léa : relancer si pas de réponse", equipe)).toEqual({ assignee: null, alfred: true });
    expect(parDefaut(alfred, "Appeler la marque Nova", equipe)).toBeNull();
    expect(parDefaut(alfred, "Béa : relancer la marque Nova", equipe)).toEqual({ assignee: "b" });
    for (const c of [{ ...alfred, agent: false }, { ...alfred, nomAgent: "Muse" }, { ...alfred, valideur: "b" }]) {
      expect(parDefaut(c, "Nova : relancer", equipe)).toBeNull();
      expect(parDefaut(c, "Béa : relancer la marque Nova", equipe)).toEqual({ assignee: "b" });
    }
  });
  it("un message LinkedIn à envoyer va à Gianni, pas un post ni une décision de Marc", () => {
    const alfred = { agent: true }, avec = [...equipe, { user_id: "g", nom: "Gianni", freelance: false }];
    expect(parDefaut(alfred, "Nova : relancer Julie sur LinkedIn", avec)).toEqual({ assignee: "g" });
    expect(parDefaut({ agent: false }, "Nova : relancer Julie sur LinkedIn", avec)).toBeNull();
    // Gianni n'est pas dans l'équipe : la règle ordinaire.
    expect(parDefaut(alfred, "Nova : relancer Julie sur LinkedIn", equipe)).toEqual({ assignee: null, alfred: true });
    for (const x of ["LinkedIn : écrire le post de mardi", "Choisir le titre du profil LinkedIn", "Relancer Julie (Nova)"]) expect(messageLinkedIn(x)).toBe(false);
    for (const x of ["LinkedIn : accepter l'invitation de Nadia", "Envoyer un message LinkedIn à Hakim"]) expect(messageLinkedIn(x)).toBe(true);
  });
  it("erreurs de la base en clair", () => {
    expect(erreurBase("createur_non_assigne")).toMatch(/ne suit pas ce créateur/);
  });
});
