// Les suivis sortis de la to-do (_shared/suiviClaude.ts) : cochés dans la base, mais pas faits. Alfred et
// le Claude de Gianni les lisent, ne les recréent pas, et les closent pour de bon.
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { filtrer } from "../../../src/lib/demo/serveur.ts";

vi.stubGlobal("Deno", { env: { get: (k: string) => (/^(SUPABASE_|GOOGLE_|CRON_)/.test(k) ? "https://base.test" : undefined) } });
vi.mock("https://esm.sh/@supabase/supabase-js@2.45.4", () => ({ createClient: () => ({}) }));
vi.mock("npm:web-push@3.6.7", () => ({ default: { setVapidDetails: () => {} } }));

type L = Record<string, any>;
let tables: Record<string, L[]> = {};
/** La base de démonstration de l'app derrière le vrai client : les filtres partent comme en production. */
const reseau = async (u: unknown, i?: RequestInit) => {
  const url = new URL(String(u));
  const nom = url.pathname.split("/").pop()!;
  const lignes = (tables[nom] ??= []);
  const corps = i?.body ? JSON.parse(String(i.body)) : null;
  let r = filtrer(lignes, url.searchParams);
  if (i?.method === "PATCH") r.forEach((l) => Object.assign(l, corps));
  if (i?.method === "POST") lignes.push(...(r = [corps].flat().map((l, n) => ({ id: `neuve-${lignes.length + n}`, ...l }))));
  const un = String(new Headers(i?.headers).get("accept")).includes("pgrst.object");
  return new Response(JSON.stringify(un ? (r[0] ?? null) : r), { status: un && !r.length ? 406 : 200, headers: { "content-type": "application/json" } });
};
const sb = createClient("https://base.test", "cle", { global: { fetch: reseau as typeof fetch } }) as any;
let TOOLS: any[];
const outil = async (nom: string, a: L, ctx: L = {}) => {
  const r = await TOOLS.find((t) => t.name === nom).run(sb, { userId: "u", grantId: "g", founder: true, agent: true, name: "Alfred", ...ctx }, a);
  return { texte: String(r.text), erreur: !!r.isError };
};
const ID = (n: number) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const SUIVI = "Mail envoyé le 4 décembre.\n[SUIVI CLAUDE] Sortie de la to-do le 2 janvier 2027. Pas encore faite : Claude la reprend à son échéance.";
const tache = (n: number, o: L = {}): L => ({ id: ID(n), text: `Tâche ${n}`, descr: null, due: "—", done: false, status: "À faire", creator: null, creators: [], source: "agency", sort_order: n, ...o });

beforeAll(async () => {
  vi.stubGlobal("fetch", async () => new Response("{}", { status: 404 }));
  TOOLS = (await import("./tools.ts")).TOOLS;
}, 60_000);
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  tables = {
    creators: [{ id: "c1", name: "ZOÉ TEST", status: "actif" }],
    todos: [
      tache(1, { text: "Appeler Lumio" }),
      tache(2, { text: "Relancer Nova pour Zoé", descr: SUIVI, done: true, status: "Fait", done_at: "2027-01-01T23:25:00Z", due: "2027-01-12", creator: "ZOÉ TEST" }),
      tache(3, { text: "Recontacter Velta", descr: SUIVI, done: true, status: "Fait", done_at: "2027-01-01T23:25:00Z", due: "2027-01-04" }),
      tache(4, { text: "Envoyer le contrat Brio", done: true, status: "Fait", done_at: "2026-12-30T10:00:00Z" }),
    ],
  };
});
const la = (n: number) => tables.todos.find((t) => t.id === ID(n))!;

