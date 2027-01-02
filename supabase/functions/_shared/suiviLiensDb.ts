// ============================================================================
// _shared/suiviLiensDb.ts : le code de suivi d'un destinataire, et la note « parti ».
// ----------------------------------------------------------------------------
// Appelé juste avant et juste après un envoi (ttp-mcp/gmail.ts, gmail-send). Règles : suiviLiens.ts ;
// tables et fonctions : SQL 2027-01-01-suivi-liens. Un mail n'attend jamais le suivi et n'est jamais
// bloqué par lui : SQL pas encore lancé, base lente ou refus de la personne, il part sans code.
// ============================================================================
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { aSuivre } from "./suiviLiens.ts";

const AGENCE = (Deno.env.get("AGENCY_MAIL_DOMAIN") ?? "ttpcreators.pro").toLowerCase();
const auPlus = <T>(ms: number, p: Promise<T>): Promise<T | null> => {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<null>((r) => { t = setTimeout(() => r(null), ms); })]).finally(() => clearTimeout(t));
};

/** Le code du destinataire, ou null : pas de suivi pour lui (agence, créateur du roster, refus, base muette). */
// deno-lint-ignore no-explicit-any
export async function codeSuivi(sb: SupabaseClient<any, any, any>, a: string): Promise<string | null> {
  try {
    return await auPlus(4000, (async () => {
      const { data: roster, error: eR } = await sb.from("creators").select("email, email_pro").limit(500);
      if (eR) return null;
      const nos = ((roster as { email: string | null; email_pro: string | null }[] | null) ?? []).flatMap((c) => [c.email ?? "", c.email_pro ?? ""]);
      const email = aSuivre(a, AGENCE, nos);
      if (!email) return null;
      const { data, error } = await sb.rpc("suivi_code", { p_email: email });
      if (error) console.warn("suivi des liens : code non donné", error.code ?? "");
      return !error && typeof data === "string" && /^[0-9a-f]{12}$/.test(data) ? data : null;
    })());
  } catch {
    return null;
  }
}

/** Le mail est parti avec ces pages. */
// deno-lint-ignore no-explicit-any
export async function noterSuivi(sb: SupabaseClient<any, any, any>, code: string, pages: string[]): Promise<void> {
  if (!pages.length) return;
  try {
    const noter = () => auPlus(4000, Promise.resolve(sb.rpc("suivi_envoi", { p_code: code, p_pages: pages })));
    let r = await noter();
    // Un envoi pas noté fausserait le taux : un refus de la base se retente une fois. Une réponse lente, non
    // (elle a pu passer, et le mail compterait deux fois).
    if (r?.error) r = await noter();
    if (!r || r.error) console.warn("suivi des liens : envoi non noté", r?.error?.code ?? "lent");
  } catch { /* le mail est parti : rien d'autre à faire */ }
}
