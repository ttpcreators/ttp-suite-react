// @isole
import { beforeEach, describe, expect, it, vi } from "vitest";

type Ecoute = (e: Record<string, unknown>) => void;
const ecoutes = new Map<string, Ecoute>();
class Faux {
  allume = false;
  eteint: boolean;
  constructor(eteint = false) { this.eteint = eteint; }
  closest() { return this; }
  matches() { return this.eteint; }
  setAttribute() { this.allume = true; }
  removeAttribute() { this.allume = false; }
}

describe("appui du doigt", () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers();
    ecoutes.clear();
    vi.stubGlobal("Element", Faux);
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("document", { addEventListener: (n: string, f: Ecoute) => ecoutes.set(n, f) });
    (await import("./appuiDoigt")).installerAppui();
  });
  const envoyer = (n: string, e: Record<string, unknown> = {}) => ecoutes.get(n)!({ isPrimary: true, clientX: 0, clientY: 0, ...e });

  it("répond après 80 ms d'appui, pas avant", () => {
    const b = new Faux();
    envoyer("pointerdown", { target: b });
    vi.advanceTimersByTime(60);
    expect(b.allume).toBe(false);
    vi.advanceTimersByTime(40);
    expect(b.allume).toBe(true);
  });
  it("s'éteint dès que la page défile ou que le doigt part", () => {
    for (const [n, e] of [["pointercancel", {}], ["pointermove", { clientY: 30 }]] as const) {
      const b = new Faux();
      envoyer("pointerdown", { target: b });
      vi.advanceTimersByTime(100);
      envoyer(n, e);
      expect(b.allume).toBe(false);
    }
  });
  it("un défilement parti tout de suite n'allume rien", () => {
    const b = new Faux();
    envoyer("pointerdown", { target: b });
    vi.advanceTimersByTime(43);
    envoyer("pointercancel");
    vi.advanceTimersByTime(500);
    expect(b.allume).toBe(false);
  });
  it("un toucher bref donne un éclair, un bouton éteint rien", () => {
    const b = new Faux();
    envoyer("pointerdown", { target: b });
    envoyer("pointerup");
    expect(b.allume).toBe(true);
    vi.advanceTimersByTime(200);
    expect(b.allume).toBe(false);
    const non = new Faux(true);
    envoyer("pointerdown", { target: non });
    vi.advanceTimersByTime(200);
    expect(non.allume).toBe(false);
  });
});
