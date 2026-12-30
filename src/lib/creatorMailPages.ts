/**
 * Boîte mail du créateur, au-delà de la première page : la suite (« Voir plus ») et la recherche.
 * Logique pure ; l'écran est dans src/views/CreatorMails.tsx, le serveur dans creator-mail.
 */

/** Suite à demander au serveur, telle qu'il l'a rendue (une entrée par source). */
export type PageTokens = Record<string, string>;
type Echange = { id: string; ts: number };

/** Réunit des listes sans doublon (la première qui a l'échange gagne), du plus récent au plus ancien. */
export function reunir<T extends Echange>(...listes: (readonly T[] | null | undefined)[]): T[] {
  const vus = new Map<string, T>();
  for (const liste of listes) for (const e of liste ?? []) if (!vus.has(e.id)) vus.set(e.id, e);
  return [...vus.values()].sort((a, b) => b.ts - a.ts);
}

/**
 * La première page vient d'être relue alors que la suite est déjà affichée. De nouveaux mails ont pu
 * pousser d'anciens échanges hors de la première page : ils rejoignent la suite, sinon il y aurait un
 * trou au milieu de la liste. Un échange récent qui manque a, lui, été supprimé : on ne le garde pas.
 */
export function garderLaSuite<T extends Echange>(avant: readonly T[], neuve: readonly T[], suite: readonly T[]): T[] {
  const la = new Set(neuve.map((e) => e.id));
  // Repère loin du haut de la page : le 30e, ou aucun si la page est courte (tout est gardé).
  const bord = neuve.length >= 30 ? [...neuve].sort((a, b) => b.ts - a.ts)[29].ts : Infinity;
  return reunir(suite, avant.filter((e) => e.ts <= bord)).filter((e) => !la.has(e.id));
}

/** Même suite que la fois d'avant ? (une page mal lue est redemandée une fois, pas sans fin) */
export const memeSuite = (a: PageTokens | null, b: PageTokens | null) => JSON.stringify(a) === JSON.stringify(b);
