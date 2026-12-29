import { useRef, useState, type ReactNode } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import type { LucideIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { IosActionSheet, useIosPhone } from "@/components/mobile/ios-sheet";
import { useAppuiLong } from "@/lib/appuiLong";

/*
 * Ligne qu'on fait glisser vers la gauche pour révéler des actions (comme Mail et
 * Rappels sur iPhone). Mode iPhone seulement : ailleurs, la ligne est rendue telle
 * quelle. Le défilement vertical reste libre (touch-action: pan-y).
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

export function SwipeRow({ actions, children, className }: { actions: SwipeAction[]; children: ReactNode; className?: string }) {
  const ios = useIosPhone();
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  // Actions cachées tant que la ligne n'est pas tirée : sinon leur couleur déborde
  // aux coins arrondis d'une carte (liseré rouge autour des mails).
  const actionsShown = useTransform(x, (v) => (v < -0.5 ? 1 : 0));
  const [open, setOpen] = useState(false);
  // Assez tirée pour s'ouvrir : un tic, comme dans Mail.
  const passe = useRef(false);
  // Appui long : le menu « ⋯ » de la ligne s'il existe, sinon ses actions cachées sous le doigt.
  const [menu, setMenu] = useState(false);
  const appui = useAppuiLong((ligne) => {
    const plus = ligne.querySelector<HTMLElement>('[aria-haspopup="menu"]');
    if (plus) plus.click();
    else setMenu(true);
  });
  if (!ios || actions.length === 0) return <>{children}</>;
  const W = actions.length * BTN_W;
  const to = (v: number) => animate(x, v, reduce ? { duration: 0 } : SPRING);
  const close = () => {
    to(0);
    setOpen(false);
  };
  return (
    // Ligne ouverte : la tirer vers la droite la referme, sans déclencher le retour par le bord (useEdgeSwipeBack).
    <div className={cn("relative overflow-hidden", className)} data-no-edge-back={open || undefined}>
      <motion.div className="absolute inset-y-0 right-0 flex" style={{ width: W, opacity: actionsShown }} aria-hidden={!open}>
        {actions.map((a) => (
          <button
            key={a.key}
            type="button"
            tabIndex={open ? 0 : -1}
            onClick={() => {
              close();
              a.onClick();
            }}
            className={cn("flex h-full flex-col items-center justify-center gap-1 text-[12px] font-medium text-white", TONE[a.tone])}
            style={{ width: BTN_W }}
          >
            <a.icon className="h-5 w-5" strokeWidth={2} />
            {a.label}
          </button>
        ))}
      </motion.div>
      <motion.div
        {...appui}
        style={{ x, touchAction: "pan-y" }}
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: -W, right: 0 }}
        dragElastic={{ left: 0.12, right: 0 }}
        dragMomentum={false}
        onDrag={(_, info) => {
          const loin = !open && info.offset.x < -W / 3;
          if (loin && !passe.current) haptic("seuil");
          passe.current = loin;
        }}
        onDragEnd={(_, info) => {
          const wantsOpen = info.offset.x < -W / 3 || info.velocity.x < -350;
          const wantsClose = info.offset.x > W / 4 || info.velocity.x > 350;
          if (open ? !wantsClose : wantsOpen) {
            to(-W);
            setOpen(true);
          } else close();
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
          actions={actions.map((a) => ({ key: a.key, label: a.label, icon: a.icon, danger: a.tone === "red", onClick: () => { setMenu(false); a.onClick(); } }))}
          onCancel={() => setMenu(false)}
        />
      )}
    </div>
  );
}
