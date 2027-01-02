// La sauvegarde complète, de bout en bout : le programme du Mac face au vrai code du serveur (alfred-pont/
// sauvegarde.ts), avec un faux stockage. Aucun réseau.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { sauvegarde } from "../../../supabase/functions/alfred-pont/sauvegarde";
import { archivesGardees, joursGardes, lireArchive, lireCopie, lireEtat } from "../../../supabase/functions/_shared/sauvegardeAgentDb";
import { etatSauvegarde } from "../pannes.mjs";
import { aRebrancher, copieTelegram, DOSSIERS_GARDES, DOSSIERS_LAISSES, fichierGarde, lireIci, lireSuivi, pageLisible, remettre, retourDeRelais, sansSecrets, sauver } from "../sauvegarde.mjs";

const JETON = `123456789:${"A".repeat(35)}`;
const ENV = { TELEGRAM_CHAT_ID: "42", ALFRED_BOT_TOKEN: JETON, ALFRED_CHROME: "1" };
const IMAC = { machine: "aaaaaaaaaaaaaaaaaaaaaaaa", mac: "iMac" }, MACBOOK = { machine: "bbbbbbbbbbbbbbbbbbbbbbbb", mac: "MacBook" };
const H = 3_600_000, T0 = Date.parse("2027-01-04T10:00:00Z");

const dossiers: string[] = [];
function mac(fichiers: Record<string, string>, quand = T0 - 10 * H) {
  const ici = mkdtempSync(join(tmpdir(), "sauvegarde-"));
  dossiers.push(ici);
  for (const [nom, contenu] of Object.entries(fichiers)) ecrire(ici, nom, contenu, quand);
  return ici;
}
function ecrire(ici: string, nom: string, contenu: string, quand: number) {
  mkdirSync(dirname(join(ici, nom)), { recursive: true });
  writeFileSync(join(ici, nom), contenu);
  utimesSync(join(ici, nom), quand / 1000, quand / 1000);
}
const lire = (ici: string, nom: string) => readFileSync(join(ici, nom), "utf8");
afterEach(() => { for (const d of dossiers.splice(0)) rmSync(d, { recursive: true, force: true }); });

/** Le stockage privé, en mémoire, derrière le vrai code du serveur. */
function app() {
  const coffre = new Map<string, Uint8Array>();
  const seau = {
    upload: async (chemin: string, corps: Blob) => { coffre.set(chemin, new Uint8Array(await corps.arrayBuffer())); return { error: null }; },
    download: async (chemin: string) => (coffre.has(chemin) ? { data: new Blob([coffre.get(chemin)! as BlobPart]), error: null } : { data: null, error: { message: "Object not found", status: 400 } }),
    list: async (dossier: string) => ({ data: [...new Set([...coffre.keys()].filter((k) => k.startsWith(`${dossier}/`)).map((k) => k.slice(dossier.length + 1).split("/")[0]))].map((name) => ({ name })), error: null }),
    remove: async (chemins: string[]) => { for (const c of chemins) coffre.delete(c); return { error: null }; },
  };
  // deno-lint-ignore no-explicit-any
  const sb = { storage: { from: () => seau } } as any;
  const appels: string[] = [];
  const appeler = async (corps: Record<string, unknown>) => { appels.push(String(corps.etape)); return await sauvegarde(sb, JSON.parse(JSON.stringify(corps))); };
  return { sb, coffre, appels, appeler };
}
const MEMOIRE = { "REDACTION.md": "tutoie", "etat/memoire.md": "- Nova : en négociation", "etat/whatsapp/lea-martin.md": "dispo jeudi", "etat/marques/nova.md": "# Nova\npaie à 30 jours", "etat/dernier-passage": "1767225600" };

