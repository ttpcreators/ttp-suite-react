/**
 * Passer d'une page à l'autre comme dans une app iPhone (Marc, 31 déc. 2026 : « on a l'impression que c'est un
 * site ») : la page ouverte arrive de la droite et pousse l'ancienne, « ‹ » la renvoie d'où elle vient, et le doigt
 * parti du bord gauche laisse voir la page d'en dessous. Les onglets du bas changent d'un coup, comme chez Apple.
 *
 * L'ancienne page est recopiée telle qu'on la voit (rien de ce qui est caché ou hors de l'écran), la nouvelle
 * prend sa place, puis les deux bougent ensemble. Les View Transitions du navigateur ne conviennent pas : sur
 * iPhone, Safari met plus d'une demi-seconde à photographier l'écran, puis saute le mouvement (essayé le 31/12).
 */
import { flushSync } from "react-dom";

export type Sens = "avant" | "arriere" | "fondu";
type Copie = { el: HTMLElement; defile: [Element, number, number][] };

const DUREE = 320;
const COURBE = "cubic-bezier(0.32, 0.72, 0, 1)";
/** La page du dessous n'avance que d'un tiers, et reste un peu dans l'ombre. */
const RETRAIT = -0.3;

/** Les pages quittées par « avant », de la plus ancienne à la dernière : c'est ce qu'on voit sous le doigt. */
let pile: Copie[] = [];
let finir: (() => void) | null = null;

/** Le mouvement est-il possible ici ? (téléphone, animations permises, écran visible) */
export function glissePossible(): boolean {
  if (typeof document === "undefined" || document.hidden) return false;
  return document.documentElement.classList.contains("ios-ui")
    && window.innerWidth < 768
    && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Un onglet du bas a changé : les pages quittées avant ne sont plus « dessous ». */
export function oublierPages(): void {
  pile = [];
}

/** La page à l'écran : la zone qui défile, titre compris, dans le cadre de l'app. */
function pageAffichee(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".shell-panel > .overflow-y-auto:not([data-copie])");
}

/**
 * Où se posent les copies, le voile et l'ombre : une boîte sans forme (`display: contents`) qui reste dans le cadre.
 * Ajoutés à côté de la page, Safari refaisait le style de la page entière à chaque fois (règles `:last-child`).
 */
function plateau(cadre: Element): Element {
  const deja = cadre.querySelector(":scope > [data-plateau]");
  if (deja) return deja;
  const p = document.createElement("div");
  p.dataset.plateau = "";
  cadre.appendChild(p);
  return p;
}

/** Ce qui sépare les deux pages : le voile sur celle du dessous, l'ombre au bord de celle du dessus. */
function separer(cadre: Element, etage: number): { voile: HTMLElement; ombre: HTMLElement } {
  const voile = document.createElement("div");
  voile.dataset.voile = "";
  const ombre = document.createElement("div");
  ombre.dataset.ombre = "";
  voile.style.zIndex = ombre.style.zIndex = String(etage);
  plateau(cadre).append(voile, ombre);
  return { voile, ombre };
}

