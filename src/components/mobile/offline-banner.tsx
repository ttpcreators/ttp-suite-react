import { useEffect, useState } from "react";
import { WifiOff } from "@/components/icons";
import { AnneauLueur } from "@/components/ui/anneau-lueur";
import { PASTILLE_MESSAGE } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { copyAgeLabel } from "@/lib/viewCopy";

/** Réseau lent : la mention « À jour à … » n'apparaît qu'après ce délai (rien si les données arrivent avant). */
const COPY_PILL_DELAY_MS = 1000;

/** Vrai quand l'appareil se dit hors connexion (suit les événements online / offline). */
function useOffline(): boolean {
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);
  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return offline;
}

/** Vrai `ms` après que `on` est devenu vrai (repart de zéro quand il retombe). */
function useAfter(on: boolean, ms: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) return;
    const id = setTimeout(() => setLate(true), ms);
    return () => {
      clearTimeout(id);
      setLate(false);
    };
  }, [on, ms]);
  return on && late;
}

/*
 * Bandeau « Hors connexion » : rien ne s'enregistre tant que le réseau n'est pas revenu (les
 * écritures échouent, elles ne sont pas mises en attente). Disparaît seul.
 * `copyAt` (côté agence) : date de la copie gardée sur l'appareil que la page affiche encore
 * (src/lib/viewCache.ts). Une petite mention « À jour à 14:32 » la donne, tout de suite hors
 * connexion, après une seconde sinon, jusqu'à l'arrivée des données fraîches.
 * Sur téléphone : au-dessus de la barre du bas (en haut, il recouvrait le titre de la page) ; les
 * messages passent au-dessus de lui (`.bandeau-reseau` dans index.css).
 */
export function OfflineBanner({ copyAt = null, forced = false }: { copyAt?: number | null; forced?: boolean }) {
  const t = useT();
  // `forced` : app ouverte en lecture faute de session (src/lib/sessionHorsLigne.ts), même si
  // l'appareil se croit en ligne, tant que la session n'est pas revenue.
  const offline = useOffline() || forced;
  const slow = useAfter(copyAt != null, COPY_PILL_DELAY_MS);
  const showCopy = copyAt != null && (offline || slow);
  if (!offline && !showCopy) return null;
  return (
    <div role="status" className="bandeau-reseau pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[1250] flex flex-col items-center gap-1.5 px-4 md:bottom-auto md:top-2">
      {offline && (
        <span className={cn(PASTILLE_MESSAGE, "min-h-12 py-2 pe-5")}>
          <AnneauLueur ton="calme" etat="tourne" taille={30}>
            <WifiOff className="h-3.5 w-3.5 text-white" />
          </AnneauLueur>
          <span className="text-[15px] leading-snug">{t("Hors connexion : rien ne s'enregistre")}</span>
        </span>
      )}
      {showCopy && (
        <span className="rounded-full border border-border bg-surface px-3 py-1 text-[11.5px] font-medium text-muted-foreground shadow-lg">{copyAgeLabel(copyAt)}</span>
      )}
    </div>
  );
}
