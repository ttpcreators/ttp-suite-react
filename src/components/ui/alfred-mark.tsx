import { Bot } from "lucide-react";
import type { LucideIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * Alfred dans la refonte : un carré noir avec un robot blanc (Marc, 22 déc. 2026, à la place
 * du « A »), sans dégradé ni halo. Taille donnée par `className` (h-… w-…), comme une icône.
 */
export function AlfredMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid h-5 w-5 shrink-0 place-items-center rounded-[5px] bg-foreground text-background",
        className,
      )}
    >
      {/* Le vrai robot de lucide (« Bot » de @/components/icons est une étoile). */}
      <Bot className="h-[70%] w-[70%]" strokeWidth={2} />
    </span>
  );
}

/** Le même, utilisable là où une icône est attendue (onglets, menus). */
export const AlfredIcon = AlfredMark as unknown as LucideIcon;
