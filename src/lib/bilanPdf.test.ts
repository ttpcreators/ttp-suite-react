import { describe, expect, it } from "vitest";
import { bilanPdf, expliquer, type BilanAPresenter } from "./bilanPdf";

const contenu = (id: string, kind: string, views: number) => ({ id, kind, views, reach: 0, likes: 900, comments: 12, saves: 40, shares: 8 });
const base: BilanAPresenter = {
  brand: "Maison Alba", creator: "Nina Valois", period: "Publication le 3 décembre 2026 · bilan à 7 jours", deliverables: "1 Reel · 1 story",
  budget: "2 000 €", revenue: "6 000 €", roi: "3,0×", summary: "2 contenus publiés par Nina Valois pour Maison Alba.",
  kpis: [{ l: "Reach", v: "48K" }, { l: "Coût pour 1000 vues (CPM)", v: "20,00 €" }], highlights: ["40 enregistrements : le contenu est gardé"], renewal: "On repart au printemps.",
  contenus: [contenu("1", "Reel", 80000), contenu("2", "Story", 20000)], vues: 100000, interactions: 1920, nombre: 2,
};
const corps = (h: string) => h.slice(h.indexOf("<body"));
const pages = (h: string) => h.split('<section class="pg').length - 1;
const vide: BilanAPresenter = { ...base, period: "—", budget: "—", revenue: "—", roi: "—", summary: "—", kpis: [], highlights: [], renewal: "", contenus: [], vues: 0, interactions: 0, nombre: 0 };

describe("bilanPdf", () => {
  it("une idée par page : couverture, chiffres, budget et ventes, contenus, à retenir, la suite", () => {
    const h = bilanPdf(base);
    expect(pages(h)).toBe(6);
    expect(h).toContain("100K");
    expect(h).toContain("3 fois le budget");
    expect(h).toContain("Contenu par contenu");
  });
  it("un champ vide ne se voit pas", () => {
    expect(corps(bilanPdf(vide))).not.toContain("—");
    expect(pages(bilanPdf(vide))).toBe(1);
    const h = bilanPdf({ ...base, revenue: "—", roi: "—" });
    expect(h).not.toContain("Budget et ventes");
    expect(h).toContain("de budget, hors taxes");
  });
  it("un montant ambigu s'écrit, sans calcul", () => {
    const h = bilanPdf({ ...base, budget: "800 € x 2", roi: "—" });
    expect(h).not.toContain("fois le budget");
    expect(h).toContain("800");
  });
  it("la synthèse écrite à la main reste, celle de l'app ne répète pas les chiffres", () => {
    expect(bilanPdf({ ...base, summary: "La marque a gagné un nouveau public." })).toContain("nouveau public");
    expect(bilanPdf(base)).not.toContain("contenus publiés par");
  });
  it("les captures passent quatre par page", () => {
    expect(pages(bilanPdf(vide, { captures: ["a", "b", "c", "d", "e"] }))).toBe(3);
  });
  it("dit les indicateurs en mots et échappe tout", () => {
    expect(expliquer("Reach", false)).toBe("personnes touchées");
    expect(expliquer("Clics", false)).toBe("clics vers votre site");
    const h = bilanPdf({ ...base, brand: "<img onerror=x>", highlights: ["<b>gras</b>"], kpis: [{ l: "<i>x", v: "<u>1" }] });
    expect(h).not.toContain("<img onerror");
    expect(h).not.toContain("<b>gras");
    expect(h).not.toContain("<u>1");
  });
});
