/**
 * Ce qu'on touche répond comme dans une liste d'Apple : grisé ou resserré après 80 ms d'appui, et plus rien dès que
 * le doigt fait défiler. `:active` de CSS restait allumé pendant tout le glissement : la ligne pâlissait sous le
 * doigt, on croyait à un défaut (Marc, 31 déc. 2026). iOS annule le toucher (`pointercancel`) dès que la page part.
 * Le style se pose sur `[data-appui]` ; en Tailwind, `active:` le suit tout seul sur téléphone (`index.css`).
 */
const TOUCHABLE = 'button, a, summary, [role="button"], [role="tab"], [role="radio"]';
const ATTENTE_MS = 80;
const ECLAIR_MS = 110;
const BOUGE_PX = 10;
let pose = false;

export function installerAppui(): void {
  if (pose || typeof document === "undefined") return;
  pose = true;
  let cible: Element | null = null;
  let minuteur = 0;
  let x = 0;
  let y = 0;
  const lacher = () => {
    window.clearTimeout(minuteur);
    cible?.removeAttribute("data-appui");
    cible = null;
  };
  const o = { passive: true, capture: true } as const;
  document.addEventListener("pointerdown", (e) => {
    lacher();
    const el = e.target instanceof Element ? e.target.closest(TOUCHABLE) : null;
    if (!el || !e.isPrimary || el.matches(":disabled")) return;
    cible = el;
    x = e.clientX;
    y = e.clientY;
    minuteur = window.setTimeout(() => el.setAttribute("data-appui", ""), ATTENTE_MS);
  }, o);
  document.addEventListener("pointermove", (e) => {
    if (cible && Math.hypot(e.clientX - x, e.clientY - y) > BOUGE_PX) lacher();
  }, o);
  // Un toucher bref répond quand même, le temps d'un éclair.
  document.addEventListener("pointerup", () => {
    const el = cible;
    if (!el) return;
    window.clearTimeout(minuteur);
    el.setAttribute("data-appui", "");
    minuteur = window.setTimeout(lacher, ECLAIR_MS);
  }, o);
  document.addEventListener("pointercancel", lacher, o);
}
