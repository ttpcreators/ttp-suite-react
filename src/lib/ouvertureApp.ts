/**
 * Joue l'animation d'ouverture dans l'app iPhone (jamais chargé par le site). index.html a déjà
 * posé `#ouverture-app`, un fond uni identique à l'écran de lancement iOS ; le dessin de chaque
 * image vient d'`ouvertureTrace.ts`. À la fin, le bordeaux s'efface sur l'app. Un appui la passe.
 */
import { barreEtatOuverture } from "./appNative";
import { BORDEAUX, LETTRES, OUVERTURE_DUREE, OUVERTURE_IPS, imageA } from "./ouvertureTrace";

const NS = "http://www.w3.org/2000/svg";

function noeud(parent: Element, nom: string, attrs: Record<string, string> = {}): SVGElement {
  const n = document.createElementNS(NS, nom);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  parent.appendChild(n);
  return n;
}

/** Prépare le dessin dans `hote` et rend la fonction qui affiche une image. */
export function preparerOuverture(hote: HTMLElement, W: number, H: number, nuit: boolean): (f: number) => void {
  const svg = noeud(hote, "svg", { viewBox: `0 0 ${W} ${H}`, width: String(W), height: String(H) });
  const decoupe = noeud(noeud(noeud(svg, "defs"), "clipPath", { id: "ouverture-flot" }), "path", { "clip-rule": "evenodd" });
  const encre = nuit ? "#ffffff" : BORDEAUX;

  const logo = (parent: Element, fill: string) => {
    const g = noeud(parent, "g", { fill });
    const o = noeud(g, "path", { "fill-rule": "evenodd" });
    const droite = noeud(g, "path");
    const gauche = noeud(g, "path", { transform: "scale(-1 1)" });
    return (vue: { transform: string; ovale: string } | null, signe: string) => {
      g.style.display = vue ? "" : "none";
      if (!vue) return;
      g.setAttribute("transform", vue.transform);
      o.setAttribute("d", vue.ovale);
      droite.setAttribute("d", signe);
      gauche.setAttribute("d", signe);
    };
  };
  const depart = logo(svg, encre);
  const flot = noeud(svg, "path", { fill: BORDEAUX, "fill-rule": "evenodd" });
  const dessus = noeud(svg, "g");
  const blanc = logo(dessus, "#ffffff");
  const lettres = LETTRES.map((d) => noeud(dessus, "path", { d, fill: "#ffffff" }));

  return (f) => {
    const im = imageA(f, W, H, nuit);
    if (im.plein) hote.style.background = BORDEAUX;
    depart(im.depart, im.signe);
    flot.style.display = im.flot ? "" : "none";
    if (im.flot) {
      for (const n of [flot, decoupe]) {
        n.setAttribute("transform", im.flot.transform);
        n.setAttribute("d", im.flot.d);
      }
    }
    // De nuit, le logo est déjà blanc : il reste au-dessus, sans découpe (sinon son bord rosit).
    if (im.flot && !nuit) dessus.setAttribute("clip-path", "url(#ouverture-flot)");
    else dessus.removeAttribute("clip-path");
    blanc(im.blanc, im.signe);
    im.lettres.forEach((l, i) => {
      lettres[i].style.opacity = String(l.opacite);
      if (l.opacite > 0) lettres[i].setAttribute("transform", l.transform);
    });
  };
}

export function jouerOuverture(): void {
  const hote = document.getElementById("ouverture-app");
  if (!hote) return;
  const nuit = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const dessiner = preparerOuverture(hote, window.innerWidth, window.innerHeight, nuit);
  dessiner(0); // sinon les tracés, pas encore placés, apparaissent un instant
  barreEtatOuverture(nuit);
  let fini = false;
  const finir = () => {
    if (fini) return;
    fini = true;
    barreEtatOuverture(null);
    hote.style.transition = "opacity 320ms cubic-bezier(0.16, 1, 0.3, 1)";
    hote.style.opacity = "0";
    hote.style.pointerEvents = "none";
    window.setTimeout(() => hote.remove(), 360);
  };
  hote.addEventListener("pointerdown", finir);

  let f = 0;
  let avant = 0;
  let clair = false;
  const image = (ms: number) => {
    if (fini) return;
    // Un gel pendant que l'app se charge met l'animation en pause : elle ne saute pas d'images.
    f += (Math.min(ms - avant, 34) / 1000) * OUVERTURE_IPS;
    avant = ms;
    // L'heure et la batterie passent en blanc quand le bordeaux arrive en haut de l'écran.
    if (!clair && f >= 101) {
      clair = true;
      barreEtatOuverture(true);
    }
    dessiner(Math.min(f, OUVERTURE_DUREE));
    if (f >= OUVERTURE_DUREE) finir();
    else requestAnimationFrame(image);
  };
  // Elle part une fois l'app chargée ET l'écran fluide depuis 0,3 s : les premières données figent
  // l'écran un instant, et l'anneau restait bloqué. 1,2 s d'attente au plus après le chargement.
  let guette = false;
  const guetter = () => {
    if (guette) return;
    guette = true;
    const debut = performance.now();
    let calmeDepuis = debut;
    const voir = (ms: number) => {
      if (fini) return;
      if (ms - avant > 40) calmeDepuis = ms;
      avant = ms;
      if (ms - calmeDepuis >= 300 || ms - debut >= 1200) requestAnimationFrame(image);
      else requestAnimationFrame(voir);
    };
    requestAnimationFrame(voir);
  };
  if (document.readyState === "complete") guetter();
  else window.addEventListener("load", guetter, { once: true });
  window.setTimeout(guetter, 1500);
}
