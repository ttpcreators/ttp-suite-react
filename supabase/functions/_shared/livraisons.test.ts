import { describe, expect, it } from "vitest";
import { TAG_RELANCE } from "./controleCreateurs.ts";
import { TAG_LIVRAISON, ligneLivraison, ligneResume, livraisonsACreer, livraisonsAFermer, type Livraison, type TacheLivraison } from "./livraisons.ts";
import { alerterLivraisons, lireLivraisons } from "./livraisonsDb.ts";

// Données fictives uniquement.
const AUJ = "2026-11-18";
const NOW = new Date("2026-11-18T07:00:00Z");
const liv = (jours = 0, id = "b1"): Livraison => ({
  creator: "ZZZ Alice", due: AUJ, jours,
  brief: { id, brand: "Alpha", due: AUJ, status: "cours" },
  collab: { id: "c1", brand: "Alpha", step: 4, status: "active", brief_id: id },
});
const tache = (p: Partial<TacheLivraison> = {}): TacheLivraison => ({
  id: "t1", tag: TAG_LIVRAISON, collab_id: "c1", done: false, created_at: "2026-11-18T07:00:00Z", descr: String(ligneLivraison(liv(), NOW).descr), ...p,
});

describe("tâche « Contenu attendu »", () => {
  it("interne, au jour même, reliée à la collab", () => {
    expect(ligneLivraison(liv(), NOW)).toMatchObject({ text: "Contenu attendu : Zzz pour Alpha", due: AUJ, tag: TAG_LIVRAISON, collab_id: "c1", visible_createur: false, pour_createur: false, source: "agency" });
  });
  it("seulement le jour J", () => {
    expect([3, 1, 0, -1].map((j) => livraisonsACreer([liv(j)], []).length)).toEqual([0, 0, 1, 0]);
  });
  it("jamais deux fois : ouverte, cochée ce matin, ou collab déjà à relancer", () => {
    expect(livraisonsACreer([liv()], [tache()])).toEqual([]);
    expect(livraisonsACreer([liv()], [tache({ done: true })])).toEqual([]);
    expect(livraisonsACreer([liv()], [tache({ tag: TAG_RELANCE, descr: "" })])).toEqual([]);
    expect(livraisonsACreer([liv()], [tache({ tag: TAG_RELANCE, descr: "", done: true })])).toHaveLength(1);
  });
  it("échéance repoussée puis de nouveau manquée : nouvelle tâche", () => {
    expect(livraisonsACreer([liv()], [tache({ done: true, created_at: "2026-11-10T07:00:00Z" })])).toHaveLength(1);
  });
  it("se coche quand plus rien n'est en retard, pas avant, ni si le brief est introuvable", () => {
    expect(livraisonsAFermer([tache()], ["b1"], [])).toHaveLength(1);
    expect(livraisonsAFermer([tache()], ["b1"], [liv(5)])).toHaveLength(1);
    expect(livraisonsAFermer([tache()], ["b1"], [liv(-2)])).toEqual([]);
    expect(livraisonsAFermer([tache()], ["b2"], [])).toEqual([]);
    expect(livraisonsAFermer([tache({ tag: TAG_RELANCE })], ["b1"], [])).toEqual([]);
  });
  it("ligne du résumé", () => {
    expect([0, 1, 2].map(ligneResume)).toEqual(["", "1 contenu attendu aujourd'hui, rien reçu", "2 contenus attendus aujourd'hui, rien reçu"]);
  });
});

