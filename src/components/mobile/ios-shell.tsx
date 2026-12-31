import { enTeteApres, type EnTete } from "@/lib/enTete";
import { glisser } from "@/lib/glisser";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ChevronLeft, ChevronRight, type LucideIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { useBarreNative } from "@/lib/barreNative";
import { IosActionSheet } from "@/components/mobile/ios-sheet";
import { motion, useReducedMotion } from "motion/react";

/*
 * Coque « app iPhone » (mode iPhone, téléphone seulement) :
 *   - IosTabBar  : barre flottante en bas (capsule d'onglets + rond pour créer) ;
 *   - IosNavBar  : barre de titre du haut, transparente en haut de page puis
 *                  floutée avec le titre centré quand le grand titre a défilé ;
 *   - IosGroup / IosRow / IosSwitch : listes groupées façon Réglages d'iOS.
 * Couleurs : encre pour l'onglet actif (code couleur de l'app), vert = activé.
 */

/** `dot` : simple point (total agrégé de plusieurs pages, un nombre ne voudrait rien dire). */
export type IosTab = { id: string; label: string; icon: LucideIcon; badge?: number | null; dot?: boolean };

/** Le rond à droite de la barre : un menu (« + » : créer), ou une page (`onTouche`). */
export type IosRond = {
  label: string;
  icon: LucideIcon;
  badge?: number | null;
  actif?: boolean;
  /** La première est la plus proche du pouce. « menu » est mis à part, sous un trait. */
  actions?: { id: string; label: string; icon: LucideIcon; onClick: () => void }[];
  onTouche?: () => void;
};

const nombre = (n?: number | null) => (n ? (n > 99 ? "99+" : String(n)) : null);

function Pastille({ n }: { n?: number | null }) {
  if (!n) return null;
  return <span className="absolute -right-3.5 -top-1.5 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-badge px-1 text-[11px] font-medium leading-none tabular-nums text-on-badge">{nombre(n)}</span>;
}

/**
 * Barre du bas (Marc, 29/12/2026, sur un modèle qu'il a choisi) : une capsule flottante avec les
 * onglets, l'onglet ouvert dans sa propre capsule, et un rond à part pour créer. Toucher l'onglet
 * déjà ouvert remonte en haut de la page.
 */
