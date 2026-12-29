import { describe, expect, it } from "vitest";
import { OUVERTURE_DUREE, SIGNATURE, bezier, imageA, type Mesures } from "./trace";

const W = 402;
const H = 874;
const NOM: Mesures = { x: [...SIGNATURE.texte].map((_, i) => i * 340), largeur: 6100, xh: 526 };

describe("animation d'ouverture de l'app iPhone", () => {
  it("commence par un fond uni, comme l'écran de lancement", () => {
    const im = imageA(0, W, H, false, NOM);
    expect(im.depart?.ovale).toBe("");
    expect(im.signe).toBe("");
    expect(im.flot).toBeNull();
    expect(im.blanc).toBeNull();
    expect(im.lettres.every((l) => l.opacite === 0)).toBe(true);
  });

  it("finit sur le bordeaux plein, logo et signature entiers", () => {
    const im = imageA(OUVERTURE_DUREE, W, H, false, NOM);
    expect(im.plein).toBe(true);
    expect(im.depart).toBeNull();
    expect(im.lettres).toHaveLength(SIGNATURE.texte.length);
    expect(im.lettres.every((l) => l.opacite === 1)).toBe(true);
  });

  it("le bordeaux couvre les coins de l'écran avant de devenir le fond", () => {
    for (const [w, h] of [[375, 667], [402, 874], [440, 956]]) {
      const im = imageA(115.9, w, h, false, NOM);
      const k = Number(/scale\(([\d.]+)\)/.exec(im.flot!.transform)![1]);
      const [, rx, ry] = /^M-[\d.]+ 0A([\d.]+) ([\d.]+)/.exec(im.flot!.d)!.map(Number);
      expect(Math.hypot(w / 2 / (rx * k), h / 2 / (ry * k))).toBeLessThan(1);
    }
  });

  it("courbes : bornes exactes et ligne droite", () => {
    expect(bezier(0.7, 0, 0.2, 1)(0)).toBe(0);
    expect(bezier(0.7, 0, 0.2, 1)(1)).toBe(1);
    expect(bezier(0.25, 0.25, 0.75, 0.75)(0.4)).toBeCloseTo(0.4, 5);
  });
});
