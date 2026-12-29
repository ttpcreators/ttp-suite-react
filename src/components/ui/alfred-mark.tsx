import { AgentAvatar } from "@/components/agent-avatar";
import type { LucideIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * Alfred : la même peluche que les autres agents (Marc, 29 déc. 2026, à la place du carré noir au
 * robot). Taille donnée par `className` (h-… w-…), comme une icône.
 */
export function AlfredMark({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("inline-block h-6 w-6 shrink-0 overflow-hidden rounded-[7px]", className)}>
      <AgentAvatar className="h-full w-full rounded-none" />
    </span>
  );
}

/** Le même, utilisable là où une icône est attendue (onglets, menus). */
export const AlfredIcon = AlfredMark as unknown as LucideIcon;
