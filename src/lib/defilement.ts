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

/** `repos` : le calme à attendre après le dernier mouvement ; plus long pour un gros travail. */
export function enDefilement(maintenant = performance.now(), repos = ELAN_MS): boolean {
  return doigt || maintenant - dernier < repos;
}

/** La page a-t-elle bougé depuis cet instant ? */
export function aDefileDepuis(depuis: number): boolean {
  return dernier > depuis;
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

/** Ce que la mise à jour automatique relit revient d'un coup, une demi-seconde après : pas sous le doigt non plus. */
const RAPPEL_MS = 2000;
let rappel = -Infinity;
export function marquerRappel(): void {
  rappel = performance.now();
}
/** Attend la fin du geste pour une lecture partie avec la mise à jour automatique (`depart`) ; rien pour les autres. */
export function finDuGeste(depart: number, max = 3000): Promise<void> | null {
  if (depart < rappel || depart - rappel > RAPPEL_MS || !enDefilement()) return null;
  return new Promise((ok) => apresDefilement(ok, max));
}

/** Le conteneur qui défile autour d'un élément. */
export function zoneQuiDefile(el: Element): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.hasAttribute("data-defile") || /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  }
  return null;
}

/**
 * Remet une zone à sa place. Une page qui finit de charger est d'abord trop courte : on reprend tant qu'elle grandit,
 * une seconde et demie au plus, et jamais après un geste de la personne. Rend de quoi arrêter.
 */
export function rendrePlace(zone: HTMLElement, y: number): () => void {
  zone.scrollTop = y;
  let vu = zone.scrollTop;
  if (!y || Math.abs(vu - y) < 2) return () => {};
  let reste = 15;
  const t = setInterval(() => {
    if (zone.scrollTop !== vu || --reste < 0) return clearInterval(t);
    zone.scrollTop = y;
    vu = zone.scrollTop;
    if (Math.abs(vu - y) < 2) clearInterval(t);
  }, 100);
  return () => clearInterval(t);
}
