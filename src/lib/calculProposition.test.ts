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
  it("le geste commercial s'ajoute après la remise", () => {
    expect(K.campagne([{ reel: 4000, carrousel: 3000, post: 2400, lots: 1400 }], { reel: 3, lots: 3 }, 10)!.total).toBe(10_950);
  });
  it("une option se paie par tranche, sauf celles déjà comprises", () => {
    expect(K.option(4000, 30, 2, 0)).toBe(2400);
    expect(K.option(4000, 25, 2, 1)).toBe(1000);
    expect(K.option(4000, 25, 1, 1)).toBe(0);
  });
});
