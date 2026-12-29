import { describe, expect, it } from "vitest";
import { traitRdv } from "./couleurRdv";

const TYPES = ["call", "reunion", "collab", "shoot", "event", "voyage", "deadline"];

describe("traitRdv", () => {
  it("donne une couleur différente à chaque type", () => {
    expect(new Set(TYPES.map(traitRdv)).size).toBe(TYPES.length);
  });

  it("lit le type sans tenir compte des majuscules ni des espaces", () => {
    expect(traitRdv(" Shoot ")).toBe(traitRdv("shoot"));
  });

  it("un type vide ou inconnu prend la couleur d'un événement, jamais du gris", () => {
    for (const t of [null, undefined, "", "autre", "constructor"]) expect(traitRdv(t)).toBe(traitRdv("event"));
  });
});
