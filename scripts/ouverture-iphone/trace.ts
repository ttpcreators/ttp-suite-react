/**
 * Dessin de l'animation d'ouverture de l'app iPhone (Marc, 28/12/2026), image par image.
 * Repris tel quel de la vidéo : projet ttp-videos, remotion/src/brand/OuvertureApp.tsx (mêmes
 * tracés, durées et courbes ; 60 images par seconde). Rien ici ne touche à la page : `imageA`
 * donne ce qu'il faut dessiner, `dessin.ts` le dessine.
 */

/** La signature, dans la typographie choisie par Marc (29/12/2026) : celle d'Apple, fine et serrée. */
export const SIGNATURE = { texte: "trust the process.", graisse: 300, espacement: -0.053 };
/** Place de chaque lettre et largeur de la ligne, mesurées par `dessin.ts` pour un corps de 1000. */
export type Mesures = { x: number[]; largeur: number; xh: number };

export const OUVERTURE_IPS = 60;
export const OUVERTURE_DUREE = 204; // 3,4 s
export const BORDEAUX = "#49060e";

type Courbe = (x: number) => number;

/** Courbe de Bézier (0,0) → (1,1), comme cubic-bezier() en CSS. */
export function bezier(x1: number, y1: number, x2: number, y2: number): Courbe {
  const val = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let bas = 0;
    let haut = 1;
    for (let i = 0; i < 24; i++) {
      const s = (bas + haut) / 2;
      if (val(x1, x2, s) < x) bas = s;
      else haut = s;
    }
    return val(y1, y2, (bas + haut) / 2);
  };
}

const ENTREE = bezier(0.16, 1, 0.3, 1); // départ vif, arrivée douce : toutes les entrées
const PLACE = bezier(0.7, 0, 0.2, 1); // déjà à l'écran : la même courbe que les portes du site
const ETIRE = bezier(0.3, 0, 0.1, 1);
const ELAN = bezier(0.4, 0, 0.6, 1);
const t = (f: number, a: number, b: number, e: Courbe = ENTREE) => e((f - a) / (b - a));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

// Le logo, centré sur (0, 0) : ovale de 366 × 472 (bord extérieur), trait de 15.
const RX = 366;
const RY = 472;
const TRAIT = 15;
const HAUT = 259 - 500;
const BAS = 776 - 500;

const ovale = (rx: number, ry: number) =>
  rx <= 0.01 || ry <= 0.01 ? "" : `M${-rx} 0A${rx} ${ry} 0 1 1 ${rx} 0A${rx} ${ry} 0 1 1 ${-rx} 0Z`;
const anneau = (ex: number, ey: number, ix: number, iy: number) => ovale(ex, ey) + ovale(ix, iy);

/**
 * Le T de droite (celui de gauche est son reflet), par étapes : `pousse` étire la barre centrale,
 * `epais` lui donne sa largeur, `fente` sépare les deux T, `bras` et `pied` déplient les empattements.
 */
function moitie(pousse: number, epais: number, fente: number, bras: number, pied: number): string {
  const milieu = (HAUT + BAS) / 2;
  const y = (v: number) => mix(milieu, v - 500, pousse).toFixed(2);
  const fut = mix(5, 92, epais);
  const a = (v: number) => mix(fut, v, bras).toFixed(2);
  const p = (v: number) => mix(fut, v, pied).toFixed(2);
  const ya = (v: number) => y(mix(259, v, bras));
  const yp = (v: number) => y(mix(776, v, pied));
  const g = (30 * fente).toFixed(2);
  const g2 = (18 * fente).toFixed(2);
  const F = fut.toFixed(2);
  return [
    `M0 ${y(259)}`,
    `C${a(80)} ${ya(262)} ${a(190)} ${ya(262)} ${a(259)} ${ya(253)}`,
    `C${a(245)} ${ya(265)} ${a(243)} ${ya(285)} ${a(248)} ${ya(302)}`,
    `C${a(253)} ${ya(318)} ${a(262)} ${ya(338)} ${a(269)} ${ya(359)}`,
    `Q${a(269)} ${ya(365)} ${a(264)} ${ya(361)}`,
    `C${a(245)} ${ya(328)} ${a(205)} ${ya(279)} ${a(152)} ${ya(279)}`,
    `C${a(112)} ${ya(279)} ${F} ${ya(298)} ${F} ${ya(344)}`,
    `L${F} ${yp(696)}`,
    `C${F} ${yp(733)} ${p(118)} ${yp(761)} ${p(153)} ${yp(776)}`,
    `L0 ${y(776)}`,
    `C${g2} ${y(776)} ${g} ${y(754)} ${g} ${y(716)}`,
    `L${g} ${y(318)}`,
    `C${g} ${y(281)} ${g2} ${y(259)} 0 ${y(259)}Z`,
  ].join("");
}

