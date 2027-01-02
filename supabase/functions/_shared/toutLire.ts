// ============================================================================
// _shared/toutLire.ts : lire une table EN ENTIER, page par page.
// ----------------------------------------------------------------------------
// Supabase ne renvoie jamais plus de 1 000 lignes par requête, même avec `.limit(20000)`. Relevé
// du 11 décembre 2026 : le carnet a 1 038 contacts (les doublons, les marques déjà contactées et
// le tableau du lundi en rataient), et le journal d'Alfred 3 000 appels par semaine (son compteur
// d'erreurs et son bilan affichaient 0). Chaque lecture « tout le carnet » ou « tout le journal »
// passe donc par ici : la fabrique reçoit les bornes d'une page et ajoute `.range(de, a)` à une
// requête TRIÉE (sans tri, deux pages peuvent se chevaucher).
// ============================================================================

export const TAILLE_PAGE = 1000;

type Page<T> = { data: T[] | null; error: { message: string } | null };

/**
 * Toutes les lignes, page après page, jusqu'à `max` (garde-fou). Une page en erreur arrête tout et rend l'erreur.
 * `aLaFois` : pages demandées ensemble, pour une table qu'on sait longue (le carnet : 4).
 */
export async function toutLire<T>(
  fabrique: (de: number, a: number) => PromiseLike<Page<T>>,
  max = 50_000,
  aLaFois = 1,
): Promise<{ data: T[]; error: { message: string } | null; tronque: boolean }> {
  const lignes: T[] = [];
  for (let de = 0; de < max; de += TAILLE_PAGE * aLaFois) {
    const debuts = Array.from({ length: aLaFois }, (_, i) => de + i * TAILLE_PAGE).filter((d) => d < max);
    for (const { data, error } of await Promise.all(debuts.map((d) => fabrique(d, d + TAILLE_PAGE - 1)))) {
      if (error) return { data: lignes, error, tronque: false };
      const page = data ?? [];
      lignes.push(...page);
      if (page.length < TAILLE_PAGE) return { data: lignes, error: null, tronque: false };
    }
  }
  return { data: lignes, error: null, tronque: true };
}
