import { useEffect, useRef, useSyncExternalStore } from "react";

/*
 * App iPhone : un seul « + » par écran, celui de la barre du bas. L'action principale de la page
 * ouverte (« Facture », « Tâche »…) y arrive en premier, au lieu d'un second « + » en haut.
 */
export type ActionPage = { label: string; onClick: () => void };
let courante: ActionPage | null = null;
const abonnes = new Set<() => void>();
const poser = (a: ActionPage | null) => {
  courante = a;
  abonnes.forEach((f) => f());
};

/** La page déclare son action, le temps qu'elle est affichée. `actif` faux : rien n'est posé. */
export function usePoserActionPage(actif: boolean, label: string, onClick: () => void): void {
  const clic = useRef(onClick);
  clic.current = onClick;
  useEffect(() => {
    if (!actif) return;
    const a: ActionPage = { label, onClick: () => clic.current() };
    poser(a);
    return () => {
      if (courante === a) poser(null);
    };
  }, [actif, label]);
}

export function useActionPage(): ActionPage | null {
  return useSyncExternalStore((f) => (abonnes.add(f), () => void abonnes.delete(f)), () => courante, () => null);
}
