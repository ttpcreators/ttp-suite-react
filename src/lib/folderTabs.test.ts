import { describe, expect, it } from "vitest";
import { contratsSubFromTab, contratsTabFromSub, tabFromSub, withVisited } from "./folderTabs";

describe("Sous-pages en onglets", () => {
  it("sous-page de la sidebar → onglet, sinon l'onglet par défaut", () => {
    const tabs = ["creatrices", "agence", "files"] as const;
    expect(tabFromSub("agence", tabs, "creatrices")).toBe("agence");
    expect(tabFromSub(null, tabs, "creatrices")).toBe("creatrices");
    expect(tabFromSub("inconnu", tabs, "creatrices")).toBe("creatrices");
  });

  it("Contrats : sous-page nulle = « Tous », aller-retour sans perte", () => {
    expect(contratsTabFromSub(null)).toBe("tous");
    expect(contratsTabFromSub("repr")).toBe("repr");
    expect(contratsTabFromSub("autre")).toBe("tous");
    expect(contratsSubFromTab("tous")).toBeNull();
    for (const t of ["marque", "repr", "ugc"] as const) expect(contratsTabFromSub(contratsSubFromTab(t))).toBe(t);
  });

  it("onglets visités : ajoutés une fois", () => {
    expect(withVisited(["a"], "b")).toEqual(["a", "b"]);
    const v = ["a", "b"] as const;
    expect(withVisited(v, "a")).toBe(v);
  });
});
