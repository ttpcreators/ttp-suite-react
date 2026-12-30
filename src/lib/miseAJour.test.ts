import { describe, expect, it } from "vitest";
import projet from "../../ios/App/App.xcodeproj/project.pbxproj?raw";
import fichier from "../../public/app-iphone.json?raw";
import { aMettreAJour, lireVersionPubliee, plusRecente } from "./miseAJour";

describe("version publiée de l'app iPhone", () => {
  it("lit le numéro, et rien d'autre", () => {
    expect(lireVersionPubliee({ version: "1.2" })).toBe("1.2");
    expect(lireVersionPubliee({ version: "1.2.3" })).toBe("1.2.3");
    for (const x of [null, undefined, "1.2", {}, { version: 1.2 }, { version: "" }, { version: "1.2 bêta" }, { version: "1.2.3.4" }]) expect(lireVersionPubliee(x)).toBeNull();
  });

  it("compare des numéros, pas des textes", () => {
    expect(plusRecente("1.1", "1.0")).toBe(true);
    expect(plusRecente("1.10", "1.9")).toBe(true);
    expect(plusRecente("2.0", "1.9.9")).toBe(true);
    expect(plusRecente("1.0.1", "1.0")).toBe(true);
  });

  it("ne propose rien si l'app est à jour, en avance, ou si un numéro est illisible", () => {
    expect(plusRecente("1.0", "1.0")).toBe(false);
    expect(plusRecente("1.0", "1")).toBe(false);
    expect(plusRecente("1.0", "1.1")).toBe(false);
    expect(plusRecente("", "1.0")).toBe(false);
    expect(plusRecente("1.1", "")).toBe(false);
  });
});

describe("faut-il proposer la mise à jour ?", () => {
  const app = { version: "1.0", essai: false };
  it("oui, si l'App Store a plus récent", () => {
    expect(aMettreAJour(app, { version: "1.1" })).toBe(true);
  });
  it("non, si l'app est à jour, si c'est une version d'essai, ou si on ne sait pas", () => {
    expect(aMettreAJour(app, { version: "1.0" })).toBe(false);
    expect(aMettreAJour({ version: "1.0", essai: true }, { version: "1.1" })).toBe(false);
    expect(aMettreAJour(null, { version: "1.1" })).toBe(false); // app d'avant la pastille : le pont ne répond pas
    expect(aMettreAJour(app, null)).toBe(false);
    expect(aMettreAJour(app, "<!doctype html>")).toBe(false);
  });
});

describe("public/app-iphone.json", () => {
  const publiee = lireVersionPubliee(JSON.parse(fichier));
  const numeros = [...new Set([...projet.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map((m) => m[1]))];

  it("l'app et ses widgets portent le même numéro", () => {
    expect(numeros).toHaveLength(1);
  });

  // Un numéro publié trop tôt (ou mal tapé) afficherait à tout le monde une mise à jour introuvable.
  it("n'annonce jamais une version que le projet iPhone n'a pas encore", () => {
    expect(publiee).not.toBeNull();
    expect(plusRecente(publiee!, numeros[0])).toBe(false);
  });
});
