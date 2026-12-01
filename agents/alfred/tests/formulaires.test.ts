import { describe, expect, it } from "vitest";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { lienGoogle, lienPrerempli, questionsForm, texteDocx, texteFeuille, texteQuestions } from "../formulaires.mjs";

const data = [null, [null, [
  [1, "Nom du créateur", "", 0, [[111, null, 1]]],
  [2, "Plateforme", "", 2, [[222, [["Instagram"], ["TikTok"]], 1]]],
  [3, "Formats", "", 4, [[333, [["Reel"], ["Story"], ["Post"]], 0]]],
  [4, "IBAN pour le paiement", "", 0, [[444, null, 1]]],
  [5, "Section", "", 8, null],
], null, null, null, null, null, null, "Fiche créateur Nova"]];
const html = `<html><script>var FB_PUBLIC_LOAD_DATA_ = ${JSON.stringify(data)};</script></html>`;
const URL_FORM = "https://docs.google.com/forms/d/e/1FAIpQLSf_test/viewform";

describe("liens Google", () => {
  it("reconnus, et rien d'autre", () => {
    expect(lienGoogle("https://docs.google.com/forms/d/e/1FAIpQLSf_test/viewform?usp=sf_link")).toMatchObject({ kind: "form", url: URL_FORM });
    expect(lienGoogle("https://docs.google.com/document/d/abc123/edit")?.url).toBe("https://docs.google.com/document/d/abc123/export?format=txt");
    expect(lienGoogle("https://docs.google.com/spreadsheets/d/abc/edit#gid=42")?.url).toBe("https://docs.google.com/spreadsheets/d/abc/export?format=csv&gid=42");
    expect(lienGoogle("https://drive.google.com/file/d/xyz/view")?.kind).toBe("fichier");
    expect(lienGoogle("https://forms.gle/abc")?.kind).toBe("court");
    expect(lienGoogle("https://docs.google.com/forms/d/abc/edit")?.kind).toBe("form-edit");
    expect(lienGoogle("https://evil.com/forms/d/e/x/viewform")).toBeNull();
    expect(lienGoogle("http://docs.google.com/document/d/a/edit")).toBeNull();
  });
});

describe("Google Forms", () => {
  const f = questionsForm(html);
  it("les questions, numérotées, avec types, choix et obligatoires", () => {
    expect(f.titre).toBe("Fiche créateur Nova");
    expect(f.questions.map((q: { entry: string }) => q.entry)).toEqual(["entry.111", "entry.222", "entry.333", "entry.444"]);
    const t = texteQuestions(f);
    expect(t).toContain("1. Nom du créateur * · texte court");
    expect(t).toContain("2. Plateforme * · choix unique · choix : Instagram | TikTok");
    expect(questionsForm("<html>connexion</html>")).toBeNull();
  });
  it("lien pré-rempli : réponses, cases multiples, IBAN jamais rempli, choix inconnu refusé", () => {
    const r = lienPrerempli(f, { 1: "Zoé Test", 2: "Instagram", 3: ["Reel", "Story"], 4: "FR76 0000" }, URL_FORM);
    expect(r.url).toBe(`${URL_FORM}?usp=pp_url&entry.111=Zo%C3%A9+Test&entry.222=Instagram&entry.333=Reel&entry.333=Story`);
    expect(r.vides.join(" ")).toContain("IBAN pour le paiement (à remplir par Marc)");
    expect(lienPrerempli(f, { 2: "YouTube" }, URL_FORM).refus.join(" ")).toContain("« YouTube » n'est pas un choix proposé");
    expect(lienPrerempli(f, {}, URL_FORM).vides.join(" ")).toContain("1. Nom du créateur");
  });
});

describe("Word et Excel", () => {
  it("docx : paragraphes et cellules", () => {
    const xml = "<w:body><w:p><w:r><w:t>Fiche fournisseur</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:t>SIREN</w:t></w:p></w:tc><w:tc><w:p></w:p></w:tc></w:tr></w:tbl></w:body>";
    expect(texteDocx(xml)).toBe("Fiche fournisseur\nSIREN");
  });
  it("xlsx : cellules avec textes partagés, cases vides signalées", () => {
    const partages = "<sst><si><t>Nom</t></si><si><t>Adresse &amp; ville</t></si></sst>";
    const sheet = '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"/></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>75</v></c></row></sheetData>';
    expect(texteFeuille(sheet, partages)).toBe("A1 = Nom · B1 = (vide)\nA2 = Adresse & ville · B2 = 75");
  });
});
