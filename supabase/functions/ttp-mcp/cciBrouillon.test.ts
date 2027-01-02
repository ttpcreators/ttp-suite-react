// Les vrais outils du connecteur, de bout en bout, avec un faux Gmail et une fausse base en
// mémoire. Aucun réseau : toute adresse inconnue fait échouer le test, un envoi aussi.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { jourFerie } from "../_shared/joursFeries.ts";

const ENV: Record<string, string> = { VALIDATION_COMPTE_ID: "11111111-1111-4111-8111-111111111111", VALIDATION_BOT_TOKEN: "jeton-test", VALIDATION_CHAT_ID: "-1", VALIDATION_WEBHOOK_SECRET: "secret-test", TELEGRAM_CHAT_ID: "7" };
let webhook: (r: Request) => Promise<Response>;
vi.stubGlobal("Deno", { serve: (h: typeof webhook) => { webhook = h; }, env: { get: (k: string) => ENV[k] ?? (/^(SUPABASE_|GOOGLE_|CRON_)/.test(k) ? "https://base.test" : undefined) } });
vi.mock("https://esm.sh/@supabase/supabase-js@2.45.4", () => ({ createClient: () => ({}) }));
vi.mock("npm:web-push@3.6.7", () => ({ default: { setVapidDetails: () => {} } }));
vi.mock("../_shared/google.ts", async (orig) => ({ ...(await orig<object>()), getAccessToken: async () => "t", getServiceClient: () => sb }));
vi.mock("../_shared/gmailBox.ts", async (orig) => ({ ...(await orig<object>()), boxToken: async () => "t", talentAddress: () => "talent@agence.test" }));

type L = Record<string, any>;
let tables: Record<string, L[]>;
let drafts: Map<string, { id: string; message: L }>;
let groupe: { methode: string; corps: L }[];
/** Les brouillons partis. Un envoi fait échouer le test, sauf là où c'est lui qu'on essaie. */
let envois: string[];
/** Les messages d'un fil Gmail, par id de fil (vide : le brouillon est seul). */
const fils = new Map<string, L[]>();
let envoi: "interdit" | "permis" | "panne" | "muet" = "interdit";
/** Gmail ne répond plus à rien (« muet » : il envoie, puis se tait). */
let sourd = false;
/** Les écritures ou lectures que la base refuse. */
let pannes: (table: string, op: string, val: L | null) => boolean = () => false;
let n = 0;
/** Le contrôle du domaine traîne, et voici ce qui arrive pendant ce temps. */
let pendantLeDns: (() => void) | null = null;
/** Les lectures (base et Gmail) qui partent ensemble font une vague ; null : rien n'est compté. */
let vagues: number | null = null;
let enAttente: (() => void)[] = [];
const vague = () => vagues === null ? Promise.resolve() : new Promise<void>((ok) => {
  if (enAttente.push(ok) > 1) return;
  setTimeout(() => {
    vagues = (vagues ?? 0) + 1;
    enAttente.splice(0).forEach((f) => f());
  }, 2);
});

// ── Fausse base : juste les filtres dont ces outils se servent ──
function requete(table: string) {
  const f: ((r: L) => boolean)[] = [];
  let op: "select" | "insert" | "update" = "select", val: any = null, un = false;
  const fin = () => {
    const t = (tables[table] ??= []);
    if (pannes(table, op, val)) return { data: null, error: { message: "base muette" } };
    let data: L[];
    if (op === "insert") {
      data = (Array.isArray(val) ? val : [val]).map((v: L) => ({ id: crypto.randomUUID(), cree_le: new Date(Date.now() - 1000 + ++n).toISOString(), ...v }));
      t.push(...data);
    } else {
      data = t.filter((r) => f.every((g) => g(r)));
      if (op === "update") data.forEach((r) => Object.assign(r, val));
    }
    // Des copies, comme une vraie base : une ligne lue ne bouge pas quand la table change.
    data = data.map((r) => ({ ...r }));
    return { data: un ? data[0] ?? null : data, error: null };
  };
  const q: any = new Proxy({}, {
    get: (_o, k: string) => {
      if (k === "then") return (ok: any, ko: any) => vague().then(fin).then(ok, ko);
      return (a: any, b: any, c: any) => {
        if (k === "insert" || k === "update") { op = k; val = a; }
        else if (k === "eq") f.push((r) => r[a] === b);
        else if (k === "neq") f.push((r) => r[a] !== b);
        else if (k === "in") f.push((r) => b.includes(r[a]));
        else if (k === "is") f.push((r) => (r[a] ?? null) === b);
        else if (k === "not" && b === "is") f.push((r) => (r[a] ?? null) !== c);
        else if (k === "gte") f.push((r) => String(r[a] ?? "") >= String(b));
        else if (k === "lte") f.push((r) => String(r[a] ?? "") <= String(b));
        else if (k === "single" || k === "maybeSingle") un = true;
        return q;
      };
    },
  });
  return q;
}
/** agent.valider_par_telegram, en petit : compte les validations demandées à la base. */
let validations: L[] = [];
const valider = async (_nom: string, p: L) => {
  validations.push(p);
  const a = tables.actions.find((x) => x.id === p.p_action)!;
  if (a.statut !== "a_valider") return { data: { ok: false, raison: "deja" }, error: null };
  a.statut = p.p_valider ? "valide" : "ecarte";
  a.traite_le = new Date().toISOString();
  if (p.p_valider) Object.assign(a, { valide_par: p.p_compte, valide_le: a.traite_le });
  return { data: { ok: true, statut: a.statut }, error: null };
};
const sb: any = { from: requete, schema: () => ({ from: requete, rpc: valider }), rpc: async () => ({ data: null, error: null }) };

