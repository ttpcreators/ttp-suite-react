import { useEffect, useRef, useState, type RefObject } from "react";
import { AnneauLueur } from "@/components/ui/anneau-lueur";
import { refreshNow } from "@/lib/useLive";
import { useT } from "@/lib/i18n";
import { haptic } from "@/lib/haptics";
import { estAppNative } from "@/lib/appNative";

/*
 * « Tirer pour actualiser » (mode iPhone) : en haut d'une page, tirer vers le bas fait apparaître une pastille ;
 * au-delà du seuil, toutes les vues rechargent leurs données (même mécanisme que le rafraîchissement automatique).
 *
 * La pastille est dessinée d'avance, invisible, et ne bouge que par `transform` et `opacity` : fabriquée au moment
 * du geste, elle bloquait la page un quart de seconde (Marc, 31 déc. 2026). Dans l'app elle suit le rebond de la
 * page elle-même, au point près ; sur le site, le doigt.
 */
const SEUIL = 76;
/** Où se pose la pastille pendant qu'elle tourne : dans la rangée des boutons, jamais sur le grand titre. */
const POSEE = 0;

export function PullToRefresh({ scrollRef }: { scrollRef: RefObject<HTMLElement | null> }) {
  const t = useT();
  const boite = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    const el = scrollRef.current;
    const rond = boite.current;
    if (!el || !rond) return;
    const natif = estAppNative();
    let dist = 0;
    let doigt = false;
    let fin = 0;

    const peindre = (d: number) => {
      const p = Math.min(d / SEUIL, 1);
      rond.style.transition = "none";
      rond.style.opacity = String(Math.max(0, Math.min(1, (d - 12) / 28)));
      // Au milieu du vide que la page laisse au-dessus d'elle.
      rond.style.transform = `translate3d(0, ${Math.round(Math.max(d / 2 - 20, -8))}px, 0) scale(${0.6 + p * 0.4})`;
      rond.querySelectorAll<SVGElement>(".anneau-part").forEach((trait) => (trait.style.strokeDasharray = `${p * 100} 100`));
      rond.querySelector<HTMLElement>(".anneau-lueur")?.style.setProperty("--lueur", p >= 1 ? "var(--lueur-ok)" : "var(--lueur-info)");
    };
    const ranger = () => {
      rond.style.transition = "opacity 0.2s ease, transform 0.2s ease";
      rond.style.opacity = "0";
      dist = 0;
    };
    const tirer = (d: number) => {
      if (busyRef.current) return;
      const avant = dist;
      dist = Math.max(0, d);
      if (dist === avant) return;
      if (doigt && avant < SEUIL && dist >= SEUIL) haptic("seuil");
      peindre(dist);
    };
    const lacher = () => {
      if (!doigt) return;
      doigt = false;
      if (busyRef.current || dist < SEUIL) {
        if (!natif && !busyRef.current) ranger();
        return;
      }
      busyRef.current = true;
      rond.querySelectorAll<SVGElement>(".anneau-part").forEach((trait) => (trait.style.strokeDasharray = ""));
      rond.style.transition = "transform 0.35s cubic-bezier(0.32, 0.72, 0, 1)";
      rond.style.transform = `translate3d(0, ${POSEE}px, 0) scale(1)`;
      setBusy(true);
      refreshNow();
      // Les vues rechargent en arrière-plan : la pastille tourne le temps de l'aller-retour.
      fin = window.setTimeout(() => {
        busyRef.current = false;
        setBusy(false);
        ranger();
      }, 900);
    };

    let startX = 0;
    let startY = 0;
    let sens: "bas" | "autre" | null = null;
    const onStart = (e: TouchEvent) => {
      doigt = e.touches.length === 1 && (natif || el.scrollTop <= 1);
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      sens = null;
    };
    const onMove = (e: TouchEvent) => {
      if (!doigt || busyRef.current) return;
      const dy = e.touches[0].clientY - startY;
      // Un geste sur le côté (une rangée de choix, une ligne qu'on glisse) n'actualise pas la page :
      // le sens se décide aux premiers points, puis ne change plus.
      if (!sens) {
        const dx = Math.abs(e.touches[0].clientX - startX);
        if (Math.max(dx, Math.abs(dy)) < 10) return;
        sens = dy > dx * 1.5 ? "bas" : "autre";
      }
      if (sens === "bas") tirer(el.scrollTop > 1 ? 0 : Math.min(dy * 0.5, 120));
    };
    // Le rebond d'un simple élan ne montre rien : il faut un doigt pour commencer.
    const onScroll = () => {
      if ((doigt && el.scrollTop < 0) || dist) tirer(-el.scrollTop);
    };
    const o = { passive: true } as const;
    el.addEventListener("touchstart", onStart, o);
    if (natif) el.addEventListener("scroll", onScroll, o);
    else el.addEventListener("touchmove", onMove, o);
    el.addEventListener("touchend", lacher, o);
    el.addEventListener("touchcancel", lacher, o);
    return () => {
      window.clearTimeout(fin);
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", lacher);
      el.removeEventListener("touchcancel", lacher);
    };
  }, [scrollRef]);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 z-[45] flex justify-center md:hidden" style={{ top: "env(safe-area-inset-top)" }}>
      {/* L'anneau se remplit sous le doigt, plein au point où on peut lâcher, puis il tourne. */}
      <div ref={boite} className="rond-message grid h-12 w-12 place-items-center rounded-full opacity-0 will-change-[transform,opacity]">
        <AnneauLueur ton="encours" etat={busy ? "tourne" : 1} taille={26} trait={4.5} className="[&_.anneau-part]:transition-none" />
        {busy && <span className="sr-only">{t("Actualisation…")}</span>}
      </div>
    </div>
  );
}