export type ImageOuverture = {
  /** Le bordeaux a rempli l'écran. */
  plein: boolean;
  /** Logo de départ (bordeaux de jour, blanc de nuit) ; `null` une fois recouvert. */
  depart: { transform: string; ovale: string } | null;
  signe: string;
  /** Anneau bordeaux qui déborde du trait, et qui découpe le logo blanc ; vide avant. */
  flot: { transform: string; d: string } | null;
  /** Logo blanc posé sur le bordeaux. */
  blanc: { transform: string; ovale: string } | null;
  lettres: { transform: string; opacite: number }[];
};

/** Ce qu'il faut dessiner à l'image `f` (0 à 204) sur un écran de W × H. */
export function imageA(f: number, W: number, H: number, nuit: boolean, nom: Mesures): ImageOuverture {
  // 1. Un point grandit et s'étire en ovale ; il se creuse jusqu'au trait fin du logo.
  const rond = t(f, 4, 58);
  const etire = t(f, 14, 58, ETIRE);
  const creuse = t(f, 13, 62);
  const ryNow = mix(RX, RY, etire);

  // 2. Le signe : une ligne au centre, qui s'épaissit, se fend en deux T, puis déplie bras et pieds.
  const pousse = t(f, 24, 58);
  const signe = pousse > 0 ? moitie(pousse, t(f, 33, 74), t(f, 34, 72), t(f, 39, 80), t(f, 42, 80)) : "";

  // 3. Le bordeaux part du trait : dehors jusqu'aux coins de l'écran, dedans jusqu'au centre.
  const taille = (W * 0.36) / (2 * RX);
  const elan = t(f, 78, 91, ELAN) * 0.05;
  const avance = t(f, 86, 116, PLACE);
  const coin = 1.04 * Math.hypot(W / 2 / (RX * taille), H / 2 / (RY * taille));
  const dehors = mix(1, coin / 0.95, avance);
  const dedans = 1 - t(f, 86, 106, PLACE);
  const inonde = f >= 86;
  const plein = avance >= 1;
  const centre = `translate(${W / 2} ${H / 2}) scale(${taille * (1 - elan)})`;

  // 4. Le logo blanc se range à gauche et la signature s'écrit, le tout sur 76 % de la largeur.
  const range = t(f, 114, 152, PLACE);
  const petit = (W * 0.118) / (2 * RX);
  const k = mix(taille * (1 - elan), petit, range);
  const espace = W * 0.036;
  const total = W * 0.76;
  const lettre = (total - 2 * RX * petit - espace) / nom.largeur;
  const base = H / 2 + (nom.xh * lettre) / 2;
  const xLogo = mix(W / 2, (W - total) / 2 + RX * petit, range);
  const xNom = xLogo + RX * k + espace;
  const traitBlanc = nuit ? 1 : t(f, 94, 118);
  const trait = TRAIT * mix(1, 1.35, range) * traitBlanc;

  return {
    plein,
    signe,
    depart: plein
      ? null
      : {
          transform: centre,
          ovale: anneau(RX * rond, ryNow * rond, Math.max(0, (RX - TRAIT) * creuse), Math.max(0, (ryNow - TRAIT) * creuse)),
        },
    flot: inonde && !plein ? { transform: centre, d: anneau(RX * dehors, RY * dehors, (RX - TRAIT) * dedans, (RY - TRAIT) * dedans) } : null,
    blanc: inonde
      ? { transform: `translate(${xLogo} ${H / 2}) scale(${k})`, ovale: trait > 0 ? anneau(RX, RY, RX - trait, RY - trait) : "" }
      : null,
    lettres: nom.x.map((x, i) => {
      const e = t(f, 126 + i * 1.6, 154 + i * 1.6);
      return {
        transform: `translate(${xNom + x * lettre - (1 - e) * W * 0.018} ${base}) scale(${lettre})`,
        opacite: Math.min(1, e * 1.25),
      };
    }),
  };
}
