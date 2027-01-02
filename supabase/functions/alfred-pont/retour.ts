// ============================================================================
// alfred-pont/retour.ts : Marc revient après plusieurs heures (1er janvier 2027 : « que tu puisses vite
// me remettre dans le bain »). L'iMac le voit revenir (agents/alfred/moments.mjs) et demande :
//   { action: "retour", depuis: <ms> } → { neuf, marques, createurs, oui, nouveaux, partis, premier }
// `neuf` faux : rien n'a bougé, aucun message. `premier` : la première chose à faire, un jour de travail
// seulement, notée comme montrée. Le message et ses boutons : agents/alfred/retour.mjs. Lecture seule.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { choisirTaches } from "../_shared/aFaire.ts";
import { lireTaches, lireVus, noterMontrees } from "../_shared/aFaireDb.ts";
import { titleCase } from "../_shared/controle.ts";
import { rienDeNeuf } from "../_shared/depuis.ts";
import { lireDepuis } from "../_shared/depuisDb.ts";
import { jourOuvre } from "../_shared/joursFeries.ts";
import { paris } from "../_shared/rdv.ts";

/** Le compte de Marc : celui avec lequel Alfred s'est connecté (sans valideur, sans nom de second agent). */
async function compteDAlfred(sb: SupabaseClient): Promise<string | null> {
  const { data } = await sb.from("mcp_grants").select("user_id, client_name, valideur").eq("agent", true).is("revoked_at", null).order("last_used_at", { ascending: false, nullsFirst: false }).limit(20);
  const g = ((data as { user_id: string; client_name: string | null; valideur: string | null }[] | null) ?? []).find((x) => /alfred/i.test(x.client_name ?? "") && !x.valideur);
  return g?.user_id ?? null;
}

export async function retourDeMarc(sb: SupabaseClient, corps: Record<string, unknown>, maintenant = new Date()) {
  const de = Number(corps.depuis);
  if (!Number.isFinite(de) || de <= 0 || de >= maintenant.getTime()) return { error: "depuis illisible" };
  const compte = await compteDAlfred(sb);
  if (!compte) return { error: "connexion d'Alfred introuvable" };
  const { jour } = paris(maintenant);
  const d = await lireDepuis(sb, { depuis: new Date(de).toISOString(), compte });
  if (rienDeNeuf(d)) return { ok: true, neuf: false };
  let premier: { texte: string; raison: string; createurs: string[] } | null = null;
  if (jourOuvre(jour)) {
    // Les tâches illisibles ne cachent pas ce qui a bougé.
    const [taches, vus] = await Promise.all([lireTaches(sb, compte).catch(() => []), lireVus(sb).catch(() => new Map<string, string[]>())]);
    const l = choisirTaches({ taches, vus, jour, moment: "matin" }).lui[0];
    if (l) {
      premier = { texte: l.texte.slice(0, 160), raison: l.raison, createurs: l.createurs.map(titleCase).slice(0, 3) };
      await noterMontrees(sb, jour, l.ids);
    }
  }
  return { ok: true, neuf: true, ...d, marques: d.marques.slice(0, 12), createurs: d.createurs.slice(0, 12), premier };
}
