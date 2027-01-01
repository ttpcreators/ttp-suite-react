import { describe, expect, it } from "vitest";
import { prixEnsemble, REMISE_MAX, REMISES_ENSEMBLE } from "./prixEnsemble.ts";

describe("prix à plusieurs créateurs", () => {
  it("donne les montants validés le 1er janvier", () => {
    expect(prixEnsemble("un", [5400, 930])).toEqual({ plein: 6330, remisePct: 20, total: 5050, bonus: false });
    expect(prixEnsemble("trois", [16_200, 2790])).toMatchObject({ remisePct: 25, bonus: true });
    expect(prixEnsemble("un", [5400])).toMatchObject({ remisePct: 15, total: 4600, bonus: false });
  });
  it("ne descend jamais sous le plancher du simulateur, quel que soit le prix", () => {
    for (const f of Object.keys(REMISES_ENSEMBLE)) for (let a = 120; a < 20_000; a += 37) for (const l of [[a], [a, 310], [a, 310, 1870]]) {
      const e = prixEnsemble(f, l)!;
      expect(e.total).toBeGreaterThanOrEqual(e.plein * (1 - REMISE_MAX / 100));
      expect(e.total).toBeLessThanOrEqual(e.plein);
    }
  });
  it("un créateur de plus n'est jamais moins remisé", () => {
    for (const r of Object.values(REMISES_ENSEMBLE)) { expect(r[1]).toBeGreaterThanOrEqual(r[0]); expect(r[2]).toBeGreaterThanOrEqual(r[1]); expect(Math.max(...r)).toBeLessThanOrEqual(REMISE_MAX); }
  });
  it("refuse une formule inconnue, un prix manquant ou quatre créateurs", () => {
    expect(prixEnsemble("x", [100])).toBeNull();
    expect(prixEnsemble("un", [100, 0])).toBeNull();
    expect(prixEnsemble("un", [1, 1, 1, 1])).toBeNull();
    expect(prixEnsemble("un", [])).toBeNull();
  });
});
