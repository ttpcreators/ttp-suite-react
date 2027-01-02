/** Une requête de la base ne rend jamais plus de conversations. */
export const PAGE_FILS = 1000;

/**
 * Les conversations relues, suivies des plus anciennes déjà connues. La page des DM relit souvent les 1 000
 * plus récentes, et une seule fois par visite les suivantes : 2 063 sur 3 063 n'étaient ni cherchées ni
 * comptées (2 janvier 2027). Une page incomplète est toute la liste : rien à ajouter.
 */
export function completerFils<T extends { id: string }>(frais: readonly T[], avant: readonly T[] | null, page = PAGE_FILS): T[] {
  if (frais.length < page || !avant?.length) return [...frais];
  const vus = new Set(frais.map((x) => x.id));
  return [...frais, ...avant.filter((x) => !vus.has(x.id))];
}
