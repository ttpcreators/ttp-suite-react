import { describe, expect, it } from "vitest";
import { DOSSIER_PRIVE_TOOLS } from "./dossierPrive.ts";

type L = Record<string, unknown>;
function base() {
  const t: Record<string, L[]> = { creators: [{ id: "c1", name: "NOVA EXEMPLE" }], dossiers_createurs: [], releves_createurs: [] };
  const from = (nom: string) => {
    const f: ((l: L) => boolean)[] = [];
    let patch: L | null = null, neuve: L | null = null, un = false;
    const q: L = {};
    for (const m of ["select", "order", "limit"]) q[m] = () => q;
    Object.assign(q, {
      eq: (c: string, v: unknown) => (f.push((l) => l[c] === v), q), update: (p: L) => ((patch = p), q), insert: (l: L) => ((neuve = l), q), maybeSingle: () => ((un = true), q),
      then: (g: (r: unknown) => unknown) => {
        let r = t[nom].filter((l) => f.every((x) => x(l)));
        if (neuve) { r = [{ version: 1, ...neuve }]; t[nom].push(r[0]); }
        if (patch) r.forEach((l) => Object.assign(l, patch, { version: Number(l.version) + 1 }));
        return Promise.resolve({ data: un ? (r[0] ?? null) : r, error: null }).then(g);
      },
    });
    return q;
  };
  return { t, lance: (nom: string, a: L) => DOSSIER_PRIVE_TOOLS.find((x) => x.name === nom)!.run({ from } as never, {} as never, a) };
}

describe("dossier privé (connecteur)", () => {
  it("est réservé aux fondateurs, lecture comprise", () => {
    expect(DOSSIER_PRIVE_TOOLS.every((x) => x.founder)).toBe(true);
    expect(DOSSIER_PRIVE_TOOLS.filter((x) => x.write).map((x) => x.name)).toEqual(["ecrire_dossier_prive", "noter_releve"]);
  });
  it("écrit, complète et relit", async () => {
    const b = base();
    expect((await b.lance("dossier_prive", { createur: "Nova Exemple" })).text).toContain("Pas encore de dossier");
    await b.lance("ecrire_dossier_prive", { createur: "Nova Exemple", parties: { voix: "Posée" }, sources: [{ lien: "https://www.instagram.com/reel/a/", quoi: "Voix off" }] });
    await b.lance("ecrire_dossier_prive", { createur: "Nova Exemple", parties: { formats: "Sketchs" } });
    const r = (await b.lance("dossier_prive", { createur: "Nova Exemple" })).text;
    expect(r).toContain("Posée");
    expect(r).toContain("Sketchs");
    expect(b.t.dossiers_createurs).toHaveLength(1);
  });
  it("refuse un relevé sans période, sans valeur ou daté dans le futur", async () => {
    const b = base(), ok = { createur: "Nova Exemple", reseau: "instagram", chiffre: "vues", valeur: 1000, periode: "30 jours", date: "2026-12-26" };
    for (const mauvais of [{ periode: "" }, { valeur: undefined }, { date: "2099-01-01" }, { date: "hier" }, { chiffre: "portee" }]) expect((await b.lance("noter_releve", { ...ok, ...mauvais })).isError).toBe(true);
    expect(b.t.releves_createurs).toHaveLength(0);
    expect((await b.lance("noter_releve", ok)).text).toContain("Aucune capture rangée");
    await b.lance("noter_releve", { ...ok, valeur: 500, date: "2026-11-26" });
    expect((await b.lance("dossier_prive", { createur: "Nova Exemple" })).text).toContain("1000 (30 jours), relevé le 2026-12-26");
  });
});
