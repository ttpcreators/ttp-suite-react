import type { LucideIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * L'icône au début d'une ligne : le dessin seul, au trait, de la couleur du texte, comme dans WhatsApp (Marc,
 * 31 déc. 2026 : les carrés de couleur « font IA »). Sa case fait 30 px, les textes d'une liste restent alignés.
 */
export function IconeLigne({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return (
    <span aria-hidden className={cn("grid h-[30px] w-[30px] shrink-0 place-items-center text-foreground", className)}>
      <Icon className="h-6 w-6" strokeWidth={1.6} />
    </span>
  );
}
