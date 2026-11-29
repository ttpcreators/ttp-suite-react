import { describe, expect, it } from "vitest";
import { DELAI_PAIEMENT_JOURS, ajouterJours, erreurEcheance, estBrouillonEchu, nouvelleEcheance } from "./factureEchue";
import { controler, type ControleInput } from "../../supabase/functions/_shared/controle.ts";

const AUJ = "2026-11-29";

describe("estBrouillonEchu", () => {
  it("brouillon dont l'échéance est passée", () => {
    expect(estBrouillonEchu({ status: "brouillon", date: "2026-11-28" }, AUJ)).toBe(true);
    expect(estBrouillonEchu({ status: "brouillon", date: "01/10/2026" }, AUJ)).toBe(true);
  });
  it("jamais une facture émise, ni un brouillon pas encore échu", () => {
    for (const status of ["attente", "payee", "retard", "annulee"]) expect(estBrouillonEchu({ status, date: "2026-01-01" }, AUJ)).toBe(false);
    expect(estBrouillonEchu({ status: "brouillon", date: AUJ }, AUJ)).toBe(false);
    expect(estBrouillonEchu({ status: "brouillon", date: "2026-12-15" }, AUJ)).toBe(false);
    expect(estBrouillonEchu({ status: "brouillon", date: "—" }, AUJ)).toBe(false);
    expect(estBrouillonEchu({ status: "brouillon", date: null }, AUJ)).toBe(false);
  });
  it("même verdict que la règle brouillon_echu du contrôle", () => {
    const invoices = [
      { id: "a", ref: "T-1", status: "brouillon", date: "2026-11-01" },
      { id: "b", ref: "T-2", status: "brouillon", date: "2026-12-20" },
      { id: "c", ref: "T-3", status: "attente", date: "2026-11-01" },
      { id: "d", ref: "T-4", status: "brouillon", date: "15/11" },
    ];
    const signales = controler({ aujourdhui: AUJ, collabs: [], collabSteps: [], invoices, creators: [], briefs: [], prospects: [], todos: [], contacts: [] } as unknown as ControleInput).filter((p) => p.regle === "brouillon_echu").map((p) => p.id.split(":")[1]);
    expect(invoices.filter((iv) => estBrouillonEchu(iv, AUJ)).map((iv) => iv.id)).toEqual(signales);
  });
});

describe("nouvelleEcheance", () => {
  it("aujourd'hui + le délai habituel (30 jours)", () => {
    expect(DELAI_PAIEMENT_JOURS).toBe(30);
    expect(nouvelleEcheance(AUJ)).toBe("2026-12-29");
    expect(ajouterJours("2026-02-15", 30)).toBe("2026-03-17");
    expect(ajouterJours("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("erreurEcheance", () => {
  it("une date après aujourd'hui", () => {
    expect(erreurEcheance("2026-12-29", AUJ)).toBeNull();
    expect(erreurEcheance(AUJ, AUJ)).toMatch(/après aujourd'hui/);
    expect(erreurEcheance("2026-11-01", AUJ)).toMatch(/après aujourd'hui/);
    expect(erreurEcheance("", AUJ)).toMatch(/Choisis/);
  });
});