/** Recopie ce qu'on voit d'une page ou d'une feuille, avec ce qu'une copie simple oublie : défilements, champs, dessins. */
export function copier(page: HTMLElement): Copie {
  const bas = window.innerHeight + 40;
  const defile: Copie["defile"] = [];
  const copie = (n: Node, fond: number): Node | null => {
    if (!(n instanceof Element)) return n.cloneNode(false);
    if (n instanceof HTMLElement && n.hidden) return null;
    if (fond > 0 && fond < 9 && n instanceof HTMLElement) {
      const r = n.getBoundingClientRect();
      if (r.top > bas) return null;
      if (!r.width && !r.height && getComputedStyle(n).display === "none") return null;
      // Déjà passé au-dessus de l'écran : seule sa hauteur compte.
      if (r.bottom < -40 && n.childElementCount) {
        const place = n.cloneNode(false) as HTMLElement;
        place.style.cssText += `;box-sizing:border-box;height:${r.height}px;min-height:0;padding-block:0;visibility:hidden`;
        return place;
      }
    }
    if (n instanceof HTMLIFrameElement || n instanceof HTMLVideoElement) {
      const vide = document.createElement("div");
      vide.className = n.className;
      vide.style.cssText = `${n.style.cssText};width:${n.clientWidth}px;height:${n.clientHeight}px`;
      return vide;
    }
    const c = n.cloneNode(false) as Element;
    if (n.scrollTop || n.scrollLeft) defile.push([c, n.scrollTop, n.scrollLeft]);
    if (n instanceof HTMLCanvasElement) {
      try { (c as HTMLCanvasElement).getContext("2d")?.drawImage(n, 0, 0); } catch { /* dessin protégé : tant pis */ }
    } else if (n instanceof HTMLInputElement) (c as HTMLInputElement).value = n.type === "file" ? "" : n.value;
    else if (n instanceof HTMLImageElement) { (c as HTMLImageElement).decoding = "sync"; (c as HTMLImageElement).loading = "eager"; }
    if (n instanceof HTMLTextAreaElement) (c as HTMLTextAreaElement).value = n.value;
    else for (const e of n.childNodes) { const x = copie(e, fond + 1); if (x) c.appendChild(x); }
    return c;
  };
  const el = copie(page, 0) as HTMLElement;
  el.dataset.copie = "";
  if (document.documentElement.hasAttribute("data-mail-ouvert")) el.dataset.mailOuvert = ""; // un mail ouvert n'a pas de titre
  el.setAttribute("aria-hidden", "true");
  el.inert = true;
  el.style.cssText = "";
  return { el, defile };
}

/** Pose une copie dans le cadre, sous la page ou par-dessus, là où elle avait été laissée. */
function poser(cadre: Element, c: Copie, etage: number) {
  c.el.style.zIndex = String(etage);
  plateau(cadre).appendChild(c.el);
  for (const [e, haut, gauche] of c.defile) { e.scrollTop = haut; e.scrollLeft = gauche; }
}

const decale = (x: number) => `translate3d(${x}px, 0, 0)`;

/** Fond opaque derrière une page qui passe sur une autre ; dans Verre, la photo reste et l'ancienne s'efface. */
const fondDe = (cadre: Element) => (document.documentElement.dataset.theme === "verre" ? "" : getComputedStyle(cadre).backgroundColor);

/**
 * Change de page avec le mouvement demandé. `changer` fait les `setState`. `depart` : la page suivait déjà le doigt,
 * elle repart de là.
 */
