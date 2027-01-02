import { describe, expect, it } from "vitest";
import { aRemonter, archiverReels, cpm, remonteAssez, videoDeMarque, vuesDeMarque, vuesDuJour, vuesHabituelles, type ReelLu } from "./vuesReels.ts";

const T = Date.parse("2027-01-01T12:00:00Z");
let n = 0;
const reel = (jours: number, views: number | null, caption = ""): ReelLu => ({ id: `r${n++}`, at: new Date(T - jours * 864e5).toISOString(), product: "REELS", views, caption });
/** Un Reel tous les `pas` jours, de 8 à 88 jours. */
const serie = (pas: number, vues: (i: number) => number) => Array.from({ length: Math.floor(80 / pas) + 1 }, (_, i) => reel(8 + i * pas, vues(i)));
const lire = (p: ReelLu[]) => vuesHabituelles(archiverReels([], p, T), T);

describe("vues habituelles, lissées sur trois mois", () => {
  it("ni un Reel viral, ni un raté ne bougent le chiffre", () => {
    const base = serie(4, (i) => 9000 + (i % 5) * 500), avant = lire(base).vues!.mediane;
    expect(lire([...base, reel(9, 20_000_000)]).vues!.mediane).toBeLessThan(avant * 1.06);
    expect(lire([...base, reel(9, 12)]).vues!.mediane).toBeGreaterThan(avant * 0.94);
  });
  it("une semaine exceptionnelle ne remplace pas trois mois, même pour qui publie beaucoup", () => {
    const calme = serie(1, () => 10_000), folle = Array.from({ length: 14 }, (_, i) => reel(8 + i / 2, 400_000));
    expect(lire([...folle, ...calme]).vues).toMatchObject({ mediane: 10_000, reels: 95 });
  });
  it("refuse un chiffre qui ne couvre pas quatre semaines, ou moins de 6 Reels", () => {
    expect(lire(Array.from({ length: 20 }, (_, i) => reel(8 + i / 4, 1000))).raison).toContain("ne couvrent que");
    expect(lire([10, 30, 50].map((j) => reel(j, 1000)))).toEqual({ vues: null, raison: "3 Reels utilisables sur trois mois, il en faut 6" });
    expect(vuesHabituelles(null, T).vues).toBeNull();
  });
  it("écarte les vidéos neuves, trop vieilles, sans vues, de marque, et les photos", () => {
    const bons = [10, 20, 30, 40, 50, 60].map((j) => reel(j, 1000));
    const mauvais = [reel(2, 9e6), reel(120, 9e6), reel(20, null), reel(20, 0), reel(21, 9e6, "Collaboration commerciale avec une marque"), { ...reel(23, 9e6), product: "FEED", type: "IMAGE" }, { ...reel(24, 9e6), at: "illisible" }];
    expect(lire([...mauvais, ...bons]).vues).toMatchObject({ mediane: 1000, reels: 6, max: 1000, semaines: 7 });
  });
  it("reconnaît une vidéo de marque, pas un mot du quotidien", () => {
    for (const x of ["-10 % avec mon CODE PROMO", "Tenues : marque -10% code NINA10", "produits de la marque, gifting *", "Invitation de l'appli", "#pub", "#collaborationcommerciale", "Offerts par la marque"]) expect(videoDeMarque(x)).toBe(true);
    for (const x of ["Le code de la route", "On public un vlog", "Mes 5 conseils", null]) expect(videoDeMarque(x)).toBe(false);
  });
  it("garde les Reels d'un jour à l'autre, met leurs vues à jour et oublie les vieux", () => {
    const a = { ...reel(10, 100), id: "a" }, vieux = { ...reel(89, 50), id: "v" };
    const j1 = archiverReels([], [a, vieux], T), j2 = archiverReels(j1, [{ ...a, views: 300 }], T + 2 * 864e5);
    expect(j2.map((r) => [r.i, r.v])).toEqual([["a", 300]]);
    expect(archiverReels("abîmé", [{ ...a, id: undefined }], T)).toEqual([]);
  });
  it("compare les vidéos de marque à part, à partir de trois", () => {
    const pub = [10, 20, 30].map((j, i) => reel(j, 1000 * (i + 1), "#pub"));
    expect(vuesDeMarque(archiverReels([], pub, T), T)).toEqual({ mediane: 2000, reels: 3 });
    expect(vuesDeMarque(archiverReels([], pub.slice(1), T), T)).toBeNull();
  });
  it("relit les anciens posts une fois, puis seulement après une panne", () => {
    const now = new Date(T).toISOString();
    expect(aRemonter({}, T)).toBe(true);
    expect(aRemonter({ reelsComplet: true, ok: now }, T)).toBe(false);
    expect(aRemonter({ reelsComplet: true, ok: "2026-12-01T00:00:00Z" }, T)).toBe(true);
    expect([remonteAssez([reel(5, 1), reel(91, 1)], T), remonteAssez([reel(50, 1)], T), remonteAssez([], T)]).toEqual([true, false, false]);
  });
  it("calcule le coût pour 1 000 vues", () => {
    expect(cpm(4000, 337_500)).toBe(11.85);
    expect([cpm(0, 1000), cpm(100, 0)]).toEqual([null, null]);
  });
  it("garde l'ancien relevé avec sa date quand Meta ne donne rien", () => {
    const now = new Date(T).toISOString(), vieux = { mediane: 10, le: "2026-12-20" };
    expect(vuesDuJour([reel(10, null)], { vues: vieux }, now)).toMatchObject({ vues: vieux });
    expect(vuesDuJour([], {}, now)).toEqual({});
    expect(vuesDuJour(serie(8, () => 1000), { vues: vieux }, now)).toMatchObject({ vues: { mediane: 1000, le: "2027-01-01" }, vuesWhy: null });
    expect(vuesDuJour([reel(10, 1000)], { vues: vieux }, now)).toMatchObject({ vues: null });
  });
});
