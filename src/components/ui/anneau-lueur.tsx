import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/*
 * L'anneau de lumière (Marc, 30/12/2026) : la marque de l'app quand il vient de se passer quelque
 * chose, ou pour dire où on en est. Un seul dessin, quatre façons de l'utiliser :
 *   « ferme »  il se referme : c'est fait ;
 *   « compte » il se vide : le temps qu'il reste pour annuler ;
 *   un nombre  il se remplit : la part faite, de 0 à 1 ;
 *   « tourne » on attend.
 * Sa couleur dit le résultat, comme les statuts : vert fait, rouge erreur, couleur principale en
 * cours, gris rien de spécial, « avance » la part faite (vert vif dans l'app iPhone). Autour de lui, un halo : fort sur du sombre, léger dans la pastille
 * blanche des messages, absent sur une carte claire (voir `.anneau-lueur` dans index.css).
 */
export type TonAnneau = "ok" | "erreur" | "encours" | "avance" | "calme";

const COULEUR: Record<TonAnneau, string> = {
  ok: "var(--lueur-ok)",
  erreur: "var(--lueur-erreur)",
  encours: "var(--lueur-info)",
  avance: "var(--progres)",
  calme: "var(--lueur-calme)",
};

/** Le trait, et l'éclat autour de lui sur du sombre : des traits de plus en plus larges (en points d'écran) et presque
    transparents. Pas de `filter` : iOS 26 le coupe au carré. */
const TRAITS = [7, 5.5, 4, 2.5, 1.2, 0].map((large) => ({ large, opacite: large ? 0.07 : 1 }));

export function AnneauLueur({ ton = "encours", etat, duree = 0, taille = 36, trait = 4, className, children }: {
  ton?: TonAnneau;
  etat: "ferme" | "compte" | "tourne" | number;
  /** « compte » : le temps donné, en millisecondes. */
  duree?: number;
  taille?: number;
  trait?: number;
  className?: string;
  children?: ReactNode;
}) {
  const part = typeof etat === "number" ? Math.max(0, Math.min(1, etat)) : null;
  // Rien de fait : pas d'arc du tout, sinon le bout rond laisse un point.
  const arc = part === null ? (etat === "tourne" ? 28 : 100) : part * 100;
  return (
    <span aria-hidden className={cn("anneau-lueur relative grid shrink-0 place-items-center", className)} style={{ width: taille, height: taille, "--lueur": COULEUR[ton], "--duree": `${duree}ms` } as CSSProperties}>
      <svg viewBox="0 0 36 36" className={cn("absolute inset-0 h-full w-full overflow-visible", etat === "tourne" ? "anneau-tourne" : "-rotate-90")} fill="none" strokeWidth={trait} strokeLinecap="round">
        <circle cx={18} cy={18} r={15} stroke="var(--lueur)" opacity={0.28} />
        {arc > 0 && TRAITS.map(({ large, opacite }) => (
          <circle
            key={large}
            cx={18}
            cy={18}
            r={15}
            stroke="var(--lueur)"
            strokeWidth={trait + (large * 36) / taille}
            opacity={opacite}
            pathLength={100}
            strokeDasharray={part === null && etat !== "tourne" ? "100 100" : `${arc} 100`}
            className={cn("anneau-trait", large > 0 && "anneau-eclat", etat === "ferme" && "anneau-ferme", etat === "compte" && "anneau-compte", part !== null && "anneau-part")}
          />
        ))}
      </svg>
      {children}
    </span>
  );
}
