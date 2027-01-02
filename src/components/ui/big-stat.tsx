import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Briques du style « B » (choisi le 5 déc. 2026, voir docs/STYLE-B.md) : grands chiffres
 * fins, cartes blanches très arrondies.
 * Noir et blanc plus une seule couleur : l'orange des retards (`wait`).
 */

/**
 * Grand chiffre fin. Avec `onClick`, c'est un bouton (filtre) : `active` lui donne un fond gris.
 * `late` le passe en rouge (retard), `muted` en gris clair.
 */
export function BigStat({
  label,
  value,
  late = false,
  muted = false,
  onClick,
  active = false,
  className,
}: {
  label: string;
  value: string;
  late?: boolean;
  /** Chiffre secondaire (ex. « Terminées ») : gris un peu transparent. */
  muted?: boolean;
  onClick?: () => void;
  active?: boolean;
  className?: string;
}) {
  const body = (
    <>
      <span className="block truncate text-[12.5px] text-muted-foreground">{label}</span>
      <span className={cn("mt-1 block truncate text-[30px] font-extralight leading-none tracking-[-0.03em] tabular-nums sm:text-[40px]", late ? "text-late" : muted ? "text-foreground/35" : "text-foreground")}>{value}</span>
    </>
  );
  if (!onClick) return <div className={cn("min-w-0", className)}>{body}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "min-w-0 rounded-[20px] p-3 text-left transition-colors",
        active ? "bg-field" : "hover:bg-rowhover",
        className,
      )}
    >
      {body}
    </button>
  );
}

/** Carte blanche très arrondie du style B. */
export function CardB({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn("rounded-[24px] bg-surface p-5 sm:p-6", className)}>{children}</section>;
}
