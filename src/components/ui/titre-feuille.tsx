import type { ReactNode } from "react";
import { longueurTitre } from "@/components/ui/page-header";
import { cn } from "@/lib/utils";

/**
 * Le titre d'une fenêtre du bas ou d'une carte d'actions. Téléphone : très grand et fin, comme celui des pages
 * (Marc, 31/12/2026) ; un long titre rétrécit, puis passe à la ligne (`.titre-feuille`, index.css).
 */
export function TitreFeuille({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2 style={longueurTitre(children)} className={cn("titre-feuille min-w-0 text-pretty font-medium leading-snug text-foreground md:text-[18px]", className)}>
      {children}
    </h2>
  );
}