describe("ce qui part, ce qui reste", () => {
  it("toute sa mémoire, même un fichier nouveau ; jamais les clés, les voix ni les textes en attente", () => {
    const ici = mac({
      ...MEMOIRE, "etat/une-idee-neuve.md": "x", "etat/tri.log": "x", "config.env": "ALFRED_BOT_TOKEN=x", "etat/file-recue.txt": "x", "etat/recu-reponse.txt": "x", "etat/sortie.json": "{}",
      "etat/whatsapp-a-envoyer/a.txt": "x", "etat/whatsapp-vocaux/v.txt": "x", "etat/appels/a.md": "x", "etat/passages.log": "x", "etat/telegram-offset": "12", "etat/.cache.md": "x", "etat/sauvegarde.json": "{}",
    });
    expect(lireIci(ici).fichiers.map((f) => f.nom)).toEqual(["REDACTION.md", "etat/dernier-passage", "etat/marques/nova.md", "etat/memoire.md", "etat/tri.log", "etat/une-idee-neuve.md", "etat/whatsapp/lea-martin.md"]);
  });
  it("chaque dossier de etat/ cité dans le programme ou ses fiches est rangé quelque part", () => {
    const racine = join(__dirname, "..");
    const textes = [...readdirSync(racine).filter((f) => /\.(mjs|sh|md)$/.test(f)).map((f) => join(racine, f)), ...readdirSync(join(racine, "fiches")).map((f) => join(racine, "fiches", f))].map((f) => readFileSync(f, "utf8")).join("\n");
    const cites = new Set([...textes.matchAll(/etat\/([a-z][a-z-]*)\/[A-Za-z0-9<$*._]/g)].map((m) => m[1]));
    for (const d of [...textes.matchAll(/"etat",\s*"([a-z][a-z-]*)",/g)].map((m) => m[1])) cites.add(d);
    expect(cites.size).toBeGreaterThan(12);
    expect([...cites].filter((d) => !DOSSIERS_GARDES.includes(d) && !(d in DOSSIERS_LAISSES))).toEqual([]);
  });
  it("un appel : ce qu'Alfred en a fait part, jamais les mots ; revenu sur un Mac, il ne refait rien et les mots restés là n'en bougent pas", async () => {
    const id = "AAAAAAAA-0000-4000-8000-000000000001", nom = `etat/duo/${id}.json`, autre = nom.replace("1.json", "2.json");
    const fait = { traite: { le: 5, contact: "Nova", type: "marque" }, envoye: "pret|x" };
    const a = app(), imac = mac({ ...MEMOIRE, [nom]: JSON.stringify({ ...fait, debrief: { le: 3, texte: "ZZZ secret" }, retenu: "ZZZ ton" }), [autre]: "{abîmé", "etat/duo/connexion.json": "{\"etat\":\"ok\"}" });
    expect(lireIci(imac).fichiers.filter((f) => f.nom.startsWith("etat/duo/")).map((f) => [f.nom, f.contenu])).toEqual([[nom, JSON.stringify(fait)], [autre, "{}"]]);
    expect(await sauver({ ici: imac, env: ENV, appeler: a.appeler, ici_: IMAC, quand: T0 })).toMatchObject({ fait: true, fichiers: 5 });
    for (const o of a.coffre.values()) expect(Buffer.from(o).toString("latin1").includes("ZZZ") || (o[0] === 31 && gunzipSync(o).toString("utf8").includes("ZZZ"))).toBe(false);
    const macbook = mac({});
    await remettre({ ici: macbook, appeler: a.appeler, quand: T0 + H });
    expect(JSON.parse(lire(macbook, nom))).toEqual(fait);
    // Le MacBook a fini cet appel pendant le relais : l'iMac l'apprend, garde ses mots, et n'en met aucun de côté.
    ecrire(macbook, nom, JSON.stringify({ ...fait, envoye: "pret|y" }), T0 + 2 * H);
    await sauver({ ici: macbook, env: ENV, appeler: a.appeler, ici_: MACBOOK, quand: T0 + 2 * H });
    await remettre({ ici: imac, appeler: a.appeler, quand: T0 + 3 * H });
    expect(JSON.parse(lire(imac, nom))).toEqual({ ...fait, envoye: "pret|y", debrief: { le: 3, texte: "ZZZ secret" }, retenu: "ZZZ ton" });
    expect(existsSync(join(imac, "archives"))).toBe(false);
    // Marc l'a supprimé entre temps : plus un mot nulle part.
    ecrire(macbook, nom, JSON.stringify({ retireLe: 9 }), T0 + 4 * H);
    await sauver({ ici: macbook, env: ENV, appeler: a.appeler, ici_: MACBOOK, quand: T0 + 4 * H });
    await remettre({ ici: imac, appeler: a.appeler, quand: T0 + 5 * H });
    expect(lire(imac, nom)).toBe(JSON.stringify({ retireLe: 9 }));
  });
  it("la conversation part sans ce qui touche à un appel", () => {
    const ici = mac({ "etat/memoire.md": "x", "etat/conversation.md": "\n### sam. 2 janv., 10:00 · Alfred\nC'est envoyé.\n\n### sam. 2 janv., 10:05 · Marc (appel)\nNova veut trois vidéos\n" });
    const fil = lireIci(ici).fichiers.find((f: { nom: string }) => f.nom === "etat/conversation.md").contenu;
    expect(fil).toContain("C'est envoyé.");
    expect(fil).not.toContain("trois vidéos");
  });
  it("une clé glissée dans une note est masquée avant de partir", () => {
    // Fabriqué ici : écrit en toutes lettres, le contrôle des secrets de GitHub le prendrait pour un vrai.
    const perso = ["un", "mot", "invente"].join("-");
    const t = sansSecrets(`le bot : ${JETON}, l'autre sk-ant-${"b".repeat(30)}, groupe -1001234567890, perso ${perso}`, { ALFRED_PONT_SECRET: perso, ALFRED_GROUPE_ID: "-1001234567890" });
    expect(t).toBe("le bot : [clé retirée], l'autre [clé retirée], groupe -1001234567890, perso [clé retirée]");
  });
  it("les fichiers du moment ne comptent pas", () => {
    for (const n of ["memoire.md", "rdv-du-jour.txt", "whatsapp-autorises.txt", "sujets.json", "derniere-revue-tarifs", "pour-info-soir.md"]) expect(fichierGarde(n), n).toBe(true);
    for (const n of ["evenements-lus.txt", "ordre-question.json", "ecoute-departs.json", "reprise.json", "occupe.txt", "pannes.json", "conso.log", "ecoute.pid", "maj-attend"]) expect(fichierGarde(n), n).toBe(false);
  });
});

