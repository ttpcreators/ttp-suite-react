/**
 * L'aide d'une page (« à quoi ça sert ») : on montre qu'elle existe les premières fois, puis on la laisse
 * derrière le titre. Compté par page, sur l'appareil.
 */
const FOIS = 3;
const CLE = "ttp:aide";

const lire = (): Record<string, number> => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(CLE) ?? "{}");
    return v && typeof v === "object" ? (v as Record<string, number>) : {};
  } catch {
    return {};
  }
};

/** La page a été vue assez de fois, ou son aide a déjà été ouverte. */
export const aideVue = (page: string): boolean => (lire()[page] ?? 0) >= FOIS;

/** Une visite de plus ; `ouverte` : l'aide a été lue, le « ? » ne revient plus. */
export function noterAide(page: string, ouverte = false): void {
  const tout = lire();
  const n = tout[page] ?? 0;
  if (n >= FOIS) return;
  try {
    localStorage.setItem(CLE, JSON.stringify({ ...tout, [page]: ouverte ? FOIS : n + 1 }));
  } catch {
    /* stockage plein ou refusé : le « ? » reste, sans gêner */
  }
}