export function IosTabBar({ items, active, onSelect, onReselect, rond }: {
  items: IosTab[]; active: string; onSelect: (id: string) => void; onReselect?: (id: string) => void; rond?: IosRond;
}) {
  const tr = useT();
  const nav = useRef<HTMLElement>(null);
  const reduire = useReducedMotion();
  const [menu, setMenu] = useState(false);
  const toucher = (id: string) => (id === active ? onReselect?.(id) : onSelect(id));
  const toucherRond = () => (rond?.actions?.length ? setMenu(true) : rond?.onTouche?.());
  const place = items.findIndex((t) => t.id === active);
  // App iPhone : la vraie barre d'iOS s'affiche par-dessus celle-ci, qui devient invisible.
  const native = useBarreNative(
    nav,
    {
      onglets: items.map((t) => ({ id: t.id, titre: t.label, pastille: nombre(t.badge) })),
      actif: active,
      rond: rond ? { titre: rond.label, pastille: nombre(rond.badge), actif: !!rond.actif, actions: (rond.actions ?? []).map((a) => ({ id: a.id, titre: a.label })) } : null,
    },
    { onglet: toucher, action: (id) => (id ? rond?.actions?.find((a) => a.id === id)?.onClick() : rond?.onTouche?.()) },
  );
  return (
    <>
      <div aria-hidden className="bas-doux md:hidden" />
      <nav
        ref={nav}
        aria-label={tr("Navigation principale")}
        aria-hidden={native || undefined}
        className={cn("ios-chrome ios-tabbar-nav fixed inset-x-0 bottom-[max(0.75rem,calc(env(safe-area-inset-bottom)-0.625rem))] z-50 flex h-16 gap-2.5 px-4 md:hidden", native && "opacity-0")}
      >
        <div className="ios-verre relative grid min-w-0 flex-1 rounded-full p-1" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
          {place >= 0 && (
            <motion.span
              aria-hidden
              className="absolute inset-y-1 left-1 rounded-full bg-foreground/[0.08]"
              style={{ width: `calc((100% - 0.5rem) / ${items.length})` }}
              initial={false}
              animate={{ x: `${place * 100}%` }}
              transition={reduire ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 36 }}
            />
          )}
          {items.map((t) => {
            const on = t.id === active;
            return (
              <button
                key={t.id}
                type="button"
                data-onglet={t.id}
                aria-current={on ? "page" : undefined}
                onClick={() => toucher(t.id)}
                className={cn("relative flex min-w-0 flex-col items-center justify-center gap-1 rounded-full transition-colors duration-[var(--dur-press)]", on ? "text-foreground" : "text-foreground/55")}
              >
                <span className="relative">
                  <t.icon className="h-[22px] w-[22px]" />
                  {t.badge ? <Pastille n={t.badge} /> : t.dot ? <span aria-hidden className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-badge" /> : null}
                </span>
                <span className="max-w-full truncate px-0.5 text-[11px] font-medium leading-[1.2]">{t.label}</span>
              </button>
            );
          })}
        </div>
        {rond && (
          <button type="button" data-rond aria-label={rond.label} aria-haspopup={rond.actions?.length ? "menu" : undefined} onClick={toucherRond} className={cn("ios-verre grid h-16 w-16 shrink-0 place-items-center rounded-full", rond.actif || rond.actions ? "text-foreground" : "text-foreground/55")}>
            <span className="relative">
              <rond.icon className="h-[22px] w-[22px]" />
              <Pastille n={rond.badge} />
            </span>
          </button>
        )}
        {/* Dessins des lignes du menu : lus par la barre d'iOS, jamais montrés ici. */}
        {rond?.actions && (
          <span hidden aria-hidden>
            {rond.actions.map((a) => <span key={a.id} data-action={a.id}><a.icon /></span>)}
          </span>
        )}
      </nav>
      {menu && rond?.actions && (
        <IosActionSheet
          title={rond.label}
          // Le Menu en bas, près du pouce, comme dans le menu d'iOS (dont la première ligne est la plus basse).
          actions={[...rond.actions.filter((a) => a.id !== "menu"), ...rond.actions.filter((a) => a.id === "menu")].map((a) => ({ key: a.id, label: a.label, icon: a.icon, onClick: () => { setMenu(false); a.onClick(); } }))}
          onCancel={() => setMenu(false)}
        />
      )}
    </>
  );
}

/** Le contenu défilant a-t-il dépassé `threshold` px ? (barre de titre repliée) */
function useScrolledPast(scrollRef: RefObject<HTMLElement | null>, threshold = 44): boolean {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const on = () => setPast(el.scrollTop > threshold);
    on();
    el.addEventListener("scroll", on, { passive: true });
    return () => el.removeEventListener("scroll", on);
  }, [scrollRef, threshold]);
  return past;
}

/**
 * Barre de titre du haut, collée en haut de la zone qui défile. En haut de page,
 * elle est transparente (le grand titre de la page est visible dessous) ; dès que
 * le grand titre a défilé, elle prend un fond et affiche le titre au centre. Elle s'efface
 * quand on descend et revient dès qu'on remonte (`src/lib/enTete.ts`).
 */
