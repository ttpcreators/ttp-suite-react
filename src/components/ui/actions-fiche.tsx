import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { MoreHorizontal, type LucideIcon } from "@/components/icons";
import { carreAction } from "@/components/ui/carre-action";
import { ActionMenu, type ActionItem } from "@/components/ui/action-menu";

function Dessin({ icone: Icone, mot }: { icone: LucideIcon; mot: string }): ReactNode {
  return (
    <>
      <Icone className="h-[22px] w-[22px]" />
      <span className="max-w-full truncate leading-none">{mot}</span>
    </>
  );
}

export type ActionFiche = { mot: string; nom?: string; icone: LucideIcon; onClick: () => void };

/**
 * Téléphone : les actions d'une fiche, en carrés de même taille sous la carte du haut (Marc,
 * 30 déc. 2026 : des mots gris alignés en bas « font vide »). Le bouton principal reste seul, en
 * bleu, dans le pied de la fiche. `plus` : les actions rares, derrière « Plus ».
 */
export function ActionsFiche({ actions, plus = [], className }: { actions: ActionFiche[]; plus?: ActionItem[]; className?: string }) {
  const n = actions.length + (plus.length ? 1 : 0);
  return (
    <div className={cn("grid gap-2", className)} style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
      {actions.map((a) => (
        <button key={a.mot} type="button" onClick={a.onClick} aria-label={a.nom} className={carreAction()}>
          <Dessin icone={a.icone} mot={a.mot} />
        </button>
      ))}
      {plus.length > 0 && (
        <ActionMenu items={plus} buttonClassName={carreAction("verre", "w-full")} label="Plus d'actions">
          <Dessin icone={MoreHorizontal} mot="Plus" />
        </ActionMenu>
      )}
    </div>
  );
}
