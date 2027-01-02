import { describe, expect, it } from "vitest";
import { absenceValide, descriptionAbsence, finAbsence, ecrireNouvelle, lireNouvelle, rangerNouvelles, type Nouvelle } from "./nouvelles";

const m = (creator: string, sender: string, body: string, created_at: string): Nouvelle => ({ id: created_at, creator, sender, body, created_at });

describe("donner des nouvelles", () => {
  it("s'écrit comme une phrase et se relit", () => {
    const body = ecrireNouvelle({ sujet: "Maison Alba", etat: "tourne", texte: "Je monte demain." });
    expect(body).toBe("Maison Alba · Contenu tourné. Je monte demain.");
    expect(lireNouvelle(body)).toEqual({ sujet: "Maison Alba", etat: "tourne", texte: "Je monte demain." });
  });
  it("sans collab, sans mot, ou seulement un mot", () => {
    expect(lireNouvelle(ecrireNouvelle({ etat: "avance" }))).toEqual({ sujet: null, etat: "avance", texte: "" });
    expect(lireNouvelle(ecrireNouvelle({ etat: null, texte: "Je pars en vacances lundi" }))).toEqual({ sujet: null, etat: null, texte: "Je pars en vacances lundi" });
  });
  it("un mot qui ressemble à un état ne trompe pas la lecture", () => {
    expect(lireNouvelle("Ça avance bien").etat).toBeNull();
    expect(lireNouvelle("Marque A · B · A une question. Quel format ?")).toEqual({ sujet: "Marque A · B", etat: "question", texte: "Quel format ?" });
  });
  it("la note d'une absence dit son dernier jour au calendrier, et rien d'autre", () => {
    const note = descriptionAbsence("2027-01-12", "2027-01-18", " Je pars en montagne ");
    expect(note).toBe("Du 12/01/2027 au 18/01/2027\nJe pars en montagne");
    expect(finAbsence(note)).toBe("2027-01-18");
    expect([descriptionAbsence("2027-01-12", null, ""), finAbsence(""), finAbsence(null), finAbsence("Tournage du 12/01/2027 au 18/01/2027")]).toEqual(["", "", "", ""]);
  });
  it("une absence se relit avec ses dates, et n'attend pas de réponse", () => {
    const body = ecrireNouvelle({ etat: "absent", texte: "Du 12 janv. au 18 janv. : Je pars en montagne" });
    expect(lireNouvelle(body)).toEqual({ sujet: null, etat: "absent", texte: "Du 12 janv. au 18 janv. : Je pars en montagne" });
    expect(rangerNouvelles([m("Nina", "createur", body, "2026-12-29T10:00:00Z")])[0].attend).toBe(false);
    expect([absenceValide("2027-01-12", ""), absenceValide("2027-01-12", "2027-01-18"), absenceValide("2027-01-12", "2027-01-11"), absenceValide("", "2027-01-18")]).toEqual([true, true, false, false]);
  });
  it("qui attend une réponse passe devant, un fil répondu disparaît", () => {
    const r = rangerNouvelles([
      m("Nina", "createur", "Ça avance", "2026-12-29T10:00:00Z"),
      m("Théo", "createur", "Est bloqué", "2026-12-28T10:00:00Z"),
      m("Léna", "createur", "A une question. Quel format ?", "2026-12-27T10:00:00Z"),
      m("Léna", "agence", "Vertical", "2026-12-27T11:00:00Z"),
      m("Maya", "createur", "A une question", "2026-12-27T09:00:00Z"),
    ]);
    expect(r.map((f) => [f.creator, f.attend])).toEqual([["Maya", true], ["Théo", true], ["Nina", false]]);
  });
});
