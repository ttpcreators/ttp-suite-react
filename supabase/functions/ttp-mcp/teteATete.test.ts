// Le suivi en tête à tête, côté connecteur : ce qui s'écrit, et ce qui est refusé.
import { describe, expect, it } from "vitest";
import { TETE_A_TETE_TOOLS } from "./teteATete.ts";

type L = Record<string, unknown>;
const jour = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

function monter(o: { journal?: L; mots?: L[]; panne?: string } = {}) {
  const t: Record<string, L[]> = {
    creators: [{ name: "LÉA EXEMPLE", status: "actif" }, { name: "ZOÉ TEST", status: "actif" }, { name: "ZOÉ AUTRE", status: "inactif" }],
    todos: [], collabs: [], memoire_createurs: [], journal: o.mots ?? [],
    module_rows: [{ module: "__app_state__", a: JSON.stringify({ creatorJournal: o.journal ?? {} }) }],
  };
  const ecrits: L = {};
  const table = (nom: string) => {
    const f: ((l: L) => boolean)[] = [];
    const q: L = {};
    for (const m of ["select", "order", "limit", "not", "gte", "lt"]) q[m] = () => q;
    const res = () => (o.panne === nom ? { data: null, error: { message: "panne" } } : { data: t[nom].filter((l) => f.every((g) => g(l))), error: null });
    Object.assign(q, {
      eq: (c: string, v: unknown) => (f.push((l) => l[c] === undefined || l[c] === v), q), in: () => ({ ...q, order: async () => ({ data: [], error: null }) }),
      insert: async (l: L) => (t[nom].push({ cree_le: new Date().toISOString(), ...l }), { error: null }),
      then: (g: (r: unknown) => unknown) => Promise.resolve(res()).then(g),
    });
    return q;
  };
  const sb = { from: table, schema: () => ({ from: table }), rpc: async (_n: string, a: { p_set: L }) => (Object.assign(ecrits, a.p_set), { error: null }) } as never;
  const [suivi, noter] = TETE_A_TETE_TOOLS;
  return { t, ecrits, suivi: () => suivi.run(sb, { founder: true } as never, {}), noter: (a: L) => noter.run(sb, { founder: true } as never, a) };
}

describe("noter_echange_createur", () => {
  it("une discussion WhatsApp : dans son journal, avec le prochain point ; un appel va dans la page Appels", async () => {
    const m = monter({ journal: { "léa exemple": [{ id: "j-marc", date: "2026-11-01", resume: "écrit par Marc" }] } });
    for (const type of ["appel", "reunion"]) expect(await m.noter({ createur: "Léa", type, resume: "x" })).toMatchObject({ isError: true, text: expect.stringContaining("deposer_appel") });
    expect(m.ecrits).toEqual({});
    const r = await m.noter({ createur: "Léa", type: "message", resume: "Veut plus de voyages en 2027.", actions: "Marc envoie deux marques", prochain_point: "2099-01-05" });
    expect(r.text).toContain("Léa Exemple : échange du");
    const l = m.ecrits["léa exemple"] as L[];
    expect(l).toHaveLength(2);
    expect(l[0]).toMatchObject({ date: jour, type: "message", resume: "Veut plus de voyages en 2027.", actions: "Marc envoie deux marques", prochainPoint: "2099-01-05" });
    expect(l[1].id).toBe("j-marc");
  });
  it("rien d'écrit : un prénom porté par deux personnes, une date future, du privé, une lecture ratée", async () => {
    const m = monter();
    for (const a of [{ createur: "Zoé" }, { createur: "Nova" }, { date: "2099-01-01" }, { prochain_point: "2020-01-01" }, { resume: "Elle est enceinte, à ménager." }]) expect(await m.noter({ createur: "Léa Exemple", type: "message", resume: "ok", ...a })).toMatchObject({ isError: true });
    expect(m.ecrits).toEqual({});
    const p = monter({ panne: "module_rows" });
    expect((await p.noter({ createur: "Léa Exemple", type: "message", resume: "ok" })).text).toContain("PAS noté");
    expect(p.ecrits).toEqual({});
  });
  it("un mot : gardé au journal d'Alfred, pas dans celui du créateur ; le second attend deux semaines", async () => {
    const m = monter();
    const bon = { createur: "Léa Exemple", type: "mot", resume: "Hello Léa, 41 000 vues sur ton Reel du marché, ton meilleur du mois", lien: "https://ex.test/p" };
    expect((await m.noter(bon)).text).toContain("https://ex.test/p");
    expect(m.t.journal[0]).toMatchObject({ action: "mot_createur", detail: `léa exemple · ${bon.resume}` });
    expect(m.ecrits).toEqual({});
    const vieux = monter({ mots: [{ action: "mot_createur", detail: "léa exemple · Bon voyage", cree_le: new Date(Date.now() - 5 * 86_400_000).toISOString() }] });
    expect((await vieux.noter(bon)).text).toMatch(/pas avant le/);
    expect(vieux.t.journal).toHaveLength(1);
  });
  it("le ton et les tics d'IA valent aussi pour un mot ; des mots illisibles : on attend", async () => {
    const m = monter();
    expect(await m.noter({ createur: "Léa Exemple", type: "mot", resume: "Hellooo Léa, 41 000 vues !" })).toMatchObject({ isError: true });
    expect((await monter({ panne: "journal" }).noter({ createur: "Léa Exemple", type: "mot", resume: "Hello Léa, 41 000 vues !" })).text).toContain("illisibles");
  });
});

describe("suivi_createurs", () => {
  it("les actifs seulement ; une base muette est dite, jamais « tout va bien »", async () => {
    const t = (await monter().suivi()).text;
    expect(t).toContain("2 créateurs");
    expect(t).not.toContain("Zoé Autre");
    expect(await monter({ panne: "todos" }).suivi()).toMatchObject({ isError: true });
  });
});
