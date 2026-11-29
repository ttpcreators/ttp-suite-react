import { describe, expect, it } from "vitest";
import { relancerFigees } from "./relanceFigeesDb.ts";
import { TAG_RELANCE } from "./controleCreateurs.ts";

// Faux client Supabase : chaque table renvoie ses lignes ; les écritures sont notées.
// Données fictives uniquement.
type Ecrit = { table: string; op: "insert" | "update"; valeur: unknown; filtres: [string, unknown][] };
function fauxClient(tables: Record<string, { data?: unknown[]; error?: { message: string; code?: string } }>, refusInsert: { message: string; code?: string } | null = null) {
  const ecrits: Ecrit[] = [];
  let refus = refusInsert;
  const sb = {
    from(table: string) {
      let ecrit: Ecrit | null = null;
      const q: Record<string, unknown> = {};
      const chaine = () => q;
      for (const m of ["select", "in", "or", "limit", "eq", "not", "order"]) {
        q[m] = (...args: unknown[]) => {
          if (ecrit && m === "eq") ecrit.filtres.push([String(args[0]), args[1]]);
          return chaine();
        };
      }
      q.insert = (valeur: unknown) => {
        ecrit = { table, op: "insert", valeur, filtres: [] };
        return chaine();
      };
      q.update = (valeur: unknown) => {
        ecrit = { table, op: "update", valeur, filtres: [] };
        return chaine();
      };
      q.then = (ok: (r: unknown) => unknown) => {
        if (ecrit) {
          if (ecrit.op === "insert" && refus) {
            const e = refus;
            refus = null;
            return Promise.resolve({ data: null, error: e }).then(ok);
          }
          ecrits.push(ecrit);
          return Promise.resolve({ data: null, error: null }).then(ok);
        }
        const t = tables[table] ?? {};
        return Promise.resolve({ data: t.error ? null : (t.data ?? []), error: t.error ?? null }).then(ok);
      };
      return q;
    },
  };
  return { sb, ecrits };
}

const NOW = new Date("2026-11-29T07:00:00Z");
const COLLAB = { id: "c1", brand: "Alpha", creator: "ZZZ TEST", step: 3, status: "active", created_at: "2026-10-01T10:00:00Z" };
const STEPS = [{ collab_id: "c1", step: 3, reached_at: "2026-11-08T10:00:00Z" }];

describe("relancerFigees", () => {
  it("crée la tâche interne d'une mission figée", async () => {
    const { sb, ecrits } = fauxClient({ collabs: { data: [COLLAB] }, todos: { data: [] }, collab_steps: { data: STEPS } });
    expect(await relancerFigees(sb, "2026-11-29", NOW)).toEqual({ creees: 1, fermees: 0, erreurs: 0 });
    expect(ecrits).toHaveLength(1);
    const [ligne] = ecrits[0].valeur as Record<string, unknown>[];
    expect(ligne).toMatchObject({ tag: TAG_RELANCE, collab_id: "c1", source: "agency", visible_createur: false, pour_createur: false });
  });

  it("tâche déjà ouverte : rien de plus", async () => {
    const todo = { id: "t1", tag: TAG_RELANCE, collab_id: "c1", done: false, created_at: "2026-11-20T07:00:00Z" };
    const { sb, ecrits } = fauxClient({ collabs: { data: [COLLAB] }, todos: { data: [todo] }, collab_steps: { data: STEPS } });
    expect(await relancerFigees(sb, "2026-11-29", NOW)).toEqual({ creees: 0, fermees: 0, erreurs: 0 });
    expect(ecrits).toEqual([]);
  });

  it("collab avancée : la tâche ouverte est cochée, seulement si elle l'est encore", async () => {
    const todo = { id: "t1", tag: TAG_RELANCE, collab_id: "c1", done: false, created_at: "2026-11-20T07:00:00Z", descr: "D" };
    const steps = [...STEPS, { collab_id: "c1", step: 4, reached_at: "2026-11-25T10:00:00Z" }];
    const { sb, ecrits } = fauxClient({ collabs: { data: [{ ...COLLAB, step: 4 }] }, todos: { data: [todo] }, collab_steps: { data: steps } });
    expect(await relancerFigees(sb, "2026-11-29", NOW)).toEqual({ creees: 0, fermees: 1, erreurs: 0 });
    expect(ecrits[0]).toMatchObject({ table: "todos", op: "update", filtres: [["id", "t1"], ["done", false]] });
    expect(ecrits[0].valeur).toMatchObject({ done: true, status: "Fait" });
  });

  it("lecture ratée : rien n'est écrit", async () => {
    const { sb, ecrits } = fauxClient({ collabs: { data: [COLLAB] }, todos: { data: [] }, collab_steps: { error: { message: "panne" } } });
    const r = await relancerFigees(sb, "2026-11-29", NOW);
    expect(r.arret).toContain("panne");
    expect(ecrits).toEqual([]);
  });

  it("colonne pour_createur absente : nouvel essai sans elle", async () => {
    const { sb, ecrits } = fauxClient(
      { collabs: { data: [COLLAB] }, todos: { data: [] }, collab_steps: { data: STEPS } },
      { message: "column pour_createur does not exist", code: "42703" },
    );
    expect(await relancerFigees(sb, "2026-11-29", NOW)).toEqual({ creees: 1, fermees: 0, erreurs: 0 });
    const [ligne] = ecrits[0].valeur as Record<string, unknown>[];
    expect("pour_createur" in ligne).toBe(false);
    expect(ligne.visible_createur).toBe(false);
  });
});
