import { describe, expect, it } from "vitest";
import { MEMOIRE_AGENCE_TOOLS } from "./memoireAgence.ts";

// Règles et décideurs inventés.
type L = Record<string, unknown>;
const regle = { id: "aaaaaaaa-0000-4000-8000-000000000001", portee: "agence", cible: null, sujet: "Prix", regle: "Ancienne", debut: null, fin: null, decide_par: "Léa", decide_le: "2027-01-01", source: null, close_le: null };

function base() {
  const ecrits: L[] = [];
  const from = () => {
    let neuf: L = {};
    const q: L = {};
    for (const m of ["select", "order", "limit", "eq"]) q[m] = () => q;
    Object.assign(q, {
      insert: (l: L) => (ecrits.push(l), (neuf = l), q),
      update: (l: L) => (ecrits.push(l), (neuf = l), q),
      single: () => Promise.resolve({ data: { ...regle, ...neuf }, error: null }),
      then: (g: (r: unknown) => unknown) => Promise.resolve({ data: [regle], error: null }).then(g),
    });
    return q;
  };
  const lance = (nom: string, a: L) => MEMOIRE_AGENCE_TOOLS.find((x) => x.name === nom)!.run({ from } as never, {} as never, a);
  return { ecrits, lance };
}

describe("une règle de l'agence est gardée entière", () => {
  const longue = `${"Une phrase de la règle. ".repeat(140)}La fin compte aussi.`; // plus de 3 000 signes
  it("une longue règle garde sa dernière phrase, neuve ou corrigée", async () => {
    const b = base();
    await b.lance("noter_regle", { portee: "agence", sujet: "Pages de vente", regle: longue, decide_par: "Léa" });
    await b.lance("changer_regle", { id: "aaaaaaaa", regle: longue });
    expect(b.ecrits.map((l) => l.regle)).toEqual([longue, longue]);
  });
  it("trop longue : refusée, jamais coupée en silence", async () => {
    const b = base();
    for (const [nom, a] of [["noter_regle", { portee: "agence", sujet: "Prix", decide_par: "Léa" }], ["changer_regle", { id: "aaaaaaaa" }]] as const) {
      const r = await b.lance(nom, { ...a, regle: "x".repeat(4001) });
      expect(r.isError).toBe(true);
      expect(r.text).toMatch(/Règle trop longue : 4001 signes/);
    }
    expect(b.ecrits).toEqual([]);
  });
});
