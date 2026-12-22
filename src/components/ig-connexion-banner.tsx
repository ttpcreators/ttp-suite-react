import { X } from "@/components/icons";
import { Spin } from "@/components/ui/loader";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { HelpTip } from "@/components/ui/help-tip";
import { useT } from "@/lib/i18n";
import { MESSAGES_RAISON, type EtatConnexion, type Raison } from "@/lib/instagram";
import { AIDE_PAGE_FB, ETAPES_IG, TITRE_AIDE_PAGE_FB } from "@/lib/igIncitation";

/**
 * Espace créateur : bandeau Instagram, prioritaire sur la carte IgIncitationCarte (plus bas).
 * Deux cas, avec la reconnexion en un clic :
 *  • retour d'Instagram en échec (raison lue dans l'adresse ou dans ig_connexions) :
 *    ce qui s'est passé, quoi faire, « Réessayer » ;
 *  • jeton expiré, ou qui expire dans moins de 7 jours sans avoir pu être prolongé :
 *    « Reconnecte ton Instagram ».
 * Rien sinon. Règles dans supabase/functions/_shared/igConnexion.ts.
 */
export function IgConnexionBanner({ etat, joursRestants, raison, busy, onRetry, onClose }: {
  etat: EtatConnexion;
  joursRestants: number | null;
  /** Échec à montrer (retour d'Instagram) ; null = pas d'échec à montrer. */
  raison: Raison | null;
  busy: boolean;
  onRetry: () => void;
  onClose?: () => void;
}) {
  const t = useT();
  const reconnecter = etat === "expire" || etat === "bientot_expire";
  if (!reconnecter && !raison) return null;
  const titre = reconnecter ? t("Reconnecte ton Instagram") : t(MESSAGES_RAISON[raison!].titre);
  const texte = reconnecter
    ? etat === "expire"
      ? t("Ton lien avec Instagram a expiré : tes stats ne se mettent plus à jour. Ça prend une minute.")
      : t("Ton lien avec Instagram expire dans {n} j. Reconnecte-le pour que tes stats continuent d'arriver.", { n: joursRestants ?? 0 })
    : t(MESSAGES_RAISON[raison!].texte);
  // Un lien expiré ou un problème de l'agence : réessayer tout de suite ne sert à rien.
  const retry = reconnecter || (raison !== "agence" && raison !== "pas_autorise");
  return (
    <div role="status" className="mb-4 flex items-start gap-3 rounded-[20px] border border-border bg-surface p-4 shadow-card">
      <PlatformIcon platform="instagram" className="mt-0.5 h-5 w-5 shrink-0 text-foreground" />
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-medium leading-snug text-foreground">{titre}</div>
        <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{texte}</p>
        {retry && (
          <button
            type="button"
            onClick={onRetry}
            disabled={busy}
            className="mt-2.5 flex min-h-11 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? <Spin size={14} /> : <PlatformIcon platform="instagram" className="h-3.5 w-3.5" />}
            {reconnecter ? t("Reconnecter mon Instagram") : t("Réessayer")}
          </button>
        )}
      </div>
      {onClose && !reconnecter && (
        <button type="button" onClick={onClose} aria-label={t("Fermer")} className="-m-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-faint hover:bg-rowhover hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/**
 * Espace créateur : carte « Connecte ton Instagram », en haut de l'Accueil, pour un créateur
 * qui n'a jamais connecté son compte (règles dans src/lib/igIncitation.ts). Ce qu'il y gagne,
 * les 3 étapes, le même bouton que partout (igConnect), et « Plus tard » (7 jours).
 * Jamais affichée en même temps que le bandeau des échecs ci-dessus.
 */
export function IgIncitationCarte({ busy, onConnect, onLater }: {
  busy: boolean;
  onConnect: () => void;
  onLater: () => void;
}) {
  const t = useT();
  return (
    <section aria-label={t("Connecte ton Instagram")} className="mb-4 rounded-[20px] border border-border bg-surface p-4 shadow-card">
      <div className="flex items-start gap-3">
        <PlatformIcon platform="instagram" className="mt-0.5 h-5 w-5 shrink-0 text-foreground" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-medium leading-snug text-foreground">{t("Connecte ton Instagram")}</h2>
          <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">
            {t("Tes stats arrivent toutes seules, ton media kit reste à jour et ton rapport du mois se remplit sans capture.")}
          </p>
          <ol className="mt-3 flex flex-col gap-1.5">
            {ETAPES_IG.map((etape, i) => (
              <li key={etape} className="flex items-start gap-2 text-[13px] leading-snug text-foreground">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-panel text-[11px] font-medium tabular-nums text-muted-foreground">{i + 1}</span>
                <span className="min-w-0 pt-px">
                  {t(etape)}
                  {i === 0 && (
                    <>
                      <HelpTip title={t("Passer en compte professionnel")} className="ml-1.5 align-[-2px]">
                        {t("Dans Instagram : Paramètres › Compte › Passer à un compte professionnel (Créateur). C'est gratuit.")}
                      </HelpTip>
                      <HelpTip title={t(TITRE_AIDE_PAGE_FB)} className="ml-1 align-[-2px]">
                        {t(AIDE_PAGE_FB)}
                      </HelpTip>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onConnect}
              disabled={busy}
              className="flex min-h-11 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? <Spin size={14} /> : <PlatformIcon platform="instagram" className="h-3.5 w-3.5" />}
              {t("Connecter mon Instagram")}
            </button>
            <button
              type="button"
              onClick={onLater}
              className="min-h-11 rounded-full px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
            >
              {t("Plus tard")}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
