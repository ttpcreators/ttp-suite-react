import { describe, expect, it } from "vitest";
import { briefCreateurPdf, pagesDeScript, type BriefAPresenter } from "./briefCreateurPdf";
import { loadLang, translate } from "./i18n";

// Marque et créatrice inventées.
const fr = (s: string, v?: Record<string, string | number>) => translate("fr", s, v);
const en = (s: string, v?: Record<string, string | number>) => translate("en", s, v);
const base: BriefAPresenter = { brand: "Maison Alba", deliverables: "1 Reel et 3 stories", due: "2027-01-02", objectif: "Faire découvrir la collection course" };
const resume = { faire: ["Filmer dehors, en lumière naturelle"], eviter: ["Montrer un autre équipementier"], livrables: ["1 Reel, le 2 janvier"], mentions: ["Collaboration commerciale"] };
const pages = (h: string) => h.match(/<section class="pg/g)?.length ?? 0;

describe("brief du créateur en PDF", () => {
  it("la date, l'objectif, ce qu'il fait, ce qu'il évite, ce qu'il livre", () => {
    const h = briefCreateurPdf({ ...base, resume }, "Nina Valois", fr, "fr");
    for (const x of ["2 janvier", "Faire découvrir la collection course.", "Ce que tu fais", "Ce que tu évites", "Ce que tu livres", "Collaboration commerciale"]) expect(h).toContain(x);
    expect(pages(h)).toBe(3);
    expect(h).not.toMatch(/undefined|NaN|>null</);
  });
  it("sans résumé, rien n'est inventé : la première page et les livrables", () => {
    const h = briefCreateurPdf({ ...base, due: "—", objectif: "—" }, "Nina Valois", fr, "fr");
    expect(pages(h)).toBe(2);
    expect(h).not.toContain("Ce que tu évites");
    expect(h).not.toContain("À rendre le");
    expect(pages(briefCreateurPdf({ brand: null, deliverables: null, due: null }, "Nina Valois", fr, "fr"))).toBe(1);
  });
  it("jamais le budget, même si la ligne le porte", () => {
    expect(briefCreateurPdf({ ...base, budget: "4 200 €" } as BriefAPresenter, "Nina Valois", fr, "fr")).not.toContain("4 200");
  });
  it("beaucoup de consignes : le oui et le non prennent chacun leur page", () => {
    const longue = Array.from({ length: 10 }, (_, i) => `${i} ${"une consigne détaillée de la marque ".repeat(7)}`.slice(0, 270));
    expect(pages(briefCreateurPdf({ ...base, resume: { ...resume, faire: longue, eviter: longue } }, "Nina Valois", fr, "fr"))).toBe(4);
  });
  it("un long script garde tout son texte, page après page", () => {
    const texte = Array.from({ length: 120 }, (_, i) => `Phrase ${i} du script.`).join("\n");
    const p = pagesDeScript(texte);
    expect(p.length).toBe(5);
    expect(p.join("\n")).toBe(texte);
    const bloc = Array.from({ length: 300 }, (_, i) => `Phrase ${i} du script.`).join(" ");
    expect(pagesDeScript(bloc).join(" ")).toBe(bloc);
  });
  it("en anglais, et sans rien exécuter d'un texte piégé", async () => {
    await loadLang("en");
    const h = briefCreateurPdf({ ...base, brand: "<img onerror=x>", resume }, "Nina Valois", en, "en");
    expect(h).toContain("What you do");
    expect(h).toContain("2 January");
    expect(h).not.toContain("<img onerror");
  });
});
