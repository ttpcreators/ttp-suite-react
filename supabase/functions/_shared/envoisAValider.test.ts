import { describe, expect, it } from "vitest";
import { envoisDe, envoisParValideur, estPerimee, resumeJours, texteEnvois, valideurDe, type ConnexionAgent } from "./envoisAValider.ts";

const G = "u-gianni";
const M = "u-marc";
const connexions = new Map<string, ConnexionAgent>([
  ["g-agent-gianni", { id: "g-agent-gianni", compte: G, agent: true, valideur: G }],
  ["g-agent-marc", { id: "g-agent-marc", compte: M, agent: true, valideur: null }],
  ["g-claude-marc", { id: "g-claude-marc", compte: M, agent: false, valideur: null }],
  ["g-coupee", { id: "g-coupee", compte: G, agent: true, valideur: G, coupeeLe: "2026-12-10T10:00:00Z" }],
  ["g-valide-par-marc", { id: "g-valide-par-marc", compte: G, agent: true, valideur: M }],
]);
const p = (id: string, grant: string | null, extra: Partial<{ statut: string; contexte: string; cree_le: string }> = {}) => ({
  id,
  grant_id: grant,
  statut: "a_valider",
  contexte: "Prospection",
  cree_le: "2026-12-14T08:00:00Z",
  ...extra,
});

describe("envois à valider", () => {
  it("le valideur d'une connexion d'agent : le sien, sinon le compte ; personne hors agent", () => {
    expect(valideurDe(connexions.get("g-agent-gianni"))).toBe(G);
    expect(valideurDe(connexions.get("g-agent-marc"))).toBe(M);
    expect(valideurDe(connexions.get("g-claude-marc"))).toBeNull();
    expect(valideurDe(undefined)).toBeNull();
    expect(estPerimee("Périmée : remplacée par une version corrigée")).toBe(true);
    expect(estPerimee("Prospection")).toBe(false);
  });

  it("mes envois : à valider, pas périmés, pas d'une connexion coupée, et c'est moi qui valide", () => {
    const props = [
      p("a1", "g-agent-gianni"),
      p("a2", "g-agent-gianni", { statut: "valide" }),
      p("a3", "g-agent-gianni", { contexte: "Périmée, remplacée" }),
      p("a4", "g-coupee"),
      p("a5", "g-valide-par-marc"),
      p("a6", "g-claude-marc"),
      p("a7", null),
      p("a8", "inconnue"),
      p("a9", "g-agent-gianni"),
    ];
    expect(envoisDe(props, connexions, G).map((x) => x.id)).toEqual(["a1", "a9"]);
    expect(envoisDe(props, connexions, M).map((x) => x.id)).toEqual(["a5"]);
    expect(envoisDe(props, connexions, null)).toEqual([]);
  });

  it("le résumé du matin : un nombre par valideur, sans le compte du groupe Telegram", () => {
    const props = [p("a1", "g-agent-gianni"), p("a2", "g-agent-gianni"), p("a3", "g-agent-marc"), p("a4", "g-valide-par-marc")];
    expect(envoisParValideur(props, connexions)).toEqual([
      { compte: G, n: 2 },
      { compte: M, n: 2 },
    ]);
    expect(envoisParValideur(props, connexions, new Set([M]))).toEqual([{ compte: G, n: 2 }]);
    expect(texteEnvois(3)).toEqual({ title: "Envois à valider", body: "3 envois préparés par ton agent t'attendent dans la page Agents." });
    expect(texteEnvois(1).body).toBe("1 envoi préparé par ton agent t'attend dans la page Agents.");
  });

  it("groupés par jour de préparation, à l'heure de Paris", () => {
    const now = Date.parse("2026-12-14T10:00:00Z");
    const xs = [
      { cree_le: "2026-12-14T07:00:00Z" },
      { cree_le: "2026-12-13T23:30:00Z" }, // 0 h 30 le 14 à Paris : aujourd'hui
      { cree_le: "2026-12-13T09:00:00Z" },
      { cree_le: "2026-12-10T09:00:00Z" },
      { cree_le: "pas une date" },
    ];
    expect(resumeJours(xs, now)).toBe("2 aujourd'hui, 1 hier, 1 avant");
    expect(resumeJours([], now)).toBe("");
  });
});
