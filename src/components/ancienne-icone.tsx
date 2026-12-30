import { useEffect, useState } from "react";
import { BellRing, LayoutGrid, Trash2 } from "@/components/icons";
import { IosSheet } from "@/components/mobile/ios-sheet";
import { toast } from "@/components/ui/toast";
import { CLE_ANCIENNE_ICONE } from "@/lib/ancienneIcone";
import { useT } from "@/lib/i18n";
import { aRemontrer } from "@/lib/notifIncitation";
import { usePush } from "@/lib/push";
import { useAncienneIcone } from "@/lib/useAncienneIcone";

/**
 * Ancienne icône d'un iPhone (ajoutée depuis Safari) dont le compte a aussi l'app : une pastille en
 * haut de l'accueil, à la place de « Mettre à jour », et une feuille qui dit comment la supprimer
 * (Marc, 30 déc. 2026). Les deux icônes se ressemblent trait pour trait : seul le mot écrit par iOS
 * les distingue, « Supprimer le signet » pour l'ancienne, « Supprimer l'app » pour la nouvelle. iOS
 * annonce ensuite que « ses données » partent aussi : d'où la phrase qui rassure.
 */
export function AncienneIcone() {
  return useAncienneIcone() ? <Pastille /> : null;
}

const derniereFois = (): string | null => {
  try {
    return localStorage.getItem(CLE_ANCIENNE_ICONE);
  } catch {
    return null;
  }
};

function Pastille() {
  const t = useT();
  const [ouverte, setOuverte] = useState(false);

  // D'elle-même à la première visite, puis tous les 3 jours, comme la demande de notifications.
  useEffect(() => {
    if (!aRemontrer(derniereFois())) return;
    const minuteur = setTimeout(() => {
      try {
        localStorage.setItem(CLE_ANCIENNE_ICONE, String(Date.now()));
      } catch {
        /* stockage indisponible : elle se rouvrira à la prochaine visite */
      }
      setOuverte(true);
    }, 900);
    return () => clearTimeout(minuteur);
  }, []);

  return (
    <div className="mb-1 flex h-12 items-center">
      <button
        type="button"
        onClick={() => setOuverte(true)}
        className="relative inline-flex h-9 items-center gap-1.5 rounded-full bg-primary pl-3 pr-3.5 text-[14px] font-medium text-primary-foreground transition-opacity before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] active:opacity-70"
      >
        <Trash2 className="h-4 w-4" />
        {t("Supprimer l'icône")}
      </button>
      {ouverte && <Feuille onClose={() => setOuverte(false)} />}
    </div>
  );
}

function Feuille({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { state, busy, passerALApp } = usePush();
  const gestes = [
    { icone: BellRing, texte: t("Active les notifications dans l'app") },
    { icone: LayoutGrid, texte: t("Reste appuyé sur l'icône TTP Suite") },
    { icone: Trash2, texte: t("Touche « Supprimer le signet »") },
  ];
  const couper = async () => {
    toast((await passerALApp()) ? t("C'est fait : c'est l'app qui te prévient.") : t("Ça n'a pas marché. Réessaie dans un instant."));
  };
  return (
    <IosSheet onClose={onClose} label={t("Tu as maintenant l'app")}>
      <div className="bg-surface px-5 pb-6 pt-8">
        <h2 className="text-[22px] font-medium tracking-[-0.02em] text-foreground">{t("Tu as maintenant l'app")}</h2>
        <p className="mb-4 mt-1.5 text-balance text-[14px] leading-snug text-muted-foreground">{t("Tu es sur l'ancienne icône. Avec les deux, tu reçois tout en double.")}</p>
        <ol className="divide-y divide-border rounded-xl bg-field">
          {gestes.map(({ icone: Icone, texte }) => (
            <li key={texte} className="flex items-center gap-3 px-4 py-3.5 text-[15px] font-medium text-foreground">
              <Icone aria-hidden className="h-5 w-5 shrink-0 text-muted-foreground" /> {texte}
            </li>
          ))}
        </ol>
        <p className="px-1 pt-2.5 text-[13px] leading-snug text-muted-foreground">{t("Tu ne perds rien, tout est dans l'app. Si tu lis « Supprimer l'app », c'est la nouvelle : garde-la.")}</p>
        {state === "enabled" && (
          <button type="button" onClick={() => void couper()} disabled={busy} className="mt-5 h-12 w-full rounded-full bg-field text-[15px] font-medium text-foreground transition-opacity hover:opacity-90 disabled:opacity-60">
            {t("Couper les notifications ici")}
          </button>
        )}
      </div>
    </IosSheet>
  );
}
