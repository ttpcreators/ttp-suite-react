import { describe, expect, it } from "vitest";
import { estAgence, prenomSalue, refusDate, refusMarque, refusPrenom } from "./controleMail.ts";

describe("prénom de la salutation", () => {
  it("lu en tête, sans les formules", () => {
    expect(prenomSalue("Bonjour Léa,\n\nVoici…")).toBe("lea");
    expect(prenomSalue("\nHello Julie !")).toBe("julie");
    expect(prenomSalue("Bonjour à tous,")).toBeNull();
    expect(prenomSalue("Bonjour,")).toBeNull();
    expect(prenomSalue("Merci Léa")).toBeNull();
  });
  it("refusé seulement quand le destinataire a un nom connu qui ne colle pas", () => {
    expect(refusPrenom("Bonjour Léa,", [{ email: "julie@nova.fr", noms: ["Julie Martin"] }])).toContain("salue « Lea »");
    expect(refusPrenom("Bonjour Julie,", [{ email: "julie@nova.fr", noms: ["Julie Martin"] }])).toBeNull();
    expect(refusPrenom("Bonjour Julie,", [{ email: "julie.martin@nova.fr", noms: [] }])).toBeNull();
    expect(refusPrenom("Bonjour Léa,", [{ email: "contact@nova.fr", noms: [] }])).toBeNull();
    expect(refusPrenom("Bonjour Paul,", [{ email: "julie@nova.fr", noms: ["Julie"] }, { email: "paul@nova.fr", noms: [] }])).toBeNull();
  });
});

describe("marque", () => {
  const connues = ["Nova", "Filaya", "Opale Air"];
  it("une autre marque sans la sienne : refusé", () => {
    expect(refusMarque("Votre collab", "Voici la vidéo Filaya validée.", "Nova", connues)).toContain("parle de Filaya");
  });
  it("sa marque citée, marque inconnue, ou pas de fiche : rien", () => {
    expect(refusMarque("Nova × Léa", "Comme pour Filaya, on peut faire un reel.", "Nova", connues)).toBeNull();
    expect(refusMarque("Bonjour", "Voici la vidéo.", "Nova", connues)).toBeNull();
    expect(refusMarque("Bonjour", "Voici la vidéo Filaya.", "", connues)).toBeNull();
    // Une fiche créée depuis un mail : l'adresse à la place de la marque.
    expect(refusMarque("Bonjour", "Voici la vidéo Filaya.", "julie@nova.test", connues)).toBeNull();
    expect(refusMarque("Bonjour", "Voici la vidéo Nova.", "Nova Paris", connues)).toBeNull();
  });
});

describe("agence", () => {
  it("reconnaît une agence par l'étiquette, la fonction ou le nom", () => {
    expect(estAgence({ tag: "Agence", role: "", brand: "Studio Lune" })).toBe(true);
    expect(estAgence({ tag: "", role: "Consultante Influence Senior Agence RP", brand: "Atelier Nord" })).toBe(true);
    expect(estAgence({ tag: "", role: "", brand: "Tamaris Agency" })).toBe(true);
    expect(estAgence({ tag: "Marque", role: "Responsable communication", brand: "Nova Paris" })).toBe(false);
    expect(estAgence({ tag: "", role: "Directrice", brand: "Agencement Pro" })).toBe(false);
  });
});

describe("jour et date", () => {
  const auj = new Date(Date.UTC(2026, 11, 1)); // mardi 1er décembre 2026
  it("jour faux : refusé, avec le bon jour", () => {
    expect(refusDate("", "On publie jeudi 12 ?", auj)).toContain("le 12 décembre 2026 est un samedi");
    expect(refusDate("Tournage lundi 8 janvier", "", auj)).toContain("le 8 janvier 2027 est un vendredi");
  });
  it("jour juste ou rien à vérifier : rien", () => {
    expect(refusDate("", "On publie jeudi 10 décembre à 18 h.", auj)).toBeNull();
    expect(refusDate("", "Rendez-vous vendredi 4.", auj)).toBeNull();
    expect(refusDate("", "Lundi prochain, ou le 12.", auj)).toBeNull();
    expect(refusDate("", "Le mardi 1er décembre", auj)).toBeNull();
  });
});
