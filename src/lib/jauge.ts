/*
 * La jauge de l'objectif du mois (accueil de l'app iPhone, 30 déc. 2026) : combien de traits sont
 * allumés, et le pourcentage écrit. Calcul pur ; le dessin est dans src/components/jauge-objectif.tsx.
 */

/** Traits allumés sur `total`. Un seul euro en allume un ; le dernier ne s'allume qu'une fois l'objectif atteint. */
export function traitsAllumes(signe: number, cible: number, total: number): number {
  if (!(cible > 0) || !(signe > 0)) return 0;
  if (signe >= cible) return total;
  return Math.min(total - 1, Math.max(1, Math.round((signe / cible) * total)));
}

/** « 62 % » : jamais « 100 % » tant qu'il manque un euro, ni « 0 % » dès qu'il y en a un. */
export function pourcentObjectif(signe: number, cible: number): string {
  if (!(cible > 0)) return "";
  const p = Math.max(0, (signe / cible) * 100);
  const n = p >= 100 ? Math.floor(p) : p > 0 ? Math.min(99, Math.max(1, Math.round(p))) : 0;
  return `${n}\u00a0%`;
}
