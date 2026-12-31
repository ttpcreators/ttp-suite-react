import { useState, useEffect, useRef } from "react";
import { TtpSearch } from "@/components/icons/ttp-icons";
import { cn } from "@/lib/utils";
import { X, Trash2, type LucideIcon } from "@/components/icons";
import { useGlobalSearch, type SearchHit } from "@/lib/useGlobalSearch";
import { titleCase } from "@/lib/utils";
import { ALL_ITEMS, type ViewId } from "@/lib/nav";
import { PAGE_ALIASES, normSearch } from "@/lib/pageAliases";
import { KIND_META } from "@/lib/searchKinds";
import { ChampRecherche, ResultatsRecherche } from "@/components/ui/recherche";
import { buildDeepLink, openDeepLink } from "@/lib/deepLink";

// Pages navigables depuis la recherche (nav agence + Corbeille).
const PAGES: { id: ViewId; label: string; icon: LucideIcon }[] = [
  ...ALL_ITEMS,
  { id: "corbeille", label: "Corbeille", icon: Trash2 },
];
const norm = normSearch;

export function GlobalSearch({
  query,
  setQuery,
  onOpenCreator,
  onGoto,
  hidden = [],
  inline = false,
  suggestions = [],
  variant = "bar",
  onActivate,
  className,
}: {
  query: string;
  setQuery: (q: string) => void;
  onOpenCreator: (name: string) => void;
  onGoto: (id: ViewId) => void;
  /** Pages masquées pour ce profil (ex. Finance / Accès pour un membre). */
  hidden?: ViewId[];
  /** Résultats affichés sous le champ, dans la page (écran de recherche plein écran sur téléphone). */
  inline?: boolean;
  /** Écran du téléphone : les pages à proposer avant d'écrire (les favoris). */
  suggestions?: ViewId[];
  /** « sidebar » : champ compact en tête du menu (⌘K pour y aller), résultats sur le côté. */
  variant?: "bar" | "sidebar";
  /** Sidebar : le champ devient un bouton qui ouvre la palette ⌘K (qui gère alors ⌘K). */
  onActivate?: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const side = variant === "sidebar";
  // ⌘K / Ctrl+K : place le curseur dans la recherche, où que l'on soit (sauf si la
  // palette ⌘K est branchée : c'est elle qui s'ouvre).
  useEffect(() => {
    if (!side || onActivate) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [side, onActivate]);
  // Texte d'aide court sur mobile (le long était tronqué au milieu d'un mot).
  const [narrow] = useState(() => typeof window !== "undefined" && window.innerWidth < 640);
  const { hits: rawHits, loading } = useGlobalSearch(query);
  // Résultats menant à une page masquée : retirés (jamais de page fondateur pour un membre).
  const hits = rawHits.filter((h) => { const v = KIND_META[h.kind].view; return !v || !hidden.includes(v); });
  const show = open && query.trim().length >= 2;

  const q = norm(query.trim());
  const pageHits =
    q.length >= 2
      ? PAGES.filter((p) => !hidden.includes(p.id)).filter((p) => norm(p.label).includes(q) || (PAGE_ALIASES[p.id] ?? []).some((a) => norm(a).includes(q))).slice(0, 5)
      : [];

  const gotoPage = (id: ViewId) => {
    onGoto(id);
    setQuery("");
    setOpen(false);
  };

  const pick = (h: SearchHit) => {
    setOpen(false);
    if (h.kind === "creator") {
      onOpenCreator(h.value);
      setQuery("");
    } else {
      const v = KIND_META[h.kind].view;
      if (v) onGoto(v); // garde la requête → la vue cible filtre dessus
    }
  };

  // Téléphone : l'écran « Rechercher ». Une ligne ouvre l'objet lui-même, pas seulement sa page.
  if (inline) {
    const mot = query.trim();
    const lignePage = (p: (typeof PAGES)[number]) => ({ cle: p.id, icon: p.icon, titre: p.label, onClick: () => gotoPage(p.id) });
    const ouvrir = (h: SearchHit) => {
      const vue = KIND_META[h.kind].view;
      if (!h.id || !vue) return pick(h);
      setQuery("");
      openDeepLink(buildDeepLink({ open: "view", view: vue, item: h.id }));
    };
    const sortes = [["creator", "Créateurs"], ["collab", "Collabs"], ["contact", "Contacts"], ["prospect", "Négociations"], ["brief", "Briefs"], ["invoice", "Factures"], ["todo", "Tâches"]] as const;
    const proposees = [...suggestions, "roster", "facturation", "contacts", "briefs", "planning"].filter((id, i, l) => l.indexOf(id) === i && !hidden.includes(id as ViewId)).flatMap((id) => PAGES.find((p) => p.id === id) ?? []);
    return (
      <div className={className}>
        <ChampRecherche value={query} onChange={setQuery} placeholder="Page, créateur, marque, facture…" />
        <ResultatsRecherche
          groupes={mot.length < 2
            ? [{ titre: "Aller à", lignes: proposees.slice(0, 7).map(lignePage) }]
            : [
                { titre: "Pages", lignes: pageHits.map(lignePage) },
                ...sortes.map(([sorte, titre]) => ({
                  titre,
                  lignes: hits.filter((h) => h.kind === sorte).map((h, i) => ({ cle: `${h.id ?? h.value}-${i}`, icon: KIND_META[sorte].icon, titre: sorte === "creator" ? titleCase(h.label) : h.label, detail: sorte === "todo" && h.sub ? titleCase(h.sub) : h.sub, onClick: () => ouvrir(h) })),
                })),
              ]}
          vide={loading ? "Recherche…" : `Rien pour « ${mot} ».`}
        />
      </div>
    );
  }

  // Menu (ordinateur) avec la palette : un faux champ qui l'ouvre, même allure.
  if (side && onActivate) {
    return (
      <button
        type="button"
        onClick={onActivate}
        className={cn("flex h-9 w-full items-center gap-2.5 rounded-[12px] bg-field pl-2.5 pr-2 text-left text-foreground transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30", className)}
        aria-label="Rechercher ou lancer une action (⌘K)"
      >
        <TtpSearch className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-[14px] text-muted-foreground">Rechercher</span>
        <kbd className="shrink-0 rounded-[5px] border border-b-2 border-input bg-surface px-1.5 font-sans text-[11px] font-medium leading-[16px] text-foreground/70">⌘K</kbd>
      </button>
    );
  }

  return (
    <div className={cn("relative w-full", !side && "max-w-[220px] sm:max-w-md md:max-w-xl", className)}>
      {/* Champ contrôlé — langage de l’Aperçu : champ clair bordé, halo discret au focus. */}
      <div className={cn(
        "flex items-center gap-2.5 text-foreground transition-shadow",
        side
          ? "h-9 rounded-[12px] bg-field pl-2.5 pr-2 focus-within:ring-2 focus-within:ring-ring/30"
          : "h-10 rounded-full border border-border bg-surface px-4 focus-within:border-foreground/30 focus-within:ring-2 focus-within:ring-foreground/10",
      )}>
        <TtpSearch className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              if (pageHits[0]) gotoPage(pageHits[0].id);
              else if (hits[0]) pick(hits[0]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          enterKeyHint="search"
          placeholder={side ? "Rechercher" : narrow ? "Rechercher…" : "Page, créateur, contact, facture…"}
          aria-label="Rechercher une page, un créateur, un contact, une facture"
          className={cn("h-full min-w-0 flex-1 bg-transparent text-foreground outline-none", side ? "text-[14px] placeholder:text-muted-foreground" : "text-[13px] placeholder:text-faint")}
        />
        {side && !query && <kbd className="shrink-0 rounded-[5px] border border-b-2 border-input bg-surface px-1.5 font-sans text-[11px] font-medium leading-[16px] text-foreground/70">⌘K</kbd>}
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setOpen(false);
            }}
            className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
            aria-label="Effacer la recherche"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {show && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className={cn(
            "overflow-y-auto rounded-xl border border-border bg-surface p-1.5",
            side ? "absolute left-0 top-[calc(100%+8px)] z-50 max-h-[70vh] w-[440px] shadow-xl" : "absolute left-0 right-0 top-[calc(100%+8px)] z-50 max-h-[60vh] shadow-xl",
          )}>
            {loading && hits.length === 0 && pageHits.length === 0 ? (
              <div className="px-3 py-4 text-xs text-muted-foreground">Recherche…</div>
            ) : hits.length === 0 && pageHits.length === 0 ? (
              <div className="px-3 py-4 text-xs text-muted-foreground">Aucun résultat pour « {query.trim()} ».</div>
            ) : (
              <>
                {pageHits.length > 0 && (
                  <>
                    <div className="px-3 pb-1 pt-1 text-[11px] font-medium text-muted-foreground">Pages</div>
                    {pageHits.map((p) => (
                      <button
                        key={`pg-${p.id}`}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => gotoPage(p.id)}
                        className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-rowhover"
                      >
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-panel text-muted-foreground">
                          <p.icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{p.label}</span>
                        <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[9px] font-semibold uppercase text-primary">Page</span>
                      </button>
                    ))}
                    {hits.length > 0 && <div className="mx-2 my-1 h-px bg-border/60" />}
                  </>
                )}
                {hits.map((h, i) => {
                const M = KIND_META[h.kind];
                const label = h.kind === "creator" ? titleCase(h.label) : h.label;
                const sub = h.kind === "todo" && h.sub ? titleCase(h.sub) : h.sub;
                return (
                  <button
                    key={i}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(h)}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-rowhover"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-panel text-muted-foreground">
                      <M.icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">{label}</span>
                      {sub && <span className="block truncate text-[11px] text-faint">{sub}</span>}
                    </span>
                    <span className="shrink-0 rounded-full bg-rowhover px-2 py-0.5 text-[9px] font-semibold uppercase text-muted-foreground">
                      {M.label}
                    </span>
                  </button>
                );
                })}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
