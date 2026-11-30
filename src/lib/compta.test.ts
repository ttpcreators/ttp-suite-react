import { describe, expect, it } from "vitest";
import {
  billingFor, cashModeFor, collabTake, comptaLines, comptePro, declarationTitle, declaredKey, DECLARATIONS_FROM, DEFAULT_SETTINGS, invoiceLine, isDeclared, mandatesFrom,
  periodDeadline, periodEnd, periodName, periodOf, readDeclared, readSettings, recentDeclarations, socialRate, thresholdAlerts,
  type ComptaSettings,
} from "./compta";

const S: ComptaSettings = { ...DEFAULT_SETTINGS }; // BNC 25,6 % + CFP 0,2 %, franchise, trimestre, facture au nom de l'agence
const inv = (id: string, amount: string, status = "payee", extra: Record<string, unknown> = {}) => ({ id, amount, status, creator: "Léa Test", date: "2026-10-10", ...extra });

describe("compta : une facture", () => {
  it("marque encaissée par l'agence (facture au nom de l'agence) : tout le HT est du CA", () => {
    const l = invoiceLine(inv("a", "1 000 €"), { issueDate: "2026-10-05" }, 20, "agence", S);
    expect(l).toMatchObject({ kind: "marque", cashIn: 1000, agencyCA: 1000, commission: 200, owedCreator: 800, vatDue: 0, day: "2026-10-05" });
    expect(l.social).toBe(258); // 1000 × 25,8 %
  });
  it("au nom et pour le compte du créateur (mandat) : seule la commission est du CA", () => {
    const l = invoiceLine(inv("a", "1 000 €"), null, 20, "agence", { ...S, facturation: "mandat" });
    expect(l).toMatchObject({ agencyCA: 200, owedCreator: 800, social: 51.6 });
  });
  it("TVA de la facture : encaissée par l'agence, à reverser à l'État (agence assujettie)", () => {
    const detail = { items: [{ id: "x", label: "Reel", qty: 1, unit: 1000 }], franchise: false, vatRate: 20, commissionRate: 20 };
    const l = invoiceLine(inv("a", "1 200 €"), detail, 20, "agence", { ...S, vatRegime: "assujetti" });
    expect(l).toMatchObject({ ttc: 1200, cashIn: 1200, agencyCA: 1000, vatDue: 200, owedCreator: 800 });
  });
  it("franchise : la TVA d'une ancienne facture n'est pas comptée", () => {
    const detail = { items: [{ id: "x", label: "Reel", qty: 1, unit: 1000 }], franchise: false, vatRate: 20, commissionRate: 20 };
    expect(invoiceLine(inv("a", "1 200 €"), detail, 20, "agence", S).vatDue).toBe(0);
  });
  it("marque qui paie le créateur : rien n'arrive sur le compte de l'agence", () => {
    expect(invoiceLine(inv("a", "1 000 €"), null, 20, "createur", S)).toMatchObject({ cashIn: 0, agencyCA: 0, owedCreator: 0, commission: 200 });
  });
  it("facture de commission au créateur, payée : tout son HT est du CA", () => {
    const l = invoiceLine(inv("c", "200 €", "payee", { creator: null }), { kind: "commission" }, 20, "createur", S);
    expect(l).toMatchObject({ kind: "commission", cashIn: 200, agencyCA: 200, commission: 200, owedCreator: 0 });
  });
  it("facture pas encore payée : rien d'encaissé", () => {
    expect(invoiceLine(inv("a", "1 000 €", "attente"), null, 20, "agence", S)).toMatchObject({ cashIn: 0, agencyCA: 0, social: 0 });
  });
});

describe("compta : compte pro", () => {
  it("solde, à mettre de côté et vraiment disponible", () => {
    const lines = [
      invoiceLine(inv("a", "1 000 €", "payee", { date: "2026-10-01" }), null, 20, "agence", S), // T4 : pas échu au 29 oct.
      invoiceLine(inv("b", "500 €", "payee", { date: "2026-05-01", creator: "Nora Test" }), null, 20, "agence", S), // T2 : échu fin juillet
    ];
    const r = comptePro(lines, { "LÉA TEST": [{ amount: 300 }], "Nora Test": [{ amount: 400 }] }, S, "2026-10-29");
    expect(r.encaisse).toBe(1500);
    expect(r.verse).toBe(700);
    expect(r.solde).toBe(800);
    expect(r.aside.createurs).toBe(500); // Léa : 800 − 300 ; Nora : 400 dû, 400 versé
    expect(r.aside.urssaf).toBe(258); // seul le T4 reste à payer
    expect(r.openPeriods).toEqual(["2026-T4"]);
    expect(r.dispo).toBe(42);
    expect(r.caYear).toBe(1500);
  });
  it("périodes de déclaration", () => {
    expect(periodOf("2026-10-05", "trimestre")).toBe("2026-T4");
    expect(periodOf("2026-10-05", "mois")).toBe("2026-10");
    expect(periodDeadline("2026-T4")).toBe("2027-01-31");
    expect(periodDeadline("2026-10")).toBe("2026-11-30");
    expect(periodDeadline("2026-T1")).toBe("2026-04-30");
  });
});

