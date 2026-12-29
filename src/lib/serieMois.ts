/*
 * La petite courbe de la tuile du mois (app iPhone, 29 déc. 2026) : un total par mois, puis une
 * suite de tirets qui suit ces totaux. Calcul pur ; le dessin est dans src/components/tuile-mois.tsx.
 */

export type MoisTotal = { mois: string; total: number };

/** Le mois « AAAA-MM » décalé de `n` mois. */
export function decalerMois(mois: string, n: number): string {
  const [a, m] = mois.split("-").map(Number);
  const i = a * 12 + (m - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

/** Un total pour chacun des `n` derniers mois, `mois` compris (0 pour un mois sans rien). */
export function serieMois(entrees: readonly { date: string | null | undefined; montant: number }[], mois: string, n = 6): MoisTotal[] {
  const totaux = new Map<string, number>();
  for (const e of entrees) {
    const m = (e.date ?? "").slice(0, 7);
    if (m && Number.isFinite(e.montant)) totaux.set(m, (totaux.get(m) ?? 0) + e.montant);
  }
  return Array.from({ length: n }, (_, i) => decalerMois(mois, i - n + 1)).map((m) => ({ mois: m, total: Math.max(0, totaux.get(m) ?? 0) }));
}

/** Hauteur (0 en bas, 1 en haut) de chacun des `nb` tirets, adoucie d'un mois à l'autre. Vide si tout est à zéro. */
export function hauteursTirets(serie: readonly MoisTotal[], nb = 22): number[] {
  const max = Math.max(0, ...serie.map((s) => s.total));
  if (!max || serie.length < 2 || nb < 2) return [];
  return Array.from({ length: nb }, (_, i) => {
    const x = (i / (nb - 1)) * (serie.length - 1);
    const g = Math.min(Math.floor(x), serie.length - 2);
    const f = x - g;
    const doux = f * f * (3 - 2 * f);
    return (serie[g].total + (serie[g + 1].total - serie[g].total) * doux) / max;
  });
}
