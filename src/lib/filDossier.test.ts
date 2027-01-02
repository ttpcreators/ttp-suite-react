import { describe, expect, it } from "vitest";
import { citeMarque, etatTache, filDossier, motifMarque } from "./filDossier";

describe("citeMarque", () => {
  it("mot entier, sans accents ni casse", () => {
    expect(citeMarque("Relance devis NOVA × Léa", "Nova")).toBe(true);
    expect(citeMarque("Novacorp", "Nova")).toBe(false);
    expect(citeMarque("Café Épique", "cafe epique")).toBe(true);
    expect(citeMarque("x", "")).toBe(false);
  });
});

describe("etatTache", () => {
  it("une tâche faite sans date ne passe pas pour faite le jour de sa création", () => {
    expect(etatTache({ done: true, done_at: null })).toBe("Tâche créée, faite depuis");
    expect(etatTache({ done: true, done_at: "2027-01-02T09:00:00Z" })).toBe("Tâche faite");
  });
});

describe("motifMarque", () => {
  it("la base trouve la marque quelles que soient la casse, la ponctuation et les accents", () => {
    expect(motifMarque("Nova")).toBe("%Nova%");
    expect(motifMarque("Café Épique")).toBe("%Caf___pique%");
    expect(motifMarque("L'Atelier & Co.")).toBe("%L_Atelier_&_Co%");
    // « %C%A% » attrapait presque toute la table : les tâches de la collab n'arrivaient plus.
    expect(motifMarque("C&A")).toBe("%C&A%");
    expect(motifMarque("50%_off 🎉")).toBe("%50__off%");
    // Trop court, ou un autre alphabet : l'appelant garde le nom tel quel.
    expect(motifMarque("É")).toBeNull();
    expect(motifMarque("Ж")).toBeNull();
  });
});

describe("filDossier", () => {
  const fil = filDossier({
    marque: "Nova",
    mails: [{ threadId: "t1", box: "partnerships", subject: "Devis", name: "Julie", ts: Date.parse("2026-12-10T10:00:00Z"), direction: "in" }],
    contacts: [
      {
        id: "c1",
        person: "Julie",
        touches: [
          { id: "a", date: "2026-12-11", canal: "tel", kind: "relance", note: "OK pour janvier" },
          { id: "gm1", date: "2026-12-12", canal: "email", kind: "contact" },
          { id: "b", date: "2026-12-09", canal: "whatsapp", kind: "reponse" },
        ],
      },
    ],
    taches: [{ id: "k1", text: "Contacter Nova pour Léa", status: "Fait", created_at: "2026-12-01T09:00:00Z", done_at: "2026-12-13T09:00:00Z" }],
    documents: [{ id: "d1", name: "video.mp4", path: "creator-uploads/lea/video.mp4", created_at: "2026-12-14T09:00:00Z", creator: "Léa" }],
    etapes: [{ id: "e1", collab_id: "c", step: 5, reached_at: "2026-12-15T09:00:00Z" }],
    actions: [
      { id: "a1", type: "brouillon_mail", cible: "À : julie@exemple.fr", contexte: "Relance Nova", statut: "envoye", cree_le: "2026-12-16T09:00:00Z", traite_le: "2026-12-16T10:00:00Z" },
      { id: "a2", type: "brouillon_mail", cible: "À : x@exemple.fr", contexte: "Autre marque", statut: "envoye", cree_le: "2026-12-16T09:00:00Z" },
    ],
    journal: [{ id: "j1", action: "Bilan envoyé à Nova", cree_le: "2026-12-17T09:00:00Z" }],
  });

  it("met tout dans l'ordre, le plus récent en haut, sans doublon de mail", () => {
    expect(fil.map((e) => e.genre)).toEqual(["alfred", "alfred", "etape", "contenu", "tache", "appel", "mail", "whatsapp"]);
  });

  it("dit ce qu'est chaque ligne", () => {
    expect(fil.find((e) => e.genre === "appel")).toMatchObject({ titre: "Appel avec Julie", detail: "Relance · OK pour janvier" });
    expect(fil.find((e) => e.genre === "contenu")?.detail).toBe("Reçu de Léa");
    expect(fil.find((e) => e.genre === "tache")?.detail).toBe("Tâche faite");
    expect(fil.find((e) => e.genre === "etape")?.titre).toBe("Validation marque");
    expect(fil.find((e) => e.id === "a:a1")?.detail).toBe("Relance Nova · parti");
    expect(fil.find((e) => e.genre === "mail")).toMatchObject({ detail: "Reçu de Julie", mail: { threadId: "t1", box: "partnerships" } });
  });

  it("ignore ce qui ne cite pas la marque et les dates illisibles", () => {
    expect(fil.some((e) => e.id === "a:a2")).toBe(false);
    expect(filDossier({ marque: "Nova", taches: [{ id: "x", text: "t", created_at: "pas une date" }] })).toEqual([]);
  });

  it("un suivi coché dans la base n'est pas une tâche faite, une tâche fermée au tri non plus", () => {
    const t = (o: Record<string, unknown>) => filDossier({ marque: "Nova", taches: [{ id: "k", text: "Relancer Nova", done: true, status: "Fait", created_at: "2026-12-01T09:00:00Z", done_at: "2027-01-02T00:20:00Z", ...o }] })[0];
    const suivi = t({ descr: "Devis envoyé.\n[SUIVI CLAUDE] Sortie de la to-do. Pas encore faite : Claude la reprend à son échéance.", due: "2027-01-12" });
    expect(suivi.detail).toBe("En suivi, reprise le 12/01");
    expect(suivi.ts).toBe(Date.parse("2026-12-01T09:00:00Z"));
    expect(t({ descr: "[SUIVI CLAUDE] Pas encore faite.", due: "—" }).detail).toBe("En suivi");
    expect(t({ descr: "Fermée au tri du 2 janvier. Peut se rouvrir." }).detail).toBe("Fermée au tri");
    expect(t({}).detail).toBe("Tâche faite");
  });

  it("le journal d'Alfred parle français et ne répète ni une carte ni une tâche", () => {
    const j = (id: string, action: string, detail?: string) => ({ id, action, detail, cree_le: "2026-12-17T09:00:00Z" });
    const f = filDossier({ marque: "Nova", journal: [
      j("1", "marc_valide", "brouillon_mail · Nova"), j("2", "Tâche cochée", "Relancer Nova"), j("3", "deal_ouvert", "Nova × Léa · Négociation · fil 19ab34cd"),
      j("4", "Point du matin", "Nova, Velta"), j("5", "Appel · Nova", "ils disent oui"), j("6", "3 mails partis", "Velta : relance. Nova : devis envoyé."), j("7", "", ""),
    ] });
    expect(f.map((e) => [e.titre, e.detail])).toEqual([["Deal ouvert", "Nova × Léa · Négociation"], ["3 mails partis", "Nova : devis envoyé."]]);
  });
});
