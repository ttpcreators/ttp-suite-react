import { supabase } from "@/lib/supabase";
import { rappelsAbsents, type Rappel } from "@/lib/agentRappels";

/*
 * Lecture des rappels et délégations d'Alfred (agent.rappels, lecture seule : seul le serveur y
 * écrit). Avant le SQL 2026-12-06, la table n'existe pas : « absente », la page Agents n'affiche
 * pas la section. Logique pure : agentRappels.ts.
 */

export type LectureRappels = { etat: "ok"; liste: Rappel[] } | { etat: "absente" } | { etat: "erreur" };

export async function lireRappels(): Promise<LectureRappels> {
  const { data, error } = await supabase.schema("agent").from("rappels").select("*").order("ordre").limit(200);
  if (error) return rappelsAbsents(error) ? { etat: "absente" } : { etat: "erreur" };
  return { etat: "ok", liste: (data as Rappel[] | null) ?? [] };
}
