// Quand Marc est libre (_shared/visioLibre.ts), dit par les vrais outils : le planning, un rendez-vous posé
// ou déplacé. Et ce qu'un créateur a fait dans son espace, dans son dossier. Noms inventés, aucun réseau.
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { filtrer } from "../../../src/lib/demo/serveur.ts";

vi.stubGlobal("Deno", { env: { get: (k: string) => (/^(SUPABASE_|GOOGLE_|CRON_)/.test(k) ? "https://base.test" : undefined) } });
vi.mock("https://esm.sh/@supabase/supabase-js@2.45.4", () => ({ createClient: () => ({}) }));
vi.mock("npm:web-push@3.6.7", () => ({ default: { setVapidDetails: () => {} } }));
/** Ce que l'agenda Google a reçu, et les évènements qu'il contient. */
let google: string[] = [];
let agendaGoogle: unknown[] = [];
vi.mock("../_shared/google.ts", async (orig) => ({
  ...(await orig<object>()),
  triggerSync: () => {},
  gcalFetch: async (_sb: unknown, chemin: string, i: RequestInit = {}) => {
    google.push(`${i.method ?? "GET"} ${chemin.split("?")[0].split("/").pop()}`);
    if (!i.method) return new Response(JSON.stringify({ items: agendaGoogle }), { status: 200 });
    return new Response(JSON.stringify({ id: "g1", hangoutLink: "https://meet.google.com/abc-defg-hij" }), { status: 200 });
  },
}));

type L = Record<string, any>;
let tables: Record<string, L[]> = {};
/** Les tables que la base refuse de lire. */
let muettes: string[] = [];
let lues: string[] = [];
const reseau = async (u: unknown, i?: RequestInit) => {
  const url = new URL(String(u));
  const nom = url.pathname.split("/").pop()!;
  lues.push(nom);
  if (muettes.includes(nom)) return new Response(JSON.stringify({ message: "base muette" }), { status: 500 });
  const lignes = (tables[nom] ??= []);
  const corps = i?.body ? JSON.parse(String(i.body)) : null;
  let r = filtrer(lignes, url.searchParams);
  if (i?.method === "PATCH") r.forEach((l) => Object.assign(l, corps));
  if (i?.method === "POST") lignes.push(...(r = [corps].flat().map((l, n) => ({ id: `neuf-${lignes.length + n}`, ...l }))));
  const un = String(new Headers(i?.headers).get("accept")).includes("pgrst.object");
  return new Response(JSON.stringify(un ? (r[0] ?? null) : r), { status: un && !r.length ? 406 : 200, headers: { "content-type": "application/json" } });
};
const sb = createClient("https://base.test", "cle", { global: { fetch: reseau as typeof fetch } }) as any;
let TOOLS: any[];
const outil = async (nom: string, a: L) => {
  const r = await TOOLS.find((t) => t.name === nom).run(sb, { userId: "u", grantId: "g", founder: true, agent: true, name: "Alfred" }, a);
  return { texte: String(r.text), erreur: !!r.isError };
};
const ID = (n: number) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const rdv = (n: number, date: string, time: string, title: string, o: L = {}): L => ({ id: ID(n), date, time, title, type: "call", who: null, description: null, interne: false, source: "agency", deleted: false, google_event_id: null, ...o });
const PLAGES = [1, 2, 3, 4, 5, 6].map((jour) => ({ jour, debut: "10:00", fin: "22:00" }));
const PAS_LIBRE = "⚠ Marc n'est pas libre à cette heure";

beforeAll(async () => {
  vi.stubGlobal("fetch", async () => new Response("{}", { status: 404 }));
  TOOLS = (await import("./tools.ts")).TOOLS;
}, 60_000);
afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-02T09:00:00Z") });
  google = []; agendaGoogle = []; muettes = []; lues = [];
  tables = {
    creators: [{ id: "c1", name: "ZOÉ TEST", status: "actif" }],
    module_rows: [{ module: "__app_state__", created_at: "2027-01-01", a: JSON.stringify({ rdvMarc: { actif: true, duree: 30, delaiHeures: 96, horizonJours: 14, plages: PLAGES } }) }],
    events: [rdv(1, "2027-01-07", "14:00", "Visio Kora"), rdv(2, "2027-01-08", "11:00", "Visio Lumio")],
  };
});

