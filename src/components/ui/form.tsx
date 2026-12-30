import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, X, ChevronDown, type LucideIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { IosActionSheet, IosSheet, useIosPhone } from "@/components/mobile/ios-sheet";
import { useNavActionSlot } from "@/lib/navAction";
import { usePoserActionPage } from "@/lib/actionPage";
import { estMiseEnPageIphone } from "@/lib/appNative";
import { Select, SelectTrigger, SelectContent, SelectItem } from "./select";
import { DateInput } from "./date-range-picker";
import { TitreChamp } from "./titre-champ";
import { BOUTON_LIGNE, BOUTON_VALEUR, DansFeuille, DansLigne, useDansFeuille, useDansLigne } from "./feuille-contexte";
import { useT } from "@/lib/i18n";
import { useCreatorMention, type MentionCreator } from "./creator-mention";
import { keyboardForType, keyboardProps, type KeyboardKind } from "@/lib/inputKeyboard";

// Enveloppe « input group » : la BORDURE + le halo de focus sont portés par le
// conteneur (pas par l'input), et une icône optionnelle vit à l'intérieur du champ
// — même principe que le composant de référence. L'input est transparent/sans bord.
const shellCls =
  "champ flex w-full items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm text-foreground transition-shadow focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15";
const shellTopCls =
  "champ flex w-full items-start gap-2 rounded-lg border border-border bg-surface px-3 py-2.5 text-sm text-foreground transition-shadow focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15";
const bareCtrl =
  "min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-faint";

/** « + » de la barre de titre (iPhone) : remplace le bouton « + Label » de la page. */
function NavPlus({ slot, label, onClick, expanded }: { slot: HTMLElement; label: string; onClick: (e?: React.MouseEvent) => void; expanded?: boolean }) {
  const t = useT();
  const app = estMiseEnPageIphone();
  usePoserActionPage(app, label, () => onClick());
  if (app) return null;
  return createPortal(
    <button type="button" onClick={onClick} aria-label={t("Ajouter : {label}", { label })} aria-expanded={expanded} className="grid h-11 w-11 place-items-center text-primary">
      <Plus className="h-[25px] w-[25px]" strokeWidth={2} />
    </button>,
    slot,
  );
}

/**
 * Bouton vert « + Label » (déclenche l'ouverture d'un formulaire). Sur iPhone, dans
 * l'en-tête d'une page (ou avec `navBar`), il devient un « + » en haut à droite.
 */
export function AddButton({ label, onClick, navBar, round }: { label: string; onClick: () => void; navBar?: boolean; /** Rond « + » seul (le libellé passe en infobulle). */ round?: boolean }) {
  const slot = useNavActionSlot(navBar);
  const t = useT();
  if (slot) return <NavPlus slot={slot} label={label} onClick={onClick} />;
  if (round)
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={t("Ajouter : {label}", { label })}
        title={t("Ajouter : {label}", { label })}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90"
      >
        <Plus className="h-4 w-4" />
      </button>
    );
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
    >
      <Plus className="h-3.5 w-3.5" /> {label}
    </button>
  );
}

export type AddMenuItem = { key: string; label: string; hint?: string; icon?: LucideIcon; onClick: () => void };

/**
 * Bouton « + Label » AVEC menu déroulant : UN seul bouton dans l'en-tête, le choix se
 * fait dans le menu — au lieu d'empiler plusieurs boutons côte à côte (illisible sur
 * mobile). Menu rendu en portail et clampé dans le viewport (se retourne vers le haut
 * s'il manque de place en bas), même mécanique qu'ActionMenu.
 */
