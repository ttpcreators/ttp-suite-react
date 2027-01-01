import { describe, expect, it } from "vitest";
import { lirePage, nouvellePage, changerLanguePage, resteFrancais, pagePublique, lienPage, problemes } from "./pageVente.ts";
import { enLangue, texteDepart } from "./pageVenteLangue.ts";

const ligne = { id: "00000000-0000-4000-8000-000000000001", name: "NINA VALOIS", handle: "ninavalois.demo", niche: "Running", ig: { ok: "2026-12-29T06:00:00Z", followers: 184000, vues: { mediane: 77000, reels: 12, proches: 12, le: "2026-12-29" } } };
const page = (langue: "fr" | "en") => nouvellePage({ marque: "Maison Alba", jour: "2026-12-29", langue, createurs: [{ ligne, prix: { trois: 3000, un: 1200 }, reel: 1000 }], bareme: { paidPct: 30, rightsPct: 20, exclRestrictedPct: 25 } });

describe("une page de vente en anglais", () => {
  it("n'a plus aucun texte de départ en français", () => {
    const p = page("en");
    expect(p.langue).toBe("en");
    expect(resteFrancais(p)).toEqual([]);
    expect(p.formules[1].mois).toEqual(["January", "February"]);
    expect(p.createurs[0].chiffres.map((c) => c.valeur)).toEqual(["184,000 followers", "77,000 views", "€12.99 per 1,000 views", "12 videos out of 12"]);
    // Il ne manque que les idées et les prix des formules sans tarif : rien en français, rien d'interne.
    expect(problemes(p, "2026-12-29").join(" | ")).toMatch(/^Prix manquant pour Nina Valois : .+ \| Nina Valois n'a aucune idée complète[^|]+ \| Les prix à l'unité de Nina Valois manquent[^|]+$/);
  });
  it("revient au français mot pour mot", () => {
    const sans = (p: ReturnType<typeof page>) => ({ ...p, createurs: p.createurs.map((c) => ({ ...c, chiffres: [] })) });
    expect(sans(changerLanguePage(page("en"), "fr"))).toEqual(sans(page("fr")));
  });
  it("garde ce qui est écrit à la main, et le signale", () => {
    const p = page("fr");
    p.formules[0].phrase = "Notre préférée pour votre lancement.";
    const e = changerLanguePage(p, "en");
    expect(e.formules[0].phrase).toBe("Notre préférée pour votre lancement.");
    expect(resteFrancais(e)).toEqual(["Notre préférée pour votre lancement."]);
  });
  it("ne traduit ni la marque, ni le nom, ni la note", () => {
    const p = { ...page("fr"), marque: "Une vidéo", note: "Trois mois" };
    const e = changerLanguePage(p, "en");
    expect([e.marque, e.note, e.createurs[0].nom]).toEqual(["Une vidéo", "Trois mois", "Nina Valois"]);
  });
  it("une page d'avant reste en français", () => {
    expect(lirePage({ marque: "X" }).langue).toBe("fr");
    expect(pagePublique(lirePage({})).langue).toBe("fr");
    expect(lirePage({ langue: "en" }).titres.suite).toEqual({ fin: "Everything is", gras: "included" });
    expect(enLangue({ fin: "Une question", gras: "avant de choisir ?" }, "en")).toEqual({ fin: "A question", gras: "before you choose?" });
  });
  it("le lien dit la langue", () => {
    expect(lienPage("3fa9c1d27b60", "Halto", "en")).toContain("?halto-3fa9c1d27b60&l=en");
    expect(texteDepart("Texte libre", "en")).toBe("Texte libre");
    expect(enLangue({ id: "Une vidéo", nom: "Une vidéo" }, "en")).toEqual({ id: "Une vidéo", nom: "One video" });
  });
});
