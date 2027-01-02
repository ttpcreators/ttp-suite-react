import { describe, expect, it } from "vitest";
import { completerFils } from "./filsDm";

const fils = (...ids: string[]) => ids.map((id) => ({ id }));
const ids = (l: { id: string }[]) => l.map((x) => x.id).join("");

describe("completerFils", () => {
  it("garde les conversations plus anciennes à la suite des plus récentes", () => {
    expect(ids(completerFils(fils("a", "b", "c"), fils("b", "c", "d", "e"), 3))).toBe("abcde");
  });

  it("une ancienne conversation qui reçoit un message remonte, sans rester en double", () => {
    expect(ids(completerFils(fils("e", "a", "b"), fils("a", "b", "c", "d", "e"), 3))).toBe("eabcd");
  });

  it("la version relue gagne", () => {
    expect(completerFils([{ id: "a", masque: true }], [{ id: "a", masque: false }, { id: "b", masque: false }], 1)).toEqual([{ id: "a", masque: true }, { id: "b", masque: false }]);
  });

  it("une page incomplète est toute la liste : une conversation supprimée ne revient pas", () => {
    expect(ids(completerFils(fils("a"), fils("a", "b"), 3))).toBe("a");
    expect(ids(completerFils(fils("a", "b", "c"), null, 3))).toBe("abc");
  });
});
