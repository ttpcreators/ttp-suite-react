import { useMemo } from "react";
import { AlertTriangle } from "@/components/icons";
import { titleCase } from "@/lib/utils";
import { alerteTache, nomsEcrits, type TacheEcrite } from "../../supabase/functions/_shared/tacheDiscrete.ts";

/**
 * Sous une tâche de l'agence que le créateur va lire (formulaire, fiche) : ce qu'elle dit de
 * trop (un autre créateur, une adresse mail, un montant, un taux de commission), sans jamais
 * recopier la valeur, et « Passer en interne ». Rien n'est bloqué : c'est un rappel. Même
 * détection que le contrôle quotidien (supabase/functions/_shared/tacheDiscrete.ts). Rien si
 * la tâche ne dit rien de trop.
 */
export function AlerteTacheVisible({ tache, roster, onInterne, className }: { tache: TacheEcrite; roster: string[]; onInterne: () => void; className?: string }) {
  const { text, descr, progress, subtasks, creator, creators } = tache;
  const alerte = useMemo(
    () => alerteTache({ text, descr, progress, subtasks, creator, creators }, roster, titleCase),
    [text, descr, progress, subtasks, creator, creators, roster],
  );
  if (!alerte) return null;
  const noms = nomsEcrits(tache);
  const qui = noms.length > 2 ? `${noms.length} créateurs` : noms.map(titleCase).join(" et ");
  return (
    <div role="note" className={`flex w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-wait-soft px-3.5 py-2.5 text-[12.5px] text-wait ${className ?? ""}`}>
      <span className="flex min-w-0 flex-1 items-start gap-2">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0">
          {qui} verra cette tâche : elle contient {alerte.dit}.
        </span>
      </span>
      <button
        type="button"
        onClick={onInterne}
        className="h-8 shrink-0 rounded-full bg-surface px-3.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-rowhover"
      >
        Passer en interne
      </button>
    </div>
  );
}