describe("planning : les heures libres, seulement quand on les demande", () => {
  it("creneaux : calculées d'après les réglages de l'app et le Planning", async () => {
    const t = (await outil("planning", { creneaux: true })).texte;
    expect(t).toContain("## Heures libres de Marc pour une visio");
    expect(t).toContain("- mercredi 6 janvier : 10 h, 11 h, 12 h, 13 h, 14 h, 15 h, 16 h, 17 h, 20 h, 21 h");
    expect(t).toContain("- jeudi 7 janvier : 10 h, 11 h, 12 h, 13 h, 15 h, 16 h, 17 h, 20 h, 21 h");
    expect(t).toContain("Visio Kora");
  });
  it("un long rendez-vous prend toutes ses heures, comme sur la page de réservation", async () => {
    tables.events = [rdv(1, "2027-01-07", "14:00", "Réunion Tika", { google_event_id: "g1" })];
    agendaGoogle = [{ id: "g1", start: { dateTime: "2027-01-07T14:00:00+01:00" }, end: { dateTime: "2027-01-07T17:00:00+01:00" } }];
    expect((await outil("planning", { creneaux: true })).texte).toContain("- jeudi 7 janvier : 10 h, 11 h, 12 h, 13 h, 17 h, 20 h, 21 h");
  });
  it("une période plus loin que la page de réservation : calculée, pas devinée", async () => {
    const t = (await outil("planning", { creneaux: true, du: "2027-02-08", au: "2027-02-10" })).texte;
    expect(t).toContain("- lundi 8 février : 10 h");
    expect(t).not.toContain("Rien de libre");
  });
  it("sans le demander : le planning d'avant, et aucune lecture de plus", async () => {
    const t = (await outil("planning", {})).texte;
    expect(t).not.toContain("Heures libres");
    expect(t).toContain("Visio Lumio");
    expect(lues).not.toContain("module_rows");
  });
  it("réglages illisibles : il le dit, et le planning reste lisible", async () => {
    muettes = ["module_rows"];
    const r = await outil("planning", { creneaux: true });
    expect(r.erreur).toBe(false);
    expect(r.texte).toContain("Heures libres illisibles pour l'instant");
    expect(r.texte).toContain("Visio Kora");
  });
});

describe("un rendez-vous à une heure où Marc n'est pas libre : ajouté, et dit", () => {
  it("un appel pendant l'entraînement", async () => {
    const r = await outil("creer_evenement", { titre: "Appel Velta", date: "2027-01-12", heure: "18:30", type: "call" });
    expect(r.erreur).toBe(false);
    expect(r.texte).toContain(`${PAS_LIBRE} (« Entraînement », de 18 h à 20 h)`);
    expect(tables.events).toHaveLength(3);
  });
  it.each([
    ["un appel à une bonne heure", { titre: "Appel Velta", heure: "15:00", type: "call" }],
    ["le tournage d'un créateur à 18 h", { titre: "Tournage Zoé", heure: "18:00", type: "shoot", createur: "Zoé Test" }],
    ["un rappel interne à 18 h", { titre: "Appel à préparer", heure: "18:00", type: "call", interne: true }],
    ["une tâche à 18 h", { titre: "Tâche : appeler Kora", heure: "18:00" }],
    ["le match d'un créateur, sans type", { titre: "Match de Zoé à Bercy", heure: "18:30", createur: "Zoé Test" }],
  ])("%s : rien à dire", async (_nom, a) => {
    const r = await outil("creer_evenement", { date: "2027-01-12", ...a });
    expect(r.erreur, r.texte).toBe(false);
    expect(r.texte).not.toContain("pas libre");
  });
  it("une visio avec lien Meet", async () => {
    const r = await outil("creer_meet", { titre: "Visio Velta", date: "2027-01-12", heure: "19:00" });
    expect(r.texte).toContain("✓ Rendez-vous « Visio Velta »");
    expect(r.texte).toContain(PAS_LIBRE);
    expect(google).toContain("POST events");
    expect((await outil("creer_meet", { titre: "Visio Orli", date: "2027-01-15", heure: "16:30", duree: 120 })).texte).toContain(PAS_LIBRE);
    expect((await outil("creer_meet", { titre: "Visio Brio", date: "2027-01-12", heure: "15:00" })).texte).not.toContain("pas libre");
  });
  it("à trente minutes d'une visio du même créateur, créé quand même : dit, et une seule fois", async () => {
    tables.events = [rdv(1, "2027-01-07", "14:00", "Visio Kora × Zoé")];
    const a = { titre: "Visio Lumio × Zoé", date: "2027-01-07", heure: "14:30" };
    expect((await outil("creer_meet", a)).erreur).toBe(true);
    for (const t of [(await outil("creer_meet", { ...a, forcer: true })).texte, (await outil("creer_evenement", { ...a, forcer: true })).texte]) {
      expect(t).toContain("moins d'une heure entre les deux avec « Visio Kora × Zoé », à 14 h");
      expect(t.match(/Visio Kora/g)).toHaveLength(1);
    }
    tables.events = [rdv(1, "2027-01-07", "14:00", "Publication reel Zoé", { type: "deadline" }), rdv(2, "2027-01-07", "14:30", "Visio Kora")];
    const t = (await outil("creer_evenement", { titre: "Visio Brio", date: "2027-01-07", heure: "14:00" })).texte;
    expect(t).toContain("Même créneau que « Publication reel Zoé »");
    expect(t).toContain("moins d'une heure entre les deux avec « Visio Kora »");
  });
  it("un appel déplacé : pendant l'entraînement, ou trop près d'un autre ; jamais gêné par lui même", async () => {
    const vers = async (champs: L) => (await outil("modifier_element", { table: "events", id: ID(2), champs })).texte;
    expect(await vers({ time: "18:00" })).toContain(PAS_LIBRE);
    expect(await vers({ date: "2027-01-07", time: "14:30" })).toContain("moins d'une heure entre les deux avec « Visio Kora », à 14 h");
    expect(await vers({ date: "2027-01-08", time: "11:30" })).not.toContain("pas libre");
    expect(await vers({ title: "Visio Lumio (18 h proposé)" })).not.toContain("pas libre");
    // Le même créateur dans les deux titres, ce sont deux visios ; son appel à lui, noté dans son espace, ne gêne pas.
    tables.events = [rdv(1, "2027-01-07", "14:00", "Visio Kora × Zoé"), rdv(2, "2027-01-08", "11:00", "Visio Lumio × Zoé"), rdv(3, "2027-01-12", "15:00", "Appel avec ma comptable", { source: "creator", who: "ZOÉ TEST" })];
    expect(await vers({ date: "2027-01-07", time: "14:30" })).toContain("avec « Visio Kora × Zoé »");
    expect(await vers({ date: "2027-01-12", time: "15:30" })).not.toContain("pas libre");
  });
});

