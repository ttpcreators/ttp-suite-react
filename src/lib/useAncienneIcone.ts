import { useEffect, useSyncExternalStore } from "react";
import { accorderAvecApp } from "./push";

/**
 * Vrai sur l'ancienne icône d'un iPhone dont le compte a aussi l'app (règles dans ancienneIcone.ts).
 * Gardé hors du composant : en revenant sur l'accueil, la pastille est déjà là et rien ne bouge.
 */
let aSupprimer = false;
const abonnes = new Set<() => void>();
const abonner = (f: () => void) => {
  abonnes.add(f);
  return () => void abonnes.delete(f);
};

async function regarder(): Promise<void> {
  if (document.visibilityState !== "visible") return;
  const app = await accorderAvecApp().catch(() => null);
  if (app === null || (app !== "absente") === aSupprimer) return;
  aSupprimer = app !== "absente";
  abonnes.forEach((f) => f());
}

export function useAncienneIcone(): boolean {
  useEffect(() => {
    void regarder();
    // Il revient de l'App Store ou de l'app : elle vient peut-être d'être installée.
    const retour = () => void regarder();
    document.addEventListener("visibilitychange", retour);
    return () => document.removeEventListener("visibilitychange", retour);
  }, []);
  return useSyncExternalStore(abonner, () => aSupprimer);
}
