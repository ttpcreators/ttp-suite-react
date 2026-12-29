import { describe, expect, it } from "vitest";
import { contexte, lireRdvPrepare } from "./programmer";

describe("rendez-vous préparé avec son contexte", () => {
  it("relit ce qui a été préparé et ignore le reste", () => {
    expect(lireRdvPrepare(JSON.stringify({ title: " Appel ", date: "2027-01-05", time: "15h", who: "Léna", autre: 1 }))).toEqual({ title: "Appel", date: "2027-01-05", time: undefined, type: undefined, who: "Léna", description: undefined, collabId: undefined });
    expect(lireRdvPrepare()).toEqual({});
    expect(lireRdvPrepare("pas du json")).toEqual({});
  });
  it("n'écrit que les lignes remplies", () => {
    expect(contexte(["Téléphone", "06 00 00 00 00"], ["Email", ""], ["Rôle", null], ["", "Note libre"])).toBe("Téléphone : 06 00 00 00 00\nNote libre");
  });
});
