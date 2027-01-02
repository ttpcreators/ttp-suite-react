import { MOTIF_SUIVI, OUVERTE_OU_SUIVIE } from "../../supabase/functions/_shared/suiviClaude.ts";
import { PAGE_ROWS } from "./fetchAllRows";
import { supabase } from "./supabase";

/** Les terminées gardées dans la liste ; les plus anciennes se retrouvent par la recherche ou par un lien. */
const TERMINEES = 600;
/** PostgREST, pour `.or()` : ni un suivi, ni une tâche sans détail oubliée par le « pas comme ». */
const PAS_UN_SUIVI = `descr.is.null,descr.not.ilike.${JSON.stringify(MOTIF_SUIVI)}`;

/**
 * Les tâches de l'agence, pour la To-do, l'accueil et les widgets : toutes les ouvertes et tous les
 * suivis, puis les dernières terminées. La base ne rend jamais plus de 1 000 lignes par requête
 * (fetchAllRows.ts) : lues d'un bloc par `sort_order`, avec 1 583 tâches, 12 encore ouvertes
 * n'apparaissaient plus nulle part dans l'app (relevé du 2 janvier 2027).
 */
export async function lireTaches<T extends { id: string }>(): Promise<{ data: T[]; error: { message: string } | null }> {
  const [vivantes, faites] = await Promise.all([
    supabase.from("todos").select("*").or(OUVERTE_OU_SUIVIE).order("sort_order").limit(PAGE_ROWS),
    supabase.from("todos").select("*").eq("done", true).or(PAS_UN_SUIVI).order("done_at", { ascending: false, nullsFirst: false }).limit(TERMINEES),
  ]);
  const error = vivantes.error ?? faites.error;
  return { data: error ? [] : [...((vivantes.data ?? []) as T[]), ...((faites.data ?? []) as T[])], error };
}
