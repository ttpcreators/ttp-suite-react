import { describe, expect, it } from "vitest";
import { diffObjet, ecrireSurDernier, memeValeur, type ReponseSi } from "./ecritureConditionnelle";

/**
 * Base simulée : une clé, et une écriture conditionnelle qui se comporte comme la
 * fonction SQL app_state_set_si (comparaison sans tenir compte de l'ordre des clés,
 * « absente » = null).
 */
function base(initiale: unknown) {
  let valeur: unknown = initiale;
  let ecritures = 0;
  return {
    get valeur() {
      return valeur;
    },
    get ecritures() {
      return ecritures;
    },
    lire: async () => valeur,
    ecrireSi: async (v: unknown, avant: unknown): Promise<ReponseSi> => {
      if (!memeValeur(valeur, avant)) return { ok: false, actuel: valeur ?? null };
      valeur = v;
      ecritures++;
      return { ok: true };
    },
    /** Un autre poste écrit sans condition (comme Gianni au même moment). */
    ecrireAilleurs(v: unknown) {
      valeur = v;
    },
  };
}

describe("ecrireSurDernier", () => {
  it("écrit la modification quand personne n'a écrit entre-temps", async () => {
    const b = base(["a"]);
    const r = await ecrireSurDernier(b.lire, b.ecrireSi, (cur) => [...((cur as string[]) ?? []), "b"]);
    expect(r).toEqual({ etat: "ok", valeur: ["a", "b"] });
    expect(b.valeur).toEqual(["a", "b"]);
  });

  it("garde l'ajout de l'autre poste : la modification est réappliquée sur sa version", async () => {
    const b = base([{ id: "1", nom: "Modèle A" }]);
    let premier = true;
    const r = await ecrireSurDernier(
      async () => {
        const lu = await b.lire();
        // Gianni enregistre son modèle juste après la lecture de Marc.
        if (premier) b.ecrireAilleurs([...(lu as object[]), { id: "2", nom: "Modèle de Gianni" }]);
        premier = false;
        return lu;
      },
      b.ecrireSi,
      (cur) => [...((cur as object[]) ?? []), { id: "3", nom: "Modèle de Marc" }],
    );
    expect(r.etat).toBe("ok");
    expect((b.valeur as { id: string }[]).map((x) => x.id)).toEqual(["1", "2", "3"]);
  });

  it("une coche de l'autre poste dans la même liste n'est pas perdue", async () => {
    const b = base([{ id: "c1", done: {} as Record<string, boolean> }]);
    let premier = true;
    const cocher = (etape: string) => (cur: unknown) =>
      (cur as { id: string; done: Record<string, boolean> }[]).map((c) => ({ ...c, done: { ...c.done, [etape]: true } }));
    await ecrireSurDernier(
      async () => {
        const lu = await b.lire();
        if (premier) b.ecrireAilleurs(cocher("brief")(lu));
        premier = false;
        return lu;
      },
      b.ecrireSi,
      cocher("contrat"),
    );
    expect(b.valeur).toEqual([{ id: "c1", done: { brief: true, contrat: true } }]);
  });

  it("renonce sans rien écrire quand la modification rend undefined", async () => {
    const b = base({ "2026-12": { n: 1 } });
    const r = await ecrireSurDernier(b.lire, b.ecrireSi, () => undefined);
    expect(r).toEqual({ etat: "annule" });
    expect(b.ecritures).toBe(0);
  });

  it("s'arrête après 3 essais si la clé change à chaque fois", async () => {
    let n = 0;
    const r = await ecrireSurDernier(
      async () => 0,
      async (): Promise<ReponseSi> => ({ ok: false, actuel: ++n }),
      (cur) => (cur as number) + 100,
    );
    expect(r).toEqual({ etat: "conflit", actuel: 3 });
  });

  it("une lecture ou une écriture ratée donne « erreur », sans écrire", async () => {
    const lectureRatee = await ecrireSurDernier(
      async () => {
        throw new Error("réseau");
      },
      async (): Promise<ReponseSi> => ({ ok: true }),
      () => 1,
    );
    expect(lectureRatee).toEqual({ etat: "erreur" });
    const ecritureRatee = await ecrireSurDernier(async () => 0, async (): Promise<ReponseSi> => ({ erreur: true }), () => 1);
    expect(ecritureRatee).toEqual({ etat: "erreur" });
    const ecritureQuiPlante = await ecrireSurDernier(
      async () => 0,
      async (): Promise<ReponseSi> => {
        throw new Error("réseau");
      },
      () => 1,
    );
    expect(ecritureQuiPlante).toEqual({ etat: "erreur" });
  });

  it("une valeur absente arrive à la modification comme undefined (jamais null)", async () => {
    const vus: unknown[] = [];
    const b = base(null);
    await ecrireSurDernier(b.lire, b.ecrireSi, (cur) => {
      vus.push(cur);
      return ["x"];
    });
    expect(vus).toEqual([undefined]);
    expect(b.valeur).toEqual(["x"]);
  });
});

describe("memeValeur", () => {
  it("ignore l'ordre des clés, pas celui des listes", () => {
    expect(memeValeur({ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 })).toBe(true);
    expect(memeValeur([1, 2], [2, 1])).toBe(false);
  });
  it("absente, undefined et null se valent", () => {
    expect(memeValeur(undefined, null)).toBe(true);
    expect(memeValeur(null, undefined)).toBe(true);
    expect(memeValeur(null, {})).toBe(false);
    expect(memeValeur(0, null)).toBe(false);
  });
});

describe("diffObjet", () => {
  it("donne les entrées ajoutées, changées et retirées", () => {
    const avant = { marc: { taux: 20 }, lea: { taux: 15 }, sam: { taux: 10 } };
    const apres = { marc: { taux: 25 }, lea: { taux: 15 }, zoe: { taux: 30 } };
    expect(diffObjet(avant, apres)).toEqual({ set: { marc: { taux: 25 }, zoe: { taux: 30 } }, remove: ["sam"] });
  });
  it("rien à écrire quand rien ne change", () => {
    expect(diffObjet({ a: { x: 1, y: 2 } }, { a: { y: 2, x: 1 } })).toEqual({ set: {}, remove: [] });
  });
  it("une valeur absente ou illisible compte comme un objet vide", () => {
    expect(diffObjet(undefined, { a: 1 })).toEqual({ set: { a: 1 }, remove: [] });
    expect(diffObjet(["liste"], { a: 1 })).toEqual({ set: { a: 1 }, remove: [] });
  });
});
