// ============================================================================
// edgeSwipe.ts : les règles du retour par glissement depuis le bord gauche (comme iOS).
// ----------------------------------------------------------------------------
// Pur (ni React ni DOM) : testé par edgeSwipe.test.ts, branché par useEdgeSwipeBack.ts.
// Un doigt posé à moins de 24 px du bord gauche, puis tiré vers la droite (80 px au
// moins, sans trop monter ni descendre). Le geste laisse la main à une ligne glissée
// ouverte (SwipeRow) et à une rangée qui défile à l'horizontale et n'est pas revenue tout
// à gauche. Zones emboîtées (mail ouvert dans Mails, dans la coque) : la plus profonde
// qui sait revenir gagne, une seule action par geste.
// ============================================================================

/** Le doigt se pose à moins de EDGE_PX du bord gauche. */
export const EDGE_PX = 24;
/** Puis il est tiré vers la droite d'au moins MIN_DX… */
export const MIN_DX = 80;
/** … sans monter ni descendre de MAX_DY ou plus (sinon c'est un défilement). */
export const MAX_DY = 60;

export type Pt = { x: number; y: number };

/** Le doigt se pose contre le bord gauche de l'écran. */
export function startsAtEdge(x: number): boolean {
  return Number.isFinite(x) && x >= 0 && x <= EDGE_PX;
}

/** Le trajet du doigt est un retour : assez loin vers la droite, presque à l'horizontale. */
export function isBackSwipe(start: Pt, end: Pt): boolean {
  const dx = end.x - start.x;
  const dy = Math.abs(end.y - start.y);
  return dx > MIN_DX && dy < MAX_DY;
}

/** Une boîte traversée par le doigt, de l'élément touché vers le haut de la page. */
export type PathBox = {
  /** Marquée `data-no-edge-back` (ligne glissée ouverte…). */
  optOut?: boolean;
  /** Défile à l'horizontale (overflow-x auto ou scroll, contenu plus large). */
  scrollsX?: boolean;
  scrollLeft?: number;
};

/**
 * Le geste doit laisser la main : une boîte marquée, ou une rangée qui défile à
 * l'horizontale et n'est pas tout à gauche (tirer vers la droite la fait défiler).
 */
export function edgeBackBlocked(path: readonly PathBox[]): boolean {
  return path.some((b) => !!b.optOut || (!!b.scrollsX && (b.scrollLeft ?? 0) > 0));
}

/** Parmi des zones emboîtées, la plus profonde (l'écran affiché par-dessus gagne). */
export function innermost<T>(items: readonly T[], contains: (outer: T, inner: T) => boolean): T | null {
  let best: T | null = null;
  for (const it of items) if (best === null || (it !== best && contains(best, it))) best = it;
  return best;
}
