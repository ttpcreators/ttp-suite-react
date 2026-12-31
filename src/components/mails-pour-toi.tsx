import { TraitsMails } from "@/components/jauge-objectif";
import { HelpTip } from "@/components/ui/help-tip";
import { useT } from "@/lib/i18n";
import { rangerTraits, type MailsPourToi } from "@/lib/mailsPourToi";
import { cn } from "@/lib/utils";

/**
 * « Mails envoyés pour toi » (accueil du créateur, Marc, 30 déc. 2026) : il voit ce que l'agence fait
 * pour lui sans avoir à demander. Le nombre de mails du mois, ceux de la semaine, les marques
 * contactées et celles qui ont répondu. Que des nombres : aucune marque n'est citée, aucun montant.
 * `natif` : la carte de l'app iPhone (sans contour), sinon celle du site.
 */
export function CarteMailsPourToi({ mails, natif }: { mails: MailsPourToi; natif?: boolean }) {
  const t = useT();
  const { j30, j7 } = mails;
  const titre = t("Mails envoyés pour toi");
  return (
    <section aria-label={titre} className={cn("bg-surface", natif ? "rounded-[24px] px-4 pb-4 pt-3.5" : "rounded-[20px] border border-border p-4 shadow-card md:p-5")}>
      <div className="flex items-center justify-between gap-3 text-[13px] leading-[1.35] text-muted-foreground">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate">{titre}</span>
          <HelpTip title={titre}>
            <p>{t("Les mails de ton agence aux marques à ton sujet, relances comprises.")}</p>
            {rangerTraits(j30.mails, j7.mails).exact && <p>{t("Un trait, un mail. Les plus vifs ont moins de 7 jours.")}</p>}
          </HelpTip>
        </span>
        <span className="shrink-0">{t("30 jours")}</span>
      </div>
      <div className="mt-1.5 flex items-baseline justify-between gap-3">
        <span className={cn("montant min-w-0 truncate tabular-nums text-foreground", natif ? "text-[30px] font-medium leading-[1.2] tracking-[-0.03em]" : "text-[42px] font-extralight leading-[1.1] tracking-[-0.04em]")}>{j30.mails}</span>
        {j7.mails > 0 && (
          <span className="flex shrink-0 items-center gap-1.5 text-[15px] tabular-nums text-foreground">
            {/* Le même trait vif que dans le dessin : c'est sa légende. */}
            <span aria-hidden className="h-3 w-1 rounded-[2px] bg-[var(--progres)]" />
            {t("{n} ces 7 derniers jours", { n: j7.mails })}
          </span>
        )}
      </div>
      <TraitsMails mails={j30.mails} recents={j7.mails} className="mt-3" />
      {j30.marques > 0 && (
        <p className="mt-3 text-[15px] leading-snug text-foreground">
          {t(j30.marques > 1 ? "{n} marques contactées." : "{n} marque contactée.", { n: j30.marques })}
          {j30.reponses > 0 && <span className="text-muted-foreground"> {t(j30.reponses > 1 ? "{n} ont répondu." : "{n} a répondu.", { n: j30.reponses })}</span>}
        </p>
      )}
    </section>
  );
}
