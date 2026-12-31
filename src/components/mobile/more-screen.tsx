import { TuileVive } from "@/components/ui/tuile-vive";
import { teinteDePage, type Teinte } from "@/lib/teintes";
import { useId, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, LogOut, Moon, type LucideIcon } from "@/components/icons";
import { LiensLegaux } from "@/components/liens-legaux";
import { IosSwitch } from "@/components/mobile/ios-shell";
import { useT } from "@/lib/i18n";
import { menuCount } from "@/lib/menuCount";
import { cn } from "@/lib/utils";

/*
 * Page « Menu » du téléphone (agence) : le profil, les favoris en grandes tuiles, puis toutes
 * les pages. Les sous-pages restent repliées (la page a déjà ses onglets) : une flèche les ouvre.
 */

export type MoreItem = { id: string; label: string; icon: LucideIcon; children?: { id: string; label: string }[] };
export type MoreSection = { id: string; label: string; items: MoreItem[] };

const CARD = "overflow-hidden rounded-[20px] border border-border/60 bg-surface";
/** Carte de lignes : dans l'app iPhone, chaque ligne devient sa propre tuile (`lignes`, src/index.css). */
const LISTE = `lignes iphone:[--retrait:60px] ${CARD}`;
const PRESS = "transition-colors duration-[var(--dur-press)] active:bg-muted";
const LINE = "border-t border-border/70 first:border-t-0";

/** Nombre de nouveautés : un chiffre bleu, sans rond (Marc, 22/12/2026). */
export function MenuCount({ n, className }: { n?: number; className?: string }) {
  if (!n) return null;
  return <span className={cn("shrink-0 text-[15px] font-medium tabular-nums text-primary", className)}>{n > 99 ? "99+" : n}</span>;
}

function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section>
      {title && <h2 className="px-1 pb-2 text-[15px] font-medium text-foreground">{title}</h2>}
      {children}
    </section>
  );
}

/*
 * Les mêmes briques pour le Menu de l'espace créateur (« Plus » du téléphone) : il a ses propres
 * lignes (favoris à étoile, envoi des stats, recommandation), mais la même carte, les mêmes
 * titres de section et les mêmes lignes que le Menu de l'agence (Marc, 22/12/2026).
 */
export const MENU_CARD = CARD;
export const MENU_LISTE = LISTE;
export const MenuSection = Section;

/** Une ligne du Menu sans sous-pages : icône nue, nom, puis un détail, un nombre, un chevron ou un bouton à droite. */
export function MenuLine({ icon: Icon, teinte, label, detail, count, chevron, destructive, trailing, onClick }: {
  icon: LucideIcon;
  /** Couleur de la tuile de l'icône, comme dans Réglages. */
  teinte?: Teinte;
  label: string;
  /** Texte discret à droite du nom (ex. « Changer », « Désactivée »). */
  detail?: ReactNode;
  /** Nouveautés de la page : un chiffre bleu. */
  count?: number;
  chevron?: boolean;
  destructive?: boolean;
  /** Bouton à droite de la ligne (ex. étoile de favori) : la ligne ne l'englobe pas. */
  trailing?: ReactNode;
  onClick: () => void;
}) {
  return (
    <div className={cn(LINE, "flex items-stretch")}>
      <button
        type="button"
        data-haptic={destructive ? undefined : "nav"}
        onClick={onClick}
        className={cn("flex min-h-[52px] min-w-0 flex-1 items-center gap-3.5 pl-4 text-left", trailing ? "pr-1" : "pr-4", destructive ? "text-dangertext" : "text-foreground", PRESS)}
      >
        {teinte ? <TuileVive icon={Icon} teinte={teinte} /> : <Icon className="mx-1 h-[22px] w-[22px] shrink-0" strokeWidth={1.5} />}
        <span className="min-w-0 flex-1 truncate text-[16px]">{label}</span>
        {detail != null && <span className="max-w-[45%] shrink-0 truncate text-[15px] text-muted-foreground">{detail}</span>}
        <MenuCount n={count} />
        {/* App iPhone : une flèche sur chaque ligne qui ouvre une page, comme dans Réglages. */}
        {(chevron || (!trailing && !destructive && detail == null)) && (
          <ChevronRight className={cn("h-[18px] w-[18px] shrink-0 text-faint", !chevron && "hidden iphone:block")} strokeWidth={2} />
        )}
      </button>
      {trailing}
    </div>
  );
}

