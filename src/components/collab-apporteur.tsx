import { useState } from "react";
import { toast } from "@/components/ui/toast";
import { mergeAppStateKey, useAppState, type AppState } from "@/lib/appState";
import { APPORTEURS, type Apporteur } from "@/lib/apporteurs";
import { cn } from "@/lib/utils";

/**
 * « Apporté par » d'une collab (lot 4, 2026-12-01), dans la carte dépliée de la page Collabs :
 * Gianni, Marc, Alfred, demande entrante ou le créateur. Gardé dans le blob agence
 * `collabApporteur` (clé = id) ; sert aux résultats du mois (page Objectifs).
 */
export function CollabApporteur({ collabId }: { collabId: string }) {
  const { data: all } = useAppState<Record<string, Apporteur>>((s: AppState) => (s.collabApporteur as Record<string, Apporteur> | undefined) ?? {});
  const [local, setLocal] = useState<Apporteur | null | undefined>(undefined);
  const value = local !== undefined ? local : all?.[collabId] ?? null;

  const choose = async (a: Apporteur) => {
    const next = value === a ? null : a;
    setLocal(next);
    const ok = next ? await mergeAppStateKey("collabApporteur", { [collabId]: next }) : await mergeAppStateKey("collabApporteur", {}, [collabId]);
    if (!ok) {
      setLocal(undefined);
      toast("Non enregistré, réessaie");
    }
  };

  return (
    <div className="mt-3 border-t border-border pt-3">
      <div className="mb-1.5 px-2 text-[11px] font-semibold text-foreground">Apporté par</div>
      <div className="flex flex-wrap gap-1 px-2">
        {APPORTEURS.map((a) => (
          <button
            key={a.value}
            type="button"
            onClick={() => void choose(a.value)}
            aria-pressed={value === a.value}
            className={cn("h-7 rounded-full border px-2.5 text-[11px] font-medium transition-colors", value === a.value ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-rowhover hover:text-foreground")}
          >
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}
