import { describe, expect, it } from "vitest";
import { owedByCollab, owedForCollab, owedPhrase, owedTotal, type OwedInvoice, type OwedLine } from "./creatorOwed";

const inv = (id: string, over: Partial<OwedInvoice>): OwedInvoice => ({ id, ref: id, party: "Marque Test", amount: "1000", date: "2026-11-30", status: "attente", ...over });
const collabs = [
  { id: "c1", brand: "Alpha" },
  { id: "c2", brand: "Bravo" },
];

describe("ce qu'on doit au créateur, collab par collab", () => {
  it("la marque n'a pas payé : montant net et échéance", () => {
    const l = owedByCollab({ invoices: [inv("f1", { collab_id: "c1" })], details: {}, payouts: [], ratePct: 20, collabs });
    expect(l).toEqual([{ key: "c1:marque", collabId: "c1", brand: "Alpha", amount: 800, status: "marque", date: "2026-11-30" }]);
    expect(owedTotal(l)).toBe(800);
  });

  it("payée par la marque sans virement : le versement arrive, avec le jour du paiement", () => {
    const l = owedByCollab({ invoices: [inv("f1", { collab_id: "c1", status: "payee", paid_at: "2026-11-10T09:00:00Z" })], details: {}, payouts: [], ratePct: 20, collabs });
    expect(l.map((x) => [x.status, x.amount, x.date])).toEqual([["arrive", 800, "2026-11-10"]]);
  });

  it("le jour du paiement se lit à l'heure de Paris : payée le 4 déc. à 0 h 30, pas le 3", () => {
    const apresMinuit = owedByCollab({ invoices: [inv("f1", { collab_id: "c1", status: "payee", paid_at: "2026-12-03T23:30:00Z" })], details: {}, payouts: [], ratePct: 20, collabs });
    expect(apresMinuit.map((x) => [x.status, x.date])).toEqual([["arrive", "2026-12-04"]]);
    // Format renvoyé par PostgREST (décalage explicite) et heure d'été.
    const ete = owedByCollab({ invoices: [inv("f1", { collab_id: "c1", status: "payee", paid_at: "2026-06-30T22:15:00+00:00" })], details: {}, payouts: [], ratePct: 20, collabs });
    expect(ete.map((x) => x.date)).toEqual(["2026-07-01"]);
  });

  it("sans date de paiement (ancienne fonction) : pas de date sur « arrive », jamais l'échéance à la place", () => {
    const l = owedByCollab({ invoices: [inv("f1", { collab_id: "c1", status: "payee", date: "2026-11-01" })], details: {}, payouts: [], ratePct: 20, collabs });
    expect(l.map((x) => [x.status, x.date])).toEqual([["arrive", null]]);
  });

  it("les virements soldent les factures les plus anciennes d'abord, avec leur date", () => {
    const l = owedByCollab({
      invoices: [
        inv("f2", { collab_id: "c2", status: "payee", paid_at: "2026-11-05T09:00:00Z" }),
        inv("f1", { collab_id: "c1", status: "payee", paid_at: "2026-10-01T09:00:00Z" }),
      ],
      details: {},
      payouts: [
        { date: "2026-10-20", amount: 500 },
        { date: "2026-11-02", amount: 500 },
      ],
      ratePct: 20,
      collabs,
    });
    // f1 (800) soldée par 500 + 300 du 2 nov. ; f2 : 200 versés, 600 arrivent.
    expect(l).toEqual([
      { key: "c2:arrive", collabId: "c2", brand: "Bravo", amount: 600, status: "arrive", date: "2026-11-05" },
      { key: "c1:verse", collabId: "c1", brand: "Alpha", amount: 800, status: "verse", date: "2026-11-02" },
      { key: "c2:verse", collabId: "c2", brand: "Bravo", amount: 200, status: "verse", date: "2026-11-02" },
    ]);
    expect(owedTotal(l)).toBe(600);
  });

  it("sans date de paiement (ancienne fonction), l'échéance sert d'ordre", () => {
    const l = owedByCollab({
      invoices: [
        inv("f2", { collab_id: "c2", status: "payee", date: "2026-11-01" }),
        inv("f1", { collab_id: "c1", status: "payee", date: "2026-09-01" }),
      ],
      details: {},
      payouts: [{ date: "2026-09-15", amount: 800 }],
      ratePct: 20,
      collabs,
    });
    expect(l.find((x) => x.status === "verse")?.collabId).toBe("c1");
    expect(l.find((x) => x.status === "arrive")?.collabId).toBe("c2");
  });

  it("ignore les factures annulées et sans reversement ; sans collab, une ligne par facture au nom du client", () => {
    const l = owedByCollab({
      invoices: [inv("f1", { status: "annulee", collab_id: "c1" }), inv("f2", { collab_id: "c2" }), inv("f3", { party: "Charlie" }), inv("f4", { party: "Delta" })],
      details: {},
      payouts: [],
      ratePct: 20,
      collabs,
      skip: new Set(["f2"]),
    });
    expect(l.map((x) => x.brand)).toEqual(["Charlie", "Delta"]);
  });

  it("additionne deux factures d'une même collab, échéance la plus proche", () => {
    const l = owedByCollab({
      invoices: [inv("f1", { collab_id: "c1", date: "2026-12-15" }), inv("f2", { collab_id: "c1", amount: "500", date: "2026-12-01" })],
      details: {},
      payouts: [],
      ratePct: 20,
      collabs,
    });
    expect(l).toHaveLength(1);
    expect(l[0].amount).toBe(1200);
    expect(l[0].date).toBe("2026-12-01");
  });
});

