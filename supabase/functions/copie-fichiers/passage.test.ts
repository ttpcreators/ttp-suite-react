// @isole : fetch est remplacé par un faux Google (Drive et Gmail) ; la base est en mémoire.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EtatCopie } from "../_shared/copieFichiers.ts";
import { type Acces, type Base, passage } from "./passage.ts";

type Ligne = Record<string, unknown>;
type Objet = { chemin: string; contenu: string; mime: string; le: string; octets?: number };
type Mail = { id: string; fil: string; le: string; de: string; a: string; objet: string; libelles?: string[]; pieces: { nom: string; contenu: string; mime?: string }[] };

const NUIT = new Date("2026-12-30T01:10:00Z");
/** `envoye` : un fichier, visible une fois son contenu reçu. Un dossier l'est tout de suite. */
let drive: { id: string; nom: string; parent: string | null; contenu?: string; envoye?: boolean; marque: string }[];
let tables: Record<string, Ligne[]>;
let stockage: Objet[];
let mails: Mail[];
let panne: { drive?: () => Response | null; stockage?: (chemin: string) => boolean; registre?: (l: Ligne) => boolean; gmail?: boolean };
let envois: number;

/** Une table en mémoire, avec juste ce que passage.ts demande à Supabase. */
function requete(table: string) {
  const filtres: ((l: Ligne) => boolean)[] = [];
  let bornes: [number, number] = [0, 999];
  let agir: () => { data: unknown; error: { message: string } | null } = () => ({ data: (tables[table] ?? []).filter((l) => filtres.every((f) => f(l))).slice(bornes[0], bornes[1] + 1), error: null });
  const q: Record<string, unknown> = {
    select: () => q, order: () => q, limit: () => q, not: () => q,
    eq: (c: string, v: unknown) => (filtres.push((l) => l[c] === v), q),
    lt: (c: string, v: never) => (filtres.push((l) => (l[c] as never) < v), q),
    in: (c: string, v: unknown[]) => (filtres.push((l) => v.includes(l[c])), q),
    range: (de: number, a: number) => ((bornes = [de, a]), q),
    upsert: (l: Ligne) => {
      agir = () => {
        if (panne.registre?.(l)) return { data: null, error: { message: "coupé" } };
        const t = (tables[table] ??= []);
        const i = t.findIndex((x) => x.cle === l.cle);
        if (i < 0) t.push({ id: `r${t.length}`, ...l });
        else t[i] = { ...t[i], ...l };
        return { data: null, error: null };
      };
      return q;
    },
    update: (champs: Ligne) => {
      agir = () => {
        for (const l of tables[table] ?? []) if (filtres.every((f) => f(l))) Object.assign(l, champs);
        return { data: null, error: null };
      };
      return q;
    },
    then: (ok: (v: unknown) => unknown) => Promise.resolve(agir()).then(ok),
  };
  return q;
}
const registre = () => tables.fichiers_copies ?? [];
/** La fonction SQL du même nom (essayée sur une vraie base : sql/2026-12-29-copie-fichiers.sql). */
const aCopier = (max: number, chemin?: string) => stockage
  .filter((o) => {
    if (chemin && o.chemin !== chemin) return false;
    const l = registre().find((r) => r.cle === `app:${o.chemin}`);
    return !l || (l.etat === "echec" && Number(l.essais) < 5 && Date.now() - Date.parse(String(l.maj_le)) > 20 * 3_600_000);
  })
  .slice(0, max)
  .map((o) => {
    const d = (tables.documents ?? []).find((x) => x.path === o.chemin);
    return { chemin: o.chemin, octets: o.octets ?? o.contenu.length, mime: o.mime, depose_le: o.le, createur: d?.creator ?? null, type: d?.type ?? null, nom: d?.name ?? null, marque: null, essais: Number(registre().find((r) => r.cle === `app:${o.chemin}`)?.essais ?? 0) };
  });
const base: Base = {
  from: requete,
  rpc: (f, a) => {
    const n = (e: string[]) => registre().filter((l) => e.includes(String(l.etat))).length;
    if (f === "fichiers_a_copier") return Promise.resolve({ data: aCopier(Number(a?.p_max), a?.p_chemin as string | undefined), error: null });
    return Promise.resolve({ data: { fichiers: n(["copie"]), videos: n(["video"]), videosOctets: 0, echecs: n(["echec", "trop_lourd"]), restants: aCopier(500).length }, error: null });
  },
  storage: {
    from: () => ({
      download: (chemin: string) => {
        const o = stockage.find((x) => x.chemin === chemin);
        return Promise.resolve(!o || panne.stockage?.(chemin) ? { data: null, error: { message: "indisponible" } } : { data: new Blob([o.contenu]), error: null });
      },
    }),
  },
};

