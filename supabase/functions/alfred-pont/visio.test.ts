// Les appels de Marc depuis son téléphone (1er janvier 2027) : deux boutons sous la question d'après l'appel.
import { describe, expect, it } from "vitest";
import { visiosSansSuite } from "../_shared/apresVisio.ts";
import { visioTouchee } from "./visio.ts";

type L = Record<string, unknown>;
const ID = "00000000-0000-4000-8000-000000000001";
const rdv = { id: ID, date: "2027-01-05", time: "15:00", title: "Visio Nova", type: "call", deleted: false };

/** Juste ce que ces deux actions lisent et écrivent. */
function base(journal: L[] = [], panne = false) {
  const table = (lignes: L[]) => {
    const f: ((l: L) => boolean)[] = [];
    const lire = () => (panne ? { data: null, error: { message: "panne" } } : { data: lignes.filter((l) => f.every((g) => g(l))), error: null });
    const q: L = {};
    q.select = () => q;
    Object.assign(q, {
      eq: (c: string, v: unknown) => (f.push((l) => l[c] === v), q),
      insert: async (l: L) => (panne ? { error: { message: "panne" } } : (lignes.push({ cree_le: "2027-01-05T16:00:00Z", ...l }), { error: null })),
      maybeSingle: async () => ({ data: lire().data?.[0] ?? null, error: lire().error }),
    });
    return q;
  };
  return { from: () => table([rdv]), schema: () => ({ from: () => table(journal) }) } as never;
}

describe("les boutons sous « ton appel, il a donné quoi ? »", () => {
  it("« Pas eu lieu » : noté au journal, et la question ne revient plus", async () => {
    const journal: L[] = [];
    expect(await visioTouchee(base(journal), { geste: "non", id: ID.toUpperCase() })).toEqual({ ok: true });
    expect(journal[0]).toMatchObject({ action: "visio_notee", detail: `pas eu lieu · Visio Nova (Marc, Telegram) · rdv ${ID}` });
    expect(visiosSansSuite([rdv], journal, { jour: "2027-01-05", heure: "19:00" })).toEqual([]);
  });
  it("« Rien à suivre » aussi ; un autre geste ou un faux rendez-vous ne note rien", async () => {
    const journal: L[] = [];
    await visioTouchee(base(journal), { geste: "rien", id: ID });
    expect(journal[0].detail).toMatch(/^rien à suivre · /);
    for (const corps of [{ geste: "constructor", id: ID }, { geste: "non", id: "1 or 1=1" }, { geste: "non", id: ID.replace(/1$/, "9") }]) expect(await visioTouchee(base(journal), corps)).toHaveProperty("error");
    expect(journal).toHaveLength(1);
  });
  it("la base ne répond pas : une erreur, jamais « c'est noté »", async () => {
    await expect(visioTouchee(base([], true), { geste: "non", id: ID })).rejects.toThrow("panne");
  });
});
