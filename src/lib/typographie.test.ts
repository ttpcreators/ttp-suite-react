import { describe, expect, it } from "vitest";
import { insecables } from "./typographie";

const vu = (s: string) => insecables(s).replace(/\u00a0/g, "_");

describe("espaces insécables", () => {
  it("un signe reste avec son mot, même quand React coupe le texte en morceaux", () => {
    expect(vu("Tu le montres ? Écris « Produit offert ».")).toBe("Tu le montres_? Écris «_Produit offert_».");
    expect(vu(" %")).toBe("_%");
    expect(vu("« ")).toBe("«_");
    expect(vu("Reel · 3 stories")).toBe("Reel_· 3 stories");
  });
  it("les montants et les mesures", () => {
    expect(vu("Total 1 234 567,89 € HT sur 5 jours")).toBe("Total 1_234_567,89_€_HT sur 5_jours");
    expect(vu("Vidéo de 30 s, 25 Mo")).toBe("Vidéo de 30_s, 25_Mo");
  });
  it("les dates", () => {
    expect(vu("la dernière le 28 déc. à 11:00")).toBe("la dernière le 28_déc. à 11:00");
    expect(vu("Paid on 29 Nov")).toBe("Paid on 29_Nov");
  });
  it("laisse le reste : téléphone, mots qui commencent comme une unité", () => {
    expect(vu("06 12 34 56 78")).toBe("06 12 34 56 78");
    expect(vu("2 hommes, 3 marques, 4 maisons")).toBe("2 hommes, 3 marques, 4 maisons");
  });
});
