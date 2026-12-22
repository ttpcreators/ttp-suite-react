import { beforeEach, describe, expect, it } from "vitest";
import { THEME_CHOICES, getThemeChoice, resolveTheme, setThemeChoice } from "./accent";

/** localStorage minimal (les tests tournent sous Node). */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

describe("thème de l'appareil", () => {
  beforeEach(() => {
    (globalThis as unknown as { localStorage: Storage }).localStorage = memoryStorage();
  });

  it("propose Clair, Verre, Noir puis Auto", () => {
    expect(THEME_CHOICES.map((t) => t.value)).toEqual(["studio", "verre", "noir", "auto"]);
  });

  it("rend le Clair sans rien de gardé, ou pour un ancien thème retiré", () => {
    expect(getThemeChoice()).toBe("studio");
    localStorage.setItem("ttp:theme", "clair");
    expect(getThemeChoice()).toBe("studio");
  });

  it("garde le Verre d'un lancement à l'autre", () => {
    setThemeChoice("verre");
    expect(localStorage.getItem("ttp:theme")).toBe("verre");
    expect(getThemeChoice()).toBe("verre");
    expect(resolveTheme("verre")).toBe("verre");
  });

  it("efface le choix gardé en revenant au Clair", () => {
    setThemeChoice("verre");
    setThemeChoice("studio");
    expect(localStorage.getItem("ttp:theme")).toBeNull();
    expect(getThemeChoice()).toBe("studio");
  });

  it("lit l'ancien réglage « dark » comme le Noir", () => {
    localStorage.setItem("ttp:theme", "dark");
    expect(getThemeChoice()).toBe("noir");
  });
});
