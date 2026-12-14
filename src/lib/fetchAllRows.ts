// Lire une table entière, page par page.
//
// La base (PostgREST) ne renvoie jamais plus de 1 000 lignes par requête,
// même avec .limit(5000) : une liste chargée d'un seul coup s'arrête donc
// en silence à 1 000. C'est ce qui figeait la page Contacts à 1 000 alors
// que la table en comptait davantage (14/12).
//
// Usage :
//   const { data, error } = await fetchAllRows((from, to) =>
//     supabase.from("contacts").select("*").order("sort_order").order("id").range(from, to));
//
// La requête doit avoir un ordre stable (ajouter .order("id") après un ordre
// qui peut avoir des égalités), sinon une ligne peut sauter d'une page à
// l'autre. Module sans React ni Supabase : testé dans fetchAllRows.test.ts.

export const PAGE_ROWS = 1000;

type PageError = { message: string } | null;
type PageResult<T> = { data: T[] | null; error: PageError };

export async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<PageResult<T>>,
  opts: { pageSize?: number; maxPages?: number } = {},
): Promise<{ data: T[]; error: PageError }> {
  const size = opts.pageSize ?? PAGE_ROWS;
  const maxPages = opts.maxPages ?? 100;
  const out: T[] = [];
  for (let i = 0; i < maxPages; i++) {
    const from = i * size;
    const { data, error } = await page(from, from + size - 1);
    // Première page en erreur : on rend l'erreur (l'appelant garde ce qu'il
    // affichait). Page suivante en erreur : on rend l'erreur aussi, pour ne
    // jamais présenter une liste tronquée comme complète.
    if (error) return { data: out, error };
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < size) break;
  }
  return { data: out, error: null };
}
