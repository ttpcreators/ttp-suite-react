import type { ReactNode } from "react";
import { TitreChamp } from "@/components/ui/titre-champ";
import { etatPrevenu } from "@/lib/appareilsCreateurs";
import { useCreateursPrevenus } from "@/lib/appareilsCreateursDb";
import { cn, titleCase } from "@/lib/utils";

/*
 * Qui reçoit vraiment les notifications de l'agence (Marc, 29 déc. 2026 : « être sûr qu'ils sont
 * prévenus »). Règles : src/lib/appareilsCreateurs.ts.
 */

/** Paramètres › Activité et alertes : tous les créateurs, ceux qui ne reçoivent rien d'abord. */
export function CreateursPrevenus({ noms, children }: { noms: string[]; children: (compte: string, liste: ReactNode) => ReactNode }) {
  const liste = useCreateursPrevenus(noms);
  if (!liste?.length) return null;
  return children(
    `${liste.filter((p) => p.appareils.length).length} sur ${liste.length}`,
    <ul className="divide-y divide-border">
      {liste.map((p) => (
        <li key={p.nom} className="flex min-h-11 items-center justify-between gap-4 text-[14px]">
          <span className="min-w-0 truncate text-foreground">{titleCase(p.nom)}</span>
          <span className={cn("shrink-0 text-[13px]", p.appareils.length ? "text-muted-foreground" : "font-medium text-foreground")}>{etatPrevenu(p)}</span>
        </li>
      ))}
    </ul>,
  );
}

/** La même information dans la fiche d'un créateur, avec ses coordonnées. */
export function LigneNotifications({ nom, className }: { nom: string; className?: string }) {
  const p = useCreateursPrevenus([nom])?.[0];
  if (!p) return null;
  return (
    <div className={className}>
      <div className="min-w-0 flex-1">
        <div className="text-[12px] text-muted-foreground"><TitreChamp>Notifications</TitreChamp></div>
        <div className="truncate text-sm max-md:text-[15px]">{etatPrevenu(p)}</div>
      </div>
    </div>
  );
}
