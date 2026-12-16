import { describe, expect, it } from "vitest";
import { comptaSummary, periodName } from "./compta.ts";

// Même règle que src/lib/compta.ts : une période échue reste à mettre de côté tant que
// « C'est déclaré » n'est pas touché (sauf date limite passée avant le 1er décembre 2026).
const base = {
  details: {},
  payouts: {},
  collabModes: {},
  contractHistory: [],
  rateOf: () => 20,
};
// 1 000 € payés à l'agence (facture au nom de l'agence) : 1 000 € de CA, 258 € de cotisations (BNC).
const inv = (id: string, date: string) => ({ id, amount: "1 000 €", status: "payee", creator: "Léa Test", date });

describe("_shared/compta : déclarations URSSAF (outil compta du connecteur)", () => {
  it("période échue non déclarée : reste à mettre de côté, en retard", () => {
    const c = comptaSummary({ ...base, invoices: [inv("a", "2026-11-10")], settings: {}, today: "2027-02-03" });
    expect(c.aside.urssaf).toBe(258);
    expect(c.declarations).toEqual([{ titre: "URSSAF du 4e trimestre 2026", ca: 1000, cotisations: 258, dateLimite: "2027-01-31", enRetard: true }]);
  });
  it("« C'est déclaré » enregistré : plus rien à mettre de côté ni à déclarer", () => {
    const c = comptaSummary({ ...base, invoices: [inv("a", "2026-11-10")], settings: { "declared:urssaf:2026-T4": { at: "2027-01-10T10:00:00Z" } }, today: "2027-02-03" });
    expect(c.aside.urssaf).toBe(0);
    expect(c.declarations).toEqual([]);
  });
  it("anciennes périodes (date limite avant le 1er décembre 2026) : considérées déclarées", () => {
    const c = comptaSummary({ ...base, invoices: [inv("a", "2026-08-10")], settings: {}, today: "2026-12-05" });
    expect(c.aside.urssaf).toBe(0);
    expect(c.declarations).toEqual([]);
  });
  it("noms de période en clair", () => {
    expect(periodName("2026-T4")).toBe("4e trimestre 2026");
    expect(periodName("2027-T1")).toBe("1er trimestre 2027");
    expect(periodName("2026-10")).toBe("octobre 2026");
  });
});

describe("_shared/compta : TVA facturée alors que l'agence est en franchise", () => {
  const details = { a: { items: [{ qty: 1, unit: 1000 }], franchise: false, vatRate: 20 } };
  const run = (settings: unknown) => comptaSummary({ ...base, details, invoices: [inv("a", "2026-11-10")], settings, today: "2026-12-16" });
  it("sort du disponible tant qu'elle n'est pas « Réglée » (même chiffre que l'app)", () => {
    expect(run({})).toMatchObject({ encaisse: 1200, dispo: -58, aside: { createurs: 800, urssaf: 258, tva: 0, tvaHorsRegime: 200 } });
    expect(run({ "tva-reglee:a": { at: "2026-12-16" } })).toMatchObject({ dispo: 142, aside: { tvaHorsRegime: 0 } });
    expect(run({ vatRegime: "assujetti" }).aside).toMatchObject({ tva: 200, tvaHorsRegime: 0 });
  });
});
