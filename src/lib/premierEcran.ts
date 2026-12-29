import { natif } from "./natif";

/** Le premier écran est là : la connexion, ou une page sans son squelette gris. */
export function premierEcranVisible(racine: ParentNode): boolean {
  const app = racine.querySelector("#root > *");
  return !!app && !racine.querySelector(".boot, .boot-main");
}

/** App iPhone : prévient iOS que l'animation d'ouverture peut s'effacer (5 s au plus). */
export function signalerPremierEcran(): void {
  const debut = performance.now();
  const voir = () => {
    if (!premierEcranVisible(document) && performance.now() - debut < 5000) return void window.setTimeout(voir, 50);
    // Deux images de plus : la page est peinte avant que le film s'efface.
    requestAnimationFrame(() => requestAnimationFrame(() => void natif((p) => p.prete())));
  };
  voir();
}
