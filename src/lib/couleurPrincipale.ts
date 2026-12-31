/**
 * Couleur principale de l'app (demande de Marc, 30 déc. 2026) : boutons, liens, sélection et
 * pastilles. Bleu par défaut, six autres prêtes, ou n'importe quelle couleur. Le choix est propre à
 * l'appareil, comme le thème (src/lib/accent.ts le garde et le pose).
 *
 * Une couleur choisie reste lisible, même le jaune ou le blanc : on en tire trois teintes pour chaque
 * thème. Le fond des boutons, le texte posé dessus, et la même couleur en texte (un lien), foncée sur
 * fond clair, éclaircie sur fond sombre.
 */

export type ThemeCouleur = "studio" | "noir" | "verre";
export type Teintes = { fond: string; sur: string; texte: string };

/**
 * Les couleurs prêtes. Le choix vide est la couleur de la feuille de style : le bleu, et le bordeaux dans l'app
 * iPhone claire (`--bleu`, index.css). La page Apparence cache celle qui ferait doublon.
 */
export const COULEURS: { id: string; nom: string; nomSombre?: string; clair: string; sombre: string }[] = [
  { id: "bleu", nom: "Bleu", clair: "#0060ff", sombre: "#0a84ff" },
  { id: "bordeaux", nom: "Bordeaux", clair: "#7d1128", sombre: "#b23a55" },
  { id: "violet", nom: "Violet", clair: "#7b3fb5", sombre: "#9a5fd6" },
  { id: "rose", nom: "Rose", clair: "#d11a66", sombre: "#e8437f" },
  { id: "orange", nom: "Orange", clair: "#c2490a", sombre: "#ff9f0a" },
  { id: "vert", nom: "Vert", clair: "#1d7a3a", sombre: "#30c55a" },
  { id: "noir", nom: "Noir", nomSombre: "Blanc", clair: "#1d1d1f", sombre: "#f5f5f7" },
];

const BLANC = "#ffffff";
const NOIR = "#000000";
/** Texte posé sur une couleur claire. */
const ENCRE = "#111113";

/** Pour chaque thème : le fond le moins favorable à un lien, une carte, et de quel côté chercher le contraste. */
const FONDS: Record<ThemeCouleur, { lien: string; carte: string; vers: string; mini: number }> = {
  studio: { lien: "#f2f2f7", carte: BLANC, vers: NOIR, mini: 1.7 },
  noir: { lien: "#232326", carte: "#18181b", vers: BLANC, mini: 2 },
  verre: { lien: "#3a3d40", carte: "#25282b", vers: BLANC, mini: 2 },
};

type Rvb = [number, number, number];
const rvb = (hex: string): Rvb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rvb;
const melange = (a: string, b: string, part: number): string => {
  const x = rvb(a);
  const y = rvb(b);
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * part).toString(16).padStart(2, "0")).join("");
};

/** Contraste entre deux couleurs, de 1 (identiques) à 21 (noir sur blanc). 4,5 : un petit texte se lit. */
export function contraste(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, v, bl] = rvb(hex).map((n) => (n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * v + 0.0722 * bl;
  };
  const [clair, fonce] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (clair + 0.05) / (fonce + 0.05);
}

/** La couleur, rapprochée de `vers` par petits pas jusqu'au contraste voulu sur `fond`. */
function jusqua(couleur: string, vers: string, fond: string, mini: number): string {
  for (let part = 0; part < 1; part += 0.02) {
    const c = melange(couleur, vers, part);
    if (contraste(c, fond) >= mini) return c;
  }
  return vers;
}

/** Choix gardé sur l'appareil : une couleur prête, « #rrggbb », ou rien (le bleu). Tout le reste est ignoré. */
export function lireCouleur(v: string | null | undefined): string {
  const c = (v ?? "").trim().toLowerCase();
  return COULEURS.some((x) => x.id === c) || /^#[0-9a-f]{6}$/.test(c) ? c : "";
}

