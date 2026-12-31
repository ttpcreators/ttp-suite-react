import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { animate, motion, useDragControls, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import type { LucideIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { DEPART_BORD, issueBalayage, passeSeuil } from "@/lib/balayage";
import { IosActionSheet, useIosPhone } from "@/components/mobile/ios-sheet";
import { useAppuiLong } from "@/lib/appuiLong";

/*
 * Ligne qu'on balaie, comme dans Mail et Rappels sur iPhone :
 *   • vers la gauche : les actions de rangement ; un grand balayage fait la dernière d'un coup ;
 *   • vers la droite (`avant`) : l'action rapide (lu, fait), faite dès qu'on lâche ;
 *   • appui long : le menu de la ligne.
 * Un tic dit qu'on a passé le seuil. Mode iPhone seulement : ailleurs, la ligne est rendue telle
 * quelle. Le défilement vertical reste libre (touch-action: pan-y). Règles : src/lib/balayage.ts.
 */

export type SwipeAction = { key: string; label: string; icon: LucideIcon; tone: "green" | "red" | "gray" | "blue"; onClick: () => void };

const TONE: Record<SwipeAction["tone"], string> = {
  // Teintes de l'app (jetons) plutôt que le vert et le rouge vifs d'iOS : Marc trouve le vert « trop fluo ».
  green: "bg-[var(--st-ok)]",
  red: "bg-danger",
  gray: "bg-zinc-400 dark:bg-zinc-600",
  blue: "bg-primary",
};
const BTN_W = 78;
const SPRING = { type: "spring" as const, damping: 36, stiffness: 420 };

export function SwipeRow({ actions, avant, children, className }: { actions: SwipeAction[]; avant?: SwipeAction; children: ReactNode; className?: string }) {
  const ios = useIosPhone();
  if (!ios || (actions.length === 0 && !avant)) return <>{children}</>;
  return <Ligne actions={actions} avant={avant} className={className}>{children}</Ligne>;
}

function Ligne({ actions, avant, children, className }: { actions: SwipeAction[]; avant?: SwipeAction; children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  const drag = useDragControls();
  const x = useMotionValue(0);
  const W = actions.length * BTN_W;
  // Actions cachées tant que la ligne n'est pas tirée : sinon leur couleur déborde
  // aux coins arrondis d'une carte (liseré rouge autour des mails).
  const actionsShown = useTransform(x, (v) => (v < -0.5 ? 1 : 0));
  const avantShown = useTransform(x, (v) => (v > 0.5 ? 1 : 0));
  // Les boutons suivent le doigt : ils s'ouvrent avec la ligne, puis le dernier prend toute la place.
  const largeur = useTransform(x, (v) => Math.max(W, -v));
  const largeurAvant = useTransform(x, (v) => Math.max(0, v));
  const [open, setOpen] = useState(false);
  // Les boutons cachés ne se dessinent que si le doigt part sur le côté : une liste de tâches en portait des centaines.
  const [tiree, setTiree] = useState(false);
  // Doigt posé, sens pas encore connu : vers le haut ou le bas, c'est la page qui défile et la ligne ne fait rien.
  const pose = useRef<PointerEvent | null>(null);
  // Où en est le doigt : assez tiré pour ouvrir, ou pour tout faire d'un coup. Un tic à chaque passage.
  const [seuil, setSeuil] = useState<"rien" | "ouvre" | "grand" | "avant">("rien");
  const boite = useRef<HTMLDivElement>(null);
  const largeurLigne = () => boite.current?.offsetWidth ?? 360;
  // Appui long : le menu « ⋯ » de la ligne s'il existe, sinon ses actions cachées sous le doigt.
  const [menu, setMenu] = useState(false);
  const appui = useAppuiLong((ligne) => {
    const plus = ligne.querySelector<HTMLElement>('[aria-haspopup="menu"]');
    if (plus) plus.click();
    else setMenu(true);
  });
  const to = (v: number) => animate(x, v, reduce ? { duration: 0 } : SPRING);
  const close = () => {
    to(0);
    setOpen(false);
  };
  const derniere = actions[actions.length - 1];
  const grand = seuil === "grand";
  const toutes = avant ? [avant, ...actions] : actions;
  return (
    // Ligne ouverte : la tirer vers la droite la referme, sans déclencher le retour par le bord (useEdgeSwipeBack).
    <div ref={boite} data-glisse className={cn("relative isolate overflow-hidden", className)} data-no-edge-back={open || undefined}>
      {tiree && avant && (
        <motion.div aria-hidden style={{ width: largeurAvant, opacity: avantShown }} className={cn("absolute inset-y-0 left-0 flex items-center overflow-hidden pl-6 text-white transition-colors duration-150", seuil === "avant" ? TONE[avant.tone] : TONE.gray)}>
          <avant.icon className={cn("h-6 w-6 shrink-0 transition-transform duration-200", seuil === "avant" ? "scale-110" : "scale-90")} strokeWidth={2} />
        </motion.div>
      )}
      {tiree && <motion.div className="absolute inset-y-0 right-0 flex" style={{ width: largeur, opacity: actionsShown }} aria-hidden={!open}>
        {actions.map((a) => {
          const dernier = a === derniere;
          return (
            <button
              key={a.key}
              type="button"
              tabIndex={open ? 0 : -1}
              onClick={() => {
                close();
                a.onClick();
              }}
              className={cn(
                "flex h-full min-w-0 flex-col items-center justify-center gap-1 overflow-hidden whitespace-nowrap text-[12px] font-medium text-white transition-[flex-grow,flex-basis] duration-200",
                TONE[a.tone],
              )}
              style={{ flexGrow: dernier ? 1 : grand ? 0 : 1, flexShrink: 0, flexBasis: grand && !dernier ? 0 : BTN_W }}
            >
              <a.icon className="h-5 w-5 shrink-0" strokeWidth={2} />
              {a.label}
            </button>
          );
        })}
      </motion.div>}
      <motion.div
        {...appui}
        onPointerDown={(e) => {
          appui.onPointerDown(e);
          // Doigt posé au bord gauche : c'est le retour à la page d'avant, pas un balayage de la ligne.
          pose.current = open || e.clientX > DEPART_BORD ? e : null;
        }}
        onPointerMove={(e) => {
          appui.onPointerMove(e);
          const d = pose.current;
          if (!d || (e.pointerType === "mouse" && !e.buttons)) return;
          const dx = Math.abs(e.clientX - d.clientX);
          const dy = Math.abs(e.clientY - d.clientY);
          if (Math.max(dx, dy) < 4) return;
          pose.current = null;
          if (dy > dx) return;
          if (!tiree) flushSync(() => setTiree(true));
          drag.start(d); // depuis l'endroit où le doigt s'est posé : rien du chemin n'est perdu
        }}
        style={{ x, touchAction: "pan-y" }}
        drag={tiree && "x"} // une ligne à glisser se remesure à chaque dessin : seulement celle sous le doigt
        dragControls={drag}
        dragListener={false}
        dragDirectionLock
        dragConstraints={{ left: actions.length ? -1000 : 0, right: avant && !open ? 1000 : 0 }}
        dragElastic={{ left: actions.length ? 1 : 0.08, right: avant && !open ? 1 : 0 }}
        dragMomentum={false}
        onDrag={() => {
          const s = passeSeuil(x.get(), { boutons: W, ligne: largeurLigne(), avant: !!avant && !open });
          if (s === seuil) return;
          if (s === "grand" || s === "avant" || (s === "ouvre" && seuil === "rien" && !open)) haptic("seuil");
          setSeuil(s);
        }}
        onDragEnd={(_, info) => {
          const fin = issueBalayage(x.get(), info.velocity.x, { boutons: W, ligne: largeurLigne(), avant: !!avant && !open, ouverte: open });
          setSeuil("rien");
          if (fin === "ouvrir") {
            to(-W);
            setOpen(true);
          } else if (fin === "grand" && derniere) {
            // La ligne file à gauche puis l'action se fait ; si la ligne reste (action annulée, à confirmer), elle revient.
            setOpen(false);
            void animate(x, -largeurLigne(), reduce ? { duration: 0 } : { duration: 0.18, ease: "easeOut" }).then(() => {
              derniere.onClick();
              window.setTimeout(() => to(0), 260);
            });
          } else {
            close();
            if (fin === "avant") avant?.onClick();
          }
        }}
        // Ligne ouverte : un toucher la referme au lieu d'ouvrir la tâche.
        onClickCapture={(e) => {
          appui.onClickCapture(e);
          if (!open) return;
          e.stopPropagation();
          e.preventDefault();
          close();
        }}
        className="relative select-none bg-surface [-webkit-touch-callout:none]"
      >
        {children}
      </motion.div>
      {menu && (
        <IosActionSheet
          actions={toutes.map((a) => ({ key: a.key, label: a.label, icon: a.icon, danger: a.tone === "red", onClick: () => { setMenu(false); a.onClick(); } }))}
          onCancel={() => setMenu(false)}
        />
      )}
    </div>
  );
}