/** Une page de la liste. Avec des sous-pages : le nom ouvre la page, la flèche les déplie. */
function PageRow({ item, badges, onSelect }: { item: MoreItem; badges: Record<string, number>; onSelect: (id: string, sub?: string) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const kids = item.children ?? [];
  return (
    <div className={LINE}>
      <div className="flex items-stretch">
        <button type="button" data-haptic="nav" onClick={() => onSelect(item.id)} className={cn("flex min-h-[52px] min-w-0 flex-1 items-center gap-3.5 pl-4 text-left", kids.length ? "pr-1" : "pr-4", PRESS)}>
          <TuileVive icon={item.icon} teinte={teinteDePage(item.id)} />
          <span className="min-w-0 flex-1 truncate text-[16px] text-foreground">{item.label}</span>
          <MenuCount n={open ? badges[item.id] : menuCount(item, badges)} />
          {!kids.length && <ChevronRight className="hidden h-[18px] w-[18px] shrink-0 text-faint iphone:block" strokeWidth={2} />}
        </button>
        {kids.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            aria-label={`${t("Sous-pages")} ${item.label}`}
            onClick={() => setOpen((v) => !v)}
            className={cn("grid w-[52px] shrink-0 place-items-center text-muted-foreground", PRESS)}
          >
            <ChevronDown className={cn("h-[18px] w-[18px] transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} strokeWidth={2} />
          </button>
        )}
      </div>
      {kids.length > 0 && (
        <div id={listId} inert={!open} className={cn("grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
          <div className="overflow-hidden">
            <div className="pb-2">
              {kids.map((c) => (
                <button key={c.id} type="button" data-haptic="nav" onClick={() => onSelect(item.id, c.id)} className={cn("flex min-h-11 w-full items-center gap-3 pl-[60px] pr-4 text-left", PRESS)}>
                  <span className="min-w-0 flex-1 truncate text-[15px] text-muted-foreground">{c.label}</span>
                  <MenuCount n={badges[c.id]} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function MoreScreen({
  profile, favorites, sections, onSelect, dark, onToggleTheme, onExit, links = [], badges = {},
}: {
  /** Carte du haut (photo, nom, rôle) : `onClick` ouvre les paramètres. */
  profile: { avatar: ReactNode; name: ReactNode; sub: string; onClick?: () => void };
  /** Pages favorites, en tuiles. */
  favorites: MoreItem[];
  sections: MoreSection[];
  onSelect: (id: string, sub?: string) => void;
  dark: boolean;
  onToggleTheme: () => void;
  onExit: () => void;
  /** Lignes ajoutées sous le profil (ex. Espace créateurs). */
  links?: { icon: LucideIcon; label: string; onClick: () => void }[];
  /** Nouveautés par page (id). */
  badges?: Record<string, number>;
}) {
  const t = useT();
  return (
    <div className="flex flex-col gap-7 pb-4">
      <div className={LISTE}>
        <button type="button" data-haptic="nav" onClick={profile.onClick} className={cn("flex w-full items-center gap-3.5 p-4 text-left", PRESS)}>
          {profile.avatar}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[20px] font-medium leading-tight tracking-[-0.01em] text-foreground">{profile.name}</span>
            <span className="mt-0.5 block truncate text-[14px] text-muted-foreground">{profile.sub}</span>
          </span>
          <ChevronRight className="h-[18px] w-[18px] shrink-0 text-faint" strokeWidth={2} />
        </button>
        {links.map((l) => (
          <button key={l.label} type="button" data-haptic="nav" onClick={l.onClick} className={cn("flex min-h-[52px] w-full items-center gap-3.5 border-t border-border/70 px-4 text-left", PRESS)}>
            <l.icon className="h-[22px] w-[22px] shrink-0 text-foreground" strokeWidth={1.5} />
            <span className="min-w-0 flex-1 truncate text-[16px] text-foreground">{l.label}</span>
            <ChevronRight className="h-[18px] w-[18px] shrink-0 text-faint" strokeWidth={2} />
          </button>
        ))}
      </div>

      {favorites.length > 0 && (
        <Section title={t("Favoris")}>
          <div className="grid grid-cols-2 gap-2.5">
            {favorites.map((it, i) => {
              // Nombre impair : la dernière prend la largeur, en une ligne.
              const wide = i === favorites.length - 1 && i % 2 === 0;
              const count = <MenuCount n={menuCount(it, badges)} className="text-[20px] leading-6" />;
              const icon = <it.icon className="h-6 w-6 shrink-0 text-foreground" strokeWidth={1.5} />;
              const label = <span className="min-w-0 max-w-full truncate text-[16px] font-medium text-foreground">{it.label}</span>;
              return (
                <button
                  key={it.id}
                  type="button"
                  data-haptic="nav"
                  onClick={() => onSelect(it.id)}
                  className={cn(CARD, PRESS, "flex p-4 text-left", wide ? "col-span-2 min-h-[60px] items-center gap-3.5" : "min-h-[88px] flex-col justify-between")}
                >
                  {wide ? <>{icon}<span className="flex min-w-0 flex-1">{label}</span>{count}</> : <><span className="flex w-full items-start justify-between">{icon}{count}</span>{label}</>}
                </button>
              );
            })}
          </div>
        </Section>
      )}

      {sections.map((sec) => (
        <Section key={sec.id} title={sec.label}>
          <div className={LISTE}>
            {sec.items.map((it) => <PageRow key={it.id} item={it} badges={badges} onSelect={onSelect} />)}
          </div>
        </Section>
      ))}

      <div className={LISTE}>
        <div className="flex min-h-[52px] items-center gap-3.5 px-4">
          <Moon className="h-[22px] w-[22px] shrink-0 text-foreground" strokeWidth={1.5} />
          <span className="min-w-0 flex-1 truncate text-[16px] text-foreground">{t("Mode sombre")}</span>
          <IosSwitch label={t("Mode sombre")} checked={dark} onChange={onToggleTheme} />
        </div>
        <button type="button" onClick={onExit} className={cn("flex min-h-[52px] w-full items-center gap-3.5 border-t border-border/70 px-4 text-left text-dangertext", PRESS)}>
          <LogOut className="h-[22px] w-[22px] shrink-0" strokeWidth={1.5} />
          <span className="text-[16px]">{t("Se déconnecter")}</span>
        </button>
      </div>

      <LiensLegaux />
    </div>
  );
}
