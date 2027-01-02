import { describe, expect, it } from "vitest";
import { blocMailRecu, expediteur, quand } from "./mailDeplie.ts";
// @ts-expect-error fichier .mjs sans types
import * as imac from "../../../agents/alfred/sources.mjs";

const T = Date.parse("2027-01-01T18:00:00Z");

describe("le mail reçu, dans la carte à valider", () => {
  it("dit qui et quand comme l'iMac", () => {
    for (const de of ["Julie Martin <julie@nova.test>", '"Zoé" <zoe@gmail.com>', "paul@vardon.test", "", "Nova"]) expect(expediteur(de), de).toBe(imac.expediteur(de));
    for (const h of [0, 1, 20, 30, 50, 24 * 40, 24 * 200, 24 * 500]) expect(quand(T - h * 3_600_000, T), String(h)).toBe(imac.quand(T - h * 3_600_000, T));
    expect(quand(T - 3_600_000, T)).toBe("aujourd'hui à 18 h 00");
  });
  it("personne n'a répondu : c'est notre dernier mail, et la carte le dit", () => {
    expect(blocMailRecu({ de: "Talent <talent@agence.test>", ts: T, texte: "Petit rappel", nous: true }, 500, T)).toBe("<b>NOTRE DERNIER MAIL</b> · aujourd'hui à 19 h 00\n<blockquote expandable>Petit rappel</blockquote>");
  });
  it("coupe entre deux mots, sans casser un caractère échappé", () => {
    const b = blocMailRecu({ de: "a@b.test", ts: 0, texte: "R&D <ok> ".repeat(300) }, 600, T);
    expect(b.length).toBeLessThanOrEqual(600);
    expect(b).toMatch(/(&amp;D|&lt;ok&gt;)…\n\[la suite avec « Voir le fil »\]<\/blockquote>$/);
  });
});