// ── Faux Gmail ──
const dec = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
const b64 = (s: string) => Buffer.from(s).toString("base64url");
function message(raw: string): L {
  const [tete, ...reste] = dec(raw).split("\r\n\r\n");
  const headers = tete.split("\r\n").filter((l) => /^[\w-]+: /.test(l)).map((l) => ({ name: l.slice(0, l.indexOf(":")), value: l.slice(l.indexOf(":") + 2).replace(/=\?UTF-8\?B\?(.*?)\?=/gi, (_m, x) => dec(x)) }));
  const corps = reste.join("\r\n\r\n").trim();
  const texte = /base64/i.test(tete) ? dec(corps.replace(/\s/g, "")) : corps;
  return { id: `m${++n}`, threadId: `f${n}`, internalDate: String(Date.now() + n), labelIds: ["DRAFT"], payload: { headers: [{ name: "From", value: "Talent <talent@agence.test>" }, ...headers], mimeType: "text/plain", body: { data: b64(texte) } } };
}
const rep = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
async function faux(url: string, init: RequestInit = {}): Promise<Response> {
  await vague();
  const u = new URL(url);
  const methode = init.method ?? "GET";
  if (u.hostname === "api.telegram.org") {
    // Les espaces insécables (miseEnPageTelegram.ts) se lisent comme les autres.
    groupe.push({ methode: u.pathname.split("/").pop()!, corps: JSON.parse(String(init.body).replace(/\u00a0/g, " ")) });
    return rep({ ok: true, result: { message_id: 900 + groupe.length } });
  }
  if (/dns/.test(u.hostname) && pendantLeDns) { await new Promise((ok) => setTimeout(ok, 20)); pendantLeDns(); }
  if (/dns/.test(u.hostname)) return rep({ Status: 0, Answer: [{ type: 15, data: "10 mx.test." }] });
  if (u.hostname !== "gmail.googleapis.com") throw new Error(`réseau interdit en test : ${url}`);
  if (sourd) return rep({ error: { message: "x" } }, 503);
  if (/\/send$/.test(u.pathname)) {
    if (envoi === "interdit") throw new Error("ENVOI INTERDIT EN TEST");
    const parti = JSON.parse(String(init.body)).id;
    if (envoi === "panne" || !drafts.has(parti)) return rep({ error: { message: "x" } }, envoi === "panne" ? 503 : 404);
    envois.push(parti);
    drafts.delete(parti);
    sourd = envoi === "muet";
    return sourd ? rep({ error: { message: "x" } }, 503) : rep({ id: `parti-${parti}`, threadId: "f" });
  }
  const fil = /\/threads\/([^/]+)$/.exec(u.pathname)?.[1];
  if (fil) return rep({ messages: fils.get(fil) ?? [] });
  const m = /\/drafts(?:\/([^/]+))?$/.exec(u.pathname);
  if (!m) return rep({});
  if (!m[1] && methode === "GET") return rep({ drafts: [...drafts.values()].map((d) => ({ id: d.id })) });
  const id = m[1] ? decodeURIComponent(m[1]) : `r-${++n}`;
  if (methode === "POST" || methode === "PUT") {
    drafts.set(id, { id, message: message(JSON.parse(String(init.body)).message.raw) });
    return rep({ id });
  }
  return drafts.has(id) ? rep(drafts.get(id)) : rep({ error: { message: "absent" } }, 404);
}

const ctx: any = { userId: ENV.VALIDATION_COMPTE_ID, grantId: "22222222-2222-4222-8222-222222222222", founder: true, agent: true, name: "Alfred" };
let TOOLS: any[];
const outil = async (nom: string, a: L) => {
  const r = await TOOLS.find((t) => t.name === nom).run(sb, ctx, a);
  return { texte: String(r.text), erreur: !!r.isError };
};
const MAIL = { boite: "talent", a: "julie@nova.test", objet: "Vidéo Nova", message: "Bonjour,\n\nVoici la vidéo finale à valider.\n\nBelle journée", signature: false };
const creer = async (plus: L = {}) => {
  const r = await outil("creer_brouillon_mail", { ...MAIL, ...plus });
  expect(r.erreur, r.texte).toBe(false);
  return { ...r, id: /Id du brouillon : ([\w-]+)/.exec(r.texte)![1] };
};
const bcc = (id: string) => drafts.get(id)!.message.payload.headers.find((h: L) => h.name === "Bcc")?.value ?? null;
const BUDGET = "Bonjour,\n\nQuel est votre budget pour cette vidéo ?\n\nBelle journée";
const ZOE = "zoe.createur@exemple.test";

beforeAll(async () => {
  vi.stubGlobal("fetch", (u: unknown, i?: RequestInit) => faux(String(u instanceof Request ? u.url : u), i));
  TOOLS = (await import("./tools.ts")).TOOLS;
  await import("../validation-telegram/index.ts");
}, 60_000); // tools.ts est gros : plus de 10 s à charger quand la machine est occupée
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  drafts = new Map();
  groupe = [];
  validations = [];
  envois = [];
  envoi = "interdit";
  sourd = false;
  vagues = null;
  pendantLeDns = null;
  pannes = () => false;
  tables = {
    mcp_grants: [{ id: ctx.grantId, user_id: ENV.VALIDATION_COMPTE_ID, agent: true, revoked_at: null, client_id: "c" }],
    profiles: [{ user_id: ENV.VALIDATION_COMPTE_ID, role: "agency", agency_role: "founder", display_name: "Marc" }],
    creators: [{ id: "c1", name: "ZOÉ TEST", email: ZOE, status: "active" }], agents: [{ id: "a1", nom: "Alfred", slug: "alfred" }],
  };
});

it("une heure où Marc n'est pas libre, écrite dans un brouillon : le brouillon est prêt, et l'outil le dit (_shared/visioLibre.ts)", async () => {
  const jour = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  // Un jour ordinaire : un férié aurait une autre raison.
  const n9 = [9, 10, 11, 12].find((n) => !jourFerie(jour(n)))!;
  const dit = (j: string) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", day: "numeric", month: "long" });
  tables.module_rows = [{ module: "__app_state__", created_at: "2027-01-01", a: JSON.stringify({ rdvMarc: { plages: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ jour: n, debut: "10:00", fin: "22:00" })) } }) }];
  tables.events = [{ id: "e1", date: jour(n9), time: "15:00", type: "call", title: "Visio Orli", deleted: false }];
  const visio = (h: string, n = 8) => creer({ objet: "Notre visio", message: `Bonjour,\n\nEst-ce que le ${dit(jour(n))} à ${h} te va pour la visio ?\n\nBelle journée` });
  const r = await visio("18 h");
  expect(r.texte).toContain("⚠ Marc n'est pas libre");
  expect(r.texte).toMatch(/à 18 h \(« Entraînement », de 18 h à 20 h\)\. Libre : .+ à \d+ h, .+ à \d+ h\./);
  expect((await visio("15 h 30", n9)).texte).toContain("moins d'une heure entre les deux avec « Visio Orli », à 15 h");
  expect((await visio("16 h", n9)).texte).not.toContain("pas libre");
  // La visio d'un créateur avec une autre marque reste une autre visio, même avec son nom dans l'objet.
  tables.events[0].title = "Visio Orli × Zoé";
  expect((await creer({ objet: "Zoé × Nova : notre visio", message: `Bonjour,\n\nLe ${dit(jour(n9))} à 15 h, ça te va pour la visio ?` })).texte).toContain("avec « Visio Orli × Zoé »");
});

it("le relais (relais.ts) ne refait jamais un outil qui écrit, ni « à faire » et « à valider », qui notent ce qu'ils montrent", async () => {
  const { outilEcrit } = await import("./tools.ts");
  expect(["creer_brouillon_mail", "creer_tache", "a_faire", "a_valider"].map(outilEcrit)).toEqual([true, true, true, true]);
  expect(["contacts", "dossier", "rechercher_mails", "outil_inconnu"].map(outilEcrit)).toEqual([false, false, false, false]);
});