/** Une couleur choisie librement (« Autre ») ? */
export const estPerso = (choix: string): boolean => choix.startsWith("#");

/** Les trois teintes d'un choix dans un thème ; null pour le bleu, qui garde la feuille de style. */
export function teintes(choix: string, theme: ThemeCouleur): Teintes | null {
  const c = lireCouleur(choix);
  if (!c) return null;
  const prete = COULEURS.find((x) => x.id === c);
  const base = prete ? (theme === "studio" ? prete.clair : prete.sombre) : c;
  const f = FONDS[theme];
  // Un bouton se détache toujours de sa carte, même si on choisit du blanc sur fond blanc.
  const vu = jusqua(base, f.vers, f.carte, f.mini);
  const blanc = contraste(vu, BLANC) >= 3;
  return {
    fond: blanc ? pourBlanc(vu) : vu,
    sur: blanc ? BLANC : ENCRE,
    texte: jusqua(base, f.vers, f.lien, 4.5),
  };
}

/** Assez foncée pour porter un texte blanc (la pastille de la barre d'iOS écrit toujours en blanc). */
export function pourBlanc(couleur: string): string {
  return jusqua(couleur, NOIR, BLANC, 4.5);
}

// ── Dégradé (jauge de l'objectif) ──
/** Couleur en clarté, vivacité, teinte (OKLCH) : les pas y sont réguliers à l'œil. */
function versLch(hex: string): [number, number, number] {
  const [r, v, b] = rvb(hex).map((n) => (n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * v + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * v + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * v + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(x, y), (Math.atan2(y, x) * 180) / Math.PI];
}
function depuisLch(L: number, C: number, H: number): string {
  // Trop vive pour un écran : on baisse la vivacité, jamais la clarté.
  for (let c = C; ; c -= 0.005) {
    const x = Math.max(0, c) * Math.cos((H * Math.PI) / 180);
    const y = Math.max(0, c) * Math.sin((H * Math.PI) / 180);
    const [l, m, s] = [L + 0.3963377774 * x + 0.2158037573 * y, L - 0.1055613458 * x - 0.0638541728 * y, L - 0.0894841775 * x - 1.291485548 * y].map((n) => n ** 3);
    const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (c <= 0 || lin.every((n) => n >= -0.0005 && n <= 1.0005)) {
      return "#" + lin.map((n) => Math.min(1, Math.max(0, n))).map((n) => Math.round((n <= 0.0031308 ? 12.92 * n : 1.055 * n ** (1 / 2.4) - 0.055) * 255).toString(16).padStart(2, "0")).join("");
    }
  }
}

/**
 * Trois teintes autour d'une couleur, de l'ombre à la lumière : le début de la jauge, son milieu, et
 * son bord allumé, le plus clair. Comme en peinture, l'ombre tire vers le violet et la lumière s'en
 * éloigne (un bleu va de l'indigo au cyan, un orange du rouge à l'ambre).
 */
export function degrade(couleur: string, theme: ThemeCouleur): [string, string, string] {
  const [L, C, H] = versLch(couleur);
  const VIOLET = 285;
  const ecart = ((((VIOLET - H) % 360) + 540) % 360) - 180; // le plus court chemin vers le violet
  const sens = ecart < 0 ? -1 : 1;
  const sombre = theme !== "studio";
  const ombre = Math.min(L, Math.max(sombre ? 0.38 : 0.3, L * 0.62));
  const lumiere = Math.max(L, Math.min(sombre ? 0.9 : 0.78, Math.max(L + 0.22, sombre ? 0.78 : 0.62)));
  return [
    depuisLch(ombre, C * 0.95, H + sens * Math.min(22, Math.abs(ecart))),
    couleur,
    depuisLch(lumiere, C * 0.85, H - sens * Math.min(20, 180 - Math.abs(ecart))),
  ];
}
