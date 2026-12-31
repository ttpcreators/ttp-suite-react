import { useEffect, useRef, type RefObject } from "react";
import { glisser, pageDessous } from "./glisser";
import { haptic } from "./haptics";
import { commitBack, dragDirection, dragOffset, edgeBackBlocked, innermost, startsAtEdge, type PathBox } from "./edgeSwipe";

/**
 * Retour par glissement depuis le bord gauche (comme iOS) : un doigt posé à moins de
 * 24 px du bord, puis tiré vers la droite. La page suit le doigt (déc. 2026) ; lâchée après
 * le tiers de l'écran, ou lancée vite, elle part à droite et `onBack` de la zone `ref` touchée
 * est appelé, avec le petit tic du téléphone ; sinon elle revient en place. Sans `onBack`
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
type Drag = {
  x: number;
  y: number;
  target: Node;
  zone: Zone;
  el: HTMLElement;
  mode: "pending" | "horizontal" | "vertical";
  dx: number;
  lastX: number;
  lastT: number;
  velocity: number;
  /** Téléphone : la page entière suit le doigt et laisse voir celle d'en dessous (`glisser.ts`). */
  dessous?: ReturnType<typeof pageDessous>;
};
let drag: Drag | null = null;
let installed = false;

const reduceMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function setOffset(el: HTMLElement, px: number, animate: boolean) {
  el.style.transition = animate ? "transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)" : "none";
  el.style.transform = px ? `translate3d(${px}px, 0, 0)` : "";
  el.style.boxShadow = px ? "-12px 0 32px rgba(0, 0, 0, 0.12)" : "";
}

function clearOffset(el: HTMLElement) {
  el.style.transition = "";
  el.style.transform = "";
  el.style.boxShadow = "";
  el.style.willChange = "";
}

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

/**
 * Les zones qui savent revenir et contiennent l'élément touché. Au bord, le doigt se pose presque toujours
 * dans la marge de la page, à côté de la fiche ouverte : une zone affichée à l'intérieur compte donc
 * aussi, sinon on sautait la liste pour revenir à la page d'avant.
 */
function liveZones(target: Node): Zone[] {
  const savent = [...zones].filter((z) => !!z.cb.current && !!z.ref.current);
  const touchees = [...zones].filter((z) => z.ref.current?.contains(target));
  const affichee = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth;
  };
  return savent.filter((z) => touchees.includes(z) || touchees.some((t) => t.ref.current!.contains(z.ref.current) && affichee(z.ref.current!)));
}

function onStart(e: TouchEvent) {
  drag = null;
  if (e.touches.length !== 1) return;
  const p = e.touches[0];
  const target = e.target instanceof Node ? e.target : null;
  if (!p || !target || !startsAtEdge(p.clientX)) return;
  const live = liveZones(target);
  if (!live.length || edgeBackBlocked(pathOf(target))) return;
  const zone = innermost(live, (a, b) => !!a.ref.current?.contains(b.ref.current ?? null));
  const el = zone?.ref.current;
  if (!zone || !el) return;
  drag = { x: p.clientX, y: p.clientY, target, zone, el, mode: "pending", dx: 0, lastX: p.clientX, lastT: e.timeStamp, velocity: 0 };
}

function onMove(e: TouchEvent) {
  const d = drag;
  const p = e.touches[0];
  if (!d || !p || d.mode === "vertical") return;
  if (d.mode === "pending") {
    d.mode = dragDirection(d, { x: p.clientX, y: p.clientY });
    if (d.mode === "vertical") { drag = null; return; }
    if (d.mode === "pending") return;
    d.dessous = pageDessous();
    if (!d.dessous) d.el.style.willChange = "transform";
  }
  // Geste horizontal : la page suit le doigt, sans défilement vertical en même temps.
  if (e.cancelable) e.preventDefault();
  const dt = e.timeStamp - d.lastT;
  if (dt > 0) d.velocity = (p.clientX - d.lastX) / dt;
  d.lastX = p.clientX;
  d.lastT = e.timeStamp;
  d.dx = dragOffset(p.clientX - d.x, d.el.clientWidth || window.innerWidth);
  if (d.dessous) d.dessous.suivre(d.dx);
  else setOffset(d.el, d.dx, false);
}

function onEnd() {
  const d = drag;
  drag = null;
  if (!d || d.mode !== "horizontal") return;
  const el = d.el;
  const width = el.clientWidth || window.innerWidth;
  const back = d.zone.cb.current;
  if (d.dessous) {
    const { suivre, retirer } = d.dessous;
    if (back && commitBack(d.dx, width, d.velocity)) {
      haptic("nav");
      retirer();
      glisser("arriere", back, d.dx);
    } else {
      suivre(0, true);
      window.setTimeout(retirer, 280);
    }
    return;
  }
  if (!back || !commitBack(d.dx, width, d.velocity)) {
    if (reduceMotion()) { clearOffset(el); return; }
    setOffset(el, 0, true);
    window.setTimeout(() => clearOffset(el), 240);
    return;
  }
  haptic("nav");
  const finish = () => {
    back();
    // La page d'arrivée s'affiche dans la même zone : on la remet en place sans animation.
    requestAnimationFrame(() => clearOffset(el));
  };
  if (reduceMotion()) { finish(); return; }
  setOffset(el, width, true);
  window.setTimeout(finish, 200);
}

function onCancel() {
  const d = drag;
  drag = null;
  if (d?.dessous) d.dessous.retirer();
  else if (d && d.mode === "horizontal") clearOffset(d.el);
}

function install() {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("touchstart", onStart, { passive: true, capture: true });
  // Non passif : un geste horizontal bloque le défilement vertical pendant qu'il suit le doigt.
  document.addEventListener("touchmove", onMove, { passive: false, capture: true });
  document.addEventListener("touchend", onEnd, { passive: true, capture: true });
  document.addEventListener("touchcancel", onCancel, { passive: true, capture: true });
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
