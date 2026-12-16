import { describe, expect, it } from "vitest";
import type { InvoiceLine, PendingDeclaration } from "./compta";
import { concentration, delaisParMarque, tresorerie90 } from "./tresorerie";

const line = (id: string, o: Partial<InvoiceLine>): InvoiceLine => ({
  id, collabId: null, creator: "Léa", kind: "marque", mode: "agence", paid: false, day: null,
  ht: 1000, tva: 200, ttc: 1200, commission: 200, cashIn: 0, agencyCA: 0, vatDue: 0, social: 0, owedCreator: 800, tvaHorsRegime: 0, ...o,
});
const decl = (o: Partial<PendingDeclaration>): PendingDeclaration => ({ kind: "urssaf", period: "2026-T4", title: "URSSAF du 4e trimestre 2026", deadline: "2027-01-31", daysLeft: 0, ended: false, late: false, ca: 0, amount: 300, ...o });

describe("tresorerie90", () => {
  it("range entrées et sorties par tranche de 30 jours", () => {
    const t = tresorerie90({
      lines: [
        line("a", {}), // échéance dans 10 j
        line("b", {}), // échéance dans 45 j
        line("c", { mode: "createur" }), // le créateur encaisse : rien pour l'agence
        line("d", {}), // dans 200 j : hors fenêtre
        line("e", { paid: true }),
      ],
      invoices: [
        { id: "a", party: "Nike × Léa", date: "2026-12-11", status: "attente" },
        { id: "b", party: "Adidas × Léa", date: "2027-01-15", status: "attente" },
        { id: "c", party: "Puma × Léa", date: "2026-12-11", status: "attente" },
        { id: "d", party: "Asics × Léa", date: "2027-06-19", status: "attente" },
        { id: "e", party: "Nike × Léa", date: "2026-11-01", status: "payee" },
      ],
      accepted: [{ label: "Devis D-2026-010", ttc: 600, owedCreator: 400 }],
      owedNow: 500,
      pending: [decl({ deadline: "2027-01-31" }), decl({ kind: "tva", amount: 99 })],
      tvaAside: 150,
      today: "2026-12-01",
    });
    expect(t[0]).toMatchObject({ in: 1200, out: 800 + 500 + 150, net: 1200 - 1450 });
    expect(t[1]).toMatchObject({ in: 1200 + 600, out: 800 + 400 });
    expect(t[2]).toMatchObject({ in: 0, out: 300 });
  });
});

describe("concentration et délais", () => {
  it("marque la plus forte sur 12 mois", () => {
    const c = concentration(
      [line("a", { paid: true, day: "2026-10-01", ht: 3000 }), line("b", { paid: true, day: "2026-11-01", ht: 1000 }), line("c", { paid: true, day: "2025-01-01", ht: 9999 })],
      [
        { id: "a", party: "Nike × Léa" },
        { id: "b", party: "Adidas × Léa" },
        { id: "c", party: "Asics × Léa" },
      ],
      "2026-12-01",
    );
    expect(c).toEqual({ brand: "Nike", ht: 3000, total: 4000, share: 75 });
  });

  it("retard moyen après l'échéance, les plus lents d'abord", () => {
    const d = delaisParMarque([
      { id: "1", party: "Nike × Léa", date: "2026-10-01", status: "payee", paid_at: "2026-10-21T10:00:00Z" },
      { id: "2", party: "nike × Tom", date: "2026-11-01", status: "payee", paid_at: "2026-11-01T10:00:00Z" },
      { id: "3", party: "Adidas × Léa", date: "2026-10-01", status: "payee", paid_at: "2026-09-25T10:00:00Z" },
      { id: "4", party: "Puma × Léa", date: "2026-10-01", status: "attente" },
    ]);
    expect(d).toEqual([
      { brand: "Nike", factures: 2, retardMoyen: 10, retardMax: 20 },
      { brand: "Adidas", factures: 1, retardMoyen: 0, retardMax: 0 },
    ]);
  });
});
