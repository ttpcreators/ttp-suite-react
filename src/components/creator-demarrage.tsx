import { useState, type ReactNode } from "react";
import { Check, Share, SquarePlus } from "@/components/icons";
import { IosSheet } from "@/components/mobile/ios-sheet";
import { ListeAccueil } from "@/components/creator-accueil";
import { TitreChamp } from "@/components/ui/titre-champ";
import { WelcomeModal } from "@/components/ui/welcome-modal";
import { useT } from "@/lib/i18n";
import { keyboardProps, type KeyboardKind } from "@/lib/inputKeyboard";
import { useIsPhone } from "@/lib/iosUi";
import { cn } from "@/lib/utils";
import { patchDepart, sirenValide, type ChampDepart, type EtapeDepart, type EtapeId } from "@/lib/creatorDemarrage";

/*
 * Arrivée d'un créateur (docs/PARCOURS.md, lot 3) : la liste « Pour bien démarrer » et ses deux
 * petites fenêtres. Présentation seulement ; les règles sont dans src/lib/creatorDemarrage.ts.
 */

export type LigneDepart = { etape: EtapeDepart; titre: string; detail?: string; verbe?: string; onClick?: () => void };

export function ListeDepart({ lignes, busy }: { lignes: LigneDepart[]; busy?: EtapeId | null }) {
  const t = useT();
  const faits = lignes.filter((l) => l.etape.etat === "fait").length;
  // Même compte que la phrase du haut (« Il te reste 3 étapes à faire ») : les étapes à faire.
  const reste = lignes.filter((l) => l.etape.etat === "a_faire").length;
  return (
    <ListeAccueil titre={t("Pour bien démarrer")} note={reste ? t("{n} à faire", { n: reste }) : t("{n} sur {total}", { n: faits, total: lignes.length })}>
      {lignes.map(({ etape, titre, detail, verbe, onClick }) => {
        const fait = etape.etat === "fait";
        const corps = (
          <>
            <span aria-hidden className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full", fait ? "bg-primary text-primary-foreground" : "border-[1.5px] border-faint")}>
              {fait && <Check className="h-3.5 w-3.5" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn("block text-[15px]", fait ? "font-medium text-muted-foreground" : "font-medium text-foreground")}>
                {titre}
                {fait && <span className="sr-only"> ({t("fait")})</span>}
              </span>
              {detail && <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{detail}</span>}
            </span>
            {verbe && onClick && <span className="shrink-0 rounded-full bg-field px-4 py-2.5 text-[13.5px] font-medium text-foreground">{verbe}</span>}
          </>
        );
        const cls = "flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left md:px-5";
        return onClick ? (
          <button key={etape.id} type="button" onClick={onClick} disabled={busy === etape.id} className={cn(cls, "transition-colors hover:bg-rowhover disabled:opacity-60")}>{corps}</button>
        ) : (
          <div key={etape.id} className={cls}>{corps}</div>
        );
      })}
    </ListeAccueil>
  );
}

/** Feuille du bas sur téléphone, fenêtre centrée sur ordinateur. */
export function Fenetre({ titre, detail, onClose, children }: { titre: string; detail: string; onClose: () => void; children: ReactNode }) {
  const phone = useIsPhone();
  if (!phone) return <WelcomeModal open onClose={onClose} title={titre} description={detail} className="max-w-md">{children}</WelcomeModal>;
  return (
    <IosSheet onClose={onClose} label={titre}>
      <div className="bg-surface px-5 pb-6 pt-8">
        <h2 className="text-[22px] font-medium tracking-[-0.02em] text-foreground">{titre}</h2>
        <p className="mb-4 mt-1.5 text-balance text-[14px] leading-snug text-muted-foreground">{detail}</p>
        {children}
      </div>
    </IosSheet>
  );
}

const CHAMPS: Record<ChampDepart, { label: string; aide?: string; clavier?: KeyboardKind }> = {
  phone: { label: "Téléphone", clavier: "telPerso" },
  address: { label: "Adresse", aide: "Numéro, rue, code postal, ville" },
  siren: { label: "SIREN", aide: "9 chiffres", clavier: "numeric" },
};

/** Le nom de chaque information, à traduire. */
export const nomInfo = (k: ChampDepart) => CHAMPS[k].label;

