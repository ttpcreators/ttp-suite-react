import { useEffect, useState } from "react";
import { Mail, Sunrise, type LucideIcon } from "@/components/icons";
import { HelpTip } from "@/components/ui/help-tip";
import { toast } from "@/components/ui/toast";
import { haptic } from "@/lib/haptics";
import { useT } from "@/lib/i18n";
import type { ReglageCreateur } from "@/lib/rappelsMatin";
import { ecrireRappelsMatin, lireRappelsMatin } from "@/lib/rappelsMatinDb";
import { IconeLigne } from "@/components/ui/icone-ligne";
import { cn } from "@/lib/utils";

type Props = { creator: string; preview?: boolean };

/**
 * « Rappels du matin » (Plus › Réglages de l'espace créateur) : le créateur coupe ou remet le
 * rappel que daily-digest lui envoie chaque matin (au plus un : contenu à rendre, stats, brief
 * à lire ; règles supabase/functions/_shared/rappelsCreateurs.ts).
 */
export function RappelsMatin(props: Props) {
  const t = useT();
  return (
    <Interrupteur
      {...props}
      reglage="rappels_matin"
      icon={Sunrise}
      label={t("Rappels du matin")}
      aide={t("Chaque matin, au plus une notification : un contenu à rendre ou à publier, tes stats à envoyer ou un brief à lire. Il faut que les notifications soient activées.")}
    />
  );
}

/**
 * « Mail du soir », juste en dessous : le créateur coupe ou remet le mail de 18 h, envoyé
 * seulement quand aucune notification ne l'atteint (supabase/functions/_shared/mailDuSoirDb.ts).
 * « Rappels du matin » coupés : ce mail ne dit plus non plus ce qui est à rendre demain.
 * Le lien « Ne plus recevoir ce mail » mène ici.
 */
export function MailDuSoir(props: Props) {
  const t = useT();
  return (
    <Interrupteur
      {...props}
      reglage="mail_du_soir"
      icon={Mail}
      label={t("Mail du soir")}
      aide={t("Si aucune notification ne t'arrive, un mail te dit à 18 h ce qu'il y a de nouveau et ce qui est à rendre demain. Un seul par jour, sans les nouveautés que tu as déjà vues.")}
    />
  );
}

/**
 * Un réglage du créateur, dans sa colonne de `creators` : tant qu'elle manque ou si la lecture
 * échoue, rien n'est affiché. Aperçu par l'agence : affiché, sans pouvoir le changer.
 */
function Interrupteur({ creator, preview = false, reglage, icon: Icon, label, aide }: Props & { reglage: ReglageCreateur; icon: LucideIcon; label: string; aide: string }) {
  const t = useT();
  // Valeur lue pour UN créateur (aperçu agence : jamais celle du créateur affiché avant).
  const [lu, setLu] = useState<{ pour: string; actifs: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void lireRappelsMatin(creator, reglage).then((r) => {
      if (alive && r.etat === "ok") setLu({ pour: creator, actifs: r.actifs });
    });
    return () => {
      alive = false;
    };
  }, [creator, reglage]);

  const actifs = lu?.pour === creator ? lu.actifs : null;
  if (actifs === null) return null;

  const changer = async () => {
    if (busy || preview) return;
    const next = !actifs;
    haptic("succes"); // avant le premier await (geste de l'utilisateur, iPhone)
    setLu({ pour: creator, actifs: next });
    setBusy(true);
    const ok = await ecrireRappelsMatin(creator, reglage, next);
    setBusy(false);
    if (!ok) {
      setLu({ pour: creator, actifs: !next });
      haptic("erreur");
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
    }
  };

  return (
    <div className="flex items-center justify-between gap-3 rounded-[20px] border border-border bg-surface py-1 pl-3.5 pr-1.5 shadow-card iphone:min-h-[52px] iphone:pl-4">
      <div className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-foreground iphone:text-[length:var(--t-ligne)]! iphone:font-normal!">
        <Icon className="h-4 w-4 shrink-0 text-primary iphone:hidden" />
        <IconeLigne icon={Icon} className="hidden iphone:mr-1 iphone:grid" />
        <span className="truncate">{label}</span>
        <HelpTip title={label}>{aide}</HelpTip>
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
