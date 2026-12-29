import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { useEdgeFade } from "@/lib/useEdgeFade";
import { useT } from "@/lib/i18n";
import { useIsPhone } from "@/lib/iosUi";
import { PhoneDropdown } from "./phone-dropdown";

/**
 * Onglets animés réutilisables (agence + créateur). Porté depuis un composant
 * 21st.dev : on GARDE sa logique `useTabs` (a11y clavier ← → Home/End, activation
 * auto/manuelle) et l'indicateur GLISSANT (spring), mais habillé avec NOS tokens
 * (panel/surface/primary) au lieu des couleurs codées en dur. Barre seule par
 * défaut ; passe `renderPanel` pour afficher un panneau animé sous les onglets.
 */

const INDICATOR = { type: "spring", stiffness: 620, damping: 42, mass: 0.35 } as const;
const PANEL = { type: "spring", stiffness: 460, damping: 38, mass: 0.8 } as const;
const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

export type TabItem = {
  value: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  /** Compteur affiché après le libellé (ex. nombre d'éléments filtrés). */
  count?: number;
  /** Pastille de couleur avant le libellé (classe Tailwind, ex. "bg-signal"). */
  dot?: string;
  /** Pastille de couleur en valeur CSS (ex. "var(--chart-1)"), quand aucune classe n'existe. */
  dotColor?: string;
  /** Masque le libellé (l'icône reste) : toujours, ou seulement sur mobile. */
  hideLabel?: "always" | "mobile";
};
export type TabsActivation = "automatic" | "manual";

type UseTabsOptions = {
  items: TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  activation?: TabsActivation;
};

export function useTabs({ items, value: controlled, defaultValue, onValueChange, activation = "automatic" }: UseTabsOptions) {
  const base = useId();
  const nodes = useRef(new Map<string, HTMLButtonElement>());
  const direction = useRef(1);
  const [internal, setInternal] = useState(() => defaultValue ?? items.find((i) => !i.disabled)?.value ?? items[0]?.value ?? "");
  const value = controlled ?? internal;
  const emit = useRef(onValueChange);
  emit.current = onValueChange;

  const select = useCallback(
    (next: string) => {
      if (next === value) return;
      const from = items.findIndex((i) => i.value === value);
      const to = items.findIndex((i) => i.value === next);
      direction.current = to < from ? -1 : 1;
      if (controlled === undefined) setInternal(next);
      emit.current?.(next);
    },
    [controlled, items, value],
  );

  const focusAt = useCallback((i: number) => { const item = items[i]; if (item) nodes.current.get(item.value)?.focus(); }, [items]);
  const nextEnabled = useCallback(
    (from: number, dir: number) => {
      const n = items.length;
      let i = from < 0 ? 0 : from;
      for (let k = 0; k < n; k += 1) { i = (i + dir + n) % n; if (!items[i].disabled) return i; }
      return from;
    },
    [items],
  );
  const endStop = useCallback(
    (dir: number) => {
      const n = items.length;
      if (dir > 0) { for (let i = 0; i < n; i += 1) if (!items[i].disabled) return i; }
      else { for (let i = n - 1; i >= 0; i -= 1) if (!items[i].disabled) return i; }
      return 0;
    },
    [items],
  );

  const getTabProps = useCallback(
    (item: TabItem, index: number) => ({
      id: `${base}-tab-${item.value}`,
      role: "tab" as const,
      type: "button" as const,
      "aria-selected": item.value === value,
      "aria-controls": `${base}-panel-${item.value}`,
      "aria-disabled": item.disabled ? (true as const) : undefined,
      tabIndex: item.value === value ? 0 : -1,
      ref: (node: HTMLButtonElement | null) => { if (node) nodes.current.set(item.value, node); else nodes.current.delete(item.value); },
      onClick: () => { if (!item.disabled) select(item.value); },
      onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          const to = nextEnabled(index, e.key === "ArrowRight" ? 1 : -1);
          focusAt(to);
          if (activation === "automatic") select(items[to].value);
        } else if (e.key === "Home" || e.key === "End") {
          e.preventDefault();
          const to = endStop(e.key === "Home" ? 1 : -1);
          focusAt(to);
          if (activation === "automatic") select(items[to].value);
        } else if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (!item.disabled) select(item.value);
        }
      },
    }),
    [activation, base, endStop, focusAt, items, nextEnabled, select, value],
  );

  const getPanelProps = useCallback(
    (panelValue: string) => ({ id: `${base}-panel-${panelValue}`, role: "tabpanel" as const, "aria-labelledby": `${base}-tab-${panelValue}`, tabIndex: 0 }),
    [base],
  );

  return { value, select, direction: direction.current, tabListProps: { role: "tablist" as const, "aria-orientation": "horizontal" as const }, getTabProps, getPanelProps };
}

