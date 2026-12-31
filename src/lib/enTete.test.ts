import { describe, expect, it } from "vitest";
import { enTeteApres, type EnTete } from "./enTete";

const FIN = 2000;
const suivre = (places: number[], depart: EnTete = { y: 0, course: 0, rangee: false }) =>
  places.reduce((e, y) => enTeteApres(e, y, () => FIN), depart);

describe("enTeteApres", () => {
  it("s'efface en descendant, revient en remontant", () => {
    const bas = suivre([40, 80, 120, 180]);
    expect(bas.rangee).toBe(true);
    expect(suivre([170, 150], bas).rangee).toBe(false);
  });
  it("reste en haut de page", () => {
    expect(suivre([20, 45, 70]).rangee).toBe(false);
    expect(suivre([60], { y: 90, course: 90, rangee: true }).rangee).toBe(false);
  });
  it("ne bouge pas pour un doigt qui tremble", () => {
    const bas = suivre([100, 200]);
    expect(suivre([192, 198, 190, 196], bas).rangee).toBe(true);
    const haut = suivre([300, 270], bas);
    expect(haut.rangee).toBe(false);
    expect(suivre([276, 272, 280], haut).rangee).toBe(false);
  });
  it("le rebond du bas de page ne la ramène pas, remonter ensuite si", () => {
    const bout = suivre([1900, 2060], { y: 1800, course: 400, rangee: true });
    const pose = suivre([2040, 2015, FIN], bout);
    expect(pose.rangee).toBe(true);
    expect(suivre([1990, 1970], pose).rangee).toBe(false);
  });
  it("une page replacée d'un coup ne change rien", () => {
    expect(suivre([900], { y: 100, course: 0, rangee: false }).rangee).toBe(false);
    expect(suivre([300], { y: 900, course: 60, rangee: true }).rangee).toBe(true);
  });
});