const b64 = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const rep = (o: unknown, init?: ResponseInit) => new Response(JSON.stringify(o), init);
/** Drive et Gmail, tels que l'app les appelle. */
async function google(entree: string | URL | Request, init?: RequestInit): Promise<Response> {
  const u = new URL(String(entree));
  if (u.hostname === "www.googleapis.com") {
    const refus = panne.drive?.();
    if (refus) return refus;
    if (init?.method === "PUT") {
      const f = drive.find((x) => x.id === u.searchParams.get("envoi"))!;
      f.contenu = new TextDecoder().decode(init.body as Uint8Array);
      envois++;
      return rep({ id: f.id });
    }
    if (init?.method === "POST") {
      const c = JSON.parse(String(init.body)) as { name: string; parents?: string[]; appProperties: { ttp: string } };
      const f = { id: `d${drive.length}`, nom: c.name, parent: c.parents?.[0] ?? null, marque: c.appProperties.ttp, envoye: u.pathname.startsWith("/upload/") };
      drive.push(f);
      return u.pathname.startsWith("/upload/") ? new Response("", { headers: { location: `https://www.googleapis.com/upload/drive/v3/files?envoi=${f.id}` } }) : rep({ id: f.id });
    }
    const marque = /value='([^']+)'/.exec(u.searchParams.get("q") ?? "")?.[1];
    return rep({ files: drive.filter((x) => x.marque === marque && (!x.envoye || x.contenu !== undefined)).map((x) => ({ id: x.id })) });
  }
  if (panne.gmail) return rep({ error: "non" }, { status: 400 });
  const piece = /messages\/([^/]+)\/attachments\/(\d+)/.exec(u.pathname);
  if (piece) return rep({ data: b64(mails.find((m) => m.id === piece[1])!.pieces[Number(piece[2])].contenu) });
  const un = /messages\/([^/]+)$/.exec(u.pathname);
  if (un) {
    const m = mails.find((x) => x.id === un[1])!;
    return rep({
      threadId: m.fil, labelIds: m.libelles ?? ["INBOX"], internalDate: String(Date.parse(m.le)),
      payload: {
        headers: [["From", m.de], ["To", m.a], ["Subject", m.objet]].map(([name, value]) => ({ name, value })),
        parts: m.pieces.map((p, i) => ({ filename: p.nom, mimeType: p.mime ?? "application/pdf", body: { attachmentId: String(i), size: p.contenu.length } })),
      },
    });
  }
  const [, apres, avant] = /after:(\d+) before:(\d+)/.exec(u.searchParams.get("q") ?? "")!.map(Number);
  // Comme le vrai Gmail : sans résultat, pas de « messages » ; et si « fields » ne garde que la liste, aucun texte du tout.
  const trouves = mails.filter((m) => Date.parse(m.le) / 1000 >= apres && Date.parse(m.le) / 1000 < avant).map((m) => ({ id: m.id }));
  const entiere = !u.searchParams.has("fields");
  return trouves.length || entiere ? rep({ ...(trouves.length ? { messages: trouves } : {}), ...(entiere ? { resultSizeEstimate: trouves.length } : {}) }) : new Response("");
}

const acces = (o: Partial<Acces> = {}): Acces => ({ sb: base, drive: "jeton", boites: { partnerships: () => Promise.resolve("jeton") }, domaine: "agence.test", maintenant: NUIT, ...o });
/** L'arborescence de Drive, chemin par chemin. */
const rangement = () => {
  const chemin = (id: string | null): string => {
    const d = drive.find((x) => x.id === id);
    return d ? `${chemin(d.parent)}/${d.nom}` : "";
  };
  return drive.filter((x) => x.contenu !== undefined).map((x) => chemin(x.id)).sort();
};

