import { useState } from "react";
import { Spin } from "@/components/ui/loader";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { toast } from "@/components/ui/toast";
import { igLien } from "@/lib/instagram";
import { messageRelanceIg, type EtatIgRoster } from "@/lib/igIncitation";
import { cn } from "@/lib/utils";

/**
 * Copie un texte qui n'arrive qu'après une attente (le lien demandé au serveur). Safari
 * refuse writeText après un await : ClipboardItem, créé pendant le clic, garde le geste.
 * Sinon (navigateur sans ClipboardItem à promesse), simple writeText.
 */
async function copierApres(texte: Promise<string>): Promise<boolean> {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      const blob = texte.then((s) => new Blob([s], { type: "text/plain" }));
      blob.catch(() => {});
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      return true;
    } catch {
      /* on retente plus bas */
    }
  }
  try {
    await navigator.clipboard.writeText(await texte);
    return true;
  } catch {
    return false;
  }
}

/**
 * Roster : pastille « Instagram non connecté » d'un créateur. Pour un fondateur, c'est aussi
 * le bouton « Relancer » : un court message WhatsApp avec son lien de connexion
 * (ig-connect, action « lien », réservée aux fondateurs, valable 7 jours). Texte du message :
 * messageRelanceIg (src/lib/igIncitation.ts). Si le navigateur refuse la copie, le message
 * s'affiche dans une bulle, prêt à sélectionner.
 */
export function IgRelancePastille({ nom, lang, etat, founder }: {
  nom: string;
  lang?: string | null;
  etat: Exclude<EtatIgRoster, "connecte">;
  founder: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [texte, setTexte] = useState<string | null>(null);
  const info = etat === "a_reconnecter" ? "Instagram à reconnecter (lien expiré)" : "Instagram non connecté";
  // Gris comme les autres boutons de la ligne : seul le petit point orange dit « à relancer ».
  // Rond gris, icône seule (la colonne est étroite) : seul le petit point orange dit « à relancer ».
  const pill = "relative grid size-8 shrink-0 place-items-center rounded-full bg-foreground/[0.05] text-foreground";
  const dot = <span aria-hidden className="absolute right-0.5 top-0.5 size-2 rounded-full bg-wait ring-2 ring-card" />;

  if (!founder) {
    return (
      <span title={info} aria-label={info} className={pill}>
        <PlatformIcon platform="instagram" className="h-3.5 w-3.5 text-muted-foreground" />
        {dot}
      </span>
    );
  }

  const copier = async () => {
    setBusy(true);
    const suivi = { erreur: "", message: "" };
    const promesse = igLien(nom).then((r) => {
      if ("error" in r) {
        suivi.erreur = r.error;
        throw new Error(r.error);
      }
      suivi.message = messageRelanceIg({ nom, url: r.url, lang });
      return suivi.message;
    });
    promesse.catch(() => {});
    const copie = await copierApres(promesse);
    setBusy(false);
    if (suivi.erreur) return toast(suivi.erreur, { variant: "error" });
    if (copie) return toast("Relance copiée ✓ À coller dans WhatsApp (lien valable 7 jours)");
    setTexte(suivi.message);
    toast("Message prêt : copie-le dans la bulle");
  };

  return (
    <Popover open={texte != null} onOpenChange={(o) => !o && setTexte(null)}>
      <PopoverAnchor asChild>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void copier();
          }}
          disabled={busy}
          title={`${info} · Copier la relance : message WhatsApp avec son lien de connexion (7 jours)`}
          aria-label={`${info} : copier la relance`}
          className={cn(pill, "transition-colors hover:bg-foreground/[0.09] disabled:opacity-50")}
        >
          {busy ? <Spin size={12} /> : <PlatformIcon platform="instagram" className="h-3.5 w-3.5 text-muted-foreground" />}
          {dot}
        </button>
      </PopoverAnchor>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-3" onClick={(e) => e.stopPropagation()}>
        <div className="mb-1.5 text-[12px] font-medium text-muted-foreground">Message de relance</div>
        <textarea
          readOnly
          value={texte ?? ""}
          rows={9}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Message de relance Instagram"
          className="w-full resize-none rounded-lg border border-border bg-panel px-2.5 py-2 text-[12px] leading-relaxed text-foreground"
        />
      </PopoverContent>
    </Popover>
  );
}
