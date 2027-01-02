import { useEffect, useRef, useState } from "react";
import { FicheAppel, LigneAppel, useCreateursAppels } from "@/components/appel-fiche";
import { PLUS } from "@/components/appels-liste";
import { ChevronLeft, Phone } from "@/components/icons";
import { RetourFiche } from "@/components/mobile/retour-fiche";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterPanel } from "@/components/ui/filter-panel";
import { Field, Picker } from "@/components/ui/form";
import { GROUPE_LIGNES } from "@/components/ui/ligne-reglage";
import { LoadingRows } from "@/components/ui/loading";
import { PillSearch } from "@/components/ui/pill-search";
import { useAppels, useNotesAppels, usePassages } from "@/lib/appelsDb";
import { parMoment } from "@/lib/appelsGroupes";
import { todayISO } from "@/lib/dates";
import { glisser } from "@/lib/glisser";
import { useIntent } from "@/lib/openIntent";
import { useRestrictedViews } from "@/lib/restrictedViews";
import { useSearch } from "@/lib/search";
import { cn } from "@/lib/utils";
import { appelsAvec, chercherAppels, personnesDesAppels, type Appel } from "../../supabase/functions/_shared/appels.ts";

/** Lignes montrées d'abord : les autres s'ouvrent par « Voir plus ». */
const PAR_PAGE = 30;

/** La place de montrer la liste et l'appel côte à côte ; sinon, l'appel a sa page. Mesurée sur la page : elle peut n'être qu'un volet. */
const COTE_A_COTE = 860;

/*
 * « Appels » (Marc, 1er janv. 2027) : le compte rendu et le texte de ses appels, pour Gianni et lui seulement. App.tsx ne
 * montre la page qu'à ces deux comptes, et la base refuse les autres (sql/2027-01-01-appels.sql).
 */
export function Appels() {
  const page = useRef<HTMLDivElement>(null);
  const [large, setLarge] = useState(() => typeof window !== "undefined" && window.innerWidth >= 1180);
  useEffect(() => {
    const el = page.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e.contentRect.width > 0 && setLarge(e.contentRect.width >= COTE_A_COTE)); // cachée : rien à mesurer
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return <div ref={page} className="min-w-0"><Contenu large={large} /></div>;
}

function Contenu({ large }: { large: boolean }) {
  const lit = !useRestrictedViews().includes("appels");
  const { etat, appels } = useAppels(lit);
  const { query, setQuery } = useSearch();
  const [pageQ, setPageQ] = useState("");
  const [personne, setPersonne] = useState("");
  const [vise, setVise] = useState<string | null>(null);
  const [montres, setMontres] = useState(PAR_PAGE);
  // Un lien (tâche « Démarcher les marques de l'appel du… ») : l'appel s'ouvre, sans recherche ni filtre devant.
  useIntent("appels:open", (id) => {
    setPageQ("");
    setPersonne("");
    setQuery("");
    setVise(id?.toLowerCase() ?? null);
  });
  const mots = lit ? pageQ || query : "";
  const detail = useRef<HTMLDivElement>(null);
  const passages = usePassages(mots);
  const notes = useNotesAppels(lit);
  const createurs = useCreateursAppels();
  if (!lit) return null;
  if (etat === "lecture") return <LoadingRows label="Chargement" />;
  if (etat === "erreur") return <EmptyState icon={Phone} title="Lecture impossible" text="Vérifie ta connexion : la page se relit toute seule." />;
  if (!appels.length) return <EmptyState icon={Phone} title="Aucun appel" text="Le compte rendu de chaque appel arrivera ici, quelques minutes après." />;
  const personnes = personnesDesAppels(appels);
  const dansLeResume = new Set(chercherAppels(appels, mots).map((a) => a.id));
  const visibles = appelsAvec(appels, personne).filter((a) => dansLeResume.has(a.id) || passages.has(a.id));
  const absent = !!vise && !appels.some((a) => a.id === vise); // supprimé depuis : on le dit, au lieu d'en ouvrir un autre
  const choisi = visibles.find((a) => a.id === vise) ?? (large && !absent ? visibles[0] : undefined);
  const fiche = (a: Appel, tel: boolean) => <FicheAppel key={a.id} a={a} createur={a.creator_id ? createurs.get(a.creator_id) : undefined} note={notes.get(a.id)} passages={passages.get(a.id)} tel={tel} />;
  if (choisi && !large) {
    const fermer = () => setVise(null);
    return (
      <div ref={detail} className="flex scroll-mt-5 flex-col gap-3">
        <RetourFiche label="Appels" onClick={fermer}>
          <button type="button" onClick={fermer} className="-ml-1 inline-flex min-h-9 items-center gap-1 self-start text-[14px] text-muted-foreground transition-colors hover:text-foreground"><ChevronLeft className="h-4 w-4" /> Appels</button>
        </RetourFiche>
        {fiche(choisi, true)}
      </div>
    );
  }
  const ouvrir = (id: string) => {
    if (!large) glisser("avant", () => setVise(id));
    else setVise(id);
    // Choisi tout en bas d'une longue liste : l'appel se lit depuis son début.
    requestAnimationFrame(() => {
      const el = detail.current;
      if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" });
    });
  };
  const nb = Math.max(montres, visibles.findIndex((a) => a.id === vise) + 1);
  const groupes = parMoment(visibles.slice(0, nb), todayISO());
  const liste = (
    <div className="flex min-w-0 flex-col gap-4">
      {appels.length > 1 && (
        <div className="flex items-center gap-2">
          <PillSearch className="min-w-0 flex-1" value={pageQ} onChange={setPageQ} placeholder="Rechercher" />
          {personnes.length > 1 && (
            <FilterPanel
              activeCount={personne ? 1 : 0}
              onClear={() => setPersonne("")}
              groups={[]}
              extra={
                <Field label="Personne" forme="ligne">
                  <Picker ariaLabel="Filtrer par personne" value={personne} onChange={setPersonne} options={[{ value: "", label: "Toutes" }, ...personnes.map((p) => ({ value: p.cle, label: p.nom }))]} />
                </Field>
              }
            />
          )}
        </div>
      )}
      {absent && <p className="text-[14px] text-muted-foreground">Cet appel n'est plus là.</p>}
      {groupes.map((g) => (
        <section key={g.titre} aria-label={g.titre}>
          <h2 className="mb-2 text-[17px] font-medium leading-tight text-foreground">{g.titre}</h2>
          <div className={cn(GROUPE_LIGNES, "iphone:[--retrait:70px]")}>
            {g.appels.map((a) => (
              <LigneAppel key={a.id} a={a} createur={a.creator_id ? createurs.get(a.creator_id) : undefined} note={notes.get(a.id)} trouve={passages.get(a.id)?.[0]} choisi={large && choisi?.id === a.id} heure={g.titre === "Aujourd'hui" || g.titre === "Hier"} onOuvrir={() => ouvrir(a.id)} />
            ))}
          </div>
        </section>
      ))}
      {visibles.length > nb && <button type="button" className={PLUS} onClick={() => setMontres(nb + PAR_PAGE)}>Voir plus</button>}
      {!visibles.length && <EmptyState icon={Phone} title="Aucun résultat" text="Essaie un autre mot." />}
    </div>
  );
  if (!large || !choisi) return liste;
  return (
    <div className="grid grid-cols-[minmax(320px,400px)_minmax(0,1fr)] items-start gap-5">
      {liste}
      <div ref={detail} className="min-w-0 scroll-mt-5">{fiche(choisi, false)}</div>
    </div>
  );
}
