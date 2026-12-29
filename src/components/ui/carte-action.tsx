import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion, useDragControls, useReducedMotion } from "motion/react";
import { AlertTriangle, Check, CircleCheck, X, type LucideIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { usePageActive } from "@/lib/useLive";

/*
 * La carte des menus et des confirmations (modèle donné par Marc, 29 déc. 2026) : une carte blanche
 * très arrondie qui flotte en bas de l'écran (au centre sur ordinateur). Le menu « ⋯ » et sa
 * confirmation partagent la même carte, dont la hauteur suit le contenu.
 *   - CarteAction   : la carte, son fond sombre, le glissement vers le bas pour fermer ;
 *   - ListeActions  : titre, croix, une gélule par action (rouge si elle supprime) ;
 *   - Confirmation  : pastille, titre, explication, « Annuler » et l'action exacte.
 */

const RESSORT = { type: "spring" as const, damping: 34, stiffness: 380, mass: 0.9 };

export type LigneAction = {
  key: string;
  label: string;
  icon?: LucideIcon;
  danger?: boolean;
  onClick: () => void;
  /** Pastille de couleur avant le libellé (classe Tailwind, ex. menus de statut). */
  dot?: string;
  /** Choix actuel : coche après le libellé (menus de statut). */
  selected?: boolean;
  /** Couleur libre de la pastille (celle d'un créateur). */
  dotColor?: string;
  /** Avant le libellé : une photo, un logo de réseau. */
  visuel?: ReactNode;
  /** À droite, en gris : un nombre. */
  note?: ReactNode;
  /** Un peu d'espace au-dessus : une autre famille de choix commence. */
  section?: boolean;
  disabled?: boolean;
};

export function CarteAction({ onClose, label, children, vue = "" }: {
  onClose: () => void;
  label?: string;
  children: ReactNode;
  /** Change quand le contenu change (menu → confirmation) : il apparaît en fondu, la carte s'ajuste. */
  vue?: string;
}) {
  const reduce = useReducedMotion();
  const drag = useDragControls();
  // Carte d'une page gardée ouverte mais cachée (iPhone, onglet du bas quitté) : cachée avec elle.
  const shown = usePageActive();
  const racine = useRef<HTMLDivElement>(null);
  const contenu = useRef<HTMLDivElement>(null);
  const [hauteur, setHauteur] = useState<number | "auto">("auto");

  useLayoutEffect(() => {
    const n = contenu.current;
    if (!n) return;
    const mesurer = () => setHauteur(n.offsetHeight);
    mesurer();
    const o = new ResizeObserver(mesurer);
    o.observe(n);
    return () => o.disconnect();
  }, []);

  useEffect(() => {
    if (!shown) return;
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = avant;
    };
  }, [shown]);

  // Clavier : Échap ferme, et le point de départ est dans la carte ; il revient au bouton à la fin.
  const fermer = useRef(onClose);
  useEffect(() => {
    fermer.current = onClose;
  });
  useEffect(() => {
    const depart = document.activeElement as HTMLElement | null;
    contenu.current?.focus({ preventScroll: true });
    const touche = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      fermer.current();
    };
    window.addEventListener("keydown", touche, true);
    return () => {
      window.removeEventListener("keydown", touche, true);
      if (depart?.isConnected) depart.focus({ preventScroll: true });
    };
  }, []);

  // La carte est retirée dès qu'on choisit, pour que l'action parte dans le geste (iOS bloque sinon
  // l'ouverture d'un onglet). C'est son image qui redescend.
  useLayoutEffect(() => {
    const n = racine.current;
    const debut = performance.now();
    return () => {
      if (!n || reduce || n.hidden || performance.now() - debut < 80) return;
      const image = n.cloneNode(true) as HTMLElement;
      image.setAttribute("aria-hidden", "true");
      image.removeAttribute("role");
      image.style.pointerEvents = "none";
      document.body.appendChild(image);
      const fin = image.querySelector<HTMLElement>("[data-carte]")?.animate([{}, { transform: "translateY(calc(100% + 2rem))" }], { duration: 220, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" });
      image.querySelector<HTMLElement>("[data-fond]")?.animate([{}, { opacity: 0 }], { duration: 220, fill: "forwards" });
      if (fin) fin.onfinish = fin.oncancel = () => image.remove();
      else image.remove();
    };
  }, [reduce]);

  return createPortal(
    <div
      ref={racine}
      hidden={!shown}
      className="fixed inset-0 z-[1200] flex items-end justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:items-center"
      role={shown ? "dialog" : undefined}
      aria-modal={shown ? true : undefined}
      aria-label={label}
      onClick={(e) => e.stopPropagation()}
    >
      <motion.div data-fond className="absolute inset-0 bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduce ? 0 : 0.2 }} onClick={onClose} />
      <motion.div
        data-carte
        className="relative w-full max-w-[361px] overflow-hidden rounded-[36px] bg-surface text-foreground"
        initial={reduce ? false : { y: "110%", height: "auto" }}
        animate={{ y: 0, height: hauteur }}
        transition={reduce ? { duration: 0 } : RESSORT}
        drag="y"
        dragControls={drag}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.9 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 90 || info.velocity.y > 600) onClose();
        }}
      >
        <div ref={contenu} tabIndex={-1} className="p-6 outline-none">
          {/* Le haut de la carte se tire vers le bas pour fermer. */}
          <div aria-hidden className="absolute inset-x-0 top-0 h-6 touch-none" onPointerDown={(e) => drag.start(e)} />
          <motion.div key={vue} initial={vue && !reduce ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
            {children}
          </motion.div>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}

