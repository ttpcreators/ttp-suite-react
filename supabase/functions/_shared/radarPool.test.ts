import { describe, expect, it } from "vitest";
import { choisirPool, dernierEssai, type ComptePool, type LectureConnue } from "./radarPool.ts";

// Comptes fictifs (dépôt public : aucune vraie personne).
const NOW = Date.parse("2026-12-07T12:00:00Z");
const ilYa = (jours: number) => new Date(NOW - jours * 86_400_000).toISOString();

const pool = (username: string, statut: string | null, ajoute = ilYa(60)): ComptePool => ({ username, statut, ajoute });

function lectures(m: Record<string, LectureConnue>) {
  return (u: string) => m[u];
}

describe("dernierEssai", () => {
  it("prend la lecture réussie, ou l'échec s'il est plus récent", () => {
    expect(dernierEssai(undefined)).toBeNull();
    expect(dernierEssai({ scanned_at: ilYa(3), at: ilYa(1), why: null })).toBe(Date.parse(ilYa(3)));
    expect(dernierEssai({ scanned_at: ilYa(3), at: ilYa(1), why: "prive" })).toBe(Date.parse(ilYa(1)));
    expect(dernierEssai({ scanned_at: null, at: ilYa(2), why: "introuvable" })).toBe(Date.parse(ilYa(2)));
    expect(dernierEssai({ scanned_at: null, at: ilYa(2), why: null })).toBeNull();
  });
});

describe("choisirPool", () => {
  it("ne relit jamais un compte écarté", () => {
    const r = choisirPool([pool("zzz_ecartee", "ecarte")], lectures({}), new Set(), 40, NOW);
    expect(r).toEqual([]);
  });

  it("ne relit pas un compte lu il y a moins de 7 jours", () => {
    const r = choisirPool(
      [pool("zzz_a", "contacter"), pool("zzz_b", null)],
      lectures({ zzz_a: { scanned_at: ilYa(1), at: ilYa(1), why: null }, zzz_b: { scanned_at: ilYa(6.9), at: ilYa(6.9), why: null } }),
      new Set(),
      40,
      NOW,
    );
    expect(r).toEqual([]);
  });

  it("met en tête un compte jamais lu depuis son ajout, puis les pistes suivies, puis les autres", () => {
    const r = choisirPool(
      [
        pool("zzz_obs", "observation"),
        pool("zzz_sans", null),
        pool("zzz_contacter", "contacter"),
        pool("zzz_nouvelle", null, ilYa(1)),
        pool("zzz_jamais", null),
      ],
      lectures({
        zzz_obs: { scanned_at: ilYa(20), at: ilYa(20), why: null },
        zzz_sans: { scanned_at: ilYa(8), at: ilYa(8), why: null },
        zzz_contacter: { scanned_at: ilYa(8), at: ilYa(8), why: null },
        zzz_nouvelle: { scanned_at: ilYa(30), at: ilYa(30), why: null }, // lue avant l'ajout
      }),
      new Set(),
      40,
      NOW,
    );
    expect(r).toEqual(["zzz_jamais", "zzz_nouvelle", "zzz_contacter", "zzz_obs", "zzz_sans"]);
  });

  it("attend 7 jours avant de réessayer un compte en erreur", () => {
    const k = { zzz_prive: { scanned_at: ilYa(40), at: ilYa(2), why: "prive" } };
    expect(choisirPool([pool("zzz_prive", null)], lectures(k), new Set(), 40, NOW)).toEqual([]);
    const k2 = { zzz_prive: { scanned_at: ilYa(40), at: ilYa(9), why: "prive" } };
    expect(choisirPool([pool("zzz_prive", null)], lectures(k2), new Set(), 40, NOW)).toEqual(["zzz_prive"]);
  });

  it("ignore les comptes exclus (roster) et respecte le maximum", () => {
    const comptes = Array.from({ length: 10 }, (_, i) => pool(`zzz_${i}`, null));
    const r = choisirPool(comptes, lectures({}), new Set(["zzz_0"]), 3, NOW);
    expect(r).toHaveLength(3);
    expect(r).not.toContain("zzz_0");
    expect(choisirPool(comptes, lectures({}), new Set(), 0, NOW)).toEqual([]);
  });

  it("prend un compte en double une seule fois, écarté seulement si toutes ses fiches le sont", () => {
    const vieux = { zzz_double: { scanned_at: ilYa(10), at: ilYa(10), why: null } };
    expect(choisirPool([pool("zzz_double", "ecarte"), pool("ZZZ_Double", "contacter")], lectures(vieux), new Set(), 40, NOW)).toEqual(["zzz_double"]);
    expect(choisirPool([pool("zzz_double", "contacter"), pool("zzz_double", "ecarte")], lectures(vieux), new Set(), 40, NOW)).toEqual(["zzz_double"]);
    expect(choisirPool([pool("zzz_double", "ecarte"), pool("zzz_double", "ecarte")], lectures(vieux), new Set(), 40, NOW)).toEqual([]);
  });

  it("supporte une date d'ajout absente ou illisible", () => {
    const r = choisirPool([pool("zzz_x", null, "pas une date"), { username: "zzz_y", statut: null, ajoute: null }],
      lectures({ zzz_x: { scanned_at: ilYa(2), at: ilYa(2), why: null } }), new Set(), 40, NOW);
    expect(r).toEqual(["zzz_y"]);
  });
});
