import { useState } from "react";
import { Check } from "@/components/icons";
import { HelpTip } from "@/components/ui/help-tip";
import { toast } from "@/components/ui/toast";
import { mergeAppStateKey, useAppState, type AppState } from "@/lib/appState";
import { CONFORMITE, conformiteEtat, type ConformiteCoche, type ConformiteKey } from "@/lib/conformite";
import { cn } from "@/lib/utils";

/**
 * Check-list loi influence d'une collab (lot 3, 2026-12-01), dans la carte dépliée de la page
 * Collabs. Coches gardées dans le blob agence `collabConformite` (clé = id de la collab).
 */
export function CollabConformite({ collabId, montantHt }: { collabId: string; montantHt: number }) {
  const { data: all } = useAppState<Record<string, ConformiteCoche>>((s: AppState) => (s.collabConformite as Record<string, ConformiteCoche> | undefined) ?? {});
  const [local, setLocal] = useState<ConformiteCoche | null>(null);
  const coche = local ?? all?.[collabId] ?? {};
  const etat = conformiteEtat(coche, montantHt);

  const toggle = async (key: ConformiteKey) => {
    const next = { ...coche, [key]: !coche[key] };
    setLocal(next);
    if (!(await mergeAppStateKey("collabConformite", { [collabId]: next }))) {
      setLocal(null);
      toast("Non enregistré, réessaie");
    }
  };

  return (
    <div className="mt-3 border-t border-border pt-3">
      <div className="mb-1.5 flex items-center gap-1.5 px-2 text-[11px] font-semibold text-foreground">
        Loi influence · {etat.faits}/{etat.total}
        <HelpTip title="Check-list loi influence">
          <p>Les points de la loi du 9 juin 2023 à vérifier pour chaque collab. Ce n'est pas un avis juridique : en cas de doute, demande au juriste.</p>
        </HelpTip>
      </div>
      {etat.bloquant && <div className="mx-2 mb-1.5 rounded-lg bg-dangersoft px-2.5 py-1.5 text-[11px] font-medium text-dangertext">{etat.bloquant}</div>}
      <ul className="flex flex-col gap-0.5">
        {CONFORMITE.map((i) => (
          <li key={i.key}>
            <button
              type="button"
              onClick={() => void toggle(i.key)}
              title={i.aide}
              className={cn("flex w-full items-start gap-2 rounded-md px-2 py-1 text-left text-[11px] transition-colors hover:bg-rowhover", coche[i.key] ? "text-muted-foreground" : "text-foreground")}
            >
              <span className={cn("mt-px grid h-3.5 w-3.5 shrink-0 place-items-center rounded border", coche[i.key] ? "border-signal bg-signal text-white" : "border-border")}>
                {coche[i.key] && <Check className="h-2.5 w-2.5" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn(coche[i.key] && "line-through decoration-faint")}>{i.label}</span>
                <span className="block text-[10px] leading-snug text-faint">{i.aide}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
