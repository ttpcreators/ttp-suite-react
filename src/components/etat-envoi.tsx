import { CheckCheck, Send } from "@/components/icons";
import { fmtDay, fmtDayTime } from "@/lib/dates";
import { phraseRecu, type Envoi } from "@/lib/envois";
import { cn } from "@/lib/utils";

/**
 * Où en est un document envoyé par lien, sous sa facture ou son contrat : « Reçue par Julie Martin · 30 déc. », ou
 * « Envoyée · 28 déc. ». `entier` (dans une fiche) : à qui, et l'heure. `recuSeul` : la pastille dit déjà « Envoyé ».
 */
export function EtatEnvoi({ envoi: e, entier, recuSeul, className }: { envoi: Envoi | undefined; entier?: boolean; recuSeul?: boolean; className?: string }) {
  if (!e?.envoye_le || (recuSeul && !e.recu_le)) return null;
  const f = e.type === "facture" ? "e" : "", quand = entier ? fmtDayTime : fmtDay;
  const ligne = cn("flex min-w-0 gap-1.5 text-[13px] leading-snug", entier ? "items-start" : "items-center");
  return (
    <div className={cn("grid min-w-0 gap-1.5", className)}>
      {(entier || !e.recu_le) && (
        <span className={cn(ligne, "text-muted-foreground")}><Send aria-hidden className={cn("h-3.5 w-3.5 shrink-0", entier && "mt-0.5")} /><span className={entier ? "min-w-0 [overflow-wrap:anywhere]" : "truncate"}>{[`Envoyé${f}${entier && e.destinataire ? ` à ${e.destinataire}` : ""}`, quand(e.envoye_le)].join(" · ")}</span></span>
      )}
      {e.recu_le && (
        <span className={cn(ligne, "text-foreground")}><CheckCheck aria-hidden className="h-4 w-4 shrink-0 text-[var(--progres)]" /><span className={entier ? "min-w-0 [overflow-wrap:anywhere]" : "truncate"}>{phraseRecu(e, quand)}</span></span>
      )}
    </div>
  );
}
