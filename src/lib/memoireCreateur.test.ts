import { describe, expect, it } from "vitest";
import { noteAEcrire, noteEnTete, notesDe, rangerMemoire, type NoteMemoire } from "./memoireCreateur";

// Noms inventés : aucun vrai créateur ici.
const note = (id: string, creatrice: string, categorie: string, info: string, extra: Partial<NoteMemoire> = {}): NoteMemoire => ({
  id, creatrice, categorie, info, date: null, source: "Claude", cree_le: "2026-12-01T10:00:00Z", ...extra,
});
const roster = (...noms: string[]) => noms.map((name) => ({ name }));

describe("notesDe : les notes qui vont sur la fiche d'un créateur", () => {
  it("garde les notes écrites à son nom, sans tenir compte des majuscules ni des espaces autour", () => {
    const notes = [note("1", "alba démo", "refus", "Pas d'alcool."), note("2", " Alba Démo ", "envie", "Une marque de sport."), note("3", "bruno essai", "projet", "Un podcast.")];
    expect(notesDe(notes, "Alba Démo", roster("Alba Démo", "Bruno Essai")).map((n) => n.id)).toEqual(["1", "2"]);
  });

  it("ne prend pas les notes d'un créateur dont le nom contient le sien", () => {
    const notes = [note("1", "albane démo", "refus", "Pas de jeux d'argent.")];
    expect(notesDe(notes, "Alba Démo", roster("Alba Démo", "Albane Démo"))).toEqual([]);
  });

  it("rattache une note écrite au prénom seul quand il n'y a qu'un créateur de ce prénom", () => {
    const notes = [note("1", "alba", "disponibilite", "Absente en août.")];
    expect(notesDe(notes, "Alba Démo", roster("Alba Démo", "Bruno Essai")).map((n) => n.id)).toEqual(["1"]);
  });

  it("laisse de côté une note au prénom seul quand deux créateurs le portent", () => {
    const notes = [note("1", "alba", "disponibilite", "Absente en août.")];
    expect(notesDe(notes, "Alba Démo", roster("Alba Démo", "Alba Essai"))).toEqual([]);
  });

  it("laisse une note au prénom seul au créateur qui s'appelle exactement comme ça", () => {
    const notes = [note("1", "alba", "disponibilite", "Absente en août.")];
    const liste = roster("Alba", "Alba Démo");
    expect(notesDe(notes, "Alba Démo", liste)).toEqual([]);
    expect(notesDe(notes, "Alba", liste).map((n) => n.id)).toEqual(["1"]);
  });

  it("roster pas encore lu : seulement les notes à son nom entier (une note au prénom seul attend)", () => {
    const notes = [note("1", "alba", "disponibilite", "Absente en août."), note("2", "alba démo", "refus", "Pas d'alcool.")];
    expect(notesDe(notes, "Alba Démo", null).map((n) => n.id)).toEqual(["2"]);
  });
});

describe("rangerMemoire : les notes rangées pour la fiche", () => {
  it("range par catégorie, les refus d'abord", () => {
    const groupes = rangerMemoire([
      note("1", "alba démo", "anniversaire", "Le 14 mars."),
      note("2", "alba démo", "preference_tournage", "Tourne le matin."),
      note("3", "alba démo", "envie", "Une marque de sport."),
      note("4", "alba démo", "refus", "Pas d'alcool."),
      note("5", "alba démo", "disponibilite", "Absente en août."),
    ]);
    expect(groupes.map((g) => g.libelle)).toEqual(["Refus", "Envie", "Disponibilité", "Préférence de tournage", "Anniversaire"]);
  });

  it("dans une catégorie, met la note la plus récente en premier", () => {
    const groupes = rangerMemoire([
      note("1", "alba démo", "refus", "Pas d'alcool.", { cree_le: "2026-10-01T10:00:00Z" }),
      note("2", "alba démo", "refus", "Pas de paris sportifs.", { cree_le: "2026-12-10T10:00:00Z" }),
    ]);
    expect(groupes).toHaveLength(1);
    expect(groupes[0].notes.map((n) => n.id)).toEqual(["2", "1"]);
  });

  it("lit comme un refus une ancienne note « REFUS : » rangée en préférence de tournage, sans son préfixe", () => {
    const groupes = rangerMemoire([note("1", "alba démo", "preference_tournage", "REFUS : pas de marques d'alcool")]);
    expect(groupes.map((g) => g.categorie)).toEqual(["refus"]);
    expect(groupes[0].notes[0].texte).toBe("Pas de marques d'alcool");
  });

  it("lit comme une envie une ancienne note « ENVIE : » rangée en objectif", () => {
    const groupes = rangerMemoire([note("1", "alba démo", "objectif", "envie : une collab voyage")]);
    expect(groupes.map((g) => g.libelle)).toEqual(["Envie"]);
    expect(groupes[0].notes[0].texte).toBe("Une collab voyage");
  });

  it("garde une catégorie inconnue, à la fin, sous son nom", () => {
    const groupes = rangerMemoire([note("1", "alba démo", "divers", "À rappeler en janvier."), note("2", "alba démo", "refus", "Pas d'alcool.")]);
    expect(groupes.map((g) => g.libelle)).toEqual(["Refus", "divers"]);
  });
});

describe("noteAEcrire : la ligne enregistrée depuis la fiche", () => {
  it("écrit le nom en minuscules, comme Alfred, avec le texte nettoyé", () => {
    expect(noteAEcrire({ createur: " Alba Démo ", categorie: "refus", info: "  Pas d'alcool.  ", date: "", source: "Prénom" })).toEqual({
      creatrice: "alba démo", categorie: "refus", info: "Pas d'alcool.", date: null, source: "Prénom",
    });
  });

  it("garde la date quand elle est lisible", () => {
    expect(noteAEcrire({ createur: "Alba Démo", categorie: "voyage", info: "Part à Lisbonne.", date: "2027-02-03", source: "Prénom" })?.date).toBe("2027-02-03");
    expect(noteAEcrire({ createur: "Alba Démo", categorie: "voyage", info: "Part à Lisbonne.", date: "bientôt", source: "Prénom" })?.date).toBeNull();
  });

  it("refuse une note sans texte, sans créateur ou d'une catégorie inconnue", () => {
    expect(noteAEcrire({ createur: "Alba Démo", categorie: "refus", info: "   ", date: "", source: "Prénom" })).toBeNull();
    expect(noteAEcrire({ createur: " ", categorie: "refus", info: "Pas d'alcool.", date: "", source: "Prénom" })).toBeNull();
    expect(noteAEcrire({ createur: "Alba Démo", categorie: "divers", info: "Pas d'alcool.", date: "", source: "Prénom" })).toBeNull();
  });

  it("coupe un texte trop long à 1 000 caractères, comme Alfred", () => {
    expect(noteAEcrire({ createur: "Alba Démo", categorie: "projet", info: "a".repeat(1200), date: "", source: "Prénom" })?.info).toHaveLength(1000);
  });
});

describe("noteEnTete : une note ajoutée, ou remise après une suppression qui a échoué", () => {
  const refus = note("1", "alba démo", "refus", "Pas d'alcool.");
  const envie = note("2", "alba démo", "envie", "Une marque de sport.");

  it("met la note en tête de la liste", () => {
    expect(noteEnTete([envie], refus).map((n) => n.id)).toEqual(["1", "2"]);
  });

  it("ne la met pas en double quand une relecture l'a déjà rendue", () => {
    expect(noteEnTete([envie, refus], refus).map((n) => n.id)).toEqual(["2", "1"]);
  });
});