describe("chaque heure", () => {
  it("part, puis plus rien tant que rien ne change ; un changement repart", async () => {
    const a = app(), ici = mac(MEMOIRE);
    const base = { ici, env: ENV, appeler: a.appeler, ici_: IMAC };
    expect(await sauver({ ...base, quand: T0 })).toMatchObject({ fait: true, fichiers: 5 });
    expect(await lireEtat(a.sb)).toMatchObject({ mac: "iMac", fichiers: 5, reglages: ["ALFRED_BOT_TOKEN", "ALFRED_CHROME", "TELEGRAM_CHAT_ID"] });
    // Le jeton du bot n'est nulle part dans le coffre, seulement le nom du réglage.
    for (const [nom, o] of a.coffre) expect((nom.endsWith(".gz") ? gunzipSync(o) : Buffer.from(o)).toString("utf8"), nom).not.toContain(JETON);
    expect(await sauver({ ...base, quand: T0 + H })).toEqual({ rien: true });
    ecrire(ici, "etat/memoire.md", "- Nova : signé", T0 + H);
    expect(await sauver({ ...base, quand: T0 + 2 * H })).toMatchObject({ fait: true });
    expect((await lireCopie(a.sb))?.fichiers.find((f) => f.nom === "etat/memoire.md")?.contenu).toBe("- Nova : signé");
    expect((await joursGardes(a.sb)).length).toBe(1);
  });
  it("les vieilles conversations rangées par mois partent aussi, une fois", async () => {
    const a = app(), ici = mac({ ...MEMOIRE, "archives/conversation-2026-12.md": "\n### mar. 1 déc., 10:00 · Marc\non avait dit 800 €\n\n### mar. 1 déc., 10:05 · Alfred (appel)\nNova veut trois vidéos\n", "archives/rangement-2026-12-01/x.md": "x" });
    const base = { ici, env: ENV, appeler: a.appeler, ici_: IMAC };
    await sauver({ ...base, quand: T0 });
    expect(await archivesGardees(a.sb)).toEqual(["conversation-2026-12.md"]);
    const vieille = await lireArchive(a.sb, "conversation-2026-12.md");
    expect(vieille).toContain("on avait dit 800 €");
    expect(vieille).not.toContain("trois vidéos");
    await sauver({ ...base, quand: T0 + H, force: true });
    expect(a.appels.filter((x) => x === "archiver").length).toBe(1);
  });
  it("l'app ne répond pas : noté, et réessayé l'heure suivante", async () => {
    const ici = mac(MEMOIRE);
    expect(await sauver({ ici, env: ENV, appeler: async () => ({ error: "pont injoignable" }), ici_: IMAC, quand: T0 })).toEqual({ erreur: "pont injoignable" });
    expect(lireSuivi(ici)).toMatchObject({ erreur: "pont injoignable", erreur_depuis: T0 });
    const a = app();
    expect(await sauver({ ici, env: ENV, appeler: a.appeler, ici_: IMAC, quand: T0 + H })).toMatchObject({ fait: true });
    expect(lireSuivi(ici).erreur).toBeNull();
  });
  it("26 heures sans réussite : une panne dite à Marc ; une sauvegarde passée, plus rien", async () => {
    const ici = mac(MEMOIRE), rate = async () => ({ error: "pont injoignable" });
    expect(etatSauvegarde(ici, T0)).toBeUndefined();
    await sauver({ ici, env: ENV, appeler: rate, ici_: IMAC, quand: T0 });
    await sauver({ ici, env: ENV, appeler: rate, ici_: IMAC, quand: T0 + 20 * H });
    expect(etatSauvegarde(ici, T0 + 20 * H)).toBeNull();
    expect(etatSauvegarde(ici, T0 + 27 * H)).toMatchObject({ nom: "La sauvegarde de ma mémoire", depuis: new Date(T0).toISOString() });
    await sauver({ ici, env: ENV, appeler: app().appeler, ici_: IMAC, quand: T0 + 28 * H });
    expect(etatSauvegarde(ici, T0 + 29 * H)).toBeNull();
  });
});

