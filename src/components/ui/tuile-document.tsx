import { Clapperboard, FileSignature, FileText, ChartColumn, LayoutGrid, PencilLine, ReceiptText, type LucideIcon } from "@/components/icons";
import { TuileVive } from "@/components/ui/tuile-vive";
import type { Teinte } from "@/lib/teintes";
import { cn } from "@/lib/utils";

/** L'icône et la teinte de chaque sorte de document, les mêmes chez l'agence et chez le créateur. */
const SORTES: Record<string, [LucideIcon, Teinte]> = {
  contenu: [Clapperboard, "rose"],
  brief: [PencilLine, "orange"],
  mediakit: [LayoutGrid, "violet"],
  facture: [ReceiptText, "vert"],
  stats: [ChartColumn, "bleu"],
  contract: [FileSignature, "indigo"],
};
export const teinteDocument = (type: string): Teinte => SORTES[type]?.[1] ?? "gris";

/** Téléphone : un document dans une liste, reconnu à sa couleur (contrat, facture, media kit…). */
export function TuileDocument({ type, className }: { type: string | null | undefined; className?: string }) {
  const [icone, teinte] = SORTES[type ?? ""] ?? [FileText, "gris" as Teinte];
  return <TuileVive icon={icone} teinte={teinte} className={cn("h-[42px] w-[42px] rounded-[12px]", className)} />;
}
