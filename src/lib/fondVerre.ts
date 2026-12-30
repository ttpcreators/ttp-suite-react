/**
 * Photo de fond du thème Verre, choisie pour TOUTE l'agence (Marc, 27 déc. 2026 : « changer
 * l'image en fond pour tout le monde »). Réglage d'équipe, clé `verreFond` du blob agence.
 * Clé absente ou valeur refusée = la photo d'origine (src/assets/verre/).
 *
 * Ce fichier ne contient que des calculs : il ne touche ni à la page ni au réseau.
 */
export const CLE_FOND_VERRE = "verreFond";

export type FondVerre = {
  /** Heure du changement (sert de numéro de version). */
  v: number;
  /** Adresse publique de la photo nette (bucket « avatars », dossier verre/). */
  net: string;
  /** La même, petite et floutée d'avance : ce qu'on voit à travers le verre. */
  flou: string;
  /** Couleur du haut de l'écran sur téléphone. */
  barre: string;
  /** App iPhone : de combien assombrir la photo nette pour lire ce qui est posé dessus (0 à 1). */
  voile?: number;
};

/** Dossier public des photos du Verre dans le stockage de l'app. */
const dossierVerre = (baseStockage: string) => `${baseStockage.replace(/\/+$/, "")}/storage/v1/object/public/avatars/verre/`;

/** Taille maximale de la photo floutée, en caractères (320 × 200 floutée : 2 à 9 Ko).
 *  Elle voyage dans le bloc commun, que tous les postes relisent souvent : elle reste légère. */
export const FLOU_MAX = 24_000;
// Ces trois valeurs sont écrites telles quelles dans la feuille de style (url("…"), couleur) :
// rien d'autre que ces formes n'est accepté, pour qu'aucune ne puisse en sortir.
const NOM_PHOTO = /^[A-Za-z0-9_-]+\.(webp|jpg)$/;
const FLOU = /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
const BARRE = /^#[0-9a-f]{6}$/;

/**
 * La photo d'équipe telle que l'app accepte de l'afficher, ou null (photo d'origine).
 * `baseStockage` : l'adresse du projet Supabase de l'app.
 */
export function fondVerreValide(valeur: unknown, baseStockage: string): FondVerre | null {
  if (!valeur || typeof valeur !== "object") return null;
  const { v, net, flou, barre } = valeur as Record<string, unknown>;
  if (typeof v !== "number" || typeof net !== "string" || typeof flou !== "string" || typeof barre !== "string") return null;
  if (!Number.isFinite(v) || v <= 0) return null;
  const dossier = dossierVerre(baseStockage);
  if (!net.startsWith(dossier) || !NOM_PHOTO.test(net.slice(dossier.length))) return null;
  if (flou.length > FLOU_MAX || !FLOU.test(flou)) return null;
  if (!BARRE.test(barre)) return null;
  const { voile } = valeur as Record<string, unknown>;
  return typeof voile === "number" && voile >= VOILE_MIN && voile <= VOILE_MAX ? { v, net, flou, barre, voile } : { v, net, flou, barre };
}

/** La photo est toujours montrée en 16:10 (les jetons --fond-* de index.css comptent dessus). */
const RATIO_FOND = 16 / 10;

/** Bornes du voile posé sur la photo nette (app iPhone). Sans mesure : le plus dense. */
export const VOILE_MIN = 0.3;
export const VOILE_MAX = 0.75;

/** Le morceau de la photo à garder pour remplir un cadre 16:10 : centré, sans déformer. */
export function recadrage1610(largeur: number, hauteur: number): { x: number; y: number; l: number; h: number } {
  if (largeur / hauteur > RATIO_FOND) {
    const l = Math.round(hauteur * RATIO_FOND);
    return { x: Math.round((largeur - l) / 2), y: 0, l, h: hauteur };
  }
  const h = Math.round(largeur / RATIO_FOND);
  return { x: 0, y: Math.round((hauteur - h) / 2), l: largeur, h };
}

/** Luminance d'une composante sRGB (0 à 255), formule WCAG 2. */
const lin = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const POIDS = [0.2126, 0.7152, 0.0722] as const;
const lum = (c: readonly number[]) => POIDS[0] * lin(c[0]) + POIDS[1] * lin(c[1]) + POIDS[2] * lin(c[2]);

