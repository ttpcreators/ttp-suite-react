/**
 * Alfred (`AlfredMark`) sert d'avatar à partir de 28 px de haut (`h-7` et plus dans son
 * `className`) ; en dessous, ou sans taille demandée, c'est une icône. Le thème Verre ne les
 * dessine pas pareil (voir le bloc VERRE de index.css).
 */
export function estAvatar(className?: string): boolean {
  const m = className?.match(/(?:^|\s)h-(\d+(?:\.\d+)?)(?=\s|$)/);
  return m ? Number(m[1]) >= 7 : false;
}
