import { describe, expect, it } from "vitest";
import * as lib from "pdf-lib";
import { avecTextes, chemin, dateDuJour, dejaCertifie, hauteur, lirePage, lireTrace, nomSigne, placeSignature, placesParaphes, rogner, tamponner, type PageLue, type Trace } from "./signature.ts";

const trace: Trace = { l: 300, h: 100, e: 6, traits: [[0, 0, 150, 100, 300, 0]] };
const page = (mots: PageLue["mots"] = []): PageLue => ({ l: 595, h: 842, mots });

/** Le premier point du tracé, relu dans le PDF enregistré. */
async function premierPoint(octets: Uint8Array, n = 0): Promise<[number, number]> {
  const doc = await lib.PDFDocument.load(octets);
  const flux = doc.getPages()[n].node.Contents() as lib.PDFArray;
  const textes = flux.asArray().map((r) => {
    const s = doc.context.lookup(r) as lib.PDFRawStream;
    return new TextDecoder("latin1").decode(lib.decodePDFRawStream(s).decode());
  });
  const m = /(-?[\d.]+) (-?[\d.]+) m\n/.exec(textes.find((t) => / m\n/.test(t))!)!;
  return [Number(m[1]), -Number(m[2])];
}
async function pdf(rotation = 0): Promise<Uint8Array> {
  const doc = await lib.PDFDocument.create();
  for (let i = 0; i < 2; i++) doc.addPage([600, 800]).setRotation(lib.degrees(rotation));
  return doc.save();
}