/**
 * Les deux vitres du thème et leurs textes les plus faibles, tels que le bloc VERRE de
 * src/index.css les écrit (un test compare les deux : une teinte ou une couleur de texte
 * changée là-bas doit l'être ici, sinon la photo n'est plus réglée pour le bon texte).
 */
export const VITRES_VERRE = [
  {
    jeton: "--glass-page",
    regle: '[data-theme="verre"]',
    teinte: [13, 15, 17],
    alpha: 0.7,
    // « --bleu » : les liens. Une autre couleur choisie est réglée sur un fond encore plus clair (couleurPrincipale.ts).
    textes: { "--faint": [157, 161, 168], "--bleu": [106, 163, 255], "--st-late": [255, 122, 112] },
  },
  {
    jeton: "--glass-menu",
    regle: '[data-theme="verre"] aside.bg-nav',
    teinte: [20, 23, 25],
    alpha: 0.44,
    textes: { "--muted-foreground": [210, 213, 217] },
  },
] as const;

/** Contraste visé sous le texte le plus faible : 4,5:1 demandé, un peu plus pour encaisser
 *  la compression de l'image (mesuré : jusqu'à 0,05 de perdu) et l'arrondi des couleurs. */
const CONTRASTE_VISE = 4.7;

/** Luminance la plus haute qu'une vitre peut avoir derrière ses textes. */
const plafond = (textes: Record<string, readonly number[]>) => Math.min(...Object.values(textes).map((t) => (lum(t) + 0.05) / CONTRASTE_VISE - 0.05));

/**
 * App iPhone : la photo est nette derrière la page, sous un voile sombre ; les cartes la floutent.
 * Le texte gris y est un blanc à `encre`. Mêmes valeurs dans index.css (--voile-teinte,
 * --muted-foreground), comparées par le même test.
 */
export const VOILE_TELEPHONE = { teinte: [10, 12, 14], encre: 0.84 } as const;

/** Le voile le plus léger qui garde le texte gris lisible au point le plus clair de la photo. */
export function voilePhoto(pixels: Uint8ClampedArray): number {
  const { teinte, encre } = VOILE_TELEPHONE;
  let clair = [0, 0, 0];
  let max = -1;
  for (let i = 0; i < pixels.length; i += 4) {
    const c = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const l = lum(c);
    if (l > max) [max, clair] = [l, c];
  }
  for (let voile = VOILE_MIN; voile < VOILE_MAX; voile += 0.01) {
    const fond = clair.map((v, c) => teinte[c] * voile + v * (1 - voile));
    const texte = fond.map((v) => v + (255 - v) * encre);
    if ((lum(texte) + 0.05) / (lum(fond) + 0.05) >= CONTRASTE_VISE) return Math.round(voile * 100) / 100;
  }
  return VOILE_MAX;
}

/** Flou gaussien approché par trois moyennes glissantes, bords en miroir (pas de bord sombre). */
function flouter(src: Float32Array, l: number, h: number, sigma: number): Float32Array {
  const ideal = Math.sqrt((12 * sigma * sigma) / 3 + 1);
  let bas = Math.floor(ideal);
  if (bas % 2 === 0) bas--;
  const nbBas = Math.round((12 * sigma * sigma - 3 * bas * bas - 12 * bas - 9) / (-4 * bas - 4));
  let cur = src;
  for (let passe = 0; passe < 3; passe++) {
    const r = ((passe < nbBas ? bas : bas + 2) - 1) / 2;
    if (r < 1) continue;
    cur = moyenne(moyenne(cur, l, h, r, true), l, h, r, false);
  }
  return cur;
}

/** Moyenne glissante de rayon r sur les lignes (ou les colonnes) d'une image à 3 canaux. */
function moyenne(src: Float32Array, l: number, h: number, r: number, lignes: boolean): Float32Array {
  const out = new Float32Array(src.length);
  const n = lignes ? l : h;
  const autres = lignes ? h : l;
  const pas = (lignes ? 1 : l) * 3;
  const miroir = (i: number) => {
    let k = i;
    while (k < 0 || k >= n) k = k < 0 ? -k - 1 : 2 * n - k - 1;
    return k;
  };
  const taille = 2 * r + 1;
  for (let a = 0; a < autres; a++) {
    const debut = (lignes ? a * l : a) * 3;
    for (let c = 0; c < 3; c++) {
      let somme = 0;
      for (let i = -r; i <= r; i++) somme += src[debut + miroir(i) * pas + c];
      for (let i = 0; i < n; i++) {
        out[debut + i * pas + c] = somme / taille;
        somme += src[debut + miroir(i + r + 1) * pas + c] - src[debut + miroir(i - r) * pas + c];
      }
    }
  }
  return out;
}

