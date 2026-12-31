import { memo, startTransition, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { nbPaquets, paquetsADessiner, paquetsEntre, PAQUET, place, SEUIL, type Etendue } from "@/lib/fenetreListe";

/** Ce qu'une liste savait quand on l'a quittée : elle se rouvre au même endroit, à la même hauteur. */
type Souvenir = { mesures: (number | undefined)[]; ligne: number; etendue: Etendue; largeur: number };
const souvenirs = new Map<string, Souvenir>();

/** Le conteneur qui défile autour d'un élément. */
function zoneQuiDefile(el: Element): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.hasAttribute("data-defile") || /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  }
  return null;
}

/** Quelques lignes de suite. Déjà dessinées, elles ne le sont pas une seconde fois quand d'autres arrivent. */
const Paquet = memo(function Paquet<T>({ k, lignes, rendre, fin, className }: {
  k: number; lignes: readonly T[]; rendre: (ligne: T, i: number) => ReactNode; fin: boolean; className?: string;
}) {
  return (
    <div role="presentation" data-paquet="" data-fin={fin ? "" : undefined} className={className}>
      {lignes.slice(k * PAQUET, (k + 1) * PAQUET).map((l, i) => rendre(l, k * PAQUET + i))}
    </div>
  );
}) as <T>(p: { k: number; lignes: readonly T[]; rendre: (ligne: T, i: number) => ReactNode; fin: boolean; className?: string }) => ReactNode;

/**
 * Les lignes d'une longue liste (Marc, 31 déc. 2026 : « que l'app soit fluide pour tout le monde »). Seules celles
 * qu'on voit, et un écran de chaque côté, sont dessinées : avec 2 800 contacts, la page mettait trois
 * secondes à s'ouvrir et alourdissait toutes les autres. Une liste courte est dessinée en entier.
 *
 * Se pose DANS la carte de la liste, à la place de `lignes.map(rendre)` : `rendre` donne un seul élément par ligne,
 * avec sa `key`, l'un sous l'autre (pas de grille à plusieurs colonnes).
 *
 * Les lignes sont rangées par paquets, chacun dans sa boîte (`data-paquet`, index.css) : un paquet qui arrive sous le
 * doigt ne fait pas recalculer les lignes déjà là (avant : 1 100 éléments, une saccade à chaque paquet).
 */
