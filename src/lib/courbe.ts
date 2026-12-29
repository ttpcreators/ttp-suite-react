/*
 * Calculs de la carte à courbe (modèle donné par Marc, 29 déc. 2026) : les périodes proposées, le
 * gros chiffre et son évolution, le tracé. Pur ; le dessin est dans src/components/ui/carte-courbe.tsx.
 */

export type PointCourbe = {
  label: string;
  value: number;
  /** Date du point (ms), pour les périodes en jours. Sans elle, un point vaut un mois. */
  t?: number;
  /** Seconde courbe, en pointillés (l'encaissé à côté du facturé). */
  second?: number;
};

export type Periode = "1M" | "3M" | "6M" | "1A" | "tout";
const MOIS: Record<Exclude<Periode, "tout">, number> = { "1M": 1, "3M": 3, "6M": 6, "1A": 12 };
const JOUR = 86_400_000;

export const propre = (points: readonly PointCourbe[]): PointCourbe[] => points.filter((p) => p && Number.isFinite(p.value));

/** Premier point montré pour une période. */
export function debutPeriode(points: readonly PointCourbe[], periode: Periode): number {
  if (periode === "tout" || !points.length) return 0;
  const n = MOIS[periode];
  const fin = points[points.length - 1].t;
  if (fin == null) return Math.max(0, points.length - n);
  const i = points.findIndex((p) => (p.t ?? 0) >= fin - n * 30.5 * JOUR);
  return i < 0 ? 0 : i;
}

/** Les périodes utiles : au moins deux points, et une vue différente de la précédente. Vide s'il n'y a pas de choix. */
export function periodesUtiles(points: readonly PointCourbe[]): Periode[] {
  const vues: Periode[] = [];
  let avant = -1;
  for (const p of ["1M", "3M", "6M", "1A"] as const) {
    const debut = debutPeriode(points, p);
    if (debut <= 0) break;
    if (points.length - debut < 2 || debut === avant) continue;
    vues.push(p);
    avant = debut;
  }
  return vues.length ? [...vues, "tout"] : [];
}

export type Resume = { valeur: number; second?: number; ecart: number | null; pct: number | null };

/**
 * Le gros chiffre et son évolution.
 *   - « niveau » (abonnés, taux) : la dernière valeur, comparée au début de la période ;
 *   - « somme » (chiffre d'affaires) : le total de la période, comparé à la période d'avant. Un mois en
 *     cours n'est jamais comparé à un mois complet : ce serait une fausse baisse.
 */
export function resumer(points: readonly PointCourbe[], debut: number, mode: "niveau" | "somme"): Resume {
  const vue = points.slice(debut);
  if (!vue.length) return { valeur: 0, ecart: null, pct: null };
  const somme = (l: readonly PointCourbe[], k: "value" | "second") => l.reduce((s, p) => s + (p[k] ?? 0), 0);
  if (mode === "somme") {
    const valeur = somme(vue, "value");
    const second = vue.some((p) => p.second != null) ? somme(vue, "second") : undefined;
    const avant = debut >= vue.length ? somme(points.slice(debut - vue.length, debut), "value") : null;
    return { valeur, second, ...evolution(valeur, avant) };
  }
  return { valeur: vue[vue.length - 1].value, second: vue[vue.length - 1].second, ...evolution(vue[vue.length - 1].value, vue.length > 1 ? vue[0].value : null) };
}

function evolution(valeur: number, avant: number | null): { ecart: number | null; pct: number | null } {
  // Rien avant : pas de comparaison possible (évite un « + infini » ou un faux 0 %).
  if (avant == null || avant <= 0) return { ecart: null, pct: null };
  return { ecart: valeur - avant, pct: ((valeur - avant) / avant) * 100 };
}

/** Échelle verticale : depuis zéro pour des montants, resserrée autour des valeurs pour un niveau. */
export function echelle(vue: readonly PointCourbe[], mode: "niveau" | "somme"): { min: number; max: number } {
  const v = vue.flatMap((p) => (p.second != null ? [p.value, p.second] : [p.value]));
  if (!v.length) return { min: 0, max: 1 };
  const haut = Math.max(...v);
  const bas = Math.min(...v);
  if (mode === "somme") return { min: 0, max: haut > 0 ? haut * 1.06 : 1 };
  const marge = (haut - bas || Math.abs(haut) || 1) * 0.12;
  return { min: bas - marge, max: haut + marge };
}

/** Le point le plus proche du doigt. */
export function pointSous(x: number, largeur: number, marge: number, n: number): number {
  if (n < 2) return 0;
  return Math.max(0, Math.min(n - 1, Math.round(((x - marge) / Math.max(1, largeur - 2 * marge)) * (n - 1))));
}
