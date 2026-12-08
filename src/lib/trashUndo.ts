import { toast } from "@/components/ui/toast";
import { undoTrash } from "@/lib/trash";

/*
 * « Annuler après coup » (principe Apple « Agency », Marc, 8 déc. 2026) : une mise à la
 * corbeille ne demande plus confirmation avant ; le toast propose « Annuler » quelques
 * secondes, qui remet la ligne en base puis dans la page (`onRestored`).
 */
export function toastTrashed(table: string, id: string, onRestored: () => void, message = "Déplacé dans la corbeille") {
  toast(message, {
    variant: "success",
    duration: 6000,
    action: {
      label: "Annuler",
      onClick: () => {
        void undoTrash(table, id).then((r) => {
          if (r === "ok" || r === "partial" || r === "unlinked") {
            onRestored();
            toast(r === "unlinked" ? "Remis, mais une partie de ses liens manque" : "Remis ✓");
          } else toast("Impossible d'annuler : restaure-le depuis la Corbeille", { variant: "error" });
        });
      },
    },
  });
}
