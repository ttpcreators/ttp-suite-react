/**
 * Une feuille du bas se tire et se ferme comme chez Apple (Marc, 31 déc. 2026 : « quand je swipe en bas ou en haut,
 * je veux que ce soit réactif ») : le doigt posé n'importe où l'emmène, tant que son contenu est tout en haut ;
 * lâchée assez bas ou assez vite, elle descend, sinon elle remonte.
 *
 * Rien ne passe par React pendant le geste, et les écoutes sont passives : elles ne retiennent jamais le doigt.
 * Les mouvements sont donnés au navigateur (`animate`) : ils restent fluides même si la page travaille.
 */
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { copier } from "./glisser";

const COURBE = "cubic-bezier(0.32, 0.72, 0, 1)";
const ENTREE_MS = 380;
const SORTIE_MS = 280;
/** En dessous, on ne sait pas encore si le doigt tire la feuille ou touche un bouton. */
const DEPART_PX = 8;

/** Lâchée ici, à cette vitesse (points par milliseconde), la feuille se ferme-t-elle ? */
export function feuilleSeFerme(tire: number, vitesse: number, hauteur: number): boolean {
  if (vitesse < -0.2) return false; // le doigt remontait
  return tire > Math.min(130, hauteur * 0.35) || (vitesse > 0.5 && tire > 16);
}

/** Vers où part le doigt ? « bas » : la feuille suit ; « autre » : on défile ou on glisse une ligne. */
export function sensDuDoigt(dx: number, dy: number): "bas" | "autre" | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < DEPART_PX) return null;
  return dy > Math.abs(dx) * 1.2 ? "bas" : "autre";
}

const place = (y: number) => `translate3d(0, ${y}px, 0)`;

/** Ce qui défile sous le doigt. `null` : la feuille ne doit pas bouger (contenu descendu, dessin, texte à choisir). */
function zonesSous(cible: Element, panneau: HTMLElement): HTMLElement[] | null {
  if (cible.closest("[data-poignee]")) return [];
  if (cible.closest("textarea, canvas, input[type=range], [contenteditable=true]")) return null;
  const zones: HTMLElement[] = [];
  for (let el: Element | null = cible; el && el !== panneau; el = el.parentElement) {
    if (!(el instanceof HTMLElement)) continue;
    const s = getComputedStyle(el);
    if (s.touchAction === "none") return null; // une signature qu'on déplace
    if (el.scrollHeight <= el.clientHeight + 1 || !/auto|scroll/.test(s.overflowY)) continue;
    if (el.scrollTop > 0) return null;
    zones.push(el);
  }
  return zones;
}

/**
 * `racine` : le calque entier ; `panneau` : ce qui bouge ; `fond` : le voile sombre. `bas` : de combien le panneau
 * descend pour sortir de l'écran.
 */
