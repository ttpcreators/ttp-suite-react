// @isole
import { afterEach, describe, expect, it, vi } from "vitest";
import { preparerOnglets, prechargerPages, reseauPermet } from "./prechargePages";

describe("préchargement des pages", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("respecte l'économie de données, les réseaux lents et le hors ligne", () => {
    expect(reseauPermet(undefined, true)).toBe(true);
    expect(reseauPermet({ effectiveType: "4g" }, true)).toBe(true);
    expect(reseauPermet({ effectiveType: "4g", saveData: true }, true)).toBe(false);
    expect(reseauPermet({ effectiveType: "3g" }, true)).toBe(false);
    expect(reseauPermet(undefined, false)).toBe(false);
  });

  const lancer = async (pages: (() => Promise<unknown>)[], arreter = false) => {
    vi.useFakeTimers();
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("requestIdleCallback", undefined);
    const stop = prechargerPages(100, pages);
    if (arreter) stop();
    await vi.advanceTimersByTimeAsync(2000);
  };

  it("charge les pages une par une, dans l'ordre", async () => {
    const vu: number[] = [];
    await lancer([1, 2, 3].map((n) => async () => void vu.push(n)));
    expect(vu).toEqual([1, 2, 3]);
  });

  it("s'arrête au premier échec, sans erreur", async () => {
    const apres = vi.fn(async () => {});
    await lancer([() => Promise.reject(new Error("coupure")), apres]);
    expect(apres).not.toHaveBeenCalled();
  });

  it("ne charge rien une fois arrêté", async () => {
    const page = vi.fn(async () => {});
    await lancer([page], true);
    expect(page).not.toHaveBeenCalled();
  });

  it("ouvre les onglets l'un après l'autre, et attend que le doigt soit levé", async () => {
    vi.useFakeTimers();
    const vu: string[] = [];
    let doigt = true;
    const stop = preparerOnglets(["a", "b", "c"], (id) => vu.push(id), () => doigt, 1000, 500);
    await vi.advanceTimersByTimeAsync(2000);
    expect(vu).toEqual([]);
    doigt = false;
    await vi.advanceTimersByTimeAsync(300);
    expect(vu).toEqual(["a"]);
    await vi.advanceTimersByTimeAsync(500);
    expect(vu).toEqual(["a", "b"]);
    stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(vu).toEqual(["a", "b"]);
  });
});
