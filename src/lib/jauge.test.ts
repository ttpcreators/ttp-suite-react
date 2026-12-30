import { describe, expect, it } from "vitest";
import { pourcentObjectif, traitsAllumes } from "./jauge";

describe("jauge de l'objectif", () => {
  it("allume les traits en proportion", () => {
    expect(traitsAllumes(0, 8000, 40)).toBe(0);
    expect(traitsAllumes(4000, 8000, 40)).toBe(20);
    expect(traitsAllumes(8000, 8000, 40)).toBe(40);
    expect(traitsAllumes(16050, 8000, 40)).toBe(40);
  });
  it("le premier euro se voit, et la jauge n'est pleine qu'à l'objectif", () => {
    expect(traitsAllumes(1, 8000, 40)).toBe(1);
    expect(traitsAllumes(7999, 8000, 40)).toBe(39);
    expect(pourcentObjectif(1, 8000)).toBe("1\u00a0%");
    expect(pourcentObjectif(7999, 8000)).toBe("99\u00a0%");
    expect(pourcentObjectif(8000, 8000)).toBe("100\u00a0%");
    expect(pourcentObjectif(16050, 8000)).toBe("200\u00a0%");
  });
  it("sans objectif : rien", () => {
    expect(traitsAllumes(500, 0, 40)).toBe(0);
    expect(pourcentObjectif(500, 0)).toBe("");
  });
});
