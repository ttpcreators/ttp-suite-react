import { describe, expect, it } from "vitest";
import { adresseAcces, aliasPossibles, choisirAlias, motDePasseInconnu, premierePorte } from "./espaceCreateur.ts";

const DOM = "agence.test";

describe("espaceCreateur : l'adresse de connexion vient de la fiche", () => {
  it("l'email perso d'abord, l'email pro en secours", () => {
    expect(adresseAcces({ email: " Lea@Exemple.com ", email_pro: "pro@exemple.com" }, DOM)).toEqual({ email: "lea@exemple.com" });
    expect(adresseAcces({ email: "", email_pro: "pro@exemple.com" }, DOM)).toEqual({ email: "pro@exemple.com" });
  });
  it("jamais une adresse de l'agence : le mail du mot de passe n'arriverait pas chez le créateur", () => {
    expect(adresseAcces({ email: "lea@agence.test" }, DOM)).toEqual({ manque: "agence" });
    expect(adresseAcces({ email: "lea@agence.test", email_pro: "lea@exemple.com" }, DOM)).toEqual({ email: "lea@exemple.com" });
  });
  it("vide ou mal écrite : dit ce qui manque", () => {
    expect(adresseAcces({}, DOM)).toEqual({ manque: "vide" });
    expect(adresseAcces({ email: "lea at exemple" }, DOM)).toEqual({ manque: "invalide" });
    expect(adresseAcces({ email: "a@exemple.com, b@exemple.com" }, DOM)).toEqual({ manque: "invalide" });
  });
});

describe("espaceCreateur : l'alias vient de son nom ou de son @", () => {
  it("prenomnom puis prenom.nom, sans accent ni majuscule", () => {
    expect(aliasPossibles({ name: "LÉA D'Exemple", handle: "@lea_ex" }, DOM)).toEqual({
      auto: ["leadexemple@agence.test", "lea.d.exemple@agence.test"],
      permis: ["leadexemple@agence.test", "lea.d.exemple@agence.test", "lea@agence.test", "leaex@agence.test"],
    });
  });
  it("un seul nom : lui, sinon son @", () => {
    expect(aliasPossibles({ name: "Zoé", handle: "zoe.officiel" }, DOM).auto).toEqual(["zoe@agence.test", "zoeofficiel@agence.test"]);
  });
  it("le premier libre ; déjà pris par un autre créateur : le suivant", () => {
    expect(choisirAlias({ name: "Léa Exemple" }, DOM, [])).toEqual({ alias: "leaexemple@agence.test" });
    expect(choisirAlias({ name: "Léa Exemple" }, DOM, ["LeaExemple@agence.test"])).toEqual({ alias: "lea.exemple@agence.test" });
    expect(choisirAlias({ name: "Léa Exemple" }, DOM, ["leaexemple@agence.test", "lea.exemple@agence.test"])).toHaveProperty("refus");
  });
  it("un alias demandé : accepté s'il vient de son nom, avec ou sans le domaine", () => {
    expect(choisirAlias({ name: "Léa Exemple" }, DOM, [], "lea")).toEqual({ alias: "lea@agence.test" });
    expect(choisirAlias({ name: "Léa Exemple" }, DOM, [], "lea@agence.test")).toEqual({ alias: "lea@agence.test" });
    expect(choisirAlias({ name: "Léa Exemple" }, DOM, ["lea@agence.test"], "lea")).toHaveProperty("refus");
  });
  it("jamais une boîte commune, un mot libre ni un autre domaine", () => {
    for (const a of ["compta", "support@agence.test", "direction", "lea@autre.test"]) expect(choisirAlias({ name: "Léa Exemple" }, DOM, [], a)).toHaveProperty("refus");
    expect(aliasPossibles({ name: "Marc Exemple" }, DOM).permis).not.toContain("marc@agence.test");
    expect(choisirAlias({ name: "Contact" }, DOM, [])).toHaveProperty("refus");
    expect(choisirAlias({ name: "😀" }, DOM, [])).toHaveProperty("refus");
  });
});

describe("espaceCreateur : aucun mot de passe ne circule", () => {
  it("long, différent à chaque fois", () => {
    const l = Array.from({ length: 20 }, motDePasseInconnu);
    expect(new Set(l).size).toBe(20);
    expect(Math.min(...l.map((x) => x.length))).toBeGreaterThanOrEqual(48);
  });
  it("la marche à suivre passe par « Mot de passe oublié ? »", () => {
    expect(premierePorte("lea@exemple.com", "https://app.test")).toMatch(/https:\/\/app\.test, écrire lea@exemple\.com, toucher « Mot de passe oublié \? »/);
  });
});
