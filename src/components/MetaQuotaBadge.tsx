import { Gauge } from "@/components/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { readQuota, useMetaQuota } from "@/lib/instagram";

/**
 * Compteur Meta : part du quota de demandes utilisée, pause éventuelle et heure de
 * reprise. Au clic : le détail (demandes de l'heure et du jour, coût de chaque outil).
 */
export function MetaQuotaBadge({ className, compact }: { className?: string; /** Rond avec la jauge seule (le libellé passe en infobulle). */ compact?: boolean }) {
  const q = useMetaQuota();
  const r = readQuota(q);
  const tone = r.blockedMin ? "red" : r.pct >= 85 ? "red" : r.pct >= 60 ? "amber" : "green";
  const label = r.blockedMin
    ? `Meta en pause · reprise dans ${r.blockedMin} min`
    : q
      ? `Quota Meta : ${r.pct} %`
      : "Quota Meta";
  return (
    <Popover>
      <PopoverTrigger asChild>
        {compact ? (
          <button
            type="button"
            aria-label={label}
            title={label}
            className={cn(
              "grid h-9 w-9 shrink-0 place-items-center rounded-full border transition-colors hover:bg-rowhover iphone:h-11 iphone:w-11 iphone:border-0 iphone:bg-surface",
              tone === "red" ? "border-danger/30 text-dangertext" : tone === "amber" ? "border-amber/40 text-amber" : "border-border text-muted-foreground",
              className,
            )}
          >
            <Gauge className="h-4 w-4 iphone:h-5 iphone:w-5" />
          </button>
        ) : (
        <button
          type="button"
          className={cn(
            // Refonte (Marc, 22/12 : « améliore le design ») : bouton blanc bordé comme les autres, texte
            // neutre ; seule la jauge prend la couleur (bleu, puis orange à 60 %, rouge à 85 %).
            "flex h-9 items-center gap-2.5 rounded-[14px] border bg-surface px-3 text-[13px] transition-colors hover:bg-rowhover",
            r.blockedMin ? "border-danger/30 text-dangertext" : "border-input text-muted-foreground",
            className,
          )}
          title="Combien de demandes Instagram il te reste"
        >
          {r.blockedMin ? (
            <span className="whitespace-nowrap">{label}</span>
          ) : (
            <>
              <span className="whitespace-nowrap">Quota Instagram</span>
              {q && (
                <>
                  <span className="h-1 w-14 overflow-hidden rounded-full bg-field">
                    <span className={cn("block h-full rounded-full", tone === "red" ? "bg-late" : tone === "amber" ? "bg-amber" : "bg-primary")} style={{ width: `${Math.min(100, Math.max(3, r.pct))}%` }} />
                  </span>
                  <span className={cn("tabular-nums", tone === "red" ? "text-late" : "text-foreground")}>{r.pct} %</span>
                </>
              )}
            </>
          )}
        </button>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(20rem,calc(100vw-2rem))] p-4 text-[12px] leading-relaxed">
        <div className="mb-2 text-[13px] font-semibold text-foreground">Demandes à Instagram (Meta)</div>
        {!q ? (
          <p className="text-muted-foreground">Pas encore de relevé : il apparaît après la première recherche.</p>
        ) : (
          <div className="flex flex-col gap-1.5 text-muted-foreground">
            {r.blockedMin ? (
              <p className="font-medium text-dangertext">Meta a mis les demandes en pause. Reprise estimée dans {r.blockedMin} min.</p>
            ) : (
              <p>
                <span className="font-medium text-foreground">{r.pct} %</span> du quota utilisé
                {r.left != null && <> · il reste environ <span className="font-medium text-foreground">{r.left} demandes</span> cette heure</>}.
              </p>
            )}
            <p>Cette heure : {r.hourCalls} demande{r.hourCalls > 1 ? "s" : ""}{r.resetMin ? ` (le compteur repart à zéro dans ~${r.resetMin} min)` : ""} · aujourd'hui : {r.dayCalls}.</p>
            <p className="text-faint">Meta compte sur une heure glissante : le pourcentage redescend tout seul.</p>
            <div className="mt-1 rounded-lg bg-panel px-3 py-2 text-[11px]">
              <div className="mb-0.5 font-medium text-foreground">Ce que coûte chaque outil (environ)</div>
              <div>Depuis une marque : 40 demandes · Comme un créateur : 50</div>
              <div>Liste de @ : 1 par @ · Radar : jusqu'à 80 % du quota · Actualiser une fiche : 1 à 2</div>
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
