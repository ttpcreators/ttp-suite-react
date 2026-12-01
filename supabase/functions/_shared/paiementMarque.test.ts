import { describe, expect, it } from "vitest";
import { lignePaiement } from "./paiementMarque.ts";

describe("comment une marque paie", () => {
  const maintenant = Date.parse("2026-12-01");
  it("calcule le délai moyen et les factures dues", () => {
    const l = lignePaiement([
      { amount: 1000, date: "2026-09-01", paid_at: "2026-10-01", status: "payée" },
      { amount: 500, date: "2026-10-01", paid_at: "2026-10-21", status: "payée" },
      { amount: 800, date: "2026-10-15", status: "envoyée" },
    ], maintenant);
    expect(l).toContain("paie en 25 jours en moyenne (2 facture(s) payée(s))");
    expect(l).toContain("1 facture(s) de plus de 30 jours");
    expect(l).toMatch(/2\s300 € facturés/);
  });
  it("ne dit rien sans facture", () => {
    expect(lignePaiement([], maintenant)).toBeNull();
  });
});