describe("un brouillon rapide (2 janvier 2027 : 35 lectures l'une après l'autre, 5 s)", () => {
  it("les lectures partent ensemble", async () => {
    vagues = 0;
    await creer({ concerne: "Zoé Test", signature: true });
    const nouveau = vagues;
    vagues = 0;
    await creer({ concerne: "Zoé Test", fil: "f9", objet: "Re: Vidéo Nova" });
    // 6 et 7 le jour de l'écriture, 22 et 23 avant.
    expect(Math.max(nouveau, vagues), `${nouveau} et ${vagues} vagues`).toBeLessThanOrEqual(10);
  });

  it("mais les refus gardent leur ordre", async () => {
    tables.ne_plus_contacter = [{ email: "julie@nova.test", domaine: null, raison: "refus" }];
    tables.mcp_log = [{ user_id: ENV.VALIDATION_COMPTE_ID, tool: "creer_brouillon_mail", ok: true, summary: '{"a":"julie@nova.test","objet":"Autre"}', at: new Date().toISOString() }];
    const refus = async (plus: L) => (await outil("creer_brouillon_mail", { ...MAIL, objet: "Un sujet", message: "Coucouuu [prénom],\n\nNotre agence vous envoie le brief en pièce jointe.", ...plus })).texte;
    // Tout est faux à la fois : chaque correction montre le refus suivant.
    expect(await refus({ cci: "faux" })).toContain("(cci) invalide");
    expect(await refus({})).toContain("ne plus contacter");
    tables.ne_plus_contacter = [];
    expect(await refus({})).toContain("tu as déjà préparé un autre mail");
    expect(await refus({ autre_sujet: true, cci: "zoe.createur@exemple.test" })).toContain("est en copie");
    expect(await refus({ autre_sujet: true })).toContain("ton trop familier");
    const poli = { autre_sujet: true, message: "Bonjour,\n\nNotre agence vous envoie le brief en pièce jointe." };
    expect(await refus(poli)).toContain("comme une agence");
    expect(await refus({ ...poli, message: poli.message.replace("Notre agence vous envoie", "Voici") })).toContain("pièce jointe");
    expect(drafts.size).toBe(0);
  });
});

describe("un contrôle qui traîne ne laisse rien passer", () => {
  const apres4s = (arrive: () => void) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t = Date.now();
    pendantLeDns = () => { vi.setSystemTime(t + 4000); arrive(); };
  };
  afterEach(() => { vi.useRealTimers(); });

  it("l'autre mail qu'un second passage vient de préparer", async () => {
    apres4s(() => { tables.mcp_log = [{ user_id: ENV.VALIDATION_COMPTE_ID, tool: "creer_brouillon_mail", ok: true, summary: '{"a":"julie@nova.test","objet":"Autre"}', at: new Date().toISOString() }]; });
    expect((await outil("creer_brouillon_mail", MAIL)).texte).toContain("tu as déjà préparé un autre mail");
    expect(drafts.size).toBe(0);
  });

  it("le mail que Gianni vient d'écrire à la même personne", async () => {
    apres4s(() => { tables.mcp_log = [{ user_id: "un-autre-compte", tool: "creer_brouillon_mail", ok: true, summary: '{"a":"julie@nova.test","objet":"Autre"}', at: new Date().toISOString() }]; });
    const r = await outil("creer_brouillon_mail", MAIL);
    expect(r.erreur).toBe(true);
    expect(r.texte).toContain("julie@nova.test");
    expect(drafts.size).toBe(0);
  });

  it("« ne plus contacter », posé pendant ce temps", async () => {
    apres4s(() => { tables.ne_plus_contacter = [{ email: "julie@nova.test", domaine: null, raison: "refus" }]; });
    const r = await outil("creer_brouillon_mail", MAIL);
    tables.ne_plus_contacter = [];
    expect(r.texte).toContain("Brouillon non créé");
    expect(r.texte).toContain("ne plus contacter");
    expect(drafts.size).toBe(0);
  });

  it("le oui de Marc donné pendant ce temps : son mail n'est pas retouché", async () => {
    const r = await creer();
    await outil("proposer_action", { agent: "Alfred", type: "brouillon_mail", contenu: "x", boite: "talent", brouillon: r.id });
    const avant = JSON.stringify(drafts.get(r.id));
    apres4s(() => { tables.actions[0].statut = "valide"; });
    const retouche = await outil("creer_brouillon_mail", { ...MAIL, message: "Bonjour,\n\nVoici la vidéo, version corrigée.\n\nBelle journée" });
    expect(retouche.texte).toContain("Marc a déjà validé ce mail");
    expect(JSON.stringify(drafts.get(r.id))).toBe(avant);
  });
});

