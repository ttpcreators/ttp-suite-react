import { useContext, useLayoutEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { estMiseEnPageIphone } from "@/lib/appNative";
import { NavActionSlotContext } from "@/lib/navAction";
import { IosBackButton } from "@/components/mobile/ios-shell";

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
export function RetourFiche({ label, onClick, ouvert = true, actions, children }: {
  label: string;
  onClick: () => void;
  /** Fiche affichée ? (certaines pages la gardent montée, cachée) */
  ouvert?: boolean;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const slot = useContext(NavActionSlotContext);
  const barre = ouvert && estMiseEnPageIphone() ? slot?.closest<HTMLElement>(".barre-titre") ?? null : null;
  const avecActions = !!actions;
  useLayoutEffect(() => {
    if (!barre) return;
    barre.dataset.fiche = avecActions ? "actions" : "";
    return () => { delete barre.dataset.fiche; };
  }, [barre, avecActions]);
  const gauche = barre?.querySelector("[data-retour]");
  const droite = barre?.querySelector("[data-actions]");
  if (!gauche || !droite) return <>{children}</>;
  return (
    <>
      {createPortal(<IosBackButton label={label} onClick={onClick} />, gauche)}
      {actions && createPortal(actions, droite)}
    </>
  );
}
