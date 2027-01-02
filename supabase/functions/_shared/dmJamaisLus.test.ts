import { describe, expect, it } from "vitest";
import { comptesDmJamaisLus } from "./dmJamaisLus.ts";

/** Une fausse base : `fils` conversations, `lus` premiers profils connus. 1 000 lignes au plus, comme la vraie. */
function base(fils: number, lus: number, panne?: "ig_threads" | "ig_profiles") {
  const noms = Array.from({ length: fils }, (_, i) => `compte${i}`);
  const connus = new Set(noms.slice(0, lus));
  const table = (nom: string) => {
    let bornes: [number, number] = [0, 999], parmi: string[] | null = null;
    const q = {
      select: () => q, eq: () => q, not: () => q, order: () => q,
      in: (_: string, v: string[]) => ((parmi = v), q),
      range: (de: number, a: number) => ((bornes = [de, Math.min(a, de + 999)]), q),
      then: (f: (r: unknown) => unknown) => Promise.resolve(f(panne === nom
        ? { data: null, error: { message: "panne" } }
        : { data: nom === "ig_threads" ? noms.slice(bornes[0], bornes[1] + 1).map((username) => ({ username })) : (parmi ?? []).filter((u) => connus.has(u)).map((username) => ({ username })), error: null })),
    };
    return q;
  };
  return { from: table } as unknown as Parameters<typeof comptesDmJamaisLus>[0];
}

const net = (u: string | null) => u ?? "";

describe("comptes des DM jamais lus", () => {
  it("cherche au delà des 1 000 conversations les plus récentes, et s'arrête au nombre demandé", async () => {
    const r = await comptesDmJamaisLus(base(2533, 1443), net, new Set(), 30);
    expect(r).toHaveLength(30);
    expect(r[0]).toBe("compte1443");
  });
  it("jamais un compte à nous, ni un profil connu", async () => {
    expect(await comptesDmJamaisLus(base(5, 3), net, new Set(["compte3"]), 30)).toEqual(["compte4"]);
    expect(await comptesDmJamaisLus(base(1200, 1200), net, new Set(), 30)).toEqual([]);
  });
  it("une lecture ratée ne fait relire personne", async () => {
    expect(await comptesDmJamaisLus(base(5, 3, "ig_threads"), net, new Set(), 30)).toEqual([]);
    expect(await comptesDmJamaisLus(base(5, 3, "ig_profiles"), net, new Set(), 30)).toEqual([]);
  });
});
