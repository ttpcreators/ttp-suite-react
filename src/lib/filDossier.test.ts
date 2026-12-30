import { describe, expect, it } from "vitest";
import { citeMarque, filDossier } from "./filDossier";

describe("citeMarque", () => {
  it("mot entier, sans accents ni casse", () => {
    expect(citeMarque("Relance devis NOVA × Léa", "Nova")).toBe(true);
    expect(citeMarque("Novacorp", "Nova")).toBe(false);
    expect(citeMarque("Café Épique", "cafe epique")).toBe(true);
    expect(citeMarque("x", "")).toBe(false);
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
});
