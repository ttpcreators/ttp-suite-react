import { useEffect, useRef, type RefObject } from "react";
import { haptic } from "./haptics";
import { edgeBackBlocked, innermost, isBackSwipe, startsAtEdge, type PathBox } from "./edgeSwipe";

/**
 * Retour par glissement depuis le bord gauche (comme iOS) : un doigt posé à moins de
 * 24 px du bord, puis tiré vers la droite (80 px au moins, sans trop monter ni descendre),
 * déclenche `onBack` de la zone `ref` touchée, avec le petit tic du téléphone. Sans `onBack`
 * (écran racine), la zone laisse la main à celle qui l'englobe.
 *
 * Zones emboîtées (un mail ouvert dans Mails, dans la coque de l'agence ; un échange dans
 * l'espace créateur) : la plus profonde qui sait revenir gagne, une seule action par geste.
 * Une seule écoute pour toute l'app, posée sur le document : une zone qui n'apparaît
 * qu'après coup (lecture d'un mail) est retrouvée au moment du geste. Règles :
 * src/lib/edgeSwipe.ts.
 */

type Zone = { ref: RefObject<HTMLElement | null>; cb: { current: (() => void) | null } };
const zones = new Set<Zone>();
let start: { x: number; y: number; target: Node } | null = null;
let installed = false;

/** Les boîtes traversées par le doigt (pour laisser la main aux lignes glissées et rangées qui défilent). */
function pathOf(target: Node): PathBox[] {
  const out: PathBox[] = [];
  for (let el: Element | null = target instanceof Element ? target : target.parentElement; el && el !== document.body; el = el.parentElement) {
    let scrollsX = false;
    if (el.scrollLeft > 0 && el.scrollWidth > el.clientWidth) {
      const o = getComputedStyle(el).overflowX;
      scrollsX = o === "auto" || o === "scroll";
    }
    out.push({ optOut: el.hasAttribute("data-no-edge-back"), scrollsX, scrollLeft: el.scrollLeft });
  }
  return out;
}

/** Les zones qui savent revenir et contiennent l'élément touché. */
function liveZones(target: Node): Zone[] {
  return [...zones].filter((z) => !!z.cb.current && !!z.ref.current?.contains(target));
}

function onStart(e: TouchEvent) {
  start = null;
  if (e.touches.length !== 1) return;
  const p = e.touches[0];
  const target = e.target instanceof Node ? e.target : null;
  if (!p || !target || !startsAtEdge(p.clientX)) return;
  if (!liveZones(target).length || edgeBackBlocked(pathOf(target))) return;
  start = { x: p.clientX, y: p.clientY, target };
}

function onEnd(e: TouchEvent) {
  const s = start;
  start = null;
  const p = e.changedTouches[0];
  if (!s || !p || !isBackSwipe(s, { x: p.clientX, y: p.clientY })) return;
  const zone = innermost(liveZones(s.target), (a, b) => !!a.ref.current?.contains(b.ref.current ?? null));
  const back = zone?.cb.current;
  if (!back) return;
  haptic("nav");
  back();
}

function install() {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("touchstart", onStart, { passive: true, capture: true });
  document.addEventListener("touchend", onEnd, { passive: true, capture: true });
  document.addEventListener("touchcancel", () => { start = null; }, { passive: true, capture: true });
}

export function useEdgeSwipeBack(ref: RefObject<HTMLElement | null>, onBack: (() => void) | null, enabled = true) {
  const cb = useRef(onBack);
  useEffect(() => {
    cb.current = onBack;
  }, [onBack]);
  useEffect(() => {
    if (!enabled) return;
    install();
    const zone: Zone = { ref, cb };
    zones.add(zone);
    return () => {
      zones.delete(zone);
    };
  }, [ref, enabled]);
}
