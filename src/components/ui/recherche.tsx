import { useEffect, useRef, type ReactNode } from "react";
import { TtpSearch } from "@/components/icons/ttp-icons";
import { ChevronRight, X, type LucideIcon } from "@/components/icons";
import { IconeLigne } from "@/components/ui/icone-ligne";
import { GROUPE_LIGNES } from "@/components/ui/ligne-reglage";
import { useT } from "@/lib/i18n";

/*
 * L'écran « Rechercher » du téléphone, le même des deux côtés : le champ, puis des lignes rangées par sorte.
 * Avant d'écrire, les pages les plus utiles : jamais un écran vide.
 */

export type LigneTrouvee = { cle: string; icon: LucideIcon; titre: string; detail?: string; onClick: () => void };
export type GroupeTrouve = { titre: string; lignes: LigneTrouvee[] };

export function ChampRecherche({ value, onChange, placeholder, onEntree }: { value: string; onChange: (x: string) => void; placeholder: string; onEntree?: () => void }) {
  const t = useT();
  const champ = useRef<HTMLInputElement>(null);
  // Après l'ouverture de l'écran : le clavier qui monte pendant qu'il glisse le ferait sauter.
  useEffect(() => {
    const minuteur = setTimeout(() => champ.current?.focus({ preventScroll: true }), 60);
    return () => clearTimeout(minuteur);
  }, []);
  return (
    <div className="relative">
      <TtpSearch aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" />
      <input
        ref={champ}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.currentTarget.blur();
          onEntree?.();
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-12 w-full appearance-none rounded-full bg-field pl-11 pr-11 text-[16px] text-foreground outline-none placeholder:text-muted-foreground focus:shadow-[inset_0_0_0_1px_var(--foreground)] [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" onClick={() => { onChange(""); champ.current?.focus(); }} aria-label={t("Effacer")} className="absolute right-0 top-0 grid h-12 w-12 place-items-center text-muted-foreground">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function ResultatsRecherche({ groupes, vide }: { groupes: GroupeTrouve[]; /** Ce qui s'affiche quand rien n'est trouvé. */ vide?: ReactNode }) {
  const pleins = groupes.filter((g) => g.lignes.length > 0);
  if (!pleins.length) return vide ? <p className="px-1 pt-6 text-[15px] leading-snug text-muted-foreground">{vide}</p> : null;
  return (
    <div className="flex flex-col gap-6 pt-6">
      {pleins.map((g) => (
        <section key={g.titre} aria-label={g.titre}>
          <h2 className="px-1 pb-2 text-[17px] font-medium leading-tight text-foreground">{g.titre}</h2>
          <div className={GROUPE_LIGNES}>
            {g.lignes.map((l) => (
              <button key={l.cle} type="button" data-haptic="nav" onClick={l.onClick} className="flex min-h-[52px] w-full items-center gap-3.5 px-4 py-2 text-left transition-colors active:bg-muted">
                <IconeLigne icon={l.icon} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] leading-snug text-foreground">{l.titre}</span>
                  {l.detail && <span className="block truncate text-[13px] leading-snug text-muted-foreground">{l.detail}</span>}
                </span>
                <ChevronRight aria-hidden className="h-[18px] w-[18px] shrink-0 text-faint" />
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
