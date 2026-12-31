/**
 * L'en-tête d'une page de téléphone s'efface quand on descend et revient dès qu'on remonte, comme dans Safari
 * (Marc, 31 déc. 2026). Ici, seulement la décision ; `IosNavBar` la pose.
 */
export type EnTete = {
  /** Où en était la page au dernier mouvement. */
  y: number;
  /** Chemin fait dans le même sens : positif en descendant. */
  course: number;
  rangee: boolean;
};

/** Tout en haut, l'en-tête reste : le grand titre de la page est encore là. */
const HAUT = 72;
/** Un doigt qui tremble ne range ni ne ramène rien. */
const DESCENDRE = 12;
const REMONTER = 20;
/** Plus loin d'un coup : la page a été replacée (retour à une liste), pas un geste. */
const SAUT = 240;

/** `fin` : jusqu'où la page peut descendre ; lu seulement quand elle remonte (au bout, elle rebondit toute seule). */
export function enTeteApres(avant: EnTete, y: number, fin: () => number): EnTete {
  if (y <= HAUT) return { y, course: 0, rangee: false };
  const pas = y - avant.y;
  if (!pas) return avant;
  if (Math.abs(pas) > SAUT || (pas < 0 && avant.rangee && y >= fin() - 1)) return { ...avant, y, course: 0 };
  const course = pas > 0 === avant.course > 0 ? avant.course + pas : pas;
  return { y, course, rangee: course > DESCENDRE || (avant.rangee && course > -REMONTER) };
}
