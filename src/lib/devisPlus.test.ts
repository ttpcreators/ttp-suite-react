import { describe, expect, it } from "vitest";
import { DEFAULT_TARIF_GRID } from "../../supabase/functions/_shared/tarif.ts";
import { acompte, acomptesDuDevis, alertePrix, baseHorsOptions, devisOptions, lignesAcompte, marqueNouvelle, OPTION_PREFIX, relancesAFaire } from "./devisPlus";
import { totalsOf } from "./invoice";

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
    expect(opts.find((o) => o.id === "pub1")).toMatchObject({ amount: 400, hint: "+40 %", label: expect.stringContaining("3 mois, dont 1 offert") });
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

  it("la facture finale retire les acomptes déjà facturés, pas ceux annulés ni ceux d'un autre devis", () => {
    const ligne = (unit: number) => [{ id: "l", label: "Acompte", qty: 1, unit }];
    const factures = [
      { id: "a", ref: "2026-014", status: "payee" },
      { id: "b", ref: "2026-015", status: "annulee" },
      { id: "c", ref: null, status: "brouillon" },
      { id: "d", ref: "2026-016", status: "attente" },
    ];
    const details = {
      a: { acompteDevis: "q1", items: ligne(500), issueDate: "2026-12-12" },
      b: { acompteDevis: "q1", items: ligne(500) },
      c: { acompteDevis: "q2", items: ligne(300) },
      d: { items: ligne(900) },
    };
    const acomptes = acomptesDuDevis("q1", factures, details);
    expect(acomptes).toEqual([{ id: "a", ref: "2026-014", le: "2026-12-12", ht: 500 }]);
    // Acompte encore en brouillon : pas de numéro à citer, la page demande de l'émettre d'abord.
    expect(acomptesDuDevis("q2", factures, details)[0].ref).toBe("");
    const finale = totalsOf([...ligne(1000), ...lignesAcompte(acomptes)], false, 20, 20);
    expect(finale).toMatchObject({ ht: 500, tva: 100, ttc: 600, commission: 100 });
    expect(lignesAcompte(acomptes)[0].label).toContain("2026-014");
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
