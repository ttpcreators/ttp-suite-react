import { useContext, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { estMiseEnPageIphone } from "@/lib/appNative";
import { NavActionSlotContext } from "@/lib/navAction";
import { IosBackButton } from "@/components/mobile/ios-shell";
import { useEdgeSwipeBack } from "@/lib/useEdgeSwipeBack";
import { rendrePlace, zoneQuiDefile } from "@/lib/defilement";

/**
 * La dernière position connue de chaque zone qui défile. À l'ouverture d'une fiche courte, le navigateur
 * remonte la page avant qu'on puisse la lire : sans cette note, la liste revenait tout en haut.
 */
const positions = new WeakMap<EventTarget, number>();
if (typeof document !== "undefined") {
  document.addEventListener("scroll", (e) => {
    if (e.target instanceof HTMLElement) positions.set(e.target, e.target.scrollTop);
  }, { capture: true, passive: true });
}

/**
 * Posé dans une fiche ouverte : dit à la page autour qu'elle est affichée, pour qu'elle retire ses onglets et
 * sa phrase. La fiche disparaît (retour, suppression, filtre) : la page les remet.
 */
export function FicheOuverte({ dire }: { dire?: (ouverte: boolean) => void }) {
  useLayoutEffect(() => {
    dire?.(true);
    return () => dire?.(false);
  }, [dire]);
  return null;
}

/**
 * Sur le site, la zone qui défile autour de la fiche. Seulement si son bouton de retour se voit : quand la liste reste
 * à côté (grand écran), il est caché et la page ne doit pas remonter à chaque ligne choisie.
 */
function zoneDuSite(repere: HTMLElement | null): HTMLElement | null {
  const bouton = repere?.nextElementSibling;
  return repere && bouton?.getClientRects().length ? zoneQuiDefile(repere) : null;
}

/**
 * Le retour d'une fiche ouverte DANS une page (une collab, un mail, un cadeau…).
 *
 *   • Site : `children`, le bouton de la page, inchangé ;
 *   • App iPhone : le bouton rond de la barre du haut, comme dans les apps d'Apple. Le grand titre
 *     de la page s'efface le temps de la lecture, et `actions` remplace les boutons de droite.
 *
 * L'emplacement vient de NavActionSlotContext : une page gardée ouverte mais cachée n'en a pas,
 * elle ne touche donc jamais la barre de la page affichée.
 */
export function RetourFiche({ label, onClick, ouvert = true, actions, children, garde = true }: {
  label: string;
  onClick: () => void;
  /** Fiche affichée ? (certaines pages la gardent montée, cachée) */
  ouvert?: boolean;
  actions?: ReactNode;
  children?: ReactNode;
  /** La fiche s'ouvre en haut et la liste retrouve sa place au retour ; non : la page s'en charge elle-même. */
  garde?: boolean;
}) {
  const slot = useContext(NavActionSlotContext);
  const place = useRef<number | null>(null);
  const zoneGardee = useRef<HTMLElement | null>(null);
  const repere = useRef<HTMLSpanElement | null>(null);
  useLayoutEffect(() => {
    if (!garde || !ouvert) return;
    const zone = slot?.closest<HTMLElement>(".barre-titre")?.parentElement ?? zoneDuSite(repere.current);
    if (!zone) return;
    zoneGardee.current = zone;
    place.current ??= positions.get(zone) ?? zone.scrollTop;
    zone.scrollTop = 0;
  }, [garde, ouvert, slot]);
  useLayoutEffect(() => {
    if (!ouvert) return;
    return () => {
      const y = place.current;
      const zone = zoneGardee.current;
      place.current = null;
      zoneGardee.current = null;
      if (!zone || y === null) return;
      const ecran = zone.dataset.ecran;
      // Une fois la liste remise dans la page, avant qu'elle ne s'affiche. Partie vers une autre page : rien à rendre.
      queueMicrotask(() => { if (zone.dataset.ecran === ecran) rendrePlace(zone, y); });
    };
    // Seulement à la fermeture : quitter l'onglet puis revenir garde la place.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [ouvert]);
  const barre = ouvert && estMiseEnPageIphone() ? slot?.closest<HTMLElement>(".barre-titre") ?? null : null;
  // Tirer depuis le bord gauche fait comme ce bouton, sur toutes les fiches. Une page qui pose sa propre
  // zone, plus profonde, garde la main (voir useEdgeSwipeBack).
  const contenu = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    contenu.current = (barre?.nextElementSibling as HTMLElement | null) ?? null;
  }, [barre]);
  useEdgeSwipeBack(contenu, barre ? onClick : null);
  const avecActions = !!actions;
  useLayoutEffect(() => {
    if (!barre) return;
    barre.dataset.fiche = avecActions ? "actions" : "";
    return () => { delete barre.dataset.fiche; };
  }, [barre, avecActions]);
  const gauche = barre?.querySelector("[data-retour]");
  const droite = barre?.querySelector("[data-actions]");
  if (!gauche || !droite) return <>{children && <span ref={repere} hidden />}{children}</>;
  return (
    <>
      {createPortal(<IosBackButton label={label} onClick={onClick} />, gauche)}
      {actions && createPortal(actions, droite)}
    </>
  );
}
