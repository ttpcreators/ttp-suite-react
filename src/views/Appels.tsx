import { useState } from "react";
import { Phone } from "@/components/icons";
import { ListeAppels } from "@/components/appels-liste";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterPanel } from "@/components/ui/filter-panel";
import { Field, Picker } from "@/components/ui/form";
import { LoadingRows } from "@/components/ui/loading";
import { PillSearch } from "@/components/ui/pill-search";
import { useAppels, usePassages } from "@/lib/appelsDb";
import { useIntent } from "@/lib/openIntent";
import { useRestrictedViews } from "@/lib/restrictedViews";
import { useSearch } from "@/lib/search";
import { appelsAvec, chercherAppels, personnesDesAppels } from "../../supabase/functions/_shared/appels.ts";

/*
 * « Appels » (Marc, 1er janv. 2027) : le compte rendu et le texte de ses appels, pour Gianni et lui seulement. App.tsx ne
 * montre la page qu'à ces deux comptes, et la base refuse les autres (sql/2027-01-01-appels.sql).
 */
export function Appels() {
  const lit = !useRestrictedViews().includes("appels");
  const { etat, appels } = useAppels(lit);
  const { query } = useSearch();
  const [pageQ, setPageQ] = useState("");
  const [personne, setPersonne] = useState("");
  const [vise, setVise] = useState<string | null>(null);
  // Un lien (tâche « Démarcher les marques de l'appel du… ») : l'appel s'ouvre, sans recherche ni filtre devant.
  useIntent("appels:open", (id) => {
    setPageQ("");
    setPersonne("");
    setVise(id?.toLowerCase() ?? null);
  });
  const mots = lit ? pageQ || query : "";
  const passages = usePassages(mots);
  if (!lit) return null;
  if (etat === "lecture") return <LoadingRows label="Chargement" />;
  if (etat === "erreur") return <EmptyState icon={Phone} title="Lecture impossible" text="Vérifie ta connexion : la page se relit toute seule." />;
  if (!appels.length) return <EmptyState icon={Phone} title="Aucun appel" text="Le compte rendu de chaque appel arrivera ici, quelques minutes après." />;
  const personnes = personnesDesAppels(appels);
  const dansLeResume = new Set(chercherAppels(appels, mots).map((a) => a.id));
  const visibles = appelsAvec(appels, personne).filter((a) => dansLeResume.has(a.id) || passages.has(a.id));
  return (
    <div className="flex flex-col gap-4">
      {appels.length > 1 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <PillSearch className="sm:max-w-sm" value={pageQ} onChange={setPageQ} placeholder="Rechercher" />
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
      {visibles.length
        ? <ListeAppels key={`${mots}|${personne}`} appels={visibles} ouvrir={vise} passages={passages} />
        : <EmptyState icon={Phone} title="Aucun résultat" text="Essaie un autre mot." />}
    </div>
  );
}
