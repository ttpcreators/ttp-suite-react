import type { ReactNode } from "react";
import { ArrowUpRight } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * Briques du style « B » (choisi le 5 déc. 2026, voir docs/STYLE-B.md) : grands chiffres
 * fins, cartes blanches très arrondies, bouton rond ↗, hachures pour « le reste ».
 * Noir et blanc plus une seule couleur : l'orange des retards (`wait`).
 */

/** Hachures diagonales (le « reste » d'une barre ou d'un anneau), dans la couleur du texte. */
export const HATCH = "repeating-linear-gradient(135deg, currentColor 0 1.5px, transparent 1.5px 5px)";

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
        "min-w-0 rounded-[16px] p-3 text-left transition-colors",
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
  return <section className={cn("rounded-[22px] bg-surface p-5 sm:p-6", className)}>{children}</section>;
}

/** Bouton rond ↗ (en haut à droite d'une carte) qui ouvre la page liée. */
export function OpenButton({ label, onClick, className }: { label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Ouvrir ${label}`}
      title={`Ouvrir ${label}`}
      className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border text-foreground transition-colors hover:bg-rowhover", className)}
    >
      <ArrowUpRight className="h-4 w-4" />
    </button>
  );
}

/** Carte de colonne (droite sur ordinateur, sous la liste sur téléphone) avec son bouton ↗. */
export function SideCard({ title, icon, onOpen, children }: { title: string; icon?: ReactNode; onOpen: () => void; children: ReactNode }) {
  return (
    <section className="relative rounded-[22px] bg-surface p-5">
      <h3 className="flex items-center gap-2 pr-10 text-[15px] font-semibold text-foreground">
        {icon}
        {title}
      </h3>
      <OpenButton label={title} onClick={onOpen} className="absolute right-4 top-4" />
      {children}
    </section>
  );
}

/** Petite tuile grise (chiffre moyen) dans une carte. */
export function MiniTile({ label, value, late = false }: { label: string; value: string; late?: boolean }) {
  return (
    <div className="min-w-0 rounded-[16px] bg-field p-3">
      <div className="truncate text-[12px] text-muted-foreground">{label}</div>
      <div className={cn("mt-2 truncate text-[22px] font-extralight leading-none tracking-[-0.02em] tabular-nums", late ? "text-late" : "text-foreground")}>{value}</div>
    </div>
  );
}

/**
 * Barre de progression : la part faite en noir, le reste en hachures, un repère orange au bout.
 * `value` et `max` sont des nombres (pas des pourcentages).
 */
export function HatchBar({ value, max, label, className }: { value: number; max: number; label: string; className?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 100;
  return (
    <div
      className={cn("relative h-2.5 min-w-0 flex-1 rounded-full text-faint", className)}
      style={{ backgroundImage: HATCH }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-label={label}
    >
      <span className="absolute inset-y-0 left-0 rounded-full bg-foreground" style={{ width: `${pct}%` }} />
      <span className="absolute -top-1 h-[18px] w-1 -translate-x-1/2 rounded-full bg-wait" style={{ left: `${pct}%` }} />
    </div>
  );
}
