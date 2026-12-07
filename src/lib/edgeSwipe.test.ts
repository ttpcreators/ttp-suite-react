import { describe, expect, it } from "vitest";
import { EDGE_PX, edgeBackBlocked, innermost, isBackSwipe, startsAtEdge } from "./edgeSwipe";

describe("startsAtEdge", () => {
  it("accepte un doigt contre le bord gauche, jusqu'à 24 px", () => {
    expect(startsAtEdge(0)).toBe(true);
    expect(startsAtEdge(12)).toBe(true);
    expect(startsAtEdge(EDGE_PX)).toBe(true);
  });
  it("refuse un doigt posé plus loin (lignes, défilements horizontaux)", () => {
    expect(startsAtEdge(25)).toBe(false);
    expect(startsAtEdge(200)).toBe(false);
    expect(startsAtEdge(-1)).toBe(false);
    expect(startsAtEdge(Number.NaN)).toBe(false);
  });
});

describe("isBackSwipe", () => {
  it("vers la droite, assez loin et presque à l'horizontale : retour", () => {
    expect(isBackSwipe({ x: 5, y: 300 }, { x: 120, y: 320 })).toBe(true);
  });
  it("trop court : rien", () => {
    expect(isBackSwipe({ x: 5, y: 300 }, { x: 80, y: 300 })).toBe(false);
  });
  it("trop vertical (défilement) : rien", () => {
    expect(isBackSwipe({ x: 5, y: 300 }, { x: 150, y: 380 })).toBe(false);
    expect(isBackSwipe({ x: 5, y: 300 }, { x: 150, y: 220 })).toBe(false);
  });
  it("vers la gauche : rien", () => {
    expect(isBackSwipe({ x: 20, y: 300 }, { x: -100, y: 300 })).toBe(false);
  });
});

describe("edgeBackBlocked", () => {
  it("rien de particulier sur le chemin : le geste passe", () => {
    expect(edgeBackBlocked([{}, { scrollsX: true, scrollLeft: 0 }, {}])).toBe(false);
  });
  it("une ligne glissée ouverte (data-no-edge-back) garde la main", () => {
    expect(edgeBackBlocked([{}, { optOut: true }])).toBe(true);
  });
  it("une rangée qui défile et n'est pas tout à gauche garde la main", () => {
    expect(edgeBackBlocked([{ scrollsX: true, scrollLeft: 40 }])).toBe(true);
  });
});

describe("innermost", () => {
  // Arbre : coque ⊃ mails ⊃ lecture ; à côté : barre.
  const parent: Record<string, string | null> = { coque: null, mails: "coque", lecture: "mails", barre: "coque" };
  const contains = (outer: string, inner: string) => {
    for (let n: string | null = inner; n; n = parent[n]) if (n === outer) return true;
    return false;
  };
  it("prend la zone la plus profonde, quel que soit l'ordre d'inscription", () => {
    expect(innermost(["coque", "mails", "lecture"], contains)).toBe("lecture");
    expect(innermost(["lecture", "coque", "mails"], contains)).toBe("lecture");
    expect(innermost(["mails", "coque"], contains)).toBe("mails");
  });
  it("une seule zone ou aucune", () => {
    expect(innermost(["coque"], contains)).toBe("coque");
    expect(innermost([], contains)).toBe(null);
  });
});

import { commitBack, dragDirection, dragOffset } from "./edgeSwipe";

describe("dragDirection", () => {
  it("attend tant que le doigt a peu bougé", () => {
    expect(dragDirection({ x: 5, y: 300 }, { x: 10, y: 304 })).toBe("pending");
  });
  it("vers la droite : on suit le doigt", () => {
    expect(dragDirection({ x: 5, y: 300 }, { x: 30, y: 308 })).toBe("horizontal");
  });
  it("vers le bas : on laisse défiler", () => {
    expect(dragDirection({ x: 5, y: 300 }, { x: 10, y: 340 })).toBe("vertical");
  });
});

describe("dragOffset", () => {
  it("borne le décalage entre 0 et la largeur", () => {
    expect(dragOffset(-40, 375)).toBe(0);
    expect(dragOffset(120, 375)).toBe(120);
    expect(dragOffset(500, 375)).toBe(375);
    expect(dragOffset(Number.NaN, 375)).toBe(0);
  });
});

describe("commitBack", () => {
  it("plus du tiers de l'écran : retour", () => {
    expect(commitBack(130, 375, 0.1)).toBe(true);
  });
  it("court mais lancé vite : retour", () => {
    expect(commitBack(60, 375, 0.9)).toBe(true);
  });
  it("court et lent : la page revient en place", () => {
    expect(commitBack(80, 375, 0.2)).toBe(false);
    expect(commitBack(0, 375, 2)).toBe(false);
  });
});
