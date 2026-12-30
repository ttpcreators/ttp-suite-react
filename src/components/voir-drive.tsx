import { FolderOpen } from "@/components/icons";
import type { ActionItem } from "@/components/ui/action-menu";
import { openExternal } from "@/lib/openLater";

/** « Voir dans Drive » dans le menu d'un fichier ; rien tant qu'il n'y est pas. */
export const actionDrive = (lien: string): ActionItem[] => (lien ? [{ key: "drive", label: "Voir dans Drive", icon: FolderOpen, onClick: () => openExternal(lien) }] : []);

/** Le dossier de l'agence dans Drive, en un geste ; rien tant que la copie n'est pas en service. */
export function BoutonDrive({ dossier }: { dossier: string }) {
  if (!dossier) return null;
  return (
    <button
      type="button"
      onClick={() => openExternal(dossier)}
      className="flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover max-md:min-h-11"
    >
      <FolderOpen className="h-4 w-4 text-muted-foreground" /> Drive
    </button>
  );
}
