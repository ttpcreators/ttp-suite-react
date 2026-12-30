import { useEffect, useRef, useState, type RefObject } from "react";
import { AnneauLueur } from "@/components/ui/anneau-lueur";
import { refreshNow } from "@/lib/useLive";
import { useT } from "@/lib/i18n";
import { haptic } from "@/lib/haptics";

/*
 * « Tirer pour actualiser » (mode iPhone) : en haut d'une page, tirer vers le bas
 * fait apparaître une pastille qui tourne ; au-delà du seuil, toutes les vues
 * rechargent leurs données (même mécanisme que le rafraîchissement automatique).
 */
const THRESHOLD = 72;

export function PullToRefresh({ scrollRef }: { scrollRef: RefObject<HTMLElement | null> }) {
  const t = useT();
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let startX = 0;
    let startY = 0;
    let sens: "bas" | "autre" | null = null;
    let active = false;
    let dist = 0;
    const onStart = (e: TouchEvent) => {
      if (busyRef.current || el.scrollTop > 0 || e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      sens = null;
      active = true;
      dist = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (!active) return;
      const dy = e.touches[0].clientY - startY;
      // Un geste sur le côté (une rangée de choix, une ligne qu'on glisse) n'actualise pas la page :
      // le sens se décide aux premiers points, puis ne change plus.
      if (!sens) {
        const dx = Math.abs(e.touches[0].clientX - startX);
        if (Math.max(dx, Math.abs(dy)) < 10) return;
        sens = dy > dx * 1.5 ? "bas" : "autre";
      }
      if (sens === "autre") return;
      if (dy <= 0 || el.scrollTop > 0) {
        if (dist) setPull((dist = 0));
        return;
      }
      const avant = dist;
      dist = Math.min(dy * 0.5, 120);
      if (avant < THRESHOLD && dist >= THRESHOLD) haptic("seuil");
      setPull(dist);
    };
    const onEnd = () => {
      if (!active) return;
      active = false;
      if (dist >= THRESHOLD) {
        busyRef.current = true;
        setBusy(true);
        refreshNow();
        // Les vues rechargent en arrière-plan : la pastille tourne le temps de l'aller-retour.
        window.setTimeout(() => {
          busyRef.current = false;
          setBusy(false);
          setPull(0);
        }, 900);
      } else setPull(0);
      dist = 0;
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: true });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [scrollRef]);

  if (!pull && !busy) return null;
  const ready = busy || pull >= THRESHOLD;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 z-[45] flex justify-center md:hidden"
      style={{ top: `calc(env(safe-area-inset-top) + 50px + ${busy ? 6 : Math.min(pull, THRESHOLD) * 0.35}px)` }}
    >
      {/* L'anneau se remplit sous le doigt, plein au point où on peut lâcher, puis il tourne. */}
      <span className="rond-message grid h-12 w-12 place-items-center rounded-full" style={{ transform: `scale(${busy ? 1 : 0.6 + Math.min(pull / THRESHOLD, 1) * 0.4})` }}>
        <AnneauLueur ton={ready && !busy ? "ok" : "encours"} etat={busy ? "tourne" : Math.min(pull / THRESHOLD, 1)} taille={26} trait={4.5} className="[&_.anneau-part]:transition-none" />
        <span className="sr-only">{busy ? t("Actualisation…") : ready ? t("Relâcher pour actualiser") : t("Tirer pour actualiser")}</span>
      </span>
    </div>
  );
}
