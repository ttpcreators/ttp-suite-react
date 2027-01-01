// Le prix d'une campagne sur mesure. Les mêmes règles que le serveur (_shared/prixEnsemble.ts), au même euro :
// src/lib/calculProposition.test.ts compare les deux sur des milliers de choix. Un changement ici se fait aussi là.
"use strict";
(function (g) {
  const arrondi = (n) => (n > 0 ? Math.round(n / (n < 1000 ? 10 : 50)) * (n < 1000 ? 10 : 50) : 0);
  const FORMATS = ["reel", "carrousel", "post", "lots"];
  const contenus = (q) => FORMATS.reduce((s, f) => s + (q[f] || 0), 0);
  /** Remise TOTALE en %, pour `u` contenus par créateur et `n` créateurs. Au-delà de 25 % : une story offerte. */
  function remise(u, n) {
    const r = (u >= 6 ? 25 : u >= 3 ? 20 : u >= 2 ? 15 : 0) + 5 * (n - 1);
    return { pct: Math.min(25, r), bonus: r > 25 };
  }
  /** `geste` : la remise de plus accordée par Marc à cette marque, en %. `unites` : pour chaque créateur choisi, le prix d'un Reel, d'un carrousel, d'une photo et d'un lot de 3 stories. */
  function campagne(unites, q, geste) {
    const u = contenus(q);
    if (!unites.length || !u) return null;
    const plein = unites.reduce((s, x) => s + FORMATS.reduce((t, f) => t + (x[f] || 0) * (q[f] || 0), 0), 0);
    const { pct, bonus } = remise(u, unites.length);
    const total = Math.min(plein, Math.max(arrondi(plein * (1 - pct / 100)), Math.ceil((plein * 0.75) / 10) * 10));
    return { plein, total: geste ? arrondi(total * (1 - geste / 100)) : total, pct, bonus };
  }
  /** Une option : un pourcentage du prix, par tranche de durée. Les tranches déjà comprises ne se paient pas. */
  const option = (total, pct, tranches, comprises) => Math.round((total * pct * Math.max(0, tranches - (comprises || 0))) / 100);
  g.TTP_CALCUL = { FORMATS, contenus, remise, campagne, option };
})(typeof window === "undefined" ? globalThis : window);
