import { describe, expect, it } from "vitest";
import { motsEtires, refusTon, tonFamilier } from "./tonPro.ts";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { motsEtires as motsAlfred, tonFamilier as tonAlfred } from "../../../agents/alfred/texte.mjs";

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
  it("un nom qui s'écrit avec une lettre triplée passe (25 décembre 2026)", () => {
    for (const t of ["Bonjour à toute l'équipe BRRRAVE,", "Votre mousse Grrrmousse", "La note AAA", "La gamme bbb", "Tag @sweeet_deco dans la vidéo", "avec ton « TADAMMM » du début"]) {
      expect(tonFamilier(t), t).toBeNull();
      expect(tonAlfred(t), t).toBeNull();
    }
  });
  it("les onomatopées et les vrais étirements restent refusés", () => {
    for (const t of ["Grrr", "Pfff", "Mmmm", "Grrrmousseee", "C'est suuuper", "heeey", "Trooop bien", "saluuut"]) {
      expect(tonFamilier(t), t).not.toBeNull();
      expect(tonAlfred(t), t).toBe(tonFamilier(t));
    }
  });
  it("une marque du carnet passe, sauf juste après un salut", () => {
    const marques = ["Sweeet Déco", "Lena Exemple (lenaaa)"];
    expect(tonFamilier("Léa et Sweeet : une idée pour la maison")).toContain("Sweeet");
    for (const f of [tonFamilier, tonAlfred]) {
      expect(f("Léa et Sweeet : une idée pour la maison", marques)).toBeNull();
      expect(f("Hello Lenaaa, ta vidéo est validée", marques)).toContain("Lenaaa");
      expect(f("Léa et Sweeet, c'est suuuper", marques)).toContain("suuuper");
    }
    expect(refusTon("Léa et Sweeet", marques)).toBeNull();
  });
  it("donne les mots à chercher dans le carnet, une fois chacun", () => {
    const t = "Sweeet et Sweeet, chez contact@sweeet.fr, avec la note AAA";
    expect(motsEtires(t)).toEqual(["Sweeet"]);
    expect(motsAlfred(t)).toEqual(["Sweeet"]);
  });
  it("le refus dit quoi et comment faire", () => {
    expect(refusTon("Hello ma belle")).toContain("« Hello Léa, »");
    expect(refusTon("Hello Léa")).toBeNull();
  });
});