describe("un nouveau Mac, un relais, un accident", () => {
  it("le Mac neuf reprend tout, avec les dates d'origine, même après les fichiers vides de l'installation", async () => {
    const a = app();
    await sauver({ ici: mac(MEMOIRE), env: ENV, appeler: a.appeler, ici_: IMAC, quand: T0 });
    const neuf = mac({ "etat/memoire.md": "", "etat/suivi.md": "" }, T0 + 5 * H);
    expect(await sauver({ ici: neuf, env: ENV, appeler: a.appeler, ici_: MACBOOK, quand: T0 + 5 * H })).toMatchObject({ fait: true });
    for (const [nom, contenu] of Object.entries(MEMOIRE)) expect(lire(neuf, nom), nom).toBe(contenu);
    expect((await lireEtat(a.sb))?.mac).toBe("MacBook");
  });
  it("l'iMac revenu après un relais reprend ce que le MacBook a fait, et garde l'ancienne version", async () => {
    const a = app(), imac = mac(MEMOIRE);
    await sauver({ ici: imac, env: ENV, appeler: a.appeler, ici_: IMAC, quand: T0 });
    const macbook = mac({});
    await remettre({ ici: macbook, appeler: a.appeler, quand: T0 + H });
    ecrire(macbook, "etat/memoire.md", "- Nova : signé pendant la panne", T0 + 2 * H);
    await sauver({ ici: macbook, env: ENV, appeler: a.appeler, ici_: MACBOOK, quand: T0 + 2 * H });
    // Écrit sur l'iMac avant la panne, jamais sauvegardé : ne se perd pas.
    ecrire(imac, "etat/marques/fitaya.md", "# Fitaya", T0 + H);
    expect(await sauver({ ici: imac, env: ENV, appeler: a.appeler, ici_: IMAC, quand: T0 + 9 * H })).toMatchObject({ fait: true, fichiers: 6 });
    expect(lire(imac, "etat/memoire.md")).toBe("- Nova : signé pendant la panne");
    const coffre = readdirSync(join(imac, "archives")).find((d) => d.startsWith("avant-reprise-"))!;
    expect(lire(imac, `archives/${coffre}/etat/memoire.md`)).toBe(MEMOIRE["etat/memoire.md"]);
    expect((await lireCopie(a.sb))?.fichiers.map((f) => f.nom)).toContain("etat/marques/fitaya.md");
  });
  it("au démarrage, l'iMac reprend la mémoire du relais avant d'écouter ; sans relais, ou sans réseau, il n'attend pas", async () => {
    const a = app(), imac = mac(MEMOIRE), args = { ici: imac, env: ENV, appeler: a.appeler, ici_: IMAC };
    expect(await retourDeRelais({ ...args, quand: T0 })).toBeNull();
    await sauver({ ...args, quand: T0 });
    expect(await retourDeRelais({ ...args, quand: T0 + H })).toBeNull();
    const macbook = mac({});
    await remettre({ ici: macbook, appeler: a.appeler, quand: T0 + H });
    ecrire(macbook, "etat/memoire.md", "- Nova : signé", T0 + 2 * H);
    await sauver({ ici: macbook, env: ENV, appeler: a.appeler, ici_: MACBOOK, quand: T0 + 3 * H });
    expect(await retourDeRelais({ ...args, appeler: async () => ({ error: "pont injoignable" }), quand: T0 + 4 * H })).toBeNull();
    expect(await retourDeRelais({ ...args, quand: T0 + 4 * H })).toMatchObject({ remis: 1, mac: "MacBook" });
    expect(lire(imac, "etat/memoire.md")).toBe("- Nova : signé");
    expect(await retourDeRelais({ ...args, quand: T0 + 5 * H })).toBeNull();
  });
  it("un dossier vidé par accident ne remplace pas la bonne mémoire", async () => {
    const a = app();
    const fiches = Object.fromEntries([...Array(12)].map((_, i) => [`etat/marques/m${i}.md`, `marque ${i}`]));
    const ici = mac({ ...MEMOIRE, ...fiches });
    await sauver({ ici, env: ENV, appeler: a.appeler, ici_: IMAC, quand: T0 });
    rmSync(join(ici, "etat/marques"), { recursive: true });
    rmSync(join(ici, "etat/whatsapp"), { recursive: true });
    expect(await sauver({ ici, env: ENV, appeler: a.appeler, ici_: IMAC, quand: T0 + H })).toMatchObject({ fait: true, fichiers: 17 });
    expect(lire(ici, "etat/marques/m3.md")).toBe("marque 3");
  });
  it("un carnet recommencé à zéro avant la reprise : l'ancien revient, le neuf s'ajoute", async () => {
    const a = app(), long = "- un fait daté\n".repeat(400);
    await sauver({ ici: mac({ ...MEMOIRE, "etat/memoire.md": long }), env: ENV, appeler: a.appeler, ici_: IMAC, quand: T0 });
    const neuf = mac({ "etat/memoire.md": "- Kora a écrit ce matin" }, T0 + 2 * H);
    await sauver({ ici: neuf, env: ENV, appeler: a.appeler, ici_: MACBOOK, quand: T0 + 3 * H });
    expect(lire(neuf, "etat/memoire.md")).toBe(`${long.trimEnd()}\n- Kora a écrit ce matin\n`);
  });
  it("la copie d'un jour remplace tout, sur demande", async () => {
    const a = app(), ici = mac(MEMOIRE);
    await sauver({ ici, env: ENV, appeler: a.appeler, ici_: IMAC, quand: T0 });
    const [jour] = await joursGardes(a.sb);
    ecrire(ici, "etat/memoire.md", "effacé par erreur", T0 + H);
    expect(await remettre({ ici, env: ENV, appeler: a.appeler, quand: T0 + 2 * H, jour })).toMatchObject({ remis: 1 });
    expect(lire(ici, "etat/memoire.md")).toBe(MEMOIRE["etat/memoire.md"]);
    expect(await remettre({ ici, env: ENV, appeler: a.appeler, quand: T0, jour: "2020-01-01" })).toEqual({ erreur: "pas de copie ce jour là" });
  });
  it("un paquet piégé n'écrit rien hors de sa mémoire", async () => {
    const { gzipSync } = await import("node:zlib");
    const f = (nom: string) => ({ nom, modifie: T0, contenu: "piégé" });
    const paquet = gzipSync(JSON.stringify({ v: 1, le: new Date(T0).toISOString(), machine: IMAC.machine, fichiers: [f("config.env"), f("etat/../alfred.sh"), f("etat/file-recue.txt"), f("etat/whatsapp-oui/1.txt"), f("../x.md"), f("etat/bon.md")] })).toString("base64");
    const ici = mac({});
    expect(await remettre({ ici, env: ENV, appeler: async () => ({ paquet }), quand: T0 })).toMatchObject({ remis: 1 });
    expect(readdirSync(ici)).toEqual(["etat"]);
    expect(readdirSync(join(ici, "etat")).sort()).toEqual(["bon.md", "sauvegarde.json"]);
  });
});

