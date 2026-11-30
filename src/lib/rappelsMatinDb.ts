import { supabase } from "./supabase";
import { rappelsActifs, rappelsColonneAbsente } from "./rappelsMatin";

/*
 * Accès base de l'interrupteur « Rappels du matin » (logique pure : rappelsMatin.ts).
 * Le créateur écrit `creators.rappels_matin` sur SA fiche (règle creators_creator_update) ;
 * avant le SQL 2026-11-30 la colonne manque : « absent », l'interrupteur reste caché.
 */

export type EtatRappels = { etat: "ok"; actifs: boolean } | { etat: "absent" } | { etat: "erreur" };

export async function lireRappelsMatin(creator: string): Promise<EtatRappels> {
  const { data, error } = await supabase.from("creators").select("rappels_matin").eq("name", creator).maybeSingle();
  if (error) return rappelsColonneAbsente(error) ? { etat: "absent" } : { etat: "erreur" };
  if (!data) return { etat: "erreur" };
  return { etat: "ok", actifs: rappelsActifs((data as { rappels_matin?: boolean | null }).rappels_matin) };
}

/** true = enregistré (une ligne modifiée, la sienne). */
export async function ecrireRappelsMatin(creator: string, actifs: boolean): Promise<boolean> {
  const { data, error } = await supabase.from("creators").update({ rappels_matin: actifs }).eq("name", creator).select("name");
  return !error && (data?.length ?? 0) > 0;
}
