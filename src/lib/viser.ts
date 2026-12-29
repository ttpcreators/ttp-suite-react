import { useIntent, type OpenIntent } from "./openIntent";

/**
 * Une notification touchée mène sur son objet : la ligne `data-objet="<id>"` est amenée au milieu
 * de l'écran et se teinte un instant, comme un réglage trouvé par la recherche des Réglages d'Apple.
 * La page charge parfois ses données après l'arrivée : la ligne est attendue quelques secondes.
 */
const ATTENTE_MS = 8000;
const PAS_MS = 120;
let demande = 0;

const visible = (e: HTMLElement) => e.getClientRects().length > 0;

export function viserObjet(id: string): void {
  if (!id || typeof document === "undefined") return;
  const moi = ++demande; // une autre notification touchée entre-temps : la première est abandonnée
  const fin = Date.now() + ATTENTE_MS;
  const chercher = () => {
    if (moi !== demande) return;
    const el = [...document.querySelectorAll<HTMLElement>(`[data-objet="${CSS.escape(id)}"]`)].find(visible);
    if (!el) {
      if (Date.now() < fin) window.setTimeout(chercher, PAS_MS);
      return;
    }
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.remove("objet-vise");
    void el.offsetWidth; // relance la teinte si la même ligne est visée deux fois
    el.classList.add("objet-vise");
    window.setTimeout(() => el.classList.remove("objet-vise"), 2400);
  };
  chercher();
}

/** La page lève d'abord ses filtres (`avant`), puis montre l'objet demandé. */
export function useViser(intent: OpenIntent, avant?: (id: string) => void): void {
  useIntent(intent, (id) => {
    if (!id) return;
    avant?.(id);
    viserObjet(id);
  });
}
