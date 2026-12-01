import { describe, expect, it } from "vitest";
import { autresCites, createursDestinataires, refusMailCreateur } from "./mailCreateur.ts";

const roster = ["Léa Exemple", "Léna Test", "Zoé Fictive", "Léa Autre"];
const fiches = [{ name: "Léa Exemple", email: "lea.exemple@exemple.fr" }, { name: "Léna Test", email_pro: "lena.pro@exemple.fr" }];

describe("createursDestinataires", () => {
  it("par adresse perso ou pro, sans majuscules", () => {
    expect(createursDestinataires(fiches, ["Léa <LEA.exemple@exemple.fr>", "julie@nova.fr"]).map((c) => c.name)).toEqual(["Léa Exemple"]);
    expect(createursDestinataires(fiches, ["lena.pro@exemple.fr"]).map((c) => c.name)).toEqual(["Léna Test"]);
    expect(createursDestinataires(fiches, ["julie@nova.fr"])).toEqual([]);
  });
});

describe("autresCites", () => {
  it("nom complet, ou prénom porté par un seul créateur", () => {
    expect(autresCites("La collab de Léna Test avance", roster, ["Léa Exemple"])).toEqual(["Léna Test"]);
    expect(autresCites("Comme Zoé la semaine dernière", roster, ["Léa Exemple"])).toEqual(["Zoé Fictive"]);
    // « Léa » est porté par deux créateurs et par la lectrice : jamais compté.
    expect(autresCites("Bonjour Léa, ta vidéo est validée", roster, ["Léa Exemple"])).toEqual([]);
  });
});

describe("refusMailCreateur", () => {
  const base = { lecteurs: ["Léa Exemple"], roster, objet: "Ta collab Nova" };
  it("rien à redire : null", () => {
    expect(refusMailCreateur({ ...base, texte: "Bonjour Léa, Nova a validé ta vidéo." })).toBeNull();
    expect(refusMailCreateur({ ...base, lecteurs: [], texte: "Léna touche 900 €" })).toBeNull();
  });
  it("un autre créateur ou une commission : refusé", () => {
    expect(refusMailCreateur({ ...base, texte: "Léna Test a fait pareil." })).toContain("un autre créateur (Léna Test)");
    expect(refusMailCreateur({ ...base, texte: "Notre commission est de 20 %." })).toContain("un taux de commission");
  });
  it("un montant : refusé, sauf montant_ok", () => {
    expect(refusMailCreateur({ ...base, texte: "Ton cachet est de 800 €." })).toContain("montant_ok");
    expect(refusMailCreateur({ ...base, texte: "Ton cachet est de 800 €.", montantOk: true })).toBeNull();
    expect(refusMailCreateur({ ...base, texte: "Léna touche 900 €.", montantOk: true })).toContain("Léna Test");
  });
});
