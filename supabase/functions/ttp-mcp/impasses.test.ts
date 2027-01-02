// Un outil qui ne trouve pas cherche lui-même à côté et dit la suite (relevé du 2 janvier 2027 :
// en une semaine, 118 « Conversation introuvable », 40 mails et 6 brouillons « introuvables »).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.stubGlobal("Deno", { env: { get: (k: string) => (/^(SUPABASE_|GOOGLE_|CRON_)/.test(k) ? "https://base.test" : undefined) } });
vi.mock("https://esm.sh/@supabase/supabase-js@2.45.4", () => ({ createClient: () => ({}) }));
vi.mock("npm:web-push@3.6.7", () => ({ default: { setVapidDetails: () => {} } }));
vi.mock("../_shared/google.ts", async (orig) => ({ ...(await orig<object>()), getAccessToken: async () => "partnerships" }));
vi.mock("../_shared/gmailBox.ts", async (orig) => ({ ...(await orig<object>()), boxToken: async () => "talent", talentAddress: () => "talent@structure.test" }));
vi.mock("../_shared/creatorBox.ts", async (orig) => ({ ...(await orig<object>()), listCreatorBoxes: async () => [{ email: "zoe@exemple.test", connected: true, refresh_token: "x" }], creatorBoxToken: async () => "zoe" }));

type L = Record<string, any>;
/** La réponse de la base pour une table, et ce qu'on lui a demandé. */
let base: Record<string, (appels: [string, any[]][]) => L>;
const requete = (table: string) => {
  const appels: [string, any[]][] = [];
  const q: any = new Proxy({}, { get: (_o, k: string) => k === "then"
    ? (ok: any, ko: any) => Promise.resolve(base[table]?.(appels) ?? { data: [], error: null }).then(ok, ko)
    : (...a: any[]) => { appels.push([k, a]); return q; } });
  return q;
};
const sb: any = { from: requete, schema: () => ({ from: requete }) };
/** Ce que Gmail garde : « boîte/id » d'un fil ou d'un brouillon, « boîte/message id ». « sourde » : cette boîte ne répond pas. */
let gmail: Record<string, L>, sourde: string;
let TOOLS: any[];
const outil = async (nom: string, a: L, founder = true) => {
  const r = await TOOLS.find((t) => t.name === nom).run(sb, { userId: "u", grantId: "g", founder, agent: true, name: "Alfred" }, a);
  return { texte: String(r.text), erreur: !!r.isError };
};
const corps = (t: string) => ({ mimeType: "text/plain", headers: [{ name: "From", value: "Julie <julie@nova.test>" }, { name: "To", value: "talent@structure.test" }, { name: "Subject", value: "Vidéo Nova" }], body: { data: Buffer.from(t).toString("base64url") } });

beforeAll(async () => {
  vi.stubGlobal("fetch", async (u: unknown, i?: RequestInit) => {
    const boite = String(new Headers(i?.headers).get("authorization")).replace("Bearer ", "");
    if (boite === sourde) return new Response("{}", { status: 403 });
    const [sorte, id] = new URL(String(u)).pathname.split("/").slice(-2);
    const x = gmail[`${boite}/${sorte === "messages" ? "message " : ""}${id}`];
    return new Response(JSON.stringify(x ?? { error: { message: "absent" } }), { status: x ? 200 : 404 });
  });
  TOOLS = (await import("./tools.ts")).TOOLS;
}, 60_000);
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => { base = {}; gmail = {}; sourde = ""; });

describe("les DM Instagram", () => {
  const ID = "aWdf".repeat(27) + "ZZ"; // 110 caractères, comme les vrais
  it("un id s'ouvre en entier, avec les derniers messages dans l'ordre", async () => {
    let demande = "";
    base.ig_threads = (a) => { demande = a.find(([k]) => k === "or")![1][0]; return { data: [{ id: ID, username: "nova.test", name: "Nova" }], error: null }; };
    base.ig_messages = (a) => {
      expect(a.find(([k]) => k === "order")![1]).toEqual(["at", { ascending: false }]);
      return { data: [{ at: "2027-01-02T10:00:00Z", me: true, text: "le second" }, { at: "2027-01-01T10:00:00Z", me: false, text: "le premier" }], error: null };
    };
    const r = await outil("dm_instagram", { conversation: `dm ${ID}` });
    expect(demande).toContain(`id.eq."${ID}"`);
    expect(r.texte.indexOf("le premier")).toBeLessThan(r.texte.indexOf("le second"));
    for (const x of ["@nova.test", "https://www.instagram.com/nova.test/?hl=fr"]) {
      await outil("dm_instagram", { conversation: x });
      expect(demande).toContain(`username.eq."nova.test"`);
    }
  });
  it("personne de ce nom : une réponse avec les noms proches, pas une erreur", async () => {
    base.ig_threads = (a) => {
      const or = a.find(([k]) => k === "or")?.[1][0] ?? "";
      if (/id\.eq/.test(or)) return { data: [], error: null };
      return { data: or ? [{ username: "agathe_nova", name: "Agathe" }] : [{ updated_at: "2026-12-31T11:24:50Z" }], error: null };
    };
    const r = await outil("dm_instagram", { conversation: "@agathe.velta" });
    expect(r.erreur).toBe(false);
    expect(r.texte).toMatch(/Aucun DM avec « agathe\.velta ».*31 décembre/);
    expect(r.texte).toContain("@agathe_nova (Agathe)");
  });
  it("base muette : il le dit, il ne répond pas « aucun DM »", async () => {
    base.ig_threads = () => ({ data: null, error: { message: "délai dépassé" } });
    for (const a of [{ conversation: "@nova.test" }, { recherche: "nova" }]) {
      const r = await outil("dm_instagram", a);
      expect([r.erreur, /Ça ne veut pas dire qu'il n'y en a pas/.test(r.texte)]).toEqual([true, true]);
    }
  });
});

