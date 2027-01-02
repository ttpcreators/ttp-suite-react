// ============================================================================
// alfred-pont/visio.ts : les boutons sous « ton appel, il a donné quoi ? » (1er janvier 2027).
// ----------------------------------------------------------------------------
// « Pas eu lieu » ou « Rien à suivre », touché par Marc depuis son téléphone : noté tout de suite au
// journal, comme noter_visio (ttp-mcp/visio.ts). La question ne revient plus, et Alfred n'est lancé que
// s'il reste quelque chose à faire. Ce qui s'est dit dans un appel ne passe jamais par ici.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { ACTION_VISIO, detailVisio, type Resultat } from "../_shared/apresVisio.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GESTES = new Map<string, Resultat>([["non", "pas_eu_lieu"], ["rien", "interne"]]);

export async function visioTouchee(sb: SupabaseClient, corps: Record<string, unknown>): Promise<{ ok: true } | { error: string }> {
  const id = String(corps.id ?? "").toLowerCase();
  const resultat = GESTES.get(String(corps.geste ?? ""));
  if (!UUID.test(id) || !resultat) return { error: "bouton inconnu" };
  const { data, error } = await sb.from("events").select("id, title").eq("id", id).maybeSingle<{ id: string; title: string | null }>();
  if (error) throw new Error(error.message);
  if (!data) return { error: "rendez-vous introuvable" };
  const { error: eJ } = await sb.schema("agent").from("journal").insert({ action: ACTION_VISIO, detail: detailVisio({ rdv: id, resultat, resume: `${String(data.title ?? "").trim()} (Marc, Telegram)` }) });
  if (eJ) throw new Error(eJ.message);
  return { ok: true };
}