describe("signature", () => {
  it("rogne le tracé, et refuse un simple appui", () => {
    const t = rogner([[100, 100, 200, 150]], 4)!;
    expect(t.l).toBe(300);
    expect(t.h).toBeCloseTo((54 / 104) * 300, 0);
    expect(rogner([[100, 100]], 4)).toBeNull();
    expect(rogner([], 4)).toBeNull();
    expect(lireTrace(JSON.parse(JSON.stringify(t)))).toEqual(t);
    for (const faux of [null, {}, { ...t, traits: [[1, 2, 3]] }, { ...t, traits: [["a", "b"]] }, { ...t, l: 1e9 }]) expect(lireTrace(faux)).toBeNull();
  });

  it("dessine un chemin arrondi", () => {
    expect(chemin([[0, 0, 10, 10, 20, 0]])).toBe("M 0 0 Q 10 10 15 5 L 20 0");
  });

  it("place un paraphe par page, après « Paraphes : » s'il est écrit", () => {
    const [a, b] = placesParaphes([page([{ t: "Paraphes :", x: 50, y: 800, l: 40 }]), page()], trace);
    expect(a.x * 595).toBeCloseTo(96, 0);
    expect(a.y * 842).toBeLessThan(800);
    expect(b.x).toBeGreaterThan(0.8);
    expect(b.y).toBeGreaterThan(0.88);
  });

  it("signe sous la bonne partie, sinon en bas de la dernière page", () => {
    const fin = page([
      { t: "Pour l'Agence", x: 60, y: 600, l: 80 }, { t: "Pour le Talent", x: 330, y: 600, l: 80 },
      { t: "Signature", x: 60, y: 620, l: 50 }, { t: "Signature", x: 330, y: 620, l: 50 },
    ]);
    const agence = placeSignature([page(), fin], trace), talent = placeSignature([page(), fin], trace, "createur");
    expect(agence.page).toBe(1);
    expect(agence.x * 595).toBeCloseTo(60, 0);
    expect(talent.x * 595).toBeCloseTo(330, 0);
    expect(agence.y * 842).toBeGreaterThan(600);
    expect(placeSignature([page(), page()], trace)).toMatchObject({ page: 1, y: 0.8 });
    // Rien d'écrit pour signer, mais du texte à cet endroit : la place vide la plus proche.
    const ligne = (y: number) => ({ t: "Statistiques", x: 420, y, l: 120 });
    const ailleurs = placeSignature([page([ligne(680), ligne(700)])], trace);
    expect(ailleurs.x * 595 + ailleurs.l * 595 < 420 || ailleurs.y * 842 > 700).toBe(true);
    // Une phrase du contrat qui parle de signature n'est pas l'endroit où signer.
    expect(placeSignature([page([{ t: "La signature du présent contrat vaut acceptation de toutes ses clauses par les parties.", x: 60, y: 100, l: 400 }])], trace).y).toBe(0.8);
  });

  it("lit d'un bloc les mots voisins d'une ligne", () => {
    const mot = (str: string, x: number, y: number, width: number) => ({ str, width, transform: [9, 0, 0, 9, x, y] });
    const lue = lirePage({ width: 595, height: 842, transform: [1, 0, 0, -1, 0, 842] }, [
      mot("Pour ", 60, 240, 22), mot("TTP ", 82, 240, 18), mot("Creators", 100, 240, 38), mot("Pour ", 330, 240, 22), mot("Léna", 352, 240, 20),
      mot("très", 60, 200, 16), mot("espacé", 92, 200, 30), { str: " ", width: 3, transform: [9, 0, 0, 9, 122, 200] },
    ]);
    expect(lue.mots.map((m) => m.t)).toEqual(["Pour TTP Creators", "Pour Léna", "très espacé"]);
    expect(lue.mots[0]).toMatchObject({ x: 60, y: 602, l: 78, e: 9 });
  });

  // Le bas d'un contrat de l'app : deux noms, un cadre sous chacun, puis la légende du cadre.
  const bloc = (noms: [string, string], legendes: [string, string], detail = ""): PageLue["mots"] => [
    { t: "acceptation de toutes ses clauses à compter de la signature des Parties.", x: 60, y: 560, l: 300, e: 9 },
    { t: noms[0], x: 60, y: 600, l: 80, e: 9 }, { t: noms[1], x: 330, y: 600, l: 80, e: 9 },
    ...(detail ? [{ t: detail, x: 60, y: 614, l: 60, e: 8 }] : []),
    ...legendes.flatMap((t, i) => (t ? [{ t, x: i ? 330 : 60, y: 700, l: 180, e: 7 }] : [])),
    { t: "TTP Creators · ttpcreators.pro", x: 40, y: 740, l: 120, e: 7 },
  ];
  const LEGENDE = "Date et signature, précédées de « Lu et approuvé »";
  const enPoints = (t: { x: number; y: number }) => [Math.round(t.x * 595), Math.round(t.y * 842)];

  it("signe dans le cadre, entre le nom de la partie et sa légende", () => {
    const p = page(bloc(["Pour TTP Creators", "Pour Léna Essai"], [LEGENDE, LEGENDE]));
    const agence = placeSignature([p], trace), lena = placeSignature([p], trace, "createur", "Léna Essai");
    expect(enPoints(agence)[0]).toBe(60);
    // Le nom du créateur, jamais « TTP Creators », qui ressemble pourtant à « creator ».
    expect(enPoints(lena)[0]).toBe(330);
    for (const s of [agence, lena]) {
      expect(s.y * 842).toBeGreaterThan(602);
      expect((s.y + hauteur(s, p, trace)) * 842).toBeCloseTo(686, 0);
      expect(s.cadre).toMatchObject({ mention: "Lu et approuvé", date: true });
    }
  });

  it("s'aide du cadre d'à côté quand le sien n'a pas de légende, sans lui prendre sa mention", () => {
    const p = page([...bloc(["Pour l'Agence", "Pour le Talent"], ["", "(signature précédée de la mention manuscrite « Lu et"], "TTP Creators"), { t: "approuvé »)", x: 330, y: 710, l: 40, e: 7 }]);
    const agence = placeSignature([p], trace), talent = placeSignature([p], trace, "createur");
    expect(enPoints(agence)[0]).toBe(60);
    expect(agence.y * 842).toBeGreaterThan(614);
    expect((agence.y + hauteur(agence, p, trace)) * 842).toBeLessThan(690);
    expect(agence.cadre).toMatchObject({ mention: "", date: false });
    expect(talent.cadre).toMatchObject({ mention: "Lu et approuvé", date: false });
  });

  it("date la signature de chacun quand « Fait à …, le …… » est resté vide", () => {
    const cadres = (fait: string) => {
      const p = page([{ t: fait, x: 60, y: 560, l: 300, e: 9 }, ...bloc(["Pour l'Agence", "Pour le Talent"], ["", "(signature précédée de la mention manuscrite « Lu et"], "TTP Creators"), { t: "approuvé »)", x: 330, y: 710, l: 40, e: 7 }]);
      return [placeSignature([p], trace).cadre?.date, placeSignature([p], trace, "createur").cadre?.date];
    };
    expect(cadres("Fait à Lyon, le …………… , en deux (2) exemplaires originaux.")).toEqual([true, true]);
    expect(cadres("Fait à Lyon, le ______________")).toEqual([true, true]);
    expect(cadres("Fait à Lyon, le 30 décembre 2026, en deux (2) exemplaires originaux.")).toEqual([false, false]);
  });

  it("écrit la mention et la date en haut du cadre, la signature dessous", () => {
    const p = page(bloc(["Pour TTP Creators", "Pour Léna Essai"], [LEGENDE, LEGENDE]));
    const s = placeSignature([p], trace);
    const [texte, signe] = avecTextes(s, p, trace, { mention: "Lu et approuvé", date: "Le 29 décembre 2026" });
    expect(texte).toMatchObject({ genre: "texte", texte: "Lu et approuvé, le 29 décembre 2026", y: s.cadre!.haut });
    expect(signe.y).toBeGreaterThanOrEqual(texte.y + hauteur(texte, p, null));
    expect(signe.y + hauteur(signe, p, trace)).toBeCloseTo(s.cadre!.bas, 5);
    expect(signe).not.toHaveProperty("cadre");
    // Rien à écrire : la signature seule, à sa place.
    expect(avecTextes(s, p, trace, {})).toEqual([{ page: 0, genre: "signature", x: s.x, y: s.y, l: s.l }]);
  });

  it("met les initiales de chacun sur son trait", () => {
    const bas = page([{ t: "Paraphes :   _______________   _______________", x: 48, y: 794, l: 190, e: 7 }, { t: "Page 1 sur 2", x: 490, y: 794, l: 40, e: 7 }]);
    const milieu = (role: "agence" | "createur") => { const [t] = placesParaphes([bas], trace, role); return (t.x + t.l / 2) * 595; };
    expect(milieu("agence")).toBeGreaterThan(105);
    expect(milieu("agence")).toBeLessThan(145);
    expect(milieu("createur")).toBeGreaterThan(180);
    expect(milieu("createur")).toBeLessThan(225);
  });

  it("pose le tracé au même endroit de l'écran, page droite ou tournée", async () => {
    const t = [{ page: 0, genre: "signature" as const, x: 0.1, y: 0.2, l: 0.3 }];
    // Page de 600 × 800 : (60, 160) depuis le haut à gauche.
    expect(await premierPoint(await tamponner(lib, await pdf(), t, { signature: trace }))).toEqual([60, 640]);
    // Tournée d'un quart de tour, elle s'affiche en 800 × 600 : (80, 120) depuis le haut à gauche.
    expect(await premierPoint(await tamponner(lib, await pdf(90), t, { signature: trace }))).toEqual([120, 80]);
    expect(await premierPoint(await tamponner(lib, await pdf(180), t, { signature: trace }))).toEqual([540, 160]);
    expect(await premierPoint(await tamponner(lib, await pdf(270), t, { signature: trace }))).toEqual([480, 720]);
  });

  it("écrit une date, garde l'original et refuse ce qu'il ne peut pas signer", async () => {
    const avant = await pdf();
    const apres = await tamponner(lib, avant, [{ page: 1, genre: "texte", x: 0.1, y: 0.1, l: 0.02, texte: "Lu et approuvé ✅" }], {});
    expect(apres.length).toBeGreaterThan(avant.length);
    await expect(tamponner(lib, avant, [], {})).rejects.toThrow("rien");
    await expect(tamponner(lib, new Uint8Array([1, 2, 3]), [], {})).rejects.toThrow("illisible");
    expect(dejaCertifie(avant)).toBe(false);
    expect(dejaCertifie(new TextEncoder().encode("<< /Type /Sig /ByteRange [0 1 2 3] >>"))).toBe(true);
  });

  it("nomme et date", () => {
    expect(nomSigne("Contrat Velta.pdf")).toBe("Contrat Velta (signé).pdf");
    expect(nomSigne("Contrat Velta (signé).pdf")).toBe("Contrat Velta (signé).pdf");
    expect(dateDuJour(false, new Date("2026-12-29T12:00:00Z"))).toBe("Le 29 décembre 2026");
    expect(dateDuJour(true, new Date("2026-12-29T12:00:00Z"))).toBe("29 December 2026");
  });
});
