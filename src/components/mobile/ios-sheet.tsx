import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion, useDragControls, useReducedMotion } from "motion/react";
import { CarteAction, ListeActions, type LigneAction } from "@/components/ui/carte-action";
import { useIsPhone } from "@/lib/iosUi";
import { useT } from "@/lib/i18n";
import { usePageActive } from "@/lib/useLive";

/*
 * Feuilles façon iOS (mode iPhone, téléphone seulement) :
 *   - IosSheet       : feuille qui monte du bas, poignée en haut, se ferme en
 *                      glissant vers le bas ou en touchant le fond ;
 *   - IosActionSheet : liste d'actions dans la carte qui flotte en bas d'écran (menus ⋯,
 *                      statuts), voir components/ui/carte-action.tsx.
 */

/** Affichage iPhone = écran de téléphone. */
export function useIosPhone(): boolean {
  return useIsPhone();
}

const SPRING = { type: "spring" as const, damping: 34, stiffness: 380, mass: 0.9 };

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
  const drag = useDragControls();
  const reduce = useReducedMotion();
  // Feuille d'une page gardée ouverte mais cachée (iPhone : on est passé à un autre onglet, ou un
  // lien a ouvert une autre page) : elle reste ouverte avec sa saisie, mais cachée jusqu'au retour.
  const shown = usePageActive();
  useLockScroll(shown);
  return createPortal(
    <div hidden={!shown} className="ios-sheet fixed inset-0 flex items-end justify-center" style={{ zIndex }} role={shown ? "dialog" : undefined} aria-modal={shown ? true : undefined} aria-label={label}>
      <motion.div
        className="absolute inset-0 bg-black/40"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduce ? 0 : 0.2 }}
        onClick={onClose}
      />
      <motion.div
        className="ios-sheet-panel relative w-full"
        initial={{ y: reduce ? 0 : "100%" }}
        animate={{ y: 0 }}
        transition={reduce ? { duration: 0 } : SPRING}
        drag="y"
        dragControls={drag}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.9 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 110 || info.velocity.y > 650) onClose();
        }}
      >
        {/* Poignée : on la tire vers le bas pour fermer. */}
        <div
          className="absolute inset-x-0 top-0 z-20 flex h-6 touch-none justify-center pt-[7px]"
          onPointerDown={(e) => drag.start(e)}
          aria-hidden
        >
          <span className="h-[5px] w-9 rounded-full bg-foreground/20" />
        </div>
        {children}
      </motion.div>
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
