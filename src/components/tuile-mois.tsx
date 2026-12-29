import type { ReactNode } from "react";
import { ArrowUpRight, type LucideIcon } from "@/components/icons";
import { hauteursTirets, type MoisTotal } from "@/lib/serieMois";
import { cn } from "@/lib/utils";

/*
 * Les tuiles fortes du bento de l'app iPhone (Marc, 29 déc. 2026, sur un modèle qu'il a choisi) :
 *   • TuileMois : la seule tuile de couleur d'une page, au bordeaux du logo ; trois chiffres,
 *     puis le montant du mois et sa courbe en tirets.
 *   • DemiTuile : une demi-largeur, un titre, une flèche ↗, un détail et une icône en points.
 * Présentation seulement : les chiffres viennent de la page.
 */

export type ColonneMois = { label: string; valeur: ReactNode; onClick?: () => void };

/** La courbe : un tiret par pas, à la hauteur du mois ; un point blanc au bout. */
function Tirets({ serie, bornes }: { serie: MoisTotal[]; bornes: [string, string] }) {
  const h = hauteursTirets(serie);
  if (!h.length) return null;
  const y = (v: number) => `calc(${v * 100}% - ${v * 6}px)`;
  return (
    <div className="min-w-0 flex-1" aria-hidden>
      <div className="relative h-11">
        {h.slice(0, -1).map((v, i) => (
          <span key={i} className="absolute h-[2px] w-[2.8%] rounded-full bg-white/60" style={{ left: `${(i / h.length) * 100}%`, bottom: `calc(${y(v)} + 2px)` }} />
        ))}
        <span className="absolute right-0 h-1.5 w-1.5 rounded-full bg-white" style={{ bottom: y(h[h.length - 1]) }} />
      </div>
      <div className="mt-1.5 flex justify-between text-[12px] leading-none text-tuile-mois">
        <span>{bornes[0]}</span>
        <span>{bornes[1]}</span>
      </div>
    </div>
  );
}

export function TuileMois({ titre, colonnes, label, valeur, note, serie, bornes, ouvrir, onOpen }: {
  titre: string;
  colonnes: ColonneMois[];
  label: string;
  valeur: string;
  note?: string;
  serie: MoisTotal[];
  /** Premier et dernier mois de la courbe, en court. */
  bornes: [string, string];
  /** Nom de la page ouverte, lu par VoiceOver. */
  ouvrir: string;
  onOpen: () => void;
}) {
  return (
    <section aria-label={titre} className="relative rounded-[26px] bg-brand px-4 pb-4 pt-3.5 text-white">
      {/* Toute la tuile s'ouvre ; les colonnes qui mènent ailleurs passent au-dessus. */}
      <button type="button" data-haptic="nav" onClick={onOpen} aria-label={ouvrir} className="absolute inset-0 rounded-[26px] transition-colors active:bg-white/5" />
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[16px] font-medium leading-tight">{titre}</h2>
        <ArrowUpRight className="h-5 w-5 shrink-0" strokeWidth={1.6} aria-hidden />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {colonnes.map((c) => {
          const corps = (
            <>
              <span className="block truncate text-[12px] text-tuile-mois">{c.label}</span>
              <span className="mt-0.5 block truncate text-[16px] tabular-nums">{c.valeur}</span>
            </>
          );
          return c.onClick ? (
            <button key={c.label} type="button" data-haptic="nav" onClick={c.onClick} className="relative -my-1.5 min-h-11 min-w-0 py-1.5 text-left transition-opacity active:opacity-60">{corps}</button>
          ) : (
            <div key={c.label} className="min-w-0">{corps}</div>
          );
        })}
      </div>
      <div className="mt-6 flex items-end gap-5">
        <div className={cn("min-w-0", serie.some((s) => s.total > 0) ? "max-w-[58%] shrink-0" : "flex-1")}>
          <div className="truncate text-[13px] text-tuile-mois">{label}</div>
          <div className="mt-1 truncate text-[30px] leading-none tracking-title tabular-nums">{valeur}</div>
          {note && <div className="mt-2 truncate text-[12px] leading-none text-tuile-mois">{note}</div>}
        </div>
        <Tirets serie={serie} bornes={bornes} />
      </div>
    </section>
  );
}

export function DemiTuile({ icon: Icon, titre, detail, onClick }: { icon: LucideIcon; titre: string; detail: string; onClick: () => void }) {
  return (
    <button type="button" data-haptic="nav" onClick={onClick} className="flex min-h-[9.25rem] min-w-0 flex-col rounded-[20px] bg-surface p-4 text-left transition-colors active:bg-muted">
      <span className="flex w-full items-start justify-between gap-2">
        <span className="min-w-0 truncate text-[16px] font-medium leading-tight text-foreground">{titre}</span>
        <ArrowUpRight className="-mr-0.5 h-5 w-5 shrink-0 text-muted-foreground" strokeWidth={1.6} aria-hidden />
      </span>
      <span className="mt-1 line-clamp-2 text-[13px] leading-snug text-muted-foreground">{detail}</span>
      <Icon className="mt-auto h-12 w-12 text-foreground/80" aria-hidden />
    </button>
  );
}

/** Deux demi-tuiles côte à côte. */
export function DemiTuiles({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid grid-cols-2 gap-[var(--joint,8px)]", className)}>{children}</div>;
}
