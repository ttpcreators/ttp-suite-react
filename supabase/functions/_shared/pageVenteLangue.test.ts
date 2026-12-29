import { describe, expect, it } from "vitest";
import { lirePage, nouvellePage, changerLanguePage, resteFrancais, pagePublique, lienPage, problemes } from "./pageVente.ts";
import { enLangue, texteDepart } from "./pageVenteLangue.ts";

const ligne = { id: "00000000-0000-4000-8000-000000000001", name: "NINA VALOIS", handle: "ninavalois.demo", niche: "Running", mediakit: { platforms: [{ key: "instagram", followers: 184000, er: "5,2", avgViews: 77000 }], audience: { age: [{ label: "25-34", pct: "48" }], pays: [{ name: "Belgique", pct: "61" }] } } };
const page = (langue: "fr" | "en") => nouvellePage({ marque: "Maison Alba", jour: "2026-12-29", langue, createurs: [{ ligne, prix: { trois: 3000, deux: 2200, un: 1200 } }], bareme: { paidPct: 30, rightsPct: 20, exclRestrictedPct: 25 } });

describe("une page de vente en anglais", () => {
  it("n'a plus aucun texte de départ en français", () => {
    const p = page("en");
    expect(p.langue).toBe("en");
    expect(resteFrancais(p)).toEqual([]);
    expect(p.formules[1].mois).toEqual(["Early January", "Late January"]);
    expect(p.createurs[0].chiffres).toEqual([
      { nom: "Instagram followers", valeur: "184,000" }, { nom: "Engagement", valeur: "5.2%" },
      { nom: "Aged 25-34", valeur: "48%" }, { nom: "Audience in Belgium", valeur: "61%" },
    ]);
    expect(problemes(p, "2026-12-29")).toEqual([]);
  });
  it("revient au français mot pour mot", () => {
    expect(changerLanguePage(page("en"), "fr")).toEqual(page("fr"));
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
    expect(lirePage({ langue: "en" }).titres.question).toEqual({ fin: "A question?", gras: "" });
    expect(enLangue({ fin: "Une question", gras: "avant de choisir ?" }, "en")).toEqual({ fin: "A question", gras: "before you choose?" });
  });
  it("le lien dit la langue", () => {
    expect(lienPage("3fa9c1d27b60", "Halto", "en")).toContain("?halto-3fa9c1d27b60&l=en");
    expect(texteDepart("Texte libre", "en")).toBe("Texte libre");
    expect(enLangue({ id: "Une vidéo", nom: "Une vidéo" }, "en")).toEqual({ id: "Une vidéo", nom: "One video" });
  });
});
