import { describe, expect, it } from "vitest";
import source from "../../public/proposition/calcul.js?raw";
import { prixCampagne } from "../../supabase/functions/_shared/prixEnsemble.ts";

type Calcul = { contenus: (q: object) => number; campagne: (u: object[], q: object, geste?: number) => { plein: number; total: number; pct: number; bonus: boolean } | null; option: (t: number, pct: number, n: number, deja: number) => number };
// Le fichier de la page, tel que la marque le reçoit.
const K = new Function(`const window = {}; ${source.replace('"use strict";', "")}; return window.TTP_CALCUL;`)() as Calcul;

describe("la campagne sur mesure", () => {
  it("donne le même prix que le serveur, au même euro", () => {
    const prix = [{ reel: 5400, carrousel: 4050, post: 3250, lots: 1900 }, { reel: 540, carrousel: 410, post: 320, lots: 190 }, { reel: 1950, carrousel: 1450, post: 1150, lots: 680 }];
    let vus = 0;
    for (const u of [[0], [1], [2], [0, 1], [1, 2], [0, 1, 2]]) for (let reel = 0; reel < 5; reel++) for (let carrousel = 0; carrousel < 4; carrousel++) for (let post = 0; post < 4; post++) for (let lots = 0; lots < 5; lots++) {
      const q = { reel, carrousel, post, lots };
      const pleins = u.map((i) => prix[i].reel * reel + prix[i].carrousel * carrousel + prix[i].post * post + prix[i].lots * lots);
      const serveur = prixCampagne(reel + carrousel + post + lots, pleins), page = K.campagne(u.map((i) => prix[i]), q);
      expect(page && { plein: page.plein, remisePct: page.pct, total: page.total, bonus: page.bonus }).toEqual(serveur);
      vus++;
    }
    expect(vus).toBe(2400);
  });
  it("un créateur sans contenu ne compte pas, et la remise ne dépasse jamais 25 %", () => {
    const a = { reel: 5400, carrousel: 4050, post: 3250, lots: 1900 }, b = { reel: 540, carrousel: 410, post: 320, lots: 190 }, v = (reel: number, lots: number, post = 0) => ({ reel, carrousel: 0, post, lots });
    expect(K.campagne([a, b], [v(2, 2), v(0, 0)])).toEqual(K.campagne([a], v(2, 2)));
    for (let i = 0; i < 300; i++) {
      const t = K.campagne([a, b], [v((i % 6) + 1, i % 4), v(i % 5, i % 7, i % 3 + 1)])!;
      expect(t.total).toBeGreaterThanOrEqual(t.plein * 0.75);
    }
  });
  it("ajouter un contenu ne fait jamais baisser le prix de plus qu'un arrondi (50 €)", () => {
    const a = { reel: 5400, carrousel: 4050, post: 3250, lots: 1900 }, b = { reel: 540, carrousel: 410, post: 320, lots: 190 }, F = ["reel", "carrousel", "post", "lots"] as const;
    const choix = [0, 1, 2, 3].flatMap((reel) => [0, 1, 2].flatMap((carrousel) => [0, 1].flatMap((post) => [0, 1, 2, 3].map((lots) => ({ reel, carrousel, post, lots })))));
    let pire = 0;
    for (const x of choix) for (const y of choix) {
      const t = K.campagne([a, b], [x, y])?.total ?? 0;
      for (const f of F) pire = Math.max(pire, t - K.campagne([a, b], [{ ...x, [f]: x[f] + 1 }, y])!.total, t - K.campagne([a, b], [x, { ...y, [f]: y[f] + 1 }])!.total);
    }
    expect(pire).toBeLessThanOrEqual(50);
  });
  it("le geste commercial s'ajoute après la remise", () => {
    expect(K.campagne([{ reel: 4000, carrousel: 3000, post: 2400, lots: 1400 }], { reel: 3, lots: 3 }, 10)!.total).toBe(10_950);
  });
  it("une option se paie par tranche, sauf celles déjà comprises", () => {
    expect(K.option(4000, 30, 2, 0)).toBe(2400);
    expect(K.option(4000, 25, 2, 1)).toBe(1000);
    expect(K.option(4000, 25, 1, 1)).toBe(0);
  });
});
