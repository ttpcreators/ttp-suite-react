import { describe, expect, it } from "vitest";
import { abonnesAnnonces, bioPerimee, controlerBios, corrigerBio, texteBio } from "./mediakitBio.ts";

// Créateurs et chiffres inventés.
const KIT = { instagram: 241_000, tiktok: 52_300 };
const lus = (s: string) => abonnesAnnonces(s).map((n) => [n.valeur, n.reseaux.join("+")]);
const corrige = (bio: string, abonnes: Record<string, number> = KIT, langue: "fr" | "en" = "fr") =>
  bioPerimee(bio, abonnes, langue).reduceRight((t, b) => corrigerBio(t, b) ?? t, bio);

describe("abonnesAnnonces", () => {
  it("lit toutes les formes d'un nombre", () => {
    for (const [texte, n] of [
      ["une communauté de 238 000 abonnés", 238_000],
      ["une communauté de 238 000 abonnés", 238_000],
      ["une communauté de 238.000 abonnés", 238_000],
      ["238K abonnés", 238_000],
      ["238 k abonnés", 238_000],
      ["12,5K abonné·es", 12_500],
      ["238000 abonnés", 238_000],
      ["238 mille abonnés", 238_000],
      ["1,2 million d'abonnés", 1_200_000],
      ["1.2M followers", 1_200_000],
      ["6,176 followers", 6_176],
      ["a community of 238,000", 238_000],
      ["suivie par 238 000 personnes", 238_000],
      ["850 abonnés", 850],
      ["deux cent mille abonnés", 200_000],
      ["quatre-vingt-dix mille abonnés", 90_000],
      ["un million et demi d'abonnés", 1_500_000],
      ["half a million followers", 500_000],
      ["two hundred thousand followers", 200_000],
    ] as [string, number][]) expect(lus(texte), texte).toEqual([[n, ""]]);
  });
  it("ignore ce qui n'est pas un nombre d'abonnés", () => {
    for (const t of [
      "Née en 1998, elle partage son quotidien avec ses abonnés.",
      "Depuis 2021, ses abonnés la suivent partout.",
      "Triathlète : 180 km de vélo et 42 km à pied.",
      "Sa communauté génère 238 000 vues par mois.",
      "Une audience à 79 % féminine, 25 ans en moyenne.",
      "Elle a gagné 30 000 abonnés en trois mois.",
      "Des centaines de marques, 3 univers et 2 fans inconditionnels.",
      "Compte @lina2000, créatrice à Lyon.",
      "Plus de 120 000 € de ventes pour sa communauté.",
    ]) expect(lus(t), t).toEqual([]);
  });
  it("rattache chaque nombre à son réseau", () => {
    expect(lus("238K abonnés sur Instagram et 45K sur TikTok.")).toEqual([[238_000, "instagram"], [45_000, "tiktok"]]);
    expect(lus("Instagram : 238K, TikTok : 45K abonnés")).toEqual([[238_000, "instagram"], [45_000, "tiktok"]]);
    expect(lus("238K Instagram followers")).toEqual([[238_000, "instagram"]]);
    expect(lus("Sur TikTok, elle réunit 45 000 abonnés")).toEqual([[45_000, "tiktok"]]);
    expect(lus("290K abonnés sur Instagram et TikTok")).toEqual([[290_000, "instagram+tiktok"]]);
    expect(lus("238K abonnés, elle partage ses recettes sur TikTok")).toEqual([[238_000, ""]]);
  });
});

