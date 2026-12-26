import { describe, expect, it } from "vitest";
import { familleDe, permisParFamille, textePermis, trierEcarts } from "./permis.ts";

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

describe("une carte remplacée n'est pas une faute", () => {
  const p = (id: string, x = {}) => ({ id: `${id}-2222-4333-8444-555555555555`, type: "brouillon_mail", contexte: "Relance facture", cible: "lea@marque.fr", statut: "ecarte", traite_le: "2026-12-20T10:00:00.120Z", ...x });
  it("la raison d'Alfred d'abord, puis le refus de Marc au même moment", () => {
    const retraits = ['{"proposition":"aaaaaaaa","raison":"remplacee"}', '{"raison":"corrigee_par_marc","proposition":"bbbbbbbb-2222-4333-8444-555555555555"}', null];
    const refus = [
      { cree_le: "2026-12-20T10:00:00.120Z", detail: "brouillon_mail · lea@marque.fr · depuis Telegram" },
      { cree_le: "2026-12-20T11:00:00Z", detail: "brouillon_mail · max@marque.fr (via Claude)" },
    ];
    const r = trierEcarts([p("aaaaaaaa"), p("bbbbbbbb"), p("cccccccc"), p("dddddddd", { cible: "max@marque.fr", traite_le: "2026-12-20T11:00:00Z" }), p("eeeeeeee", { statut: "envoye" })], retraits, refus);
    expect(r.map((x) => x.rangee)).toEqual([true, false, false, true, undefined]);
  });
  it("le permis se calcule sans elles, et le texte les dit", () => {
    const envoyees = Array.from({ length: 20 }, () => ({ type: "brouillon_mail", contexte: "Relance facture", statut: "envoye" }));
    const fs = permisParFamille([...envoyees, ...Array.from({ length: 30 }, () => ({ type: "brouillon_mail", contexte: "Relance facture", statut: "ecarte", rangee: true }))]);
    expect(fs[0]).toMatchObject({ permis: true, ecartees: 0, rangees: 30 });
    expect(textePermis(fs, 30)).toContain("30 remplacée(s) ou déjà faite(s)");
  });
});
