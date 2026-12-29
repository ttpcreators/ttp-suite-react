import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";
import { haptic } from "./haptics";

const DUREE_MS = 450;
const BOUGE_PX = 10;

/**
 * Appui long, comme dans Mail et Rappels : un tic, puis le menu. Le doigt qui bouge (défilement,
 * glissement) l'annule, et le toucher qui suit n'ouvre pas la ligne.
 */
export function useAppuiLong(faire: (ligne: HTMLElement) => void) {
  const etat = useRef<{ minuteur: number; x: number; y: number } | null>(null);
  const fait = useRef(false);
  const annuler = () => {
    if (etat.current) window.clearTimeout(etat.current.minuteur);
    etat.current = null;
  };
  useEffect(() => annuler, []);
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      annuler();
      fait.current = false;
      if (e.pointerType === "mouse" || (e.target as HTMLElement).closest("input, textarea, select")) return;
      const ligne = e.currentTarget;
      etat.current = {
        x: e.clientX,
        y: e.clientY,
        minuteur: window.setTimeout(() => {
          etat.current = null;
          fait.current = true;
          haptic("seuil");
          faire(ligne);
        }, DUREE_MS),
      };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (etat.current && Math.hypot(e.clientX - etat.current.x, e.clientY - etat.current.y) > BOUGE_PX) annuler();
    },
    onPointerUp: annuler,
    onPointerCancel: annuler,
    // Au doigt relevé, le navigateur envoie un clic : il ne doit pas ouvrir la ligne sous le menu.
    onClickCapture: (e: MouseEvent<HTMLElement>) => {
      if (!fait.current || !e.isTrusted) return;
      fait.current = false;
      e.stopPropagation();
      e.preventDefault();
    },
  };
}
