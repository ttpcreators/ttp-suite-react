import { describe, expect, it } from "vitest";
import { completerCommentaire, etatEcheance, ideeEnDouble, ideesASurveiller, ligneIdee, lireJour, lireOrigine, lireStatut, titrePlanning } from "./idees.ts";

const idees = [
  { id: "i1", text: "Vidéo routine du matin avant l'entraînement", creator: "ZZZ Léa", status: "À faire" },
  { id: "i2", text: "Sketch massage avant Noël", creator: "ZZZ Tom", status: "En cours" },
  { id: "i3", text: "Recettes de prepmeal pour un ironman", creator: "ZZZ Léa", status: "Publiée" },
];

describe("lireOrigine", () => {
  it("range les façons courantes de dire la source", () => {
    expect(lireOrigine("WhatsApp")).toBe("whatsapp");
    expect(lireOrigine("e-mail")).toBe("mail");
    expect(lireOrigine("DM Instagram")).toBe("dm");
    expect(lireOrigine("espace créateur")).toBe("espace");
    expect(lireOrigine("appel")).toBe("appel");
    expect(lireOrigine("visio")).toBe("appel");
    expect(lireOrigine("agence")).toBe("agence");
    expect(lireOrigine("")).toBeNull();
    expect(lireOrigine("pigeon")).toBeNull();
  });
});

describe("lireStatut et lireJour", () => {
  it("accepte le statut sans accents ni majuscules", () => {
    expect(lireStatut("en cours")).toBe("En cours");
    expect(lireStatut("PUBLIEE")).toBe("Publiée");
    expect(lireStatut("fini")).toBeNull();
  });
  it("refuse une date qui n'existe pas", () => {
    expect(lireJour("2026-12-21")).toBe("2026-12-21");
    expect(lireJour("2026-02-30")).toBeNull();
    expect(lireJour("21/12")).toBeNull();
  });
});

describe("ideeEnDouble", () => {
  it("retrouve la même idée dite autrement, pour le même créateur", () => {
    expect(ideeEnDouble("routine du matin avant entraînement", "zzz léa", idees)?.id).toBe("i1");
  });
  it("ignore un autre créateur et les idées publiées", () => {
    expect(ideeEnDouble("routine du matin avant entraînement", "ZZZ Tom", idees)).toBeNull();
    expect(ideeEnDouble("recettes prepmeal ironman", "ZZZ Léa", idees)).toBeNull();
  });
  it("ne confond pas deux idées qui partagent un seul mot", () => {
    expect(ideeEnDouble("Vidéo voyage au Japon", "ZZZ Léa", idees)).toBeNull();
  });
});

describe("completerCommentaire", () => {
  it("ajoute une ligne datée avec la source", () => {
    expect(completerCommentaire("", "Tourner au parc", "2026-12-18", "whatsapp")).toBe("18 déc. (WhatsApp) : Tourner au parc");
    expect(completerCommentaire("Note", "Tourner au parc", "2026-12-18", null)).toBe("Note\n18 déc. : Tourner au parc");
  });
  it("ne répète pas ce qui est déjà noté", () => {
    expect(completerCommentaire("18 déc. : Tourner au parc", "tourner au parc", "2026-12-19", null)).toBe("18 déc. : Tourner au parc");
  });
});

describe("échéances", () => {
  it("dit le retard, aujourd'hui, demain", () => {
    expect(etatEcheance({ echeance: "2026-12-16", status: "En cours" }, "2026-12-18")).toEqual({ retard: true, jours: -2, texte: "en retard de 2 j" });
    expect(etatEcheance({ echeance: "2026-12-18", status: "En cours" }, "2026-12-18")?.texte).toBe("aujourd'hui");
    expect(etatEcheance({ echeance: "2026-12-19", status: "À faire" }, "2026-12-18")?.texte).toBe("demain");
    expect(etatEcheance({ echeance: "2026-12-16", status: "Publiée" }, "2026-12-18")).toBeNull();
    expect(etatEcheance({ echeance: null, status: "En cours" }, "2026-12-18")).toBeNull();
  });
  it("trie les idées à surveiller, le retard d'abord", () => {
    const l = ideesASurveiller([
      { id: "a", text: "A", echeance: "2026-12-20", status: "En cours" },
      { id: "b", text: "B", echeance: "2026-12-15", status: "En cours" },
      { id: "c", text: "C", echeance: "2026-12-30", status: "En cours" },
    ], "2026-12-18");
    expect(l.map((x) => x.idee.id)).toEqual(["b", "a"]);
    expect(l[0].retard).toBe(true);
  });
});

describe("affichage", () => {
  it("garde le titre du Planning sous 45 caractères", () => {
    expect(titrePlanning("Une très longue idée de vidéo sur la routine du matin et du soir").length).toBeLessThanOrEqual(45);
    expect(titrePlanning("Sketch massage")).toBe("Idée : Sketch massage");
  });
  it("écrit une ligne avec la source et le retard", () => {
    const l = ligneIdee({ id: "x", text: "Sketch", creator: "ZZZ Tom", status: "En cours", source: "creator", origine: "whatsapp", echeance: "2026-12-16" }, "2026-12-18");
    expect(l).toContain("EN RETARD");
    expect(l).toContain("proposée par le créateur (WhatsApp)");
    expect(l).toContain("16 déc.");
  });
});
