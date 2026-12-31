import { describe, expect, it } from "vitest";
import { AVANCE, nbPaquets, PAQUET, paquetsADessiner, paquetsEntre, place, RESERVE, type Etendue } from "./fenetreListe";

const LIGNES = 2800;
const H = 64;
const ECRAN = 874;

/** Images dessinées jusqu'à ce que la réserve soit pleine, l'écran immobile à `haut`. */
function remplir(haut: number, depart: Etendue) {
  let e = depart;
  for (let i = 0; i < 40; i += 1) {
    const suite = paquetsADessiner(haut, haut + ECRAN, e, LIGNES, [], H);
    if (suite === e) return e;
    // Un paquet par côté au plus, une fois l'écran couvert.
    if (i) expect(suite[1] - e[1] + (e[0] - suite[0])).toBeLessThanOrEqual(2);
    e = suite;
  }
  throw new Error("la réserve ne se remplit jamais");
}

describe("fenêtre d'une longue liste", () => {
  it("compte les paquets, le dernier incomplet compris", () => {
    expect(nbPaquets(0)).toBe(0);
    expect(nbPaquets(PAQUET)).toBe(1);
    expect(nbPaquets(PAQUET + 1)).toBe(2);
  });

  it("laisse exactement la place des lignes qu'elle ne dessine pas", () => {
    const [a, b] = paquetsADessiner(40_000, 40_000 + ECRAN, [0, 2], LIGNES, [], H);
    const n = nbPaquets(LIGNES);
    expect(place(0, a, LIGNES, [], H) + place(a, b, LIGNES, [], H) + place(b, n, LIGNES, [], H)).toBe(LIGNES * H);
    expect(place(0, nbPaquets(23), 23, [], H)).toBe(23 * H);
  });

  it("dessine l'écran et de l'avance, jamais toute la liste", () => {
    for (const haut of [0, 5_000, 90_000, LIGNES * H - ECRAN]) {
      const [a, b] = remplir(haut, [0, 1]);
      expect(place(0, a, LIGNES, [], H)).toBeLessThanOrEqual(Math.max(0, haut));
      expect(place(0, b, LIGNES, [], H)).toBeGreaterThanOrEqual(Math.min(haut + ECRAN, LIGNES * H));
      expect((b - a) * PAQUET).toBeLessThanOrEqual(80);
    }
  });

  it("comble un trou en une fois, puis la réserve un paquet à la fois", () => {
    const [a, b] = paquetsADessiner(10_000, 10_000 + ECRAN, [0, 1], LIGNES, [], H);
    expect(place(0, a, LIGNES, [], H)).toBeLessThanOrEqual(10_000);
    expect(place(0, b, LIGNES, [], H)).toBeGreaterThanOrEqual(10_000 + ECRAN);
    const plein = remplir(10_000, [a, b]);
    expect(place(0, plein[0], LIGNES, [], H)).toBeLessThanOrEqual(10_000 - RESERVE);
    expect(place(0, plein[1], LIGNES, [], H)).toBeGreaterThanOrEqual(10_000 + ECRAN + RESERVE);
  });

  it("suit un défilement rapide sans jamais laisser de blanc ni garder ce qui est loin", () => {
    let e = remplir(10_000, [0, 1]);
    for (let haut = 10_000; haut < 60_000; haut += 90) {
      e = paquetsADessiner(haut, haut + ECRAN, e, LIGNES, [], H);
      expect(place(0, e[1], LIGNES, [], H)).toBeGreaterThanOrEqual(haut + ECRAN);
      expect(place(0, e[0], LIGNES, [], H)).toBeGreaterThan(haut - AVANCE - 2 * PAQUET * H);
    }
  });

  it("suit les hauteurs mesurées", () => {
    const mesures = [1000, 1000];
    expect(place(0, 2, LIGNES, mesures, H)).toBe(2000);
    expect(paquetsEntre(1000, 1500, LIGNES, mesures, H)).toEqual([1, 2]);
  });

  it("garde un paquet à l'écran quand la liste raccourcit sous nos pieds (recherche)", () => {
    expect(paquetsEntre(90_000, 90_874, 50, [], H)).toEqual([nbPaquets(50) - 1, nbPaquets(50)]);
    expect(paquetsADessiner(0, ECRAN, [100, 104], 50, [], H)[0]).toBe(0);
    expect(paquetsEntre(-500, -100, 50, [], H)).toEqual([0, 1]);
  });
});