export function IosNavBar({ scrollRef, title, left, right, className, actionSlotRef, titreEnLigne }: {
  scrollRef: RefObject<HTMLElement | null>; title: string; left?: ReactNode; right?: ReactNode; className?: string;
  /** App iPhone : la page a un grand titre, posé sous cette barre. */
  titreEnLigne?: boolean;
  /** Emplacement du « + » de la page (tout à droite), rempli par AddButton / AddMenuButton. */
  actionSlotRef?: (el: HTMLElement | null) => void;
}) {
  const collapsed = useScrolledPast(scrollRef, 52);
  const barre = useRef<HTMLDivElement | null>(null);
  // Le fond de la barre suit le doigt, sans repasser par React. Les dix premiers points ne changent rien : un
  // petit glissement laisse le titre net. Descendre dans la page range la barre, remonter la ramène (Marc,
  // 31/12/2026) ; une autre page (`title`) ou une fiche (`data-fiche`) s'ouvre toujours avec elle.
  useEffect(() => {
    const el = scrollRef.current;
    const b = barre.current;
    if (!el || !b) return;
    const apercu = b.closest("[data-apercu]")?.querySelector("[data-barre-apercu]");
    let voile = "";
    let place: EnTete = { y: el.scrollTop, course: 0, rangee: false };
    const poser = (rangee: boolean) => {
      for (const e of [b, apercu]) e?.toggleAttribute("data-rangee", rangee);
    };
    const suivre = () => {
      const y = el.scrollTop;
      const v = Math.max(0, Math.min(1, (y - 10) / 26)).toFixed(2);
      if (v !== voile) b.style.setProperty("--voile", (voile = v));
      const suite = enTeteApres(place, y, () => el.scrollHeight - el.clientHeight);
      if (suite.rangee !== place.rangee) poser(suite.rangee);
      place = suite;
    };
    const montrer = () => {
      place = { y: el.scrollTop, course: 0, rangee: false };
      poser(false);
    };
    montrer();
    suivre();
    const fiche = new MutationObserver(montrer);
    fiche.observe(b, { attributes: true, attributeFilter: ["data-fiche"] });
    el.addEventListener("scroll", suivre, { passive: true });
    return () => {
      el.removeEventListener("scroll", suivre);
      fiche.disconnect();
    };
  }, [scrollRef, title]);
  return (
    <div
      ref={barre}
      data-seul={titreEnLigne || undefined}
      className={cn(
        "barre-titre ios-chrome sticky top-0 z-40 border-b transition-[background-color,border-color] duration-200 md:hidden",
        collapsed ? "ios-bar border-border/70 iphone:border-transparent" : "border-transparent",
        className,
      )}
    >
      <div className="h-[env(safe-area-inset-top)]" />
      <div className="relative flex h-11 items-center px-1.5 iphone:h-12 iphone:px-4">
        {/* Titre centré tant qu'il a la place ; avec 3 ou 4 icônes à droite, il glisse vers la
            gauche puis se coupe, au lieu de passer sous les icônes. */}
        <div className="z-10 flex min-w-fit max-w-[45%] flex-1 basis-0 items-center" data-gauche>
          {left}
          {/* Rempli par RetourFiche : le retour d'une fiche ouverte dans la page. */}
          <div data-retour className="contents" />
        </div>
        <div
          data-titre-barre
          aria-hidden={!collapsed}
          className={cn(
            "pointer-events-none min-w-0 truncate px-1 text-center text-[17px] font-semibold text-foreground transition-opacity duration-200",
            collapsed ? "opacity-100" : "opacity-0",
          )}
        >
          {title}
        </div>
        <div className="z-10 flex min-w-fit flex-1 basis-0 items-center justify-end gap-0.5">
          <div className="barre-groupe contents">
            {right}
            {actionSlotRef && <div ref={actionSlotRef} data-page className="flex items-center empty:hidden" />}
            <div data-actions className="flex items-center empty:hidden" />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Bouton « ‹ Retour » de la barre de titre. */
export function IosBackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={() => glisser("arriere", onClick)} data-haptic="nav" className="barre-groupe flex h-11 min-w-0 items-center gap-0.5 pr-2 text-[17px] text-primary iphone:w-11 iphone:justify-center iphone:pr-0 iphone:text-foreground">
      <ChevronLeft className="h-7 w-7 shrink-0 iphone:-ml-0.5" strokeWidth={2.2} />
      <span className="truncate iphone:sr-only">{label}</span>
    </button>
  );
}

/** Bouton icône de la barre de titre (recherche, notifications…). */
export function IosBarIcon({ icon: Icon, label, onClick, dot }: { icon: LucideIcon; label: string; onClick: () => void; dot?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="relative grid h-11 w-11 place-items-center text-foreground">
      <Icon className="h-[22px] w-[22px]" strokeWidth={1.6} />
      {dot && <span aria-hidden className="absolute right-[7px] top-[9px] h-2 w-2 rounded-full bg-badge ring-2 ring-background" />}
    </button>
  );
}