export type TabsProps = {
  items: TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  activation?: TabsActivation;
  renderPanel?: (value: string) => ReactNode;
  label?: string;
  className?: string;
  panelClassName?: string;
  /** "md" (défaut) : barre de page. "sm" : version compacte (dans une carte, un graphique…). "lg" : grand sélecteur d'outil (haut de page). */
  size?: "sm" | "md" | "lg";
  /** Occupe toute la largeur, onglets répartis à parts égales. */
  fullWidth?: boolean;
  /** Passe à la ligne à toutes les tailles (filtres à nombreuses options) au lieu de défiler. */
  wrap?: boolean;
};

export function Tabs({ items, value, defaultValue, onValueChange, activation = "automatic", renderPanel, label: labelProp, className = "", panelClassName = "", size = "md", fullWidth: large = false, wrap = false }: TabsProps) {
  const t = useT();
  const label = labelProp ?? t("Onglets");
  const sm = size === "sm";
  const lg = size === "lg";
  const tabs = useTabs({ items, value, defaultValue, onValueChange, activation });
  const reduced = useReducedMotion();
  // Barre qui défile : fondu sur le bord qui cache encore des onglets (rien de coupé net).
  const { ref: rowRef, style: fadeStyle } = useEdgeFade();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const placedFor = useRef(-1);
  const [ind, setInd] = useState({ x: 0, y: 0, width: 0, height: 0, ready: false });
  const selectedIndex = items.findIndex((i) => i.value === tabs.value);
  // Téléphone, 4 onglets ou plus (sauf barre pleine largeur, faite pour tenir) : menu déroulant
  // au lieu d'une rangée qui défile ou passe à la ligne (Marc, déc. 2026).
  const phone = useIsPhone();
  const asDropdown = phone && !large && items.length >= 4;
  // Téléphone : la barre prend la largeur de la page (onglets à parts égales), comme un sélecteur
  // d'iOS. Réduite à des icônes (affichage liste ou colonnes), elle garde sa taille.
  const etiree = phone && !large && !wrap && items.every((i) => !i.hideLabel);
  const fullWidth = large || etiree;

  useIso(() => {
    const node = tabRefs.current[selectedIndex];
    if (!node) return;
    // x/y + largeur/hauteur : sur mobile la barre peut passer à la ligne (flex-wrap),
    // l'indicateur suit donc aussi la position verticale de l'onglet actif.
    const read = () => setInd((prev) => (prev.x === node.offsetLeft && prev.y === node.offsetTop && prev.width === node.offsetWidth && prev.height === node.offsetHeight && prev.ready ? prev : { x: node.offsetLeft, y: node.offsetTop, width: node.offsetWidth, height: node.offsetHeight, ready: true }));
    read();
    const row = rowRef.current;
    if (!row) return;
    // Barre qui défile : l'onglet actif reste visible (sans faire défiler la page). La barre
    // s'arrête au début d'un onglet entier (le précédent, s'il tient) : jamais un mot coupé à gauche.
    // Pour le dernier onglet, la barre ne défile pas assez loin : on ajoute la marge qui manque à
    // droite. Placée une fois par onglet (pas à chaque rendu, le doigt reste libre), puis refaite
    // quand la police arrive (les onglets changent alors de largeur).
    const place = (smooth: boolean, force: boolean) => {
      row.style.paddingInlineEnd = "";
      const shown = node.offsetLeft >= row.scrollLeft && node.offsetLeft + node.offsetWidth <= row.scrollLeft + row.clientWidth;
      if (row.scrollWidth <= row.clientWidth || (shown && !force)) return false;
      const prev = tabRefs.current[selectedIndex - 1];
      const fits = prev && node.offsetLeft + node.offsetWidth - prev.offsetLeft <= row.clientWidth;
      const left = Math.max(0, selectedIndex === 0 ? 0 : (fits ? prev.offsetLeft : node.offsetLeft) - 4);
      const short = left - (row.scrollWidth - row.clientWidth);
      if (short > 0) row.style.paddingInlineEnd = `${parseFloat(getComputedStyle(row).paddingInlineEnd) + short}px`;
      // La marge ajoutée n'est parfois prise en compte qu'après quelques images : on attend
      // que la barre puisse défiler jusque-là (10 images au plus) avant de la faire défiler.
      const go = (tries: number) => {
        if (placedFor.current !== selectedIndex) return;
        if (row.scrollWidth - row.clientWidth < left - 1 && tries > 0) {
          requestAnimationFrame(() => go(tries - 1));
          return;
        }
        row.scrollTo({ left, behavior: smooth && !reduced ? "smooth" : "auto" });
      };
      go(10);
      return true;
    };
    let alive = true;
    if (!wrap && placedFor.current !== selectedIndex) {
      placedFor.current = selectedIndex;
      const moved = place(true, false);
      if (moved && document.fonts && document.fonts.status !== "loaded") {
        void document.fonts.ready.then(() => { if (alive && placedFor.current === selectedIndex) place(false, true); });
      }
    }
    const observer = new ResizeObserver(read);
    observer.observe(row);
    return () => { alive = false; observer.disconnect(); };
  }, [selectedIndex, items, wrap, reduced]);

  const panel = renderPanel ? (
    <motion.div
      key={tabs.value}
      {...tabs.getPanelProps(tabs.value)}
      initial={reduced ? false : { opacity: 0, x: tabs.direction * 12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={reduced ? { duration: 0 } : PANEL}
      className={cn("outline-none", panelClassName)}
    >
      {renderPanel(tabs.value)}
    </motion.div>
  ) : null;

  if (asDropdown) {
    return (
      <div className={cn("min-w-0 max-w-full", className)}>
        <PhoneDropdown
          label={label}
          value={tabs.value}
          onChange={(v) => tabs.select(v)}
          items={items.map((it) => ({ value: it.value, label: it.label, count: it.count, dot: it.dot, dotColor: it.dotColor, icon: it.icon, disabled: it.disabled }))}
        />
        {panel}
      </div>
    );
  }

  return (
    <div className={cn("min-w-0 max-w-full", etiree && "flex-auto", className)}>
      <div
        {...tabs.tabListProps}
        ref={rowRef}
        style={wrap ? undefined : fadeStyle}
        aria-label={label}
        data-piste
        className={cn(
          "relative flex max-w-full gap-0.5 overflow-x-auto overscroll-x-contain rounded-[16px] bg-surface p-[3px] shadow-card ring-1 ring-inset ring-border [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          // Une seule ligne qui défile au doigt (iOS) ; `wrap` pour les filtres à nombreuses options.
          wrap ? "flex-wrap" : "flex-nowrap",
          sm ? "p-0.5" : "p-1",
          lg && "rounded-[20px]",
          fullWidth ? "w-full" : "w-fit",
        )}
      >
        {/* Indicateur glissant (fond de l'onglet actif) : animé via `animate` (un simple
            `style` ne déclenche pas le ressort). Masqué si aucune valeur ne correspond. */}
        {ind.ready && <motion.span
          aria-hidden
          data-pouce
          // Fond blanc (Marc, 22/12) : l'onglet choisi prend le gris des champs.
          className={cn("pointer-events-none absolute bg-field", lg ? "rounded-[16px]" : sm ? "rounded-[14px]" : "rounded-[12px]")}
          initial={false}
          animate={{ left: ind.x, top: ind.y, width: ind.width, height: ind.height, opacity: selectedIndex >= 0 ? 1 : 0 }}
          transition={reduced ? { duration: 0 } : INDICATOR}
        />}
        {items.map((item, index) => {
          const selected = item.value === tabs.value;
          return (
            <button
              key={item.value}
              {...tabs.getTabProps(item, index)}
              ref={(node) => { tabRefs.current[index] = node; }}
              aria-label={item.hideLabel ? item.label : undefined}
              title={item.hideLabel === "always" ? item.label : undefined}
              className={cn(
                "relative z-10 flex shrink-0 items-center justify-center whitespace-nowrap font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-foreground/20 [&_svg]:text-current",
                sm ? "h-7 gap-1.5 rounded-[9px] px-3 text-[12px]" : lg ? "h-10 gap-1.5 rounded-[11px] px-2.5 text-[14px] sm:gap-2 sm:px-4" : "h-8 gap-2 rounded-[9px] px-3.5 text-[13px]",
                fullWidth && "flex-1",
                item.disabled ? "cursor-default text-faint" : selected ? "font-semibold text-foreground" : "text-foreground/80 hover:text-foreground",
              )}
            >
              {(item.dot || item.dotColor) && (
                <span className={cn("size-1.5 shrink-0 rounded-full", item.dot)} style={item.dotColor ? { background: item.dotColor } : undefined} />
              )}
              {item.icon}
              {item.hideLabel !== "always" && (
                <span className={cn(item.hideLabel === "mobile" && "max-sm:sr-only")}>{item.label}</span>
              )}
              {item.count !== undefined && (
                <span className={cn("tabular-nums", selected ? "text-muted-foreground" : "text-faint")}>{item.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {panel}
    </div>
  );
}

export default Tabs;
