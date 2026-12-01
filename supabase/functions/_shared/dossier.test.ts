import { describe, expect, it } from "vitest";
import { adressesDe, domaineDe, texteDossier, vientDeNous, type Dossier } from "./dossier.ts";

const vide: Dossier = { marque: "Nova", contacts: [], prospects: [], collabs: [], factures: [], echanges: [], equipe: [], journal: [], bloque: [] };

describe("texteDossier", () => {
  it("un dossier vide reste court et le dit", () => {
    const t = texteDossier(vide);
    expect(t).toContain("# Dossier Nova");
    expect(t).toContain("Aucune fiche contact.");
    expect(t).toContain("Aucun mail noté");
    expect(t).not.toContain("## Collabs");
  });
  it("tout en une page : contact et séquence, pipeline, collab, facture, échanges, équipe, blocage", () => {
    const t = texteDossier({
      ...vide,
      contacts: [{ person: "Julie", email: "julie@nova.fr", tag: "Marque", sequence: { statut: "en_cours", etape: "J+5", prochaine: "2026-12-02" }, touches: [{ date: "2026-11-20", canal: "email" }, { date: "2026-11-27", canal: "email", note: "relance" }] }],
      prospects: [{ stage: "Discussion", value: "3 000 €" }],
      collabs: [{ id: "c1", creator: "Léa", step: 6, status: "active", cachet: "1 500 € HT", updated_at: "2026-11-25T10:00:00Z" }],
      factures: [{ ref: "F-2026-012", status: "payee", amount: "1 500 € HT" }],
      echanges: [{ direction: "in", subject: "Re: Collab", snippet: "Parfait, on valide", created_at: "2026-11-28T09:00:00Z", thread_id: "1a2b" }],
      equipe: [{ qui: "Gianni", quand: "2026-11-26T10:00:00Z", quoi: "brouillon à julie@nova.fr" }],
      bloque: [{ email: "", domaine: "nova.fr", raison: "refus" }],
    });
    expect(t).toContain("NE PLUS CONTACTER : nova.fr (refus)");
    expect(t).toContain("séquence en_cours J+5 (prochaine le 2/12)");
    expect(t).toContain("dernier échange 27/11 (email) : relance");
    expect(t).toContain("- Discussion · 3 000 €");
    expect(t).toContain("Léa · étape 6/11");
    expect(t).toContain("F-2026-012 · payee");
    expect(t).toContain("28/11 reçu · « Re: Collab » : Parfait, on valide [fil 1a2b · boîte partnerships]");
    expect(t).toContain("26/11 Gianni : brouillon à julie@nova.fr");
  });
});

describe("droits", () => {
  it("un membre ne voit jamais les factures", () => {
    const d = { ...vide, factures: [{ ref: "F-1", status: "payee", amount: "900 € HT" }] };
    expect(texteDossier({ ...d, fondateur: false })).not.toContain("Factures");
    expect(texteDossier({ ...d, fondateur: true })).toContain("F-1 · payee · 900 € HT");
  });
  it("la boîte d'un échange est donnée avec le fil", () => {
    expect(texteDossier({ ...vide, echanges: [{ direction: "out", subject: "Devis", created_at: "2026-11-20", thread_id: "f9", box: "talent" }] })).toContain("[fil f9 · boîte talent]");
  });
});

describe("adresses et domaine", () => {
  it("adresses uniques en minuscules ; domaine hors messageries grand public", () => {
    expect(adressesDe([{ email: "Julie@Nova.fr" }, { email: "julie@nova.fr" }, { email: "" }])).toEqual(["julie@nova.fr"]);
    expect(domaineDe("julie@nova.fr")).toBe("nova.fr");
    expect(domaineDe("julie@gmail.com")).toBe("");
  });
});

describe("vientDeNous", () => {
  it("l'agence ou la boîte du créateur : nous ; sinon : eux", () => {
    expect(vientDeNous("Marc <partnerships@ttpcreators.pro>", "partnerships")).toBe(true);
    expect(vientDeNous("Zoé <zoe.createur@exemple.fr>", "zoe.createur@exemple.fr")).toBe(true);
    expect(vientDeNous("Julie <julie@nova.fr>", "partnerships")).toBe(false);
    expect(vientDeNous("", "talent")).toBe(false);
  });
});

describe("profils et négociations dans le dossier", () => {
  it("les personnes pour tous, les négos pour les fondateurs", () => {
    const d = { ...vide, profils: [{ email: "julie@nova.fr", personne: "Julie", style: "pressée" }], negos: [{ issue: "gagnee", prix_demande: 2000, prix_obtenu: 1600, deblocage: "story en plus" }] };
    const t = texteDossier(d);
    expect(t).toContain("## Les personnes (profil pro)");
    expect(t).toContain("style : pressée");
    expect(t).toContain("En moyenne, ils ont accepté 80 % du prix demandé.");
    expect(texteDossier({ ...d, fondateur: false })).not.toContain("Négociations");
  });
});
