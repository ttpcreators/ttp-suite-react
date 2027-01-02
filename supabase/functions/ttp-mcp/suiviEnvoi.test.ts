// @isole
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mailHtml } from "../_shared/mcpAdmin.ts";
import { construireRaw } from "../_shared/piecesJointes.ts";
import { binaireVersBrut, brutVersBinaire } from "../_shared/suiviLiens.ts";

/* Un envoi complet avec un faux Gmail et une fausse base : ce qui part vraiment, et ce qui se passe quand ça casse. */
vi.stubGlobal("Deno", { env: { get: () => undefined } });
vi.mock("../_shared/gmailBox.ts", () => ({ boxToken: async () => "jeton", talentAddress: () => "talent@ttpcreators.pro" }));
vi.mock("../_shared/google.ts", () => ({ getAccessToken: async () => "jeton" }));
vi.mock("../_shared/creatorBox.ts", () => ({ connectedCreatorBox: async () => null, creatorBoxToken: async () => "jeton", isCreatorBox: (b: string) => b.includes("@"), listCreatorBoxes: async () => [], normEmail: () => "" }));
const { sendDraft, sendMail } = await import("./gmail.ts");
const { SUIVI_TOOLS } = await import("./suivi.ts");

const C = "3fa9c1d27b60";
const utf8 = (s: string) => String.fromCharCode(...new TextEncoder().encode(s));
const b64 = (s: string) => btoa(utf8(s));
const TEXTE = "Bonjour la team Halto,\n\nhttps://ttpcreators.pro/mediakit/lina-test/\n\nhttps://ttpcreators.pro/mediakit/agence/\n\nBelle journée !";
const brouillon = (texte = TEXTE) => binaireVersBrut(utf8(construireRaw(["To: contact@halto.example", "Bcc: lina@example.com", "Subject: Lina et Halto", "X-TTP-Source: claude", "MIME-Version: 1.0"], { texte, html: mailHtml(texte) }, [], b64, () => "lim")));

let appels: { url: string; corps: Record<string, unknown> }[] = [];
let rpc: [string, unknown][] = [];
let etat: { raw: string; idRaw: string; envoi: (number | "panne")[]; code: unknown; erreurCode: unknown; lent: boolean; to: string; noteRatee: number };
const sb = {
  from: () => ({ select: () => ({ limit: async () => ({ data: [{ email: "lina@example.com", email_pro: null }], error: null }) }) }),
  rpc: (nom: string, a: unknown) => {
    rpc.push([nom, a]);
    if (nom === "suivi_code" && etat.lent) return new Promise(() => {});
    return Promise.resolve(nom === "suivi_code" ? { data: etat.code, error: etat.erreurCode } : { data: null, error: etat.noteRatee-- > 0 ? { code: "57014" } : null });
  },
} as never;
beforeEach(() => {
  vi.useRealTimers();
  appels = []; rpc = [];
  etat = { raw: brouillon(), idRaw: "m1", envoi: [200], code: C, erreurCode: null, lent: false, to: "contact@halto.example", noteRatee: 0 };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const u = String(url);
    const rep = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
    if (u.includes("format=raw")) return rep({ id: "d1", message: { id: etat.idRaw, raw: etat.raw } });
    if (u.includes("format=metadata")) return rep({ id: "d1", message: { id: "m1", threadId: "t1", payload: { headers: [{ name: "To", value: etat.to }, { name: "Subject", value: "Lina et Halto" }, { name: "X-TTP-Source", value: "claude" }] } } });
    appels.push({ url: u, corps: JSON.parse(String(init?.body ?? "{}")) });
    const s = etat.envoi.shift() ?? 200;
    if (s === "panne") throw new TypeError("réseau");
    return s === 200 ? rep({ id: "parti", threadId: "t1" }) : rep({ error: { message: "non" } }, s);
  });
});
const message = (i = 0) => appels[i].corps.message as { raw: string; threadId?: string } | undefined;

