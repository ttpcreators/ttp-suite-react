import { cn } from "@/lib/utils";

/**
 * Le carré d'action d'une fiche : l'icône au-dessus du mot (Marc, 30 déc. 2026 : en gris, « ça fait
 * vide »). L'action principale est pleine, dans la couleur principale ; les autres sont en verre clair.
 * `actif` : l'action est en cours (la note est ouverte), le verre se teinte.
 */
export function carreAction(etat: "principale" | "actif" | "verre" = "verre", className?: string): string {
  return cn(
    "flex h-[68px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[18px]! p-1! text-[13px] font-medium leading-none transition-opacity active:opacity-60",
    etat === "principale" ? "bg-primary text-primary-foreground" : etat === "actif" ? "bg-primary/15 text-primary dark:bg-primary/25" : "vitre carre-verre",
    className,
  );
}
