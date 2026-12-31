import { describe, expect, it } from "vitest";
import { CONTRACT_CSS } from "./pdfDoc";
import {
  PDF_CONTENT_HEIGHT,
  POLICE_CHARTE,
  POLICE_CHARTE_TITRE,
  charteFixe,
  estPleinePage,
  shiftOp,
  surFond,
  PDF_CONTENT_WIDTH,
  PDF_PAGE_CONTRAT,
  applyTextTransform,
  dashPattern,
  estContrat,
  finDeLigne,
  lignesSolidaires,
  opSpan,
  pageBreaks,
  pageLabel,
  paginate,
  parseCssColor,
  pdfAttachmentName,
  pdfContentHeight,
  pdfContentWidth,
  pdfFontKey,
  placeImage,
  pxToMm,
  pxToPt,
  splitWords,
  type PdfOp,
  type PdfText,
} from "./pdfLayout";

const word = (top: number, text = "Mot", h = 4): PdfText => ({
  kind: "text", x: 0, y: top + h * 0.8, top, bottom: top + h, text, font: "sans", size: 9.6, color: [18, 18, 18], charSpace: 0,
});

describe("dimensions", () => {
  it("contenu A4 aux marges de @page (14, 14, 16 mm)", () => {
    expect(PDF_CONTENT_WIDTH).toBe(182);
    expect(PDF_CONTENT_HEIGHT).toBe(267);
  });
  it("px CSS en mm et en points", () => {
    expect(pxToMm(96)).toBeCloseTo(25.4);
    expect(pxToPt(16)).toBe(12);
  });
});

describe("pageBreaks", () => {
  it("aucune coupe quand tout tient sur une page", () => {
    expect(pageBreaks([], 200, 267)).toEqual([]);
  });
  it("coupe au bas de la page sans bloc à garder", () => {
    expect(pageBreaks([], 400, 267)).toEqual([267]);
  });
  it("remonte la coupe au-dessus d'une ligne qui serait coupée", () => {
    expect(pageBreaks([{ top: 265, bottom: 269 }], 400, 267)).toEqual([265]);
  });
  it("remonte au-dessus d'un bloc à garder entier, même s'il chevauche une ligne", () => {
    const keep = [{ top: 250, bottom: 280 }, { top: 266, bottom: 270 }];
    expect(pageBreaks(keep, 400, 267)).toEqual([250]);
  });
  it("coupe quand même un bloc plus haut qu'une page", () => {
    expect(pageBreaks([{ top: 10, bottom: 300 }], 400, 267)).toEqual([267]);
  });
  it("plusieurs pages", () => {
    expect(pageBreaks([], 600, 267)).toEqual([267, 534]);
  });
});

describe("paginate", () => {
  it("une seule page : tracés inchangés", () => {
    const ops: PdfOp[] = [word(0), word(10)];
    const pages = paginate(ops, []);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toEqual(ops);
  });
  it("document vide : une page blanche", () => {
    expect(paginate([], [])).toEqual([[]]);
  });
  it("la ligne coupée passe en haut de la page suivante", () => {
    const ops: PdfOp[] = [word(0, "Début"), word(265, "Coupé"), word(300, "Fin")];
    const pages = paginate(ops, [], 267);
    expect(pages).toHaveLength(2);
    expect(pages[0].map((o) => (o as PdfText).text)).toEqual(["Début"]);
    const moved = pages[1] as PdfText[];
    expect(moved.map((o) => o.text)).toEqual(["Coupé", "Fin"]);
    expect(moved[0].top).toBeCloseTo(0);
    expect(moved[1].top).toBeCloseTo(35);
  });
  it("un bloc « break-inside: avoid » passe entier sur la page suivante", () => {
    const line: PdfOp = { kind: "line", x1: 0, y1: 255, x2: 100, y2: 255, width: 0.2, color: [0, 0, 0], dash: "solid" };
    const ops: PdfOp[] = [word(0), line, word(258, "Total"), word(268, "TTC")];
    const pages = paginate(ops, [{ top: 254, bottom: 275 }], 267);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toHaveLength(1);
    expect(pages[1]).toHaveLength(3);
    expect(opSpan(pages[1][0]).top).toBeCloseTo(1);
  });
});

