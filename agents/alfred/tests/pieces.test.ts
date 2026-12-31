import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { choisir, genreFichier, nomJuste, numeroter, pieceMail, pourMarc, ranger, texteListe } from "../pieces.mjs";

const ici = fileURLToPath(new URL("..", import.meta.url));
const o = (s: string) => Buffer.from(s, "latin1");
const JPG = Buffer.concat([o("\xff\xd8\xff\xe0"), Buffer.alloc(200, 7)]);
const LISTE = {
  ok: true,
  fichiers: [
    { nom: "photo-1.jpg", type: "image/jpeg", octets: 900_000, genre: "photo", piece: "PIECE_1", message: "msg001", de: "Zoé", date: "30 déc." },
    { nom: "image001.png", type: "image/png", octets: 4000, genre: "decor", piece: "LOGO_1", message: "msg001", de: "Zoé", date: "30 déc." },
    { nom: "Brief Nova.pdf", type: "application/pdf", octets: 4, genre: "joint", data: Buffer.from("%PDF-1.4").toString("base64url"), message: "msg001", de: "Zoé", date: "30 déc." },
  ],
  liens: [{ nom: "Vos photos", url: "https://site.test/photos.zip" }],
  images: ["https://a.test/moodboard%20nova.jpg"],
};

let d = "";
beforeEach(() => {
  d = mkdtempSync(join(tmpdir(), "alfred-pieces-"));
  mkdirSync(join(d, "etat"));
  writeFileSync(join(d, "config.env"), "ALFRED_BOT_TOKEN=x\n");
});
afterEach(() => rmSync(d, { recursive: true, force: true }));

describe("sortir un document ou une photo d'un mail", () => {
  it("numérote les fichiers, les liens, les images, et les logos en dernier", () => {
    const t = numeroter(LISTE);
    expect(t.map((x) => `${x.n} ${x.nom}`)).toEqual(["1 photo-1.jpg", "2 Brief Nova.pdf", "3 Vos photos", "4 moodboard nova.jpg", "5 image001.png"]);
    expect(texteListe(t)).toContain("1. photo-1.jpg (photo dans le texte, 879 Ko · Zoé · 30 déc.)");
    expect(texteListe([])).toContain("Cherche un autre fil");
  });
  it("comprend un numéro, plusieurs, un nom, « photos » et « tout », et ne choisit pas au hasard", () => {
    const t = numeroter(LISTE), n = (q: string) => choisir(t, q).map((x) => x.n);
    expect(n("2")).toEqual([2]);
    expect(n("1, 3")).toEqual([1, 3]);
    expect(n("brief nova")).toEqual([2]);
    expect(n("les photos")).toEqual([1]);
    expect(n("tout")).toEqual([1, 2]);
    expect(n("5")).toEqual([5]);
    expect(n("o")).toEqual([]);
    expect(choisir(numeroter({ liens: LISTE.liens }), "tout")).toHaveLength(1);
  });
  it("lit le vrai type et corrige le nom", () => {
    expect(genreFichier(JPG)).toBe("jpg");
    expect(genreFichier(o("\0\0\0\x18ftypheic"))).toBe("heic");
    expect(genreFichier(o("\0\0\0\x18ftypqt  "))).toBe("mov");
    expect(genreFichier(o("PK\x03\x04 word/document.xml"))).toBe("docx");
    expect(genreFichier(o("bonjour"), "notes.txt")).toBeNull();
    for (const [c, n] of [["MZ..", "photo.jpg"], ["#!/bin/sh", "a"], ["\xcf\xfa\xed\xfe", "a.pdf"], ["texte", "facture.pdf.command"]]) expect(genreFichier(o(c), n), n).toBe("programme");
    expect(nomJuste("IMG_1", "jpg")).toBe("IMG_1.jpg");
    expect(nomJuste("photo.png", "jpg")).toBe("photo.jpg");
    expect(nomJuste("photo.JPEG", "jpg")).toBe("photo.JPEG");
    expect(nomJuste("Contrat v1.2", "pdf")).toBe("Contrat v1.2.pdf");
  });
  it("une commande : la photo sort, et part à Marc sous son nom", async () => {
    const vus: Record<string, unknown>[] = [];
    const appel = async (_: unknown, c: Record<string, unknown>) => { vus.push(c); return c.liste ? LISTE : { data: JPG.toString("base64url") }; };
    const r = await pieceMail(d, ["talent", "fil001", "photos", "--marc", "03"], { appel });
    expect(vus[1]).toMatchObject({ boite: "talent", fil: "fil001", message: "msg001", piece: "PIECE_1" });
    expect(r).toContain("1 fichier(s) partent à Marc");
    const envoi = join(d, "etat", readdirSync(join(d, "etat")).find((x) => x.startsWith("envoi"))!);
    expect(readdirSync(envoi)).toEqual(["03-photo-1.jpg"]);
    expect(readFileSync(join(envoi, "03-photo-1.jpg")).equals(JPG)).toBe(true);
    expect(await pieceMail(d, ["talent", "fil001"], { appel })).toContain("ajoute --marc");
    expect(await pieceMail(d, ["talent", "fil001", "contrat"], { appel })).toContain("ne désigne pas un seul fichier");
    expect(await pieceMail(d, ["talent", "fil001"], { appel: async () => ({ error: "gmail_404" }) })).toContain("N'abandonne pas");
  });
  it("un raté n'arrête pas les autres", async () => {
    const appel = async (_: unknown, c: Record<string, unknown>) => (c.liste ? LISTE : { error: "Gmail (500)" });
    const r = await pieceMail(d, ["talent", "fil001", "tout"], { appel });
    expect(r).toContain("photo-1.jpg : pas sorti, Gmail (500)");
    expect(r).toMatch(/Brief Nova\.pdf : "etat\/pieces\/.*Brief Nova\.pdf"/);
  });
  it("deux fichiers du même nom ne s'écrasent pas ; un programme n'est jamais gardé", () => {
    const a = ranger(d, JPG, "image.jpg").fichiers[0], b = ranger(d, Buffer.concat([JPG, o("x")]), "image.jpg").fichiers[0];
    expect(a).not.toBe(b);
    expect(() => ranger(d, o("MZ\x90"), "media-kit.pdf")).toThrow("programme");
    expect(readdirSync(join(d, "etat/pieces"))).toHaveLength(2);
  });
  it("les vraies commandes répondent (les fichiers s'importent entre eux, sans se bloquer)", () => {
    const node = (...a: string[]) => { const r = spawnSync("node", a, { cwd: d, encoding: "utf8", timeout: 20_000 }); return r.stdout + r.stderr; };
    for (const f of readdirSync(ici).filter((x) => x.endsWith(".mjs"))) copyFileSync(join(ici, f), join(d, f));
    writeFileSync(join(d, "config.env"), "ALFRED_BOT_TOKEN=x\nTELEGRAM_CHAT_ID=1\n");
    expect(node("pdf.mjs", "telecharger", "https://127.0.0.1/a.pdf")).toBe("Pas fait : ce lien mène au réseau de la maison, pas à un site public.\n");
    expect(node("telegram.mjs", "piece-mail")).toContain("Usage : node telegram.mjs piece-mail");
    expect(node("spark.mjs", "attachment")).toContain("Usage : node spark.mjs attachment");
  });
  it("est installé avec les autres, et Spark s'en sert", () => {
    const inst = readFileSync(join(ici, "installer.sh"), "utf8");
    expect(inst).toContain('"$SRC/pieces.mjs"');
    expect(/garde=\(([\s\S]*?)\)/.exec(inst)?.[1].split(/\s+/)).toContain("pieces.mjs");
    expect(readFileSync(join(ici, "spark.mjs"), "utf8")).toContain('import("./pieces.mjs")');
  });
});

