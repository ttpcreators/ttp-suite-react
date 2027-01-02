// L'outil `voir_venir` : ce qu'il lit, et ce qu'il dit quand une lecture rate.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.stubGlobal("Deno", { env: { get: () => undefined } });
const { VOIR_VENIR_TOOLS } = await import("./voirVenir.ts");

type L = Record<string, unknown>;
function base(tables: Record<string, L[]>, panne: string[] = []) {
  const from = (nom: string) => {
    const f: ((l: L) => boolean)[] = [];
    const q: L = {};
    for (const m of ["select", "order", "limit"]) q[m] = () => q;
    Object.assign(q, {
      eq: (k: string, v: unknown) => (f.push((l) => !(k in l) || l[k] === v), q),
      in: (k: string, v: unknown[]) => (f.push((l) => !(k in l) || v.includes(l[k])), q),
      lt: (k: string, v: number) => (f.push((l) => Number(l[k]) < v), q),
      gte: (k: string, v: string) => (f.push((l) => String(l[k]) >= v), q),
      lte: (k: string, v: string) => (f.push((l) => String(l[k]) <= v), q),
      then: (g: (r: unknown) => unknown) => Promise.resolve(panne.includes(nom) ? { data: null, error: { message: "panne" } } : { data: (tables[nom] ?? []).filter((l) => f.every((x) => x(l))), error: null }).then(g),
    });
    return q;
  };
  return { from } as never;
}
const tables = (): Record<string, L[]> => ({
  collabs: [
    { id: "c1", brand: "Nova", creator: "LÉA MARTIN", step: 4, status: "active", publication_le: null, brief_id: "b1" },
    { id: "c2", brand: "Kora", creator: "ZOÉ B", step: 7, status: "active", publication_le: null, brief_id: null, updated_at: "2026-12-30T10:00:00Z" },
  ],
  briefs: [{ id: "b1", due: "12/01/2027" }],
  events: [{ date: "2027-01-12", time: "", title: "Léa en voyage", type: "voyage", who: "LÉA MARTIN", collab_id: null, deleted: false }],
  module_rows: [{ module: "__app_state__", a: JSON.stringify({ contractDeadlines: [{ creator: "LÉA MARTIN", type: "représentation", start: "2026-02-01", months: 12 }], usageRights: [] }) }],
});
const lire = (sb: never) => VOIR_VENIR_TOOLS[0].run(sb, { userId: "u", founder: true } as never, {});
beforeEach(() => vi.setSystemTime(new Date("2027-01-04T07:00:00Z")));

describe("voir_venir", () => {
  it("collabs, rendu du brief, agenda et contrats, en un appel", async () => {
    const { text } = await lire(base(tables()));
    expect(text).toContain("mercredi 13 janvier (dans 9 j) · Nova × Léa Martin : preview validée par la marque, au plus tard (contenu à rendre le mardi 12 janvier");
    expect(text).toContain("Léa Martin s'absente");
    expect(text).toContain("le contrat de représentation de Léa Martin finit");
    expect(text).not.toContain("Kora");
  });
  it("la deuxième vidéo d'une collab déjà publiée : elle existe, rien à créer", async () => {
    const x = tables();
    x.events.push({ date: "2027-01-14", time: "", title: "Publication Kora : Reel 2", type: "collab", who: "ZOÉ B", collab_id: null, deleted: false }, { date: "2027-01-15", time: "", title: "Publication Halto", type: "collab", who: "ZOÉ B", collab_id: null, deleted: false });
    const { text } = await lire(base(x));
    expect(text).not.toContain("Reel 2");
    expect(text).toMatch(/Publication Halto\], au Planning mais sans collab en cours/);
  });
  it("lecture seule, pour les fondateurs", () => {
    expect(VOIR_VENIR_TOOLS[0].write).toBeUndefined();
    expect(VOIR_VENIR_TOOLS[0].founder).toBe(true);
  });
  it("collabs ou agenda illisibles : une erreur, jamais « rien ne casse »", async () => {
    for (const t of ["collabs", "events"]) expect(await lire(base(tables(), [t]))).toMatchObject({ isError: true });
  });
  it("le reste illisible : dit, à la fin", async () => {
    const { text } = await lire(base(tables(), ["briefs", "module_rows"]));
    expect(text).toContain("Pas lu cette fois : les dates de rendu des briefs, les contrats et les droits.");
  });
});
