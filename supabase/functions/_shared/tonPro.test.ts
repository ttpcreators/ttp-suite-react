import { describe, expect, it } from "vitest";
import { refusTon, tonFamilier } from "./tonPro.ts";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { tonFamilier as tonAlfred } from "../../../agents/alfred/texte.mjs";

const FAUX = ["Hello ma belle !", "Hellooo Léna", "Hello Lenaaa", "Coucou toi", "hellooo la star", "Como estaaaa", "Como estas Léa ?", "Ma chérie, ta vidéo", "Hey girl"];
const JUSTES = ["Hello Léa, ta vidéo est validée.", "Bonjour Julie,", "Voici www.site.fr et julie@aaa.fr", "La belle saison arrive", "Produits pour bébé", "Merci beaucoup !"];

describe("tonFamilier", () => {
  it("les familiarités de la liste de Marc sont arrêtées", () => {
    for (const t of FAUX) expect(tonFamilier(t), t).not.toBeNull();
  });
  it("un ton chaleureux mais pro passe", () => {
    for (const t of JUSTES) expect(tonFamilier(t), t).toBeNull();
  });
  it("la copie d'Alfred (texte.mjs) répond pareil", () => {
    for (const t of [...FAUX, ...JUSTES]) expect(tonAlfred(t), t).toBe(tonFamilier(t));
  });
  it("le refus dit quoi et comment faire", () => {
    expect(refusTon("Hello ma belle")).toContain("« Hello Léa, »");
    expect(refusTon("Hello Léa")).toBeNull();
  });
});
