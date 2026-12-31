import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Téléphone : le chiffre qui compte en grand, puis deux ou trois petits blocs dans la même carte
 * (modèle choisi par Marc, 30 déc. 2026), en verre clair. Une seule chose à lire d'abord, le détail en
 * dessous.
 */
export type BlocTotal = { label: string; valeur: string };
export type CarteTotalProps = {
  label: string;
  valeur: string;
  /** Une courte phrase sous le chiffre. */
  note?: string;
  /** Argent en retard : la même phrase, en rouge. */
  retard?: string;
  /** « ? » à côté du libellé. */
  aide?: ReactNode;
  /** Un bouton en haut à droite. */
  droite?: ReactNode;
  blocs?: BlocTotal[];
  className?: string;
  /** Sous le chiffre, avant les blocs : une jauge. */
  children?: ReactNode;
};

export function CarteTotal({ label, valeur, note, retard, aide, droite, blocs = [], className, children }: CarteTotalProps) {
  return (
    <section data-cote="long" className={cn("tuile-verre tuile-mate rounded-[24px] p-4", className)}>
      <div className="flex items-start justify-between gap-3 px-1">
        <div className="min-w-0">
          <div className="flex items-center gap-1 text-[15px] leading-snug text-muted-foreground">{label}{aide}</div>
          {/* Un très gros montant rétrécit au lieu d'être coupé. */}
          <div key={valeur} className={cn("montant whitespace-nowrap font-medium tracking-[-0.03em] tabular-nums text-foreground", valeur.length > 12 ? "text-[28px]/[1.2]" : "text-[36px]/[1.2]")}>{valeur}</div>
          {note && <p className="text-[13px] leading-snug text-muted-foreground">{note}</p>}
          {retard && <p className="text-[13px] leading-snug text-late">{retard}</p>}
        </div>
        {droite && <div className="shrink-0">{droite}</div>}
      </div>
      {children}
      {blocs.length > 0 && (
        <div className="mt-4 grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(blocs.length, 3)}, minmax(0, 1fr))` }}>
          {blocs.map((b) => (
            <div key={b.label} className="flex min-w-0 flex-col items-center justify-between gap-0.5 vitre rounded-[16px] px-2 py-2.5 text-center">
              <span className="line-clamp-2 text-[12px] leading-tight text-muted-foreground">{b.label}</span>
              <span className="max-w-full truncate text-[17px] font-medium leading-snug tabular-nums text-foreground">{b.valeur}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