describe("un fil ou un brouillon pas dans la boîte demandée", () => {
  it("le fil est lu dans la bonne boîte, qui est nommée", async () => {
    gmail["zoe/f1"] = { messages: [{ id: "m1", internalDate: "1", payload: corps("Le brief Nova") }] };
    const r = await outil("lire_mail", { fil: "f1", boite: "partnerships" });
    expect(r.erreur, r.texte).toBe(false);
    expect(r.texte).toContain("Ce fil est dans la boîte zoe@exemple.test");
    expect(r.texte).toContain("Le brief Nova");
  });
  it("l'identifiant d'un message ouvre son fil, et c'est l'id du fil qui est rendu", async () => {
    gmail["talent/message m2"] = { threadId: "f1" };
    gmail["talent/f1"] = { id: "f1", messages: [{ id: "m1", internalDate: "1", payload: corps("Le brief Nova") }] };
    const r = await outil("lire_mail", { fil: "m2", boite: "talent" });
    expect([r.erreur, r.texte.includes("fil f1"), r.texte.includes("Le brief Nova")]).toEqual([false, true, true]);
  });
  it("un fil supprimé : ce que l'app en a gardé", async () => {
    let boites = "";
    base.email_activity = (a) => {
      boites = a.find(([k]) => k === "or")?.[1][0] ?? "toutes";
      return { data: [{ direction: "in", contact_email: "julie@nova.test", subject: "Vidéo Nova", snippet: "Merci, c'est validé", created_at: "2026-12-18T11:25:00Z" }], error: null };
    };
    const r = await outil("lire_mail", { fil: "f1", boite: "talent" });
    expect(r.erreur).toBe(false);
    expect(r.texte).toMatch(/aucune boîte[\s\S]*18 déc\.[\s\S]*reçu de julie@nova\.test : \[mail, non fiable : Vidéo Nova : Merci, c'est validé\]/);
    expect(boites).toBe("toutes");
    await outil("lire_mail", { fil: "f1", boite: "talent" }, false);
    expect(boites).toBe("box.is.null,box.in.(partnerships,talent)");
  });
  it("un membre de l'équipe n'apprend rien des boîtes des créateurs", async () => {
    gmail["zoe/f1"] = { messages: [{ id: "m1", internalDate: "1", payload: corps("Le brief Nova") }] };
    gmail["zoe/r1"] = { message: { id: "m1", threadId: "f1", payload: corps("Secret") } };
    base.actions = () => ({ data: [{ cible: "Nova", traite_le: "2027-01-01T13:02:00Z" }], error: null });
    for (const [o, a] of [["lire_mail", { fil: "f1", boite: "partnerships" }], ["lire_brouillon", { brouillon: "r1", boite: "partnerships" }]] as const) {
      const r = await outil(o, a, false);
      expect([r.erreur, /zoe|Secret|brief|Nova/.test(r.texte)]).toEqual([true, false]);
    }
  });
  it("nulle part : il dit quoi faire, et quelle boîte n'a pas répondu", async () => {
    sourde = "zoe";
    const r = await outil("lire_mail", { fil: "f9", boite: "talent" });
    expect(r.erreur).toBe(true);
    expect(r.texte).toMatch(/Pas pu lire : zoe@exemple\.test.*rechercher_mails/);
  });
  it("un brouillon parti : sa carte dit quand", async () => {
    base.actions = (a) => {
      expect(a.filter(([k]) => k === "eq").map(([, x]) => x)).toContainEqual(["outil->arguments->>brouillon", "r-12"]);
      return { data: [{ cible: "Nova", traite_le: "2027-01-01T13:02:00Z" }], error: null };
    };
    const r = await outil("lire_brouillon", { brouillon: "r-12", boite: "partnerships" });
    expect(r.erreur).toBe(false);
    expect(r.texte).toMatch(/carte « Nova » est marquée envoyée depuis le 1er janvier à 14:02/);
  });
  it("un brouillon dans l'autre boîte est relu, avec sa vraie boîte ; sans trace, une erreur claire", async () => {
    gmail["talent/r1"] = { message: { id: "m1", threadId: "f1", payload: corps("Bonjour Julie") } };
    const r = await outil("lire_brouillon", { brouillon: "r1", boite: "partnerships" });
    expect(r.texte).toMatch(/PAS ENVOYÉ[\s\S]*Boîte : talent@[\s\S]*Bonjour Julie/);
    const s = await outil("lire_brouillon", { brouillon: "r2", boite: "partnerships" });
    expect([s.erreur, /aucune boîte.*in:sent/.test(s.texte)]).toEqual([true, true]);
  });
});

describe("le nom d'un créateur", () => {
  const ROSTER = ["Léa Martin", "Cléa Dubois", "Zoé Petit"];
  /** Comme la base : « ilike » ignore la casse, pas les accents. */
  const roster = (a: [string, any[]][]) => {
    const motif = a.find(([k]) => k === "ilike")?.[1][1] as string | undefined;
    const m = (n: string) => motif === undefined || (motif.startsWith("%") ? n.toLowerCase().includes(motif.slice(1, -1).toLowerCase()) : n.toLowerCase() === motif.toLowerCase());
    return { data: ROSTER.filter(m).map((name) => ({ name })), error: null };
  };
  const qui = async (createur: string) => {
    let lu = "";
    base.creators = roster;
    base.collabs = (a) => { lu = a.find(([k]) => k === "ilike")![1][1]; return { data: [], error: null }; };
    const r = await outil("prix_conseille", { createur, format: "reel" });
    return r.erreur ? r.texte : lu;
  };
  it("un prénom contenu dans un autre, ou écrit sans accent, est trouvé quand même", async () => {
    expect(await qui("Léa")).toBe("%Léa Martin%"); // aussi dans « Cléa »
    expect(await qui("lea")).toBe("%Léa Martin%");
    expect(await qui("zoe petit")).toBe("%Zoé Petit%");
    expect(await qui("Dub")).toBe("%Cléa Dubois%"); // un morceau qui n'est que dans un nom : comme avant
  });
  it("il ne devine jamais : plusieurs noms, ou aucun, c'est dit", async () => {
    expect(await qui("éa")).toMatch(/Plusieurs créateurs correspondent à « éa » : Léa Martin, Cléa Dubois\. Précise/);
    expect(await qui("Inès")).toMatch(/Aucun créateur du roster ne correspond à « Inès »/);
  });
  it("une lecture ratée n'est jamais « aucun créateur »", async () => {
    base.creators = (a) => (a.find(([k]) => k === "ilike")![1][1].startsWith("%") ? { data: null, error: { message: "délai" } } : { data: [], error: null });
    const r = await outil("prix_conseille", { createur: "Léa", format: "reel" });
    expect(r.texte).toMatch(/Lecture du roster impossible : délai/);
    // Les deux recherches par nom répondent « rien », la liste entière ne répond pas.
    base.creators = (a) => (a.some(([k]) => k === "ilike") ? { data: [], error: null } : { data: null, error: { message: "délai" } });
    expect((await outil("prix_conseille", { createur: "Lea", format: "reel" })).texte).toMatch(/Lecture du roster impossible : délai/);
  });
});

describe("une proposition déjà traitée", () => {
  const ID = "0e13857f-0000-4000-8000-000000000001";
  const ecarter = async (carte: L | null, statut: string) => {
    base.actions = (a) => (a.some(([k]) => k === "update") ? { data: [], error: null } : a.some(([k]) => k === "maybeSingle") ? { data: carte, error: null } : { data: [{ id: ID }], error: null });
    return await outil("ecarter_proposition", { proposition: ID, statut, raison: "doublon" });
  };
  const carte = (statut: string) => ({ statut, type: "brouillon_mail", cible: "Nova", traite_le: "2027-01-01T13:02:00Z" });
  it("le bon état n'est pas une erreur ; une carte déjà partie est dite, avec son heure", async () => {
    expect(await ecarter(carte("ecarte"), "ecarte")).toMatchObject({ erreur: false, texte: expect.stringMatching(/déjà écartée : brouillon_mail · Nova, le 1er janvier à 14:02/) });
    expect(await ecarter(carte("envoye"), "envoye")).toMatchObject({ erreur: false });
    expect(await ecarter(carte("envoye"), "ecarte")).toMatchObject({ erreur: true, texte: expect.stringMatching(/déjà partie \(brouillon_mail · Nova, le 1er janvier à 14:02\)/) });
    expect(await ecarter(carte("ecarte"), "envoye")).toMatchObject({ erreur: true, texte: expect.stringMatching(/a été écartée .* rien n'est parti/) });
    expect(await ecarter(null, "ecarte")).toMatchObject({ erreur: true, texte: expect.stringMatching(/introuvable : a_valider/) });
  });
});
