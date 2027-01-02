// @vitest-environment node
// Le verrou face à la base : ce qui est libre, ce qui ne l'est pas, et ce qui arrive quand la base se tait.
import { describe, expect, it, vi } from "vitest";
vi.hoisted(() => vi.stubGlobal("Deno", { env: { get: () => undefined } }));
vi.mock("./gmail.ts", () => ({ parseMailBox: async () => ({ error: "aucune boîte ici" }) }));
vi.mock("../_shared/validationBot.ts", () => ({ majMessageGroupe: async () => "rien" }));
vi.mock("./brouillonVerrou.ts", () => ({ lireBrouillonComplet: async () => { throw new Error("aucun brouillon ici"); } }));
import { appelLibre, solderCartes, verrouAgent } from "./verrou.ts";
import type { Ctx } from "./oauth.ts";

const ID = "11111111-2222-4333-8444-555555555555";
const GRANT = "44444444-4444-4444-4444-444444444444";
type Ligne = Record<string, unknown>;

/** Une base minuscule : les lignes par table, une panne possible, et les écritures notées. */
function base(tables: Record<string, Ligne[]>, panne = false) {
  const ecrits: { table: string; valeurs: Ligne; ids: unknown }[] = [];
  const requete = (table: string) => {
    let l = [...(tables[table] ?? [])];
    let maj: Ligne | null = null;
    const q: Record<string, unknown> = {
      select: () => q, order: () => q, limit: () => q, gte: () => q, lte: () => q, not: () => q, or: () => q,
      eq: (k: string, v: unknown) => ((l = l.filter((x) => x[k] === v)), q),
      ilike: (k: string, v: string) => ((l = l.filter((x) => String(x[k]).toLowerCase() === v.toLowerCase())), q),
      in: (k: string, v: unknown[]) => { if (maj && k === "id") ecrits.push({ table, valeurs: maj, ids: v }); l = l.filter((x) => v.includes(x[k])); return q; },
      update: (v: Ligne) => ((maj = v), q),
      maybeSingle: () => Promise.resolve(panne ? { data: null, error: { message: "panne" } } : { data: l[0] ?? null, error: null }),
      then: (f: (r: unknown) => unknown) => Promise.resolve(panne ? { data: null, error: { message: "panne" } } : { data: l, error: null }).then(f),
    };
    return q;
  };
  const sb = { from: requete, schema: () => ({ from: requete }) } as unknown as Parameters<typeof appelLibre>[0];
  return { sb, ecrits };
}
const ALFRED = { userId: "u", grantId: GRANT, agent: true, founder: true, name: "Marc" } as unknown as Ctx;

describe("appels libres selon la base", () => {
  it("une facture : libre en brouillon, validée une fois partie", async () => {
    const fiche = (status: string) => base({ invoices: [{ id: ID, ref: "2026-301", status }] }).sb;
    expect(await appelLibre(fiche("brouillon"), "preparer_facture", { ref: "2026-301", notes: "x" })).toBe(true);
    expect(await appelLibre(fiche("attente"), "preparer_facture", { ref: "2026-301", notes: "x" })).toBe(false);
    expect(await appelLibre(fiche("brouillon"), "preparer_facture", { ref: "2026-999" })).toBe(false);
    expect(await appelLibre(fiche("brouillon"), "preparer_facture", { ref: "2026-301", statut: "payee" })).toBe(false);
  });
  it("une collab : cachet libre avant la facture, retour en arrière avant l'argent, bilan après le créateur payé", async () => {
    const col = (step: number | null) => base({ collabs: [{ id: ID, step }] }).sb;
    const cachet = { table: "collabs", id: ID, champs: { cachet: "900" } };
    expect(await appelLibre(col(7), "modifier_element", cachet)).toBe(true);
    expect(await appelLibre(col(8), "modifier_element", cachet)).toBe(false);
    expect(await appelLibre(col(null), "modifier_element", cachet)).toBe(false);
    expect(await appelLibre(col(8), "avancer_collab", { collab: ID, etape: 6, revenir: true })).toBe(true);
    expect(await appelLibre(col(9), "avancer_collab", { collab: ID, etape: 6, revenir: true })).toBe(false);
    expect(await appelLibre(col(10), "avancer_collab", { collab: ID, etape: 11 })).toBe(true);
    expect(await appelLibre(col(8), "avancer_collab", { collab: ID, etape: 11 })).toBe(false);
  });
  it("base en panne ou ligne absente : la validation reste demandée", async () => {
    expect(await appelLibre(base({ collabs: [{ id: ID, step: 3 }] }, true).sb, "avancer_collab", { collab: ID, etape: 2, revenir: true })).toBe(false);
    expect(await appelLibre(base({}).sb, "avancer_collab", { collab: ID, etape: 2, revenir: true })).toBe(false);
  });
  it("le verrou suit la même règle", async () => {
    const libre = await verrouAgent(base({ invoices: [{ id: ID, ref: "2026-301", status: "brouillon" }] }).sb, ALFRED, "preparer_facture", { ref: "2026-301", notes: "x" });
    expect(libre.ok).toBe(true);
    const ferme = await verrouAgent(base({ invoices: [{ id: ID, ref: "2026-301", status: "attente" }] }).sb, ALFRED, "preparer_facture", { ref: "2026-301", notes: "x" });
    expect(ferme.ok).toBe(false);
  });
});

