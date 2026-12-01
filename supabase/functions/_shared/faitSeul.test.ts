import { describe, expect, it } from "vitest";
import { champ, detail, texteFaitSeul } from "./faitSeul.ts";

describe("champ", () => {
  it("JSON entier ou coupé", () => {
    expect(champ('{"collab":"c1","etape":3}', "etape")).toBe("3");
    expect(champ('{"titre":"Nova × Zoé : brief","details":"long texte coup', "titre")).toBe("Nova × Zoé : brief");
    expect(champ('{"titre":"coupé au mil', "titre")).toBe("coupé au mil");
    expect(champ(null, "x")).toBe("");
  });
});

describe("texteFaitSeul", () => {
  const l = (tool: string, summary: string, at = "2026-12-01T15:02:00Z") => ({ tool, summary, at });
  it("une ligne par changement, à l'heure de Paris, et les comptes", () => {
    const t = texteFaitSeul([
      l("avancer_collab", '{"collab":"c1","etape":3,"createur":"Zoé Test"}'),
      l("prevenir_createur", '{"createur":"Zoé Test","titre":"Brief","message":"Ton brief Nova est là."}', "2026-12-01T09:00:00Z"),
      l("creer_brouillon_mail", "{}"),
      l("proposer_action", "{}"),
      l("lire_mail", "{}"),
    ], "minuit");
    expect(t).toContain("(2)");
    expect(t).toContain("- 10 h 00 · Notification au créateur · Zoé Test : « Ton brief Nova est là. »");
    expect(t).toContain("- 16 h 02 · Collab avancée · collab c1 (Zoé Test) → étape 3");
    expect(t.indexOf("Notification")).toBeLessThan(t.indexOf("Collab avancée"));
    expect(t).toContain("1 brouillon(s) préparé(s)");
    expect(t).toContain("1 proposition(s)");
  });
  it("rien : dit", () => {
    expect(texteFaitSeul([], "minuit")).toContain("Rien de changé");
  });
  it("détail d'une modification", () => {
    expect(detail(l("modifier_element", '{"table":"todos","id":"t1","champs":{"status":"En cours"}}'))).toBe('todos t1 : {"status":"En cours"}');
  });
});
