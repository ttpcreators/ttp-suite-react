import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowUp, WifiOff } from "@/components/icons";
// Jamais à la demande : elle sert justement quand on ne peut plus rien télécharger.
import { AttenteFeuille } from "@/components/mobile/attente-feuille";
import { AnneauLueur } from "@/components/ui/anneau-lueur";
import { RepereEcran } from "@/components/ui/repere-ecran";
import { PASTILLE_MESSAGE, toast } from "@/components/ui/toast";
import { abonnerAttente, etatAttente, quandEnvoye } from "@/lib/attenteDb";
import { signalBell } from "@/lib/bellRefresh";
import { synchroAgendaApresEcriture } from "@/lib/googleCalendar";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { pokeTeam } from "@/lib/team";
import { refreshNow } from "@/lib/useLive";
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

/** Tout ce qui se fait d'habitude après une écriture, au moment où elle part vraiment. */
function useSuitesEnvoi(): void {
  const t = useT();
  useEffect(
    () =>
      quandEnvoye(({ tables, restant, soucis }) => {
        for (const table of tables) {
          pokeTeam(table);
          signalBell(table);
        }
        if (tables.includes("events")) synchroAgendaApresEcriture();
        refreshNow();
        if (!restant && !soucis) toast(`${t("Tout est envoyé")} ✓`);
      }),
    [t],
  );
}

/*
 * La pastille du réseau. Sans réseau, ce qu'on fait est gardé sur l'appareil (src/lib/attente.ts) :
 * elle dit combien de choses attendent, et la toucher les montre. Au retour, elle dit que ça part,
 * puis disparaît. Elle reste seulement s'il y a un choix à faire (« 1 à vérifier »).
 * `copyAt` (côté agence) : date de la copie gardée sur l'appareil que la page affiche encore
 * (src/lib/viewCache.ts). Une petite mention « À jour à 14:32 » la donne, tout de suite hors
 * connexion, après une seconde sinon, jusqu'à l'arrivée des données fraîches.
 * Sur téléphone : au-dessus de la barre du bas (en haut, il recouvrait le titre de la page) ; les
 * messages passent au-dessus de lui (`data-bandeau-reseau` dans index.css).
 */
export function OfflineBanner({ copyAt = null, forced = false }: { copyAt?: number | null; forced?: boolean }) {
  const t = useT();
  // `forced` : app ouverte faute de session (src/lib/sessionHorsLigne.ts), même si
  // l'appareil se croit en ligne, tant que la session n'est pas revenue.
  const offline = useOffline() || forced;
  const etat = useSyncExternalStore(abonnerAttente, etatAttente, etatAttente);
  const [ouvert, setOuvert] = useState(false);
  useSuitesEnvoi();
  const slow = useAfter(copyAt != null, COPY_PILL_DELAY_MS);
  const showCopy = copyAt != null && (offline || slow);
  // Un envoi rapide ne se montre pas : seulement ce qui dure ou ce qui reste.
  const traine = useAfter(!offline && etat.attente > 0, 700);
  const { attente, soucis } = etat;
  const texte =
    soucis && !offline ? t("{n} à vérifier", { n: soucis })
    : offline ? (attente ? t("{n} en attente", { n: attente }) : t("Hors connexion"))
    : traine ? (etat.envoi ? t("Envoi…") : t("{n} en attente", { n: attente }))
    : null;
  const detail =
    soucis && !offline ? null
    : offline ? (attente ? t("Hors connexion, rien n'est perdu") : t("Continue, tout est gardé"))
    : etat.envoi ? null : t("Réseau faible, rien n'est perdu");
  const liste = attente + soucis > 0;
  return (
    <>
      {(texte || showCopy) && (
        <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[1250] flex flex-col items-center gap-1.5 px-4 md:bottom-auto md:top-2">
          <RepereEcran nom="bandeau-reseau" />
          {texte && (
            <button type="button" disabled={!liste} data-haptic="nav" onClick={() => setOuvert(true)} className={cn(PASTILLE_MESSAGE, "min-h-12 py-2 pe-5 text-left", !liste && "pointer-events-none")}>
              <AnneauLueur ton={soucis && !offline ? "encours" : offline ? "calme" : "encours"} etat={soucis && !offline ? "ferme" : "tourne"} taille={32}>
                {soucis && !offline ? <span className="text-[15px] font-semibold leading-none">!</span> : offline ? <WifiOff className="h-3.5 w-3.5" /> : <ArrowUp className="h-3.5 w-3.5" />}
              </AnneauLueur>
              <span className="min-w-0">
                <span className="block text-[15px] leading-snug">{texte}</span>
                {detail && <span className="block text-[13px] leading-snug text-muted-foreground">{detail}</span>}
              </span>
            </button>
          )}
          {showCopy && (
            <span className="rounded-full border border-border bg-surface px-3 py-1 text-[11.5px] font-medium text-muted-foreground shadow-lg">{copyAgeLabel(copyAt)}</span>
          )}
        </div>
      )}
      {ouvert && <AttenteFeuille etat={etat} onClose={() => setOuvert(false)} />}
    </>
  );
}