beforeEach(() => {
  drive = []; stockage = []; mails = []; panne = {}; envois = 0;
  tables = {
    fichiers_copies: [], documents: [], collab_mails: [{ fil: "f-tom", collabs: { creator: "Tom Essai", brand: "Nova" } }],
    creators: [{ name: "Léa Exemple", email: null, email_pro: null }, { name: "Tom Essai", email: null, email_pro: null }],
    creator_mail_settings: [{ creator: "Léa Exemple", alias: "lea@agence.test", enabled: true }],
    contacts: [{ email: "paul@maison-alba.test", brand: "Maison Alba" }],
  };
  vi.stubGlobal("fetch", vi.fn(google));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

const depot = (chemin: string, contenu: string, fiche?: { creator?: string; type: string; name: string }, mime = "application/pdf") => {
  stockage.push({ chemin, contenu, mime, le: "2026-12-10T10:00:00Z" });
  if (fiche) tables.documents.push({ path: chemin, creator: fiche.creator ?? null, type: fiche.type, name: fiche.name });
};

describe("une nuit de copie", () => {
  it("range chaque fichier par créateur et par type, laisse les vidéos, et ne refait rien la fois suivante", async () => {
    depot("contrats/maison-alba-1766990000000.pdf", "contrat", { creator: "Léa Exemple", type: "contract", name: "Contrat Maison Alba" });
    depot("creator-uploads/u1/contenu-1766990000000-0.mp4", "film", { creator: "Léa Exemple", type: "contenu", name: "Contenu" }, "video/mp4");
    depot("1766990000000-charte.pdf", "charte", { type: "autre", name: "Charte.pdf" });
    mails.push(
      { id: "m1", fil: "f1", le: "2026-12-12T09:00:00Z", de: "Paul <paul@maison-alba.test>", a: "lea@agence.test", objet: "Le brief", pieces: [{ nom: "brief.pdf", contenu: "brief" }] },
      { id: "m2", fil: "f-tom", le: "2026-02-03T09:00:00Z", de: "contact@agence.test", a: "compta@nova.test", objet: "Votre facture", libelles: ["SENT"], pieces: [{ nom: "F-2026-004.pdf", contenu: "facture" }] },
    );
    const e = await passage(acces(), null);
    expect(rangement()).toEqual([
      "/TTP Suite · Fichiers/Agence/Autres/2026-12-10 · Charte.pdf",
      "/TTP Suite · Fichiers/Léa Exemple/Briefs/2026-12-12 · Maison Alba · brief.pdf",
      "/TTP Suite · Fichiers/Léa Exemple/Contrats/2026-12-10 · Contrat Maison Alba.pdf",
      "/TTP Suite · Fichiers/Tom Essai/Factures/2026-02-03 · Nova · F-2026-004.pdf",
    ]);
    expect(e).toMatchObject({ ok: true, drive: "ok", fichiers: 4, videos: 1, echecs: 0, restants: 0, mails: { partnerships: "2026-12-30" } });
    expect(e.complet).toBeTruthy();
    expect(registre().find((l) => l.message === "m2")).toMatchObject({ sens: "envoye", genre: "facture", createur: "Tom Essai", etat: "copie" });

    const avant = envois;
    await passage(acces(), e);
    expect(envois).toBe(avant);
    expect(rangement()).toHaveLength(4);
  });

  it("le même PDF déposé dans l'app et reçu par mail : une seule copie, qui apprend la marque", async () => {
    depot("contrats/x-1766990000000.pdf", "le contrat", { creator: "Léa Exemple", type: "contract", name: "Contrat signé.pdf" });
    mails.push({ id: "m1", fil: "f1", le: "2026-12-12T09:00:00Z", de: "paul@maison-alba.test", a: "talent@agence.test", objet: "Contrat", pieces: [{ nom: "contrat.pdf", contenu: "le contrat" }, { nom: "annexe.pdf", contenu: "annexe" }] });
    const e = await passage(acces(), null);
    expect(rangement()).toEqual(["/TTP Suite · Fichiers/Agence/Contrats/2026-12-12 · Maison Alba · annexe.pdf", "/TTP Suite · Fichiers/Léa Exemple/Contrats/2026-12-10 · Contrat signé.pdf"]);
    expect(e.fichiers).toBe(2);
    expect(registre().find((l) => l.source === "app")).toMatchObject({ marque: "Maison Alba", recherche: expect.stringContaining("alba") });
  });

  it("le même PDF chez deux créateurs : chacun a le sien ; deux fichiers du même nom : aucun n'est remplacé", async () => {
    for (const [i, c] of ["Léa Exemple", "Tom Essai"].entries()) depot(`briefs/nova-176699000000${i}.pdf`, "brief commun", { creator: c, type: "brief", name: "Brief.pdf" });
    depot("briefs/nova-1766990000009.pdf", "un autre brief", { creator: "Tom Essai", type: "brief", name: "Brief.pdf" });
    await passage(acces(), null);
    expect(rangement()).toEqual([
      "/TTP Suite · Fichiers/Léa Exemple/Briefs/2026-12-10 · Brief.pdf", "/TTP Suite · Fichiers/Tom Essai/Briefs/2026-12-10 · Brief (2).pdf", "/TTP Suite · Fichiers/Tom Essai/Briefs/2026-12-10 · Brief.pdf",
    ]);
    expect(new Set(drive.filter((d) => d.contenu).map((d) => d.contenu))).toEqual(new Set(["brief commun", "un autre brief"]));
  });

  it("une facture émise et un contrat signé prennent leur nom, leur marque et leur date dans l'app", async () => {
    depot("factures/2026/facture-2026-014-maison-alba-x-lea-exemple.pdf", "facture");
    depot("contrats/signe-1766990000000.pdf", "signé", { creator: "LÉA EXEMPLE", type: "contract", name: "Contrat · Maison Alba × Léa (signé)" });
    depot("contracts/c9.pdf", "signé sur papier");
    await passage(acces({
      fiches: new Map([
        ["factures/2026/facture-2026-014-maison-alba-x-lea-exemple.pdf", { createur: "Léa Exemple", marque: "Maison Alba", nom: "Facture 2026-014", jour: "2026-12-08" }],
        ["contrats/signe-1766990000000.pdf", { createur: "Léa Exemple", marque: "Maison Alba" }],
        ["contracts/c9.pdf", { createur: "Léa Exemple", marque: null, nom: "Contrat de représentation · Léa Exemple", jour: "2026-07-01" }],
      ]),
    }), null);
    expect(rangement()).toEqual([
      "/TTP Suite · Fichiers/Léa Exemple/Contrats/2026-07-01 · Contrat de représentation · Léa Exemple.pdf",
      "/TTP Suite · Fichiers/Léa Exemple/Contrats/2026-12-10 · Contrat · Maison Alba × Léa (signé).pdf",
      "/TTP Suite · Fichiers/Léa Exemple/Factures/2026-12-08 · Maison Alba · Facture 2026-014.pdf",
    ]);
  });

  it("un seul fichier, tout de suite : les autres attendent la nuit, et la nuit ne le refait pas", async () => {
    depot("factures/2026/facture-2026-015.pdf", "facture");
    depot("1766990000000-a.pdf", "a", { type: "autre", name: "A.pdf" });
    mails.push({ id: "m1", fil: "f1", le: "2026-12-12T09:00:00Z", de: "paul@maison-alba.test", a: "talent@agence.test", objet: "Contrat", pieces: [{ nom: "contrat.pdf", contenu: "le contrat" }] });
    const e = await passage(acces({ boites: {}, seul: "factures/2026/facture-2026-015.pdf" }), null);
    expect(e.ok).toBe(true);
    expect(rangement()).toEqual(["/TTP Suite · Fichiers/Agence/Factures/2026-12-10 · Facture 2026-015.pdf"]);
    await passage(acces({ boites: {}, seul: "factures/2026/facture-2026-015.pdf" }), null);
    expect(rangement()).toHaveLength(1);
    await passage(acces(), null);
    expect(rangement()).toHaveLength(3);
    expect(drive.filter((d) => d.nom === "TTP Suite · Fichiers")).toHaveLength(1);
  });

  it("Marc déplace et renomme le dossier : la copie continue dedans", async () => {
    depot("1766990000000-a.pdf", "a", { type: "autre", name: "A.pdf" });
    const e = await passage(acces(), null);
    drive.push({ id: "dossier-de-marc", nom: "Mon Drive", parent: null, marque: "" });
    Object.assign(drive.find((d) => d.nom === "TTP Suite · Fichiers")!, { nom: "Fichiers agence", parent: "dossier-de-marc" });
    depot("1766990000001-b.pdf", "b", { type: "autre", name: "B.pdf" });
    const e2 = await passage(acces(), e);
    expect(rangement()).toEqual(["/Mon Drive/Fichiers agence/Agence/Autres/2026-12-10 · A.pdf", "/Mon Drive/Fichiers agence/Agence/Autres/2026-12-10 · B.pdf"]);
    expect(e2.dossier).toBe(e.dossier);
  });
});

describe("quand ça coince", () => {
  it("Drive refuse : arrêt net, aucun fichier compté en échec, tout reprend après", async () => {
    depot("1766990000000-a.pdf", "a", { type: "autre", name: "A.pdf" });
    panne.drive = () => rep({ error: { message: "Request had insufficient authentication scopes." } }, { status: 403 });
    const e = await passage(acces(), null);
    expect(e).toMatchObject({ ok: false, drive: "autorisation_manquante", fichiers: 0, echecs: 0, restants: 1 });
    expect(registre()).toEqual([]);
    panne = {};
    expect(await passage(acces(), e)).toMatchObject({ ok: true, fichiers: 1 });
    expect(await passage(acces({ drive: "" }), null)).toMatchObject({ ok: false, drive: "google_non_connecte" });
  });

  it("un fichier illisible n'empêche pas les autres ; trois de suite, c'est une panne", async () => {
    for (let i = 0; i < 6; i++) depot(`176699000000${i}-f${i}.pdf`, `f${i}`, { type: "autre", name: `F${i}.pdf` });
    panne.stockage = (c) => c.includes("-f1.");
    const e = await passage(acces(), null);
    expect(e).toMatchObject({ ok: true, fichiers: 5, echecs: 1 });
    expect(registre().find((l) => l.etat === "echec")).toMatchObject({ essais: 1, cle: "app:1766990000001-f1.pdf" });

    tables.fichiers_copies = []; drive = [];
    panne.stockage = () => true;
    const f = await passage(acces(), null);
    expect(f).toMatchObject({ ok: false, drive: "lecture_impossible" });
    expect(registre().length).toBeLessThanOrEqual(3 + 2); // les trois premiers, plus ceux déjà partis en même temps
  });

  it("coupé juste après l'envoi : la fois suivante retrouve le fichier, sans doublon", async () => {
    depot("1766990000000-a.pdf", "a", { type: "autre", name: "A.pdf" });
    panne.registre = (l) => l.etat === "copie";
    await passage(acces(), null).catch(() => null);
    panne = {};
    const e = await passage(acces(), null);
    expect(e.fichiers).toBe(1);
    expect([rangement().length, envois]).toEqual([1, 1]);
  });

  it("à court de temps : la semaine de mails en cours est relue, rien n'est sauté", async () => {
    for (let s = 0; s < 8; s++) mails.push({ id: `m${s}`, fil: `f${s}`, le: new Date(Date.parse("2026-01-02T09:00:00Z") + s * 40 * 86_400_000).toISOString(), de: "a@b.test", a: "contact@agence.test", objet: "Doc", pieces: [{ nom: `d${s}.pdf`, contenu: `doc ${s}` }] });
    let etat: EtatCopie | null = null;
    let t = 0;
    const horloge = vi.spyOn(Date, "now").mockImplementation(() => Date.parse("2026-12-30T01:10:00Z") + (t += 400));
    let tours = 0;
    do {
      etat = await passage(acces({ budgetMs: 12_000 }), etat);
      expect(++tours).toBeLessThan(80);
    } while (!etat.complet);
    horloge.mockRestore();
    expect(tours).toBeGreaterThan(1);
    expect(rangement()).toHaveLength(8);
  });

  it("une année sans aucun fichier dans les mails : ce n'est pas une panne, la lecture va jusqu'à aujourd'hui", async () => {
    const e = await passage(acces(), null);
    expect(e).toMatchObject({ ok: true, mails: { partnerships: "2026-12-30" } });
    expect(e.boitesEnPanne).toBeUndefined();
    expect(e.complet).toBeTruthy();
  });

  it("une boîte mail muette : les fichiers de l'app sont copiés, et c'est dit", async () => {
    depot("1766990000000-a.pdf", "a", { type: "autre", name: "A.pdf" });
    panne.gmail = true;
    const e = await passage(acces(), { dernierOk: "2026-12-29T01:00:00Z" });
    expect(e).toMatchObject({ ok: true, fichiers: 1, boitesEnPanne: ["partnerships"], dernierOk: "2026-12-29T01:00:00Z" });
    expect(e.complet).toBeUndefined();
  });
});
