import { cn } from "@/lib/utils";

/**
 * Le carré d'action d'une fiche : l'icône au-dessus du mot (Marc, 30 déc. 2026 : en gris, « ça fait
 * vide »). L'action principale est pleine, les autres teintées, toujours dans la couleur principale.
 */
export function carreAction(principale = false, className?: string): string {
  return cn(
    "flex h-[68px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[18px]! p-1! text-[13px] font-medium leading-none transition-opacity active:opacity-60",
    principale ? "bg-primary text-primary-foreground" : "bg-primary/12 text-primary dark:bg-primary/20",
    className,
  );
}