describe("pdfFontKey", () => {
  it("Instrument Serif droit et italique", () => {
    expect(pdfFontKey('"Instrument Serif", "Iowan Old Style", Georgia, serif', "400", "normal")).toBe("serif");
    expect(pdfFontKey('"Instrument Serif", Georgia, serif', "400", "italic")).toBe("serifItalic");
  });
  it("Instrument Sans normal et semi-gras", () => {
    expect(pdfFontKey('"Instrument Sans", "Helvetica Neue", Helvetica, Arial, sans-serif', "400", "normal")).toBe("sans");
    expect(pdfFontKey('"Instrument Sans", Helvetica, sans-serif', "600", "normal")).toBe("sansBold");
    expect(pdfFontKey("Instrument Sans", "bold", "normal")).toBe("sansBold");
  });
  it("une autre police tombe sur la plus proche", () => {
    expect(pdfFontKey("Georgia, serif", "400", "normal")).toBe("serif");
    expect(pdfFontKey("system-ui, sans-serif", "500", "normal")).toBe("sans");
  });
});

describe("parseCssColor", () => {
  it("rgb, rgba et hexadécimal", () => {
    expect(parseCssColor("rgb(18, 18, 18)")).toEqual({ rgb: [18, 18, 18], a: 1 });
    expect(parseCssColor("rgba(0, 0, 0, 0)")).toEqual({ rgb: [0, 0, 0], a: 0 });
    expect(parseCssColor("rgb(74 10 14 / 50%)")).toEqual({ rgb: [74, 10, 14], a: 0.5 });
    expect(parseCssColor("#4a0a0e")).toEqual({ rgb: [74, 10, 14], a: 1 });
    expect(parseCssColor("#fff")).toEqual({ rgb: [255, 255, 255], a: 1 });
  });
  it("transparent ou illisible : rien", () => {
    expect(parseCssColor("transparent")).toBeNull();
    expect(parseCssColor("")).toBeNull();
    expect(parseCssColor("color(display-p3 1 0 0)")).toBeNull();
  });
});

describe("applyTextTransform", () => {
  it("majuscules à la française", () => {
    expect(applyTextTransform("Échéance", "uppercase")).toBe("ÉCHÉANCE");
    expect(applyTextTransform("Total TTC", "none")).toBe("Total TTC");
    expect(applyTextTransform("bon pour accord", "capitalize")).toBe("Bon Pour Accord");
  });
});

describe("splitWords", () => {
  it("coupe aux espaces, insécables compris", () => {
    const t = "1\u00a0273,00\u202f€  HT\nfin";
    expect(splitWords(t).map((w) => t.slice(w.start, w.end))).toEqual(["1", "273,00", "€", "HT", "fin"]);
  });
  it("texte vide", () => {
    expect(splitWords("   ")).toEqual([]);
  });
});

describe("pdfAttachmentName", () => {
  it("titre du document + .pdf", () => {
    expect(pdfAttachmentName("Facture 2026-185 - Marque x Alex Martin")).toBe("Facture 2026-185 - Marque x Alex Martin.pdf");
    expect(pdfAttachmentName("Devis D-2026-004.pdf")).toBe("Devis D-2026-004.pdf");
  });
  it("caractères interdits retirés, titre vide remplacé", () => {
    expect(pdfAttachmentName("A/B: C?")).toBe("A B C.pdf");
    expect(pdfAttachmentName("")).toBe("Document.pdf");
  });
});

describe("dashPattern et pageLabel", () => {
  it("pointillés ronds, tirets, plein", () => {
    expect(dashPattern("dotted", 0.25)).toEqual([0, 0.5]);
    const dashed = dashPattern("dashed", 0.2);
    expect(dashed).toHaveLength(2);
    expect(dashed[0]).toBeCloseTo(0.6);
    expect(dashed[1]).toBeCloseTo(0.6);
    expect(dashPattern("solid", 0.2)).toEqual([]);
  });
  it("numéro de page « 1 / 2 »", () => {
    expect(pageLabel(0, 2)).toBe("1 / 2");
  });
});

