import { BellRing, ChevronRight, Share, SquarePlus, X } from "@/components/icons";
import { HelpTip } from "@/components/ui/help-tip";
import { Spin } from "@/components/ui/loader";
import { useT } from "@/lib/i18n";
import type { EtapeNotif } from "@/lib/notifIncitation";

/**
 * Espace créateur : carte compacte en haut de l'Accueil pour recevoir les notifications
 * (règles dans src/lib/notifIncitation.ts). Petite exprès : les 3 questions de l'Accueil
 * restent visibles sans défiler (règle de Marc, CreatorSpace.tsx).
 *   • « installer » (iPhone, Safari) : les 2 gestes, Partager puis « Sur l'écran d'accueil » ;
 *   • « activer » : le bouton lance l'activation de src/lib/push.ts (usePush().enable) ;
 *   • « bloquees » : refusées dans le téléphone, où les autoriser (app iPhone : la page s'ouvre).
 * La croix replie la carte (« Plus tard », 3 jours) ; le « ? » détaille les gestes. Une fois
 * actives, les notifications se gèrent dans Menu › Réglages (PushCard).
 */
export function NotifIncitationCarte({ etape, mails = false, busy, onEnable, onLater, onReglages }: {
  etape: EtapeNotif;
  /** Mail du créateur activé : ses nouveaux mails sont notifiés aussi (sinon on ne les promet pas). */
  mails?: boolean;
  busy: boolean;
  onEnable: () => void;
  onLater: () => void;
  /** App iPhone : ouvre les Réglages au bon endroit. */
  onReglages?: () => void;
}) {
  const t = useT();
  const plusTard = (
    <button
      type="button"
      onClick={onLater}
      aria-label={t("Plus tard")}
      title={t("Plus tard")}
      className="-my-2.5 -mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
    >
      <X className="h-4 w-4" />
    </button>
  );

  if (etape === "installer") {
    return (
      <section aria-label={t("Installe l'app")} className="mb-4 rounded-[20px] border border-border bg-surface px-4 py-3 shadow-card">
        <div className="flex items-center gap-3">
          <BellRing className="h-5 w-5 shrink-0 text-primary" />
          <h2 className="min-w-0 flex-1 text-[14px] font-medium leading-snug text-foreground">{t("Installe l'app pour tes notifications")}</h2>
          {plusTard}
        </div>
        {/* Les 2 gestes, avec les icônes de Safari : Partager, puis « Sur l'écran d'accueil ». */}
        <ol aria-label={t("Les 2 gestes")} className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 pl-8 text-[13px] font-medium text-foreground">
          <li className="flex items-center gap-1.5">
            <Share className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            {t("Partager")}
          </li>
          <li aria-hidden className="text-faint">
            <ChevronRight className="h-3.5 w-3.5" />
          </li>
          <li className="flex items-center gap-1.5">
            <SquarePlus className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            {t("Sur l'écran d'accueil")}
          </li>
          <li className="ml-1 flex items-center">
            <HelpTip title={t("Installer l'app sur iPhone")} align="end">
              <span>{t("Dans Safari, touche Partager (en bas de l'écran, ou dans « ••• »), puis « Sur l'écran d'accueil ».")}</span>
              <span>
                {mails
                  ? t("Ouvre ensuite TTP Suite depuis son icône et active les notifications : messages de ton agence, mails des marques, paiement de la marque.")
                  : t("Ouvre ensuite TTP Suite depuis son icône et active les notifications : messages et tâches de ton agence, paiement de la marque.")}
              </span>
              <span>{t("Si l'app te le demande, reconnecte-toi.")}</span>
            </HelpTip>
          </li>
        </ol>
      </section>
    );
  }

  if (etape === "bloquees") {
    return (
      <section aria-label={t("Notifications bloquées")} className="mb-4 flex items-center gap-3 rounded-[20px] border border-border bg-surface px-4 py-3 shadow-card">
        <BellRing className="h-5 w-5 shrink-0 text-wait" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] font-medium leading-snug text-foreground">{t("Notifications bloquées")}</h2>
          <p className="text-[12px] leading-snug text-muted-foreground">{t("Ton agence ne peut pas te prévenir.")}</p>
        </div>
        {onReglages ? (
          <button type="button" onClick={onReglages} className="flex h-11 min-w-[80px] shrink-0 items-center justify-center rounded-full bg-primary px-3.5 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90">
            {t("Autoriser")}
          </button>
        ) : (
          <HelpTip title={t("Notifications bloquées")} align="end">
            <span>{t("iPhone : Réglages, puis Notifications, puis TTP Suite.")}</span>
            <span>{t("Android et ordinateur : touche l'icône à gauche de l'adresse du site, puis autorise les notifications.")}</span>
          </HelpTip>
        )}
        {plusTard}
      </section>
    );
  }

  return (
    <section aria-label={t("Active les notifications")} className="mb-4 flex items-center gap-3 rounded-[20px] border border-border bg-surface px-4 py-3 shadow-card">
      <BellRing className="h-5 w-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <h2 className="text-[14px] font-medium leading-snug text-foreground">{t("Active les notifications")}</h2>
        {/* Ce qu'elles apportent, le paiement de la marque d'abord (liste complète : PushCard). */}
        <p className="truncate text-[12px] text-muted-foreground">{t("Paiements et messages")}</p>
      </div>
      <button
        type="button"
        onClick={onEnable}
        disabled={busy}
        aria-label={t("Activer")}
        className="flex h-11 min-w-[80px] shrink-0 items-center justify-center rounded-full bg-primary px-3.5 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {busy ? <Spin size={14} /> : t("Activer")}
      </button>
      {plusTard}
    </section>
  );
}
