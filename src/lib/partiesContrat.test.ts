import { describe, expect, it } from "vitest";
import { agenceDe } from "../../supabase/functions/_shared/contractSettings.ts";
import { cleNom, coordsConnues, coordsPropres, manquesParties, phraseParties, tapeesPour, type Coords, type SourcesCoords } from "./partiesContrat";

const agence = { ...agenceDe(null), entrepreneur: "Jean Exemple", siret: "12345678900012", adresse: "1 rue de la Démo, 69001 Lyon" };
const complet: Coords = {
  marqueSociete: "Maison Alba SAS", marqueSiren: "123456789", marqueAdresse: "8 rue du Test, 75001 Paris", marqueMail: "camille@maison-alba.test", marquePays: "France", marqueSignataire: "Camille Exemple, directrice",
  ctAdresse: "3 rue des Lilas, 69003 Lyon", ctMail: "lena@exemple.test", ctPays: "Suisse", ctSiret: "987 654 321 00019",
};
const vide: SourcesCoords = { contrats: [], representations: [], factures: {}, createurs: [], contacts: [] };

describe("phraseParties", () => {
  it("garde la phrase courte sans coordonnées", () => {
    expect(phraseParties({ ugc: false, marque: "Maison Alba", createur: "Léna Essai", agence })).toBe("Entre Maison Alba (l'Annonceur) et Léna Essai, représenté(e) par TTP Creators (l'Agent).");
    expect(phraseParties({ ugc: true, marque: "", createur: "Léna Essai", coords: { marqueMail: "  " }, agence })).toBe("Entre [Client] (le Client) et Léna Essai (Créateur UGC), via TTP Creators.");
  });
  it("donne à chacun son paragraphe, avec l'adresse, le mail et le pays", () => {
    const [marque, createur, agent] = phraseParties({ ugc: false, marque: "Maison Alba", createur: "Léna Essai", coords: complet, agence }).split("\n\n");
    expect(marque).toBe("Entre Maison Alba SAS (marque Maison Alba), SIREN 123 456 789, 8 rue du Test, 75001 Paris, camille@maison-alba.test, résidence fiscale : France, représentée par Camille Exemple, directrice, ci-après « l'Annonceur »,");
    expect(createur).toBe("Léna Essai, SIRET 987 654 321 00019, 3 rue des Lilas, 69003 Lyon, lena@exemple.test, résidence fiscale : Suisse, ci-après « le Créateur »,");
    expect(agent).toContain("et Jean Exemple, entrepreneur individuel sous le nom TTP Creators, SIRET 123 456 789 00012, 1 rue de la Démo, 69001 Lyon");
    expect(agent).toMatch(/ci-après « l'Agent »\.$/);
  });
  it("laisse un numéro étranger ou un statut tel quel", () => {
    expect(phraseParties({ ugc: false, marque: "Alba", createur: "Léna", coords: { marqueSiren: "CHE-123.456.789", ctSiret: "auto-entrepreneur" }, agence })).toMatch(/Alba, CHE-123\.456\.789, ci-après[\s\S]*Léna, auto-entrepreneur, ci-après/);
  });
});

describe("manquesParties", () => {
  it("dit ce qui manque, par personne", () => {
    expect(manquesParties({ marque: "Maison Alba", createur: "Léna Essai", coords: complet, agence })).toEqual([]);
    expect(manquesParties({ marque: "Maison Alba", createur: "Léna Essai", coords: { ...complet, marqueMail: "", ctPays: " " }, agence: { ...agence, adresse: "" } })).toEqual([
      "Maison Alba : mail",
      "Léna Essai : pays de résidence fiscale",
      "TTP Creators : adresse (Contrats › Modèles)",
    ]);
  });
});

describe("coordsConnues", () => {
  const sources: SourcesCoords = {
    contrats: [
      { ts: 1, brand: "Maison Alba", ctName: "Noé Essai", form: { coords: { marqueAdresse: "ancienne adresse", ctPays: "Belgique" } } },
      { ts: 5, brand: "maison alba", ctName: "Léna Essai", form: { coords: { marquePays: "France", ctPays: "Suisse", ctAdresse: "Chez l'agence" } } },
      { ts: 9, brand: "Maison Alba", ctName: "Léna Essai", form: {} },
    ],
    representations: [{ creator: "Noé Essai", config: { talentPays: "France", talentAdresse: "5 rue du Port" } }],
    factures: {
      a: { clientName: "Maison Alba SAS", clientAddress: "8 rue du Test", clientSiret: "123 456 789 00012", clientEmail: "compta@maison-alba.test", issueDate: "2026-11-02" },
      b: { clientName: "Maison Alba", clientAddress: "vieille rue", issueDate: "2026-01-02" },
      c: { clientName: "Maison Alba", clientAddress: "commission", issueDate: "2026-12-02", kind: "commission" },
    },
    createurs: [{ name: "Léna Essai", address: "3 rue des Lilas", siren: "987654321", email_pro: "lena@exemple.test" }, { name: "Noé Essai", address: null, siren: null, email_pro: null }],
    contacts: [{ brand: "Maison Alba", email: "perso@exemple.test", creator: "Léna Essai" }, { brand: "MAISON ALBA", email: "camille@maison-alba.test", creator: null }],
  };
  it("prend le dernier contrat, puis la facture et le contact", () => {
    expect(coordsConnues(sources, "Léna Essai", "Maison Alba")).toEqual({
      marqueSociete: "Maison Alba SAS", marqueSiren: "123456789", marqueAdresse: "8 rue du Test", marqueMail: "camille@maison-alba.test", marquePays: "France",
      ctAdresse: "Chez l'agence", ctSiret: "987654321", ctMail: "lena@exemple.test", ctPays: "Suisse",
    });
  });
  it("complète le créateur avec son contrat de représentation", () => {
    expect(coordsConnues({ ...sources, contrats: [] }, "Noé Essai", "")).toEqual({ ctPays: "France", ctAdresse: "5 rue du Port" });
  });
  it("ne confond pas deux marques, et ne casse pas sur des données vides", () => {
    expect(coordsConnues(sources, "Personne", "Maison Albatros")).toEqual({});
    expect(coordsConnues({ ...vide, contrats: null, factures: "x" }, "Léna Essai", "Alba")).toEqual({});
  });
});

it("tapeesPour : changer de marque n'emporte pas l'adresse de la précédente", () => {
  const t = { marque: cleNom("Maison Alba"), createur: "Léna Essai", v: { marqueAdresse: "8 rue du Test", ctPays: "" } };
  expect(tapeesPour(t, "Léna Essai", "MAISON ALBA")).toEqual({ marqueAdresse: "8 rue du Test", ctPays: "" });
  expect(tapeesPour(t, "Léna Essai", "Lumen")).toEqual({ ctPays: "" });
  expect(tapeesPour(t, "Noé Essai", "Lumen")).toEqual({});
});

it("coordsPropres : seulement ce qui est rempli", () => {
  expect(coordsPropres({ marqueMail: " a@b.test ", ctPays: "" })).toEqual({ marqueMail: "a@b.test" });
  expect(coordsPropres({ ctPays: " " })).toBeUndefined();
  expect(coordsPropres(null)).toBeUndefined();
});