/** Couleurs un peu plus vives (comme saturate(125 %) en CSS) : le verre fumé les éteint. */
const SATURATION = 1.25;

/**
 * La photo telle qu'on la voit à travers le verre : floutée, un peu plus vive, puis
 * assombrie d'un seul bloc si son point le plus clair empêchait de lire le texte le plus
 * faible. Une photo déjà assez sombre garde sa luminosité.
 * `pixels` : l'image en RGBA, de `l` × `h` pixels. Rend une image de même taille, opaque.
 */
export function flouPourVerre(pixels: Uint8ClampedArray, l: number, h: number): { pixels: Uint8ClampedArray } {
  const n = l * h;
  const rvb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) rvb[i * 3 + c] = pixels[i * 4 + c];
  const flou = flouter(rvb, l, h, l / 80);

  const s = SATURATION;
  const vif = new Uint8ClampedArray(n * 3);
  for (let i = 0; i < n; i++) {
    const r = flou[i * 3];
    const v = flou[i * 3 + 1];
    const b = flou[i * 3 + 2];
    const gris = (0.213 * r + 0.715 * v + 0.072 * b) * (1 - s);
    vif[i * 3] = Math.round(gris + s * r);
    vif[i * 3 + 1] = Math.round(gris + s * v);
    vif[i * 3 + 2] = Math.round(gris + s * b);
  }

  // Le gain le plus haut (1 = photo intacte) qui garde chaque point sous le plafond des deux
  // vitres. Une table par canal : le calcul reste rapide sur 256 000 points.
  const tient = (gain: number) =>
    VITRES_VERRE.every(({ teinte, alpha, textes }) => {
      const max = plafond(textes);
      const table = POIDS.map((poids, c) => Float64Array.from({ length: 256 }, (_, x) => poids * lin(teinte[c] * alpha + x * gain * (1 - alpha))));
      for (let i = 0; i < n; i++) if (table[0][vif[i * 3]] + table[1][vif[i * 3 + 1]] + table[2][vif[i * 3 + 2]] > max) return false;
      return true;
    });
  let gain = 1;
  if (!tient(1)) {
    let bas = 0;
    let haut = 1;
    for (let k = 0; k < 20; k++) {
      const milieu = (bas + haut) / 2;
      if (tient(milieu)) bas = milieu;
      else haut = milieu;
    }
    gain = bas;
  }

  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(vif[i * 3 + c] * gain);
    out[i * 4 + 3] = 255;
  }
  return { pixels: out };
}

/**
 * Couleur du haut de l'écran sur téléphone : la vitre de la page posée sur le haut de la
 * photo floutée, au centre (un téléphone tenu droit ne montre que le tiers central).
 */
export function barreDe(pixels: Uint8ClampedArray, l: number, h: number): string {
  const lignes = Math.max(1, Math.round(h * 0.06));
  const x0 = Math.floor(l * 0.35);
  const x1 = Math.max(x0 + 1, Math.ceil(l * 0.65));
  const somme = [0, 0, 0];
  for (let y = 0; y < lignes; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) somme[c] += pixels[(y * l + x) * 4 + c];
  const nb = lignes * (x1 - x0);
  const { teinte, alpha } = VITRES_VERRE[0];
  return "#" + somme.map((v, c) => Math.round(teinte[c] * alpha + (v / nb) * (1 - alpha)).toString(16).padStart(2, "0")).join("");
}

/** Copie de la photo d'équipe gardée sur l'appareil : index.html la pose dès le lancement. */
export const CLE_LOCALE_FOND = "ttp:verre-fond";

/** La couleur du haut de l'écran écrite dans la copie gardée, ou null (pas de copie lisible). */
export function barreGardee(copie: string | null): string | null {
  try {
    const barre = (JSON.parse(copie ?? "null") as { barre?: unknown } | null)?.barre;
    return typeof barre === "string" && BARRE.test(barre) ? barre : null;
  } catch {
    return null;
  }
}
