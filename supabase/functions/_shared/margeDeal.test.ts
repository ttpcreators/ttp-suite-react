import { describe, expect, it } from "vitest";
import { margeDeal, texteMarge } from "./margeDeal.ts";

const AUJ = "2026-12-01";

describe("margeDeal", () => {
  it("commission, temps, frais, marge et date d'encaissement", () => {
    const m = margeDeal({ prixHt: 2000, commission: "25 %", frais: 50, heures: 6, coutHeure: 40, delaiJours: 30 }, AUJ);
    expect(m.commission).toBe(500);
    expect(m.partCreateur).toBe(1500);
    expect(m.temps).toBe(240);
    expect(m.margeNette).toBe(210);
    expect(m.margeSurCa).toBe(10.5);
    expect(m.parHeure).toBe(35);
    expect(m.encaisseLe).toBe("2026-12-31");
    expect(m.alertes.join(" ")).toContain("plus de la moitié de la commission");
  });
  it("sous 100 € HT : pas de commission, deal perdant", () => {
    const m = margeDeal({ prixHt: 90, heures: 2, coutHeure: 40 }, AUJ);
    expect(m.commission).toBe(0);
    expect(m.alertes.join(" ")).toContain("aucune commission");
    expect(m.alertes.join(" ")).toContain("PERDRE");
  });
  it("paiement à 60 jours et avance au créateur : trou de trésorerie signalé", () => {
    const m = margeDeal({ prixHt: 3000, commission: 20, delaiJours: 60, avanceCreateur: true, factureLe: "2026-12-10" }, AUJ);
    expect(m.encaisseLe).toBe("2027-02-08");
    expect(m.avance).toBe(2400);
    expect(m.alertes.join(" ")).toContain("trou de trésorerie");
    expect(texteMarge({ prixHt: 3000 }, m, "Deal")).toContain("**Marge nette de l'agence : 600 €**");
  });
  it("taux par défaut de l'app", () => {
    expect(margeDeal({ prixHt: 1000 }, AUJ).taux).toBe(20);
  });
});
