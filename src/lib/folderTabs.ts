/*
 * Sous-pages en onglets (Roster, Contrats, Planning…) : logique PURE partagée par les pages
 * qui les utilisent. Testable sous Node ; l'affichage vit dans src/components/ui/folder-tabs.tsx.
 */

/** Sous-page de nav (sidebar) → onglet de la page ; inconnue ou absente = `fallback`. */
export function tabFromSub<T extends string>(sub: string | null | undefined, allowed: readonly T[], fallback: T): T {
  return sub != null && (allowed as readonly string[]).includes(sub) ? (sub as T) : fallback;
}

/*
 * Contrats : « Tous » = la page d'arrivée (sous-page nulle), puis un onglet par
 * générateur, mêmes ids que les sous-pages de la sidebar (Marque × Créateur,
 * Représentation, Contrat UGC, Apporteur d'affaires), puis Fins de contrat et Exclusivités (anciennes pages,
 * mêmes ids : src/lib/pageMerges.ts).
 */
export const CONTRATS_TABS = ["tous", "marque", "repr", "ugc", "apporteur", "echeances", "exclusivites", "modeles"] as const;
export type ContratsTab = (typeof CONTRATS_TABS)[number];

export const contratsTabFromSub = (sub: string | null | undefined): ContratsTab => tabFromSub(sub, CONTRATS_TABS, "tous");
export const contratsSubFromTab = (tab: ContratsTab): string | null => (tab === "tous" ? null : tab);

/** Onglets déjà ouverts (montés une fois, puis gardés) : on ajoute l'onglet courant. */
export function withVisited<T extends string>(visited: readonly T[], current: T): readonly T[] {
  return visited.includes(current) ? visited : [...visited, current];
}
