// ============================================================================
// _shared/validationBot.ts : parler par le bot « TTP Validation » (voir validationTelegram.ts).
// Le jeton (VALIDATION_BOT_TOKEN) et le groupe (VALIDATION_CHAT_ID) sont des secrets Supabase :
// sans eux, rien n'est posté (la proposition reste dans la page Agents, comme avant).
// ============================================================================
import { messageProposition } from "./validationTelegram.ts";

const jeton = () => Deno.env.get("VALIDATION_BOT_TOKEN") ?? "";
export const groupeValidation = () => Deno.env.get("VALIDATION_CHAT_ID") ?? "";

/** Un appel à l'API du bot ; jamais d'exception (le jeton n'apparaît dans aucun message d'erreur). */
export async function apiValidation(methode: string, corps: Record<string, unknown>): Promise<{ ok: boolean; result?: unknown; description?: string }> {
  const t = jeton();
  if (!t) return { ok: false, description: "bot de validation non réglé" };
  try {
    const r = await fetch(`https://api.telegram.org/bot${t}/${methode}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corps),
      signal: AbortSignal.timeout(8000),
    });
    const j = (await r.json().catch(() => null)) as { ok?: boolean; result?: unknown; description?: string } | null;
    return { ok: !!j?.ok, result: j?.result, description: j?.description ? String(j.description).slice(0, 200) : `réponse ${r.status}` };
  } catch (e) {
    return { ok: false, description: String((e as Error)?.name ?? "erreur") };
  }
}

/** Poste une proposition dans le groupe, avec Confirmer et Refuser. Vrai si elle est partie. */
export async function posterProposition(a: { id: string; type: string; cible?: string | null; contexte?: string | null; contenu?: string | null }): Promise<boolean> {
  const groupe = groupeValidation();
  if (!jeton() || !groupe) return false;
  const m = messageProposition(a);
  const r = await apiValidation("sendMessage", { chat_id: groupe, text: m.text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: { inline_keyboard: m.boutons } });
  return r.ok;
}
