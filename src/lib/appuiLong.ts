import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";
import { aDefileDepuis } from "./defilement";
import { haptic } from "./haptics";

const DUREE_MS = 450;
const BOUGE_PX = 10;
const RETARD_MS = 50;
const REPRISE_MS = 120;

/** Un doigt annoncé en retard (premier toucher après l'ouverture : jusqu'à une seconde) a ses mouvements en retard d'autant. */
export function dureeAppui(retardDuDoigt: number): number {
  return DUREE_MS + Math.min(1500, Math.max(0, retardDuDoigt));
}

/**
 * Que faire quand le minuteur sonne ? Il sonne en retard quand l'app était occupée : le doigt a peut-être déjà fait
 * défiler la page sans qu'elle le sache, et le menu s'ouvrait en plein glissement (Marc, 31 déc. 2026 : « les swipes
 * dans l'espace agence, ça bugue »). On laisse alors ses mouvements arriver avant de décider.
 */
export function issueAppui(retard: number, aDefile: boolean): "ouvrir" | "attendre" | "annuler" {
  if (aDefile) return "annuler";
  return retard > RETARD_MS ? "attendre" : "ouvrir";
}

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
      const pose = performance.now();
      const compter = (ms: number): number => {
        const prevu = performance.now() + ms;
        return window.setTimeout(() => {
          const suite = issueAppui(performance.now() - prevu, aDefileDepuis(pose));
          if (suite === "attendre" && etat.current) {
            etat.current.minuteur = compter(REPRISE_MS);
            return;
          }
          etat.current = null;
          if (suite === "annuler") return;
          fait.current = true;
          haptic("seuil");
          faire(ligne);
        }, ms);
      };
      etat.current = { x: e.clientX, y: e.clientY, minuteur: compter(dureeAppui(pose - e.timeStamp)) };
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
