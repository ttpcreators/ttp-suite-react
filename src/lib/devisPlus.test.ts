import { describe, expect, it } from "vitest";
import { DEFAULT_TARIF_GRID } from "../../supabase/functions/_shared/tarif.ts";
import { acompte, alertePrix, baseHorsOptions, devisOptions, marqueNouvelle, OPTION_PREFIX, relancesAFaire } from "./devisPlus";

describe("devisPlus", () => {
  it("options chiffrées en % de la base, sans compter les options déjà ajoutées", () => {
    const items = [
      { label: "Reel Instagram", qty: 2, unit: 500 },
      { label: `${OPTION_PREFIX}lien en bio ou code promo`, qty: 1, unit: 100 },
    ];
    const base = baseHorsOptions(items);
    expect(base).toBe(1000);
    const opts = devisOptions(DEFAULT_TARIF_GRID, base);
    expect(opts.find((o) => o.id === "droits3")?.amount).toBe(Math.round((1000 * DEFAULT_TARIF_GRID.rightsPct) / 100));
    expect(opts.find((o) => o.id === "rush")?.label).toContain(`${DEFAULT_TARIF_GRID.rushDays} jours`);
    expect(devisOptions(DEFAULT_TARIF_GRID, 0)).toEqual([]);
  });

  it("alerte sous le plancher, puis sous le minimum de l'agence", () => {
    expect(alertePrix(300, { floor: 200, contents: 2 })).toContain("plancher");
    expect(alertePrix(450, { floor: 200, contents: 2 })).toContain("minimum");
    expect(alertePrix(800, { floor: 200, contents: 2 })).toBeNull();
    expect(alertePrix(0, {})).toBeNull();
  });

  it("marque nouvelle = aucune facture payée à son nom", () => {
    expect(marqueNouvelle("Nike", ["Adidas France", null])).toBe(true);
    expect(marqueNouvelle("Nike", ["NIKE France SAS"])).toBe(false);
    expect(marqueNouvelle("", [])).toBe(false);
  });

  it("acompte en % du devis", () => {
    expect(acompte(50, 1000, 1200)).toEqual({ ht: 500, ttc: 600 });
    expect(acompte(150, 1000, 1200)).toEqual({ ht: 1000, ttc: 1200 });
  });

  it("relances dues, sans celles déjà faites", () => {
    const q = (id: string, ref: string, sentAt: string, relances?: string[]) => ({ id, ref, status: "envoye", sentAt, relances });
    const out = relancesAFaire([q("a", "D-1", "2026-12-01"), q("b", "D-2", "2026-12-01", ["J+2"]), q("c", "D-3", "2026-11-28")], "2026-12-03");
    expect(out.map((x) => [x.id, x.relance])).toEqual([
      ["c", "J+5"],
      ["a", "J+2"],
    ]);
  });
});