describe.skipIf(process.platform !== "darwin")("sortir d'un mail, avec les outils du Mac", () => {
  const publique = async () => [{ address: "93.184.216.34" }];
  it("photo d'iPhone en JPEG, texte d'un Word", () => {
    const png = join(ici, "charte/ttp-logo-bordeaux.png"), heic = join(d, "a.heic"), docx = join(d, "b.docx");
    execFileSync("/usr/bin/sips", ["-s", "format", "heic", png, "--out", heic], { stdio: "ignore" });
    writeFileSync(join(d, "b.txt"), "Clause de prix");
    execFileSync("/usr/bin/textutil", ["-convert", "docx", "-output", docx, join(d, "b.txt")]);
    const p = ranger(d, readFileSync(heic), "IMG_2210.HEIC").fichiers[0];
    expect(p).toMatch(/IMG_2210\.jpg$/);
    expect(genreFichier(readFileSync(p))).toBe("jpg");
    const w = ranger(d, readFileSync(docx), "Contrat.docx").fichiers[0];
    expect(readFileSync(w.replace(/docx$/, "txt"), "utf8")).toContain("Clause de prix");
  });
  it("un transfert de photos en zip : ouvert, sans lien ni programme, même deux fois le même nom", async () => {
    const z = join(d, "z");
    for (const x of ["1", "2", "__MACOSX"]) mkdirSync(join(z, x), { recursive: true });
    writeFileSync(join(z, "1/photo.jpg"), JPG);
    writeFileSync(join(z, "2/photo.jpg"), Buffer.concat([JPG, o("2")]));
    writeFileSync(join(z, "__MACOSX/._photo.jpg"), "x");
    writeFileSync(join(z, "ouvre-moi.command"), "#!/bin/sh");
    symlinkSync("/etc/hosts", join(z, "lien.jpg"));
    execFileSync("/usr/bin/zip", ["-q", "-r", "-y", join(d, "photos.zip"), "."], { cwd: z });
    const zip = readFileSync(join(d, "photos.zip"));
    const appel = async () => LISTE;
    const r = await pieceMail(d, ["talent", "fil001", "3", "--marc"], { appel, adresses: publique, aller: async () => new Response(new Uint8Array(zip)) });
    expect(r).toContain("archive ouverte, 2 fichier(s), 1 programme(s) écarté(s)");
    expect(r).toContain("2 fichier(s) partent à Marc");
  });
  it("un texte part en zip (sinon Telegram en ferait un message), un fichier trop lourd par un lien", () => {
    mkdirSync(join(d, "etat/pieces"));
    const t = join(d, "etat/pieces/20261231-101500-notes.txt");
    writeFileSync(t, "bonjour");
    expect(pourMarc(d, [t])).toEqual({ n: 1, refus: [] });
    const envoi = join(d, "etat", readdirSync(join(d, "etat")).find((x) => x.startsWith("envoi"))!);
    expect(readdirSync(envoi)).toEqual(["02-notes.txt.zip"]);
    expect(existsSync(t)).toBe(true);
  });
});
