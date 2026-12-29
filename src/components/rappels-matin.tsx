import { useEffect, useState } from "react";
import { Sunrise } from "@/components/icons";
import { HelpTip } from "@/components/ui/help-tip";
import { toast } from "@/components/ui/toast";
import { haptic } from "@/lib/haptics";
import { useT } from "@/lib/i18n";
import { ecrireRappelsMatin, lireRappelsMatin } from "@/lib/rappelsMatinDb";
import { cn } from "@/lib/utils";

/**
 * « Rappels du matin » (Plus › Réglages de l'espace créateur) : le créateur coupe ou remet le
 * rappel que daily-digest lui envoie chaque matin (au plus un : contenu à rendre, stats, brief
 * à lire ; règles supabase/functions/_shared/rappelsCreateurs.ts). Colonne
 * `creators.rappels_matin` (SQL 2026-11-30) : tant qu'elle manque ou si la lecture échoue,
 * rien n'est affiché. Aperçu par l'agence : affiché, sans pouvoir le changer.
 */
export function RappelsMatin({ creator, preview = false }: { creator: string; preview?: boolean }) {
  const t = useT();
  // Valeur lue pour UN créateur (aperçu agence : jamais celle du créateur affiché avant).
  const [lu, setLu] = useState<{ pour: string; actifs: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void lireRappelsMatin(creator).then((r) => {
      if (alive && r.etat === "ok") setLu({ pour: creator, actifs: r.actifs });
    });
    return () => {
      alive = false;
    };
  }, [creator]);

  const actifs = lu?.pour === creator ? lu.actifs : null;
  if (actifs === null) return null;

  const changer = async () => {
    if (busy || preview) return;
    const next = !actifs;
    haptic("succes"); // avant le premier await (geste de l'utilisateur, iPhone)
    setLu({ pour: creator, actifs: next });
    setBusy(true);
    const ok = await ecrireRappelsMatin(creator, next);
    setBusy(false);
    if (!ok) {
      setLu({ pour: creator, actifs: !next });
      haptic("erreur");
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
    }
  };

  const label = t("Rappels du matin");
  return (
    <div className="flex items-center justify-between gap-3 rounded-[20px] border border-border bg-surface py-1 pl-3.5 pr-1.5 shadow-card">
      <div className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-foreground iphone:text-[17px]!">
        <Sunrise className="h-4 w-4 shrink-0 text-primary" />
        <span className="truncate">{label}</span>
        <HelpTip title={label}>
          {t("Chaque matin, au plus une notification : un contenu à rendre, tes stats à envoyer ou un brief à lire. Il faut que les notifications soient activées.")}
        </HelpTip>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={actifs}
        aria-label={label}
        onClick={() => void changer()}
        disabled={busy || preview}
        title={preview ? "Le créateur le fait depuis son espace" : undefined}
        className="grid h-11 w-14 shrink-0 place-items-center disabled:opacity-50"
      >
        <span aria-hidden className={cn("relative h-[26px] w-[44px] rounded-full transition-colors", actifs ? "bg-primary" : "bg-foreground/15")}>
          <span className={cn("absolute top-[2px] h-[22px] w-[22px] rounded-full bg-white shadow-sm transition-[left]", actifs ? "left-[20px]" : "left-[2px]")} />
        </span>
      </button>
    </div>
  );
}
