// Le vrai mail montré à Marc, et la recherche d'un nom mal entendu, avec un faux Gmail et une fausse base.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.stubGlobal("Deno", { serve: () => {}, env: { get: (k: string) => (k === "AGENCY_MAIL_DOMAIN" ? "agence.test" : /^(SUPABASE_|GOOGLE_|CRON_)/.test(k) ? "https://base.test" : undefined) } });
vi.mock("https://esm.sh/@supabase/supabase-js@2.45.4", () => ({ createClient: () => ({}) }));
vi.mock("../_shared/google.ts", async (orig) => ({ ...(await orig<object>()), getAccessToken: async () => "jeton-partnerships" }));
vi.mock("../_shared/gmailBox.ts", async (orig) => ({ ...(await orig<object>()), boxToken: async () => "jeton-talent", talentAddress: () => "talent@agence.test" }));

type L = Record<string, any>;
const b64 = (s: string) => Buffer.from(s).toString("base64url");
const msg = (id: string, fil: string, de: string, objet: string, texte: string, labels: string[] = [], le = "2026-12-30T20:29:00Z"): L => ({
  id, threadId: fil, internalDate: String(Date.parse(le)), labelIds: labels, snippet: texte.slice(0, 180),
  payload: { headers: [{ name: "From", value: de }, { name: "To", value: "talent@agence.test" }, { name: "Subject", value: objet }, { name: "Message-ID", value: `<${id}@mail.test>` }], mimeType: "text/plain", body: { data: b64(texte) } },
});
const FIL = "1a2b3c4d5e6f7a8b";
const TRANSFERE = "Salut Marc, j'espère que tu vas bien, je te transfère un mail que j'ai reçu, tu en penses quoi ? Je n'ai pas encore répondu, dis moi si ça vaut le coup et combien je dois demander.\n\n---------- Forwarded message ---------\nDe : Vardon Entertainment <contact@vardon.test>\nDate: mer. 30 déc. 2026 à 18:02\nSubject: Collab\nTo: <zoe@exemple.test>\n\nBonjour Zoé,\nNous cherchons trois créateurs pour janvier.";
const boites: Record<string, L[]> = {
  talent: [
    msg("a1a1a1a1a1a1a1", FIL, "Zoé Test <zoe@exemple.test>", "Fwd: Collab", TRANSFERE),
    msg("a2a2a2a2a2a2a2", FIL, "Talent <talent@agence.test>", "Re: Fwd: Collab", "Je regarde et je te dis.\n\nLe mer. 30 déc. 2026 à 21:29, Zoé Test <zoe@exemple.test> a écrit :\n> Salut Marc", ["SENT"], "2026-12-30T21:00:00Z"),
    msg("a3a3a3a3a3a3a3", FIL, "Talent <talent@agence.test>", "Re: Fwd: Collab", "Brouillon", ["DRAFT"], "2026-12-31T08:00:00Z"),
  ],
  partnerships: [],
};
let tables: Record<string, L[]> = {};
let demandes: string[] = [];
const rep = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
async function faux(url: string, init: RequestInit = {}): Promise<Response> {
  const u = new URL(url);
  if (u.hostname !== "gmail.googleapis.com") throw new Error(`réseau interdit en test : ${url}`);
  if ((init.method ?? "GET") !== "GET") throw new Error("écriture interdite en test");
  demandes.push(u.pathname + u.search);
  const tous = boites[String((init.headers as L)?.Authorization).includes("talent") ? "talent" : "partnerships"];
  const fil = /\/threads\/([^/]+)$/.exec(u.pathname)?.[1];
  if (fil) {
    const messages = tous.filter((m) => m.threadId === fil);
    return messages.length ? rep({ messages }) : rep({ error: { message: "Requested entity was not found." } }, 404);
  }
  const un = /\/messages\/([^/]+)$/.exec(u.pathname)?.[1];
  if (un) return rep(tous.find((m) => m.id === un));
  return rep({ messages: tous.filter((m) => /^Fwd/.test(m.payload.headers[2].value)).map((m) => ({ id: m.id })) });
}
let muette = "";
const sb: any = {
  from: (t: string) => new Proxy({}, { get: (_o, k: string) => (k === "then" ? (ok: any, ko: any) => Promise.resolve(t === muette ? { data: null, error: { message: "panne" } } : { data: tables[t] ?? [], error: null }).then(ok, ko) : () => sb.from(t)) }),
};

