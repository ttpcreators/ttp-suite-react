import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useReducedMotion } from "motion/react";
import { CarteAction, ListeActions, type LigneAction } from "@/components/ui/carte-action";
import { useFeuille } from "@/lib/feuille";
import { useIsPhone } from "@/lib/iosUi";
import { useT } from "@/lib/i18n";
import { usePageActive } from "@/lib/useLive";

/*
 * Feuilles façon iOS (mode iPhone, téléphone seulement) :
 *   - IosSheet       : feuille qui monte du bas, se ferme en la tirant vers le bas
 *                      d'où on veut (`useFeuille`) ou en touchant le fond ;
 *   - IosActionSheet : liste d'actions dans la carte qui flotte en bas d'écran (menus ⋯,
 *                      statuts), voir components/ui/carte-action.tsx.
 */

/** Affichage iPhone = écran de téléphone. */
export function useIosPhone(): boolean {
  return useIsPhone();
}

/**
 * Bloque le défilement de la page derrière une feuille ouverte. `on` false : feuille d'une page
 * gardée ouverte mais cachée (iPhone, onglet du bas quitté), qui ne bloque rien.
 */
function useLockScroll(on = true) {
  useEffect(() => {
    if (!on) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [on]);
}

/**
 * Feuille du bas. `children` = le panneau (gardé tel quel : ses en-têtes, champs et
 * boutons) ; la feuille lui donne toute la largeur, des coins hauts arrondis et la marge
 * du bas de l'iPhone (règles `.ios-sheet-panel` dans index.css).
 */
export function IosSheet({ onClose, children, zIndex = 1000, label }: { onClose: () => void; children: ReactNode; zIndex?: number; label?: string }) {
  const racine = useRef<HTMLDivElement>(null);
  const panneau = useRef<HTMLDivElement>(null);
  const fond = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  // Feuille d'une page gardée ouverte mais cachée (iPhone : on est passé à un autre onglet, ou un
  // lien a ouvert une autre page) : elle reste ouverte avec sa saisie, mais cachée jusqu'au retour.
  const shown = usePageActive();
  useLockScroll(shown);
  useFeuille({ racine, panneau, fond, onClose, immobile: !!reduce });
  return createPortal(
    <div ref={racine} hidden={!shown} className="ios-sheet fixed inset-0 flex items-end justify-center" style={{ zIndex }} role={shown ? "dialog" : undefined} aria-modal={shown ? true : undefined} aria-label={label}>
      <div ref={fond} data-fond className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div ref={panneau} data-panneau className="ios-sheet-panel relative w-full">
        {/* Poignée : elle emmène la feuille même quand le contenu est descendu. */}
        <div data-poignee className="absolute inset-x-0 top-0 z-20 flex h-6 touch-none justify-center pt-[7px]" aria-hidden>
          <span className="h-[5px] w-9 rounded-full bg-foreground/20" />
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export type IosAction = LigneAction;

/** Menu d'actions du téléphone : titre, croix et une gélule par action (`carte-action.tsx`). */
export function IosActionSheet({ title, message, actions, onCancel }: {
  title?: string; message?: string; actions: IosAction[]; onCancel: () => void;
}) {
  const t = useT();
  const titre = title ?? t("Actions");
  return (
    <CarteAction onClose={onCancel} label={titre}>
      <ListeActions title={titre} message={message} actions={actions} onClose={onCancel} />
    </CarteAction>
  );
}

/** Fenêtre de la page : feuille du bas en mode iPhone, sinon le calque d'origine (inchangé). */
export function Overlay({ onClose, className, children, label }: {
  onClose: () => void;
  /** Classes du calque d'origine (fond sombre centré) : gardées telles quelles hors mode iPhone. */
  className: string;
  children: ReactNode;
  label?: string;
}) {
  const ios = useIosPhone();
  if (ios) {
    const z = /\bz-\[(\d+)\]/.exec(className)?.[1] ?? /\bz-(\d+)\b/.exec(className)?.[1];
    return (
      <IosSheet onClose={onClose} zIndex={Math.max(Number(z ?? 100), 100) + 900} label={label}>
        {children}
      </IosSheet>
    );
  }
  return (
    <div className={className} onClick={onClose}>
      {children}
    </div>
  );
}