export function AddMenuButton({ label, items, navBar }: { label: string; items: AddMenuItem[]; navBar?: boolean }) {
  const [open, setOpen] = useState(false);
  const ios = useIosPhone();
  const slot = useNavActionSlot(navBar);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  const toggle = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (open) {
      setOpen(false);
      return;
    }
    if (btnRef.current) setRect(btnRef.current.getBoundingClientRect());
    setOpen(true);
  };
  const run = (item: AddMenuItem, e: React.MouseEvent) => {
    e.stopPropagation();
    setOpen(false);
    item.onClick();
  };

  const W = 240;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  // Aligné à droite du bouton, mais jamais hors écran (marge 8px) → OK sur mobile.
  const left = rect ? Math.min(Math.max(8, rect.right - W), Math.max(8, vw - W - 8)) : 0;
  const spaceBelow = rect ? vh - rect.bottom - 8 : 0;
  const spaceAbove = rect ? rect.top - 8 : 0;
  const menuUp = !!rect && spaceBelow < 180 && spaceAbove > spaceBelow;

  return (
    <>
      {slot ? (
        <NavPlus slot={slot} label={label} onClick={toggle} expanded={open} />
      ) : (
        <button
          ref={btnRef}
          type="button"
          onClick={toggle}
          aria-haspopup="menu"
          aria-expanded={open}
          className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          <Plus className="h-3.5 w-3.5" /> {label}
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
        </button>
      )}

      {open && ios && (
        <IosActionSheet
          title={label}
          actions={items.map((it) => ({ key: it.key, label: it.label, icon: it.icon, onClick: () => { setOpen(false); it.onClick(); } }))}
          onCancel={() => setOpen(false)}
        />
      )}
      {open &&
        !ios &&
        rect &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[70]"
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
              }}
            />
            <div
              role="menu"
              className="fixed z-[71] overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-xl"
              style={{ ...(menuUp ? { bottom: vh - rect.top + 6 } : { top: rect.bottom + 6 }), left, width: W }}
            >
              {items.map((it) => (
                <button
                  key={it.key}
                  type="button"
                  role="menuitem"
                  onClick={(e) => run(it, e)}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-rowhover"
                >
                  {it.icon && <it.icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] text-foreground">{it.label}</span>
                    {it.hint && <span className="mt-0.5 block text-[11px] leading-snug text-faint">{it.hint}</span>}
                  </span>
                </button>
              ))}
            </div>
          </>,
          document.body,
        )}
    </>
  );
}

/**
 * `forme` : la place du champ dans une feuille du téléphone. « ligne » : titre à gauche, valeur à
 * droite ; « nu » : tout en largeur, sans titre visible (son exemple suffit) ; « pile » : le titre
 * au-dessus. Sans effet sur ordinateur.
 */
export type FormeChamp = "ligne" | "nu" | "pile";

export function Field({ label, children, className = "", icon, forme = "pile", lecture }: { label: string; children: ReactNode; className?: string; /** Remplace l'icône trouvée d'après le titre. */ icon?: LucideIcon; forme?: FormeChamp; /** Un filtre : l'icône d'une ligne qu'on lit, pas d'un champ où écrire. */ lecture?: boolean }) {
  if (useDansFeuille())
    return (
      <label className="ligne-champ" data-forme={forme}>
        <span className={forme === "nu" ? "sr-only" : "ligne-titre"}><TitreChamp icone={icon} lecture={lecture}>{label}</TitreChamp></span>
        <span className="ligne-valeur"><DansLigne.Provider value={forme === "ligne"}>{children}</DansLigne.Provider></span>
      </label>
    );
  // `min-w-full` = le champ occupe TOUTE la largeur (sa propre ligne). Sinon,
  // la contrainte `sm:min-w-[150px]` l'écrasait sur desktop → il restait en ligne
  // avec les autres et cassait l'alignement (ex. Description multi-lignes).
  const full = /(?:^|\s)min-w-full(?:\s|$)/.test(className);
  return (
    <label className={cn("flex flex-col gap-1.5", full ? "w-full basis-full" : "min-w-0 flex-1 sm:min-w-[150px]", className)}>
      <span className="text-[12px] font-medium text-muted-foreground"><TitreChamp icone={icon}>{label}</TitreChamp></span>
      {children}
    </label>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  className,
  icon,
  mentions,
  keyboard,
  nu,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  className?: string;
  icon?: LucideIcon;
  /** Roster : « @ » propose les créateurs (photo + nom) et insère « @Léna ». */
  mentions?: readonly MentionCreator[];
  /** Clavier du téléphone (`src/lib/inputKeyboard.ts`) ; déduit de `type` pour « email » et « tel ». */
  keyboard?: KeyboardKind;
  /** Feuille du téléphone : tout en largeur, sans titre visible (le nom d'une tâche, par exemple). */
  nu?: boolean;
}) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  const mention = useCreatorMention(ref, type === "text" ? mentions : undefined, value, onChange);
  const { type: kbType, ...kb } = keyboardProps(keyboard ?? keyboardForType(type));
  const feuille = useDansFeuille();
  const forme = nu ? "nu" : "ligne";
  // Dates : même calendrier que le sélecteur de période (pas le calendrier natif).
  if (type === "date") {
    return (
      <Field label={label} className={className} icon={icon} forme="ligne">
        {feuille ? (
          <DateInput value={value} onChange={onChange} placeholder={placeholder ?? t("Choisir")} ariaLabel={label} className={cn(BOUTON_LIGNE, "[&>span]:flex-none [&>svg]:hidden")} />
        ) : (
          <div className={shellCls}>
            <DateInput value={value} onChange={onChange} placeholder={placeholder} ariaLabel={label} alignOffset={-13} className={cn(bareCtrl, "w-full py-2.5")} />
          </div>
        )}
      </Field>
    );
  }
  return (
    <Field label={label} className={className} icon={icon} forme={forme}>
      <div className={cn(feuille ? "flex w-full items-center" : shellCls, (mention.popup !== null || type === "time") && "relative")}>
        {/* Heure vide : l'iPhone n'affiche rien, le champ semblait cassé. */}
        {type === "time" && !value && (
          <span aria-hidden className={cn("champ-heure-vide pointer-events-none absolute text-faint", feuille ? "right-0 text-[17px]" : "left-3 text-sm")}>{feuille ? t("Choisir") : t("Choisir…")}</span>
        )}
        <input
          ref={ref}
          type={kbType ?? type}
          {...kb}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            mention.sync(e.currentTarget);
          }}
          {...mention.fieldProps}
          placeholder={feuille ? (placeholder ?? (nu ? label : t("Ajouter"))) : placeholder}
          className={cn(bareCtrl, "py-2.5", type === "time" && "champ-heure", feuille && "py-3.5 text-[17px]", feuille && !nu && "text-right")}
        />
        {mention.popup}
      </div>
    </Field>
  );
}

