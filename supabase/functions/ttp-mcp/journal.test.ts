// Ce qu'Alfred écrit doit arriver entier : 161 notes du journal sur 1 361 étaient vides, avec « ✓ Noté » pour
// réponse, parce que le texte était rangé sous un autre nom. Ici, l'appel passe par callTool, comme en vrai.
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { filtrer } from "../../../src/lib/demo/serveur.ts";

vi.stubGlobal("Deno", { env: { get: (k: string) => (/^(SUPABASE_|GOOGLE_|CRON_)/.test(k) ? "https://base.test" : undefined) } });
vi.mock("https://esm.sh/@supabase/supabase-js@2.45.4", () => ({ createClient: () => (globalThis as Record<string, unknown>).baseEssai }));
vi.mock("npm:web-push@3.6.7", () => ({ default: { setVapidDetails: () => {} } }));

type L = Record<string, any>;
let tables: Record<string, L[]> = {};
const reseau = async (u: unknown, i?: RequestInit) => {
  const url = new URL(String(u));
  const nom = url.pathname.split("/").pop()!;
  const lignes = (tables[nom] ??= []);
  const corps = i?.body ? JSON.parse(String(i.body)) : null;
  let r = filtrer(lignes, url.searchParams);
  if (i?.method === "POST") lignes.push(...(r = [corps].flat()));
  const un = String(new Headers(i?.headers).get("accept")).includes("pgrst.object");
  return new Response(i?.method === "HEAD" ? null : JSON.stringify(un ? (r[0] ?? null) : r), { status: un && !r.length ? 406 : 200, headers: { "content-type": "application/json", "content-range": `0-0/${r.length}` } });
};
const sb = createClient("https://base.test", "cle", { global: { fetch: reseau as typeof fetch } }) as any;
let appeler: (nom: string, a: L, ctx?: L) => Promise<{ texte: string; erreur: boolean }>;

beforeAll(async () => {
  (globalThis as Record<string, unknown>).baseEssai = sb;
  vi.stubGlobal("fetch", async () => new Response("{}", { status: 404 }));
  const { callTool } = await import("./tools.ts");
  appeler = async (nom, a, ctx = {}) => {
    const r = await callTool(sb, { userId: "u", grantId: "g", founder: true, agent: true, name: "Alfred", ...ctx } as any, nom, a as any);
    return { texte: String(r.text), erreur: !!r.isError };
  };
}, 60_000);
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  tables = {
    agents: [{ id: "ag1", nom: "Alfred", slug: "talent-manager", actif: true }],
    journal: [], mcp_log: [], actions: [], creators: [{ id: "c1", name: "ZOÉ TEST", status: "actif" }],
    todos: [
      { id: "1", text: "Relancer Nova", descr: null, due: "2027-01-05", done: false, creator: null, creators: [], sort_order: 1, source: "agency" },
      { id: "2", text: "Appeler Lumio", descr: "Après la réponse de NOVA", due: "—", done: false, creator: null, creators: [], sort_order: 2, source: "agency" },
      { id: "3", text: "Contrat de Zoé", descr: null, due: "—", done: false, creator: "ZOÉ TEST", creators: [], sort_order: 3, source: "agency" },
      { id: "4", text: "Devis Épique envoyé", descr: null, due: "—", done: true, creator: null, creators: [], sort_order: 4, source: "agency" },
    ],
  };
});
const note = () => tables.journal.map(({ action, detail }) => ({ action, detail }));

describe("une valeur envoyée en texte (session ouverte avant l'ajout du paramètre)", () => {
  it("l'outil la lit avec le type qu'il annonce", async () => {
    const { TOOLS, argumentsLus } = await import("./tools.ts");
    const lu = (nom: string, a: L) => argumentsLus(TOOLS.find((t) => t.name === nom)!, a);
    expect(lu("planning", { du: "2027-01-04", creneaux: "true", depuis: "80" })).toEqual({ du: "2027-01-04", creneaux: true, depuis: 80 });
    expect(lu("grille_prix", { createur: "Zoé", reel: "2", lien_code: "false" })).toEqual({ createur: "Zoé", reel: 2, lien_code: false });
  });
  it("le verrou aussi : inviter quelqu'un de l'extérieur demande toujours l'accord de Marc", async () => {
    for (const inviter of [true, "true"]) {
      const r = await appeler("creer_meet", { titre: "Visio Nova", date: "2027-01-12", heure: "11:00", inviter, invites: ["julie@nova.test"] });
      expect(r.erreur, String(inviter)).toBe(true);
      expect(r.texte).toMatch(/valid|accord/i);
    }
  });
});

