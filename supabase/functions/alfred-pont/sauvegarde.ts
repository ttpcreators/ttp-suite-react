// ============================================================================
// alfred-pont/sauvegarde.ts : la mémoire d'Alfred arrive de son Mac, ou y retourne (agents/alfred/
// sauvegarde.mjs ; demande de Marc, 1er janvier 2027). Étapes : etat, deposer, reprendre, archiver.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { archiver, deposer, lireEtat, reprendre } from "../_shared/sauvegardeAgentDb.ts";

export async function sauvegarde(sb: SupabaseClient, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (body.etape === "deposer") return await deposer(sb, body);
  if (body.etape === "reprendre") return await reprendre(sb, body.jour);
  if (body.etape === "archiver") return await archiver(sb, body.nom, body.paquet);
  if (body.etape !== "etat") return { error: "etape" };
  const etat = await lireEtat(sb);
  return { etat, reglages: etat?.reglages ?? [] };
}