export function TextAreaField({
  label,
  value,
  onChange,
  placeholder,
  rows = 3,
  className,
  icon,
  mentions,
  nu,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
  className?: string;
  icon?: LucideIcon;
  /** Roster : « @ » propose les créateurs (photo + nom) et insère « @Léna ». */
  mentions?: readonly MentionCreator[];
  /** Feuille du téléphone : sans titre visible (son exemple suffit). */
  nu?: boolean;
}) {
  const feuille = useDansFeuille();
  const ref = useRef<HTMLTextAreaElement>(null);
  const mention = useCreatorMention(ref, mentions, value, onChange);
  return (
    <Field label={label} className={className} icon={icon} forme={nu ? "nu" : "pile"}>
      <div className={cn(feuille ? "flex w-full" : shellTopCls, mention.popup !== null && "relative")}>
        <textarea
          ref={ref}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            mention.sync(e.currentTarget);
          }}
          {...mention.fieldProps}
          placeholder={placeholder}
          rows={rows}
          className={cn(bareCtrl, "resize-y leading-relaxed", feuille && "text-[17px] leading-snug", feuille && nu && "py-3.5")}
        />
        {mention.popup}
      </div>
    </Field>
  );
}

/** Champ texte qui grandit tout seul au fil des lignes tapées (lisibilité) —
 *  sans barre de défilement ni poignée de redimensionnement. */
