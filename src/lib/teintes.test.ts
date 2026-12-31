import { describe, expect, it } from "vitest";
import { teinteDePage, teinteDuNom } from "./teintes";

describe("teintes", () => {
  it("donne toujours la même couleur à un nom, accents et majuscules compris", () => {
    expect(teinteDuNom("Maison Alba")).toBe(teinteDuNom("maison  alba"));
    expect(teinteDuNom("Cime Équipement")).toBe(teinteDuNom("Cime Equipement"));
  });
  it("répartit les noms sur plusieurs couleurs", () => {
    const vues = new Set(["Maison Alba", "Orizon Nutrition", "Lueur Bien-être", "Alpa Outdoor", "Studio Velta", "Brise Eyewear", "Cime Équipement"].map(teinteDuNom));
    expect(vues.size).toBeGreaterThan(3);
  });
  it("ne casse pas sur un nom vide ou une page inconnue", () => {
    expect(teinteDuNom("")).toBeTruthy();
    expect(teinteDePage("page-inconnue")).toBe("gris");
  });
});