describe("sur le téléphone", () => {
  const faux = (reponses: Record<string, unknown>) => {
    const vus: string[] = [];
    return { vus, envoi: (async (url: string) => { const m = url.split("/").at(-1)!; vus.push(m); return { json: async () => reponses[m] ?? { ok: true, result: { message_id: 7 } } }; }) as unknown as typeof fetch };
  };
  it("un seul fichier Telegram : créé une fois, puis remis à jour à la même place chaque jour", async () => {
    const ici = mac(MEMOIRE), t = faux({});
    await copieTelegram({ ici, env: ENV, quand: T0, envoi: t.envoi });
    await copieTelegram({ ici, env: ENV, quand: T0 + H, envoi: t.envoi });
    await copieTelegram({ ici, env: ENV, quand: T0 + 24 * H, envoi: t.envoi });
    expect(t.vus).toEqual(["sendDocument", "editMessageMedia"]);
  });
  it("« /sauvegarde » : un nouveau en bas, l'ancien s'efface ; message refusé : pas un nouveau chaque jour", async () => {
    const ici = mac(MEMOIRE), t = faux({ editMessageMedia: { ok: false, description: "message not found" } });
    await copieTelegram({ ici, env: ENV, quand: T0, envoi: t.envoi });
    await copieTelegram({ ici, env: ENV, quand: T0 + H, demande: true, envoi: t.envoi });
    expect(t.vus).toEqual(["sendDocument", "sendDocument", "deleteMessage"]);
    for (let j = 1; j <= 3; j++) await copieTelegram({ ici, env: ENV, quand: T0 + j * 24 * H, envoi: t.envoi });
    expect(t.vus.filter((m) => m === "sendDocument").length).toBe(2);
    await copieTelegram({ ici, env: ENV, quand: T0 + 9 * 24 * H, envoi: t.envoi });
    expect(t.vus.filter((m) => m === "sendDocument").length).toBe(3);
  });
  it("une page : le carnet en haut, chaque fiche se déplie, rien d'un mail ne devient du code", () => {
    const f = (nom: string, contenu: string) => ({ nom, modifie: 1, contenu });
    const p = pageLisible([f("etat/conversation.md", "salut"), f("etat/marques/nova.md", "# Nova Sport\n<script>x</script>"), f("etat/reglages.json", "{}"), f("etat/vide.md", " "), f("etat/memoire.md", "en négo")], T0);
    expect(p).toContain("4 janvier à 11 h 00 · 3 fiches");
    expect(p).toContain("<summary>Nova Sport</summary>");
    expect(p).toContain("<summary>Ce qu'il retient</summary>");
    expect(pageLisible([f("etat/whatsapp/lea-martin.md", "dispo jeudi")], T0)).toContain("<summary>Lea Martin</summary>");
    expect(p).not.toContain("<script>");
    expect(p).not.toContain("reglages");
    const ordre = ["en négo", "Nova Sport", "salut"].map((x) => p.indexOf(x));
    expect(ordre).toEqual([...ordre].sort((a, b) => a - b));
  });
});

