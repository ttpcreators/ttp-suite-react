import { describe, expect, it } from "vitest";
import { derniereFacture, encaissePourToi, gainsSummary, invoiceNet, invoiceTone, partyBrand, realGains, type GainInvoice } from "./creatorGains";

const NOW = new Date(2026, 9, 20, 9, 30);
const inv = (over: Partial<GainInvoice>): GainInvoice => ({ ref: "F1", party: "JNPR", amount: "100", date: null, status: "attente", ...over });

describe("gains du créateur", () => {
  it("pastilles : payé, en attente, en retard (argent seulement), en préparation", () => {
    expect(invoiceTone(inv({ status: "payee" }), NOW)).toEqual({ tone: "ok", label: "Payée" });
    expect(invoiceTone(inv({ status: "attente", date: "2026-11-01" }), NOW)).toEqual({ tone: "wait", label: "En attente" });
    expect(invoiceTone(inv({ status: "attente", date: "2026-10-01" }), NOW)).toEqual({ tone: "late", label: "En retard" });
    expect(invoiceTone(inv({ status: "retard" }), NOW).tone).toBe("late");
    expect(invoiceTone(inv({ status: "brouillon" }), NOW)).toEqual({ tone: "closed", label: "En préparation" });
    expect(invoiceTone(inv({ status: "annulee" }), NOW)).toEqual({ tone: "closed", label: "Annulée" });
  });

  it("totaux : encaissé, à recevoir, en préparation, facturé hors brouillons", () => {
    const s = gainsSummary(
      [
        inv({ status: "payee", amount: "680" }),
        inv({ status: "attente", amount: "200", date: "2026-11-01" }),
        inv({ status: "attente", amount: "480", date: "17/09/2026" }),
        inv({ status: "retard", amount: "50", party: "JNPR" }),
        inv({ status: "brouillon", amount: "300", party: "Seoni" }),
        inv({ status: "annulee", amount: "999", party: "Annulée" }),
      ],
      NOW,
    );
    expect(s.cashed).toBe(680);
    expect(s.pending).toBe(200);
    expect(s.late).toBe(530);
    expect(s.toReceive).toBe(730);
    expect(s.upcoming).toBe(300);
    expect(s.billed).toBe(1410);
    expect(s.lateParties).toEqual(["JNPR"]);
  });

  it("aucune facture : tout à zéro", () => {
    expect(gainsSummary([], NOW)).toEqual({ cashed: 0, pending: 0, late: 0, toReceive: 0, upcoming: 0, billed: 0, lateParties: [] });
  });
});

describe("gains nets du créateur", () => {
  it("part nette = brut moins la commission, rien sous le seuil", async () => {
    const { netShare } = await import("./creatorGains");
    expect(netShare(1000, 20)).toBe(800);
    expect(netShare(80, 20)).toBe(80);
  });
  it("statuts en mots simples et totaux nets", async () => {
    const { netGains, payoutStatus } = await import("./creatorGains");
    expect(payoutStatus({ status: "payee" }).label).toBe("Versé");
    expect(payoutStatus({ status: "retard" }).label).toBe("En cours");
    expect(payoutStatus({ status: "brouillon" }).label).toBe("À venir");
    const g = netGains(
      [
        inv({ status: "brouillon", amount: "500", party: "Seoni" }),
        inv({ status: "payee", amount: "1000", party: "Nike" }),
        inv({ status: "payee", amount: "200", party: "Asics" }),
        inv({ status: "retard", amount: "300", party: "JNPR" }),
      ],
      20,
      NOW,
    );
    expect(g).toEqual({ coming: 400 + 240, paid: 800 + 160, late: 240, last: { amount: 800, party: "Nike" } });
  });
});

describe("vrais versements (creator-report)", () => {
  const NOW = new Date(2026, 9, 22);
  const invs = [
    { id: "a", ref: "1", party: "Nike", amount: "1000", date: "2026-10-30", status: "attente" },
    { id: "b", ref: "2", party: "Asics", amount: "500", date: "2026-09-01", status: "payee" },
    { id: "c", ref: "3", party: "Hoka", amount: "1210", date: "2026-08-01", status: "payee" },
  ];
  it("net exact pour une facture détaillée (commission sur le HT, taux de la facture)", () => {
    const details = { c: { items: [{ id: "x", label: "", qty: 1, unit: 1000 }], franchise: false, vatRate: 21, commissionRate: 10 } };
    expect(invoiceNet(invs[2], details, 20)).toBe(900);
    expect(invoiceNet(invs[1], details, 20)).toBe(400);
  });
  it("en cours = dû moins versé, à venir = factures pas encore payées", () => {
    const details = { c: { items: [{ id: "x", label: "", qty: 1, unit: 1000 }], franchise: false, vatRate: 21, commissionRate: 10 } };
    const g = realGains(invs, details, [{ id: "p1", date: "2026-09-10", amount: 600, note: "Virement Hoka" }], 20, NOW);
    expect(g.paid).toBe(600);
    expect(g.owed).toBe(700); // 900 + 400 dû, 600 versé
    expect(g.coming).toBe(700 + 800);
    expect(g.last).toEqual({ amount: 600, party: "Virement Hoka" });
    expect(g.lines.map((l) => [l.status, l.amount])).toEqual([["encours", 700], ["avenir", 800], ["verse", 600]]);
  });
});

