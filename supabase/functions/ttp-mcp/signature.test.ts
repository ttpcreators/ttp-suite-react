// @isole
import * as pdfLib from "pdf-lib";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.stubGlobal("Deno", { env: { get: () => undefined } });
vi.mock("npm:pdf-lib@1.17.1", async () => await import("pdf-lib"));
vi.mock("npm:unpdf@1.8.1", async () => {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  return { getDocumentProxy: (data: Uint8Array) => pdfjs.getDocument({ data, verbosity: 0 }).promise };
});
const piece = vi.hoisted(() => ({ base64: "" }));
vi.mock("./gmail.ts", () => ({
  parseMailBox: async (_: unknown, b: unknown) => ({ box: b || "partnerships" }),
  attachmentFromThread: async (_: unknown, _b: unknown, _f: string, nom: string) => { if (!piece.base64) throw new Error("piece_introuvable"); return { nom, type: "application/pdf", base64: piece.base64 }; },
}));
const { SIGNATURE_TOOLS, carteSignature } = await import("./signature.ts");

type L = Record<string, unknown>;
const TRACE = { l: 300, h: 100, e: 6, traits: [[0, 50, 150, 10, 300, 60]] };
const MARC = "u-marc", GIANNI = "u-gianni";

async function contrat(suite = ""): Promise<Uint8Array> {
  const d = await pdfLib.PDFDocument.create();
  const f = await d.embedFont(pdfLib.StandardFonts.Helvetica);
  d.addPage([595, 842]).drawText("Contrat de collaboration. Chaque page est à parapher.", { x: 60, y: 780, size: 12, font: f });
  const p = d.addPage([595, 842]);
  p.drawText("Pour la Marque", { x: 60, y: 240, size: 11, font: f });
  p.drawText("Pour l'Agence", { x: 330, y: 240, size: 11, font: f });
  if (suite) p.drawText(suite, { x: 60, y: 700, size: 11, font: f });
  return await d.save();
}

async function base(o: { signatures?: L[] | null } = {}) {
  const fichiers: Record<string, Uint8Array> = { "a/contrat.pdf": await contrat() };
  const t: Record<string, L[] | null> = {
    documents: [{ id: "11111111-1111-4111-8111-111111111111", name: "Contrat Velta", path: "a/contrat.pdf", type: "contract", creator: "NINA VALOIS", collab_id: "c1", created_at: "2026-12-01" }],
    signatures: o.signatures === undefined ? [{ user_id: MARC, signature: TRACE, paraphe: TRACE }] : o.signatures,
    profiles: [{ user_id: MARC, display_name: "Alex" }, { user_id: GIANNI, display_name: "Sacha" }],
  };
  const table = (nom: string) => {
    const f: ((l: L) => boolean)[] = [];
    let neuve: L | null = null;
    const lus = () => (neuve ? [neuve] : (t[nom] ?? []).filter((l) => f.every((x) => x(l))));
    const err = () => (t[nom] === null ? { code: "PGRST205", message: "relation signatures" } : null);
    const q: L = {};
    for (const m of ["select", "order", "limit"]) q[m] = () => q;
    Object.assign(q, {
      eq: (c: string, v: unknown) => (f.push((l) => l[c] === v), q),
      ilike: (c: string, v: string) => (f.push((l) => String(l[c]).toLowerCase().includes(v.replace(/%/g, "").toLowerCase())), q),
      insert: (l: L) => { neuve = { id: "neuf", ...l }; t[nom]!.push(neuve); return q; },
      single: async () => ({ data: lus()[0] ?? null, error: err() }),
      maybeSingle: async () => ({ data: lus()[0] ?? null, error: err() }),
      then: (g: (r: unknown) => unknown) => Promise.resolve({ data: lus(), error: err() }).then(g),
    });
    return q;
  };
  const storage = { from: () => ({
    download: async (p: string) => (fichiers[p] ? { data: { arrayBuffer: async () => fichiers[p].slice().buffer }, error: null } : { data: null, error: { message: "absent" } }),
    upload: async (p: string, o2: Uint8Array) => { fichiers[p] = o2; return { error: null }; },
    remove: async () => ({}),
  }) };
  const sb = { from: table, storage } as never;
  const lance = (a: L, ctx: L = { userId: MARC, founder: true, agent: false }) => SIGNATURE_TOOLS[0].run(sb, ctx as never, a);
  const empreinte = async (a: L = { document: "Contrat Velta" }) => (await lance({ ...a, apercu: true })).text.match(/Empreinte : (\w+)/)![1];
  return { t, fichiers, sb, lance, empreinte };
}
let b: Awaited<ReturnType<typeof base>>;
beforeEach(async () => { b = await base(); });
const signes = () => Object.keys(b.fichiers).filter((p) => p.startsWith("signes/"));