describe("bioPerimee", () => {
  it("laisse passer un chiffre juste ou arrondi, d'un réseau ou du total", () => {
    for (const t of ["240K abonnés", "293 000 abonnés", "52K abonnés sur TikTok", "293K abonnés sur Instagram et TikTok", "plus de 200 000 abonnés", "200K+ abonnés", "245K abonnés sur Instagram"])
      expect(bioPerimee(t, KIT, "fr"), t).toEqual([]);
  });
  it("signale un chiffre périmé et dit lequel", () => {
    const [b] = bioPerimee("Lina, une communauté de 198k abonnés.", KIT, "fr");
    expect(b).toMatchObject({ ecrit: "198k", kit: 241_000, ou: "sur Instagram", remplacement: "241k" });
    expect(texteBio(b)).toBe("Bio en français : « 198k », le kit affiche 241 K sur Instagram");
  });
  it("signale un petit écart visible, pas un arrondi", () => {
    expect(bioPerimee("Suivie par 238 000 abonnés", { instagram: 244_500, tiktok: 392_000 }, "fr")).toMatchObject([{ ou: "sur Instagram", remplacement: "245 000" }]);
    expect(bioPerimee("1M abonnés", { tiktok: 1_040_000 }, "fr")).toEqual([]);
    expect(bioPerimee("4,1K abonnés", { tiktok: 4_149 }, "fr")).toEqual([]);
  });
  it("compare au réseau cité, même si un autre réseau correspond", () => {
    expect(bioPerimee("241K abonnés sur TikTok", KIT, "fr")).toMatchObject([{ ou: "sur TikTok", remplacement: "52K" }]);
  });
  it("« plus de » : périmé s'il est devenu faux ou très en dessous", () => {
    expect(bioPerimee("plus de 260 000 abonnés sur Instagram", KIT, "fr")).toHaveLength(1);
    expect(corrige("plus de 100 000 abonnés sur Instagram", { instagram: 241_900 })).toBe("plus de 241 000 abonnés sur Instagram");
  });
  it("sans chiffre dans le kit pour ce réseau, ne dit rien", () => {
    expect(bioPerimee("90K abonnés sur YouTube", KIT, "fr")).toEqual([]);
    expect(bioPerimee("90K abonnés", {}, "fr")).toEqual([]);
  });
  it("propose le même style d'écriture", () => {
    expect(corrige("198 000 abonnés sur Instagram et 30K sur TikTok.")).toBe("241 000 abonnés sur Instagram et 52K sur TikTok.");
    expect(corrige("with 6,176 followers.", { instagram: 8_432 }, "en")).toBe("with 8,432 followers.");
    expect(corrige("deux cent mille abonnés", { instagram: 241_000 })).toBe("241 000 abonnés");
    expect(corrige("1,5 million d'abonnés", { instagram: 950_200 })).toBe("950 000 abonnés");
    expect(corrige("1,5 million d'abonnés", { instagram: 2_340_000 })).toBe("2,3 millions d'abonnés");
    expect(corrige("980K abonnés", { instagram: 1_240_000 })).toBe("1,2M abonnés");
    expect(corrige("3.1k followers", { instagram: 4_260 }, "en")).toBe("4.3k followers");
  });
  it("la bio proposée ne déclenche plus d'alerte", () => {
    for (const t of ["198k abonnés", "1 million d'abonnés", "plus de 90 000 abonnés", "4 000 abonnés sur TikTok"])
      expect(bioPerimee(corrige(t), KIT, "fr"), t).toEqual([]);
  });
});

describe("controlerBios", () => {
  const platforms = [{ key: "instagram", followers: "241000" }, { key: "tiktok", followers: "52,3K" }];
  it("contrôle les deux bios", () => {
    const c = controlerBios({ bio: "198K abonnés", bioEn: "A community of 198K followers", platforms });
    expect(c.perimes.map((p) => p.langue)).toEqual(["fr", "en"]);
    expect(c.anglaiseManquante).toBe(false);
  });
  it("signale la bio anglaise manquante, sauf traduction de repli ou kit sans bio", () => {
    expect(controlerBios({ bio: "Créatrice à Lyon.", bioEn: "  ", platforms }).anglaiseManquante).toBe(true);
    expect(controlerBios({ bio: "Créatrice à Lyon." }, "A Lyon-based creator.").anglaiseManquante).toBe(false);
    expect(controlerBios({ platforms }).anglaiseManquante).toBe(false);
    expect(controlerBios(null)).toEqual({ perimes: [], anglaiseManquante: false });
  });
});

describe("corrigerBio", () => {
  it("ne touche à rien si la bio a changé entre-temps", () => {
    const [b] = bioPerimee("Lina : 198k abonnés.", KIT, "fr");
    expect(corrigerBio("Lina a changé sa bio.", b)).toBeNull();
  });
});
