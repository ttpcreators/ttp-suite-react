// ============================================================================
// keptPages.ts : quelles pages l'iPhone garde ouvertes (cachées) d'un onglet du bas à l'autre.
// ----------------------------------------------------------------------------
// Sur iPhone, l'app n'affiche qu'une page à la fois. Pour retrouver l'écran laissé (sous-onglet,
// recherche de la page, mail ouvert, position dans la liste), comme dans une app iOS, les pages
// des onglets du bas déjà visitées restent montées et cachées, plus la dernière page ouverte
// depuis « Plus » (la « pile » de l'onglet Plus). Au plus PHONE_KEPT_MAX pages, les plus récentes
// d'abord : la mémoire d'une appli web sur iPhone est limitée. Les pages cachées ne se mettent à
// jour qu'en redevenant visibles (PageActiveContext, src/lib/useLive.ts).
// Pur (ni React ni DOM) : testé par keptPages.test.ts, branché dans src/App.tsx.
// ============================================================================

/** Pages gardées ouvertes au plus sur iPhone : les 4 pages de la barre du bas + celle de « Plus ». */
export const PHONE_KEPT_MAX = 5;
/** Longueur de l'historique des pages vues (largement plus que PHONE_KEPT_MAX). */
export const RECENT_CAP = 12;

/** Historique des pages vues, la plus récente d'abord : `id` passe en tête, sans doublon. */
export function touchRecent<T>(recent: readonly T[], id: T, cap = RECENT_CAP): T[] {
  return [id, ...recent.filter((x) => x !== id)].slice(0, Math.max(1, Math.floor(cap)));
}

/**
 * Les pages à garder montées : la page en cours (toujours, si elle est permise), les pages des
 * onglets du bas déjà vues, et une seule page hors de la barre (ouverte depuis « Plus »), la plus
 * récente. `max` au plus, les plus récentes gardées.
 *
 * Rendues dans un ordre FIXE (alphabétique) : une page déjà montée n'est jamais déplacée dans la
 * page quand une autre arrive ou part (React la garderait, mais déplacer son nœud peut relancer
 * une vidéo ou un cadre).
 */
export function keptPages<T extends string>({ recent, active, tabs, allowed = () => true, max = PHONE_KEPT_MAX }: {
  /** Pages vues, la plus récente d'abord (touchRecent). */
  recent: readonly T[];
  /** Page en cours. */
  active: T;
  /** Pages de la barre d'onglets du bas. */
  tabs: readonly T[];
  /** Page permise (jamais une page réservée aux fondateurs pour un membre). */
  allowed?: (id: T) => boolean;
  max?: number;
}): T[] {
  const limit = Math.max(0, Math.floor(max));
  const out: T[] = [];
  let plusTaken = false;
  for (const id of [active, ...recent]) {
    if (out.length >= limit) break;
    if (out.includes(id) || !allowed(id)) continue;
    if (!tabs.includes(id)) {
      // Hors de la barre du bas : une seule page, celle du haut de la pile « Plus ».
      if (plusTaken) continue;
      plusTaken = true;
    }
    out.push(id);
  }
  return out.sort();
}

/**
 * Sous-onglet à rouvrir en repassant sur une page par la barre du bas ou « Plus » : le sien si la
 * page est restée ouverte (on la retrouve telle quelle), sinon aucun (la page repart de son
 * premier onglet, comme avant).
 */
export function subToRestore<T>(id: T, kept: readonly T[], mem: ReadonlyMap<T, string | null>): string | undefined {
  if (!kept.includes(id)) return undefined;
  return mem.get(id) ?? undefined;
}