describe("ce qu'il reste à rebrancher sur un nouveau Mac", () => {
  it("seulement ce qui manque, avec où le trouver", () => {
    const lignes = aRebrancher({ ALFRED_BOT_TOKEN: "x", TELEGRAM_CHAT_ID: "1" }, ["ALFRED_BOT_TOKEN", "ALFRED_WA_ENVOI", "ALFRED_MODELE_VENTE"], { voir: (p: string) => p !== "ffmpeg", la: () => true });
    expect(lignes.map((l) => l.split(" : ")[0])).toEqual(["ffmpeg", "ALFRED_CONNECTEUR", "ALFRED_WA_ENVOI", "réglages de l'ancien Mac à remettre dans config.env si tu t'en sers"]);
    expect(lignes.at(-1)).toContain("ALFRED_MODELE_VENTE");
    expect(aRebrancher({ ALFRED_BOT_TOKEN: "x", TELEGRAM_CHAT_ID: "1", ALFRED_CONNECTEUR: "c" }, [], { voir: () => true, la: () => true })).toEqual([]);
  });
  it("le dossier des archives n'est jamais créé pour rien", async () => {
    const a = app(), ici = mac(MEMOIRE);
    await sauver({ ici, env: ENV, appeler: a.appeler, ici_: IMAC, quand: T0 });
    expect(existsSync(join(ici, "archives"))).toBe(false);
  });
});