export function AutoGrowTextField({
  label,
  value,
  onChange,
  placeholder,
  minRows = 2,
  className,
  icon,
  mentions,
  nu,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  minRows?: number;
  className?: string;
  icon?: LucideIcon;
  /** Roster : « @ » propose les créateurs (photo + nom) et insère « @Léna ». */
  mentions?: readonly MentionCreator[];
  /** Feuille du téléphone : sans titre visible (son exemple suffit). */
  nu?: boolean;
}) {
  const feuille = useDansFeuille();
  const ref = useRef<HTMLTextAreaElement>(null);
  const mention = useCreatorMention(ref, mentions, value, onChange);
  // Recale la hauteur sur le contenu à chaque changement de valeur (y compris
  // quand le formulaire est réinitialisé après envoi → revient à minRows).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <Field label={label} className={className} icon={icon} forme={nu ? "nu" : "pile"}>
      <div className={cn(feuille ? "flex w-full" : shellTopCls, mention.popup !== null && "relative")}>
        <textarea
          ref={ref}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            mention.sync(e.currentTarget);
          }}
          {...mention.fieldProps}
          placeholder={placeholder}
          rows={minRows}
          className={cn(bareCtrl, "resize-none overflow-hidden leading-relaxed", feuille && "text-[17px] leading-snug", feuille && nu && "py-3.5")}
        />
        {mention.popup}
      </div>
    </Field>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** `img` (optionnel) = photo affichée devant le libellé (ex. créateur). */
  options: { value: string; label: string; img?: string | null }[];
  className?: string;
}) {
  const t = useT();
  const feuille = useDansFeuille();
  return (
    <Field label={label} className={className} forme="ligne">
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className={feuille ? BOUTON_LIGNE : "h-[42px] w-full rounded-lg bg-surface"} placeholder={feuille ? t("Choisir") : t("Sélectionner…")} />
        <SelectContent>
          {options.map((o, i) => (
            <SelectItem key={o.value} index={i} value={o.value} img={o.img}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

/**
 * Sélecteur sans libellé (filtres, lignes de tableau, petits réglages) : le menu de
 * l'app à la place du <select> natif du navigateur, pour le même rendu partout
 * (clair, sombre, iPhone). L'option de valeur "" sert de texte par défaut.
 */
export function Picker({
  value,
  onChange,
  options,
  className,
  size = "md",
  ariaLabel,
  disabled,
  placeholder,
  pill,
  valeur,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string; img?: string | null }[];
  className?: string;
  /** md : 42 px (formulaires) ; sm : 36 px (filtres, lignes) ; xs : 30 px (dans une ligne dense). */
  size?: "md" | "sm" | "xs";
  ariaLabel?: string;
  disabled?: boolean;
  /** Texte quand rien n'est choisi (sinon le libellé de l'option ""). */
  placeholder?: string;
  /** Bouton en pilule (dans une ligne d'actions). */
  pill?: boolean;
  /** Dans une ligne d'infos : la valeur et sa flèche, sans cadre ni fond. */
  valeur?: boolean;
}) {
  const t = useT();
  const ligne = useDansLigne();
  const empty = options.find((o) => o.value === "")?.label;
  // La largeur (w-…, flex-1, min-w-…) se règle sur l'enveloppe ; le bouton la remplit.
  return (
    <div className={cn("min-w-0", ligne ? "w-full" : className)}>
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger
        aria-label={ariaLabel}
        placeholder={placeholder ?? empty ?? t("Sélectionner…")}
        className={cn(
          "w-full min-w-0 bg-surface",
          pill ? "rounded-full" : "rounded-lg",
          size === "md" ? "h-[42px]" : size === "sm" ? "h-9" : "h-[30px] px-2.5 text-[12px]",
          valeur && BOUTON_VALEUR,
          ligne && BOUTON_LIGNE,
        )}
      />
      <SelectContent>
        {options.map((o, i) => (
          <SelectItem key={o.value || "__vide"} index={i} value={o.value} img={o.img}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
    </div>
  );
}

/**
 * Mode iPhone : la feuille de formulaire d'iOS (« Annuler » · titre · « Ajouter »), la même pour tous
 * les formulaires. Sans `submitLabel`, elle se lit seulement (« Fermer »).
 */
export function FeuilleFormulaire({ title, onClose, onSubmit, submitLabel, disabled, children }: {
  title: string; onClose: () => void; onSubmit: (e: React.FormEvent) => void; submitLabel?: string; disabled?: boolean; children: ReactNode;
}) {
  const t = useT();
  return (
    <IosSheet onClose={onClose} label={title}>
      <form onSubmit={onSubmit} className="feuille-form bg-panel">
        <div className="ios-bar sticky top-0 z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-border/70 px-4 pb-3 pt-6">
          <button type="button" onClick={onClose} className="justify-self-start text-[17px] text-primary">{submitLabel ? t("Annuler") : t("Fermer")}</button>
          <div className="max-w-[190px] truncate text-center text-[17px] font-medium text-foreground">{title}</div>
          {submitLabel ? <button type="submit" disabled={disabled} className="justify-self-end text-[17px] font-medium text-primary disabled:opacity-40">{submitLabel}</button> : <span />}
        </div>
        <div className="feuille-champs px-4 pt-4"><DansFeuille.Provider value>{children}</DansFeuille.Provider></div>
      </form>
    </IosSheet>
  );
}

/** Formulaire en ligne (carte) qui s'ouvre au-dessus d'une liste. */
export function InlineForm({
  open,
  title,
  onClose,
  onSubmit,
  submitLabel: submitLabelProp,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onSubmit: () => void | Promise<unknown>;
  submitLabel?: string;
  children: ReactNode;
}) {
  // Anti double-clic : le bouton reste désactivé tant que l'envoi (sync ou async) tourne.
  // Hooks AVANT le return conditionnel (leçon React #310).
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const ios = useIosPhone();
  const t = useT();
  if (!open) return null;
  const submitLabel = submitLabelProp ?? t("Ajouter");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await onSubmit();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  if (ios) return <FeuilleFormulaire title={title} onClose={onClose} onSubmit={submit} submitLabel={submitLabel} disabled={busy}>{children}</FeuilleFormulaire>;
  return (
    <form
      onSubmit={submit}
      className="mb-4 rounded-2xl border border-border bg-surface p-5 shadow-sm"
    >
      <div className="mb-3.5 flex items-center justify-between">
        <div className="text-[14px] font-semibold">{title}</div>
        <button type="button" onClick={onClose} className="text-faint transition-colors hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>
      {/* Mobile : champs empilés en pleine largeur. ≥ sm : rangée multi-colonnes. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        {children}
        <button
          type="submit"
          disabled={busy}
          className="h-[42px] w-full shrink-0 rounded-full bg-primary px-5 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50 sm:w-auto"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

/** Petit bouton de suppression pour une ligne. */
export function DeleteButton({ onClick }: { onClick: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-destructive"
      title={t("Supprimer")}
    >
      <X className="h-4 w-4" />
    </button>
  );
}
