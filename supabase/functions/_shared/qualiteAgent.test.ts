import { describe, expect, it } from "vitest";
import { familleRefus, semaine, texteQualite } from "./qualiteAgent.ts";

describe("familleRefus", () => {
  it("range les refus du serveur par famille", () => {
    expect(familleRefus("creer_brouillon_mail", "Brouillon non créé : ton trop familier, « ma belle ».")).toBe("ton familier");
    expect(familleRefus("creer_brouillon_mail", "Brouillon non créé : le mail salue « Lea » mais va à julie@nova.fr")).toBe("mauvais prénom");
    expect(familleRefus("avancer_collab", "Mauvaise collab : c1 est Nova × Léa, pas Léna.")).toBe("mauvaise collab");
    expect(familleRefus("cocher_tache", "Rien n'est coché : donne la preuve que « X » est faite")).toBe("tâche sans preuve");
    expect(familleRefus("x", "boom")).toBe("autre (x)");
  });
});

describe("semaine et texte", () => {
  const a = (tool: string, ok: boolean, error = "", summary = "") => ({ tool, ok, error, summary, at: "2026-12-01T10:00:00Z" });
  it("compte refus, familles, annulations, et compare", () => {
    const cette = semaine([a("t", true), a("t", true), a("creer_brouillon_mail", false, "ton trop familier"), a("avancer_collab", true, "", '{"collab":"c1","etape":3,"revenir":true}')], 2);
    expect(cette).toMatchObject({ appels: 4, refus: 1, ecartees: 2, annulees: 1 });
    const avant = semaine([a("t", false, "x"), a("t", false, "y"), a("t", true)], 3);
    const t = texteQualite(cette, avant);
    expect(t).toContain("Refus du serveur : 1 sur 4 appels (25 %), en baisse");
    expect(t).toContain("- ton familier : 1");
  });
});
