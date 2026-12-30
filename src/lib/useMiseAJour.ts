import { useEffect, useSyncExternalStore } from "react";
import { estAppNative } from "./appNative";
import { roleDemo } from "./demo/role";
import { aMettreAJour } from "./miseAJour";
import { natif } from "./natif";

/**
 * App iPhone : une version plus récente attend-elle dans l'App Store ? Sert à la pastille de
 * l'accueil. Le numéro installé est comparé à celui de `app-iphone.json`, lu EN LIGNE : la copie
 * embarquée dirait toujours que tout va bien. Sur le site, rien : il se met à jour tout seul.
 */
const PUBLIEE = "https://app.ttpcreators.pro/app-iphone.json";
/** L'app reste ouverte des jours : on regarde au retour dans l'app, deux fois par heure au plus. */
const ECART = 30 * 60_000;

let enRetard = false;
let dernierRegard = 0;
const abonnes = new Set<() => void>();
const abonner = (f: () => void) => {
  abonnes.add(f);
  return () => void abonnes.delete(f);
};

async function regarder(): Promise<void> {
  if (enRetard || document.visibilityState !== "visible" || Date.now() - dernierRegard < ECART) return;
  dernierRegard = Date.now();
  try {
    const r = await fetch(`${PUBLIEE}?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok || !aMettreAJour(await natif((p) => p.version()), await r.json())) return;
    enRetard = true;
    abonnes.forEach((f) => f());
  } catch {
    dernierRegard = 0; // hors connexion : on regarde de nouveau au prochain retour
  }
}

/** Vrai quand l'app iPhone doit être mise à jour. Jamais pendant une démonstration. */
export function useMiseAJour(): boolean {
  useEffect(() => {
    if (!estAppNative() || roleDemo()) return;
    void regarder();
    const retour = () => void regarder();
    document.addEventListener("visibilitychange", retour);
    return () => document.removeEventListener("visibilitychange", retour);
  }, []);
  return useSyncExternalStore(abonner, () => enRetard);
}

/** Ouvre la page de TTP Suite dans l'App Store. Renvoie false si elle n'a pas pu s'ouvrir. */
export async function ouvrirAppStore(): Promise<boolean> {
  return (await natif((p) => p.ouvrirAppStore()))?.ouvert === true;
}