describe("compta : réglages, seuils, collabs", () => {
  it("réglages abîmés → défaut ; taux total prélevé", () => {
    const s = readSettings({ activity: "bic_services", urssafRate: "x", vl: true });
    expect(s).toMatchObject({ activity: "bic_services", urssafRate: 21.2, cfpRate: 0.1, vl: true, vlRate: 1.7, vatRegime: "franchise" });
    expect(socialRate(s)).toBeCloseTo(23);
  });
  it("alertes de seuils (franchise de TVA, plafond micro)", () => {
    expect(thresholdAlerts(10_000, S)).toEqual([]);
    expect(thresholdAlerts(31_000, S).map((a) => a.level)).toEqual(["info"]);
    expect(thresholdAlerts(39_000, S).map((a) => a.level)).toEqual(["wait"]);
    expect(thresholdAlerts(90_000, S).map((a) => a.level)).toEqual(["late", "wait"]);
    expect(thresholdAlerts(39_000, { ...S, vatRegime: "assujetti" })).toEqual([]);
  });
  it("ce que je prends sur une collab : estimé sur le cachet, puis réel", () => {
    const c = { id: "c1", brand: "Nike", creator: "Léa Test", cachet: "1 500 €" };
    expect(collabTake(c, [], 20, "agence", S)).toMatchObject({ commission: 300, estimated: true, social: 77.4, net: 222.6, received: false, commissionToBill: false });
    const paid = [invoiceLine(inv("a", "1 000 €", "payee", { collab_id: "c1" }), null, 20, "agence", S)];
    expect(collabTake(c, paid, 20, "agence", S)).toMatchObject({ commission: 200, estimated: false, received: true });
    const brandOnly = [invoiceLine(inv("a", "1 000 €", "payee", { collab_id: "c1" }), null, 20, "createur", S)];
    expect(collabTake(c, brandOnly, 20, "createur", S)).toMatchObject({ commission: 200, received: false, commissionToBill: true });
  });
  it("cachet qui n'est pas un montant propre : aucune estimation", () => {
    const affil = { id: "c2", brand: "App", creator: "Léa Test", cachet: "Affiliation seule, 30 % sur l'abonnement annuel à 69,99 €" };
    expect(collabTake(affil, [], 20, "agence", S)).toMatchObject({ commission: 0, estimated: false, social: 0, net: 0 });
    expect(collabTake({ ...affil, cachet: "800 $" }, [], 20, "agence", S)).toMatchObject({ commission: 0, estimated: false });
  });
  it("mode d'encaissement : réglage de la collab, sinon agence", () => {
    const mandates = mandatesFrom([
      { creator: "Léa Test", createdAt: "2026-01-01", config: { mandatEncaissement: "true" } },
      { creator: "LÉA TEST", createdAt: "2026-06-01", config: { mandatEncaissement: "false" } },
    ]);
    expect(mandates).toEqual({ "léa test": false });
    expect(cashModeFor("c1", "Léa Test", { c1: "agence" }, mandates)).toBe("agence");
    // Le contrat ne réécrit pas le passé : une collab sans réglage a été encaissée par l'agence.
    expect(cashModeFor("c2", "Léa Test", {}, mandates)).toBe("agence");
    expect(cashModeFor("c4", "Léa Test", { c4: "createur" }, mandates)).toBe("createur");
    expect(cashModeFor(null, "Inconnue", {}, mandates)).toBe("agence");
    expect(cashModeFor("c3", "Léa Test", { c3: "mandat" }, mandates)).toBe("agence");
  });
  it("au nom de qui facturer : la facture, sinon la collab, sinon le réglage par défaut", () => {
    expect(billingFor("c1", { c1: "mandat" }, S)).toBe("mandat");
    expect(billingFor("c1", { c1: "agence" }, { ...S, facturation: "mandat" })).toBe("agence");
    expect(billingFor("c2", {}, { ...S, facturation: "mandat" })).toBe("mandat");
    expect(billingFor(null, {}, S)).toBe("agence");
    // La facture l'emporte : cochée « au nom du créateur », seule la commission est du CA.
    const l = invoiceLine(inv("m", "1 000 €"), { issueDate: "2026-10-05", onBehalf: true }, 20, "agence", S, "agence");
    expect(l.agencyCA).toBe(200);
    const l2 = invoiceLine(inv("n", "1 000 €"), { issueDate: "2026-10-05" }, 20, "agence", S, "mandat");
    expect(l2.agencyCA).toBe(200);
    expect(invoiceLine(inv("o", "1 000 €"), { issueDate: "2026-10-05", onBehalf: false }, 20, "agence", S, "mandat").agencyCA).toBe(1000);
  });
});

