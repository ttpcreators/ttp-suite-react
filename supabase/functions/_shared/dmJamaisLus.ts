// Les comptes à qui l'agence a écrit en DM sans réponse, et dont le profil n'a jamais été lu : le radar les
// lit en premier (audit du 24/11, point M5). Une fois lus, on sait si c'est une marque, son site et son e-mail.
// Toutes les conversations comptent : arrêté aux 1 000 plus récentes, le radar ne trouvait plus rien alors que
// 1 090 comptes attendaient encore (relevé du 2 janvier 2027).
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { toutLire } from "./toutLire.ts";

/**
 * `max` comptes au plus, les conversations les plus récentes d'abord. `igUser` (`_shared/instagram.ts`) nettoie un pseudo.
 * Une lecture ratée rend ce qui est sûr : jamais un profil déjà connu.
 */
export async function comptesDmJamaisLus(sb: SupabaseClient, igUser: (brut: string | null) => string, ours: Set<string>, max: number): Promise<string[]> {
  const fils = await toutLire<{ username: string | null }>((de, a) => sb.from("ig_threads").select("username").eq("last_from_me", true).not("username", "is", null)
    .order("updated_at", { ascending: false }).order("id").range(de, a));
  if (fils.error) return [];
  const comptes = [...new Set(fils.data.map((r) => igUser(r.username).toLowerCase()).filter(Boolean))].filter((u) => !ours.has(u));
  const out: string[] = [];
  for (let i = 0; i < comptes.length && out.length < max; i += 200) {
    const lot = comptes.slice(i, i + 200);
    const connus = await sb.from("ig_profiles").select("username").in("username", lot);
    if (connus.error) return out;
    const deja = new Set(((connus.data as { username: string }[] | null) ?? []).map((k) => k.username));
    for (const u of lot) if (!deja.has(u) && out.length < max) out.push(u);
  }
  return out;
}
