import { describe, expect, it } from "vitest";
import { briefCreateurPdf, briefMarquePdf, contenusDe, momentsDe, pagesDeScript, type BriefAPresenter } from "./briefCreateurPdf";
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
    for (const x of ["2 janvier", "Faire découvrir la collection course.", "Ce que tu crées", "Oui", "Non", "Filmer dehors", "Montrer un autre équipementier", "Collaboration commerciale", "La suite"]) expect(h).toContain(x);
    expect(pages(h)).toBe(4);
    expect(h).not.toMatch(/undefined|NaN|>null</);
  });
  it("sans résumé, rien n'est inventé : la couverture, les livrables, la suite", () => {
    const h = briefCreateurPdf({ ...base, due: "—", objectif: "—" }, "Nina Valois", fr, "fr");
    expect(pages(h)).toBe(3);
    expect(h).not.toContain(">Non<");
    expect(h).not.toContain("À rendre le");
    expect(pages(briefCreateurPdf({ brand: null, deliverables: null, due: null }, "Nina Valois", fr, "fr"))).toBe(2);
  });
  it("jamais le budget, même si la ligne le porte", () => {
    expect(briefCreateurPdf({ ...base, budget: "4 200 €" } as BriefAPresenter, "Nina Valois", fr, "fr")).not.toContain("4 200");
  });
  it("beaucoup de consignes : elles rétrécissent, puis passent à la page suivante, aucune ne se perd", () => {
    const longue = Array.from({ length: 10 }, (_, i) => `${i} ${"une consigne détaillée de la marque ".repeat(7)}`.slice(0, 270).trim());
    const h = briefCreateurPdf({ ...base, resume: { ...resume, faire: longue, eviter: longue } }, "Nina Valois", fr, "fr");
    expect(h.match(/<li>/g)?.length).toBe(20);
    expect(h).toContain("--f:13.5pt");
    expect(pages(h)).toBeGreaterThan(4);
  });
  it("les contenus sont reconnus, au bon nombre et à la bonne forme ; le reste n'est pas perdu", () => {
    const { contenus, reste } = contenusDe(["3 stories avec le lien", "1 Reel de 30 secondes et 1 post", "Les vidéos sans texte, pour la marque", "200 photos"]);
    expect(contenus.map((c) => [c.n, c.nom])).toEqual([[1, "Reel"], [1, "Post"], [3, "Story"]]);
    expect(reste).toEqual(["Les vidéos sans texte, pour la marque", "200 photos"]);
    const h = briefCreateurPdf({ ...base, resume }, "Nina Valois", fr, "fr");
    expect(h.match(/class="cadre"/g)?.length).toBe(1);
  });
  it("les livrables tels qu'ils s'écrivent dans l'app", () => {
    expect(contenusDe(["1 réels"]).contenus[0].phrase).toBe("1 Reel");
    expect(contenusDe(["1 Reels IG / TikTok 1 Set de Stories"]).contenus.map((c) => c.nom)).toEqual(["Reel", "Stories"]);
    expect(contenusDe(["2 Reels + 12 mois de whitelisting France"])).toMatchObject({ contenus: [{ n: 2, nom: "Reel" }], reste: ["12 mois de whitelisting France"] });
    expect(contenusDe(["Série de stories avec mention"])).toEqual({ contenus: [], reste: ["Série de stories avec mention"] });
  });
  it("un brief court tient en trois pages : la couverture, ce qu'il crée et fait, la suite", () => {
    const h = briefCreateurPdf({ ...base, deliverables: "1 réels", resume: { faire: ["Filmer dehors"], eviter: [], livrables: [], mentions: [] } }, "Nina Valois", fr, "fr");
    expect(pages(h)).toBe(3);
    expect(h).toContain("Filmer dehors");
    expect(h).toContain("Ce que tu fais");
  });
  it("un nombre ne se sépare pas de son unité", () => {
    expect(briefCreateurPdf({ ...base, deliverables: "1 Reel de 45 s minimum" }, "Nina Valois", fr, "fr")).toContain("de 45\u00a0s minimum");
  });
  it("une vidéo UGC ne se publie pas", () => {
    expect(briefCreateurPdf({ ...base, deliverables: "6 contenus UGC" }, "Nina Valois", fr, "fr")).toContain("Rien à publier");
    expect(briefCreateurPdf(base, "Nina Valois", fr, "fr")).not.toContain("Rien à publier");
  });
  it("un script écrit par moments se lit moment par moment ; ce qui se dit ressort", () => {
    const script = "0 à 3 secondes : tu souris. « Il est six heures. »\nFin : tu rentres.";
    expect(momentsDe(script)).toEqual([{ titre: "0 à 3\u00a0s", texte: "Tu souris. « Il est six heures. »" }, { titre: "Fin", texte: "Tu rentres." }]);
    expect(momentsDe("Tu racontes ta sortie, sans texte appris.")).toBeNull();
    const h = briefCreateurPdf({ ...base, resume, consignes: script }, "Nina Valois", fr, "fr");
    expect(h).toContain("<q>« Il est six heures. »</q>");
    expect(h).toContain("En bordeaux,");
    expect(briefCreateurPdf({ ...base, consignes: "Tu racontes ta sortie." }, "Nina Valois", fr, "fr")).not.toContain("En bordeaux,");
  });
  it("sa photo en couverture quand il y en a une, sinon le nom de la marque en grand", () => {
    expect(briefCreateurPdf(base, "Nina Valois", fr, "fr", { photo: "data:image/jpeg;base64,AA" })).toContain('class="visage"');
    expect(briefCreateurPdf(base, "Nina Valois", fr, "fr")).not.toContain('class="visage"');
  });
  it("un long script garde tout son texte, page après page", () => {
    const texte = Array.from({ length: 120 }, (_, i) => `Phrase ${i} du script.`).join("\n");
    const p = pagesDeScript(texte, 28);
    expect(p.length).toBe(5);
    expect(p.join("\n")).toBe(texte);
    const bloc = Array.from({ length: 300 }, (_, i) => `Phrase ${i} du script.`).join(" ");
    expect(pagesDeScript(bloc).join(" ")).toBe(bloc);
  });
  it("en anglais, et sans rien exécuter d'un texte piégé", async () => {
    await loadLang("en");
    const h = briefCreateurPdf({ ...base, brand: "<img onerror=x>", resume }, "Nina Valois", en, "en");
    expect(h).toContain("What you create");
    expect(h).toContain("2 January");
    expect(h).not.toContain("<img onerror");
  });
});

describe("briefMarquePdf", () => {
  it("dit le budget et la date, jamais les conseils donnés au créateur ni ses étapes", () => {
    const h = briefMarquePdf({ ...base, budget: "2 000 €", resume: { faire: ["Conseil interne"], eviter: ["Limite interne"], livrables: [], mentions: [] } }, "Nina Valois");
    expect(h).toContain("2 000 €");
    expect(h).toContain("Ce que Nina crée");
    for (const x of ["Conseil interne", "Limite interne", "La suite", "Écris-nous dans l'app", "Ton script", "Ce que tu"]) expect(h).not.toContain(x);
  });
  it("presque rien de rempli : une couverture et le contenu, sans champ vide", () => {
    const h = briefMarquePdf({ brand: "Maison Alba", deliverables: "1 vidéo UGC", due: "", objectif: "", consignes: "", budget: "—" }, "Nina Valois");
    expect(h.split('<section class="pg').length - 1).toBe(2);
    expect(h.slice(h.indexOf("<body"))).not.toContain("—");
    expect(h).not.toContain("Aucun");
  });
});
