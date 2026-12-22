import { AlertTriangle, RefreshCw } from "@/components/icons";
import { HelpTip } from "@/components/ui/help-tip";
import { useAppState, type AppState } from "@/lib/appState";
import { knownBioEn } from "@/lib/mediakitBiosEn";
import { cn } from "@/lib/utils";
import { controlerBios, MARGE_PLUS_DE, texteBio, TOLERANCE_BIO, type BioPerimee, type ControleBio } from "../../supabase/functions/_shared/mediakitBio.ts";
import { FRAICHEUR_JOURS, SEUILS, type Controle, type Mesure } from "../../supabase/functions/_shared/mediakitControle.ts";

/** Mesures du calculateur d'engagement (blob agence), pour le contrôle des media kits. */
export function useMesures(): Mesure[] {
  const { data } = useAppState<Mesure[]>((s: AppState) => (s["engagementHistory"] as Mesure[] | undefined) ?? []);
  return data ?? [];
}

const Aide = ({ className }: { className?: string }) => (
  <HelpTip title="Chiffres du media kit" className={className}>
    <span>Chaque chiffre du kit est comparé au chiffre réel le plus récent : relevé automatique Instagram, TikTok ou YouTube, ou dernière mesure du calculateur.</span>
    <span>À corriger : plus de {SEUILS.abonnes * 100} % d'écart sur les abonnés, plus de {SEUILS.engagement * 100} % sur l'engagement ou les vues. Alfred ne peut plus l'envoyer en prospection.</span>
    <span>À vérifier : pas de chiffre réel de moins de {FRAICHEUR_JOURS} jours. Rien n'est faux pour autant.</span>
  </HelpTip>
);

/* Variante `ligne` (fiche créateur) : une rangée sobre au bas d'une carte qui existe déjà, sans
   fond ni cadre à elle, avec un bouton clair (le bouton bleu de la carte reste le seul). */
const BOITE = "flex flex-wrap items-start gap-x-3 gap-y-2 rounded-2xl bg-wait-soft px-4 py-3 text-[13px] text-wait";
const LIGNE = "flex flex-wrap items-start gap-x-3 gap-y-2 border-t border-border px-4 py-3 text-[13px] text-muted-foreground md:items-center md:px-6";
const BTN = "flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50";
const BTN_LIGNE = "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[12px] border border-input bg-surface px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover disabled:opacity-50";
const TITRE_LIGNE = "font-medium text-foreground";

/**
 * « Chiffres à mettre à jour : Instagram : kit 210 K, réel 5,9 K », avec le bouton qui met
 * les chiffres réels dans le kit. Rien si le kit est juste. `verifier` : affiche aussi les
 * chiffres sans relevé récent (page Media kit).
 */
export function KitCheckAlert({ controle, onUpdate, busy, verifier, ligne, className }: {
  controle: Controle;
  onUpdate?: () => void;
  busy?: boolean;
  verifier?: boolean;
  ligne?: boolean;
  className?: string;
}) {
  if (controle.aCorriger.length) {
    return (
      <div role="alert" className={cn(ligne ? LIGNE : BOITE, className)}>
        <AlertTriangle className={cn("mt-0.5 h-4 w-4 shrink-0", ligne && "md:mt-0")} />
        <div className="min-w-0 flex-1 leading-relaxed">
          <span className={ligne ? TITRE_LIGNE : "font-semibold"}>Chiffres à mettre à jour : </span>
          {controle.aCorriger.map((l) => l.texte).join(" · ")}
          <Aide className="ml-1.5 align-[-2px]" />
        </div>
        {onUpdate && (
          <button
            type="button"
            onClick={onUpdate}
            disabled={busy}
            className={ligne ? BTN_LIGNE : BTN}
          >
            <RefreshCw className="h-3.5 w-3.5" /> {busy ? "Mise à jour…" : "Mettre à jour"}
          </button>
        )}
      </div>
    );
  }
  if (verifier && controle.aVerifier.length) {
    return (
      <div role="note" className={cn("flex items-start gap-2 rounded-2xl border border-border bg-surface px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground", className)}>
        <span className="min-w-0 flex-1">
          <span className="font-medium text-foreground">Chiffres à vérifier : </span>
          {controle.aVerifier.map((l) => l.texte).join(" · ")}
        </span>
        <Aide />
      </div>
    );
  }
  return null;
}