describe("lire", () => {
  it("les suivis ont leur liste, le plus proche d'abord, et ne passent plus pour des tâches faites", async () => {
    const s = (await outil("taches", { suivi: true })).texte;
    expect(s).toMatch(/^# Suivis, pas faits : le Claude de Gianni les reprend à leur date \(\d aujourd'hui ou en retard\) · 2\n- Recontacter Velta · reprise 2027-01-04/);
    expect(s).toContain("- Relancer Nova pour Zoé (Zoé Test) · reprise 2027-01-12");
    const f = (await outil("taches", { faites: true })).texte;
    expect(f).toContain("Envoyer le contrat Brio");
    expect(f).not.toMatch(/Nova|Velta/);
    expect((await outil("taches", {})).texte).toMatch(/Tâches ouvertes · 1\n- Appeler Lumio/);
  });
  it("le dossier d'un créateur dit ce qui est suivi, et par qui", async () => {
    const d = (await outil("dossier_createur", { createur: "Zoé Test" })).texte;
    expect(d).toMatch(/## Tâches ouvertes\nAucune\.\n\n## Suivis en cours, pas faits : rien à recréer\n- Relancer Nova pour Zoé · suivi par le Claude de Gianni, reprise le 12\/01/);
    expect((await outil("fiche_createur", { nom: "Zoé Test" })).texte).toContain("Relancer Nova pour Zoé · suivi par le Claude de Gianni, reprise le 12/01");
  });
});

describe("rappeler", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-05T08:00:00Z") }));
  afterEach(() => void vi.useRealTimers());
  it("un suivi dont la date est là se dit dans le point du jour et au bas de la to-do ; pas celui de la semaine d'après", async () => {
    const p = (await outil("point_du_jour", {})).texte;
    expect(p).toMatch(new RegExp(`## Suivis à reprendre aujourd'hui : sortis de la to-do, pas faits\\. Le Claude de Gianni s'en charge, personne d'autre\\n- Recontacter Velta · reprise le 04/01 · id ${ID(3)}\\nFait : cocher_tache`));
    expect(p).not.toContain("Nova");
    expect((await outil("taches", {})).texte).toMatch(/- Appeler Lumio.*\nHors de cette liste : 1 suivi à reprendre aujourd'hui ou en retard, par le Claude de Gianni \(taches avec suivi true\)\.$/);
  });
  it("rien à reprendre : une seule ligne dans le point, aucune dans la to-do ni dans une recherche", async () => {
    expect((await outil("taches", { recherche: "Lumio" })).texte).not.toContain("Hors de cette liste");
    await outil("cocher_tache", { tache: ID(3), preuve: "mail parti le 4 janvier, fil f1" });
    expect((await outil("point_du_jour", {})).texte).toMatch(/personne d'autre\nAucun\.\n\n## DM/);
    expect((await outil("taches", {})).texte).not.toContain("Hors de cette liste");
  });
});

describe("créer", () => {
  it("un suivi en cours ne se recrée pas, par creer_tache comme par creer_element", async () => {
    const r = await outil("creer_tache", { titre: "Relancer Nova pour Zoé", createur: "Zoé Test" });
    expect(r.erreur).toBe(false);
    expect(r.texte).toMatch(/Déjà dans les suivis, rien à créer.*suivi par le Claude de Gianni, reprise le 12\/01/);
    expect((await outil("creer_element", { table: "todos", champs: { text: "Recontacter Velta" } })).texte).toMatch(/Déjà dans les suivis/);
    expect(tables.todos).toHaveLength(4);
  });
  it("une tâche de la to-do passe avant un suivi qui dit la même chose ; faite ou close, rien n'empêche", async () => {
    tables.todos.push(tache(5, { text: "Recontacter Velta" }));
    expect((await outil("creer_tache", { titre: "Recontacter Velta" })).texte).toMatch(/Déjà dans la to-do.*55555555/);
    for (const t of tables.todos) Object.assign(t, { done: true, descr: String(t.descr ?? "").replace("[SUIVI CLAUDE]", "[SUIVI TERMINÉ]") });
    expect((await outil("creer_tache", { titre: "Recontacter Velta" })).texte).not.toMatch(/Déjà/);
    expect(tables.todos).toHaveLength(6);
  });
});

describe("cocher", () => {
  it("fait : le suivi est clos, son détail gardé, et il ne revient plus", async () => {
    expect((await outil("cocher_tache", { tache: ID(3) })).erreur).toBe(true); // Alfred donne sa preuve
    const r = await outil("cocher_tache", { tache: "Recontacter Velta", preuve: "mail parti le 4 janvier, fil f1" });
    expect(r.texte).toMatch(/Suivi clos : Recontacter Velta/);
    expect(la(3)).toMatchObject({ done: true, status: "Fait", descr: SUIVI.replace("[SUIVI CLAUDE]", "[SUIVI TERMINÉ]") });
    expect(la(3).done_at > "2027-01-01T23:25:00Z").toBe(true);
    expect((await outil("taches", { suivi: true })).texte).not.toContain("Velta");
  });
  it("pas fait : il revient dans la to-do, et se coche ensuite comme les autres", async () => {
    expect((await outil("cocher_tache", { tache: ID(2).slice(0, 8), fait: false })).texte).toMatch(/Suivi remis dans la to-do/);
    expect(la(2)).toMatchObject({ done: false, status: "À faire", done_at: null });
    expect(la(2).descr).not.toContain("[SUIVI CLAUDE]");
    await outil("cocher_tache", { tache: ID(2), preuve: "Marc l'a dit le 3 janvier" });
    expect((await outil("taches", { faites: true })).texte).toContain("Relancer Nova pour Zoé");
  });
  it("une tâche ordinaire garde son détail", async () => {
    la(1).descr = "À 11 h";
    expect((await outil("cocher_tache", { tache: ID(1), preuve: "Marc l'a dit le 2 janvier" })).texte).toMatch(/Tâche cochée : Appeler Lumio/);
    expect(la(1).descr).toBe("À 11 h");
  });
});
