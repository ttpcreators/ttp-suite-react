import { describe, expect, it } from "vitest";
import { familleDe, permisParFamille, textePermis } from "./permis.ts";

describe("le permis à points", () => {
  it("range les propositions par famille", () => {
    expect(familleDe({ type: "brouillon_mail", contexte: "Relance facture 2026-301 · brouillon r-1", statut: "envoye" })).toBe("relance de facture");
    expect(familleDe({ type: "brouillon_mail", contexte: "Prospection · Marque Exemple · tâche 12", statut: "envoye" })).toBe("prospection");
    expect(familleDe({ type: "brouillon_mail", contexte: "brouillon r-2 · boîte partnerships", statut: "envoye" })).toBe("réponse à une marque");
    expect(familleDe({ type: "whatsapp", statut: "ecarte" })).toBe("message WhatsApp");
  });
  it("donne le permis après 20 validations presque sans écart", () => {
    const ps = [
      ...Array.from({ length: 21 }, () => ({ type: "brouillon_mail", contexte: "Relance facture", statut: "envoye" })),
      { type: "brouillon_mail", contexte: "Relance facture", statut: "ecarte" },
      ...Array.from({ length: 5 }, () => ({ type: "brouillon_mail", contexte: "brouillon r-3", statut: "envoye" })),
    ];
    const fs = permisParFamille(ps);
    expect(fs.find((f) => f.famille === "relance de facture")?.permis).toBe(true);
    expect(fs.find((f) => f.famille === "réponse à une marque")?.permis).toBe(false);
    expect(textePermis(fs, 30)).toContain("PERMIS ATTEINT");
  });
  it("refuse le permis quand trop de propositions sont écartées", () => {
    const ps = [
      ...Array.from({ length: 20 }, () => ({ type: "brouillon_mail", contexte: "Relance facture", statut: "envoye" })),
      ...Array.from({ length: 4 }, () => ({ type: "brouillon_mail", contexte: "Relance facture", statut: "ecarte" })),
    ];
    expect(permisParFamille(ps)[0].permis).toBe(false);
  });
});