describe("un brouillon part", () => {
  it("avec le code du destinataire, dans son fil, et l'envoi est noté", async () => {
    const r = await sendDraft(sb, "partnerships" as never, "d1");
    expect(r).toMatchObject({ to: "contact@halto.example", id: "parti", threadId: "t1" });
    expect(appels).toHaveLength(1);
    expect(appels[0].corps.id).toBe("d1");
    expect(message()!.threadId).toBe("t1");
    const s = brutVersBinaire(message()!.raw);
    expect(s).toContain("Bcc: lina@example.com");
    expect(s).toContain("X-TTP-Source: claude");
    expect(rpc).toEqual([["suivi_code", { p_email: "contact@halto.example" }], ["suivi_envoi", { p_code: C, p_pages: ["mediakit/lina-test", "mediakit/agence"] }]]);
  });
  it.each([
    ["sans lien suivi", () => { etat.raw = brouillon("Bonjour, merci !"); }, 0],
    ["SQL pas encore lancé", () => { etat.code = null; etat.erreurCode = { code: "PGRST202" }; }, 1],
    ["la personne a refusé", () => { etat.code = null; }, 1],
    ["un créateur du roster", () => { etat.to = "Lina@example.com"; }, 0],
    ["l'équipe", () => { etat.to = "marc@ttpcreators.pro"; }, 0],
    ["le brouillon a changé entre-temps", () => { etat.idRaw = "m2"; }, 0],
    ["un mail illisible", () => { etat.raw = "%%%"; }, 0],
  ])("tel quel : %s", async (_n, regler, rpcs) => {
    regler();
    await sendDraft(sb, "partnerships" as never, "d1");
    expect(appels.map((a) => a.corps)).toEqual([{ id: "d1" }]);
    expect(rpc).toHaveLength(rpcs);
  });
  it("base muette : le mail part quand même", async () => {
    vi.useFakeTimers();
    etat.lent = true;
    const p = sendDraft(sb, "partnerships" as never, "d1");
    await vi.advanceTimersByTimeAsync(5000);
    await p;
    expect(appels.map((a) => a.corps)).toEqual([{ id: "d1" }]);
  });
  it("Gmail refuse le mail réécrit : il repart tel quel, une seule fois, et rien n'est noté", async () => {
    etat.envoi = [400, 200];
    await sendDraft(sb, "partnerships" as never, "d1");
    expect(appels.map((a) => !!a.corps.message)).toEqual([true, false]);
    expect(rpc.map((x) => x[0])).toEqual(["suivi_code"]);
  });
  it("la base refuse de noter l'envoi : un deuxième essai, pour ne pas fausser le taux", async () => {
    etat.noteRatee = 1;
    await sendDraft(sb, "partnerships" as never, "d1");
    expect(rpc.map((x) => x[0])).toEqual(["suivi_code", "suivi_envoi", "suivi_envoi"]);
    expect(appels).toHaveLength(1);
  });
  it("une panne après l'envoi : jamais un deuxième mail", async () => {
    etat.envoi = ["panne", "panne", "panne", "panne"];
    await expect(sendDraft(sb, "partnerships" as never, "d1")).rejects.toThrow();
    expect(appels.every((a) => !!a.corps.message)).toBe(true);
  });
});

describe("un mail direct", () => {
  const m = { to: ["contact@halto.example"], cc: [], bcc: [], subject: "Lina", html: mailHtml(TEXTE) };
  const html = (raw: string) => new TextDecoder().decode(Uint8Array.from(atob(brutVersBinaire(raw).split("\r\n\r\n")[1].replace(/\s/g, "")), (c) => c.charCodeAt(0)));
  it("porte le code ; sans code, il ne change pas", async () => {
    await sendMail(sb, "partnerships" as never, m);
    expect(html(String(appels[0].corps.raw))).toContain(`/mediakit/agence/?c=${C}"`);
    etat.code = null;
    await sendMail(sb, "partnerships" as never, m);
    expect(html(String(appels[1].corps.raw))).toBe(m.html);
  });
});

