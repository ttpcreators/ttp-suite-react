import type { ReactNode } from "react";
import { ChevronRight, type LucideIcon } from "@/components/icons";
import { StatusPill } from "@/components/ui/status-pill";
import { TuileVive } from "@/components/ui/tuile-vive";
import type { Teinte } from "@/lib/teintes";

/** La carte blanche qui tient des `LigneReglage`. */
export const GROUPE_LIGNES = "lignes iphone:[--retrait:60px] divide-y divide-border iphone:divide-y-0 overflow-hidden rounded-[20px] border border-border bg-surface shadow-card";

/** Téléphone : une ligne « comme dans Réglages » (icône en couleur, titre, valeur à droite) qui ouvre sa page. */
export function LigneReglage({ icon, teinte, titre, valeur, alerte, onClick }: {
  icon: LucideIcon;
  teinte: Teinte;
  titre: string;
  valeur?: ReactNode;
  /** La valeur demande quelque chose : pastille orange. */
  alerte?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" data-haptic="nav" onClick={onClick} className="flex min-h-[52px] w-full items-center gap-3.5 px-4 py-1 text-left transition-colors active:bg-muted">
      <TuileVive icon={icon} teinte={teinte} />
      <span className="min-w-0 flex-1 truncate text-[16px] text-foreground">{titre}</span>
      {alerte ? <StatusPill tone="wait" size="xs">{valeur}</StatusPill> : valeur ? <span className="shrink-0 text-[15px] tabular-nums text-muted-foreground">{valeur}</span> : null}
      <ChevronRight aria-hidden className="h-[18px] w-[18px] shrink-0 text-faint" />
    </button>
  );
}

/** Le nom d'un groupe de lignes, au bord des cartes. */
export function TitreGroupe({ children }: { children: ReactNode }) {
  return <h2 className="titre-groupe text-[20px] font-semibold tracking-[-0.02em] text-foreground">{children}</h2>;
}