describe("jour de paiement à l'heure de Paris (audit 2026-11-11)", () => {
  it("payée le 1er janvier à 0 h 30 (Paris) : comptée en janvier", async () => {
    const { parisDay } = await import("./compta");
    expect(parisDay("2026-12-31T23:30:00+00:00")).toBe("2027-01-01");
    expect(parisDay("2026-06-30T22:30:00Z")).toBe("2026-07-01"); // heure d'été
    expect(parisDay("2026-11-11T10:00:00Z")).toBe("2026-11-11");
    expect(parisDay("2026-11-11")).toBe("2026-11-11");
    expect(parisDay(null)).toBeNull();
  });
});

describe("compta : déclarations URSSAF et TVA (rappel, « C'est déclaré »)", () => {
  // Une facture de 1 000 € payée à l'agence, encaissée le jour donné (CA 1 000 €, 258 € de cotisations).
  const paidOn = (id: string, day: string, s: ComptaSettings = S) => invoiceLine(inv(id, "1 000 €", "payee", { date: day }), null, 20, "agence", s);

  it("dates limites : fin du mois qui suit, changement d'année, février", () => {
    expect(periodDeadline("2026-T3")).toBe("2026-10-31");
    expect(periodDeadline("2026-T4")).toBe("2027-01-31"); // trimestre de fin d'année : l'année suivante
    expect(periodDeadline("2026-12")).toBe("2027-01-31");
    expect(periodDeadline("2027-01")).toBe("2027-02-28");
    expect(periodDeadline("2028-01")).toBe("2028-02-29"); // année bissextile
    expect(periodEnd("2026-T4")).toBe("2026-12-31");
    expect(periodEnd("2027-T1")).toBe("2027-03-31");
    expect(periodEnd("2026-11")).toBe("2026-11-30");
  });

  it("intitulés en clair (plus de « 2026-T4 »)", () => {
    expect(periodName("2026-T4")).toBe("4e trimestre 2026");
    expect(periodName("2027-T1")).toBe("1er trimestre 2027");
    expect(periodName("2026-10")).toBe("octobre 2026");
    expect(declarationTitle("urssaf", "2026-T4")).toBe("URSSAF du 4e trimestre 2026");
    expect(declarationTitle("urssaf", "2026-10")).toBe("URSSAF d'octobre 2026");
    expect(declarationTitle("urssaf", "2027-08")).toBe("URSSAF d'août 2027");
    expect(declarationTitle("tva", "2026-11")).toBe("TVA de novembre 2026");
  });

  it("période en cours : à mettre de côté, avec sa date limite, pas encore déclarable", () => {
    const r = comptePro([paidOn("a", "2026-11-10")], {}, S, "2026-11-30");
    expect(r.aside.urssaf).toBe(258);
    expect(r.pending).toEqual([
      { kind: "urssaf", period: "2026-T4", title: "URSSAF du 4e trimestre 2026", deadline: "2027-01-31", daysLeft: 62, ended: false, late: false, ca: 1000, amount: 258 },
    ]);
  });

  it("période échue sans « C'est déclaré » : reste à mettre de côté et passe en retard", () => {
    const r = comptePro([paidOn("a", "2026-11-10")], {}, S, "2027-02-03");
    expect(r.aside.urssaf).toBe(258);
    expect(r.openPeriods).toEqual(["2026-T4"]);
    expect(r.pending[0]).toMatchObject({ period: "2026-T4", ended: true, late: true, daysLeft: -3 });
    expect(r.dispo).toBe(1000 - 800 - 258); // encaissé − dû au créateur − URSSAF
  });

  it("« C'est déclaré » : la période sort de « À mettre de côté » et du rappel", () => {
    const declared = readDeclared({ ...S, "declared:urssaf:2026-T4": { at: "2027-01-12T09:00:00Z", by: "Marc" } });
    const r = comptePro([paidOn("a", "2026-11-10"), paidOn("b", "2027-01-05")], {}, S, "2027-02-03", declared);
    expect(r.aside.urssaf).toBe(258); // seul le 1er trimestre 2027 reste
    expect(r.pending.map((p) => p.period)).toEqual(["2027-T1"]);
    expect(r.pending[0]).toMatchObject({ late: false, ended: false, deadline: "2027-04-30" });
  });

  it("anciennes périodes : date limite passée avant le 1er décembre 2026 = déjà déclarées", () => {
    expect(DECLARATIONS_FROM).toBe("2026-12-01");
    // 3e trimestre 2026 (date limite 31 oct.) : réglé avant la nouveauté, pas d'alerte.
    const r = comptePro([paidOn("a", "2026-08-10"), paidOn("b", "2026-11-10")], {}, S, "2027-02-03");
    expect(r.pending.map((p) => p.period)).toEqual(["2026-T4"]);
    expect(isDeclared({}, "urssaf", "2026-T3", "2027-02-03")).toBe(true);
    expect(isDeclared({}, "urssaf", "2026-T4", "2027-02-03")).toBe(false);
    // Déclaration au mois : octobre 2026 (date limite 30 nov.) reste à faire le 30 nov., réglé à partir du 1er déc.
    expect(isDeclared({}, "urssaf", "2026-10", "2026-11-30")).toBe(false);
    expect(isDeclared({}, "urssaf", "2026-10", "2026-12-01")).toBe(true);
    expect(isDeclared({}, "urssaf", "2026-11", "2027-01-05")).toBe(false); // date limite 31 déc. : après la règle
  });

  it("TVA (agence assujettie) : montant sans date limite, déclarée à part de l'URSSAF", () => {
    const A: ComptaSettings = { ...S, vatRegime: "assujetti" };
    const detail = { items: [{ id: "x", label: "Reel", qty: 1, unit: 1000 }], franchise: false, vatRate: 20, commissionRate: 20 };
    const line = invoiceLine(inv("a", "1 200 €", "payee", { date: "2027-01-10" }), detail, 20, "agence", A);
    const r = comptePro([line], {}, A, "2027-05-10");
    expect(r.aside.tva).toBe(200);
    expect(r.pending.map((p) => [p.kind, p.deadline, p.late])).toEqual([["urssaf", "2027-04-30", true], ["tva", null, false]]);
    const tvaDone = comptePro([line], {}, A, "2027-05-10", readDeclared({ "declared:tva:2027-T1": { at: "2027-04-20T10:00:00Z" } }));
    expect(tvaDone.aside.tva).toBe(0);
    expect(tvaDone.tvaDeclared).toBe(200);
    expect(tvaDone.aside.urssaf).toBe(258); // l'URSSAF reste à déclarer
  });

  it("déclarations enregistrées : clés abîmées ignorées, annulation possible 30 jours", () => {
    const d = readDeclared({ activity: "bnc", "declared:urssaf:2026-T4": { at: "2027-01-12T09:00:00Z", by: " Gianni " }, "declared:urssaf:2026-T9": { at: "x" }, "declared:impots:2026-T4": { at: "x" }, "declared:tva:2026-12": true });
    expect(d).toEqual({ "urssaf:2026-T4": { at: "2027-01-12T09:00:00Z", by: "Gianni" }, "tva:2026-12": { at: "" } });
    expect(declaredKey("urssaf", "2026-T4")).toBe("declared:urssaf:2026-T4");
    expect(recentDeclarations(d, "2027-01-20")).toEqual([{ kind: "urssaf", period: "2026-T4", title: "URSSAF du 4e trimestre 2026", at: "2027-01-12T09:00:00Z", by: "Gianni" }]);
    expect(recentDeclarations(d, "2027-03-01")).toEqual([]);
  });

  it("factures vues par la compta : brouillons et annulées écartées, collab devinée", () => {
    const collabs = [{ id: "c1", brand: "Nike", creator: "Léa Test", cachet: null, status: "active" }];
    const lines = comptaLines({
      invoices: [
        { id: "a", amount: "1 000 €", status: "payee", creator: "Léa Test", party: "Nike", date: "2026-10-01" },
        { id: "b", amount: "500 €", status: "brouillon", creator: "Léa Test", date: "2026-10-01" },
        { id: "c", amount: "500 €", status: "annulee", creator: "Léa Test", date: "2026-10-01" },
      ],
      collabs,
      details: {},
      modes: { c1: "agence" },
      mandates: {},
      rateOf: () => 20,
      settings: S,
    });
    expect(lines.map((l) => [l.id, l.collabId, l.agencyCA])).toEqual([["a", "c1", 1000]]);
  });
});
