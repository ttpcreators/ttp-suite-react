import type { ReactNode } from "react";
import { HelpTip } from "@/components/ui/help-tip";
import { cn } from "@/lib/utils";

/** Téléphone : un titre posé sur le fond (son explication derrière « ? »), puis ses lignes dans une carte. */
export function GroupeChiffres({ titre, aide, droite, retrait, children }: {
  titre?: string;
  aide?: ReactNode;
  droite?: ReactNode;
  /** Où commence le trait entre deux lignes (au bord du texte). */
  retrait?: string;
  children: ReactNode;
}) {
  return (
    <section>
      {titre && (
        <div className="titre-groupe flex items-center justify-between gap-3">
          <h2 className="flex min-w-0 items-center gap-1.5 text-[20px] font-semibold tracking-[-0.02em] text-foreground">
            <span className="truncate">{titre}</span>
            {aide && <HelpTip title={titre}>{aide}</HelpTip>}
          </h2>
          {droite}
        </div>
      )}
      <div className="lignes divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface shadow-card iphone:divide-y-0" style={{ "--retrait": retrait ?? "16px" } as React.CSSProperties}>{children}</div>
    </section>
  );
}

/** Une ligne chiffrée : ce que c'est à gauche, le chiffre à droite, et une barre s'il y a une cible. */
export function LigneChiffre({ avant, titre, detail, valeur, sous, part, compare, onClick }: {
  avant?: ReactNode;
  titre: string;
  detail?: string;
  valeur?: ReactNode;
  /** Sous le chiffre, en petit. */
  sous?: string;
  /** 0 à 100 : la barre d'avancement vers la cible. */
  part?: number | null;
  /** La barre compare des lignes entre elles : elle ne passe jamais au vert. */
  compare?: boolean;
  onClick?: () => void;
}) {
  const Balise = onClick ? "button" : "div";
  return (
    <Balise {...(onClick ? { type: "button" as const, onClick, "data-haptic": "nav" } : {})} className={cn("flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left", onClick && "transition-colors active:bg-muted")}>
      {avant}
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-[16px] leading-snug text-foreground">{titre}</span>
          {valeur != null && <span className="shrink-0 text-[16px] tabular-nums text-foreground">{valeur}</span>}
        </span>
        {(detail || sous) && (
          <span className="flex items-baseline justify-between gap-3 text-[13px] leading-snug text-muted-foreground">
            <span className="min-w-0">{detail}</span>
            {sous && <span className="shrink-0 tabular-nums">{sous}</span>}
          </span>
        )}
        {part != null && (
          <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted">
            <span className={cn("block h-full rounded-full", compare ? "bg-primary" : part >= 100 ? "bg-signal" : "bg-[var(--progres)]")} style={{ width: `${Math.min(100, Math.max(part, 0))}%` }} />
          </span>
        )}
      </span>
    </Balise>
  );
}
