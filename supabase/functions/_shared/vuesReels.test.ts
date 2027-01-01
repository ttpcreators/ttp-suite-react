import { describe, expect, it } from "vitest";
import { cpm, vuesDeMarque, vuesDuJour, vuesHabituelles, type ReelLu } from "./vuesReels.ts";

const T = Date.parse("2027-01-01T12:00:00Z");
const reel = (jours: number, views: number | null, caption = ""): ReelLu => ({ at: new Date(T - jours * 864e5).toISOString(), product: "REELS", views, caption });

describe("vues habituelles", () => {
  it("prend la médiane : un Reel viral ne change rien", () => {
    const r = vuesHabituelles([8, 9, 10, 11, 12, 13, 14].map((j, i) => reel(j, i === 0 ? 5_000_000 : 1000 * i)), T).vues!;
    expect(r.mediane).toBe(4000);
    expect(r).toMatchObject({ reels: 7, min: 1000, max: 5_000_000, du: "2026-12-18", au: "2026-12-24" });
  });
  it("écarte les vidéos neuves, trop vieilles, sans vues, de marque, et les photos", () => {
    const bons = [10, 11, 12, 13, 14, 15].map((j) => reel(j, 1000));
    const mauvais = [reel(2, 9e6), reel(120, 9e6), reel(20, null), reel(20, 0), reel(21, 9e6, "Collaboration commerciale avec une marque"), reel(22, 9e6, "-10 % avec mon CODE PROMO"), { ...reel(23, 9e6), product: "FEED", type: "IMAGE" }];
    expect(vuesHabituelles([...mauvais, ...bons], T).vues).toMatchObject({ mediane: 1000, reels: 6, max: 1000 });
  });
  it("ne garde que les 12 plus récentes", () => {
    const r = vuesHabituelles([...Array.from({ length: 12 }, (_, i) => reel(8 + i, 100)), reel(60, 9e6)], T).vues!;
    expect(r).toMatchObject({ reels: 12, max: 100 });
  });
  it("ne donne aucun chiffre sous 6 Reels, et dit pourquoi", () => {
    expect(vuesHabituelles([8, 9, 10, 11, 12].map((j) => reel(j, 1000)), T)).toEqual({ vues: null, raison: "5 Reels utilisables, il en faut 6" });
    expect(vuesHabituelles(null, T).vues).toBeNull();
    expect(vuesHabituelles([{ ...reel(8, 1000), at: "illisible" }], T).vues).toBeNull();
  });
  it("compare les vidéos de marque à part, à partir de trois", () => {
    const pub = [10, 20, 30].map((j, i) => reel(j, 1000 * (i + 1), "#pub"));
    expect(vuesDeMarque(pub, T)).toEqual({ mediane: 2000, reels: 3 });
    expect(vuesDeMarque(pub.slice(1), T)).toBeNull();
  });
  it("calcule le coût pour 1 000 vues", () => {
    expect(cpm(4000, 337_500)).toBe(11.85);
    expect(cpm(0, 1000)).toBeNull();
    expect(cpm(100, 0)).toBeNull();
  });
  it("garde l'ancien relevé avec sa date quand Meta ne donne rien", () => {
    const now = new Date(T).toISOString(), vieux = { mediane: 10, le: "2026-12-20" };
    expect(vuesDuJour([reel(10, null)], vieux, now)).toMatchObject({ vues: vieux });
    expect(vuesDuJour([], undefined, now)).toEqual({});
    expect(vuesDuJour([8, 9, 10, 11, 12, 13].map((j) => reel(j, 1000)), vieux, now)).toMatchObject({ vues: { mediane: 1000, le: "2027-01-01" }, vuesWhy: null });
    expect(vuesDuJour([reel(10, 1000)], vieux, now)).toMatchObject({ vues: null, vuesWhy: "1 Reel utilisable, il en faut 6" });
  });
});
