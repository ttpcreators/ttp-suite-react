import { describe, expect, it } from "vitest";
import { cleValide, lireRaccourci } from "./raccourci.ts";

describe("la porte d'entrée Siri d'Alfred", () => {
  const cle = "a".repeat(48);
  it("n'accepte que le bon code, assez long", () => {
    expect(cleValide(cle, cle)).toBe(true);
    expect(cleValide(`${cle}x`, cle)).toBe(false);
    expect(cleValide("b".repeat(48), cle)).toBe(false);
    expect(cleValide(cle, undefined)).toBe(false);
    expect(cleValide("court", "court")).toBe(false);
    expect(cleValide(null, cle)).toBe(false);
  });
  it("lit la phrase dictée", () => {
    expect(lireRaccourci({ texte: "  relance   la facture Nova " })).toEqual({ texte: "relance la facture Nova" });
    expect(lireRaccourci({})).toHaveProperty("erreur");
    expect(lireRaccourci({ texte: "x".repeat(2001) })).toHaveProperty("erreur");
  });
});