describe("marque seule d'une facture", () => {
  it("retire son prénom, accents et casse compris", () => {
    expect(partyBrand("Gymshark x Lea", "lea martin")).toBe("Gymshark");
    expect(partyBrand("Hoka x Léa", "lea martin")).toBe("Hoka");
    expect(partyBrand("Hoka X LÉA MARTIN", "Léa Martin")).toBe("Hoka");
    expect(partyBrand("Alo×Léa", "lea")).toBe("Alo");
  });
  it("ne coupe jamais une marque qui contient « x » ni le prénom d'un autre", () => {
    expect(partyBrand("Max Lea", "lea martin")).toBe("Max Lea");
    expect(partyBrand("Nike x Leane", "lea martin")).toBe("Nike x Leane");
    expect(partyBrand("x Lea", "lea")).toBe("x Lea");
    expect(partyBrand(null, "lea")).toBe("");
  });
});

describe("facture annulée (audit 2026-11-11)", () => {
  const NOW = new Date(2026, 10, 11);
  it("ne compte ni dans « à venir » ni dans les lignes de versements", async () => {
    const { netGains } = await import("./creatorGains");
    const invs = [
      { id: "a", ref: "2026-190", party: "Nike", amount: "1 000,00 €", date: "2026-12-01", status: "annulee" },
      { id: "b", ref: "2026-191", party: "Hoka", amount: "500", date: "2026-12-05", status: "attente" },
    ];
    const g = realGains(invs, {}, [], 20, NOW);
    expect(g.coming).toBe(400);
    expect(g.lines.map((l) => l.key)).toEqual(["inv:b"]);
    expect(netGains(invs, 20, NOW).coming).toBe(400);
  });
});

describe("mêmes montants que la page Reversements (audit 2026-11-11)", () => {
  const line = [{ id: "x", label: "", qty: 1, unit: 1000 }];
  it("facture en dollars : part du créateur en euros, au taux de la facture", () => {
    const inv = { id: "u", ref: "1", party: "Nike", amount: "900,00 €", date: "2026-10-30", status: "payee" };
    expect(invoiceNet(inv, { u: { items: line, franchise: true, commissionRate: 20, currency: "USD", fxRate: 0.9 } }, 20)).toBe(720);
  });
  it("facture au nom du créateur (mandat) : la TVA lui revient aussi", () => {
    const inv = { id: "m", ref: "2", party: "Hoka", amount: "1 200,00 €", date: "2026-10-30", status: "payee" };
    expect(invoiceNet(inv, { m: { items: line, franchise: false, vatRate: 20, commissionRate: 20, onBehalf: true } }, 20)).toBe(1000);
    expect(invoiceNet(inv, { m: { items: line, franchise: false, vatRate: 20, commissionRate: 20 } }, 20)).toBe(800);
  });
});

describe("factures sans reversement (audit 2026-11-22)", () => {
  it("commission ou marque qui paie le créateur : ni dû, ni à venir", () => {
    const NOW = new Date(2026, 10, 22);
    const invs = [
      { id: "a", ref: "1", party: "Nike", amount: "1000", date: "2026-11-01", status: "payee" },
      { id: "b", ref: "2", party: "Commission", amount: "200", date: "2026-11-01", status: "payee" },
      { id: "c", ref: "3", party: "Hoka", amount: "500", date: "2026-12-01", status: "attente" },
    ];
    const g = realGains(invs, {}, [], 20, NOW, new Set(["b", "c"]));
    expect(g.owed).toBe(800);
    expect(g.coming).toBe(800);
    expect(g.lines.map((l) => l.key)).toEqual(["owed"]);
  });
});

