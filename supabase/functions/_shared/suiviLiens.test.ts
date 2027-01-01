import { describe, expect, it } from "vitest";
import { mailHtml } from "./mcpAdmin.ts";
import { construireRaw } from "./piecesJointes.ts";
import { aSuivre, binaireVersBrut, brutVersBinaire, codeDansHtml, codeDansTexte, nomPage, pagesCitees, pagesDuBrut, periodeSuivi, suivreBrut, tauxSuivi } from "./suiviLiens.ts";

const C = "3fa9c1d27b60", AUTRE = "aaaaaaaaaaaa";
const utf8 = (s: string) => String.fromCharCode(...new TextEncoder().encode(s));
const lireUtf8 = (s: string) => new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0)));
const b64 = (s: string) => btoa(utf8(s)).replace(/.{76}/g, "$&\r\n");
const TEXTE = "Bonjour la team Halto,\n\nSon media kit : https://ttpcreators.pro/mediakit/lina-test/\n\nTous nos créateurs : https://ttpcreators.pro/mediakit/agence/\n\nBelle journée à vous ! 🍵";
const ENTETES = ["To: contact@halto.example", "Bcc: lina@example.com", "Subject: =?UTF-8?B?w4lsw6ltZW50?=", "X-TTP-Source: claude", "X-TTP-Kit: app", "In-Reply-To: <a@b>", "MIME-Version: 1.0"];
let n = 0;
const brut = (pieces: { nom: string; type: string; base64: string }[] = []) =>
  binaireVersBrut(utf8(construireRaw(ENTETES, { texte: TEXTE, html: mailHtml(TEXTE, '<img src="https://ttpcreators.pro/logo.gif"><a href="https://ttpcreators.pro">ttpcreators.pro</a>') }, pieces as never, b64, () => `x${n++}`)));
/** Les corps décodés d'un mail (base64 partout dans nos mails). */
const corps = (raw: string) => [...brutVersBinaire(raw).matchAll(/Content-Type: (text\/\w+)[^]*?\r\n\r\n([^]*?)(?=\r\n--|$)/g)].map((m) => [m[1], lireUtf8(atob(m[2].replace(/\s/g, "")))] as const);

describe("repérer les liens suivis", () => {
  it("media kits (agence, créateur, anglais, UGC) et pages de vente", () => {
    expect(pagesCitees("https://ttpcreators.pro/mediakit/ana/ et http://www.ttpcreators.pro/mediakit/agence/en/, https://ttpcreators.pro/mediakit/ana/ugc/ https://app.ttpcreators.pro/proposition/?cote-mer-3fa9c1d27b60."))
      .toEqual(["mediakit/ana", "mediakit/agence", "proposition/3fa9c1d27b60"]);
    expect(pagesCitees(`https://app.ttpcreators.pro/proposition/?p=${"ab".repeat(32)}`)).toEqual(["proposition/abababababab"]);
  });
  it("jamais un PDF, une autre page ni un autre site", () => {
    for (const s of ["https://ttpcreators.pro/mediakit/ana/media-kit-12.pdf", "https://ttpcreators.pro/", "https://ttpcreators.pro.exemple.com/mediakit/ana/", "https://app.ttpcreators.pro/rdv/?l=en", "https://app.ttpcreators.pro/document/?x-3fa9c1d27b60", "https://ttpcreators.pro/mediakit/ana/?theme=noir"])
      expect(pagesCitees(s), s).toEqual([]);
  });
});

