import type { LucideIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * Alfred dans la refonte (21 déc. 2026) : un simple carré noir avec un « A » blanc, sans
 * dégradé ni halo. Taille donnée par `className` (h-… w-…), comme une icône.
 */
export function AlfredMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid h-5 w-5 shrink-0 place-items-center rounded-[5px] bg-foreground font-sans text-[12px] font-semibold leading-none text-background",
        className,
      )}
    >
      A
    </span>
  );
}

/** Le même, utilisable là où une icône est attendue (onglets, menus). */
export const AlfredIcon = AlfredMark as unknown as LucideIcon;
