import { describe, expect, it } from "vitest";
import { prochaineAction } from "./collabQui";

describe("prochaineAction", () => {
  it("qui doit agir et si c'est en retard", () => {
    expect(prochaineAction(3, 2)).toEqual({ step: 4, qui: "createur", delai: 7, enRetard: false });
    expect(prochaineAction(4, 5)).toEqual({ step: 5, qui: "marque", delai: 3, enRetard: true });
    expect(prochaineAction(8, null)).toMatchObject({ qui: "marque", enRetard: false });
    expect(prochaineAction(11, 3)).toBeNull();
  });
});
