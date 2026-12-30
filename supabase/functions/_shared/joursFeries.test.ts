import { describe, expect, it } from "vitest";
import { jourFerie } from "./joursFeries.ts";

describe("les jours fériés", () => {
  it("reconnaît les dates fixes", () => {
    expect(jourFerie("2026-12-25")).toBe("Noël");
    expect(jourFerie("2027-01-01")).toBe("jour de l'an");
    expect(jourFerie("2027-07-14")).toBe("14 juillet");
  });
  it("calcule ceux qui suivent Pâques", () => {
    // Pâques : 28 mars 2027.
    expect(jourFerie("2027-03-29")).toBe("lundi de Pâques");
    expect(jourFerie("2027-05-06")).toBe("Ascension");
    expect(jourFerie("2027-05-17")).toBe("lundi de Pentecôte");
  });
  it("compte onze jours par an, et laisse les autres", () => {
    for (const a of [2026, 2027, 2028]) {
      let n = 0;
      for (let t = Date.UTC(a, 0, 1); t < Date.UTC(a + 1, 0, 1); t += 86_400_000) if (jourFerie(new Date(t).toISOString().slice(0, 10))) n++;
      expect(n).toBe(11);
    }
    expect(jourFerie("2026-12-24")).toBeNull();
    expect(jourFerie("2026-12-28")).toBeNull();
    expect(jourFerie("pas une date")).toBeNull();
  });
});