describe("retirer une tâche ou une date", () => {
  const args = (table: string) => ({ table, id: ID });
  const hier = new Date(Date.now() - 86_400_000).toISOString();
  const journal = (tool: string, titre: string, grant_id = GRANT) => ({ tool, grant_id, ok: true, summary: `{"pour":"alfred","titre":${JSON.stringify(titre)}}` });
  const carte = (o: Ligne = {}) => ({ id: "c1", type: "alerte", statut: "valide", contexte: null, lien_spark: null, grant_id: GRANT, traite_le: null, reporte_jusqu: null, valide_par: "u", valide_le: new Date().toISOString(), outil: { nom: "supprimer_element", arguments: args("todos") }, ...o });
  const compte = [{ user_id: "u", role: "agency" }];

  it("ce qu'il a ajouté lui même : tout de suite", async () => {
    const t = base({ todos: [{ id: ID, text: "Nova × Léa : relancer", created_at: hier }], mcp_log: [journal("creer_tache", "Nova × Léa : relancer")] });
    expect((await verrouAgent(t.sb, ALFRED, "supprimer_element", args("todos"))).ok).toBe(true);
    const e = (type: string) => base({ events: [{ id: ID, title: "Rendu Reel Nova", type, created_at: hier }], mcp_log: [journal("creer_evenement", "Rendu Reel Nova")] }).sb;
    expect((await verrouAgent(e("deadline"), ALFRED, "supprimer_element", args("events"))).ok).toBe(true);
    // Un appel : l'autre personne le verrait disparaître de son agenda.
    expect((await verrouAgent(e("call"), ALFRED, "supprimer_element", args("events"))).ok).toBe(false);
  });
  it("la tâche de quelqu'un d'autre, trop vieille, ou illisible : le oui de Marc", async () => {
    const t = (o: Ligne, grant = GRANT) => base({ todos: [{ id: ID, text: "Nova × Léa : relancer", created_at: hier, ...o }], mcp_log: [journal("creer_tache", "Nova × Léa : relancer", grant)] });
    for (const b of [t({ text: "Autre titre" }), t({}, "un-autre"), t({ created_at: "2026-01-01T00:00:00Z" }), t({ created_at: null }), base({})]) {
      const v = await verrouAgent(b.sb, ALFRED, "supprimer_element", args("todos"));
      expect(v).toMatchObject({ ok: false, texte: expect.stringContaining("proposer_action") });
      expect(b.ecrits).toEqual([]);
    }
  });
  it("son oui suffit : l'appel passe une fois, et la carte est utilisée", async () => {
    const b = base({ todos: [{ id: ID, text: "Revoir les statistiques", created_at: "2026-12-12T00:00:00Z" }], actions: [carte()], profiles: compte });
    expect(await verrouAgent(b.sb, { ...ALFRED, parServeur: true }, "supprimer_element", args("todos"))).toMatchObject({ ok: true, appelValide: true, consommeesIds: ["c1"] });
    expect(b.ecrits).toEqual([{ table: "actions", valeurs: expect.objectContaining({ statut: "envoye" }), ids: ["c1"] }]);
    const autre = base({ todos: [], actions: [carte({ outil: { nom: "supprimer_element", arguments: { table: "todos", id: "99999999-2222-4333-8444-555555555555" } } })], profiles: compte });
    expect((await verrouAgent(autre.sb, ALFRED, "supprimer_element", args("todos"))).ok).toBe(false);
  });
});

describe("une carte qui attendait pour rien", () => {
  it("l'appel fait librement solde sa carte, et elle seule", async () => {
    const args = { table: "collabs", champs: { brand: "Nova", cachet: "900 € HT" } };
    const { sb, ecrits } = base({ actions: [
      { id: "a1", type: "alerte", statut: "a_valider", grant_id: GRANT, outil: { nom: "creer_element", arguments: args } },
      { id: "a2", type: "alerte", statut: "a_valider", grant_id: GRANT, outil: { nom: "creer_element", arguments: { table: "collabs", champs: { brand: "Kora" } } } },
    ] });
    await solderCartes(sb, ALFRED, "creer_element", args);
    expect(ecrits.map((e) => [e.ids, e.valeurs.statut])).toEqual([[["a1"], "envoye"]]);
    ecrits.length = 0;
    await solderCartes(sb, { ...ALFRED, agent: false } as Ctx, "creer_element", args);
    expect(ecrits).toEqual([]);
  });
});
