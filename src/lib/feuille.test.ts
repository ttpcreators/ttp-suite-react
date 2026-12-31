import { describe, expect, it } from "vitest";
import { feuilleSeFerme, sensDuDoigt } from "./feuille";

describe("tirer une feuille vers le bas", () => {
  it("se ferme si on la descend assez, ou d'un geste vif", () => {
    expect(feuilleSeFerme(140, 0, 700)).toBe(true);
    expect(feuilleSeFerme(40, 0.9, 700)).toBe(true);
    expect(feuilleSeFerme(80, 0, 200)).toBe(true); // petite carte : un tiers suffit
  });

  it("remonte sinon, et dès que le doigt repart vers le haut", () => {
    expect(feuilleSeFerme(60, 0.1, 700)).toBe(false);
    expect(feuilleSeFerme(10, 2, 700)).toBe(false);
    expect(feuilleSeFerme(200, -0.6, 700)).toBe(false);
  });

  it("ne prend pas un toucher, un défilement ou une ligne glissée pour un geste de fermeture", () => {
    expect(sensDuDoigt(2, 5)).toBeNull();
    expect(sensDuDoigt(3, 20)).toBe("bas");
    expect(sensDuDoigt(2, -20)).toBe("autre");
    expect(sensDuDoigt(-30, 12)).toBe("autre");
  });
});