export function ListeLongue<T>({ id, lignes, rendre, ligne = 64, balise: Balise = "li", paquet }: {
  /** Nom de la liste, propre à la page : c'est lui qui rend sa place à la liste quand on y revient. */
  id: string;
  lignes: readonly T[];
  rendre: (ligne: T, i: number) => ReactNode;
  /** Hauteur habituelle d'une ligne, avant de les avoir mesurées. */
  ligne?: number;
  /** Élément des espaces vides : « li » dans une liste, « div » ailleurs. */
  balise?: "li" | "div";
  /** Classes d'un paquet : celles qui espacent les lignes de la liste (`flex flex-col gap-0.5`, filet entre deux lignes). */
  paquet?: string;
}) {
  const n = lignes.length;
  const longue = n > SEUIL;
  const memoire = useRef<Souvenir | null>(null);
  memoire.current ??= souvenirs.get(id) ?? { mesures: [], ligne, etendue: [0, 3], largeur: 0 };
  const m = memoire.current;
  const [etendue, setEtendue] = useState<Etendue>(m.etendue);
  const bas = useRef<HTMLElement | null>(null);
  /** Ce qui est vraiment à l'écran : une réserve demandée (`m.etendue`) peut être encore en train de se dessiner. */
  const dessine = useRef<Etendue>(m.etendue);
  const attend = useRef(false);
  // La liste a pu raccourcir (recherche, filtre) : on reste dans ses bornes.
  const total = nbPaquets(n);
  const debut = Math.min(etendue[0], Math.max(0, total - 2));
  const fin = Math.min(total, Math.max(etendue[1], debut + 2));

  // Hauteur réelle de chaque paquet dessiné, lue une fois la page posée.
  useLayoutEffect(() => {
    dessine.current = [debut, fin];
    attend.current = etendue !== m.etendue;
    const boite = longue ? bas.current?.parentElement : null;
    if (!boite || !boite.clientWidth) return;
    souvenirs.set(id, m);
    if (m.largeur !== boite.clientWidth) { m.mesures = []; m.largeur = boite.clientWidth; }
    const vide = bas.current!;
    // Les paquets finissent juste avant l'espace du bas : la carte peut avoir un titre au-dessus d'eux.
    const decalage = Array.prototype.indexOf.call(boite.children, vide) - (fin - debut);
    // Au demi-pixel près (`offsetTop` arrondit) : un paquet qui sort de l'écran ne fait rien bouger.
    const haut = (k: number) => ((k < fin && boite.children[decalage + k - debut]) || vide).getBoundingClientRect().top;
    let y = haut(debut);
    for (let k = debut; k < fin; k += 1) {
      const suite = haut(k + 1);
      m.mesures[k] = suite - y;
      y = suite;
    }
    if (fin - debut > 1) m.ligne = place(debut, fin - 1, n, m.mesures, m.ligne) / ((fin - 1 - debut) * PAQUET);
  });

  useLayoutEffect(() => {
    const boite = longue ? bas.current?.parentElement : null;
    const zone = boite && zoneQuiDefile(boite);
    if (!boite) return;
    boite.dataset.longue = ""; // thème Verre : pas de flou sur une carte de plusieurs écrans (index.css)
    let suite = 0;
    /** `pose` : la page s'ouvre ou change de taille, on n'agit que s'il y a un trou à l'écran. */
    const suivre = (pose: boolean, direct = true) => {
      cancelAnimationFrame(suite);
      if (!boite.clientWidth) return; // page gardée ouverte, cachée
      const cadre = zone ? zone.getBoundingClientRect() : { top: 0, height: window.innerHeight };
      const y = cadre.top - boite.getBoundingClientRect().top;
      const vus = paquetsEntre(y, y + cadre.height, n, m.mesures, m.ligne);
      const trou = vus[0] < dessine.current[0] || vus[1] > dessine.current[1];
      if (trou) {
        m.etendue = vus;
        // Un trou se comble dans l'image même : jamais de blanc, même après un saut.
        if (direct) flushSync(() => setEtendue(vus));
        else setEtendue(vus);
      } else {
        if (pose) return;
        if (!attend.current) { // un seul paquet en route à la fois
          const voulu = paquetsADessiner(y, y + cadre.height, m.etendue, n, m.mesures, m.ligne);
          if (voulu[0] === m.etendue[0] && voulu[1] === m.etendue[1]) return;
          m.etendue = voulu;
          attend.current = true;
          // Par petites tranches, entre deux images : le doigt passe toujours avant la réserve.
          startTransition(() => setEtendue(voulu));
        }
      }
      // La réserve se remplit un paquet après l'autre, jusqu'à être pleine.
      if (!pose) suite = requestAnimationFrame(() => suivre(false));
    };
    suivre(true, false);
    const cible: HTMLElement | Window = zone ?? window;
    // Une lecture par image, après que la barre du titre a fini de changer : sinon tout se recalcule deux fois.
    const defile = () => { cancelAnimationFrame(suite); suite = requestAnimationFrame(() => suivre(false)); };
    cible.addEventListener("scroll", defile, { passive: true });
    const taille = new ResizeObserver(() => suivre(true));
    taille.observe(boite);
    // La réserve sous l'écran se dessine une fois la page arrivée, pas pendant qu'elle glisse.
    const reserve = window.setTimeout(defile, 700);
    return () => { cancelAnimationFrame(suite); delete boite.dataset.longue; cible.removeEventListener("scroll", defile); taille.disconnect(); window.clearTimeout(reserve); };
  }, [longue, m, n]);

  if (!longue) return <>{lignes.map(rendre)}</>;
  const avant = place(0, debut, n, m.mesures, m.ligne);
  const apres = place(fin, total, n, m.mesures, m.ligne);
  return (
    <>
      {debut > 0 && <Balise key="avant" aria-hidden data-vide="" style={{ height: avant }} />}
      {Array.from({ length: fin - debut }, (_, i) => debut + i).map((k) => (
        <Paquet key={`paquet ${k}`} k={k} lignes={lignes} rendre={rendre} fin={k === total - 1} className={paquet} />
      ))}
      <Balise key="apres" ref={(e: HTMLElement | null) => { bas.current = e; }} aria-hidden data-vide="" style={{ height: apres }} />
    </>
  );
}