function Croix({ onClick }: { onClick: () => void }) {
  const t = useT();
  return (
    <button type="button" onClick={onClick} aria-label={t("Fermer")} className="relative -mr-1 -mt-1 grid size-10 shrink-0 place-items-center rounded-full bg-panel text-muted-foreground transition-colors hover:bg-rowhover">
      <X className="size-[18px]" />
    </button>
  );
}

/** Le menu : une gélule grise par action, rouge pâle si elle supprime. */
export function ListeActions({ title, message, actions, onClose }: { title: string; message?: string; actions: LigneAction[]; onClose: () => void }) {
  const t = useT();
  const serre = actions.length > 5;
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h2 className="min-w-0 text-pretty text-[18px] font-medium leading-snug">{title}</h2>
        <Croix onClick={onClose} />
      </div>
      {message && <p className="mt-1.5 text-[15px] leading-snug text-muted-foreground">{message}</p>}
      <div className={cn("-mx-1 mt-5 flex max-h-[60dvh] flex-col overflow-y-auto overscroll-contain px-1", serre ? "gap-2" : "gap-3")}>
        {actions.map((a) => (
          <button
            key={a.key}
            type="button"
            disabled={a.disabled}
            aria-pressed={a.selected}
            onClick={a.onClick}
            className={cn(
              a.section && "mt-2",
              "flex w-full shrink-0 items-center gap-3 rounded-2xl px-4 text-left text-[16px] font-medium transition-colors active:opacity-70 disabled:opacity-40",
              serre ? "min-h-[46px] py-2.5" : "min-h-[52px] py-3.5",
              a.danger ? "bg-dangersoft text-dangertext" : "bg-panel text-foreground hover:bg-rowhover",
            )}
          >
            {a.icon && <a.icon className="size-5 shrink-0" />}
            {a.visuel}
            {(a.dot || a.dotColor) && <span className={cn("size-2.5 shrink-0 rounded-full", a.dot)} style={a.dotColor ? { background: a.dotColor } : undefined} aria-hidden />}
            <span className="min-w-0 flex-1 truncate">{a.label}</span>
            {a.note != null && <span className="shrink-0 font-normal tabular-nums text-muted-foreground">{a.note}</span>}
            {a.selected && <Check className="size-[18px] shrink-0 text-primary" aria-label={t("Choix actuel")} />}
          </button>
        ))}
      </div>
    </>
  );
}

/** La question : ce qui va se passer, « Annuler », et un bouton qui dit l'action exacte. */
export function Confirmation({ title, message, confirmLabel, cancelLabel, danger, icon, onConfirm, onCancel, onClose }: {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  icon?: LucideIcon;
  onConfirm: () => void;
  onCancel: () => void;
  /** La croix. Par défaut comme « Annuler » ; depuis un menu, elle ferme tout. */
  onClose?: () => void;
}) {
  const Icone = icon ?? (danger ? AlertTriangle : CircleCheck);
  const bouton = "h-12 min-w-fit flex-1 basis-32 whitespace-nowrap rounded-3xl px-5 text-[17px] font-medium transition-opacity active:opacity-70";
  return (
    <>
      <div className="flex items-start justify-between">
        <span className={cn("grid size-12 place-items-center rounded-full", danger ? "bg-dangersoft text-dangertext" : "bg-primary/10 text-primary")}>
          <Icone className="size-6" />
        </span>
        <Croix onClick={onClose ?? onCancel} />
      </div>
      <h2 className="mt-4 text-pretty text-[20px] font-medium leading-snug">{title}</h2>
      <p className="mt-2 text-pretty text-[17px] leading-snug text-muted-foreground">{message}</p>
      {/* Deux boutons côte à côte ; un libellé trop long passe au-dessus d'« Annuler ». */}
      <div className="mt-6 flex flex-wrap-reverse gap-3">
        <button type="button" onClick={onCancel} className={cn(bouton, "bg-panel text-foreground")}>
          {cancelLabel}
        </button>
        <button type="button" onClick={onConfirm} className={cn(bouton, danger ? "bg-danger text-white" : "bg-primary text-primary-foreground")}>
          {confirmLabel}
        </button>
      </div>
    </>
  );
}
