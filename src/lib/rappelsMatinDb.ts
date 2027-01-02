import { supabase } from "./supabase";
import { rappelsActifs, rappelsColonneAbsente, type ReglageCreateur } from "./rappelsMatin";

/*
 * Accès base des interrupteurs « Rappels du matin » et « Mail du soir » (logique pure :
 * rappelsMatin.ts). Le créateur écrit la colonne du réglage sur SA fiche (règle
 * creators_creator_update) ; tant qu'elle manque : « absent », l'interrupteur reste caché.
 */

export type EtatRappels = { etat: "ok"; actifs: boolean } | { etat: "absent" } | { etat: "erreur" };

export async function lireRappelsMatin(creator: string, reglage: ReglageCreateur): Promise<EtatRappels> {
  const { data, error } = await supabase.from("creators").select(reglage).eq("name", creator).maybeSingle();
  if (error) return rappelsColonneAbsente(error, reglage) ? { etat: "absent" } : { etat: "erreur" };
  if (!data) return { etat: "erreur" };
  return { etat: "ok", actifs: rappelsActifs((data as Partial<Record<ReglageCreateur, boolean | null>>)[reglage]) };
}

/** true = enregistré (une ligne modifiée, la sienne). */
export async function ecrireRappelsMatin(creator: string, reglage: ReglageCreateur, actifs: boolean): Promise<boolean> {
  const { data, error } = await supabase.from("creators").update({ [reglage]: actifs }).eq("name", creator).select("name");
  return !error && (data?.length ?? 0) > 0;
}

/** Côté agence : la colonne du réglage existe-t-elle ? Un interrupteur sans effet ne s'affiche pas. */
export async function reglageCreateurPret(reglage: ReglageCreateur): Promise<boolean> {
  const { error } = await supabase.from("creators").select(reglage).limit(1);
  return !error;
}
