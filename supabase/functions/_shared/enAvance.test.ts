import { describe, expect, it } from "vitest";
import { enAvance } from "./enAvance.ts";

/** Une requête Supabase ne part qu'au premier `then`. */
const requete = (fin: () => unknown) => {
  const etat = { parties: 0 };
  const q = { then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => { etat.parties++; return Promise.resolve().then(fin).then(ok, ko); } };
  return { q: q as PromiseLike<unknown>, etat };
};

describe("une lecture lancée en avance", () => {
  it("part tout de suite, une seule fois, même attendue deux fois", async () => {
    const { q, etat } = requete(() => ({ data: [1] }));
    const p = enAvance(q);
    await Promise.resolve();
    expect(etat.parties).toBe(1);
    expect(await p).toEqual({ data: [1] });
    expect(await p).toEqual({ data: [1] });
    expect(etat.parties).toBe(1);
  });

  it("ratée, elle lève son erreur là où on l'attend", async () => {
    const p = enAvance(Promise.reject(new Error("base muette")));
    await new Promise((r) => setTimeout(r));
    await expect(p).rejects.toThrow("base muette");
  });

  it("ratée et jamais attendue, elle n'arrête rien", async () => {
    const perdues: unknown[] = [];
    const noter = (e: unknown) => perdues.push(e);
    process.on("unhandledRejection", noter);
    enAvance(Promise.reject(new Error("personne ne m'attend")));
    await new Promise((r) => setTimeout(r, 5));
    process.off("unhandledRejection", noter);
    expect(perdues).toEqual([]);
  });
});
