// @isole
import { afterEach, describe, expect, it, vi } from "vitest";
import { estAppNative, estLienExterne, initAppNative, origineWeb, ouvrirConnexion, pageRetour } from "./appNative";

const fenetre = (natif: boolean) => {
  const open = vi.fn();
  const w = {
    location: { origin: natif ? "capacitor://localhost" : "https://exemple.test", pathname: "/", href: "" },
    open,
    ...(natif ? { Capacitor: { isNativePlatform: () => true } } : {}),
  };
  vi.stubGlobal("window", w);
  return { w, open };
};
/** La page, réduite à ce que l'app y pose : des classes, un champ actif, des écoutes de toucher. */
const page = () => {
  const classes = new Set<string>();
  const ecoutes = new Map<string, (e: unknown) => void>();
  const champ = Object.assign(new (class HTMLElement {})(), { blur: vi.fn() });
  class Element {
    bouton: boolean;
    constructor(bouton: boolean) { this.bouton = bouton; }
    closest() { return this.bouton ? this : null; }
  }
  vi.stubGlobal("HTMLElement", champ.constructor);
  vi.stubGlobal("Element", Element);
  vi.stubGlobal("document", {
    documentElement: { classList: { add: (c: string) => classes.add(c), contains: (c: string) => classes.has(c) } },
    activeElement: champ,
    body: {},
    addEventListener: (nom: string, f: (e: unknown) => void) => ecoutes.set(nom, f),
  });
  const doigt = (y: number) => ({ clientX: 10, clientY: y });
  const geste = (de: number, a: number, bouton = false) => {
    ecoutes.get("touchstart")?.({ touches: [doigt(de)], target: new Element(bouton) });
    if (a !== de) ecoutes.get("touchmove")?.({ touches: [doigt(a)] });
    ecoutes.get("touchend")?.({ changedTouches: [doigt(a)] });
  };
  return { classes, champ, geste };
};
afterEach(() => vi.unstubAllGlobals());

describe("appNative", () => {
  it("sur le web, rien ne change", async () => {
    const { w, open } = fenetre(false);
    initAppNative();
    expect(estAppNative()).toBe(false);
    expect(w.open).toBe(open);
    expect(origineWeb()).toBe("https://exemple.test");
    expect(pageRetour()).toBe("https://exemple.test/");
    await ouvrirConnexion("https://service.test/accord");
    expect(w.location.href).toBe("https://service.test/accord");
  });

  it("dans l'app iPhone, les liens qui sortent portent l'adresse en ligne", () => {
    fenetre(true);
    expect(origineWeb()).toBe("https://app.ttpcreators.pro");
    expect(pageRetour()).toBe("https://app.ttpcreators.pro/");
  });

  it("dans l'app iPhone, window.open confie l'adresse à iOS", () => {
    const { w } = fenetre(true);
    const { classes } = page();
    initAppNative();
    expect(classes.has("app-iphone")).toBe(true);
    expect(w.open("")).toBeNull();
    expect(w.location.href).toBe("");
    w.open("https://wa.me/1");
    expect(w.location.href).toBe("https://wa.me/1");
  });

  it("dans l'app iPhone, toucher la page ou la glisser vers le bas ferme le clavier", () => {
    fenetre(true);
    const { classes, champ, geste } = page();
    initAppNative();
    geste(100, 100); // clavier fermé : rien à faire
    expect(champ.blur).not.toHaveBeenCalled();
    classes.add("kb-open");
    geste(100, 100, true); // un bouton (envoyer, mettre en gras) garde le clavier
    geste(300, 200); // remonter pour lire la suite aussi
    expect(champ.blur).not.toHaveBeenCalled();
    geste(100, 100);
    expect(champ.blur).toHaveBeenCalledTimes(1);
    geste(100, 200);
    expect(champ.blur).toHaveBeenCalledTimes(2);
  });

  it("reconnaît les liens externes", () => {
    for (const u of ["https://a.test", "mailto:a@b.test", "tel:+331", "whatsapp://send"]) expect(estLienExterne(u)).toBe(true);
    for (const u of ["", "/document/", "blob:capacitor://localhost/x", "javascript:alert(1)"]) expect(estLienExterne(u)).toBe(false);
  });
});