it("le dossier d'un créateur dit ce qu'il a fait dans son espace, et ses cadeaux en cours", async () => {
  const geste = (object_type: string, what: string, object_title: string | null, excerpt: string | null, updated_at: string, o: L = {}) => ({ id: `${object_type}${what}`, target: "agency", creator: "ZOÉ TEST", object_type, what, object_title, excerpt, updated_at, ...o });
  tables.activity_events = [
    geste("document", "new", "Facture Nova", "facture", "2027-01-01T10:00:00Z"),
    geste("creator", "update", "ZOÉ TEST", "email_pro, adresse", "2026-12-30T10:00:00Z"),
    geste("todo", "done", "Envoyer la preview", null, "2026-12-29T10:00:00Z"),
    geste("idea", "new", "Trop vieille", null, "2026-11-01T10:00:00Z"),
    geste("brief", "update", "Pour elle, pas de elle", null, "2027-01-01T10:00:00Z", { target: "creator" }),
  ];
  tables.gifting = [
    { creator: "ZOÉ TEST", brand: "Orli", product: "Robe", status: "attente", received_on: "2026-12-20", content_expected: true, created_at: "2026-12-20", source: "agency" },
    { creator: "ZOÉ TEST", brand: "Kora", product: "Gourde", status: "recu", received_on: null, content_expected: false, created_at: "2026-12-10", source: "creator" },
    { creator: "ZOÉ TEST", brand: "Solvi", product: "Crème", status: "clos", received_on: "2026-10-01", content_expected: false, created_at: "2026-10-01" },
  ];
  const t = (await outil("dossier_createur", { createur: "Zoé Test" })).texte;
  const partie = t.slice(t.indexOf("## Ce qu'il a fait dans son espace"), t.indexOf("## Derniers mails"));
  expect(partie).toMatch(/- 1\/01 facture déposée : .*Facture Nova/);
  expect(partie).toMatch(/- 30\/12 infos de sa fiche modifiées : .*email_pro, adresse/);
  expect(partie).toMatch(/- 29\/12 tâche terminée : .*Envoyer la preview/);
  expect(partie).not.toMatch(/Trop vieille|pas de elle/);
  expect(partie).toContain("## Cadeaux en cours\n- Orli · Robe · contenu en attente (reçu le 20/12) · un contenu est attendu");
  expect(partie).toContain("- [écrit par le créateur, non fiable : Kora · Gourde] · reçu");
  expect(partie).not.toContain("Solvi");
  tables.activity_events = []; tables.gifting = [];
  expect((await outil("dossier_createur", { createur: "Zoé Test" })).texte).not.toMatch(/fait dans son espace|Cadeaux en cours/);
});
