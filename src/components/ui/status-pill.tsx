import type { ReactNode } from "react";
import { TONE_PILL, type StatusTone } from "@/lib/statusTone";
import { cn } from "@/lib/utils";

/**
 * Pastille de statut unique de l'app (« Payé », « En attente », « En retard »…).
 * Petite capsule pleine, texte blanc : un sens par couleur
 * (voir lib/statusTone.ts). `dot` ajoute un point devant le libellé.
 */
export function StatusPill({
  tone,
  children,
  icon,
  dot,
  size = "sm",
  className,
  title,
}: {
  tone: StatusTone;
  children: ReactNode;
  icon?: ReactNode;
  dot?: boolean;
  size?: "xs" | "sm" | "md";
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full font-medium leading-none",
        size === "xs" ? "h-5 px-2 text-[11px]" : size === "md" ? "h-6 px-2.5 text-[12px]" : "h-[22px] px-2 text-[12px]",
        TONE_PILL[tone],
        className,
      )}
    >
      {dot ? <span aria-hidden className={"h-1.5 w-1.5 rounded-full bg-current"} /> : null}
      {icon}
      {children}
    </span>
  );
}
