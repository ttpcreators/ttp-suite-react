import { describe, expect, it } from "vitest";
import { echapper, jourDe, lettres, nomOnglet, serieExcel, xlsxFichiers, type Feuille } from "./xlsx.ts";

const feuille: Feuille = {
  nom: "Factures",
  colonnes: [
    { titre: "Numéro" },
    { titre: "Montant", type: "euros" },
    { titre: "Date", type: "date" },
    { titre: "Note" },
  ],
  lignes: [
    ["F-001", 1500, "2026-12-13", "=SOMME(A1)"],
    ["F-002", "à voir", "pas une date", null],
  ],
};

describe("xlsx : classeur écrit à la main", () => {
  const f = xlsxFichiers([feuille, { nom: "Collabs", colonnes: [{ titre: "Marque" }], lignes: [["Marque <A> & B"]] }]);

  it("les fichiers attendus, [Content_Types].xml en premier", () => {
    expect(Object.keys(f)[0]).toBe("[Content_Types].xml");
    expect(Object.keys(f)).toEqual(expect.arrayContaining(["_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]));
    expect(f["[Content_Types].xml"]).toContain("/xl/worksheets/sheet2.xml");
    expect(f["xl/workbook.xml"]).toContain('<sheet name="Factures" sheetId="1" r:id="rId1"/>');
    expect(f["xl/_rels/workbook.xml.rels"]).toContain('Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles"');
  });

  it("ligne de titres en gras, montants en euros, vraies dates", () => {
    const s = f["xl/worksheets/sheet1.xml"];
    expect(s).toContain('<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">Numéro</t></is></c>');
    expect(s).toContain('<c r="B2" s="3"><v>1500</v></c>');
    expect(s).toContain(`<c r="C2" s="2"><v>${serieExcel("2026-12-13")}</v></c>`);
    expect(f["xl/styles.xml"]).toContain('formatCode="#,##0.00\\ &quot;€&quot;"');
  });

  it("un texte qui commence par = reste un texte, une valeur illisible reste en texte", () => {
    const s = f["xl/worksheets/sheet1.xml"];
    expect(s).toContain('<c r="D2" t="inlineStr"><is><t xml:space="preserve">=SOMME(A1)</t></is></c>');
    expect(s).not.toContain("<f>");
    expect(s).toContain('<c r="B3" t="inlineStr"><is><t xml:space="preserve">à voir</t></is></c>');
    expect(s).toContain('<c r="C3" t="inlineStr"><is><t xml:space="preserve">pas une date</t></is></c>');
    expect(s).not.toContain('r="D3"');
  });

  it("échappe le XML", () => {
    expect(f["xl/worksheets/sheet2.xml"]).toContain("Marque &lt;A&gt; &amp; B");
    expect(echapper('a"b\u0001c')).toBe("a&quot;bc");
    expect(echapper("x\uD83D")).toBe("x");
  });
});

describe("xlsx : petits outils", () => {
  it("lettres de colonne", () => {
    expect([lettres(0), lettres(25), lettres(26), lettres(27), lettres(701), lettres(702)]).toEqual(["A", "Z", "AA", "AB", "ZZ", "AAA"]);
  });

  it("noms d'onglet valides et uniques", () => {
    expect(nomOnglet("Créateurs / sportifs [2026]")).toBe("Créateurs sportifs 2026");
    expect(nomOnglet("x".repeat(40))).toHaveLength(31);
    expect(nomOnglet("Collabs", ["collabs"])).toBe("Collabs 2");
  });

  it("dates lues : ISO, française, horodatage à l'heure de Paris", () => {
    expect(jourDe("2026-12-13")).toBe("2026-12-13");
    expect(jourDe("3/1/2027")).toBe("2027-01-03");
    expect(jourDe("2026-12-31T23:30:00Z")).toBe("2027-01-01");
    expect(jourDe("2026-02-30")).toBeNull();
    expect(jourDe("13 déc.")).toBeNull();
  });

  it("numéros de série Excel", () => {
    expect(serieExcel("1900-03-01")).toBe(61);
    expect(serieExcel("2026-12-13")).toBe(46369);
  });

  it("au moins une feuille", () => {
    expect(xlsxFichiers([])["xl/worksheets/sheet1.xml"]).toContain("<sheetData>");
  });
});
