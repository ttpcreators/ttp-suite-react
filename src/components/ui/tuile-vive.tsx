import type { LucideIcon } from "@/components/icons";
import type { Teinte } from "@/lib/teintes";
import { cn } from "@/lib/utils";

/** L'icône d'une page, blanche sur sa couleur, comme dans Réglages sur iPhone (couleurs : `teintes.ts`). */
export function TuileVive({ icon: Icon, teinte, className }: { icon: LucideIcon; teinte: Teinte; className?: string }) {
  return (
    <span aria-hidden className={cn("tuile-vive grid h-[30px] w-[30px] shrink-0 place-items-center rounded-[9px]", `t-${teinte}`, className)}>
      <Icon className="h-[19px] w-[19px]" strokeWidth={1.7} />
    </span>
  );
}