describe("noter_journal", () => {
  it("garde la note, sous n'importe lequel des noms qu'il a employés", async () => {
    for (const a of [{ titre: "Mail envoyé", texte: "Nova a répondu" }, { titre: "Mail envoyé", contenu: "Nova a répondu" }, { action: "Mail envoyé", details: "Nova a répondu" }]) {
      tables.journal = [];
      const r = await appeler("noter_journal", { agent: "Alfred", ...a });
      expect(r).toEqual({ erreur: false, texte: "✓ Noté dans le journal de Alfred : Mail envoyé (14 caractères)." });
      expect(note()).toEqual([{ action: "Mail envoyé", detail: "Nova a répondu" }]);
    }
  });
  it("sans titre, le début du texte en tient lieu ; sans rien, c'est un refus et aucune ligne", async () => {
    await appeler("noter_journal", { agent: "Alfred", resume: "Nova a dit oui. Le devis part lundi." });
    expect(note()).toEqual([{ action: "Nova a dit oui.", detail: "Nova a dit oui. Le devis part lundi." }]);
    tables.journal = [];
    const r = await appeler("noter_journal", { agent: "Alfred" });
    expect(r.erreur).toBe(true);
    expect(r.texte).toMatch(/Rien n'est noté/);
    expect(note()).toEqual([]);
  });
  it("le récit d'un appel n'y entre pas, même sous un autre nom ou sans titre", async () => {
    await appeler("noter_journal", { agent: "Alfred", titre: "Appel avec Julie", texte: "ZZZ" });
    await appeler("noter_journal", { agent: "Alfred", texte: "Visio avec Julie : ZZZ" });
    expect(note()).toEqual([{ action: "Appel traité", detail: null }, { action: "Appel traité", detail: null }]);
    expect(JSON.stringify(tables.mcp_log)).not.toContain("ZZZ");
  });
  it("les anciennes notes vides ne se lisent plus", async () => {
    const cree_le = new Date().toISOString();
    tables.journal = [{ action: "", detail: null, cree_le, agent_id: "ag1" }, { action: "Devis envoyé", detail: "Nova", cree_le, agent_id: "ag1" }];
    const t = (await appeler("journal_agents", { jours: 2 })).texte;
    expect(t).toContain("Devis envoyé");
    expect(t.match(/^- /gm)).toHaveLength(1);
  });
});

describe("ce qui n'est pas lu se dit", () => {
  it("à la fin de la réponse, sans rien bloquer", async () => {
    const r = await appeler("noter_journal", { agent: "Alfred", action: "Devis envoyé", detail: "Nova", urgence: "haute" });
    expect(r.erreur).toBe(false);
    expect(r.texte).toMatch(/^✓ Noté .*\n\n⚠️ Pas lu : « urgence »\. noter_journal ne lit que : agent, action, detail\./);
    expect(note()).toHaveLength(1);
  });
  it("rien de plus sur un refus : rien n'a été écrit", async () => {
    const r = await appeler("noter_journal", { agent: "Alfred", urgence: "haute" });
    expect(r.erreur).toBe(true);
    expect(r.texte).not.toContain("Pas lu");
  });
  it("rien de plus quand tout est lu, ni pour ce que le serveur fait lui-même", async () => {
    expect((await appeler("taches", { pour: "libre" })).texte).not.toContain("Pas lu");
    expect((await appeler("noter_journal", { agent: "Alfred", action: "A b", zz: "1" }, { parServeur: true })).texte).not.toContain("Pas lu");
  });
});

describe("taches : une recherche cherche", () => {
  const titres = async (a: L) => [...(await appeler("taches", a)).texte.matchAll(/^- (.*?)(?: \(| ·)/gm)].map((m) => m[1]);
  it("dans le titre, le détail et le créateur, sans accents ni majuscules", async () => {
    expect(await titres({ recherche: "nova" })).toEqual(["Relancer Nova", "Appeler Lumio"]);
    expect(await titres({ q: "zoe contrat" })).toEqual(["Contrat de Zoé"]);
    expect(await titres({ recherche: "Velta" })).toEqual([]);
    expect(await titres({})).toHaveLength(3);
  });
  it("dans les tâches faites aussi", async () => {
    for (const recherche of ["épique devis", "epique", "EPIQUE"]) expect(await titres({ faites: true, recherche }), recherche).toEqual(["Devis Épique envoyé"]);
    expect((await appeler("taches", { faites: true, recherche: "Épique" })).texte).toMatch(/^# Tâches faites qui parlent de « Épique » · 1/);
  });
});
