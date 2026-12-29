/**
 * Ce qui ne se sépare jamais à la ligne : « 1 500 € », « 38 % », « Prêt ? », « Produit offert »,
 * « 28 déc. », « 5 jours ». L'espace devient insécable, sinon un signe se retrouve seul au début
 * de la ligne suivante (Marc, 29 déc. 2026). Le texte garde la même longueur.
 */
const N = "\u00a0";
const MOIS = "janv|févr|mars|avr|mai|juin|juil|août|sept|oct|nov|déc|janvier|février|avril|juillet|septembre|octobre|novembre|décembre|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|January|February|March|April|June|July|August|September|October|November|December";
const UNITES = "j|h|s|min|mois|jours?|ans?|semaines?|days?|months?|weeks?|years?|Mo|Ko|Go|MB|KB|k|M|HT|TTC";

const AVANT_SIGNE = / (?=[€%»?!:;·])/g;
const APRES_GUILLEMET = /« /g;
const MILLIERS = /(\d) (?=\d{3}(?!\d))/g;
const DATE = new RegExp(`(\\d|1er) (?=(?:${MOIS})(?![\\p{L}]))`, "gu");
const MESURE = new RegExp(`(\\d) (?=(?:${UNITES})(?![\\p{L}]))`, "gu");
const TAXE = /€ (?=(?:HT|TTC)\b)/g;

export function insecables(texte: string): string {
  if (!texte.includes(" ")) return texte;
  return texte
    .replace(TAXE, `€${N}`)
    .replace(AVANT_SIGNE, N)
    .replace(APRES_GUILLEMET, `«${N}`)
    .replace(MILLIERS, `$1${N}`)
    .replace(DATE, `$1${N}`)
    .replace(MESURE, `$1${N}`);
}

/** Un texte qu'on écrit ou qu'on recopie tel quel : on n'y touche pas. */
const INTOUCHABLE = "script,style,textarea,pre,code,[contenteditable]:not([contenteditable=false])";

function poser(n: Node): void {
  if (n.nodeType === Node.TEXT_NODE) {
    const avant = n.nodeValue ?? "";
    const apres = insecables(avant);
    if (apres !== avant && !n.parentElement?.closest(INTOUCHABLE)) n.nodeValue = apres;
    return;
  }
  if (n.nodeType !== Node.ELEMENT_NODE || (n as Element).closest(INTOUCHABLE)) return;
  const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
  for (let t = w.nextNode(); t; t = w.nextNode()) poser(t);
}

/**
 * Vaut pour toute l'app, textes de la base compris : chaque texte affiché passe ici avant d'être
 * dessiné. React compare ses propres valeurs, jamais celles de la page : il n'en voit rien.
 */
export function poserInsecables(racine: HTMLElement = document.body): void {
  poser(racine);
  new MutationObserver((l) => {
    for (const m of l) {
      if (m.type === "characterData") poser(m.target);
      else m.addedNodes.forEach(poser);
    }
  }).observe(racine, { subtree: true, childList: true, characterData: true });
}
