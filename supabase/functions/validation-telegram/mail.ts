// « Lire son mail » (1er janvier 2027) : le dernier message reçu du fil où le brouillon de la carte répond.
// Lecture seule. Le fil vient du brouillon lui même, jamais d'un texte écrit par l'agent.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { vientDeNous } from "../_shared/dossier.ts";
import type { MailRecu } from "../_shared/mailDeplie.ts";
import { brouillonDe } from "../_shared/verrouAgent.ts";
import { lireBrouillonComplet } from "../ttp-mcp/brouillonVerrou.ts";
import { lireMailEntier } from "../ttp-mcp/gmail.ts";

export async function mailDeLaCarte(sb: SupabaseClient, a: { type: string; outil?: unknown }): Promise<MailRecu | null> {
  const b = brouillonDe({ type: a.type, outil: a.outil });
  if (!b) return null;
  const { fil } = await lireBrouillonComplet(sb, b.boite, b.brouillon);
  if (!fil) return null;
  const nous = (de: string) => vientDeNous(de, b.boite, Deno.env.get("AGENCY_MAIL_DOMAIN") ?? "ttpcreators.pro");
  const m = await lireMailEntier(sb, b.boite, fil, 0, nous);
  return m ? { de: m.de, ts: m.ts, texte: m.texte, pieces: m.pieces, nous: nous(m.de) } : null;
}
