import { useState } from "react";
import { Overlay } from "@/components/mobile/ios-sheet";
import { TitreFeuille } from "@/components/ui/titre-feuille";
import { lienContenu } from "@/lib/contenuEnvoye";
import { useT } from "@/lib/i18n";
import { TONE_TEXT } from "@/lib/statusTone";
import { cn } from "@/lib/utils";

/**
 * Rendre un contenu par lien (WeTransfer, Drive…) : une vidéo dépasse vite les 25 Mo d'un envoi
 * direct. Le lien arrive dans les dépôts de l'agence, comme un fichier (`deposerContenuEnvoye`).
 */
export function EnvoiLien({ marque, note, onSend, onClose }: {
  marque: string;
  /** Pourquoi la feuille s'ouvre seule : « Ta vidéo fait 38 Mo… ». */
  note?: string;
  onSend: (url: string) => Promise<boolean>; onClose: () => void;
}) {
  const t = useT();
  const [lien, setLien] = useState("");
  const [illisible, setIllisible] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const envoyer = async () => {
    const url = lienContenu(lien);
    if (!url) return setIllisible(true);
    setOccupe(true);
    if (await onSend(url)) onClose();
    else setOccupe(false);
  };
  return (
    <Overlay onClose={onClose} label={t("Envoyer un lien")} className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 p-4">
      <form
        noValidate
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!occupe) void envoyer();
        }}
        className="flex w-full max-w-md flex-col gap-4 rounded-[24px] bg-surface p-5 shadow-pop"
      >
        <div>
          <TitreFeuille>{t("Envoyer un lien")}</TitreFeuille>
          {(note || marque) && <p role={note ? "alert" : undefined} className="mt-1 text-[15px] leading-snug text-muted-foreground">{note || marque}</p>}
        </div>
        <div>
          <input
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={lien}
            onChange={(e) => {
              setLien(e.target.value);
              setIllisible(false);
            }}
            placeholder={t("Colle le lien WeTransfer ou Drive")}
            aria-label={t("Colle le lien WeTransfer ou Drive")}
            aria-invalid={illisible || undefined}
            className={cn("h-12 w-full rounded-[16px] border border-border bg-field px-4 text-[16px] text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring", illisible && "ring-2 ring-wait")}
          />
          {illisible && <p role="alert" className={cn("mt-1.5 px-1 text-[13px]", TONE_TEXT.wait)}>{t("Lien illisible")}</p>}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-12 flex-1 rounded-full bg-field text-[16px] font-medium text-foreground transition-colors hover:bg-rowhover">{t("Annuler")}</button>
          <button type="submit" disabled={occupe || !lien.trim()} className="h-12 flex-1 rounded-full bg-primary text-[16px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60">{occupe ? t("Envoi…") : t("Envoyer")}</button>
        </div>
      </form>
    </Overlay>
  );
}
