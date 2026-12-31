import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { PageActive } from "@/lib/useLive";
import { NavActionSlotContext } from "@/lib/navAction";
import { SearchContext, useSearch } from "@/lib/search";

/*
 * Page gardée ouverte sur iPhone (src/lib/keptPages.ts choisit lesquelles) : affichée quand
 * c'est la page en cours, sinon cachée (display: none) sans être démontée. On la retrouve
 * telle qu'on l'a laissée : sous-onglet, recherche, mail ouvert, saisie en cours.
 *
 * Cachée, elle ne travaille pas :
 *   - ses rafraîchissements attendent qu'elle réapparaisse (PageActive, useLive) ;
 *   - ses vidéos et sons sont mis en pause, ses chargements et feuilles ne s'animent plus ;
 *   - son « + » ne monte pas dans la barre de titre (seule la page affichée y a droit) ;
 *   - la recherche générale tapée ailleurs ne la refiltre pas à chaque lettre.
 * La structure rendue ne change jamais entre affichée et cachée : React ne remonte rien.
 */
export function KeptPage({ shown, navSlot, children }: { shown: boolean; navSlot: HTMLElement | null; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // Même objet tant que la recherche est vide : se montrer ou se cacher ne redessine pas la page.
  const { query, setQuery } = useSearch();
  const visible = shown ? query : "";
  const search = useMemo(() => ({ query: visible, setQuery }), [visible, setQuery]);
  useEffect(() => {
    if (shown) return;
    ref.current?.querySelectorAll<HTMLMediaElement>("video, audio").forEach((m) => {
      if (!m.paused) m.pause();
    });
  }, [shown]);
  return (
    <div ref={ref} hidden={!shown}>
      <PageActive active={shown}>
        <NavActionSlotContext.Provider value={shown ? navSlot : null}>
          <SearchContext.Provider value={search}>{children}</SearchContext.Provider>
        </NavActionSlotContext.Provider>
      </PageActive>
    </div>
  );
}