describe("signer_document", () => {
  it("l'aperçu lit, situe la signature et n'écrit rien", async () => {
    const r = await b.lance({ document: "Contrat Velta", apercu: true, paraphes: true, mention: "Lu et approuvé" });
    expect(r.isError).toBeFalsy();
    expect(r.text).toMatch(/page 2 sur 2, à droite[\s\S]*sous « Pour l'Agence »[\s\S]*« Lu et approuvé », « Le [\s\S]*Paraphes : 1 page/);
    expect(r.text).toMatch(/non fiables/);
    expect((await b.lance({ document: "Contrat Velta", apercu: true })).text).toMatch(/alors que le document en demande/);
    expect(signes()).toEqual([]);
    expect(b.t.documents).toHaveLength(1);
  }, 60_000); // le premier charge le lecteur de PDF : plus de 5 s quand la machine est occupée

  it("signe une copie rangée comme l'original, qui ne change pas", async () => {
    const avant = b.fichiers["a/contrat.pdf"].slice();
    expect((await b.lance({ document: "Contrat Velta" })).text).toMatch(/aperçu/);
    const r = await b.lance({ document: "Contrat Velta", empreinte: await b.empreinte() });
    expect(r.text).toMatch(/Signé au nom de Alex : Contrat Velta \(signé\)/);
    expect(b.t.documents![1]).toMatchObject({ name: "Contrat Velta (signé)", type: "contract", creator: "NINA VALOIS", collab_id: "c1", path: signes()[0] });
    expect(b.fichiers["a/contrat.pdf"]).toEqual(avant);
    expect((await pdfLib.PDFDocument.load(b.fichiers[signes()[0]])).getPageCount()).toBe(2);
  });

  it("le document a changé depuis l'aperçu : rien n'est signé", async () => {
    const empreinte = await b.empreinte();
    b.fichiers["a/contrat.pdf"] = await contrat("Droits cédés sans limite de durée");
    expect(await b.lance({ document: "Contrat Velta", empreinte })).toMatchObject({ isError: true, text: expect.stringMatching(/a changé/) });
    expect(signes()).toEqual([]);
  });

  it("un agent signe avec la signature de la personne qui a validé, jamais une autre", async () => {
    const empreinte = await b.empreinte();
    const appel = { document: "Contrat Velta", empreinte };
    const agent = { userId: MARC, founder: true, agent: true };
    expect((await b.lance(appel, agent)).text).toMatch(/Personne n'a validé/);
    expect((await b.lance(appel, { ...agent, validePar: GIANNI })).text).toMatch(/Sacha n'a pas encore enregistré/);
    expect((await b.lance(appel, { ...agent, valideur: GIANNI, validePar: MARC })).text).toMatch(/au nom de Alex/);
    expect(signes()).toHaveLength(1);
  });

  it("la carte est écrite d'après le document lui même", async () => {
    const agent = { userId: MARC, founder: true, agent: true, valideur: MARC } as never;
    expect(await carteSignature(b.sb, agent, { document: "Contrat Velta" })).toHaveProperty("erreur");
    const c = await carteSignature(b.sb, agent, { document: "Contrat Velta", empreinte: await b.empreinte() });
    expect(c).toMatchObject({ nom: "Signer « Contrat Velta »", texte: expect.stringMatching(/Contrat Velta \(2 pages\)[\s\S]*page 2 sur 2[\s\S]*n'est envoyé à personne[\s\S]*app\.ttpcreators\.pro/) });
  });

  it("une pièce jointe d'un mail se signe sans la montrer à un créateur", async () => {
    const mail = { fil: "18f0a", nom: "Contrat Nova.pdf", boite: "talent" };
    expect((await b.lance({ ...mail, apercu: true })).text).toMatch(/introuvable dans ce mail/);
    piece.base64 = btoa(String.fromCharCode(...(await contrat())));
    const c = await carteSignature(b.sb, { userId: MARC, founder: true, agent: false } as never, { ...mail, empreinte: await b.empreinte(mail) });
    expect(c).toMatchObject({ texte: expect.stringMatching(/open=mails&thread=18f0a&box=talent/) });
    await b.lance({ ...mail, empreinte: await b.empreinte(mail) });
    expect(b.t.documents![1]).toMatchObject({ name: "Contrat Nova (signé)", creator: null });
  });

  it("dit clairement ce qui bloque", async () => {
    expect((await b.lance({ document: "Inconnu", apercu: true })).text).toMatch(/introuvable/);
    expect((await b.lance({ apercu: true })).text).toMatch(/quel document/);
    expect((await b.lance({ document: "Contrat Velta", apercu: true, page: 9 })).text).toMatch(/en a 2/);
    b.fichiers["a/contrat.pdf"] = new TextEncoder().encode("%PDF-1.7 /ByteRange [0 1 2 3]");
    expect((await b.lance({ document: "Contrat Velta", apercu: true })).text).toMatch(/signature électronique/);
    b = await base({ signatures: null });
    expect((await b.lance({ document: "Contrat Velta", apercu: true })).text).toMatch(/pas encore en place/);
  });
});
