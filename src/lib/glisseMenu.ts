import { useEffect, useRef, type RefObject } from "react";
import { dragDirection, EDGE_PX, type Pt } from "./edgeSwipe";
import { glissePossible } from "./glisser";
import { haptic } from "./haptics";
import { pageOuverteIci } from "./useEdgeSwipeBack";

/**
 * Glisser vers la gauche ouvre la page Menu, glisser vers la droite la referme (Marc, 31 déc. 2026). Elle arrive
 * de la droite, du côté où le doigt l'appelle.
 *
 * Le geste laisse la main à tout ce qui se glisse déjà : une ligne de liste (supprimer), une rangée qui défile de
 * côté, une courbe, un champ. Le bord gauche reste au retour d'iOS (`useEdgeSwipeBack`). Écoute passive : la page
 * défile sans attendre l'app.
 */

/** Le doigt a glissé d'au moins PAS_PX, nettement plus de côté que de haut en bas. */
export const PAS_PX = 56;

/** « gauche » ou « droite » quand le geste est sûr, sinon null. */
export function sensDuGlisse(debut: Pt, ici: Pt): "gauche" | "droite" | null {
  const dx = ici.x - debut.x;
  if (Math.abs(dx) < PAS_PX || Math.abs(ici.y - debut.y) > Math.abs(dx) * 0.6) return null;
  return dx < 0 ? "gauche" : "droite";
}

/** Un élément sous le doigt qui se glisse déjà, ou qui se sélectionne. */
function occupe(cible: Element, racine: Element): boolean {
  const ligne = cible.closest("[data-glisse]"); // une ligne à glisser (`glisser.ts` marque aussi la page qui bouge)
  if (ligne && ligne !== racine && racine.contains(ligne)) return true;
  if (cible.closest('[role="dialog"], [role="slider"], input, textarea, select, [contenteditable="true"], iframe, video')) return true;
  for (let e: Element | null = cible; e && e !== racine; e = e.parentElement) {
    const s = getComputedStyle(e);
    if (s.touchAction !== "auto" && s.touchAction !== "manipulation") return true;
    if (e.scrollWidth > e.clientWidth + 1 && (s.overflowX === "auto" || s.overflowX === "scroll")) return true;
  }
  return false;
}

export function useGlisseMenu(ref: RefObject<HTMLElement | null>, vers: { gauche?: () => void; droite?: () => void } | null) {
  const actions = useRef(vers);
  useEffect(() => { actions.current = vers; });
  const actif = !!vers;
  useEffect(() => {
    if (!actif) return;
    let debut: Pt | null = null;
    let sur = false;
    const pose = (e: TouchEvent) => {
      const p = e.touches[0];
      sur = false;
      const page = ref.current; // lue au moment du geste : la page peut arriver après ce branchement
      debut = page && e.target instanceof Element && page.contains(e.target) && e.touches.length === 1 && p.clientX > EDGE_PX && glissePossible() && !occupe(e.target, page) ? { x: p.clientX, y: p.clientY } : null;
    };
    const bouge = (e: TouchEvent) => {
      const p = e.touches[0];
      if (!debut || !p) return;
      if (e.touches.length > 1) { debut = null; return; }
      const ici = { x: p.clientX, y: p.clientY };
      if (!sur) {
        const allure = dragDirection(debut, { x: debut.x + Math.abs(ici.x - debut.x), y: ici.y }); // la règle du retour ne connaît que la droite
        if (allure === "pending") return;
        if (allure === "vertical") { debut = null; return; } // un défilement : il va jusqu'au bout sans nous
        sur = true;
      }
      const sens = sensDuGlisse(debut, ici);
      const faire = sens && actions.current?.[sens];
      if (!faire) return;
      // Une fiche ou un mail ouvert : on revient d'abord à sa liste, le Menu ne passe pas par-dessus.
      if (sens === "gauche" && e.target instanceof Node && pageOuverteIci(e.target)) { debut = null; return; }
      debut = null;
      haptic("nav");
      faire();
    };
    const leve = () => { debut = null; };
    document.addEventListener("touchstart", pose, { passive: true });
    document.addEventListener("touchmove", bouge, { passive: true });
    document.addEventListener("touchend", leve, { passive: true });
    document.addEventListener("touchcancel", leve, { passive: true });
    return () => {
      document.removeEventListener("touchstart", pose);
      document.removeEventListener("touchmove", bouge);
      document.removeEventListener("touchend", leve);
      document.removeEventListener("touchcancel", leve);
    };
  }, [ref, actif]);
}