describe("outil ouvertures_liens", () => {
  const l = (email: string, page: string, ouvertures: number, envois = 1) => ({ email, page, envois, ouvertures, premier_envoi: "2027-01-04T08:00:00Z", dernier_envoi: "2027-01-04T08:00:00Z", premiere: ouvertures ? "2027-01-05T08:00:00Z" : null, derniere: ouvertures ? "2027-01-06T08:00:00Z" : null });
  const bilan = {
    mails: 45, personnes: 40, ont_ouvert: 9, sous_7_jours: 6, pages: [{ page: "mediakit/agence", recues: 40, ouvertes: 5 }, { page: "mediakit/lina-test", recues: 12, ouvertes: 1 }],
    semaines: [{ lundi: "2027-01-04", personnes: 30, ont_ouvert: 8 }, { lundi: "2027-01-11", personnes: 10, ont_ouvert: 1 }],
    liste: [[l("a@halto.example", "mediakit/lina-test", 2), l("a@halto.example", "mediakit/agence", 0)], [l("b@nori.example", "mediakit/agence", 0)]],
    visites: { personnes: 1, fois: 2 }, visites_liste: [{ email: "a@halto.example", page: "mediakit/lina-test", fois: 2, derniere: "2027-01-06T08:00:00Z" }],
  };
  let demandes: Record<string, unknown>[] = [];
  const base = (data: unknown = bilan, error: unknown = null) => ({
    rpc: async (_n: string, a: Record<string, unknown>) => { demandes.push(a); return { data: error ? null : data, error }; },
    from: (t: string) => t === "public_mediakit" ? { select: () => ({ order: () => ({ limit: async () => ({ data: [{ name: "LINA TEST", mediakit: { slug: "linatest" } }, { name: "Léna Essai", mediakit: {} }, { name: "Zoé Un", mediakit: { slug: "zoe1" } }, { name: "Zoé Deux", mediakit: { slug: "zoe2" } }] }) }) }) } : ({ select: () => ({ or: () => ({ limit: async () => ({ data: [{ id: "1", email: "A@Halto.example", brand: "Halto", person: "Léa", tag: "Marque" }] }) }) }) }),
  }) as never;
  const lance = async (a: Record<string, unknown>, sb = base()) => { demandes = []; return (await SUIVI_TOOLS[0].run(sb, {} as never, a)).text; };
  it("rend les chiffres de la base tels quels, par semaine, par page et par personne", async () => {
    const t = await lance({ du: "2027-01-04", au: "2027-01-17" });
    expect(t).toContain("45 mail(s) à 40 personne(s). 9 ont ouvert, tout de suite ou plus tard : 23 % (6 dans les 7 jours : 15 %)");
    expect(t).toContain("semaine du 11 janv. 2027 : 1 sur 10 (10 %)");
    expect(t).toContain("Media kit Lina Test : 1 sur 12 (8,3 %)");
    expect(t).toContain("(2 sur 40)");
    expect(t).toContain("- a@halto.example · Halto · Léa · Marque [contact 1] : Media kit Lina Test OUVERT 2 fois");
    expect(demandes).toEqual([{ p_du: "2027-01-03T23:00:00.000Z", p_au: "2027-01-17T23:00:00.000Z", p_email: null, p_page: null, p_ouvert: null, p_limite: 60 }]);
  });
  it("filtres : page, personne (tout l'historique), ouvert ; rien d'étrange ne passe", async () => {
    await lance({ page: "Léna", ouvert: false });
    expect(demandes[0]).toMatchObject({ p_page: "mediakit/lena", p_ouvert: false });
    await lance({ page: "Lina" });
    expect(demandes[0].p_page).toBe("mediakit/linatest");
    expect(await lance({ page: "zoé" })).toContain("zoe1, zoe2");
    await lance({ page: "page de vente" });
    expect(demandes[0].p_page).toBe("proposition");
    await lance({ page: "a%_' or 1=1" });
    expect(demandes[0].p_page).toBe("mediakit/a-or-1-1");
    await lance({ email: " A@Halto.example " });
    expect(demandes[0].p_email).toBe("a@halto.example");
    expect(Date.parse(String(demandes[0].p_au)) - Date.parse(String(demandes[0].p_du))).toBeGreaterThan(395 * 86_400_000);
  });
  it("date fausse, rien d'envoyé, SQL absent : il le dit", async () => {
    expect(await lance({ du: "hier" })).toContain("AAAA-MM-JJ");
    expect(demandes).toEqual([]);
    expect(await lance({}, base({ ...bilan, personnes: 0, liste: [], visites: { personnes: 0, fois: 0 }, visites_liste: [] }))).toContain("Aucun lien suivi");
    expect(await lance({}, base(null, { message: "Could not find the function public.suivi_bilan" }))).toContain("pas encore en service");
  });
});
