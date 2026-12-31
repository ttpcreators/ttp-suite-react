import type { ReactNode } from "react";
import { Check, ChevronRight, type LucideIcon } from "@/components/icons";
import { StatusPill } from "@/components/ui/status-pill";
import { IconeLigne } from "@/components/ui/icone-ligne";

/** La carte blanche qui tient des `LigneReglage`. */
export const GROUPE_LIGNES = "lignes iphone:[--retrait:60px] divide-y divide-border iphone:divide-y-0 overflow-hidden rounded-[20px] border border-border bg-surface shadow-card";

/** Téléphone : une ligne « comme dans Réglages » (icône au trait, titre, valeur à droite) qui ouvre sa page. */
export function LigneReglage({ icon, titre, valeur, alerte, onClick }: {
  icon: LucideIcon;
  titre: string;
  valeur?: ReactNode;
  /** La valeur demande quelque chose : pastille orange. */
  alerte?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" data-haptic="nav" onClick={onClick} className="flex min-h-[52px] w-full items-center gap-3.5 px-4 py-1 text-left transition-colors active:bg-muted">
      <IconeLigne icon={icon} />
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

/** Téléphone : un titre posé sur le fond, son nombre en gris, son action à droite, puis ce qu'il range. */
export function SectionLignes({ titre, compte, action, children }: {
  titre: string;
  compte?: number;
  action?: { label: string; onClick: () => void; occupe?: boolean };
  children: ReactNode;
}) {
  return (
    <section aria-label={titre}>
      <div className="flex items-end justify-between gap-3">
        <h2>
          {titre}
          {!!compte && <span className="font-normal text-muted-foreground"> {compte}</span>}
        </h2>
        {action && (
          <button type="button" onClick={action.onClick} disabled={action.occupe} className="-my-2 shrink-0 py-2 text-[15px] text-primary disabled:opacity-50">
            {action.label}
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

/** Une ligne d'état : le nom, le détail dessous, et à droite une coche verte ou la pastille de ce qui ne va pas. */
export function LigneEtat({ titre, detail, etat, alerte }: { titre: string; detail?: string; etat: "ok" | "alerte" | "neutre"; alerte?: string }) {
  return (
    <div className="flex min-h-[52px] items-center gap-3 px-4 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] text-foreground">{titre}</span>
        {detail && <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{detail}</span>}
      </span>
      {etat === "ok" ? <Check aria-label="Tout va bien" className="h-5 w-5 shrink-0 text-ok" /> : etat === "alerte" ? <StatusPill tone="wait" size="xs">{alerte ?? "À voir"}</StatusPill> : null}
    </div>
  );
}