/** Groupe d'une liste façon Réglages d'iOS (titre gris au-dessus, cartes arrondies). */
export function IosGroup({ title, footer, children, className }: { title?: string; footer?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col", className)}>
      {title && <h2 className="px-4 pb-1.5 text-[13px] font-normal text-muted-foreground">{title}</h2>}
      <div className="overflow-hidden rounded-xl border border-border/60 bg-surface">{children}</div>
      {footer && <p className="px-4 pt-1.5 text-[0.8125rem] leading-snug text-muted-foreground">{footer}</p>}
    </section>
  );
}

/** Ligne d'une liste groupée : pastille d'icône, libellé, détail, chevron. */
export function IosRow({ icon: Icon, label, detail, onClick, chevron = true, destructive, right, indent, leading }: {
  icon?: LucideIcon; label: string; detail?: ReactNode; onClick?: () => void; chevron?: boolean;
  destructive?: boolean; right?: ReactNode; indent?: boolean; leading?: ReactNode;
}) {
  const body = (
    <>
      {leading ?? (Icon ? (
        <span className={cn("grid h-[29px] w-[29px] shrink-0 place-items-center rounded-[12px]", destructive ? "bg-danger/10 text-dangertext" : "bg-muted text-foreground")}>
          <Icon className="h-[17px] w-[17px]" strokeWidth={1.9} />
        </span>
      ) : null)}
      {label && <span className={cn("min-w-0 flex-1 truncate text-[15px]", destructive ? "text-dangertext" : indent ? "text-muted-foreground" : "text-foreground")}>{label}</span>}
      {detail != null && <span className="max-w-[45%] shrink-0 truncate text-[14px] text-muted-foreground">{detail}</span>}
      {right}
      {chevron && onClick && <ChevronRight className="h-[18px] w-[18px] shrink-0 text-faint" strokeWidth={2.2} />}
    </>
  );
  const cls = cn(
    "relative flex min-h-[46px] w-full items-center gap-3 py-2 pr-3.5 text-left",
    indent ? "pl-[58px]" : "pl-3.5",
    // Filet inset (après l'icône), comme iOS ; pas sous la dernière ligne.
    "after:absolute after:bottom-0 after:right-0 after:h-px after:bg-border/70 last:after:hidden",
    Icon || leading || indent ? "after:left-[58px]" : "after:left-3.5",
  );
  // Un bouton (ex. étoile de favori) à droite d'une ligne cliquable : la ligne devient un
  // conteneur, le bouton principal prend toute la place à gauche (pas de bouton dans un bouton).
  if (onClick && right) {
    return (
      <div className={cn(cls, "gap-0 py-0 pr-1.5")}>
        <button type="button" onClick={onClick} data-haptic={chevron ? "nav" : undefined} className="flex min-h-[46px] min-w-0 flex-1 items-center gap-3 py-2 text-left">
          {leading ?? (Icon ? (
            <span className={cn("grid h-[29px] w-[29px] shrink-0 place-items-center rounded-[12px]", destructive ? "bg-danger/10 text-dangertext" : "bg-muted text-foreground")}>
              <Icon className="h-[17px] w-[17px]" strokeWidth={1.9} />
            </span>
          ) : null)}
          {label && <span className={cn("min-w-0 flex-1 truncate text-[15px]", destructive ? "text-dangertext" : indent ? "text-muted-foreground" : "text-foreground")}>{label}</span>}
          {detail != null && <span className="max-w-[45%] shrink-0 truncate text-[14px] text-muted-foreground">{detail}</span>}
        </button>
        {right}
        {chevron && <ChevronRight className="pointer-events-none h-[18px] w-[18px] shrink-0 text-faint" strokeWidth={2.2} />}
      </div>
    );
  }
  return onClick ? (
    <button type="button" onClick={onClick} data-haptic={chevron ? "nav" : undefined} className={cls}>{body}</button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Interrupteur iOS (vert quand activé). */
export function IosSwitch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn("relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200", checked ? "bg-signal" : "bg-foreground/15")}
    >
      <span
        className={cn(
          "absolute top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,0.15),0_1px_1px_rgba(0,0,0,0.16)] transition-[left] duration-200",
          checked ? "left-[22px]" : "left-[2px]",
        )}
      />
    </button>
  );
}
