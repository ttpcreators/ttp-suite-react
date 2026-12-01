// ============================================================================
// _shared/igSuppressionDb.ts : retrouve la ou les créatrices d'un rappel de Meta
// (ig-deauth, ig-data-deletion) à partir du user_id du signed_request.
// ----------------------------------------------------------------------------
// Dans l'ordre :
// 1. connexion Facebook Login for Business (décembre 2026) : user_id = identifiant
//    Facebook de la personne pour l'app, noté « (fb_user_id <id>) » dans la ligne « ok »
//    de ig_connexions par ig-callback ; seules les créatrices dont la DERNIÈRE connexion
//    réussie porte cet identifiant (règles : igSuppression.ts, creatricesDuFbUser) ;
// 2. ancienne connexion Instagram : user_id = id du compte Instagram (ig_accounts.ig_user_id) ;
// 3. (suppression seulement) ligne « annulation » qui porte « (user_id <id>) » : l'annulation
//    est passée avant et a déjà supprimé la ligne de ig_accounts.
// Sans SQL en plus : tout tient dans les colonnes existantes.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { creatricesDuFbUser, type LigneOk, noteFbUserId } from "./igSuppression.ts";

// Motif ilike EXACT : le « _ » de « fb_user_id » n'est pas un joker.
const exact = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

export type Trouvees = { ids: string[]; par: "fb_user_id" | "ig_user_id" | "annulation" | null; erreur: string | null };

export async function retrouverCreatrices(sb: SupabaseClient, userId: string, opts: { annulation?: boolean } = {}): Promise<Trouvees> {
  const erreurs: string[] = [];
  if (!/^\d{1,30}$/.test(userId)) return { ids: [], par: null, erreur: null };

  // 1. Identifiant Facebook noté à la connexion.
  const { data: avec, error: e1 } = await sb.from("ig_connexions").select("creator_id").eq("etape", "ok").not("creator_id", "is", null)
    .ilike("message", `%${exact(noteFbUserId(userId))}%`).limit(50);
  if (e1) erreurs.push(`ig_connexions : ${e1.message}`);
  const candidates = [...new Set(((avec as { creator_id: string | null }[] | null) ?? []).map((l) => l.creator_id).filter((x): x is string => !!x))];
  if (candidates.length) {
    const { data: lignes, error: e2 } = await sb.from("ig_connexions").select("creator_id, at, message").eq("etape", "ok").in("creator_id", candidates)
      .order("at", { ascending: false }).limit(500);
    if (e2) erreurs.push(`ig_connexions : ${e2.message}`);
    const ids = creatricesDuFbUser((lignes as LigneOk[] | null) ?? [], userId);
    if (ids.length) return { ids, par: "fb_user_id", erreur: null };
  }

  // 2. Ancienne connexion Instagram : id du compte Instagram.
  const { data: acc, error: e3 } = await sb.from("ig_accounts").select("creator_id").eq("ig_user_id", userId).maybeSingle<{ creator_id: string }>();
  if (e3) erreurs.push(`ig_accounts : ${e3.message}`);
  if (acc?.creator_id) return { ids: [acc.creator_id], par: "ig_user_id", erreur: null };

  // 3. Annulation déjà passée (suppression des données).
  if (opts.annulation) {
    const { data, error: e4 } = await sb.from("ig_connexions").select("creator_id").eq("etape", "annulation").not("creator_id", "is", null)
      .ilike("message", `%${exact(`(user_id ${userId})`)}%`).order("at", { ascending: false }).limit(1);
    if (e4) erreurs.push(`ig_connexions : ${e4.message}`);
    const id = (data as { creator_id: string | null }[] | null)?.[0]?.creator_id;
    if (id) return { ids: [id], par: "annulation", erreur: null };
  }
  return { ids: [], par: null, erreur: erreurs.length ? erreurs.join(" ; ") : null };
}
