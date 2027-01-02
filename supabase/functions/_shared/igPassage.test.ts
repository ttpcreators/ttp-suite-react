import { describe, expect, it } from "vitest";
import { marquesDuPassage } from "./igPassage";

const age = (c: { age: number | null }) => c.age ?? Infinity;
const jamais = (n: number) => Array.from({ length: n }, (_, i) => ({ nom: `n${i}`, age: null }));
const lus = (n: number) => Array.from({ length: n }, (_, i) => ({ nom: `l${i}`, age: i + 1 }));
const noms = (l: { nom: string }[]) => l.map((x) => x.nom).join(" ");

describe("marquesDuPassage", () => {
  it("partage les places entre les comptes jamais lus et les lectures les plus anciennes", () => {
    expect(noms(marquesDuPassage([...jamais(50), ...lus(50)], age, 4))).toBe("n0 n1 l49 l48");
  });

  it("donne les places libres aux autres", () => {
    expect(noms(marquesDuPassage([...jamais(1), ...lus(5)], age, 4))).toBe("n0 l4 l3 l2");
    expect(noms(marquesDuPassage([...jamais(5), ...lus(1)], age, 4))).toBe("n0 n1 n2 l0");
    expect(noms(marquesDuPassage(jamais(6), age, 4))).toBe("n0 n1 n2 n3");
    expect(noms(marquesDuPassage(lus(6), age, 4))).toBe("l5 l4 l3 l2");
  });

  it("moins de comptes que de places : tous, une fois", () => {
    expect(noms(marquesDuPassage([...jamais(1), ...lus(1)], age, 20))).toBe("n0 l0");
    expect(marquesDuPassage([], age, 20)).toEqual([]);
  });
});
