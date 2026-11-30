import { supabase } from "./supabase";
import { pokeTeam } from "./team";
import { synchroAgendaApresEcriture } from "./googleCalendar";
import { signalBell } from "./bellRefresh";

/**
 * Helpers de mutation Supabase (miroir de _dbInsert / _dbUpdate / _dbDelete de
 * l'ancienne app). Les tables ont la RLS : agence = tout, créateur = ses données.
 * Un rendez-vous (`events`) écrit ici relance la synchro Google Agenda quelques
 * secondes après (session agence seulement, googleCalendar.ts).
 */

export async function dbInsert<T extends Record<string, unknown>>(
  table: string,
  row: T,
): Promise<(T & { id: string }) | null> {
  const { data, error } = await supabase.from(table).insert(row).select();
  if (error) {
    console.warn(`[db] insert ${table}:`, error.message);
    return null;
  }
  pokeTeam(table); // prévient l'équipe agence (« Gianni a ajouté… »)
  signalBell(table); // la cloche relit si elle lit cette table (src/lib/bellRefresh.ts)
  if (table === "events") synchroAgendaApresEcriture();
  return (data && (data[0] as T & { id: string })) || null;
}

export async function dbUpdate(
  table: string,
  id: string,
  patch: Record<string, unknown>,
): Promise<boolean> {
  // Sync Google Agenda : toute modif UI d'un `event` doit repasser en
  // sync_source='agence' pour être re-poussée vers Google (le trigger DB le
  // force aussi ; on le pose ici pour cohérence du cache optimiste).
  const finalPatch = table === "events" ? { ...patch, sync_source: "agence" } : patch;
  const { data, error } = await supabase.from(table).update(finalPatch).eq("id", id).select("id");
  if (error) {
    console.warn(`[db] update ${table}:`, error.message);
    return false;
  }
  // 0 ligne affectée (sans erreur) = écriture bloquée par la RLS ou ligne inexistante.
  // On renvoie false pour ne PAS afficher un faux « enregistré ✓ » suivi d'un retour en
  // arrière (ex : un créateur qui tente d'éditer un évènement multi-créateurs de l'agence).
  const ok = (data?.length ?? 0) > 0;
  if (ok) pokeTeam(table, patch);
  if (ok) signalBell(table);
  if (ok && table === "events") synchroAgendaApresEcriture();
  return ok;
}

export async function dbDelete(table: string, id: string): Promise<boolean> {
  // Sync Google Agenda : sur `events`, on ne supprime PAS physiquement (sinon la
  // suppression ne serait jamais propagée à Google). On pose un tombstone
  // (deleted=true) que le push transforme en suppression Google, puis pg_cron purge.
  if (table === "events") {
    const { data, error } = await supabase
      .from("events")
      .update({ deleted: true, deleted_at: new Date().toISOString(), sync_source: "agence" })
      .eq("id", id)
      .select("id");
    if (error) {
      console.warn(`[db] soft-delete events:`, error.message);
      return false;
    }
    if (data?.length) {
      pokeTeam("events", { deleted: true });
      signalBell("events");
      synchroAgendaApresEcriture();
    }
    return (data?.length ?? 0) > 0;
  }

  const { data, error } = await supabase.from(table).delete().eq("id", id).select("id");
  if (error) {
    console.warn(`[db] delete ${table}:`, error.message);
    return false;
  }
  if (data?.length) {
    pokeTeam(table);
    signalBell(table);
  }
  return (data?.length ?? 0) > 0;
}

/** Prochain sort_order pour un tableau existant. */
export function nextOrder(rows: { sort_order?: number | null }[]): number {
  return rows.reduce((m, r) => Math.max(m, r.sort_order ?? 0), 0) + 1;
}
