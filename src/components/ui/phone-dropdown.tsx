import { CarteAction, ListeActions } from "@/components/ui/carte-action";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { useState, type ReactNode } from "react";
import { Check, ChevronDown } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

/*
 * Téléphone : un menu déroulant à la place d'une rangée qui défile (Marc, déc. 2026 : « je dois
 * glisser, je préfère un dropdown », partout sur mobile, côté créateur aussi). Le bouton montre
 * le choix en cours ; un appui ouvre la liste complète. Utilisé par Tabs (4 onglets ou plus),
 * la barre des dossiers de Mails et les vues du Planning.
 */

export type DropItem = {
  value: string;
  label: string;
  /** Libellé du bouton quand cette ligne est choisie, s'il faut plus court. */
  court?: string;
  count?: number;
  /** Petit carré ou point de couleur (classe Tailwind). */
  dot?: string;
  dotColor?: string;
  icon?: ReactNode;
  disabled?: boolean;
  /** Trait de séparation avant cette ligne. */
  section?: boolean;
  /** Coché en plus du choix principal (second réglage rangé dans la même liste). */
  coche?: boolean;
};

export function PhoneDropdown({ items, value, onChange, label, className, dark = false }: {
  items: DropItem[];
  value: string;
  onChange: (v: string) => void;
  /** Nom de la liste, lu par VoiceOver (déjà traduit côté créateur). */
  label: string;
  className?: string;
  /** Bouton noir (choix principal d'une page) au lieu du blanc. */
  dark?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const cur = items.find((it) => it.value === value);
  const dot = (it: DropItem, cls: string) =>
    it.dot || it.dotColor ? <span aria-hidden className={cn(cls, it.dot)} style={it.dotColor ? { background: it.dotColor } : undefined} /> : null;
  const ios = useIosPhone();
  const bouton = (
    <button
      type="button"
      {...(ios ? { onClick: () => setOpen(true), "aria-haspopup": "dialog" as const } : {})}
      aria-label={cur ? `${label} : ${cur.label}` : label}
      className={cn(
        "flex h-9 min-w-0 max-w-full items-center gap-1.5 rounded-full px-3.5 text-[14px] font-medium transition-colors",
        dark ? "bg-primary text-primary-foreground iphone:bg-surface iphone:text-foreground" : "bg-surface text-foreground",
        className,
      )}
    >
      {cur && dot(cur, "size-2 shrink-0 rounded-full")}
      {cur?.icon}
      <span className="truncate">{cur?.court ?? cur?.label ?? label}</span>
      {cur?.count != null && <span className="tabular-nums opacity-60">{cur.count}</span>}
      <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
    </button>
  );
  // iPhone : la même carte que les menus et les confirmations.
  if (ios)
    return (
      <>
        {bouton}
        {open && (
          <CarteAction onClose={() => setOpen(false)} label={label}>
            <ListeActions
              title={label}
              onClose={() => setOpen(false)}
              actions={items.map((it) => ({
                key: it.value, label: it.label, note: it.count, visuel: it.icon, dot: it.dot, dotColor: it.dotColor, section: it.section, disabled: it.disabled,
                selected: it.value === value || !!it.coche,
                onClick: () => { setOpen(false); onChange(it.value); },
              }))}
            />
          </CarteAction>
        )}
      </>
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{bouton}</PopoverTrigger>
      <PopoverContent align="start" className="max-h-[60vh] w-64 overflow-y-auto rounded-[22px] p-1.5">
        <div role="listbox" aria-label={label}>
          {items.map((it) => {
            const on = it.value === value || !!it.coche;
            return (
              <div key={it.value}>
                {it.section && <div aria-hidden className="mx-2 my-1 h-px bg-border" />}
                <button
                  type="button"
                  role="option"
                  aria-selected={on}
                  disabled={it.disabled}
                  onClick={() => { onChange(it.value); setOpen(false); }}
                  className={cn(
                    "flex h-11 w-full items-center gap-2.5 rounded-[16px] px-3 text-left text-[15px] transition-colors hover:bg-rowhover disabled:text-faint",
                    on ? "font-semibold text-foreground" : "text-foreground",
                  )}
                >
                  {dot(it, "size-2.5 shrink-0 rounded-[3px]")}
                  {it.icon}
                  <span className="min-w-0 flex-1 truncate">{it.label}</span>
                  {it.count != null && <span className="tabular-nums text-muted-foreground">{it.count}</span>}
                  {on && <Check className="h-4 w-4 shrink-0" />}
                </button>
              </div>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