describe("« Dernière facture » de l'Accueil (facture de l'agence à la marque)", () => {
  // Noms et montants fictifs.
  const last = (over: Partial<GainInvoice> = {}): GainInvoice => ({ ref: "F-0042", party: "Marque Test x Léa", amount: "1000", date: "2026-12-12", status: "attente", ...over });

  it("affiche la marque seule et la part nette du créateur, comme « Tu vas toucher »", () => {
    const d = derniereFacture({ invoices: [last(), last({ ref: "F-0041", party: "Autre" })], creatorName: "LEA TEST", ratePct: 20 });
    expect(d?.brand).toBe("Marque Test");
    expect(d?.part).toBe(800);
    expect(d?.inv.ref).toBe("F-0042");
  });

  it("prend le détail exact de creator-report quand il est lu (taux de la facture)", () => {
    const d = derniereFacture({
      invoices: [last()],
      creatorName: "Léa Test",
      ratePct: 20,
      money: {
        invoices: [{ id: "i1", ref: "F-0042", party: "Marque Test x Léa", amount: "1200", date: null, status: "attente" }],
        details: { i1: { items: [{ id: "a", label: "Reel", qty: 1, unit: 1000 }], franchise: false, vatRate: 20, commissionRate: 25 } },
      },
    });
    expect(d?.part).toBe(750);
  });

  it("pas de part pour une facture sans reversement par l'agence (commission, la marque paie le créateur)", () => {
    const d = derniereFacture({
      invoices: [last()],
      creatorName: "Léa Test",
      ratePct: 20,
      money: { invoices: [{ id: "i1", ref: "F-0042", party: "Marque Test", amount: "1000", date: null, status: "attente" }], details: {}, noPayout: ["i1"] },
    });
    expect(d?.brand).toBe("Marque Test");
    expect(d?.part).toBeNull();
  });

  it("sans référence connue de creator-report : le taux de sa fiche ; montant illisible : pas de part", () => {
    const money = { invoices: [{ id: "i9", ref: "AUTRE", party: "X", amount: "50", date: null, status: "payee" }], details: {} };
    expect(derniereFacture({ invoices: [last()], creatorName: "Léa", ratePct: 20, money })?.part).toBe(800);
    expect(derniereFacture({ invoices: [last({ ref: null })], creatorName: "Léa", ratePct: 20, money })?.part).toBe(800);
    expect(derniereFacture({ invoices: [last({ amount: "à définir" })], creatorName: "Léa", ratePct: 20 })?.part).toBeNull();
  });

  it("pas de part pour une facture annulée : elle ne sera jamais payée (marque et pastille gardées)", () => {
    const d = derniereFacture({ invoices: [last({ status: "annulee" }), last({ ref: "F-0041" })], creatorName: "Léa Test", ratePct: 20 });
    expect(d?.inv.ref).toBe("F-0042");
    expect(d?.brand).toBe("Marque Test");
    expect(d?.part).toBeNull();
    // Même avec le détail de creator-report, qui sait qu'elle est annulée.
    const lue = derniereFacture({
      invoices: [last()],
      creatorName: "Léa Test",
      ratePct: 20,
      money: { invoices: [{ id: "i1", ref: "F-0042", party: "Marque Test", amount: "1000", date: null, status: "annulee" }], details: {} },
    });
    expect(lue?.part).toBeNull();
  });

  it("aucune facture : rien", () => {
    expect(derniereFacture({ invoices: [], creatorName: "Léa", ratePct: 20 })).toBeNull();
  });
});

describe("encaissePourToi (vignette « Encaissé pour toi »)", () => {
  const payee = (over: Partial<GainInvoice> = {}): GainInvoice => inv({ status: "payee", amount: "1000", ...over });

  it("part nette des factures payées (taux de sa fiche), pas le brut facturé à la marque", () => {
    const v = encaissePourToi({ invoices: [payee(), payee({ ref: "F2", amount: "500" }), inv({ status: "attente", amount: "900" })], ratePct: 20 });
    expect(v).toBe(1200);
  });

  it("ignore les annulées et les brouillons", () => {
    expect(encaissePourToi({ invoices: [payee({ status: "annulee" }), payee({ status: "brouillon" })], ratePct: 20 })).toBe(0);
  });

  it("avec creator-report : même calcul que la page Gains (détail exact, sans les factures sans reversement)", () => {
    const money = {
      invoices: [
        { id: "a", ref: "F1", party: "M", amount: "1000", date: null, status: "payee" },
        { id: "b", ref: "F2", party: "M", amount: "1000", date: null, status: "payee" },
        { id: "c", ref: "F3", party: "M", amount: "1000", date: null, status: "attente" },
        { id: "d", ref: "F4", party: "M", amount: "1000", date: null, status: "payee" },
      ],
      details: { b: { items: [{ id: "l1", label: "Post", qty: 1, unit: 1000 }], franchise: true, commissionRate: 10 } },
      noPayout: ["d"],
    };
    const v = encaissePourToi({ invoices: [], ratePct: 20, money });
    expect(v).toBe(800 + 900);
    // Identique au « dû » de realGains (versé + en cours, sans virement).
    const r = realGains(money.invoices, money.details, [], 20, NOW, new Set(money.noPayout));
    expect(v).toBe(r.owed);
  });
});
