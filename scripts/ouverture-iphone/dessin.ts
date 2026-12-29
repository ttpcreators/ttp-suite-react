/**
 * Le dessin de l'animation d'ouverture de l'app iPhone. Il ne tourne plus dans l'app : `rendu.mjs`
 * en fait les deux films joués par iOS (`ios/App/App/ouverture-*.mp4`, `TTPOuverture.swift`).
 */
import { BORDEAUX, SIGNATURE, imageA, type Mesures } from "./trace";

const NS = "http://www.w3.org/2000/svg";

function noeud(parent: Element, nom: string, attrs: Record<string, string> = {}): SVGElement {
  const n = document.createElementNS(NS, nom);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  parent.appendChild(n);
  return n;
}

const POLICE = { "font-family": "system-ui", "font-size": "1000", "font-weight": String(SIGNATURE.graisse) };

/** Une lettre par nœud, à la place qu'elle a dans la ligne entière (le Mac fournit la police). */
function mesurer(svg: Element): Mesures {
  const ligne = noeud(svg, "text", { ...POLICE, "letter-spacing": String(1000 * SIGNATURE.espacement) }) as SVGTextElement;
  ligne.textContent = SIGNATURE.texte;
  const x = [...SIGNATURE.texte].map((_, i) => ligne.getStartPositionOfChar(i).x);
  const largeur = ligne.getEndPositionOfChar(x.length - 1).x;
  ligne.remove();
  return { x, largeur, xh: 526 };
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
  const nom = mesurer(svg);
  const lettres = [...SIGNATURE.texte].map((c) => {
    const n = noeud(dessus, "text", { ...POLICE, fill: "#ffffff" });
    n.textContent = c;
    return n;
  });

  return (f) => {
    const im = imageA(f, W, H, nuit, nom);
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
