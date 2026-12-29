import { describe, expect, it } from "vitest";
import { extraireTexte, texteHtml, texteWord } from "./texteFichier.ts";

describe("le texte d'un fichier", () => {
  it("Word : un paragraphe par ligne, tableaux et accents compris", () => {
    const p = (t: string) => `<w:p w:rsid="1"><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
    expect(texteWord(`<w:body>${p("Article 1 : l&#233;gal &amp; clair")}${p("")}${p("")}${p("")}<w:tbl><w:tr><w:tc>${p("Reel")}</w:tc><w:tc>${p("1")}</w:tc></w:tr></w:tbl></w:body>`))
      .toBe("Article 1 : légal & clair\n\nReel\n| 1\n|");
  });
  it("contrat de l'app : ni style ni script", () => {
    expect(texteHtml("<html><head><title>x</title></head><style>p{color:red}</style><h1>Contrat</h1><p>Entre l'agence<br>et la marque&nbsp;Nova</p><script>alert(1)</script>")).toBe("Contrat\nEntre l'agence\net la marque Nova");
  });
  it("texte simple lu tel quel, image sans texte", async () => {
    const o = (s: string) => new TextEncoder().encode(s);
    expect(await extraireTexte(o("Lien : https://exemple.test"), "contenu.txt", "text/plain")).toBe("Lien : https://exemple.test");
    expect(await extraireTexte(o("<p>Été</p>"), "contrat.html", "text/html")).toBe("Été");
    expect(await extraireTexte(o("‰PNG"), "capture.png", "image/png")).toBe("");
  });
});
