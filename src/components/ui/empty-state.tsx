import type { ComponentType, ReactNode } from "react";
import { insecable } from "@/lib/typo";
import { cn } from "@/lib/utils";

/*
 * Page ou liste vide (tour visuel du 22/12) : une seule façon de le dire dans toute l'app.
 * Une icône sobre dans un rond gris, une phrase courte, une ligne d'aide si besoin et, quand
 * il y a quelque chose à faire, un bouton bleu. Carte blanche de 20 px (sans pointillés) ;
 * `bare` pour l'afficher dans une carte qui existe déjà (volet de lecture, colonne).
 */
export function EmptyState({ icon: Icon, title, text, action, bare = false, className }: {
  icon?: ComponentType<{ className?: string }>;
  title: string;
  text?: ReactNode;
  action?: { label: string; onClick: () => void };
  bare?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-1.5 px-6 py-10 text-center", !bare && "rounded-[20px] bg-surface", className)}>
      {Icon && (
        <span className="mb-2 grid h-14 w-14 place-items-center rounded-full bg-field">
          <Icon className="h-6 w-6 text-muted-foreground" />
        </span>
      )}
      <p className="text-pretty text-[17px] font-medium leading-snug text-foreground">{title}</p>
      {text && <p className="max-w-[360px] text-pretty text-[14px] leading-snug text-muted-foreground">{typeof text === "string" ? insecable(text) : text}</p>}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="mt-3 flex h-10 items-center rounded-[14px] bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 max-sm:h-11"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
