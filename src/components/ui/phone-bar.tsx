import { createPortal } from "react-dom";
import { ActionMenu, type ActionItem } from "@/components/ui/action-menu";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { useNavActionSlot } from "@/lib/navAction";
import { cn } from "@/lib/utils";

/*
 * Affichage téléphone de l'espace agence : en-têtes et filtres compacts, pour que la liste
 * commence dans le premier écran (demande de Marc, 2026-10-24). Rien ici ne s'affiche sur
 * ordinateur.
 *   • PhoneMenu   : les actions secondaires d'une page montent dans la barre de titre, en « ⋯ ».
 *   • PhoneStrip  : les chiffres clés en bande qui défile, au lieu d'une grille de cases.
 */

/** « ⋯ » dans la barre de titre (téléphone) : les actions secondaires de la page. */
export function PhoneMenu({ items }: { items: ActionItem[] }) {
  const slot = useNavActionSlot(true);
  if (!slot || !items.length) return null;
  return createPortal(<ActionMenu items={items} buttonClassName="h-11 w-11 text-foreground" />, slot);
}

export type StripItem = { label: string; value: string; tone?: string; active?: boolean; onClick?: () => void };

/**
 * Chiffres clés du téléphone, style B (déc. 2026) : UNE carte blanche très arrondie, grands
 * chiffres fins sans filets. Tout tient dans l'écran : 2 ou 3 colonnes, 4 chiffres en 2 × 2.
 * Une case cliquable reste un bouton ; la case choisie prend un fond gris.
 */
export function PhoneStrip({ items, className }: { items: StripItem[]; className?: string }) {
  const cols = items.length === 4 ? 2 : Math.min(items.length, 3);
  return (
    <div
      className={cn("tuiles grid gap-1 rounded-[24px] bg-surface p-1.5", className)}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {items.map((it) => {
        const body = (
          <>
            <span className="line-clamp-2 text-[12px] leading-tight text-muted-foreground">{it.label}</span>
            <span className={cn("mt-1 block truncate text-[26px] font-extralight leading-none tabular-nums tracking-[-0.03em] text-foreground", it.tone)}>{it.value}</span>
          </>
        );
        const cls = cn(
          "flex min-w-0 flex-col justify-between gap-1 rounded-[20px] px-3 py-2.5 text-left transition-colors",
          it.active ? "bg-field" : it.onClick && "hover:bg-rowhover",
        );
        return it.onClick ? (
          <button key={it.label} type="button" onClick={it.onClick} aria-pressed={it.active} className={cls}>{body}</button>
        ) : (
          <div key={it.label} className={cls}>{body}</div>
        );
      })}
    </div>
  );
}

/** Vrai sur téléphone : pratique pour choisir entre la version compacte et celle d'ordinateur. */
export const usePhoneLayout = useIosPhone;
