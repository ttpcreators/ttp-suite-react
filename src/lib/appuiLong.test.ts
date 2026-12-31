import { describe, expect, it } from "vitest";
import { dureeAppui, issueAppui } from "./appuiLong";

describe("appui long", () => {
  it("ouvre le menu quand le doigt est resté posé", () => {
    expect(issueAppui(3, false)).toBe("ouvrir");
  });

  it("n'ouvre rien si la page a défilé, même app occupée", () => {
    expect(issueAppui(3, true)).toBe("annuler");
    expect(issueAppui(600, true)).toBe("annuler");
  });

  it("app occupée : attend les mouvements du doigt avant de décider", () => {
    expect(issueAppui(600, false)).toBe("attendre");
  });

  it("doigt annoncé en retard : attend d'autant plus, sans jamais raccourcir ni bloquer", () => {
    expect(dureeAppui(4)).toBe(454);
    expect(dureeAppui(470)).toBe(920);
    expect(dureeAppui(-20)).toBe(450);
    expect(dureeAppui(60_000)).toBe(1950);
  });
});
