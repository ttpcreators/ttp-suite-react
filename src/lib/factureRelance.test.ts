import { describe, expect, it } from "vitest";
import {
  aideDestinataire, annoncerRelanceNotee, compteLaRelance, destinataireRelance, ecouterRelanceFacture, ecouterRelanceNotee,
  emailValide, fermerRelanceFacture, ouvrirRelanceFacture, relanceFactureOuverte, rouvrirRelanceFacture, type RelanceDemande,
} from "./factureRelance";

// Noms et adresses fictifs.
const contacts = [
  { brand: "Fitaya", email: "lena.createur@exemple.fr", person: "Léna", creator: "Léna Morel" },
  { brand: "Fitaya", email: "compta@fitaya.exemple", person: "Paul Durand", creator: null },
  { brand: "Kerala", email: "", person: "Sans adresse", creator: null },
];

const demande = (ref: string): RelanceDemande => ({
  invoice: { id: ref, ref, party: "Fitaya × Léna", amount: "1000", date: "2026-11-01", status: "attente", creator: "Léna Morel" },
  genre: "relance",
  subject: `Relance : facture ${ref}`,
  body: "Bonjour,",
});

describe("destinataire d'une relance de facture", () => {
  it("l'adresse saisie sur la facture d'abord", () => {
    expect(destinataireRelance(" Compta@Marque.exemple ", contacts, "Fitaya × Léna")).toEqual({ to: "compta@marque.exemple", origine: "facture" });
  });

  it("sinon le contact agence de la marque dans Contacts (pas celui d'un créateur)", () => {
    const d = destinataireRelance("", contacts, "Fitaya × Léna");
    expect(d.to).toBe("compta@fitaya.exemple");
    expect(d.origine).toBe("contact");
    expect(aideDestinataire(d, "Fitaya × Léna")).toBe("Contact Fitaya : Paul Durand (page Contacts).");
  });

  it("une adresse de facture illisible ne bloque pas le repli sur Contacts", () => {
    expect(destinataireRelance("pas une adresse", contacts, "FITAYA x Léna").to).toBe("compta@fitaya.exemple");
  });

  it("sinon un champ vide, avec la consigne de saisir l'adresse", () => {
    const d = destinataireRelance(undefined, contacts, "Kerala × Noa");
    expect(d).toEqual({ to: "", origine: "aucune" });
    expect(aideDestinataire(d, "Kerala × Noa")).toBe("Aucune adresse sur la facture ni dans Contacts pour Kerala : saisis-la.");
    expect(aideDestinataire({ to: "", origine: "aucune" }, "")).toBe("Aucune adresse sur la facture ni dans Contacts : saisis-la.");
    expect(aideDestinataire({ to: "a@b.fr", origine: "facture" }, "Kerala")).toBe("Adresse saisie sur la facture.");
  });

  it("reconnaît une adresse valide", () => {
    expect(emailValide("a@b.fr")).toBe(true);
    expect(emailValide("a@b")).toBe(false);
    expect(emailValide("a b@c.fr")).toBe(false);
    expect(emailValide(null)).toBe(false);
  });
});

describe("compteur de relances", () => {
  it("compté seulement quand le mail est vraiment parti", () => {
    expect(compteLaRelance("relance", "envoye")).toBe(true);
    expect(compteLaRelance("relance", "confirme")).toBe(true);
    expect(compteLaRelance("relance", "ouvert")).toBe(false);
    expect(compteLaRelance("relance", "annule")).toBe(false);
    expect(compteLaRelance("relance", "echec")).toBe(false);
  });

  it("un rappel avant l'échéance n'est jamais compté", () => {
    expect(compteLaRelance("rappel", "envoye")).toBe(false);
    expect(compteLaRelance("rappel", "confirme")).toBe(false);
  });

  it("les pages ouvertes reçoivent la table à jour", () => {
    const vu: unknown[] = [];
    const off = ecouterRelanceNotee((r) => vu.push(r));
    annoncerRelanceNotee({ f1: { last: "2026-11-30", count: 2 } });
    off();
    annoncerRelanceNotee({ f2: { last: "2026-11-30", count: 1 } });
    expect(vu).toEqual([{ f1: { last: "2026-11-30", count: 2 } }]);
  });
});

describe("fenêtre de relance unique", () => {
  it("s'ouvre, se remplace et se ferme", () => {
    const vu: (string | null)[] = [];
    const off = ecouterRelanceFacture((d) => vu.push(d?.invoice.ref ?? null));
    ouvrirRelanceFacture(demande("2026-101"));
    ouvrirRelanceFacture(demande("2026-102"));
    expect(relanceFactureOuverte()?.invoice.ref).toBe("2026-102");
    fermerRelanceFacture();
    fermerRelanceFacture(); // déjà fermée : personne n'est dérangé
    off();
    expect(vu).toEqual([null, "2026-101", "2026-102", null]);
  });

  it("se rouvre après un envoi annulé seulement si aucune autre n'est ouverte", () => {
    expect(rouvrirRelanceFacture(demande("2026-103"))).toBe(true);
    expect(rouvrirRelanceFacture(demande("2026-104"))).toBe(false);
    expect(relanceFactureOuverte()?.invoice.ref).toBe("2026-103");
    fermerRelanceFacture();
    expect(relanceFactureOuverte()).toBeNull();
  });
});
