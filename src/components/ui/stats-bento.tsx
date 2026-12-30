import type { LucideIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { CarteTotal, type CarteTotalProps } from "@/components/ui/carte-total";

/**
 * Bandeau de chiffres clés, dans le langage de l'Aperçu : UN panneau bordé,
 * quatre cellules séparées par des filets, libellé gris en minuscules au-dessus
 * d'un gros chiffre. (Anciennement une grille « bento » avec tuile bleue ; l'API
 * est restée identique, donc toutes les pages qui l'utilisent ont basculé seules.)
 *
 *   primary → chiffre principal + légende
 *   bars    → chiffre + légende ; mini-barres seulement si `series` est donné (pages
 *             anciennes : une case de chiffre n'a plus de graphique décoratif, nov. 2026)
 *   small   → chiffre simple (+ légende)
 *   accent  → chiffre avec icône (+ légende)
 *
 * Responsive : 2 colonnes sur mobile, 4 dès lg ; téléphone : CarteTotal (le premier
 * chiffre en grand, les autres en petits blocs). Style B (docs/STYLE-B.md).
 */

export type StatsBentoProps = {
  primary: { eyebrow: string; value: string; caption?: string };
  /** Deuxième cellule : un intitulé, une valeur, une légende ; la série (mini-barres) est facultative. */
  bars: { label: string; value: string; series?: number[]; caption?: string };
  small: { value: string; label: string; caption?: string };
  accent: { value: string; label: string; icon?: LucideIcon; caption?: string };
  className?: string;
  /** Ancien choix « bande qui défile » : sans effet, le téléphone montre toujours CarteTotal. */
  phoneStrip?: boolean;
  /** Téléphone : un autre chiffre en grand, ou d'autres blocs que ceux de l'ordinateur. */
  telephone?: CarteTotalProps;
};

// Style B (déc. 2026) : une carte blanche très arrondie, grands chiffres fins, sans filets.
const cell = "flex min-w-0 flex-col px-1 py-1";
// Libellé : 2 lignes réservées tant que la grille est sur 2 colonnes → les chiffres
// d'une même rangée restent alignés même si un seul libellé passe à la ligne.
const label = "line-clamp-2 min-h-[2lh] text-[12.5px] leading-snug text-muted-foreground lg:min-h-0";
const big = "mt-1.5 truncate text-[28px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-foreground sm:text-[36px]";
const foot = "mt-2.5 line-clamp-2 text-[12px] leading-snug text-muted-foreground";

export function StatsBento({ primary, bars, small, accent, className, phoneStrip, telephone }: StatsBentoProps) {
  const series = bars.series ?? [];
  const finite = series.filter((n) => Number.isFinite(n));
  const max = Math.max(1, ...finite);
  // Série toute à 0 : aucune barre mise en avant (sinon une barre pleine contredit le « 0 »).
  const empty = !finite.some((n) => n > 0);
  const top = empty ? -1 : series.indexOf(Math.max(...finite));
  const AccentIcon = accent.icon;
  const ios = useIosPhone();
  if (ios) {
    void phoneStrip;
    return (
      <CarteTotal
        className={className}
        {...(telephone ?? {
          label: primary.eyebrow,
          valeur: primary.value,
          note: primary.caption,
          blocs: [bars, small, accent].map((b) => ({ label: b.label, valeur: b.value })),
        })}
      />
    );
  }
  return (
    <section className={cn("tuiles grid grid-cols-2 gap-x-4 gap-y-5 rounded-[24px] bg-surface p-5 sm:p-6 lg:grid-cols-4", className)}>
      <div className={cell}>
        <span className={label}>{primary.eyebrow}</span>
        <span className={big}>{primary.value}</span>
        {primary.caption && <span className={foot}>{primary.caption}</span>}
      </div>

      <div className={cell}>
        <span className={label}>{bars.label}</span>
        {series.length === 0 ? (
          <span className={big}>{bars.value}</span>
        ) : (
          <div className="mt-1.5 flex items-end justify-between gap-3">
            <span className={cn(big, "mt-0")}>{bars.value}</span>
            <div className="flex h-7 shrink-0 items-end gap-[3px]" aria-hidden>
              {series.map((h, i) => (
                <span
                  key={i}
                  className={cn("w-1.5 rounded-full", i === top ? "bg-foreground" : h > 0 ? "bg-foreground/20" : "bg-foreground/10")}
                  style={{ height: h > 0 && Number.isFinite(h) ? `${Math.max(12, (h / max) * 100)}%` : "3px" }}
                />
              ))}
            </div>
          </div>
        )}
        {bars.caption && <span className={foot}>{bars.caption}</span>}
      </div>

      <div className={cell}>
        <span className={label}>{small.label}</span>
        <span className={big}>{small.value}</span>
        {small.caption && <span className={foot}>{small.caption}</span>}
      </div>

      <div className={cell}>
        <span className={cn(label, "flex items-start gap-1.5")}>
          {AccentIcon && <AccentIcon className="mt-px h-3.5 w-3.5 shrink-0" />}
          <span className="line-clamp-2">{accent.label}</span>
        </span>
        <span className={big}>{accent.value}</span>
        {accent.caption && <span className={foot}>{accent.caption}</span>}
      </div>
    </section>
  );
}

export default StatsBento;
