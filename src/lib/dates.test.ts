import { describe, expect, it } from "vitest";
import { fmtAgoDays, fmtAgoSince, fmtDepuis, fmtDay, fmtDayTitle, fmtDayAny, fmtDayTime } from "./dates";

const NOW = new Date(2026, 9, 22, 12);

describe("formats d'affichage", () => {
  it("un jour : sans année cette année, avec année sinon", () => {
    expect(fmtDay("2026-10-04", "fr-FR", NOW)).toBe("4 oct.");
    expect(fmtDay("2025-10-21", "fr-FR", NOW)).toBe("21 oct. 2025");
    expect(fmtDay(new Date(2026, 0, 3).getTime(), "fr-FR", NOW)).toBe("3 janv.");
    expect(fmtDay("", "fr-FR", NOW)).toBe("");
    expect(fmtDay("—", "fr-FR", NOW)).toBe("");
    expect(fmtDay("pas une date", "fr-FR", NOW)).toBe("");
  });

  it("autour du Nouvel An, l'année se tait à un mois près et ne laisse jamais de doute", () => {
    const reveillon = new Date(2026, 11, 31, 12);
    expect(fmtDay("2027-01-04", "fr-FR", reveillon)).toBe("4 janv.");
    expect(fmtDay("2026-01-04", "fr-FR", reveillon)).toBe("4 janv. 2026");
    expect(fmtDay("2027-02-20", "fr-FR", reveillon)).toBe("20 févr. 2027");
    expect(fmtDay("2026-03-09", "fr-FR", reveillon)).toBe("9 mars");
    expect(fmtDay("2026-12-20", "fr-FR", new Date(2027, 0, 5, 12))).toBe("20 déc.");
    expect(fmtDay("2027-12-20", "fr-FR", new Date(2027, 0, 5, 12))).toBe("20 déc. 2027");
  });
  it("un jour et l'heure", () => {
    expect(fmtDayTime(new Date(2026, 9, 21, 18, 44), "fr-FR", NOW)).toBe("21 oct. à 18:44");
  });
  it("durée", () => {
    expect([0, 1, 23, 45, 120, 400, 800].map(fmtAgoDays)).toEqual([
      "0 j", "1 j", "23 j", "2 mois", "4 mois", "1 an", "2 ans",
    ]);
    expect(fmtAgoSince(new Date(2026, 9, 20, 12), NOW.getTime())).toBe("2 j");
    const il = (j: number) => new Date(NOW.getTime() - j * 86400000);
    expect([0, 1, 2, 45].map((j) => fmtDepuis(il(j), NOW.getTime()))).toEqual(["aujourd'hui", "hier", "2 j", "2 mois"]);
    expect(fmtDepuis("", NOW.getTime())).toBe("");
  });
  it("une date sous n'importe quelle forme", () => {
    expect(fmtDayAny("2026-11-04", "fr-FR", NOW)).toBe("4 nov.");
    expect(fmtDayAny("04/11/2026", "fr-FR", NOW)).toBe("4 nov.");
    expect(fmtDayAny("10/11/2025", "fr-FR", NOW)).toBe("10 nov. 2025");
    expect(fmtDayAny("fin juin", "fr-FR", NOW)).toBe("fin juin");
    expect(fmtDayAny("", "fr-FR", NOW)).toBe("");
    expect(fmtDayAny("—", "fr-FR", NOW)).toBe("");
  });
});

describe("fmtDayTitle", () => {
  it("écrit le jour en entier, avec une majuscule", () => {
    expect(fmtDayTitle("fr-FR", new Date(2026, 11, 29, 12))).toBe("Mardi 29 décembre");
    expect(fmtDayTitle("en-GB", new Date(2026, 11, 29, 12))).toMatch(/^Tuesday,? 29 December$/);
  });
});