describe("le Cci d'un brouillon, du brouillon à la carte", () => {
  it("un brouillon avec Cci : relu dans Gmail, comparé à la fiche", async () => {
    const r = await creer({ concerne: "Zoé Test" });
    expect(bcc(r.id)).toBe(ZOE);
    expect(r.texte).toContain(`Cci : ${ZOE} (Zoé Test, adresse de sa fiche) · relu dans Gmail.`);
    const lu = await outil("lire_brouillon", { boite: "talent", brouillon: r.id });
    expect(lu.texte).toContain("BROUILLON, PAS ENVOYÉ");
    expect(lu.texte).toContain("De : Talent <talent@agence.test>\nÀ : julie@nova.test\nCc : aucun\n" + `Cci : ${ZOE} (Zoé Test, adresse de sa fiche)\nObjet : Vidéo Nova\nPièces jointes : aucune`);
    expect(lu.texte).toContain("Voici la vidéo finale à valider.");
    expect((await outil("brouillons_claude", { boite: "talent" })).texte).toContain(`Cc : aucun · Cci : ${ZOE} (Zoé Test`);
  });

  it("un brouillon sans Cci : « aucun » avec la raison, partout", async () => {
    const r = await creer();
    expect(bcc(r.id)).toBeNull();
    expect(r.texte).toContain("Cci : aucun (créateur non indiqué)");
    expect((await outil("lire_brouillon", { boite: "talent", brouillon: r.id })).texte).toContain("Cci : aucun (créateur non indiqué)");
    await outil("proposer_action", { agent: "Alfred", type: "brouillon_mail", contenu: "x", boite: "talent", brouillon: r.id });
    expect(groupe.at(-1)!.corps.text).toContain("\nCci : aucun (créateur non indiqué)\n");
  });

  it("un mail à un créateur du Scouting : le serveur met son @ sur la carte (Marc, 2 janvier 2027)", async () => {
    tables.creator_pool = [{ id: "p1", name: "Maé Test", handle: "@mae.test", email: "mae@exemple.test" }];
    const r = await creer({ a: "mae@exemple.test" });
    await outil("proposer_action", { agent: "Alfred", type: "brouillon_mail", contenu: "x", boite: "talent", brouillon: r.id, contexte: "Réponse à Maé | Je propose un appel." });
    expect(tables.actions[0].contexte).toContain("Réponse à Maé | Qui : Maé Test (@mae.test) | Je propose un appel.");
    expect(groupe.at(-1)!.corps.text).toContain('👤 Maé Test (<a href="https://www.instagram.com/mae.test/">@mae.test</a>)');
  });

  it("un mail qui parle de budget : pas de Cci automatique", async () => {
    const r = await creer({ concerne: "Zoé Test", message: BUDGET });
    expect(bcc(r.id)).toBeNull();
    expect(r.texte).toContain("Cci : aucun (le mail parle d'argent ou de négociation)");
  });

  it("le même avec l'adresse donnée dans cci : il y est", async () => {
    const r = await creer({ concerne: "Zoé Test", message: BUDGET, cci: ZOE });
    expect(bcc(r.id)).toBe(ZOE);
    // Et il y reste à la mise à jour suivante, même si l'appel ne redonne pas l'adresse.
    const s = await creer({ concerne: "Zoé Test", message: BUDGET.replace("cette", "la") });
    expect(s.id).toBe(r.id);
    expect(bcc(s.id)).toBe(ZOE);
  });

  it("l'alias d'un autre créateur : refusé, y compris gardé d'une ancienne version", async () => {
    tables.creators.push({ id: "c2", name: "HUGO MODELE", email: "hugo.createur@exemple.test", status: "active" });
    tables.creator_mail_settings = [{ creator: "HUGO MODELE", alias: "hugo@agence.test", aliases: [], enabled: true }];
    const refus = await outil("creer_brouillon_mail", { ...MAIL, concerne: "Zoé Test", cci: "hugo@agence.test" });
    expect(refus.erreur).toBe(true);
    expect(refus.texte).toContain("Un créateur ne voit que ses mails");
    expect(drafts.size).toBe(0);
    const r = await creer({ concerne: "Hugo Modele", cci: "hugo@agence.test", sans_createur: true });
    const maj = await outil("creer_brouillon_mail", { ...MAIL, concerne: "Zoé Test" });
    expect(maj.erreur).toBe(true);
    expect(maj.texte).toContain("version précédente");
    expect(bcc(r.id)).toBe("hugo@agence.test");
  });

  it("une mise à jour garde le Cci", async () => {
    const r = await creer({ cci: "associe@exemple.test", concerne: "Zoé Test" });
    const s = await creer({ message: `${MAIL.message} !` });
    expect(s.id).toBe(r.id);
    expect(s.texte).toContain("MIS À JOUR");
    expect(bcc(s.id)).toBe(`associe@exemple.test, ${ZOE}`);
    expect(s.texte).toContain("Gardé de la version précédente");
  });

  it("un créateur ajouté automatiquement sort quand le mail se met à parler d'argent", async () => {
    await creer({ concerne: "Zoé Test" });
    const s = await creer({ concerne: "Zoé Test", message: BUDGET });
    expect(bcc(s.id)).toBeNull();
    expect(s.texte).toContain("Retiré de la copie cachée");
  });

  it("la carte devient périmée quand le brouillon est mis à jour", async () => {
    const r = await creer({ concerne: "Zoé Test" });
    const p = await outil("proposer_action", { agent: "Alfred", type: "brouillon_mail", contenu: "x", boite: "talent", brouillon: r.id });
    expect(p.erreur, p.texte).toBe(false);
    expect(groupe.at(-1)!.corps.text).toContain(`\nCci : Zoé (${ZOE})\n`);
    const s = await creer({ concerne: "Zoé Test", message: `${MAIL.message} !` });
    expect(s.texte).toContain("marquée périmée");
    expect(tables.actions[0]).toMatchObject({ statut: "ecarte" });
    expect(tables.actions[0].contexte).toMatch(/^Périmée : le brouillon a changé · /);
  });

  it("une retouche à la main dans Gmail périme la carte à la lecture de a_valider ; rien ne bouge si Gmail répond pareil", async () => {
    const r = await creer({ concerne: "Zoé Test" });
    await outil("proposer_action", { agent: "Alfred", type: "brouillon_mail", contenu: "x", boite: "talent", brouillon: r.id });
    const avant = await outil("a_valider", {});
    expect(avant.texte).toContain("# À valider · 1 proposition(s)");
    expect(avant.texte).toContain(`Cci : Zoé (${ZOE})`);
    expect(tables.actions[0].statut).toBe("a_valider");
    drafts.get(r.id)!.message.payload.body.data = b64("Un autre texte");
    const apres = await outil("a_valider", {});
    expect(apres.texte).toContain("Le brouillon a changé depuis la carte.");
    expect(tables.actions[0].statut).toBe("ecarte");
  });

  const toucher = (data: string, message = 901) => webhook(new Request("https://base.test/validation-telegram", {
    method: "POST", headers: { "x-telegram-bot-api-secret-token": "secret-test" },
    body: JSON.stringify({ callback_query: { id: "q", from: { id: 7 }, data, message: { message_id: message, chat: { id: -1 }, text: "carte" } } }),
  }));
  const proposer = async () => {
    const r = await creer({ concerne: "Zoé Test" });
    await outil("proposer_action", { agent: "Alfred", type: "brouillon_mail", contenu: "x", boite: "talent", brouillon: r.id });
    return { brouillon: r.id, action: tables.actions.at(-1)! };
  };

  it("Confirmer : valide si le brouillon est celui de la carte", async () => {
    const { action } = await proposer();
    await toucher(`v:${action.id}`);
    expect(validations).toHaveLength(1);
    expect(action.statut).toBe("valide");
  });

  it("Refuser marche toujours, sans relire Gmail", async () => {
    const { action, brouillon } = await proposer();
    drafts.get(brouillon)!.message.payload.body.data = b64("Un autre texte");
    await toucher(`r:${action.id}`);
    expect(validations).toMatchObject([{ p_valider: false }]);
    expect(tables.demandes ?? []).toHaveLength(0);
  });

  // ── Du toucher à l'envoi, par le serveur (demande de Marc, 1er janvier 2027) ──
  /** Trois mails proposés par Alfred : leurs brouillons, et le bouton « Tout envoyer » tel que Marc le voit. */
  const trois = async () => {
    const ids: string[] = [];
    for (const nom of ["julie", "paul", "ines"]) {
      const r = await creer({ a: `${nom}@nova.test`, objet: `Vidéo pour ${nom}`, concerne: "Zoé Test" });
      await outil("proposer_action", { agent: "Alfred", type: "brouillon_mail", contenu: "x", boite: "talent", brouillon: r.id });
      ids.push(r.id);
    }
    const boutons = groupe.flatMap((x) => (x.corps.reply_markup?.inline_keyboard ?? []).flat()).filter((b: L) => /Tout envoyer/.test(b.text));
    return { ids, actions: tables.actions.slice(-3), tout: boutons.at(-1)! as L };
  };
  /** Les 20 secondes d'« Annuler » passées, le serveur fait ce qui est validé. */
  const ensuite = async () => {
    for (const a of tables.actions) if (a.statut === "valide") for (const k of ["valide_le", "traite_le"]) if (a[k]) a[k] = new Date(Date.parse(a[k]) - 25_000).toISOString();
    return await (await import("./envoisValides.ts")).faireValides(sb);
  };
  const dernierTexte = (message: number) => groupe.filter((x) => x.methode === "editMessageText" && x.corps.message_id === message).at(-1)?.corps as L;

  it("Tout envoyer : un toucher, tous les mails partent, et une seule ligne le dit", async () => {
    envoi = "permis";
    const { ids, actions, tout } = await trois();
    expect(tout.text).toBe("Tout envoyer (3)");
    const carte = actions[2].telegram_message_id;
    groupe.length = 0;
    await toucher(tout.callback_data, carte);
    expect(validations.map((v) => v.p_action)).toEqual(actions.map((a) => a.id));
    expect(groupe.find((x) => x.methode === "answerCallbackQuery")!.corps.text).toBe("3 mails partent dans 20 secondes.");
    expect(dernierTexte(carte).text).toMatch(/^⏳ <b>3 MAILS PARTENT<\/b>/);
    expect(envois).toEqual([]); // rien ne part avant les 20 secondes
    expect(await ensuite()).toMatchObject({ faits: 3, restent: false });
    expect(envois.sort()).toEqual([...ids].sort());
    expect(actions.map((a) => a.statut)).toEqual(["envoye", "envoye", "envoye"]);
    expect(dernierTexte(carte).text.split("\n")[0]).toBe("✅ <b>3 MAILS ENVOYÉS</b>");
    expect(dernierTexte(carte).reply_markup.inline_keyboard).toEqual([]);
    // Aucun message de plus dans le groupe, et les deux autres cartes n'y sont plus.
    expect(groupe.filter((x) => x.methode === "sendMessage")).toEqual([]);
    expect(groupe.filter((x) => x.methode === "deleteMessages").flatMap((x) => x.corps.message_ids)).toHaveLength(2);
    expect(tables.email_activity).toHaveLength(3);
  });

  it("deux passages en même temps : chaque mail part une seule fois", async () => {
    envoi = "permis";
    const { ids, tout } = await trois();
    await toucher(tout.callback_data, tables.actions.at(-1)!.telegram_message_id);
    await Promise.all([ensuite(), ensuite(), ensuite()]);
    expect(envois.sort()).toEqual([...ids].sort());
  });

  it("un brouillon changé après la carte ne part jamais ; les autres, oui, et Alfred refait la sienne", async () => {
    envoi = "permis";
    const { ids, actions, tout } = await trois();
    drafts.get(ids[1])!.message.payload.body.data = b64("Un autre texte");
    await toucher(tout.callback_data, actions[2].telegram_message_id);
    await ensuite();
    expect(envois.sort()).toEqual([ids[0], ids[2]].sort());
    expect(actions.map((a) => a.statut)).toEqual(["envoye", "ecarte", "envoye"]);
    expect(tables.demandes[0].texte).toContain(ids[1]);
    const t = dernierTexte(actions[2].telegram_message_id).text;
    expect(t).toContain("✅ <b>2 MAILS ENVOYÉS</b>");
    expect(t).toContain("1 pas parti");
  });

  it("la personne a écrit depuis la carte, ou l'équipe a déjà répondu : rien ne part, Alfred refait la réponse", async () => {
    envoi = "permis";
    const { ids, actions, tout } = await trois();
    const fil = (i: number) => drafts.get(ids[i])!.message.threadId;
    const msg = (de: string, labelIds: string[], decalage: number, i: number) => ({ labelIds, internalDate: String(Date.parse(actions[i].cree_le) + decalage), payload: { headers: [{ name: "From", value: de }] } });
    fils.set(fil(0), [msg('"Julie Test" <julie@nova.test>', ["INBOX"], 60_000, 0), msg("Talent <talent@agence.test>", ["DRAFT"], 90_000, 0)]);
    fils.set(fil(1), [msg("Talent <talent@agence.test>", ["SENT"], 60_000, 1)]);
    fils.set(fil(2), [msg("Inès <ines@nova.test>", ["INBOX"], -60_000, 2)]); // avant la carte : Alfred l'avait lu
    await toucher(tout.callback_data, actions[2].telegram_message_id);
    await ensuite();
    expect(envois).toEqual([ids[2]]);
    expect(actions.map((a) => a.statut)).toEqual(["ecarte", "ecarte", "envoye"]);
    const t = dernierTexte(actions[2].telegram_message_id).text;
    expect(t).toContain("Julie Test a écrit entre temps");
    expect(t).toContain("une réponse est déjà partie dans ce fil");
    expect(tables.demandes.map((d) => /Refais la réponse/.test(d.texte)).sort()).toEqual([false, true]);
    fils.clear();
  });

  it("Lire son mail : le mail reçu se déplie dans la carte, rien n'est décidé, rien ne part", async () => {
    const r = await creer({ a: "julie@nova.test", objet: "Re: Vidéo Nova", concerne: "Zoé Test" });
    await outil("proposer_action", { agent: "Alfred", type: "brouillon_mail", contenu: "x", boite: "talent", brouillon: r.id });
    const action = tables.actions.at(-1)!;
    action.lien_spark = "https://sparkmailapp.com/dpl/bl?token=abc";
    const mail = (id: string, de: string, labelIds: string[], texte: string) => ({ id, labelIds, internalDate: String(Date.now() - 3_600_000), payload: { mimeType: "text/plain", headers: [{ name: "From", value: de }, { name: "Subject", value: "Re: Vidéo Nova" }], body: { data: b64(texte) } } });
    fils.set(drafts.get(r.id)!.message.threadId, [
      mail("x1", "Talent <talent@agence.test>", ["SENT"], "Bonjour Julie, la vidéo est prête."),
      mail("x2", '"Julie Test" <julie@nova.test>', ["INBOX"], "Super, vous pouvez enlever la musique ?\n\nLe lun. 28 déc. 2026 à 10:00, Talent <talent@agence.test> a écrit :\n> Bonjour Julie"),
      mail("x3", "Talent <talent@agence.test>", ["DRAFT"], "mon brouillon"),
    ]);
    const message = action.telegram_message_id;
    await toucher(`e:${action.id}`, message);
    const t = dernierTexte(message);
    expect(t.text).toMatch(/<b>SON MAIL<\/b> · Julie Test, nova\.test, (aujourd'hui|hier) à \d+ h \d\d\n<blockquote expandable>Super, vous pouvez enlever la musique \?/);
    expect(t.text).not.toContain("la vidéo est prête");
    expect(t.reply_markup.inline_keyboard.flat().map((b: L) => b.text)).toEqual(["Confirmer l'envoi", "Modifier", "Refuser", "Ne pas répondre", "Plus…", "Voir le fil"]);
    expect([action.statut, validations, envois]).toEqual(["a_valider", [], []]);
    // Le fil ne s'ouvre pas : Marc le sait, la carte ne bouge pas.
    fils.clear();
    groupe.length = 0;
    await toucher(`e:${action.id}`, message);
    expect(groupe.map((g) => g.methode)).toEqual(["answerCallbackQuery"]);
    expect(groupe[0].corps).toMatchObject({ show_alert: true, text: expect.stringContaining("Voir le fil") });
  });

  it("Annuler dans les 20 secondes : rien ne part, les boutons reviennent", async () => {
    envoi = "permis";
    const { actions, tout } = await trois();
    const carte = actions[2].telegram_message_id;
    await toucher(tout.callback_data, carte);
    await toucher("xa:ici", carte);
    await ensuite();
    expect(envois).toEqual([]);
    expect(actions.map((a) => a.statut)).toEqual(["a_valider", "a_valider", "a_valider"]);
    expect(dernierTexte(carte).reply_markup.inline_keyboard.flat().map((b: L) => b.text)).toEqual(["Tout envoyer (3)", "Les relire une par une"]);
  });

  it("remontrer les cartes : un seul message pour tous les mails, et pas deux fois dans la journée", async () => {
    const { actions } = await trois();
    for (const x of actions) x.cree_le = new Date(Date.now() - 5 * 3600_000).toISOString();
    groupe.length = 0;
    const r = await outil("remontrer_cartes", {});
    const nouveaux = () => groupe.filter((g) => g.methode === "sendMessage");
    expect(r.texte).toContain("Un seul message dans le groupe (« 3 mails à confirmer », avec Tout envoyer)");
    expect(nouveaux()).toHaveLength(1);
    expect(nouveaux()[0].corps.reply_markup.inline_keyboard.flat().map((b: L) => b.text)).toContain("Tout envoyer (3)");
    groupe.length = 0;
    await outil("remontrer_cartes", {});
    expect(nouveaux()).toHaveLength(0);
  });

  it("Gmail en panne : rien n'est dit « envoyé », et le passage suivant recommence", async () => {
    envoi = "panne";
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const { action, brouillon } = await proposer();
      await toucher(`v:${action.id}`, action.telegram_message_id);
      // Le temps avance jusqu'à la fin du travail, pas d'un coup : sur une machine chargée, une attente
      // posée après l'avance ne finirait jamais.
      let fini = false;
      const p = ensuite().finally(() => { fini = true; });
      while (!fini) await vi.advanceTimersByTimeAsync(5_000);
      await p;
      expect(action.statut).toBe("valide");
      expect(dernierTexte(action.telegram_message_id).text).toContain("Il part dès que possible.");
      envoi = "permis";
      await ensuite();
      expect(envois).toEqual([brouillon]);
      expect(action.statut).toBe("envoye");
    } finally {
      vi.useRealTimers();
    }
  });

  it("connexion coupée, ou personne qui n'est plus de l'équipe : rien ne part", async () => {
    envoi = "permis";
    const { action } = await proposer();
    await toucher(`v:${action.id}`, action.telegram_message_id);
    tables.mcp_grants[0].revoked_at = new Date().toISOString();
    await ensuite();
    expect(envois).toEqual([]);
    expect(action.statut).toBe("ecarte");
    expect(action.contexte).toMatch(/^Pas parti : la connexion/);
    const deux = await proposer();
    tables.mcp_grants[0].revoked_at = null;
    await toucher(`v:${deux.action.id}`, deux.action.telegram_message_id);
    deux.action.valide_par = "99999999-9999-4999-8999-999999999999";
    await ensuite();
    expect(envois).toEqual([]);
    expect(deux.action.contexte).toContain("n'est plus dans l'équipe");
  });

  it("« Envoyer demain 9 h » : programmé, rien ne part aujourd'hui", async () => {
    envoi = "permis";
    const { action } = await proposer();
    await toucher(`d:${action.id}`, action.telegram_message_id);
    await ensuite();
    expect(envois).toEqual([]);
    expect(action.statut).toBe("valide");
    expect(Date.parse(action.reporte_jusqu)).toBeGreaterThan(Date.now());
    expect(dernierTexte(action.telegram_message_id).text).toMatch(/^🕘 <b>PART /);
  });

  // ── Ce que trois relecteurs ont trouvé avant la mise en ligne (2 janvier 2027) ──
  /** Son ordre, comme l'iMac le transmet. */
  const dire = async (texte: string, o: L = {}) => (await import("../alfred-pont/ordre.ts")).executerOrdre(sb, { texte, at: Date.now(), ...o });

  it("« envoie tous les mails », puis « stop celui de Paul » : lui seul reste, les deux autres partent", async () => {
    envoi = "permis";
    const { ids, actions } = await trois();
    expect(await dire("envoie tous les mails")).toMatchObject({ fait: true, texte: "3 mails partent dans 20 secondes. « Stop » pour arrêter." });
    expect(await dire("stop celui de Paul")).toMatchObject({ fait: true, texte: "Arrêté : Mail à paul@nova.test. Les 2 autres partent bien." });
    await ensuite();
    expect(envois.sort()).toEqual([ids[0], ids[2]].sort());
    expect(actions.map((a) => a.statut)).toEqual(["envoye", "a_valider", "envoye"]);
    expect(await dire("stop")).toMatchObject({ texte: "Trop tard, c'est parti." });
    // « Non » longtemps après parle d'autre chose : Alfred le lit, il n'entend pas « trop tard ».
    expect(await dire("non")).toEqual({ fait: false });
  });

  it("« stop » reprend aussi la prospection déjà rangée dans sa file", async () => {
    const { actions } = await trois();
    for (const [k, a] of actions.entries()) Object.assign(a, { statut: "envoye", contexte: `Prospection · ${a.contexte}`, valide_par: ENV.VALIDATION_COMPTE_ID, valide_le: new Date().toISOString(), traite_le: new Date(Date.now() + k).toISOString() });
    tables.envoi_file = actions.map((a, k) => ({ id: `file${k}`, proposition: a.id, statut: k === 2 ? "envoye" : "en_attente" }));
    expect(await dire("stop")).toMatchObject({ fait: true, texte: "Arrêté : Mail à julie@nova.test, Mail à paul@nova.test. Un autre était déjà parti." });
    expect(tables.envoi_file.map((l) => l.statut)).toEqual(["annule", "annule", "envoye"]);
    expect(actions.map((a) => a.statut)).toEqual(["a_valider", "a_valider", "envoye"]);
  });

  it("une question, puis « les deux » : sa réponse suffit", async () => {
    envoi = "permis";
    const { ids, actions } = await trois();
    const q = await dire("envoie le mail de Nova");
    expect(q).toMatchObject({ fait: true, important: true, choix: { ids: actions.map((a) => a.id), oui: false, demain: false } });
    expect(q.texte).toMatch(/^J'en ai 3 : /);
    expect(await dire("paul et julie", { choix: q.choix })).toMatchObject({ fait: true, texte: "2 mails partent dans 20 secondes. « Stop » pour arrêter." });
    await ensuite();
    expect(envois.sort()).toEqual([ids[0], ids[1]].sort());
    // Deux sont partis : « tous » ne veut plus dire la même chose, Alfred lit.
    expect(await dire("les trois", { choix: q.choix })).toEqual({ fait: false });
  });

  it("Telegram livre « Tout envoyer » deux fois : le message garde ce qui part, et son « Annuler »", async () => {
    const { actions, tout } = await trois();
    const carte = actions[2].telegram_message_id;
    await toucher(tout.callback_data, carte);
    await toucher(tout.callback_data, carte);
    expect(groupe.at(-1)!.corps.reply_markup?.inline_keyboard).not.toEqual([]);
    expect(dernierTexte(carte)).toMatchObject({ text: expect.stringMatching(/^⏳ <b>3 MAILS PARTENT<\/b>/), reply_markup: { inline_keyboard: [[{ text: "Annuler" }]] } });
  });

  it("« demain 9 h » que la base n'a pas écrit : rien n'est validé, sinon ça partirait tout de suite", async () => {
    const { actions, action } = { ...(await trois()), action: tables.actions.at(-1)! };
    pannes = (t, op, v) => t === "actions" && op === "update" && !!v?.reporte_jusqu;
    await toucher(`d:${action.id}`, action.telegram_message_id);
    expect(groupe.at(-1)).toMatchObject({ methode: "answerCallbackQuery", corps: { show_alert: true, text: "L'app ne répond pas, réessaie dans un instant." } });
    expect(await dire("envoie tous les mails demain")).toEqual({ fait: false });
    expect(validations).toEqual([]);
    expect(actions.map((a) => [a.statut, !!a.telegram_message_id])).toEqual([["a_valider", true], ["a_valider", true], ["a_valider", true]]);
  });

  it("ce que Marc a remis à plus tard ne part pas avec « Tout envoyer »", async () => {
    envoi = "permis";
    const { ids, actions } = await trois();
    for (const a of actions) a.telegram_message_id = 950;
    Object.assign(actions[1], { statut: "reporte", reporte_jusqu: new Date(Date.now() + 3_600_000).toISOString() });
    await toucher("va:ici", 950);
    await ensuite();
    expect(envois.sort()).toEqual([ids[0], ids[2]].sort());
    expect(actions[1].statut).toBe("reporte");
    expect(dernierTexte(950).text).toContain("2 MAILS ENVOYÉS</b> (1 remis à plus tard)");
  });

  const GIANNI = "33333333-3333-4333-8333-333333333333";
  it("Gianni valide dans l'app un mail préparé pour Marc : il ne part pas, et une ligne le dit", async () => {
    envoi = "permis";
    tables.profiles.push({ user_id: GIANNI, role: "agency", agency_role: "founder", display_name: "Gianni.V" });
    const { actions } = await trois();
    const gianni = (a: L) => Object.assign(a, { statut: "valide", valide_par: GIANNI, valide_le: new Date().toISOString(), traite_le: new Date().toISOString() });
    actions.slice(0, 2).forEach(gianni);
    groupe.length = 0;
    await ensuite();
    expect(envois).toEqual([]);
    expect(actions.map((a) => a.statut)).toEqual(["a_valider", "a_valider", "a_valider"]);
    expect(groupe.filter((g) => g.methode === "sendMessage").map((g) => g.corps.text)).toEqual(["👍 <b>GIANNI EST D'ACCORD</b>\nMail à julie@nova.test, Mail à paul@nova.test. Il manque ton oui."]);
    expect(dernierTexte(actions[0].telegram_message_id).reply_markup.inline_keyboard.flat().map((b: L) => b.text)).toContain("Confirmer l'envoi");
    // Alfred ne peut pas s'en servir non plus, et le « oui » de Marc suffit ensuite.
    gianni(actions[0]);
    const { verrouAgent } = await import("./verrou.ts");
    expect(await verrouAgent(sb, ctx, "envoyer_brouillon", { boite: "talent", brouillon: "r" })).toMatchObject({ ok: false });
    actions[0].statut = "a_valider";
    await toucher(`v:${actions[0].id}`, actions[0].telegram_message_id);
    await ensuite();
    expect(envois).toHaveLength(1);
  });

  it("une panne de la base n'est pas une connexion coupée : le mail attend, puis part", async () => {
    envoi = "permis";
    const { action } = await proposer();
    await toucher(`v:${action.id}`, action.telegram_message_id);
    for (const table of ["mcp_grants", "profiles"]) {
      pannes = (t, op) => t === table && op === "select";
      await ensuite();
      expect(action, table).toMatchObject({ statut: "valide" });
      expect(dernierTexte(action.telegram_message_id).text).toContain("L'app ne répond pas. Il part dès que possible.");
    }
    pannes = () => false;
    await ensuite();
    expect(envois).toHaveLength(1);
  });

  it("Gmail envoie puis se tait : au passage suivant c'est « envoyé », jamais « périmé » ni deux envois", async () => {
    envoi = "muet";
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const { action, brouillon } = await proposer();
      await toucher(`v:${action.id}`, action.telegram_message_id);
      let fini = false;
      const p = ensuite().finally(() => { fini = true; });
      while (!fini) await vi.advanceTimersByTimeAsync(5_000);
      await p;
      expect(action.statut).toBe("valide");
      sourd = false;
      await (await import("./envoisValides.ts")).faireValides(sb);
      expect(envois).toEqual([brouillon]);
      expect(action.statut).toBe("envoye");
      expect(dernierTexte(action.telegram_message_id).text).toMatch(/^✅ <b>ENVOYÉ/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("toujours pas parti après 7 jours : la carte le dit, Alfred s'en occupe", async () => {
    const { action } = await proposer();
    Object.assign(action, { statut: "valide", valide_par: ENV.VALIDATION_COMPTE_ID, valide_le: new Date(Date.now() - 8 * 86_400_000).toISOString(), traite_le: null });
    await (await import("./envoisValides.ts")).faireValides(sb);
    expect(envois).toEqual([]);
    expect(action).toMatchObject({ statut: "ecarte", contexte: expect.stringMatching(/^Pas parti : toujours pas parti après 7 jours · /) });
    expect(tables.demandes.at(-1)!.texte).toContain("il n'est pas parti : toujours pas parti après 7 jours");
  });

  it("lire_brouillon refuse une boîte non autorisée", async () => {
    expect((await outil("lire_brouillon", { boite: "inconnu@ailleurs.test", brouillon: "r-1" })).erreur).toBe(true);
  });
});

describe("jamais de champ vide dans un brouillon (demande de Gianni, 29 décembre 2026)", () => {
  const texteDe = (id: string) => dec(drafts.get(id)!.message.payload.body.data);
  const objetDe = (id: string) => drafts.get(id)!.message.payload.headers.find((h: L) => h.name === "Subject")?.value;
  it("sans prénom, le mail salue la team de la marque, et l'outil le dit", async () => {
    tables.contacts = [{ email: "contact@nova.test", person: "", brand: "Nova", tag: "Marque" }];
    const r = await creer({ a: "contact@nova.test", objet: "Une idée pour [marque]", message: "Bonjour [prénom],\n\nVoici une idée de vidéo.\n\nBelle journée" });
    expect(texteDe(r.id)).toContain("Bonjour la team Nova,");
    expect(objetDe(r.id)).toBe("Une idée pour Nova");
    expect(r.texte).toContain("Champ vide remplacé");
  });
  it("un champ impossible à remplir : aucun brouillon", async () => {
    const r = await outil("creer_brouillon_mail", { ...MAIL, message: "Bonjour,\n\nVoici le kit : [lien]\n\nBelle journée" });
    expect(r.erreur).toBe(true);
    expect(r.texte).toContain("[lien]");
    expect(drafts.size).toBe(0);
  });
  it("un mail complet n'est pas touché", async () => {
    const r = await creer();
    expect(texteDe(r.id)).toContain("Bonjour,\n\nVoici la vidéo finale");
    expect(r.texte).not.toContain("Champ vide");
  });
});

describe("les erreurs sur un créateur, arrêtées avant le brouillon (1er janvier 2027)", () => {
  const ok = new Date().toISOString();
  beforeEach(() => {
    Object.assign(tables.creators[0], { handle: "@zoemrt", instagram: "@zoemrt_", tiktok: "@zoemrt", ig: { followers: 84000, ok }, tt: { followers: 151200, ok } });
  });
  const mail = (m: string, plus: L = {}) => outil("creer_brouillon_mail", { ...MAIL, concerne: "Zoé Test", message: `Bonjour,\n\n${m}\n\nBelle journée`, ...plus });
  it("un mauvais lien Instagram ou un mauvais nombre d'abonnés : pas de brouillon", async () => {
    const lien = await mail("Son profil : https://www.instagram.com/zoemrt");
    expect(lien.erreur).toBe(true);
    expect(lien.texte).toContain("https://www.instagram.com/zoemrt_");
    expect((await mail("Zoé Test a 210 K abonnés sur Instagram.")).texte).toContain("84");
    expect(drafts.size).toBe(0);
    expect((await mail("Zoé Test a 84 K abonnés sur Instagram : https://www.instagram.com/zoemrt_")).erreur).toBe(false);
  });
  it("une exclusivité écrite seulement dans une note : signalée, sans bloquer", async () => {
    tables.memoire_createurs = [{ creatrice: "zoé test", categorie: "refus", info: "Elle reste en exclusivité chez Halto." }];
    const r = await mail("Voici la vidéo finale.");
    expect(r.erreur, r.texte).toBe(false);
    expect(r.texte).toContain("Exclusivité écrite seulement dans une note");
    expect(r.texte).toContain("Halto");
  });
  it("un WhatsApp proposé : même contrôle, et le lien de connexion d'un autre est refusé", async () => {
    const wa = (contenu: string) => outil("proposer_action", { agent: "Alfred", type: "whatsapp", cible: "Zoé", contenu });
    expect((await wa("Hello Zoé, voici ton lien : https://app.ttpcreators.pro/relier/?instagram-hugo-modele-3fa9c1d27b60")).texte).toContain("hugo modele");
    expect((await wa("Hello Zoé, ta vidéo est validée.")).erreur).toBe(false);
  });
  it("une carte vide ou inutile n'arrive pas chez Marc", async () => {
    const carte = (nom: string, a: L) => outil("proposer_action", { agent: "Alfred", type: "alerte", contenu: "Zoé le demande.", outil: { nom, arguments: a } });
    expect((await carte("maj_chiffres_mediakit", { createur: "Zoé Test", plateforme: "instagram", abonnes: "" })).texte).toContain("aucun chiffre donné");
    expect((await carte("lien_connexion_instagram", { createur: "Zoé Test" })).texte).toContain("captures");
    expect(tables.actions ?? []).toHaveLength(0);
  });
});

describe("un mail d'Alfred ne fait pas IA et ne présente pas une agence (1er janvier 2027)", () => {
  const deja = (a: string, texte: string, statut: string) => ({ id: `h${++n}`, type: "brouillon_mail", statut, cible: `À : ${a} · Cci : aucun`, contenu: texte, cree_le: new Date().toISOString() });
  const mail = (texte: string, plus: L = {}) => outil("creer_brouillon_mail", { ...MAIL, message: `Bonjour,\n\n${texte}`, ...plus });
  const MERCI = "Merci pour votre réponse.\n\nLéa est libre jeudi.";

  it("« notre agence » : pas de brouillon, et la phrase à la place", async () => {
    const r = await mail("Notre agence accompagne Léa depuis deux ans.");
    expect(r.erreur).toBe(true);
    expect(r.texte).toContain("talent manager chez TTP Creators");
    expect(drafts.size).toBe(0);
    expect((await mail("Je suis Marc, talent manager chez TTP Creators, et j'accompagne Léa.")).erreur).toBe(false);
  });
  it("quatre mails de suite qui commencent par un merci : la première phrase est à réécrire", async () => {
    tables.actions = ["a", "b", "c", "d"].map((x) => deja(`${x}@exemple.test`, `Bonjour,\n\n${MERCI}`, "envoye"));
    const r = await mail(MERCI);
    expect(r.texte).toMatch(/^Brouillon non créé : 4 de tes 4 derniers mails commencent par un merci/);
    expect((await mail("Léa est libre jeudi, et elle est partante.")).erreur).toBe(false);
  });
  it("les mails écartés ne comptent pas, ni le brouillon qui attend encore pour la même personne", async () => {
    tables.actions = [...["a", "b", "c", "d"].map((x) => deja(`${x}@exemple.test`, `Bonjour,\n\n${MERCI}`, "ecarte")), deja(MAIL.a, `Bonjour,\n\n${MERCI}`, "a_valider")];
    expect((await mail(MERCI)).erreur).toBe(false);
  });
  it("le dernier mail parti à cette personne commençait pareil", async () => {
    tables.actions = [deja(MAIL.a, `Bonjour,\n\n${MERCI}`, "envoye")];
    expect((await mail(MERCI)).texte).toContain("ton dernier mail à cette personne");
  });
  it("une réponse déposée dans l'app passe les mêmes contrôles", async () => {
    const rep = (texte: string) => outil("preparer_reponse_mail", { fil: "abc123", boite: "talent", texte });
    expect((await rep("Je me permets de revenir vers vous.")).texte).toMatch(/^Réponse non déposée : ça fait IA/);
    expect((await rep("Notre agence s'en occupe.")).texte).toMatch(/^Réponse non déposée : ça présente TTP/);
    expect((await rep("Jeudi 14 h, c'est bon pour nous.")).erreur).toBe(false);
  });
});

describe("une collab sans date de sortie : personne ne verrait venir le retard (1er janvier 2027)", () => {
  const ID = "33333333-3333-4333-8333-333333333333";
  const avance = (publication_le: string | null, etape = 2) => {
    tables.collabs = [{ id: ID, brand: "Nova", creator: "ZOÉ TEST", step: 1, status: "active", publication_le }];
    return outil("avancer_collab", { collab: ID, etape, createur: "Zoé" });
  };
  it("l'outil demande la date tant que rien n'est publié, et se tait quand elle est là", async () => {
    expect((await avance(null)).texte).toContain("Sa date de publication manque");
    expect((await avance("2027-02-12")).texte).not.toContain("date de publication manque");
    expect((await avance(null, 7)).texte).not.toContain("date de publication manque");
  });
});
