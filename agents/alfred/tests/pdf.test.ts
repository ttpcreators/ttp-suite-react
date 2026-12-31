import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adressePrivee, assembler, faitFoi, fichierEtat, lienDirect, modifier, morceau, nomSortie, nomTelecharge, prendre, rapport, telecharger, typeReel, voir } from "../pdf.mjs";

const ici = fileURLToPath(new URL("..", import.meta.url));
const lire = (f: string) => readFileSync(join(ici, f), "utf8");
const octets = (s: string) => Buffer.from(s, "latin1");

/** Un petit PDF écrit à la main : des lignes de texte, un par page ; `cases` ajoute une case à remplir. */
function pdf(pages: string[][], { cases = false, plus = "" } = {}): Buffer {
  const o: string[] = [];
  const n = (s: string) => o.push(s);
  n(`<</Type/Catalog/Pages 2 0 R${cases ? "/AcroForm<</Fields[4 0 R]/DA(/Helv 11 Tf 0 g)/DR<</Font<</Helv 3 0 R>>>>>>" : ""}${plus}>>`);
  n(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ")}]>>`);
  n("<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>");
  n("<</Type/Annot/Subtype/Widget/FT/Tx/T(Societe)/Rect[150 600 400 620]/P 5 0 R/DA(/Helv 11 Tf 0 g)/F 4>>");
  for (const [i, l] of pages.entries()) {
    const c = `BT /F1 12 Tf 60 760 Td ${l.map((t) => `(${t.replace(/[()\\]/g, "\\$&").replace(/€/g, "\\200")}) Tj 0 -24 Td`).join(" ")} ET`;
    n(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${6 + i * 2} 0 R${cases && !i ? "/Annots[4 0 R]" : ""}>>`);
    n(`<</Length ${c.length}>>stream\n${c}\nendstream`);
  }
  let s = "%PDF-1.4\n";
  const places = o.map((x, i) => { const p = s.length; s += `${i + 1} 0 obj${x}endobj\n`; return p; });
  const x = s.length;
  return octets(`${s}xref\n0 ${o.length + 1}\n0000000000 65535 f \n${places.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Root 1 0 R/Size ${o.length + 1}>>\nstartxref\n${x}\n%%EOF\n`);
}

describe("PDF d'Alfred : ce qu'il a le droit de toucher", () => {
  const change = [{ remplacer: "a", par: "b" }];
  it("ne réécrit pas ce qui fait foi, même pour une image ou un ajout", () => {
    expect(faitFoi("contrat.pdf", "Contrat", octets("%PDF /ByteRange[0 1]"), [{ tourner: 90 }])).toContain("signé électroniquement");
    expect(faitFoi("Contrat Nova (signé).pdf", "Contrat", octets("%PDF"), change)).toContain("déjà signé");
    expect(faitFoi("x.pdf", "Agence Exemple\nFACTURE n° F-2026-001", octets("%PDF"), change)).toContain("facture");
    expect(faitFoi("Facture Nova.pdf", "", octets("%PDF"), [{ ecrire: "payé" }])).toContain("facture");
    expect(faitFoi("x.pdf", "Relevé d'identité bancaire", octets("%PDF"), change)).toContain("bancaire");
  });
  it("laisse masquer une facture, et changer un contrat ou un devis qui parle de facture", () => {
    expect(faitFoi("Facture Nova.pdf", "FACTURE", octets("%PDF"), [{ masquer: "FR76" }])).toBeNull();
    expect(faitFoi("Contrat Nova.pdf", "Contrat\nLe paiement se fait à 30 jours, sur facture.", octets("%PDF"), change)).toBeNull();
    expect(faitFoi("Contrat à signer.pdf", "Contrat", octets("%PDF"), change)).toBeNull();
  });
  it("seulement un fichier de etat/, liens suivis", () => {
    const d = mkdtempSync(join(tmpdir(), "alfred-pdf-"));
    mkdirSync(join(d, "etat"));
    writeFileSync(join(d, "secret.pdf"), "x");
    symlinkSync(join(d, "secret.pdf"), join(d, "etat", "lien.pdf"));
    expect(() => fichierEtat(d, "etat/../secret.pdf", /\.pdf$/)).toThrow("etat/");
    expect(() => fichierEtat(d, "etat/lien.pdf", /\.pdf$/)).toThrow("etat/");
    expect(() => fichierEtat(d, "etat/rien.pdf", /\.pdf$/)).toThrow("introuvable");
    rmSync(d, { recursive: true });
  });
  it("le programme fabriqué n'est jamais dans etat/, où Alfred écrit ; installé et permis", () => {
    expect(lire("pdf.mjs")).toContain('join(ICI, "pdf", "moteur")');
    expect(lire("alfred.sh")).toContain('"Bash(node pdf.mjs:*)"');
    expect(lire("installer.sh")).toContain('"$SRC/pdf.mjs"');
    expect(lire("installer.sh")).toContain('--exclude moteur "$SRC/pdf/"');
    expect(/garde=\(([\s\S]*?)\)/.exec(lire("installer.sh"))?.[1].split(/\s+/)).toEqual(expect.arrayContaining(["pdf", "pdf.mjs"]));
  });
});

describe("PDF d'Alfred : télécharger", () => {
  const rep = (corps: string, h: Record<string, string> = {}, status = 200) => new Response(status >= 300 && status < 400 ? null : new Uint8Array(octets(corps)), { status, headers: h });
  const publique = async () => [{ address: "93.184.216.34", family: 4 }];

  it("reconnaît le vrai type, jamais d'après le nom", () => {
    expect(typeReel(octets("%PDF-1.7"))).toBe("pdf");
    expect(typeReel(octets("\x89PNG\r\n"))).toBe("png");
    expect(typeReel(octets("PK\x03\x04 … word/document.xml"))).toBe("docx");
    expect(typeReel(octets("PK\x03\x04 autre"))).toBeNull();
    expect(typeReel(octets("#!/bin/sh"))).toBeNull();
  });
  it("prend le fichier derrière un lien Google, Drive ou Dropbox", () => {
    expect(lienDirect("https://docs.google.com/document/d/abcdefghij12/edit#x")).toBe("https://docs.google.com/document/d/abcdefghij12/export?format=pdf");
    expect(lienDirect("https://docs.google.com/presentation/d/abcdefghij12/edit")).toMatch(/\/export\/pdf$/);
    expect(lienDirect("https://drive.google.com/file/d/abcdefghij12/view")).toContain("export=download");
    expect(lienDirect("https://www.dropbox.com/s/x/a.pdf?dl=0")).toContain("dl=1");
    for (const l of ["http://a.fr/b.pdf", "file:///etc/passwd", "https://u:p@a.fr/b.pdf", "rien"]) expect(lienDirect(l)).toBeNull();
  });
  it("jamais le Mac ni le réseau de la maison, même après une redirection", async () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.20.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fe80::1", "fd00::1", "::ffff:127.0.0.1"]) expect(adressePrivee(ip), ip).toBe(true);
    for (const ip of ["93.184.216.34", "172.32.0.1", "2606:4700::1111"]) expect(adressePrivee(ip), ip).toBe(false);
    await expect(prendre("https://maison.test/a.pdf", { adresses: async () => [{ address: "192.168.1.1" }], aller: async () => rep("%PDF-") })).rejects.toThrow("réseau de la maison");
    await expect(prendre("https://site.test/a.pdf", { adresses: publique, aller: async () => rep("", { location: "https://127.0.0.1/x" }, 302) })).rejects.toThrow("réseau de la maison");
    await expect(prendre("https://site.test/a.pdf", { adresses: publique, aller: async () => rep("", { location: "http://site.test/x" }, 302) })).rejects.toThrow("non sécurisée");
  });
  it("garde le nom annoncé et dit quoi faire d'une page ou d'une connexion", async () => {
    const f = await prendre("https://site.test/dl?id=1", { adresses: publique, aller: async () => rep("%PDF-1.4", { "content-disposition": "attachment; filename*=UTF-8''Brief%20Nova.PDF" }) });
    expect(f).toMatchObject({ nom: "Brief Nova.pdf", type: "pdf" });
    expect(nomTelecharge("", "https://a.fr/x/kit.pdf?y=1", "pdf")).toBe("kit.pdf");
    await expect(prendre("https://site.test/a", { adresses: publique, aller: async () => rep("<!DOCTYPE html><html>") })).rejects.toThrow("une page");
    await expect(prendre("https://site.test/a", { adresses: publique, aller: async () => rep("", {}, 403) })).rejects.toThrow("connexion");
  });
  it("un fichier de l'app arrive dans etat/pieces ; un refus est dit", async () => {
    const d = mkdtempSync(join(tmpdir(), "alfred-pdf-"));
    writeFileSync(join(d, "config.env"), "ALFRED_BOT_TOKEN=x\n");
    const id = "11111111-2222-4333-8444-555555555555";
    const appel = async (_e: unknown, corps: { action: string; id: string }) => (corps.action === "fichier" && corps.id === id ? { nom: "Contrat Nova.pdf", contenu: Buffer.from("%PDF-1").toString("base64") } : null);
    expect(await telecharger(d, id, { appel })).toMatch(/Téléchargé : etat\/pieces\/\d{8}-\d{6}-Contrat Nova\.pdf/);
    expect(readdirSync(join(d, "etat/pieces"))).toHaveLength(1);
    await expect(telecharger(d, id, { appel: async () => ({ error: "fichier inconnu" }) })).rejects.toThrow("fichier inconnu");
    rmSync(d, { recursive: true });
  });
  it("nomme et découpe comme prévu", () => {
    expect(nomSortie("", "20261231-101500-Devis Nova.pdf")).toBe("Devis Nova (modifié).pdf");
    expect(nomSortie("", "Devis Nova (modifié).pdf")).toBe("Devis Nova (modifié).pdf");
    expect(nomSortie("../../x", "a.pdf")).toBe("_.._x.pdf");
    expect(morceau("etat/a.pdf:1-3,5")).toEqual({ fichier: "etat/a.pdf", pages: "1-3,5" });
    expect(morceau("etat/a.png")).toEqual({ fichier: "etat/a.png" });
    expect(rapport({ pages: [{ texte: "Bonjour à tous", tournee: 0 }, { texte: "", tournee: 0 }], champs: [], modifiable: true })).toContain("image ou scan) : p. 2");
  });
});

// Le vrai moteur (PDFKit) : sur un Mac seulement, GitHub tourne sous Linux.
const surMac = process.platform === "darwin" && spawnSync("/usr/bin/which", ["swiftc"]).status === 0;
describe.skipIf(!surMac)("PDF d'Alfred : le moteur, sur de vrais fichiers", { timeout: 120_000 }, () => {
  let d = "";
  const etapes = (e: unknown) => { writeFileSync(join(d, "etat/e.modif.json"), JSON.stringify(e)); return "etat/e.modif.json"; };
  const change = (e: unknown, nom = "sortie", src = "etat/pieces/devis.pdf") => modifier(d, src, etapes(e), nom);
  const lu = (nom = "sortie") => voir(d, `etat/documents/${nom}.pdf`);
  beforeAll(() => {
    d = mkdtempSync(join(tmpdir(), "alfred-pdf-"));
    mkdirSync(join(d, "etat/pieces"), { recursive: true });
    const p = (n: string, b: Buffer) => writeFileSync(join(d, "etat/pieces", n), b);
    p("devis.pdf", pdf([["Proposition Nova", "Reel Instagram : 1 450 \u20ac HT, valable 6 mois.", "Stories : 450 \u20ac HT, valables 6 mois.", "Compte FR00 0000 0000"], ["Page deux"], ["Page trois"]]));
    p("fiche.pdf", pdf([["Fiche fournisseur"]], { cases: true }));
    p("scan.pdf", pdf([[]]));
    p("signe.pdf", pdf([["Contrat"]], { plus: "/X[/ByteRange]" }));
    copyFileSync(join(ici, "charte/ttp-logo-bordeaux.png"), join(d, "etat/pieces/logo.png"));
    voir(d, "etat/pieces/devis.pdf");
  }, 120_000);
  afterAll(() => rmSync(d, { recursive: true, force: true }));

  it("change un prix : l'ancien a vraiment disparu, la suite de la ligne et l'original restent", () => {
    const avant = readFileSync(join(d, "etat/pieces/devis.pdf"));
    expect(change([{ remplacer: "1 450 \u20ac", par: "12 600 \u20ac" }, { remplacer: "6 mois", par: "12 mois", tous: true }])).toContain("PDF prêt : etat/documents/sortie.pdf (3 page(s))");
    const t = lu();
    expect(t).toContain("Reel Instagram : 12 600 \u20ac HT, valable 12 mois.");
    expect(t).toContain("Stories : 450 \u20ac HT, valables 12 mois.");
    expect(t).not.toContain("1 450");
    expect(t).not.toContain(" 6 mois");
    expect(readFileSync(join(d, "etat/pieces/devis.pdf")).equals(avant)).toBe(true);
  });
  it("« 450 € » n'est pas dans « 1 450 € », et un doute se dit au lieu de choisir", () => {
    change([{ remplacer: "450 \u20ac", par: "500 \u20ac" }]);
    expect(lu()).toMatch(/1 450 \u20ac HT[\s\S]*500 \u20ac HT/);
    expect(() => change([{ remplacer: "6 mois", par: "3 mois" }])).toThrow(/écrit 2 fois/);
    expect(() => change([{ remplacer: "Velta", par: "x" }])).toThrow("introuvable");
    expect(() => change([{ remplacer: "Nova", par: "un nom de marque beaucoup trop long pour tenir sur cette seule ligne de la page, vraiment, et de loin" }])).toThrow("trop long");
    expect(() => change([{ remplacer: "Nova", par: "A" }, { effacer: "Proposition Nova" }])).toThrow("déjà changé");
    expect(() => change([{ chanter: true }])).toThrow("une action par étape");
  });
  it("masque sans laisser le texte dessous, écrit et pose un logo", () => {
    change([{ masquer: "FR00 0000 0000" }, { ecrire: "Bon pour accord\nLe 5 janvier", page: 2, x: 60, y: 80 }, { image: "charte/ttp-logo-bordeaux.png", page: 1, x: 80, y: 3, largeur: 10 }]);
    const t = lu();
    expect(t).not.toContain("FR00");
    expect(t).toContain("Compte");
    expect(t).toContain("Bon pour accord");
  });
  it("remplit une case, range les pages, refuse un document signé", () => {
    expect(voir(d, "etat/pieces/fiche.pdf")).toContain("« Societe » (p. 1, texte)");
    change([{ champs: { Societe: "Agence Exemple" } }], "fiche", "etat/pieces/fiche.pdf");
    expect(lu("fiche")).toContain("« Societe » (p. 1, texte) : Agence Exemple");
    change([{ garder: "3,1" }], "pages");
    expect(lu("pages")).toMatch(/2 page\(s\)[\s\S]*Page trois[\s\S]*Proposition/);
    expect(() => change([{ tourner: 90 }], "s", "etat/pieces/signe.pdf")).toThrow("signé électroniquement");
    expect(() => change([{ effacer: "Contrat" }], "s", "etat/pieces/scan.pdf")).toThrow("scan");
  });
  it("assemble des PDF et des images", () => {
    expect(assembler(d, "Dossier Nova", ["etat/pieces/devis.pdf:2-3", "etat/pieces/logo.png", "etat/pieces/fiche.pdf"])).toContain("etat/documents/Dossier Nova.pdf (4 page(s))");
    expect(() => assembler(d, "x", ["etat/pieces/devis.pdf:9"])).toThrow("3 page(s)");
    expect(existsSync(join(d, "etat/documents/x.pdf"))).toBe(false);
  });
});
