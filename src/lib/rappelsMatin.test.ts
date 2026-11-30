import { describe, expect, it } from "vitest";
import { rappelsActifs, rappelsColonneAbsente } from "./rappelsMatin";

describe("rappelsColonneAbsente", () => {
  it("colonne absente (SQL pas lancé) : interrupteur caché", () => {
    expect(rappelsColonneAbsente({ code: "42703", message: "column creators.rappels_matin does not exist" })).toBe(true);
    expect(rappelsColonneAbsente({ code: "PGRST204", message: "Could not find the 'rappels_matin' column of 'creators' in the schema cache" })).toBe(true);
  });

  it("autre erreur ou aucune : pas une colonne absente", () => {
    expect(rappelsColonneAbsente(null)).toBe(false);
    expect(rappelsColonneAbsente({ code: "PGRST301", message: "JWT expired" })).toBe(false);
    expect(rappelsColonneAbsente({ message: "Failed to fetch" })).toBe(false);
    expect(rappelsColonneAbsente({ code: "PGRST204", message: "Could not find the 'lang' column" })).toBe(false);
  });
});

describe("rappelsActifs", () => {
  it("activé par défaut, coupé seulement par un « non » explicite", () => {
    expect(rappelsActifs(true)).toBe(true);
    expect(rappelsActifs(null)).toBe(true);
    expect(rappelsActifs(undefined)).toBe(true);
    expect(rappelsActifs(false)).toBe(false);
  });
});