type Ligne = Record<string, unknown>;
function faux(tables: Record<string, Ligne[] | Error>) {
  const ecrits: { table: string; op: string; valeur: unknown }[] = [];
  const sb = {
    from(table: string) {
      const filtres: [string, unknown[]][] = [];
      let op = "", valeur: unknown = null;
      const q: Record<string, unknown> = {};
      for (const m of ["select", "not", "gte", "limit", "order"]) q[m] = () => q;
      q.in = (c: string, v: unknown[]) => (filtres.push([c, v]), q);
      q.eq = (c: string, v: unknown) => (filtres.push([c, [v]]), q);
      q.insert = (v: unknown) => ((op = "insert"), (valeur = v), q);
      q.update = (v: unknown) => ((op = "update"), (valeur = v), q);
      q.then = (ok: (r: unknown) => unknown) => {
        if (op) ecrits.push({ table, op, valeur });
        const t = tables[table] ?? [];
        const r = t instanceof Error ? { data: null, error: { message: t.message } }
          : { data: op ? null : t.filter((l) => filtres.every(([c, v]) => !(c in l) || v.includes(l[c]))), error: null };
        return Promise.resolve(r).then(ok);
      };
      return q;
    },
  };
  return { sb, ecrits };
}
const base = (p: Record<string, Ligne[] | Error> = {}) => ({
  creators: [{ name: "ZZZ Alice", status: "actif" }, { name: "ZZZ Bruno", status: "inactif" }],
  briefs: [{ id: "b1", brand: "Alpha", due: AUJ, status: "cours", creator: "ZZZ Alice" }, { id: "b2", brand: "Beta", due: AUJ, status: "cours", creator: "ZZZ Bruno" }],
  collabs: [{ id: "c1", brand: "Alpha", creator: "ZZZ Alice", step: 4, status: "active", brief_id: "b1" }],
  documents: [], todos: [], ...p,
});
const depot = { creator: "ZZZ Alice", type: "contenu", name: "Contenu Alpha · 17 nov.", path: "creator-uploads/u/a.mp4", created_at: "2026-11-17T10:00:00Z", collab_id: "c1" };

describe("alerterLivraisons", () => {
  it("rien de déposé : une tâche, créateur inactif ignoré", async () => {
    const { sb, ecrits } = faux(base());
    const r = await alerterLivraisons(sb, AUJ, NOW);
    expect(r.bilan).toEqual({ attendus: 1, creees: 1, fermees: 0, erreurs: 0 });
    expect([...r.collabsSuivies]).toEqual(["c1"]);
    expect(ecrits).toHaveLength(1);
  });
  it("contenu déposé : aucune alerte, et la tâche ouverte se coche", async () => {
    const { sb, ecrits } = faux(base({ documents: [depot], todos: [tache() as Ligne] }));
    const r = await alerterLivraisons(sb, AUJ, NOW);
    expect(r.bilan).toEqual({ attendus: 0, creees: 0, fermees: 1, erreurs: 0 });
    expect(r.collabsSuivies.size).toBe(0);
    expect(ecrits).toMatchObject([{ table: "todos", op: "update", valeur: { done: true } }]);
  });
  it("une lecture ratée : rien n'est écrit", async () => {
    for (const t of ["creators", "briefs", "collabs", "documents", "todos"]) {
      const { sb, ecrits } = faux(base({ [t]: new Error("panne") }));
      expect((await alerterLivraisons(sb, AUJ, NOW)).bilan.arret).toBeTruthy();
      expect(ecrits).toEqual([]);
    }
  });
  it("lireLivraisons se limite aux créateurs demandés", async () => {
    const deux = { creators: [{ name: "ZZZ Alice", status: "actif" }, { name: "ZZZ Bruno", status: "actif" }] };
    const de = async (parmi?: string[]) => (await lireLivraisons(faux(base(deux)).sb, AUJ, NOW.getTime(), parmi) as { attendus: { creator: string }[] }).attendus.map((l) => l.creator);
    expect(await de()).toEqual(["ZZZ Alice", "ZZZ Bruno"]);
    expect(await de(["ZZZ Bruno"])).toEqual(["ZZZ Bruno"]);
    expect(await de([])).toEqual([]);
  });
  it("lireLivraisons garde le nom du créateur", async () => {
    expect(await lireLivraisons(faux(base()).sb, AUJ, NOW.getTime())).toMatchObject({ attendus: [{ creator: "ZZZ Alice", jours: 0 }], briefIds: ["b1"] });
  });
});
