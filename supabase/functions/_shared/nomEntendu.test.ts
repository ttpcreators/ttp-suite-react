import { describe, expect, it } from "vitest";
import { distance, nomProche, proximite, son } from "./nomEntendu.ts";

describe("un nom entendu à l'oral", () => {
  it("le même son, écrit autrement", () => {
    for (const [a, b] of [["Johanna", "Yoana"], ["Filipe", "Philippe"], ["Katia", "Catia"], ["Loris", "Lauris"], ["Maxim", "Maxime"], ["Yanis", "Ianis"], ["Shérif", "Chérif"]]) {
      expect(proximite(a, b), `${a} / ${b} : ${son(a)} / ${son(b)}`).toBeGreaterThanOrEqual(1);
    }
    expect(son("Johanna")).toBe(son("Yoana"));
  });
  it("une ou deux lettres d'écart, selon la longueur", () => {
    expect(proximite("Verdon", "Vardon")).toBe(1);
    expect(proximite("Fitayia", "Filaya")).toBeGreaterThanOrEqual(1);
    expect(proximite("Lumio", "Lumia")).toBe(1);
  });
  it("deux noms différents restent différents", () => {
    for (const [a, b] of [["Nova", "Kora"], ["Léa", "Léo"], ["Hugo", "Inès"], ["Nova", "Halto"], ["Zoé", "Noé"], ["Paul", "Saul"], ["Marc", "Mars"]]) {
      expect(proximite(a, b), `${a} / ${b}`).toBe(0);
    }
  });
  it("un nom en plusieurs mots : ceux qui comptent doivent tous se retrouver", () => {
    expect(nomProche("Verdon Entertainment", "Vardon Entertainment")).toBe(1);
    expect(nomProche("Verdon", "Vardon Entertainment")).toBe(1);
    expect(nomProche("Julie Nova", "Julie (Nova)")).toBe(3);
    expect(nomProche("Entertainment", "Vardon Entertainment")).toBe(0);
    expect(nomProche("Julie Filaya", "Julie (Nova)")).toBe(0);
    expect(nomProche("Body Gold", "bodygold")).toBe(3);
  });
  it("la distance s'arrête tôt", () => {
    expect(distance("abc", "abcdef", 2)).toBe(3);
    expect(distance("abc", "abd", 2)).toBe(1);
  });
});
