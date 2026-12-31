/**
 * Est-ce que ça défile en ce moment ? Un doigt posé, ou la page encore sur son élan. Ce qui peut attendre (préparer
 * une page d'avance, relire la base) attend la fin : redessiner une page sous un défilement laissait des blancs et des
 * à-coups (Marc, 31 déc. 2026 : « quand je glisse, l'application n'est pas fluide »).
 */
const ELAN_MS = 500;
let doigt = false;
let dernier = -Infinity;
let suivi = false;

/** À appeler une fois dans l'app : pose l'écoute (passive, elle ne retient jamais le doigt). */
export function suivreDefilement(): void {
  if (suivi || typeof document === "undefined") return;
  suivi = true;
  const o = { passive: true, capture: true } as const;
  document.addEventListener("scroll", () => { dernier = performance.now(); }, o);
  for (const s of ["touchstart", "touchend", "touchcancel"] as const) {
    document.addEventListener(s, (e) => { doigt = e.touches.length > 0; }, o);
  }
}

export function enDefilement(maintenant = performance.now()): boolean {
  return doigt || maintenant - dernier < ELAN_MS;
}

/** Lance `f` tout de suite, ou dès que ça ne défile plus (au plus `max` ms plus tard). */
export function apresDefilement(f: () => void, max = 4000): void {
  const debut = performance.now();
  const essai = () => {
    if (enDefilement() && performance.now() - debut < max) setTimeout(essai, 150);
    else f();
  };
  essai();
}
