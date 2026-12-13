/**
 * Le tableau de Gianni (idée 20 du 13/12/2026) : règles PURES, testées par tableauGianni.test.ts.
 * Affichage : src/components/tableau-gianni.tsx. Le taux de commission vient du seul réglage
 * `gianniCommission` du blob, noté par une personne : jamais deviné ni rempli d'office.
 */

/** Le taux noté (en %), ou null s'il manque ou n'est pas un taux (0 à 100). */
export function tauxCommission(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100 ? v : null;
}

/** Ce que le taux donne sur un montant HT, arrondi à l'euro ; null sans taux. */
export function commission(ht: number, taux: number | null): number | null {
  return taux == null ? null : Math.round((ht * taux) / 100);
}

/** Le taux saisi (« 12,5 », « 10 ») ; null si ce n'est pas un nombre de 0 à 100. */
export function lireTaux(saisie: string): number | null {
  const t = saisie.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}

const moisParis = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(t)).slice(0, 7) : "";
};

/** Les marques passées à Marc ce mois-ci avec la fiche « Passer à Marc » (clé `prospectRelais`). */
export function relaisDuMois(relais: unknown, mois: string): number {
  if (!relais || typeof relais !== "object" || Array.isArray(relais)) return 0;
  let n = 0;
  for (const r of Object.values(relais as Record<string, unknown>)) {
    const at = r && typeof r === "object" ? (r as Record<string, unknown>).at : null;
    if (typeof at === "string" && moisParis(at) === mois) n++;
  }
  return n;
}
