// Le prix d'une campagne sur mesure. Les mêmes règles que le serveur (_shared/prixEnsemble.ts), au même euro :
// src/lib/calculProposition.test.ts compare les deux sur des milliers de choix. Un changement ici se fait aussi là.
"use strict";
(function (g) {
  const arrondi = (n) => (n > 0 ? Math.round(n / (n < 1000 ? 10 : 50)) * (n < 1000 ? 10 : 50) : 0);
  const FORMATS = ["reel", "carrousel", "post", "lots"];
  const contenus = (q) => FORMATS.reduce((s, f) => s + (q[f] || 0), 0);
  /** La remise du volume, en %, pour un créateur qui publie `u` contenus. */
  const volume = (u) => (u >= 6 ? 25 : u >= 3 ? 20 : u >= 2 ? 15 : 0);
  const plein = (x, q) => FORMATS.reduce((s, f) => s + (x[f] || 0) * (q[f] || 0), 0);
  /** `l` : par créateur, ses prix `x` et ce qu'il publie `q`. Chacun a la remise de son volume, plus 5 points par
   *  autre créateur, à proportion de ce que l'autre publie par rapport à lui. 25 % au plus, puis une story offerte.
   *  Au même contenu pour tous : le tableau validé. Ajouter un créateur ne fait jamais baisser le total. */
  function prix(l) {
    const r = l.map((a) => volume(contenus(a.q)) + 5 * l.reduce((s, b) => s + (b === a ? 0 : Math.min(1, plein(b.x, b.q) / (plein(b.x, a.q) || 1))), 0)), pct = r.map((x) => Math.min(25, x));
    const pleins = l.map((a) => plein(a.x, a.q)), tout = pleins.reduce((s, p) => s + p, 0), sans = l.length > 1 ? l.map((a) => prix(l.filter((b) => b !== a)).total) : [];
    const total = Math.min(tout, Math.max(arrondi(pleins.reduce((s, p, i) => s + p * (100 - pct[i]), 0) / 100), Math.ceil((tout * 75) / 1000) * 10, ...sans));
    return { plein: tout, total, pct: pct.every((x) => x === pct[0]) ? pct[0] : Math.round((1 - total / tout) * 100), bonus: r.every((x) => x > 25) };
  }
  /** `unites` : pour chaque créateur choisi, le prix d'un Reel, d'un carrousel, d'une photo et d'un lot de 3 stories.
   *  `q` : le même contenu pour tous, ou une liste, un contenu par créateur (vide : il ne compte pas).
   *  `geste` : la remise de plus accordée par Marc à cette marque, en %. */
  function campagne(unites, q, geste) {
    const l = unites.map((x, i) => ({ x, q: Array.isArray(q) ? q[i] : q })).filter((y) => contenus(y.q));
    if (!l.length) return null;
    const t = prix(l);
    return geste ? { ...t, total: arrondi(t.total * (1 - geste / 100)) } : t;
  }
  /** Une option : un pourcentage du prix, par tranche de durée. Les tranches déjà comprises ou offertes ne se paient pas. */
  const option = (total, pct, tranches, comprises) => Math.round((total * pct * Math.max(0, tranches - (comprises || 0))) / 100);
  g.TTP_CALCUL = { FORMATS, contenus, campagne, option };
})(typeof window === "undefined" ? globalThis : window);
