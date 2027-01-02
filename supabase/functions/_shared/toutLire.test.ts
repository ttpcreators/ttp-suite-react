import { describe, expect, it } from "vitest";
import { TAILLE_PAGE, toutLire } from "./toutLire.ts";

/** Une fausse table de n lignes, servie comme Supabase (1 000 au plus par page). */
const table = (n: number) => {
  const appels: [number, number][] = [];
  const fabrique = (de: number, a: number) => {
    appels.push([de, a]);
    const data = Array.from({ length: Math.max(0, Math.min(n, a + 1) - de) }, (_, i) => ({ i: de + i }));
    return Promise.resolve({ data, error: null });
  };
  return { fabrique, appels };
};

describe("lire une table en entier", () => {
  it("dépasse les 1 000 lignes (le carnet de 1 038 contacts)", async () => {
    const t = table(1038);
    const r = await toutLire(t.fabrique);
    expect(r.data).toHaveLength(1038);
    expect(r.data[1037]).toEqual({ i: 1037 });
    expect(t.appels).toEqual([[0, 999], [1000, 1999]]);
    expect(r.tronque).toBe(false);
  });

  it("une page pile pleine demande la suivante, vide", async () => {
    const t = table(TAILLE_PAGE);
    const r = await toutLire(t.fabrique);
    expect(r.data).toHaveLength(TAILLE_PAGE);
    expect(t.appels).toHaveLength(2);
  });

  it("s'arrête au garde-fou et le dit", async () => {
    const r = await toutLire(table(5000).fabrique, 2000);
    expect(r.data).toHaveLength(2000);
    expect(r.tronque).toBe(true);
  });

  it("plusieurs pages à la fois : les mêmes lignes, dans le même ordre, en une vague", async () => {
    const t = table(3046);
    const r = await toutLire(t.fabrique, undefined, 4);
    expect(r.data.map((x) => (x as { i: number }).i)).toEqual(Array.from({ length: 3046 }, (_, i) => i));
    expect(t.appels).toEqual([[0, 999], [1000, 1999], [2000, 2999], [3000, 3999]]);
    // Plus long que prévu : une seconde vague.
    const long = table(4500);
    expect((await toutLire(long.fabrique, undefined, 4)).data).toHaveLength(4500);
    expect(long.appels).toHaveLength(8);
    // Le garde-fou tient, et une page au delà de la fin ne compte pas, même en erreur.
    expect(await toutLire(table(5000).fabrique, 3000, 4)).toMatchObject({ data: { length: 3000 }, tronque: true });
    const fin = await toutLire((de) => Promise.resolve(de ? { data: null, error: { message: "au delà" } } : { data: [1], error: null }), undefined, 4);
    expect(fin).toEqual({ data: [1], error: null, tronque: false });
  });

  it("une erreur arrête la lecture", async () => {
    let n = 0;
    const r = await toutLire(() => Promise.resolve(n++ === 0 ? { data: Array(TAILLE_PAGE).fill({}), error: null } : { data: null, error: { message: "panne" } }));
    expect(r.error?.message).toBe("panne");
    expect(r.data).toHaveLength(TAILLE_PAGE);
  });
});
