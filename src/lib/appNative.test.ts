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
    initAppNative();
    expect(w.open("")).toBeNull();
    expect(w.location.href).toBe("");
    w.open("https://wa.me/1");
    expect(w.location.href).toBe("https://wa.me/1");
  });

  it("reconnaît les liens externes", () => {
    for (const u of ["https://a.test", "mailto:a@b.test", "tel:+331", "whatsapp://send"]) expect(estLienExterne(u)).toBe(true);
    for (const u of ["", "/document/", "blob:capacitor://localhost/x", "javascript:alert(1)"]) expect(estLienExterne(u)).toBe(false);
  });
});