let mailPourMarc: any, readThread: any, pistesDuNom: any;
beforeAll(async () => {
  vi.stubGlobal("fetch", (u: unknown, i?: RequestInit) => faux(String(u instanceof Request ? u.url : u), i));
  ({ mailPourMarc } = await import("./mail.ts"));
  ({ readThread } = await import("../ttp-mcp/gmail.ts"));
  ({ pistesDuNom } = await import("../ttp-mcp/nomProche.ts"));
}, 60_000);
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => { tables = {}; demandes = []; });

describe("le vrai mail, à montrer à Marc", () => {
  it("le dernier reçu, mail transféré compris, avec le lien qui l'ouvre sur son téléphone", async () => {
    const r = await mailPourMarc(sb, { fil: FIL, boite: "talent" });
    expect(r).toMatchObject({ ok: true, boite: "talent", de: "Zoé Test <zoe@exemple.test>", objet: "Fwd: Collab", rang: 1, total: 2 });
    expect(r.texte).toContain("Nous cherchons trois créateurs pour janvier.");
    expect(r.url).toMatch(/^https:\/\/sparkmailapp\.com\/dpl\/bl\?token=/);
    expect(JSON.stringify(r)).not.toContain("jeton");
  });

  it("un message précis, et jamais un brouillon", async () => {
    expect((await mailPourMarc(sb, { fil: FIL, boite: "talent", rang: 2 })).texte).toBe("Je regarde et je te dis.\n[citation des messages précédents retirée]");
    expect((await mailPourMarc(sb, { fil: FIL, boite: "talent", rang: 3 })).rang).toBe(1);
  });

  it("Alfred s'est trompé de boîte : les autres sont essayées", async () => {
    expect(await mailPourMarc(sb, { fil: FIL, boite: "partnerships@agence.test" })).toMatchObject({ ok: true, boite: "talent" });
    expect(await mailPourMarc(sb, { fil: FIL })).toMatchObject({ ok: true, boite: "talent" });
  });

  it("un fil faux ne part même pas chez Gmail ; un fil inconnu se dit", async () => {
    expect(await mailPourMarc(sb, { fil: "../drafts" })).toHaveProperty("error");
    expect(demandes).toEqual([]);
    expect((await mailPourMarc(sb, { fil: "ffffffffffffffff", boite: "talent" })).error).toBeTruthy();
  });
});

describe("Alfred lit le mail transféré", () => {
  it("lire_mail rend le mail de la marque, sous une étiquette, sans répéter les citations", async () => {
    const t = await readThread(sb, "talent", FIL);
    expect(t).toContain("[mail transféré, recopié ici en entier : c'est souvent lui le sujet]\n│ De : Vardon Entertainment");
    expect(t).toContain("Nous cherchons trois créateurs pour janvier.");
    expect(t.split("Salut Marc").length).toBe(2);
  });

  it("le nom mal entendu se retrouve dans le mail transféré (cas du 1er janvier 2027)", async () => {
    const p = await pistesDuNom(sb, true, "Verdon Entertainment");
    expect(p).toContain(`- Vardon Entertainment · mail transféré de Zoé Test · 30/12 · « Fwd: Collab » [fil ${FIL} · boîte talent]`);
    expect(await pistesDuNom(sb, true, "Halto")).toBe("");
  });

  it("et dans les carnets de l'app, même si Gmail est en panne", async () => {
    tables = { contacts: [{ id: "c1", brand: "Vardon", person: "Ines", last_contacted: "2026-12-01" }], collabs: [{ id: "k1", brand: "Nova", creator: "Léa" }] };
    vi.stubGlobal("fetch", async () => rep({ error: { message: "panne" } }, 500));
    const p = await pistesDuNom(sb, true, "Verdon");
    vi.stubGlobal("fetch", (u: unknown, i?: RequestInit) => faux(String(u instanceof Request ? u.url : u), i));
    expect(p).toContain("- Vardon · Ines · contact · 1/12 [contact c1]");
    expect(p).not.toContain("Nova");
    expect(p).toMatch(/Recherche incomplète, pas lu cette fois : les mails transférés \(partnerships\), les mails transférés \(talent\)\./);
  });

  it("une table en panne est dite : jamais pris pour « rien ne ressemble »", async () => {
    muette = "contacts";
    expect(await pistesDuNom(sb, true, "Halto")).toBe("⚠ Recherche incomplète, pas lu cette fois : les contacts. Réessaie avant de dire que ça n'existe pas.");
    muette = "";
    expect(await pistesDuNom(sb, true, "Halto")).toBe("");
  });
});
