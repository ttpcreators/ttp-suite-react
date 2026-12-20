import { describe, expect, it } from "vitest";
import { ajouterMarques } from "./mediakitMarques.ts";

describe("ajouterMarques", () => {
  it("ajoute une marque publiée absente du kit et la note", () => {
    const r = ajouterMarques({ brands: [{ name: "Nova" }] }, ["Lumen"]);
    expect(r?.brands).toEqual([{ name: "Nova" }, { name: "Lumen" }]);
    expect(r?.brandsAuto).toEqual(["lumen"]);
  });
  it("ne double pas une marque déjà dans le kit (casse et espaces ignorés)", () => {
    const r = ajouterMarques({ brands: [{ name: "Nova" }] }, ["  nova "]);
    expect(r?.brands).toEqual([{ name: "Nova" }]);
    expect(r?.brandsAuto).toEqual(["nova"]);
  });
  it("ne remet jamais une marque retirée à la main", () => {
    expect(ajouterMarques({ brands: [], brandsAuto: ["lumen"] }, ["Lumen"])).toBeNull();
  });
  it("crée la liste si le kit n'en a pas, ignore les noms vides", () => {
    expect(ajouterMarques({ bio: "x" }, ["", "Lumen"])?.brands).toEqual([{ name: "Lumen" }]);
  });
  it("laisse un kit illisible tel quel", () => {
    expect(ajouterMarques(null, ["Lumen"])).toBeNull();
    expect(ajouterMarques({ brands: "Nova" }, ["Lumen"])).toBeNull();
    expect(ajouterMarques({ brands: [] }, [])).toBeNull();
  });
});
