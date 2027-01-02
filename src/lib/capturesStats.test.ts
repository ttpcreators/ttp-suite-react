import { describe, expect, it } from "vitest";
import { adresseProfil, casesStats, MAX_CAPTURES, rangerCaptures } from "./capturesStats";

describe("casesStats", () => {
  it("montre toujours six cases, sans TikTok quand il est connecté", () => {
    expect(casesStats(false)).toHaveLength(MAX_CAPTURES);
    expect(casesStats(true)).toHaveLength(MAX_CAPTURES);
    expect(casesStats(true).some((c) => c.reseau === "tiktok")).toBe(false);
    expect(new Set(casesStats(true).map((c) => c.id)).size).toBe(MAX_CAPTURES);
  });
});

describe("rangerCaptures", () => {
  const cases = casesStats(false);
  it("met la première image dans la case touchée, même déjà prise, puis remplit les vides du même réseau", () => {
    const r = rangerCaptures(cases, new Set(["ig-interactions"]), "ig-interactions", ["a", "b", "c", "d"]);
    expect(r.rangees).toEqual([
      { id: "ig-interactions", fichier: "a" },
      { id: "ig-vues", fichier: "b" },
      { id: "ig-followers", fichier: "c" },
      { id: "tt-ensemble", fichier: "d" },
    ]);
    expect(r.refusees).toBe(0);
  });
  it("sans case touchée, prend les cases vides dans l'ordre et compte ce qui ne rentre pas", () => {
    const r = rangerCaptures(cases, new Set(["ig-vues", "ig-interactions", "ig-followers", "tt-ensemble"]), null, [1, 2, 3]);
    expect(r.rangees.map((x) => x.id)).toEqual(["tt-public", "autre-1"]);
    expect(r.refusees).toBe(1);
  });
});

describe("adresseProfil", () => {
  it("lit un @, un nom ou une adresse", () => {
    expect(adresseProfil("instagram", "@lou.test")).toBe("https://www.instagram.com/lou.test/");
    expect(adresseProfil("instagram", "https://www.instagram.com/lou.test/?hl=fr")).toBe("https://www.instagram.com/lou.test/");
    expect(adresseProfil("tiktok", "tiktok.com/@lou_test")).toBe("https://www.tiktok.com/@lou_test");
  });
  it("sans compte lisible, ouvre le réseau ; rien pour un autre réseau", () => {
    expect(adresseProfil("instagram", null)).toBe("https://www.instagram.com/");
    expect(adresseProfil("tiktok", "pas de compte")).toBe("https://www.tiktok.com/");
    expect(adresseProfil("autre", "lou")).toBeNull();
  });
});
