// ============================================================================
// _shared/validationBot.ts : parler par le bot « TTP Validation » (voir validationTelegram.ts).
// Le jeton (VALIDATION_BOT_TOKEN) et le groupe (VALIDATION_CHAT_ID) sont des secrets Supabase :
// sans eux, rien n'est posté (la proposition reste dans la page Agents, comme avant).
// ============================================================================
import { alerteHtml, messageProposition } from "./validationTelegram.ts";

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
export async function posterProposition(a: { id: string; type: string; cible?: string | null; contexte?: string | null; contenu?: string | null }, enAttente = 0): Promise<boolean> {
  const groupe = groupeValidation();
  if (!jeton() || !groupe) return false;
  const m = messageProposition(a, enAttente);
  const r = await apiValidation("sendMessage", { chat_id: groupe, text: m.text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: { inline_keyboard: m.boutons } });
  return r.ok;
}

/**
 * Une alerte du serveur pour Marc (paiement, deal signé, mail en erreur, Alfred hors ligne,
 * réservation) : dans le groupe par TTP Validation, sinon (bot pas réglé) dans la discussion
 * privée avec le bot d'Alfred, comme avant. Titre en gras, sans emoji, tout échappé (alerteHtml).
 * Vrai si elle est partie.
 */
export async function envoyerAlerte(texte: string): Promise<boolean> {
  const t = alerteHtml(String(texte ?? "").slice(0, 3500));
  if (!t.trim()) return false;
  const groupe = groupeValidation();
  if (jeton() && groupe) {
    const r = await apiValidation("sendMessage", { chat_id: groupe, text: t, parse_mode: "HTML", disable_web_page_preview: true });
    if (r.ok) return true;
  }
  const bot = Deno.env.get("ALFRED_BOT_TOKEN") ?? "";
  const chat = Deno.env.get("TELEGRAM_CHAT_ID") ?? "";
  if (!bot || !chat) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${bot}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: t, parse_mode: "HTML", disable_web_page_preview: true }),
      signal: AbortSignal.timeout(6000),
    });
    return r.ok;
  } catch {
    return false;
  }
}

type Sb = { schema: (s: string) => { from: (t: string) => any } };

/**
 * Vide le carnet des alertes (agent.alertes_telegram, SQL 2026-11-29-alertes-telegram) : chaque
 * alerte est prise une seule fois (envoye_le posé avant l'envoi), et remise en attente si
 * Telegram échoue (5 essais au plus, alertes de moins d'un jour). Renvoie le nombre envoyé.
 */
export async function viderAlertes(sb: Sb, max = 20): Promise<number> {
  const db = sb.schema("agent");
  const depuis = new Date(Date.now() - 86_400_000).toISOString();
  const { data, error } = await db.from("alertes_telegram").select("id, texte, essais").is("envoye_le", null).lt("essais", 5).gte("cree_le", depuis).order("cree_le").limit(max);
  if (error || !Array.isArray(data)) return 0;
  let n = 0;
  for (const a of data as { id: string; texte: string; essais: number }[]) {
    const { data: pris } = await db.from("alertes_telegram").update({ envoye_le: new Date().toISOString() }).eq("id", a.id).is("envoye_le", null).select("id");
    if (!Array.isArray(pris) || !pris.length) continue; // prise par un autre appel
    if (await envoyerAlerte(a.texte)) n++;
    else await db.from("alertes_telegram").update({ envoye_le: null, essais: (a.essais ?? 0) + 1 }).eq("id", a.id);
  }
  return n;
}