/** « Compléter » : seulement les champs vides de sa fiche. */
export function FenetreInfos({ manque, apercu, onSave, onClose }: {
  manque: ChampDepart[];
  apercu: boolean;
  /** true si c'est enregistré (la fenêtre se ferme) ; false : la saisie reste. */
  onSave: (patch: Partial<Record<ChampDepart, string>>) => Promise<boolean>;
  onClose: () => void;
}) {
  const t = useT();
  // Champs figés à l'ouverture : une lecture en direct ne fait pas sauter la saisie en cours.
  const [champs] = useState(manque);
  const [saisie, setSaisie] = useState<Partial<Record<ChampDepart, string>>>({});
  const [busy, setBusy] = useState(false);
  const [sirenFaux, setSirenFaux] = useState(false);
  const patch = patchDepart({}, saisie);
  const save = async () => {
    if (!sirenValide(saisie.siren ?? "")) return setSirenFaux(true);
    setBusy(true);
    const ok = await onSave(patch);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Fenetre titre={t("Tes informations")} detail={t("Seulement ce qui manque. Tu peux tout changer plus tard.")} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="flex flex-col gap-2.5">
          {champs.map((k) => {
            const c = CHAMPS[k];
            return (
              <label key={k} className="block rounded-xl bg-field px-3.5 py-2.5">
                <span className="block text-[12px] text-muted-foreground"><TitreChamp titre={c.label}>{t(c.label)}</TitreChamp></span>
                <input
                  {...keyboardProps(apercu && c.clavier === "telPerso" ? "tel" : c.clavier)}
                  value={saisie[k] ?? ""}
                  onChange={(e) => { setSaisie((s) => ({ ...s, [k]: e.target.value })); if (k === "siren") setSirenFaux(false); }}
                  placeholder={c.aide ? t(c.aide) : undefined}
                  aria-invalid={k === "siren" && sirenFaux ? true : undefined}
                  className="mt-0.5 !min-h-0 w-full bg-transparent text-[16px] text-foreground outline-none placeholder:text-faint"
                />
              </label>
            );
          })}
        </div>
        {champs.includes("siren") && (
          <p role={sirenFaux ? "alert" : undefined} className={cn("px-1 pt-2.5 text-[13px]", sirenFaux ? "font-medium text-foreground" : "text-muted-foreground")}>
            {sirenFaux ? t("Un SIREN a 9 chiffres. Vérifie, ou laisse vide.") : t("Pas encore de SIREN ? Laisse vide, tu l'ajouteras plus tard.")}
          </p>
        )}
        <button type="submit" disabled={busy || !Object.keys(patch).length} className="mt-5 h-12 w-full rounded-full bg-primary text-[15px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50">
          {t("Enregistrer")}
        </button>
      </form>
    </Fenetre>
  );
}

/**
 * La demande de notifications, ouverte d'elle-même à la première arrivée puis tous les 3 jours
 * (src/lib/notifIncitation.ts). Deux exemples montrent ce qu'il va recevoir, sans montant.
 */
export function FenetreNotifs({ busy, onActiver, onPlusTard, onClose }: { busy: boolean; onActiver: () => void; onPlusTard: () => void; onClose: () => void }) {
  const t = useT();
  const exemples = [
    { titre: t("Nouveau brief"), texte: t("Touche pour voir le détail."), quand: t("maintenant") },
    { titre: t("La marque a payé"), texte: t("Ton versement arrive."), quand: "9:41" },
  ];
  return (
    <Fenetre titre={t("Active les notifications")} detail={t("Dès que ton agence fait quelque chose pour toi, tu le sais.")} onClose={onClose}>
      <div aria-hidden className="flex flex-col gap-2">
        {exemples.map((e) => (
          <div key={e.titre} className="flex items-center gap-3 rounded-[20px] bg-field px-3.5 py-3">
            <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" className="h-9 w-9 shrink-0 rounded-[9px]" />
            <span className="min-w-0 flex-1 text-[14px] leading-snug text-foreground">
              <span className="block truncate font-medium">{e.titre}</span>
              <span className="block truncate">{e.texte}</span>
            </span>
            <span className="shrink-0 self-start text-[12px] text-muted-foreground">{e.quand}</span>
          </div>
        ))}
      </div>
      <button type="button" onClick={onActiver} disabled={busy} className="mt-5 h-[50px] w-full rounded-full bg-primary text-[16px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60">
        {busy ? t("Activation…") : t("Activer")}
      </button>
      <button type="button" onClick={onPlusTard} className="mt-1 h-11 w-full rounded-full text-[15px] text-muted-foreground transition-colors hover:text-foreground">
        {t("Plus tard")}
      </button>
    </Fenetre>
  );
}

/** iPhone dans Safari : les notifications n'y marchent qu'une fois l'app sur l'écran d'accueil. */
export function FenetreInstaller({ onClose }: { onClose: () => void }) {
  const t = useT();
  const gestes = [
    { icone: Share, texte: t("Dans Safari, touche « Partager »") },
    { icone: SquarePlus, texte: t("Choisis « Sur l'écran d'accueil »") },
  ];
  return (
    <Fenetre titre={t("Installe l'app")} detail={t("Ensuite, ouvre-la depuis son icône et active les notifications.")} onClose={onClose}>
      <ol className="divide-y divide-border rounded-xl bg-field">
        {gestes.map(({ icone: Icone, texte }) => (
          <li key={texte} className="flex items-center gap-3 px-4 py-3.5 text-[15px] font-medium text-foreground">
            <Icone aria-hidden className="h-5 w-5 shrink-0 text-muted-foreground" /> {texte}
          </li>
        ))}
      </ol>
    </Fenetre>
  );
}
