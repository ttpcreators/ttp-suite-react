import { describe, expect, it } from "vitest";
import { momentAppel, parMoment } from "./appelsGroupes";

describe("la liste des appels, par moment", () => {
  it("nomme le moment", () => {
    expect(momentAppel("2027-01-02", "2027-01-02")).toBe("Aujourd'hui");
    expect(momentAppel("2027-01-01", "2027-01-02")).toBe("Hier");
    expect(momentAppel("2026-12-28", "2027-01-02")).toBe("Ces derniers jours");
    expect(momentAppel("2026-12-20", "2027-01-02")).toBe("Décembre 2026");
    expect(momentAppel("2027-02-03", "2027-03-20")).toBe("Février");
    expect(momentAppel("", "2027-01-02")).toBe("Sans date");
  });
  it("réunit les appels qui se suivent, sans changer l'ordre", () => {
    const l = ["2027-01-02", "2027-01-02", "2027-01-01", "2026-12-20", "2026-12-03"].map((jour, i) => ({ jour, i }));
    expect(parMoment(l, "2027-01-02").map((g) => [g.titre, g.appels.map((a) => a.i)])).toEqual([["Aujourd'hui", [0, 1]], ["Hier", [2]], ["Décembre 2026", [3, 4]]]);
  });
});