describe("poser le code", () => {
  it("dans un texte : ponctuation gardée, code d'un autre remplacé, deux fois = une fois", () => {
    const un = codeDansTexte(`Voir https://ttpcreators.pro/mediakit/ana. Ou https://ttpcreators.pro/mediakit/agence/en/?c=${AUTRE}, merci`, C);
    expect(un).toBe(`Voir https://ttpcreators.pro/mediakit/ana/?c=${C}. Ou https://ttpcreators.pro/mediakit/agence/en/?c=${C}, merci`);
    expect(codeDansTexte(un, C)).toBe(un);
  });
  it("dans un HTML : l'adresse change, le texte affiché reste propre", () => {
    const u = "https://ttpcreators.pro/mediakit/ana/";
    expect(codeDansHtml(`<p title="${u}">A <a class='x' href='${u}'><b>${u}</b></a> &amp; ${u}</p><style>/* ${u} */</style>`, C))
      .toBe(`<p title="${u}">A <a class='x' href='${u}?c=${C}'><b>${u}</b></a> &amp; <a href="${u}?c=${C}">${u}</a></p><style>/* ${u} */</style>`);
    const p = "https://app.ttpcreators.pro/proposition/?halto-3fa9c1d27b60";
    const h = codeDansHtml(`<a href="${p}">Votre page</a>`, AUTRE);
    expect(h).toBe(`<a href="${p}&amp;c=${AUTRE}">Votre page</a>`);
    expect(codeDansHtml(h, C)).toBe(`<a href="${p}&amp;c=${C}">Votre page</a>`);
  });
  it("rien n'est ajouté au mail : seule l'adresse des liens change", () => {
    const r = suivreBrut(brut(), C)!;
    const sansCode = corps(r.raw).map((x) => x[1].replaceAll(`?c=${C}`, ""));
    expect(sansCode).toEqual(corps(brut()).map((x) => x[1]));
    expect(r.raw && brutVersBinaire(r.raw)).not.toContain("confidentialite");
  });
});

describe("une période", () => {
  const le = (s: string) => new Date(s);
  it("jours entiers à l'heure de Paris, été et changement d'heure compris", () => {
    expect(periodeSuivi({ du: "2027-01-04", au: "2027-01-08" })).toEqual({ du: "2027-01-04", au: "2027-01-08", p_du: "2027-01-03T23:00:00.000Z", p_au: "2027-01-08T23:00:00.000Z" });
    expect(periodeSuivi({ du: "2027-03-28", au: "2027-03-28" })).toMatchObject({ p_du: "2027-03-27T23:00:00.000Z", p_au: "2027-03-28T22:00:00.000Z" });
    expect(periodeSuivi({ jours: 7 }, le("2027-01-10T23:30:00Z"))).toMatchObject({ du: "2027-01-05", au: "2027-01-11" });
    expect(periodeSuivi({}, le("2027-07-10T10:00:00Z"))).toMatchObject({ du: "2027-06-11", p_au: "2027-07-10T22:00:00.000Z" });
  });
  it("une date impossible ou à l'envers : refusée", () => {
    for (const x of [{ du: "04/01/2027" }, { du: "2027-02-30" }, { du: "2027-02-01", au: "2027-01-01" }]) expect(periodeSuivi(x), JSON.stringify(x)).toHaveProperty("erreur");
  });
  it("taux lisible", () => {
    expect([tauxSuivi(0, 0), tauxSuivi(1, 250), tauxSuivi(1, 3), tauxSuivi(5, 5)]).toEqual(["0 %", "0,4 %", "33 %", "100 %"]);
  });
});

