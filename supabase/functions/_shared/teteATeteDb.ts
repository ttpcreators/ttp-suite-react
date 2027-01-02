// ============================================================================
// _shared/teteATeteDb.ts : ce qui s'écrit dans le journal d'accompagnement d'un créateur (blob `creatorJournal`).
// ----------------------------------------------------------------------------
// Une seule porte pour noter_echange_createur, noter_visio et deposer_appel (1er janvier 2027). Règles pures :
// teteATete.ts. Toute l'équipe lit ce journal : ce qui s'est dit dans un appel n'y va jamais.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { readAppState } from "./appState.ts";
import { ajouterEchange, cleDe, CLE_JOURNAL, echangeFait, type Echange } from "./teteATete.ts";

const journalDe = async (sb: SupabaseClient, cle: string): Promise<Partial<Echange>[]> => {
  const l = ((await readAppState(sb as never))[CLE_JOURNAL] as Record<string, unknown> | undefined)?.[cle];
  return Array.isArray(l) ? l : [];
};
const ranger = async (sb: SupabaseClient, cle: string, l: unknown[]): Promise<void> => {
  const { error } = await sb.rpc("app_state_merge", { p_key: CLE_JOURNAL, p_set: { [cle]: l }, p_remove: [] });
  if (error) throw new Error(error.message);
};

/** Range un échange chez CE créateur et rend la date du prochain point, ou pourquoi ça n'a pas marché. */
export async function noterPoint(sb: SupabaseClient, createur: string, e: Pick<Echange, "id" | "date" | "type"> & Partial<Echange>, aujourdhui: string): Promise<{ prochain: string } | { erreur: string }> {
  try {
    const cle = cleDe(createur), journal = await journalDe(sb, cle);
    const fait = echangeFait(journal, e, aujourdhui);
    await ranger(sb, cle, ajouterEchange(journal, fait));
    return { prochain: fait.prochainPoint };
  } catch (x) {
    return { erreur: (x as Error).message };
  }
}

/** Le point n'était pas avec lui (nom corrigé) : sa ligne part. */
export async function enleverPoint(sb: SupabaseClient, createur: string, ids: readonly string[]): Promise<void> {
  const cle = cleDe(createur), journal = await journalDe(sb, cle), reste = journal.filter((x) => !ids.includes(String(x?.id)));
  if (reste.length < journal.length) await ranger(sb, cle, reste);
}