export function glisser(sens: Sens | null, changer: () => void, depart = 0): void {
  finir?.(); // un second toucher n'attend pas la fin du premier
  const page = sens && glissePossible() ? pageAffichee() : null;
  const cadre = page?.parentElement;
  if (!sens || !page || !cadre) return changer();
  if (sens === "fondu") {
    flushSync(changer);
    pageAffichee()?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
    return;
  }
  // Lus avant de changer la page : après, chaque lecture obligerait le téléphone à tout recalculer.
  const largeur = cadre.clientWidth;
  const fond = fondDe(cadre);
  const ancienne = copier(page);
  const suivi = new MutationObserver(() => {});
  suivi.observe(cadre, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class"] });
  flushSync(changer);
  const change = suivi.takeRecords().length > 0;
  suivi.disconnect();
  // Rien n'a changé (une question « Quitter sans enregistrer ? ») : pas de faux mouvement.
  const nouvelle = change ? pageAffichee() : null;
  if (!nouvelle || nouvelle.parentElement !== cadre) return;
  const avant = sens === "avant";
  if (avant) pile = [...pile.slice(-3), ancienne];
  else pile = pile.slice(0, -1);
  poser(cadre, ancienne, avant ? 0 : 3);
  const dessus = avant ? nouvelle : ancienne.el;
  const dessous = avant ? ancienne.el : nouvelle;
  const { voile, ombre } = separer(cadre, avant ? 1 : 2);
  nouvelle.dataset.glisse = "";
  dessus.style.background = fond;
  const reglage: KeyframeAnimationOptions = { duration: avant ? DUREE : Math.max(220, DUREE * (1 - depart / largeur)), easing: COURBE, fill: "both" };
  const part = depart / largeur;
  const loin = decale(largeur + 30);
  const mouvements = avant
    ? [
        ...[dessus, ombre].map((e) => e.animate([{ transform: loin }, { transform: decale(0) }], reglage)),
        dessous.animate([{ transform: decale(0), opacity: 1 }, ...(fond ? [] : [{ opacity: 0, offset: 0.45 }]), { transform: decale(largeur * RETRAIT), opacity: fond ? 1 : 0 }], reglage),
        voile.animate([{ opacity: 0 }, { opacity: fond ? 1 : 0 }], reglage),
      ]
    : [
        ...[dessus, ombre].map((e) => e.animate([{ transform: decale(depart) }, { transform: loin }], reglage)),
        dessous.animate([{ transform: decale(largeur * RETRAIT * (1 - part)), opacity: fond ? 1 : 0 }, { transform: decale(0), opacity: 1 }], reglage),
        voile.animate([{ opacity: fond ? 1 - part : 0 }, { opacity: 0 }], reglage),
      ];
  const fin = () => {
    if (finir !== fin) return;
    finir = null;
    for (const m of mouvements) m.cancel();
    ancienne.el.remove();
    voile.remove();
    ombre.remove();
    delete nouvelle.dataset.glisse;
    nouvelle.style.background = "";
  };
  finir = fin;
  mouvements[0].onfinish = fin;
  // La nouvelle page se dessine d'abord, hors de l'écran ; elle part à l'image suivante, sans saut.
  for (const m of mouvements) m.pause();
  requestAnimationFrame(() => requestAnimationFrame(() => { if (finir === fin) for (const m of mouvements) m.play(); }));
  // Écran éteint ou app quittée en plein mouvement : l'animation ne finit jamais toute seule.
  window.setTimeout(fin, DUREE + 600);
}

/** Le doigt tire la page depuis le bord gauche : la page d'en dessous se découvre. Rend de quoi la faire suivre. */
export function pageDessous(): { page: HTMLElement; suivre: (dx: number, anime?: boolean) => void; retirer: () => void } | null {
  finir?.();
  const page = glissePossible() ? pageAffichee() : null;
  const cadre = page?.parentElement;
  if (!page || !cadre) return null;
  const largeur = cadre.clientWidth;
  const fond = fondDe(cadre);
  const copie = pile.at(-1);
  if (copie) poser(cadre, copie, 0);
  const { voile, ombre } = separer(cadre, 1);
  page.dataset.glisse = "";
  page.style.background = fond;
  return {
    page,
    suivre: (dx, anime = false) => {
      const part = Math.min(1, dx / largeur);
      for (const e of [page, ombre, voile, copie?.el]) if (e) e.style.transition = anime ? `transform 260ms ${COURBE}, opacity 260ms ${COURBE}` : "none";
      page.style.transform = ombre.style.transform = decale(dx);
      voile.style.opacity = fond ? String(1 - part) : "0";
      if (copie) {
        copie.el.style.transform = decale(largeur * RETRAIT * (1 - part));
        copie.el.style.opacity = fond ? "1" : String(part);
      }
    },
    retirer: () => {
      voile.remove();
      ombre.remove();
      if (copie) { copie.el.remove(); copie.el.style.cssText = ""; }
      delete page.dataset.glisse;
      page.style.transition = page.style.transform = page.style.background = "";
    },
  };
}