export function useFeuille({ racine, panneau, fond, onClose, immobile, bas = "100%" }: {
  racine: RefObject<HTMLElement | null>;
  panneau: RefObject<HTMLElement | null>;
  fond: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** « Réduire les animations » : tout apparaît et disparaît d'un coup. */
  immobile: boolean;
  bas?: string;
}): void {
  const fermer = useRef(onClose);
  useEffect(() => {
    fermer.current = onClose;
  });

  useLayoutEffect(() => {
    const r = racine.current;
    const p = panneau.current;
    const f = fond.current;
    if (!r || !p || !f || immobile) return;
    const debut = performance.now();
    p.animate([{ transform: `translate3d(0, ${bas}, 0)` }, { transform: place(0) }], { duration: ENTREE_MS, easing: COURBE });
    f.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
    // La feuille est retirée tout de suite, pour que l'action parte dans le geste (iOS bloque sinon l'ouverture
    // d'un onglet). C'est son image qui redescend.
    return () => {
      if (r.hidden || document.hidden || performance.now() - debut < 80) return;
      const rang = getComputedStyle(r).zIndex;
      const depart = getComputedStyle(p).transform;
      const voile = getComputedStyle(f).opacity;
      const { el, defile } = copier(r);
      el.removeAttribute("role");
      el.removeAttribute("aria-modal");
      el.style.cssText = `z-index:${rang};pointer-events:none`;
      document.body.appendChild(el);
      for (const [e, haut, gauche] of defile) { e.scrollTop = haut; e.scrollLeft = gauche; }
      const image = el.querySelector<HTMLElement>("[data-panneau]");
      const ombre = el.querySelector<HTMLElement>("[data-fond]");
      const sortie = image?.animate([{ transform: depart }, { transform: `translate3d(0, ${bas}, 0)` }], { duration: SORTIE_MS, easing: COURBE, fill: "forwards" });
      ombre?.animate([{ opacity: voile }, { opacity: 0 }], { duration: SORTIE_MS, easing: "ease-out", fill: "forwards" });
      if (sortie) sortie.onfinish = sortie.oncancel = () => el.remove();
      window.setTimeout(() => el.remove(), sortie ? SORTIE_MS + 400 : 0);
    };
  }, [racine, panneau, fond, immobile, bas]);

  useEffect(() => {
    const p = panneau.current;
    const f = fond.current;
    if (!p || !f) return;
    let g: { x: number; y: number; tire: number; actif: boolean; dernier: number; t: number; v: number } | null = null;

    // Tout en haut, le contenu ne rebondit pas : c'est la feuille entière qui descend. Ailleurs, il rebondit.
    const regler = (el: HTMLElement) => { el.style.overscrollBehaviorY = el.scrollTop > 0 ? "" : "none"; };
    for (const el of p.children) if (el instanceof HTMLElement && !el.hasAttribute("aria-hidden")) regler(el);
    const onScroll = (e: Event) => { if (e.target instanceof HTMLElement && p.contains(e.target)) regler(e.target); };

    const poser = (y: number) => {
      p.style.transform = y ? place(y) : "";
      f.style.opacity = y ? String(Math.max(0, 1 - y / (p.offsetHeight || 1))) : "";
    };
    const remonter = (y: number) => {
      const voile = f.style.opacity || "1";
      poser(0);
      if (immobile) return;
      p.animate([{ transform: place(y) }, { transform: place(0) }], { duration: ENTREE_MS, easing: COURBE });
      f.animate([{ opacity: voile }, { opacity: 1 }], { duration: ENTREE_MS, easing: COURBE });
    };

    const onStart = (e: TouchEvent) => {
      g = null;
      const d = e.touches[0];
      if (e.touches.length !== 1 || !(e.target instanceof Element)) return;
      const zones = zonesSous(e.target, p);
      if (!zones) return;
      zones.forEach(regler);
      g = { x: d.clientX, y: d.clientY, tire: 0, actif: false, dernier: d.clientY, t: e.timeStamp, v: 0 };
    };
    const suivre = (d: Touch, instant: number) => {
      if (!g) return;
      if (!g.actif) {
        const sens = sensDuDoigt(d.clientX - g.x, d.clientY - g.y);
        if (!sens) return;
        if (sens === "autre") { g = null; return; }
        g.actif = true;
        // Elle part à l'endroit où le geste s'est décidé, sans sursaut. Jamais de la position du doigt : quand le
        // téléphone est occupé, iOS regroupe les mouvements, et tout le chemin déjà fait serait perdu.
        g.y += DEPART_PX;
      }
      const dt = instant - g.t;
      if (dt > 0) g.v = g.v * 0.4 + ((d.clientY - g.dernier) / dt) * 0.6;
      g.dernier = d.clientY;
      g.t = instant;
      g.tire = Math.max(0, d.clientY - g.y);
      poser(g.tire);
    };
    const onMove = (e: TouchEvent) => { if (e.touches[0]) suivre(e.touches[0], e.timeStamp); };
    const onEnd = (e: TouchEvent) => {
      // Un geste très court peut n'avoir envoyé aucun mouvement : le doigt levé dit où il est arrivé.
      const leve = e.changedTouches[0];
      if (g && leve && e.type === "touchend" && Math.abs(leve.clientY - g.dernier) > 1) suivre(leve, e.timeStamp);
      const fini = g;
      g = null;
      if (!fini?.actif) return;
      const arrete = e.timeStamp - fini.t > 90; // le doigt s'est arrêté avant de lâcher
      if (e.type === "touchcancel" || !feuilleSeFerme(fini.tire, arrete ? 0 : fini.v, p.offsetHeight)) { remonter(fini.tire); return; }
      fermer.current();
      // « Quitter sans enregistrer ? » : la feuille est restée, elle reprend sa place.
      window.setTimeout(() => { if (p.isConnected && !g) remonter(fini.tire); }, 60);
    };
    const o = { passive: true } as const;
    p.addEventListener("touchstart", onStart, o);
    p.addEventListener("touchmove", onMove, o);
    p.addEventListener("touchend", onEnd, o);
    p.addEventListener("touchcancel", onEnd, o);
    p.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      p.removeEventListener("touchstart", onStart);
      p.removeEventListener("touchmove", onMove);
      p.removeEventListener("touchend", onEnd);
      p.removeEventListener("touchcancel", onEnd);
      p.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [panneau, fond, immobile]);
}
