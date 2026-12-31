import { beforeEach, describe, expect, it, vi } from "vitest";
import { aideVue, noterAide } from "./aideVue";

describe("aide derrière le titre", () => {
  const m = new Map<string, string>();
  beforeEach(() => {
    m.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) });
  });

  it("se montre trois fois, page par page", () => {
    for (let i = 0; i < 3; i++) {
      expect(aideVue("Planning")).toBe(false);
      noterAide("Planning");
    }
    expect(aideVue("Planning")).toBe(true);
    expect(aideVue("Collabs")).toBe(false);
  });

  it("ouverte une fois, elle ne se signale plus", () => {
    noterAide("Planning", true);
    expect(aideVue("Planning")).toBe(true);
  });

  it("un stockage abîmé ou refusé ne casse rien", () => {
    m.set("ttp:aide", "pas du json");
    expect(aideVue("Planning")).toBe(false);
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("plein"); } });
    expect(() => noterAide("Planning")).not.toThrow();
  });
});
