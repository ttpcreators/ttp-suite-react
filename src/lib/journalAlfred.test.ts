import { describe, expect, it } from "vitest";
import { citeMarque } from "./filDossier";
import { detailJournal, journalVisible, ligneDuFil, nomJournal } from "./journalAlfred";

const nova = (action: string, detail: string | null = null) => ligneDuFil({ action, detail }, (t) => citeMarque(t, "Nova"));

describe("nomJournal", () => {
  it("un code se lit en français, une phrase reste la sienne", () => {
    expect(nomJournal("marc_valide")).toBe("Validé dans l'app");
    expect(nomJournal("mon_code")).toBe("Mon code");
    expect(nomJournal("Mail envoyé à Nova")).toBe("Mail envoyé à Nova");
    expect(nomJournal("  ")).toBe("Note");
  });
});

describe("la page Agents", () => {
  it("un détail sans code, sans identifiant ni adresse", () => {
    expect(detailJournal("brouillon_mail · Nova · Relance")).toBe("Brouillon mail · Nova · Relance");
    expect(detailJournal("Nova × Léa · Négociation · fil 19ab34cd56ef")).toBe("Nova × Léa · Négociation");
    expect(detailJournal("Nova : devis envoyé à Julie.")).toBe("Nova : devis envoyé à Julie.");
    expect(detailJournal(null)).toBe("");
  });
  it("ni note vide, ni ce qui s'est dit dans un appel", () => {
    expect(journalVisible({ action: "", detail: null })).toBe(false);
    for (const action of ["Appel · Nova", "visio_notee", "Compte rendu de l'appel Nova"]) expect(journalVisible({ action, detail: "Nova dit oui" })).toBe(false);
    expect(journalVisible({ action: "marc_valide", detail: "brouillon_mail · Nova" })).toBe(true);
    expect(journalVisible({ action: "", detail: "Une note sans titre" })).toBe(true);
  });
});

describe("ligneDuFil", () => {
  it("ni code technique, ni doublon d'une carte ou d'une tâche", () => {
    for (const a of ["marc_valide", "marc_ecarte", "proposition", "carte_remontree", "ventes_rangees", "agent_session", "Tâche cochée"]) expect(nova(a, "brouillon_mail · Nova")).toBeNull();
  });
  it("un deal et une date proposée restent, sans identifiant ni adresse", () => {
    expect(nova("deal_ouvert", "Nova × Léa · Négociation · fil 19ab34cd56ef")).toEqual({ titre: "Deal ouvert", detail: "Nova × Léa · Négociation" });
    expect(nova("date_proposee", "2027-01-05 14:00, 2027-01-06 09:30 · Julie, Nova · « mardi 14 h ? » · julie@nova.test · fil 19ab34cd56ef · boîte talent")).toEqual({
      titre: "Date proposée", detail: "05/01 à 14 h, 06/01 à 9 h 30 · Julie, Nova · « mardi 14 h ? »",
    });
  });
  it("rien de ce qui s'est dit dans un appel", () => {
    for (const a of ["visio_notee", "Appel · Nova", "Visio avec Nova", "Compte rendu de l'appel Nova"]) expect(nova(a, "Nova dit oui")).toBeNull();
  });
  it("les points et les bilans de la journée n'y sont pas ; le bilan envoyé à la marque, si", () => {
    for (const a of ["Point du matin", "Bilan du vendredi", "Prospection du jour", "Veille 13 h", "Ménage des tâches"]) expect(nova(a, "Nova, Velta, Brio")).toBeNull();
    expect(nova("Bilan envoyé à Nova", "3 Reels")).toEqual({ titre: "Bilan envoyé à Nova", detail: "3 Reels" });
  });
  it("un titre qui nomme la marque reste, même s'il commence comme un point ; un mot seul n'est pas un code", () => {
    const nova = (t: string) => /nova/i.test(t);
    for (const action of ["Revue du contrat Nova", "Mise à jour du devis Nova", "Rapport envoyé à Nova"]) expect(ligneDuFil({ action, detail: "ok" }, nova), action).toEqual({ titre: action, detail: "ok" });
    expect(ligneDuFil({ action: "relance", detail: "Nova, deuxième mail" }, nova)).toEqual({ titre: "Relance", detail: "Nova, deuxième mail" });
    expect(ligneDuFil({ action: "Tâche cochée", detail: "Nova" }, nova)).toBeNull();
    expect(ligneDuFil({ action: "", detail: "Visio avec Julie de Nova, elle propose 800 €" }, nova)).toBeNull();
    expect(journalVisible({ action: "", detail: "Appel avec Julie de Nova : une collab" })).toBe(false);
  });
  it("quand seul le texte cite la marque, montre la phrase qui la cite", () => {
    expect(nova("3 mails partis", "Velta : relance. Nova : devis envoyé à Julie. Brio : merci.")).toEqual({ titre: "3 mails partis", detail: "Nova : devis envoyé à Julie." });
    const long = nova("Mails validés", `${"Un long début qui parle d'autre chose, ".repeat(4)}puis Nova répond oui`);
    expect(long!.detail).toMatch(/^… .{20,60}Nova répond oui$/);
    expect(nova("Mails validés", "Velta seulement")).toBeNull();
    expect(nova("", "Nova a répondu")).toEqual({ titre: "Note", detail: "Nova a répondu" });
  });
});
