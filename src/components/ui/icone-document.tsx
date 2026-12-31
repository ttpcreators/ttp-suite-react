import { Clapperboard, FileSignature, FileText, ChartColumn, LayoutGrid, PencilLine, ReceiptText, type LucideIcon } from "@/components/icons";
import { IconeLigne } from "@/components/ui/icone-ligne";

/** L'icône de chaque sorte de document, la même chez l'agence et chez le créateur. */
const SORTES: Record<string, LucideIcon> = {
  contenu: Clapperboard,
  brief: PencilLine,
  mediakit: LayoutGrid,
  facture: ReceiptText,
  stats: ChartColumn,
  contract: FileSignature,
};

/** Téléphone : un document dans une liste, reconnu à son dessin (contrat, facture, media kit…). */
export function IconeDocument({ type, className }: { type: string | null | undefined; className?: string }) {
  return <IconeLigne icon={SORTES[type ?? ""] ?? FileText} className={className} />;
}
