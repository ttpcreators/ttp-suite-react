import { describe, expect, it } from "vitest";
import { alerteEnvoi, envoiArgent, lienEnvoi, lireDemande, lireJeton, objetEnvoi } from "./envoi.ts";

const J = "3fa9c1d27b60a1b2c3d4e5f6";
describe("documents envoyés par lien", () => {
  it("un lien lisible, dont le code se relit", () => {
    expect(lienEnvoi({ type: "facture", ref: "2026-014", marque: "Halto" }, J)).toBe(`https://app.ttpcreators.pro/recu/?facture-2026-014-${J}`);
    expect(lienEnvoi({ type: "brief", createur: "Léna Essai" }, J)).toBe(`https://app.ttpcreators.pro/recu/?brief-lena-essai-${J}`);
    expect(lienEnvoi({ type: "contrat", vers: "createur", marque: "Côte & Mer", createur: "Léna Essai" }, J)).toContain("?contrat-cote-mer-");
    for (const createur of ["Léna Essai", "東京", "x".repeat(90), ""]) expect(lireJeton(lienEnvoi({ type: "contrat", createur }, J).split("?")[1])).toBe(J);
    for (const non of ["", J.slice(1), `${J}%`, `a_b-${J}`, `${"a".repeat(41)}-${J}`, null]) expect(lireJeton(non)).toBeNull();
  });
  it("le document dit avec les mots de celui qui l'ouvre", () => {
    expect(objetEnvoi({ type: "facture", ref: "2026-014" }, false)).toBe("la facture 2026-014");
    expect(objetEnvoi({ type: "facture", ref: "2026-014" }, true)).toBe("invoice 2026-014");
    expect(objetEnvoi({ type: "contrat", createur: "Léna Essai", marque: "Halto" }, false)).toBe("le contrat avec Léna Essai");
    expect(objetEnvoi({ type: "brief", vers: "createur", createur: "Léna Essai", marque: "Halto" }, true)).toBe("the brief with Halto");
    expect(objetEnvoi({ type: "bilan" }, false)).toBe("le bilan de campagne");
  });
  it("lit une demande, refuse le reste", () => {
    expect(lireDemande({ c: J, geste: "confirmer", nom: "  Julie\n<b>Martin " })).toEqual({ geste: "confirmer", jeton: J, nom: "Julie b Martin" });
    expect(lireDemande({ c: `facture-1-${J}`, geste: "annuler" })).toEqual({ geste: "annuler", jeton: J });
    expect(lireDemande({ c: J, geste: "confirmer", nom: " " })).toEqual({ erreur: "nom" });
    expect(lireDemande({ c: J, geste: "ouvrir" })).toEqual({ erreur: "geste" });
    expect(lireDemande({ c: "x", geste: "annuler" })).toEqual({ erreur: "lien" });
    expect(lireDemande(null)).toEqual({ erreur: "lien" });
  });
  it("la notification ne dit ni montant ni nom de visiteur", () => {
    expect(alerteEnvoi({ type: "facture", ref: "2026-014", marque: "Halto" })).toEqual({ title: "Facture 2026-014 : bien reçue", body: "Halto vient de confirmer." });
    expect(alerteEnvoi({ type: "brief", vers: "createur", createur: "Léna Essai", marque: "Halto" }).body).toBe("Léna Essai vient de confirmer.");
    expect([envoiArgent("devis"), envoiArgent("contrat")]).toEqual([true, false]);
  });
});
