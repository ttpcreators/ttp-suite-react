// @isole
import { afterEach, describe, expect, it, vi } from "vitest";

type Ecoute = (e: { touches: unknown[] }) => void;
const pose = async () => {
  const ecoutes: Record<string, { f: Ecoute; o: { passive: boolean } }> = {};
  vi.stubGlobal("document", { addEventListener: (s: string, f: Ecoute, o: { passive: boolean }) => { ecoutes[s] = { f, o }; } });
  vi.useFakeTimers();
  vi.resetModules();
  const m = await import("./defilement");
  m.suivreDefilement();
  return { m, ecoutes };
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("defilement", () => {
  it("n'écoute que de façon passive : le doigt n'attend jamais l'app", async () => {
    const { ecoutes } = await pose();
    expect(Object.values(ecoutes).every((e) => e.o.passive)).toBe(true);
    expect(ecoutes.touchmove).toBeUndefined();
  });

  it("attend le doigt levé, puis la fin de l'élan", async () => {
    const { m, ecoutes } = await pose();
    const f = vi.fn();
    ecoutes.touchstart.f({ touches: [1] });
    m.apresDefilement(f);
    vi.advanceTimersByTime(600);
    expect(f).not.toHaveBeenCalled();
    ecoutes.scroll.f({ touches: [] });
    ecoutes.touchend.f({ touches: [] });
    vi.advanceTimersByTime(300);
    expect(f).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("n'attend rien au repos, et jamais plus que le maximum", async () => {
    const { m, ecoutes } = await pose();
    const f = vi.fn();
    m.apresDefilement(f);
    expect(f).toHaveBeenCalledTimes(1);
    ecoutes.touchstart.f({ touches: [1] });
    m.apresDefilement(f, 1000);
    vi.advanceTimersByTime(1300);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("garde pour la fin du geste ce que la mise à jour automatique relit, rien d'autre", async () => {
    const { m, ecoutes } = await pose();
    const avant = performance.now();
    vi.advanceTimersByTime(10);
    m.marquerRappel();
    expect(m.finDuGeste(performance.now())).toBeNull(); // au repos : tout de suite
    ecoutes.touchstart.f({ touches: [1] });
    expect(m.finDuGeste(avant)).toBeNull(); // partie avant : une page qu'on ouvre
    const fini = vi.fn();
    void m.finDuGeste(performance.now())?.then(fini);
    await vi.advanceTimersByTimeAsync(400);
    expect(fini).not.toHaveBeenCalled();
    ecoutes.touchend.f({ touches: [] });
    await vi.advanceTimersByTimeAsync(300);
    expect(fini).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    ecoutes.touchstart.f({ touches: [1] });
    expect(m.finDuGeste(performance.now())).toBeNull(); // partie bien après : une page qu'on ouvre
  });
});
