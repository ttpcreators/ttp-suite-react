/**
 * Sur téléphone, le grand titre d'une page partage la ligne des boutons du haut : il doit savoir la place qu'ils
 * prennent. Écrite sur chaque titre, jamais sur la page : une variable posée en haut descend dans tous les éléments,
 * et le téléphone refaisait le style de la page entière à chaque changement d'onglet (31/12/2026).
 */
let place = "0px";
const titres = new Set<HTMLElement>();

/** La largeur des boutons de droite a changé (barre du titre). */
export function direPlaceBoutons(px: number): void {
  const p = `${px}px`;
  if (p === place) return;
  place = p;
  for (const t of titres) t.style.setProperty("--barre-droite", p);
}

/** À poser en `ref` sur ce qui porte le grand titre (`page-head`, `tete-accueil`). */
export function placeDuTitre(el: HTMLElement | null): (() => void) | undefined {
  if (!el) return;
  titres.add(el);
  el.style.setProperty("--barre-droite", place);
  return () => { titres.delete(el); };
}