describe("contrats", () => {
  it("se reconnaissent à leur bas de page, et ont leurs marges", () => {
    expect(estContrat(`<style>${CONTRACT_CSS}</style>`)).toBe(true);
    expect(estContrat("<style>@page{margin:14mm}</style><p>Paraphes</p>")).toBe(false);
    expect([pdfContentWidth(PDF_PAGE_CONTRAT), pdfContentHeight(PDF_PAGE_CONTRAT)]).toEqual([176, 263]);
    expect(pageLabel(0, 3, true)).toBe("Page 1 sur 3");
    expect(pdfFontKey('"TTP Livre", Georgia, serif', 400, "normal")).toBe("livre");
  });
  it("une ligne de paragraphe ne reste jamais seule d'un côté du saut de page", () => {
    const l = (n: number) => Array.from({ length: n }, (_, i) => ({ top: i * 5, bottom: i * 5 + 5 }));
    expect(lignesSolidaires(l(5), 2, 2)).toEqual([{ top: 0, bottom: 10 }, { top: 15, bottom: 25 }]);
    expect(lignesSolidaires(l(3), 2, 2)).toEqual([{ top: 0, bottom: 15 }]); // trop court pour être coupé
    expect(lignesSolidaires(l(1), 2, 2)).toEqual([]);
    expect(lignesSolidaires(l(5), 1, 1)).toEqual([]);
    // Coupé après deux lignes au moins : une page de 17 mm garde 10 mm, pas 15.
    expect(pageBreaks(lignesSolidaires(l(4), 2, 2), 20, 17)).toEqual([10]);
  });
  it("un mot coupé en fin de ligne garde son trait d'union", () => {
    expect(finDeLigne("repré", "sentation")).toBe("repré-");
    expect(finDeLigne("Marque-", "Créateur")).toBe("Marque-");
    expect(finDeLigne("ttpcreators.", "pro")).toBe("ttpcreators.");
    expect(finDeLigne("colla\u00ad", "boration")).toBe("colla-");
  });
});

describe("placeImage", () => {
  it("étirée par défaut, entière avec contain, rognée avec cover", () => {
    expect(placeImage({ l: 100, h: 50 }, { l: 10, h: 10 }, "fill", "50% 50%")).toEqual({ x: 0, y: 0, l: 1, h: 1 });
    expect(placeImage({ l: 100, h: 50 }, { l: 10, h: 10 }, "contain", "50% 50%")).toEqual({ x: 0.25, y: 0, l: 0.5, h: 1 });
    expect(placeImage({ l: 100, h: 50 }, { l: 10, h: 10 }, "contain", "0% 100%")).toEqual({ x: 0, y: 0, l: 0.5, h: 1 });
    expect(placeImage({ l: 100, h: 50 }, { l: 10, h: 10 }, "cover", "50% 50%")).toEqual({ x: 0, y: -0.5, l: 1, h: 2 });
    expect(placeImage({ l: 100, h: 50 }, { l: 0, h: 0 }, "contain", "50% 50%")).toEqual({ x: 0, y: 0, l: 1, h: 1 }); // image pas chargée
  });
});

describe("la charte des briefs et des bilans", () => {
  it("une page qui va jusqu'au bord se reconnaît à sa règle d'impression", () => {
    expect(estPleinePage("<style>@page { size: A4; margin: 0; }</style>")).toBe(true);
    expect(estPleinePage(`<style>${CONTRACT_CSS}</style>`)).toBe(false);
  });
  it("chaque graisse a son fichier, le même à l'écran et dans le PDF", () => {
    expect([200, 300, 400, 600].map((g) => pdfFontKey(`"${POLICE_CHARTE}", sans-serif`, g, "normal"))).toEqual(["bricoFin", "bricoLeger", "bricoTexte", "bricoTexte"]);
    expect(pdfFontKey(POLICE_CHARTE_TITRE, 400, "normal")).toBe("bricoTitre");
    const css = charteFixe((c) => `https://exemple.fr/${c}`);
    expect(css.match(/@font-face/g)).toHaveLength(4);
    expect(css).toContain("bricolage-fin.ttf");
  });
  it("une couleur transparente devient celle que l'œil voit", () => {
    expect(surFond({ rgb: [255, 255, 255], a: 0.5 }, [83, 22, 29])).toEqual([169, 139, 142]);
    expect(surFond({ rgb: [10, 20, 30], a: 1 }, [0, 0, 0])).toEqual([10, 20, 30]);
  });
  it("une image calée en haut reste en haut, écrite 0, 0px ou 0%", () => {
    for (const haut of ["0", "0px", "0%"]) expect(placeImage({ l: 100, h: 50 }, { l: 10, h: 10 }, "cover", `50% ${haut}`).y).toBe(-0);
  });
  it("un tracé remonte sur sa page", () => expect(shiftOp(word(300), 297)).toMatchObject({ top: 3, bottom: 7 }));
});
