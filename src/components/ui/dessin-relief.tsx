import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Le dessin d'une tuile de l'accueil. Dans l'app iPhone claire, il est en verre transparent, à peine teinté de
 * bordeaux (Marc, 31 déc. 2026) ; ailleurs, c'est l'icône au trait. Le verre est une image (`src/assets/relief`) :
 * calculé en direct, il ralentirait l'écran.
 */
export function DessinRelief({ nom, petit, children }: { nom: "mail" | "calendrier"; petit?: boolean; children: ReactNode }) {
  return (
    <>
      <span aria-hidden className={cn("relief", petit && "relief-petit")} data-relief={nom} />
      {children}
    </>
  );
}
