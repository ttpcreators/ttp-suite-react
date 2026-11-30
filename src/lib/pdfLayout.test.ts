import { describe, expect, it } from "vitest";
import {
  PDF_CONTENT_HEIGHT,
  PDF_CONTENT_WIDTH,
  applyTextTransform,
  dashPattern,
  opSpan,
  pageBreaks,
  pageLabel,
  paginate,
  parseCssColor,
  pdfAttachmentName,
  pdfFontKey,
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
