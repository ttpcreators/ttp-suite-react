// ============================================================================
// _shared/tacheResponsableDb.ts : les comptes qui peuvent recevoir une tâche (règles : tacheResponsable.ts).
// Lu par le connecteur (creer_tache, taches, assigner_tache, a_faire) et par alfred-pont (retour).
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { PersonneMcp } from "./tacheResponsable.ts";

type Json = Record<string, unknown>;

/** L'agence et les freelances ; [] avant le SQL 2026-12-20 (colonne absente : rien n'est envoyé). */
export async function personnesTaches(sb: SupabaseClient): Promise<PersonneMcp[]> {
  const sonde = await sb.from("todos").select("assignee").limit(1);
  if (sonde.error) return [];
  const { data } = await sb.from("profiles").select("user_id, display_name, role").in("role", ["agency", "freelance"]);
  return ((data as Json[] | null) ?? []).map((p) => ({
    user_id: String(p.user_id),
    // « Gianni.V » → « Gianni » (même règle que la base, prenom_compte).
    nom: String(p.display_name ?? "").trim().replace(/\.\w*$/, "").trim() || (p.role === "freelance" ? "Freelance" : "Agence"),
    freelance: p.role === "freelance",
  }));
}