/** Contrôle des bios d'un kit, avec la traduction anglaise de repli du site. */
export const controlerBiosKit = (mediakit: unknown): ControleBio =>
  controlerBios(mediakit, knownBioEn((mediakit as { bio?: string } | null)?.bio));

const AideBio = ({ className }: { className?: string }) => (
  <HelpTip title="Bio du media kit" className={className}>
    <span>Chaque nombre d'abonnés écrit dans la bio est comparé aux abonnés du kit, par réseau et au total. À revoir : plus de {TOLERANCE_BIO * 100} % d'écart.</span>
    <span>« Plus de 200 000 » reste juste plus longtemps : signalé seulement s'il devient faux, ou si le compte dépasse ce nombre de plus de {MARGE_PLUS_DE * 100} %.</span>
    <span>Rien n'est changé sans ton clic. Sans bio anglaise, la page anglaise du kit s'affiche sans bio.</span>
  </HelpTip>
);

/**
 * « Bio en français : « 226k », le kit affiche 241 K sur Instagram », avec le bouton qui met le
 * nouveau nombre dans la bio (`onFix`, page Media kit) ou qui ouvre la page (`onOpen`, fiche
 * roster). Signale aussi une bio anglaise manquante. Rien si tout est juste.
 */
export function BioCheckAlert({ controle, onFix, onOpen, ligne, className }: {
  controle: ControleBio;
  onFix?: (b: BioPerimee) => void;
  onOpen?: () => void;
  ligne?: boolean;
  className?: string;
}) {
  const { perimes, anglaiseManquante } = controle;
  const ouvrir = onOpen && (
    <button type="button" onClick={onOpen} className={ligne ? BTN_LIGNE : "shrink-0 rounded-full bg-primary px-3 py-1.5 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90"}>
      Ouvrir le kit
    </button>
  );
  if (perimes.length) {
    return (
      <div role="alert" className={cn(ligne ? cn(LIGNE, "md:items-start") : BOITE, className)}>
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1 leading-relaxed">
          <span className={ligne ? TITRE_LIGNE : "font-semibold"}>Abonnés à revoir dans la bio</span>
          <AideBio className="ml-1.5 align-[-2px]" />
          <ul className="mt-1 space-y-1.5">
            {perimes.map((b) => (
              <li key={`${b.langue}:${b.debut}`} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="min-w-0">
                  {texteBio(b)}. À écrire : « {b.remplacement.trim()} ».
                </span>
                {onFix && (
                  <button
                    type="button"
                    onClick={() => onFix(b)}
                    aria-label={`Corriger la bio en ${b.langue === "fr" ? "français" : "anglais"} : ${b.remplacement.trim()}`}
                    className="shrink-0 rounded-full bg-primary px-3 py-1 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
                  >
                    Corriger
                  </button>
                )}
              </li>
            ))}
            {anglaiseManquante && <li>Bio anglaise manquante.</li>}
          </ul>
        </div>
        {ouvrir}
      </div>
    );
  }
  if (anglaiseManquante && ligne) {
    return (
      <div role="note" className={cn(LIGNE, "items-center", className)}>
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1 leading-relaxed">
          <span className={TITRE_LIGNE}>Bio anglaise manquante</span>
          <AideBio className="ml-1.5 align-[-2px]" />
        </span>
        {ouvrir}
      </div>
    );
  }
  if (anglaiseManquante) {
    return (
      <div role="note" className={cn("flex items-center gap-2 rounded-2xl border border-border bg-surface px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground", className)}>
        <span className="min-w-0 flex-1 font-medium text-foreground">Bio anglaise manquante</span>
        <AideBio />
        {ouvrir}
      </div>
    );
  }
  return null;
}