describe("ton paiement, dans la fiche d'une collab", () => {
  const line = (over: Partial<OwedLine>): OwedLine => ({ key: "c1:marque", collabId: "c1", brand: "Alpha", amount: 800, status: "marque", date: null, ...over });
  const fmt = (iso: string) => (iso === "2026-12-12" ? "12 déc." : iso === "2026-12-03" ? "3 déc." : iso === "2026-12-10" ? "10 déc." : "");

  it("garde les lignes de la collab et leur total net", () => {
    const lines = [line({}), line({ key: "c1:verse", status: "verse", amount: 200.5 }), line({ key: "c2:marque", collabId: "c2" })];
    expect(owedForCollab(lines, "c1")).toEqual({ lines: [lines[0], lines[1]], total: 1000.5 });
  });

  it("rien avant la facture, sans montants lus ou sans collab", () => {
    expect(owedForCollab([line({ collabId: "c2" })], "c1")).toBeNull();
    expect(owedForCollab(null, "c1")).toBeNull();
    expect(owedForCollab([line({})], null)).toBeNull();
  });

  it("une phrase datée par état, la date absente n'est pas affichée", () => {
    expect(owedPhrase(line({ date: "2026-12-12" }), fmt, "collab")).toEqual({ key: "La marque n'a pas encore payé · échéance le {date}", vars: { date: "12 déc." } });
    expect(owedPhrase(line({}), fmt, "collab")).toEqual({ key: "La marque n'a pas encore payé", vars: {} });
    expect(owedPhrase(line({ status: "arrive", date: "2026-12-03" }), fmt, "collab")).toEqual({ key: "La marque a payé le {date}, ton versement arrive", vars: { date: "3 déc." } });
    expect(owedPhrase(line({ status: "arrive" }), fmt, "collab").key).toBe("La marque a payé, ton versement arrive");
    expect(owedPhrase(line({ status: "verse", date: "2026-12-10" }), fmt, "collab")).toEqual({ key: "Versé le {date}", vars: { date: "10 déc." } });
    expect(owedPhrase(line({ status: "verse" }), fmt, "collab").key).toBe("Versé");
    // Date illisible : comme absente.
    expect(owedPhrase(line({ status: "arrive", date: "2026-13-40" }), fmt, "collab").key).toBe("La marque a payé, ton versement arrive");
  });

  it("dans Gains, la ligne « arrive » porte aussi sa date", () => {
    expect(owedPhrase(line({ status: "arrive", date: "2026-12-03" }), fmt)).toEqual({ key: "Payée le {date}, ton versement arrive", vars: { date: "3 déc." } });
    expect(owedPhrase(line({ status: "arrive" }), fmt).key).toBe("Payée, ton versement arrive");
    expect(owedPhrase(line({ date: "2026-12-12" }), fmt).key).toBe("La marque n'a pas encore payé · échéance {date}");
  });
});
