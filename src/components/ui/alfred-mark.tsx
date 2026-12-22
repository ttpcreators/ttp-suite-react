import { Bot } from "lucide-react";
import type { LucideIcon } from "@/components/icons";
import { estAvatar } from "@/lib/alfredMark";
import { cn } from "@/lib/utils";

/**
 * Alfred dans la refonte : un carré noir avec un robot blanc (Marc, 22 déc. 2026, à la place
 * du « A »), sans dégradé ni halo. Taille donnée par `className` (h-… w-…), comme une icône.
 * En thème Verre, le carré noir jurait avec la vitre (Marc, le même jour) : le robot y est
 * seul, au trait, et garde une petite vitre claire quand il sert d'avatar. C'est le bloc VERRE
 * de index.css qui le fait, par la classe `alfred-mark` et l'attribut `data-alfred`.
 */
export function AlfredMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      data-alfred={estAvatar(className) ? "avatar" : "icone"}
      className={cn(
        "alfred-mark inline-grid h-5 w-5 shrink-0 place-items-center rounded-[5px] bg-foreground text-background",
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
