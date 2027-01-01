import { Phone } from "@/components/icons";
import { ListeAppels } from "@/components/appels-liste";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingRows } from "@/components/ui/loading";
import { useAppels } from "@/lib/appelsDb";
import { useRestrictedViews } from "@/lib/restrictedViews";
import { useSearch } from "@/lib/search";
import { chercherAppels } from "../../supabase/functions/_shared/appels.ts";

/*
 * « Appels » (Marc, 1er janv. 2027) : le résumé de ses appels, pour Gianni et lui seulement. App.tsx ne montre
 * la page qu'à ces deux comptes, et la base refuse les autres (sql/2027-01-01-appels.sql).
 */
export function Appels() {
  const lit = !useRestrictedViews().includes("appels");
  const { etat, appels } = useAppels(lit);
  const { query } = useSearch();
  if (!lit) return null;
  if (etat === "lecture") return <LoadingRows label="Chargement" />;
  if (etat === "erreur") return <EmptyState icon={Phone} title="Lecture impossible" text="Vérifie ta connexion : la page se relit toute seule." />;
  const visibles = chercherAppels(appels, query);
  if (!visibles.length) return <EmptyState icon={Phone} title={appels.length ? "Aucun résultat" : "Aucun appel"} text={appels.length ? "Essaie un autre mot." : "Le résumé de chaque appel arrivera ici, quelques minutes après."} />;
  return <ListeAppels key={query} appels={visibles} />;
}
