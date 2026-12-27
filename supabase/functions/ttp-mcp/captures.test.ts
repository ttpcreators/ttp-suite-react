import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("Deno", { env: { get: () => undefined } });
const { CAPTURES_TOOLS } = await import("./captures.ts");
const { parisMonth } = await import("../_shared/autoStats.ts");

type L = Record<string, unknown>;
const jour = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

function base(panne = "") {
  const t: Record<string, L[]> = {
    creators: [
      { id: "c1", name: "LÉA EXEMPLE", status: "actif", platform: "Instagram", stats_month: "2026-01", mediakit: { bio: "x", platforms: [{ key: "instagram", followers: "40000" }] }, ig: { followers: 41000, ok: new Date().toISOString() } },
      { id: "c2", name: "Zoé Test", status: "actif", platform: "TikTok", stats_month: null, mediakit: null },
      { id: "c3", name: "Paul Parti", status: "inactif", stats_month: null },
    ],
    documents: [{ id: "d1", type: "stats", creator: "LÉA EXEMPLE", name: "Stats · Léa Exemple · hier", path: "creator-uploads/u/stats-1-0.png", created_at: new Date(Date.now() - 86_400_000).toISOString(), collab_id: null }],
    module_rows: [{ module: "__app_state__", a: "{}" }],
    journal: [],
  };
  const rpcs: L[] = [];
  const table = (nom: string) => {
    const f: ((l: L) => boolean)[] = [];
    let patch: L | null = null;
    let neuve: L | null = null;
    const q: L = {};
    for (const m of ["select", "order", "limit", "or"]) q[m] = () => q;
    Object.assign(q, {
      eq: (c: string, v: unknown) => (f.push((l) => l[c] === v), q),
      in: (c: string, v: unknown[]) => (f.push((l) => v.includes(l[c])), q),
      gte: (c: string, v: string) => (f.push((l) => String(l[c] ?? "") >= v), q),
      update: (p: L) => ((patch = p), q),
      insert: (l: L) => { neuve = { cree_le: new Date().toISOString(), ...l }; t[nom].push(neuve); return q; },
      then: (g: (r: unknown) => unknown) => {
        if (nom === panne) return Promise.resolve({ data: null, error: { message: "panne" } }).then(g);
        const r = neuve ? [neuve] : t[nom].filter((l) => f.every((x) => x(l)));
        if (patch) r.forEach((l) => Object.assign(l, patch));
        return Promise.resolve({ data: r, error: null }).then(g);
      },
    });
    return q;
  };
  const sb = { from: table, schema: () => ({ from: table }), rpc: async (_n: string, a: L) => { rpcs.push(a); return { error: null }; } } as never;
  const lance = (nom: string, a: L) => CAPTURES_TOOLS.find((x) => x.name === nom)!.run(sb, {} as never, a);
  return { t, rpcs, lance };
}
const appel = { createur: "Léa Exemple", date: jour(0), source: "Telegram", reseaux: [{ plateforme: "instagram", periode_jours: 30, abonnes: "42 000", vues_30j: "100 000", interactions_30j: "4 000" }] };

describe("captures_stats et remplir_mediakit", () => {
  it("dit quelles captures lire, à qui en demander, et les cases d'un kit", async () => {
    const { lance } = base();
    const tout = (await lance("captures_stats", {})).text;
    expect(tout).toMatch(/Captures à lire · 1[\s\S]*Léa Exemple[\s\S]*telegram\.mjs capture d1[\s\S]*Pas de stats ce mois ci · 1[\s\S]*Zoé Test \(jamais reçues\)/);
    expect(tout).not.toMatch(/Paul/);
    expect((await lance("captures_stats", { createur: "Léa" })).text).toMatch(/abonnés 40000 ; [\s\S]*vues \(30 j\) vide[\s\S]*femmes vide/);
  });
  it("l'aperçu n'écrit rien ; l'appel remplit le kit, garde la mesure, coche le mois et vide la liste", async () => {
    const b = base();
    const avant = JSON.stringify(b.t);
    expect((await b.lance("remplir_mediakit", { ...appel, apercu: true })).text).toMatch(/rien n'est écrit[\s\S]*40000 → 42000/);
    expect([JSON.stringify(b.t), b.rpcs.length]).toEqual([avant, 0]);
    const r = await b.lance("remplir_mediakit", appel);
    expect(r.isError).toBeFalsy();
    const f = b.t.creators[0];
    expect(f.mediakit).toEqual({ bio: "x", platforms: [{ key: "instagram", followers: "42000", views30j: "100000", er: "4,00%" }] });
    expect(f.stats_month).toBe(parisMonth());
    expect(b.rpcs[0]).toMatchObject({ p_key: "engagementHistory", p_upsert: [{ platform: "instagram", er: "4,00 %", followers: "42000" }] });
    expect((await b.lance("captures_stats", {})).text).toMatch(/Aucune capture à lire/);
  });
  it("refuse la capture d'un autre compte et un créateur inconnu ; une panne se dit", async () => {
    const b = base();
    const autre = await b.lance("remplir_mediakit", { ...appel, reseaux: [{ plateforme: "instagram", abonnes: "900" }] });
    expect([autre.isError, b.t.journal.length]).toEqual([true, 0]);
    expect((await b.lance("remplir_mediakit", { ...appel, createur: "Inconnue" })).isError).toBe(true);
    expect((await b.lance("remplir_mediakit", { ...appel, source: "" })).isError).toBe(true);
    for (const p of ["creators", "documents", "journal"]) expect((await base(p).lance("captures_stats", {})).isError).toBe(true);
  });
  it("des abonnés seuls ne cochent pas le mois", async () => {
    const b = base();
    expect((await b.lance("remplir_mediakit", { ...appel, reseaux: [{ plateforme: "instagram", abonnes: "42 000" }] })).text).toMatch(/pas cochées/);
    expect(b.t.creators[0].stats_month).toBe("2026-01");
  });
});
