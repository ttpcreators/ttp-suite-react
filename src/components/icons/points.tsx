import { forwardRef, type SVGProps } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/*
 * Icônes en petits points de la barre du bas (Marc, 29/12/2026, sur un modèle qu'il a choisi) :
 * un dessin de 11 sur 11, un point par case. Même interface que les autres icônes de l'app.
 * Seulement pour cette barre et les demi-tuiles de l'accueil (tuile-mois.tsx) : ailleurs, les icônes TTP au trait.
 */
const DESSINS = {
  accueil: `
.....#.....
....###....
...#####...
..#######..
.#########.
###########
.#########.
.####.####.
.###...###.
.###...###.
.###...###.`,
  collabs: `
....###....
...#...#...
###########
###########
###########
.....#.....
####.#.####
###########
###########
###########`,
  personnes: `
..##...##..
.####.####.
.####.####.
..##...##..
...........
.####.####.
#####.#####
#####.#####
#####.#####`,
  message: `
.#########.
#.#######.#
##.#####.##
###.###.###
####...####
###########
###########
###########
.#########.`,
  taches: `
.#########.
###########
########.##
#######.###
#######.###
##.###.####
###.#.#####
####.######
###########
###########
.#########.`,
  plus: `
.....#.....
.....#.....
.....#.....
.....#.....
.....#.....
###########
.....#.....
.....#.....
.....#.....
.....#.....
.....#.....`,
  menu: `
...........
...........
...........
.##..#..##.
.##.###.##.
.....#.....`,
  planning: `
..#.....#..
.#########.
###########
...........
###########
##.##.##.##
###########
##.##.##.##
###########
.#########.`,
  argent: `
###########
##.......##
#...###...#
#..#####..#
#..#####..#
#..#####..#
#...###...#
##.......##
###########`,
  image: `
.#########.
#.........#
#..##.....#
#..##.....#
#......#..#
#..#..###.#
#.#######.#
#.#######.#
#.........#
.#########.`,
  stats: `
.........##
.........##
......##.##
......##.##
...##.##.##
...##.##.##
##.##.##.##
##.##.##.##
##.##.##.##`,
} as const;

type IconProps = SVGProps<SVGSVGElement> & { size?: number | string; absoluteStrokeWidth?: boolean };

/** Un point par case, au centre de la grille de 24 : 2 unités de pas, le dessin centré. */
function enPoints(dessin: string): string {
  const lignes = dessin.trim().split("\n");
  const pas = 2;
  const rayon = 0.78;
  const x0 = 12 - ((lignes[0].length - 1) * pas) / 2;
  const y0 = 12 - ((lignes.length - 1) * pas) / 2;
  let d = "";
  lignes.forEach((l, y) =>
    [...l].forEach((c, x) => {
      if (c === "#") d += `M${x0 + x * pas - rayon} ${y0 + y * pas}a${rayon} ${rayon} 0 1 0 ${rayon * 2} 0a${rayon} ${rayon} 0 1 0 ${-rayon * 2} 0`;
    }),
  );
  return d;
}

function points(nom: keyof typeof DESSINS): LucideIcon {
  const d = enPoints(DESSINS[nom]);
  const Icon = forwardRef<SVGSVGElement, IconProps>(function Icon({ className, size = 24, strokeWidth: _s, absoluteStrokeWidth: _a, ...rest }, ref) {
    return (
      <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true" className={cn(className)} {...rest}>
        <path d={d} />
      </svg>
    );
  });
  Icon.displayName = `Points${nom}`;
  return Icon as unknown as LucideIcon;
}

export const PointsAccueil = points("accueil");
export const PointsCollabs = points("collabs");
export const PointsPersonnes = points("personnes");
export const PointsMessage = points("message");
export const PointsTaches = points("taches");
export const PointsPlus = points("plus");
export const PointsMenu = points("menu");
export const PointsPlanning = points("planning");
export const PointsArgent = points("argent");
export const PointsImage = points("image");
export const PointsStats = points("stats");
