import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Touche de clavier (raccourcis : ⌘ K, J, Échap…). */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        // Touche blanche en relief (Marc, 22/12) : bordure fine et ombre en bas, comme une vraie touche.
        "inline-grid h-6 min-w-6 place-items-center rounded-[6px] border border-border bg-surface px-1.5 font-sans text-[11px] font-medium leading-none text-foreground shadow-[0_1px_0_rgba(0,0,0,0.08),0_1px_2px_rgba(0,0,0,0.06)]",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
