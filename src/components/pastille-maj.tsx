import { useState } from "react";
import { Info, LoaderCircle, RefreshCw } from "@/components/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT } from "@/lib/i18n";
import { ouvrirAppStore, useMiseAJour } from "@/lib/useMiseAJour";
import { cn } from "@/lib/utils";

/**
 * App iPhone : pastille « Mettre à jour », tout en haut de l'accueil (Marc, 30 déc. 2026), pour
 * l'agence, les créateurs et les freelances. Elle n'existe que si l'App Store a une version plus
 * récente. Le bouton ouvre l'App Store, le « i » dit comment faire.
 */
export function PastilleMiseAJour() {
  const t = useT();
  const aFaire = useMiseAJour();
  const [enCours, setEnCours] = useState(false);
  const [aide, setAide] = useState(false);
  if (!aFaire) return null;

  const ouvrir = async () => {
    if (enCours) return;
    setEnCours(true);
    if (!(await ouvrirAppStore())) setAide(true);
    setEnCours(false);
  };

  // Zones de toucher de 44 px : la pastille garde sa petite taille.
  const zone = "relative before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']";
  return (
    <div className="mb-1 flex h-12 items-center">
      <div className="inline-flex h-9 items-center rounded-full bg-primary text-primary-foreground">
        <button type="button" onClick={() => void ouvrir()} className={cn(zone, "flex h-full items-center gap-1.5 rounded-l-full pl-3 pr-2 text-[14px] font-medium transition-opacity active:opacity-70")}>
          {enCours ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          {t("Mettre à jour")}
        </button>
        <Popover open={aide} onOpenChange={setAide}>
          <PopoverTrigger asChild>
            <button type="button" aria-label={t("Comment mettre à jour")} className={cn(zone, "grid h-full w-11 place-items-center rounded-r-full transition-opacity active:opacity-70")}>
              <Info className="h-[18px] w-[18px]" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="px-4 pt-4">
            <div className="text-[15px] font-semibold text-foreground">{t("Comment mettre à jour")}</div>
            <ol className="mt-2.5 flex flex-col gap-2">
              {[t("Touche « Mettre à jour » : l'App Store s'ouvre."), t("Là, touche encore « Mettre à jour »."), t("Rouvre TTP Suite, c'est fait.")].map((etape, i) => (
                <li key={etape} className="flex gap-2.5 text-[14px] leading-snug text-foreground">
                  <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-field text-[12px] font-medium text-muted-foreground">{i + 1}</span>
                  {etape}
                </li>
              ))}
            </ol>
            <p className="mt-3 border-t border-border pb-4 pt-3 text-[13px] leading-snug text-muted-foreground">
              {t("Pour que ça se fasse tout seul :")}
              <span className="block text-foreground">{t("Réglages › Apps › App Store › Mises à jour d'apps")}</span>
            </p>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
