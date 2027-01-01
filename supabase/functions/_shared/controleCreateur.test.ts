import { describe, expect, it } from "vitest";
import { refusAbonnes, refusCompte, refusLienPersonnel } from "./controleCreateur.ts";
import type { FicheRoster } from "./mediakitControle.ts";

const ok = "2027-01-01T08:00:00Z";
const auj = new Date("2027-01-01T12:00:00Z");
const zoe: FicheRoster = { name: "Zoé Martin", handle: "@zoemrt", instagram: "@zoemrt_", tiktok: "@zoemrt", ig: { followers: 84000, ok }, tt: { followers: 151200, ok } };
const paul: FicheRoster = { name: "PAUL HALTO", handle: "@paul.halto", instagram: "https://www.instagram.com/paul.halto/", tiktok: "", ig: { followers: 5900, ok } };
const lea: FicheRoster = { name: "Léa Nord", handle: "@leanord", instagram: "leanord", tiktok: "@lea_nord", ig: { followers: 24000, ok } };
const roster = [zoe, paul, lea];

describe("le compte écrit dans le texte", () => {
  it("un signe oublié, le @ d'un autre réseau ou une faute de frappe : refusé, avec le bon lien", () => {
    expect(refusCompte("Son profil : https://www.instagram.com/zoemrt", roster)).toContain("https://www.instagram.com/zoemrt_");
    expect(refusCompte("instagram.com/paulhalto/", roster)).toContain("paul.halto");
    expect(refusCompte("instagram.com/paul.haltto", roster)).toContain("PAUL HALTO");
    expect(refusCompte("Voici @le.anord", roster)).toContain("@leanord sur Instagram");
  });
  it("les bons comptes, les posts, les marques et les adresses mail passent", () => {
    for (const t of ["instagram.com/zoemrt_", "https://instagram.com/zoemrt_.", "tiktok.com/@zoemrt", "@zoemrt et @zoemrt_", "instagram.com/reel/DhFicFWIB-B", "https://www.instagram.com/novaparis", "paul@halto.fr", "contact@leanord.fr", "@lea_nord", ""])
      expect(refusCompte(t, roster)).toBeNull();
  });
});

describe("le nombre d'abonnés écrit dans le texte", () => {
  const r = (t: string, qui = [zoe]) => refusAbonnes(t, qui, roster, [], auj);
  it("faux sur le réseau cité, ou sur tous", () => {
    expect(r("Paul est suivi par 210 K abonnés sur Instagram.", [paul])).toContain("5,9");
    expect(r("Zoé : 151k followers on Instagram")).toContain("« 151k followers »");
    expect(r("Zoé : 151,2 K abonnés sur Instagram")).toContain("84");
    expect(r("Zoé, 1,2 million d'abonnés")).toContain("Zoé Martin");
    expect(r("Zoé has 400,000 followers on TikTok")).toContain("TikTok");
  });
  it("juste, arrondi, ou total des réseaux", () => {
    for (const t of ["Zoé : 84 K abonnés Instagram et 151,2 K abonnés TikTok", "Zoé, 84 000 abonnés", "près de 235 K abonnés au total", "86k followers on Instagram", "plus de 81 000 abonnés"]) expect(r(t)).toBeNull();
  });
  it("un gain, un seuil ou un objectif n'est pas son audience", () => {
    for (const t of ["Cette vidéo t'a apporté 1 200 abonnés", "+300 abonnés cette semaine", "500 abonnés de plus", "Nous cherchons des profils à partir de 10 000 abonnés", "bientôt le cap des 200 000 abonnés", "elle a gagné 4 000 abonnés en un mois"]) expect(r(t)).toBeNull();
  });
  it("se tait quand on ne sait pas de qui, ou sans relevé récent", () => {
    expect(r("Deux profils, 12 K abonnés chacun", [zoe, paul])).toBeNull();
    expect(r("Léa Nord (24 K abonnés)", [zoe])).toBeNull();
    expect(r("Léa, 80 K abonnés", [lea])).toBeNull(); // son TikTok n'est pas relevé : 80 K peut être là
    expect(r("Léa, 80 K abonnés sur Instagram", [lea])).toContain("24");
    expect(refusAbonnes("Paul, 210 K abonnés", [{ ...paul, ig: { followers: 5900, ok: "2026-09-01T00:00:00Z" } }], roster, [], auj)).toBeNull();
    expect(r("210 K abonnés", [])).toBeNull();
  });
  it("l'audience de la marque n'est pas la sienne", () => {
    for (const t of ["Votre compte, 80 K abonnés sur Instagram", "Novaparis a 12 K abonnés sur Instagram", "Zoé aime Halto, 12 K abonnés sur Instagram"]) expect(refusAbonnes(t, [zoe], roster, [], auj, "Halto")).toBeNull();
    for (const t of ["• Instagram : 12 K abonnés", "Elle a 12 K abonnés sur Instagram", "12 K abonnés Instagram"]) expect(refusAbonnes(t, [zoe], roster, [], auj, "Halto")).toContain("Zoé");
  });
  it("plusieurs créateurs : chacun son chiffre, sur sa ligne", () => {
    expect(r("Zoé Martin : 84 K abonnés sur Instagram\nPaul Halto : 84 K abonnés sur Instagram", [zoe, paul])).toContain("PAUL HALTO");
    expect(r("Zoé Martin (84 K abonnés Instagram), Paul Halto (5,9 K abonnés Instagram)", [zoe, paul])).toBeNull();
  });
});

describe("le lien de connexion personnel", () => {
  const lien = "https://app.ttpcreators.pro/relier/?instagram-paul-halto-3fa9c1d27b60";
  it("celui d'un autre est refusé, le sien passe", () => {
    expect(refusLienPersonnel(`Voici ton lien : ${lien}`, ["Zoé Martin"])).toContain("paul halto");
    expect(refusLienPersonnel(`Voici ton lien : ${lien}`, ["Paul Halto"])).toBeNull();
    expect(refusLienPersonnel("https://app.ttpcreators.pro/document/?contrat-halto-3fa9c1d27b60", ["Zoé Martin"])).toBeNull();
    expect(refusLienPersonnel(lien, [])).toBeNull();
  });
});
