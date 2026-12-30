import { describe, expect, it } from "vitest";
import { anneeParis, dejaEmise, estStatutEmis, numeroAffiche, passeEmise, prochainNumeroFacture, retourBrouillonInterdit, trousNumerotation } from "./factureNumero.ts";

describe("numérotation des factures : numéro donné à l'émission, suite sans trou", () => {
  it("statuts émis : en attente, payée, en retard (ni brouillon ni annulée)", () => {
    expect(["attente", "payee", "retard"].every(estStatutEmis)).toBe(true);
    expect(estStatutEmis("brouillon")).toBe(false);
    expect(estStatutEmis("annulee")).toBe(false);
    expect(estStatutEmis(null)).toBe(false);
  });

  it("un brouillon reçoit son numéro en passant émis, une facture émise jamais un second", () => {
    expect(passeEmise({ status: "brouillon", ref: null }, "attente")).toBe(true);
    // Ancien brouillon qui porte encore un numéro (avant le SQL) : c'est bien une émission.
    expect(passeEmise({ status: "brouillon", ref: "2026-199" }, "payee")).toBe(true);
    // Annulée sans avoir été émise (pas de numéro) puis réactivée : émission.
    expect(passeEmise({ status: "annulee", ref: "" }, "attente")).toBe(true);
    expect(passeEmise({ status: "attente", ref: "2026-196" }, "payee")).toBe(false);
    expect(passeEmise({ status: "annulee", ref: "2026-196" }, "attente")).toBe(false);
    expect(passeEmise({ status: "brouillon", ref: null }, "annulee")).toBe(false);
    expect(passeEmise({ status: "brouillon", ref: null }, "brouillon")).toBe(false);
  });

  it("une facture émise ne redevient jamais un brouillon", () => {
    expect(retourBrouillonInterdit({ status: "attente", ref: "2026-197" }, "brouillon")).toBe(true);
    expect(retourBrouillonInterdit({ status: "annulee", ref: "2026-196" }, "brouillon")).toBe(true);
    expect(retourBrouillonInterdit({ status: "annulee", ref: null }, "brouillon")).toBe(false);
    expect(retourBrouillonInterdit({ status: "attente", ref: "2026-197" }, "annulee")).toBe(false);
    expect(dejaEmise({ status: "brouillon", ref: "2026-190" })).toBe(false);
  });

  it("prochain numéro : le plus grand de l'année + 1, sur 3 chiffres, sans plancher", () => {
    expect(prochainNumeroFacture(["2026-191", "2026-196", null, "", "D-2026-004", "2025-450"], 2026)).toBe("2026-197");
    // 1er janvier : la suite repart à 001 (les numéros de l'an passé ne comptent pas).
    expect(prochainNumeroFacture(["2026-196"], 2027)).toBe("2027-001");
    expect(prochainNumeroFacture([], 2026)).toBe("2026-001");
    expect(prochainNumeroFacture(["2026-999"], 2026)).toBe("2026-1000");
  });

  it("trous de la suite, entre le premier et le dernier numéro", () => {
    expect(trousNumerotation(["2026-181", "2026-182", "2026-185", "2026-187", "2026-186"], 2026)).toEqual(["2026-183", "2026-184"]);
    expect(trousNumerotation([], 2026)).toEqual([]);
  });

  it("affichage d'un brouillon et année de Paris", () => {
    expect(numeroAffiche(null)).toBe("Brouillon");
    expect(numeroAffiche(" 2026-197 ")).toBe("2026-197");
    // 31 décembre 23 h 30 UTC = déjà le 1er janvier à Paris.
    expect(anneeParis(new Date("2026-12-31T23:30:00Z"))).toBe(2027);
  });
});
