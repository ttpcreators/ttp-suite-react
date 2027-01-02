import { describe, expect, it } from "vitest";
import { jourFerie, jourOuvre, plusOuvres } from "./joursFeries.ts";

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
  it("compte en jours ouvrés", () => {
    expect([jourOuvre("2027-01-01"), jourOuvre("2027-01-02"), jourOuvre("2027-01-04")]).toEqual([false, false, true]);
    expect(plusOuvres("2027-01-01", 0)).toBe("2027-01-04"); // férié, puis le week-end
    expect(plusOuvres("2026-12-31", 1)).toBe("2027-01-04");
    expect(plusOuvres("2027-01-07", 2)).toBe("2027-01-11"); // jeudi, puis vendredi et lundi
    expect(plusOuvres("2027-01-09", 1)).toBe("2027-01-12"); // un samedi compte comme le lundi
  });
});
