import { FolderOpen } from "@/components/icons";
import type { ActionItem } from "@/components/ui/action-menu";
import { DriveIcon } from "@/components/ui/canal-icons";
import { openExternal } from "@/lib/openLater";

/** « Voir dans Drive » dans le menu d'un fichier ; rien tant qu'il n'y est pas. */
export const actionDrive = (lien: string): ActionItem[] => (lien ? [{ key: "drive", label: "Voir dans Drive", icon: FolderOpen, onClick: () => openExternal(lien) }] : []);

/** Documents : le dossier de l'agence dans Drive, à côté des autres ; rien tant que la copie n'est pas en service. */
export function CarteDrive({ dossier }: { dossier: string }) {
  if (!dossier) return null;
  return (
    <button type="button" onClick={() => openExternal(dossier)} className="flex items-center gap-4 rounded-[24px] bg-surface p-4 text-left transition-colors hover:bg-rowhover">
      <span className="shrink-0 pr-1"><span className="grid h-18 w-14 place-items-center"><DriveIcon className="h-9 w-10" /></span></span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-titre text-foreground">Google Drive</span>
        <span className="block text-[11px] text-faint">Rangé par créateur</span>
      </span>
    </button>
  );
}
