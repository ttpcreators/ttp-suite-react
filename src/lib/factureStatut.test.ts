import { describe, expect, it } from "vitest";
import { effetsStatutFacture, passePayee, texteMarqueAPaye } from "./factureStatut";

// Noms fictifs.
const base = { before: "attente", status: "payee", creator: "Léna Morel", party: "Fitaya × Léna", kind: null, collabId: "c1" };

describe("suites d'un changement de statut de facture", () => {
  it("passe payée : le créateur est prévenu et la collab avance", () => {
    expect(effetsStatutFacture(base, {})).toEqual({
      prevenir: { creator: "Léna Morel", brand: "Fitaya", texte: "Fitaya a payé · ton versement arrive", collabId: "c1" },
      avancerCollab: true,
    });
  });

  it("déjà payée, ou un autre statut : rien ne suit", () => {
    expect(effetsStatutFacture({ ...base, before: "payee" }, {})).toEqual({ prevenir: null, avancerCollab: false });
    expect(effetsStatutFacture({ ...base, status: "annulee" }, {})).toEqual({ prevenir: null, avancerCollab: false });
    expect(effetsStatutFacture({ ...base, before: "payee", status: "attente" }, {})).toEqual({ prevenir: null, avancerCollab: false });
  });

  it("facture de commission ou marque qui paie le créateur en direct : pas de notification, la collab avance quand même", () => {
    expect(effetsStatutFacture({ ...base, kind: "commission" }, {})).toEqual({ prevenir: null, avancerCollab: true });
    expect(effetsStatutFacture(base, { c1: "createur" })).toEqual({ prevenir: null, avancerCollab: true });
    // Mode « agence » ou « mandat » : l'agence encaisse, le créateur est prévenu.
    expect(effetsStatutFacture(base, { c1: "agence" }).prevenir?.brand).toBe("Fitaya");
    expect(effetsStatutFacture(base, { c1: "mandat" }).prevenir?.brand).toBe("Fitaya");
  });

  it("sans créateur ou sans marque lisible : personne à prévenir", () => {
    expect(effetsStatutFacture({ ...base, creator: null }, {}).prevenir).toBeNull();
    expect(effetsStatutFacture({ ...base, creator: "" }, {}).prevenir).toBeNull();
    expect(effetsStatutFacture({ ...base, party: "" }, {}).prevenir).toBeNull();
    expect(effetsStatutFacture({ ...base, party: null }, {}).prevenir).toBeNull();
  });

  it("la marque est le début du libellé, quel que soit le séparateur", () => {
    expect(effetsStatutFacture({ ...base, party: "Maison Lumen x Léna" }, {}).prevenir?.brand).toBe("Maison Lumen");
    expect(effetsStatutFacture({ ...base, party: "Kerala - campagne hiver" }, {}).prevenir?.brand).toBe("Kerala");
  });

  it("texte sans montant ni numéro de facture", () => {
    expect(texteMarqueAPaye("Fitaya")).toBe("Fitaya a payé · ton versement arrive");
    expect(passePayee("retard", "payee")).toBe(true);
    expect(passePayee("payee", "payee")).toBe(false);
  });
});