describe("un mail complet", () => {
  it("texte et HTML réécrits, accents et emoji gardés, en-têtes intacts", () => {
    const raw = brut();
    const r = suivreBrut(raw, C)!;
    expect(r.pages).toEqual(["mediakit/lina-test", "mediakit/agence"]);
    const avant = brutVersBinaire(raw).split("\r\n\r\n")[0], apres = brutVersBinaire(r.raw);
    expect(apres.startsWith(avant)).toBe(true);
    const c = corps(r.raw);
    expect(c.map((x) => x[0])).toEqual(["text/plain", "text/html"]);
    expect(c[0][1]).toContain(`lina-test/?c=${C}\n`);
    expect(c[0][1]).toContain("Belle journée à vous ! 🍵");
    expect(c[1][1]).toContain(`<a href="https://ttpcreators.pro/mediakit/agence/?c=${C}">https://ttpcreators.pro/mediakit/agence/</a>`);
    expect(c[1][1]).toContain("🍵");
    expect(pagesDuBrut(raw)).toEqual(r.pages);
  });
  it("une pièce jointe ne change pas d'un octet, le mail garde sa structure", () => {
    const pdf = btoa(`%PDF https://ttpcreators.pro/mediakit/ana/ ${"x".repeat(4000)}`);
    const avant = brut([{ nom: "Kit.pdf", type: "application/pdf", base64: pdf }]);
    const s = brutVersBinaire(suivreBrut(avant, C)!.raw);
    const joint = (x: string) => x.slice(x.indexOf("Content-Type: application/pdf"));
    expect(joint(s)).toBe(joint(brutVersBinaire(avant)));
    expect(s.match(/--ttpmix_\w+--$/)).not.toBeNull();
  });
  it("un brouillon retouché dans Gmail (quoted-printable) est suivi aussi", () => {
    const qp = (x: string) => utf8(x).replace(/[=\x80-\xff]/g, (c) => `=${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
    const s = ["To: a@halto.example", "MIME-Version: 1.0", 'Content-Type: multipart/alternative;\r\n boundary="000abc"', "", "--000abc", 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: quoted-printable", "", qp("Été : https://ttpcreators.pro/media").concat("=\r\nkit/ana/"), "", "--000abc", 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: quoted-printable", "", qp('<p>Été <a href="https://ttpcreators.pro/mediakit/ana/">kit</a></p>'), "", "--000abc--", ""].join("\r\n");
    const r = suivreBrut(binaireVersBrut(s), C)!;
    const t = brutVersBinaire(r.raw);
    expect(r.pages).toEqual(["mediakit/ana"]);
    expect(t).not.toContain("quoted-printable");
    expect(t.match(/--000abc/g)).toHaveLength(3);
    expect(corps(r.raw)[1][1]).toContain(`<p>Été <a href="https://ttpcreators.pro/mediakit/ana/?c=${C}">kit</a></p>`);
  });
  it("rien à suivre, ou un doute : null, le mail part tel quel", () => {
    const mail = (type: string, c: string, cte = "8bit") => binaireVersBrut(`To: a@b.fr\r\nContent-Type: ${type}\r\nContent-Transfer-Encoding: ${cte}\r\n\r\n${c}`);
    expect(suivreBrut(mail("text/plain; charset=utf-8", "Bonjour"), C)).toBeNull();
    expect(suivreBrut(mail("text/plain; charset=iso-8859-1", "https://ttpcreators.pro/mediakit/ana/"), C)).toBeNull();
    expect(suivreBrut(mail("text/plain; charset=utf-8", "\xe9 https://ttpcreators.pro/mediakit/ana/"), C)).toBeNull();
    expect(suivreBrut("pas du base64 !", C)).toBeNull();
  });
});

describe("qui est suivi", () => {
  it("la première adresse hors agence et hors roster", () => {
    expect(aSuivre("Marc <marc@ttpcreators.pro>, Léa <LEA@Halto.example>", "ttpcreators.pro")).toBe("lea@halto.example");
    expect(aSuivre("lina@example.com", "ttpcreators.pro", ["Lina@example.com"])).toBeNull();
    expect(aSuivre("", "ttpcreators.pro")).toBeNull();
  });
  it("noms des pages", () => {
    expect(nomPage("mediakit/agence")).toBe("Media kit de l'agence");
    expect(nomPage("mediakit/lina-test")).toBe("Media kit Lina Test");
    expect(nomPage("proposition/3fa9c1d27b60", { "proposition/3fa9c1d27b60": "Halto" })).toBe("Page de vente Halto");
  });
});
