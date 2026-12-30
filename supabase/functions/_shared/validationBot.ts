// ============================================================================
// _shared/validationBot.ts : parler par le bot « TTP Validation » (voir validationTelegram.ts).
// Le jeton (VALIDATION_BOT_TOKEN) et le groupe (VALIDATION_CHAT_ID) sont des secrets Supabase :
// sans eux, rien n'est posté (la proposition reste dans la page Agents, comme avant).
// ============================================================================
import { alerteHtml, messageMaj, messageProposition } from "./validationTelegram.ts";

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

/**
 * Poste une proposition dans le groupe, avec ses boutons. Renvoie l'identifiant du message
 * Telegram (gardé dans agent.actions.telegram_message_id, histoire 3), ou null s'il n'est pas parti.
 */
export async function posterProposition(a: { id: string; type: string; cible?: string | null; contexte?: string | null; contenu?: string | null; lien_spark?: string | null }, enAttente = 0): Promise<number | null> {
  const groupe = groupeValidation();
  if (!jeton() || !groupe) return null;
  const m = messageProposition(a, enAttente);
  const r = await apiValidation("sendMessage", { chat_id: groupe, text: m.text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: { inline_keyboard: m.boutons } });
  if (!r.ok) return null;
  const id = Number((r.result as { message_id?: unknown } | undefined)?.message_id);
  return Number.isFinite(id) && id > 0 ? id : null;
}

// ---------------------------------------------------------------------------------------------
// Histoire 3 : le message du groupe suit l'état de la proposition, par n'importe quel chemin.
// La base garde l'identifiant du message (SQL 2026-12-05-validation-message-id) et réveille la
// route /maj quand le statut quitte « a_valider ». Chaque message n'est mis à jour qu'une fois :
// l'identifiant est effacé au moment où on le prend. Sans la colonne (SQL pas encore lancé),
// toutes ces fonctions ne font rien et ne cassent rien.
// ---------------------------------------------------------------------------------------------

/**
 * Remontre une carte qui attend toujours : le nouveau message d'abord, puis l'ancien effacé (deux
 * messages pour une même carte, c'est un bouton de trop ; Telegram refuse au delà de 48 h : l'ancien
 * reste, et son bouton marche encore). Vrai si la carte est repartie.
 */
export async function remontrerCarte(sb: Sb, a: { id: string; type: string; cible?: string | null; contexte?: string | null; contenu?: string | null; lien_spark?: string | null; telegram_message_id?: number | null }, enAttente = 0): Promise<boolean> {
  const nouveau = await posterProposition(a, enAttente);
  if (!nouveau) return false;
  await noterMessage(sb, a.id, nouveau);
  if (a.telegram_message_id) await apiValidation("deleteMessage", { chat_id: groupeValidation(), message_id: a.telegram_message_id });
  return true;
}

/** Garde l'identifiant du message posté pour une proposition. */
export async function noterMessage(sb: Sb, action: string, messageId: number | null): Promise<void> {
  if (!messageId) return;
  try {
    await sb.schema("agent").from("actions").update({ telegram_message_id: messageId }).eq("id", action);
  } catch { /* colonne absente : rien */ }
}

/**
 * Prend en charge le message d'une proposition (un clic qui met son message à jour lui même) :
 * renvoie son identifiant et l'efface, pour que /maj ne repasse pas derrière. Null sinon.
 */
export async function prendreMessage(sb: Sb, action: string): Promise<number | null> {
  try {
    const db = sb.schema("agent").from("actions");
    const { data, error } = await db.select("telegram_message_id").eq("id", action).maybeSingle();
    const id = error ? null : Number((data as { telegram_message_id?: unknown } | null)?.telegram_message_id) || null;
    if (!id) return null;
    await sb.schema("agent").from("actions").update({ telegram_message_id: null }).eq("id", action).eq("telegram_message_id", id);
    return id;
  } catch {
    return null;
  }
}

/** Rend l'identifiant pris par prendreMessage quand le clic n'a rien changé (la proposition attend encore). */
export async function rendreMessage(sb: Sb, action: string, messageId: number | null): Promise<void> {
  if (!messageId) return;
  try {
    await sb.schema("agent").from("actions").update({ telegram_message_id: messageId }).eq("id", action).eq("statut", "a_valider").is("telegram_message_id", null);
  } catch { /* rien */ }
}

/**
 * Route /maj : relit la proposition, et si elle n'attend plus, met son message du groupe à jour
 * (l'état en tête, sans boutons). Si Telegram refuse (message de plus de 48 h, déjà supprimé),
 * on ignore : l'état reste juste dans l'app. Renvoie ce qui s'est passé, pour le journal.
 */
export async function majMessage(sb: Sb, action: string): Promise<"modifie" | "refuse" | "rien"> {
  const groupe = groupeValidation();
  if (!jeton() || !groupe) return "rien";
  const db = sb.schema("agent");
  const { data, error } = await db.from("actions").select("id, type, cible, contexte, contenu, statut, telegram_message_id").eq("id", action).maybeSingle();
  const a = error ? null : (data as { id: string; type: string; cible: string | null; contexte: string | null; contenu: string | null; statut: string; telegram_message_id: number | null } | null);
  if (!a?.telegram_message_id) return "rien";
  const html = messageMaj(a);
  if (!html) return "rien";
  const { data: pris } = await db.from("actions").update({ telegram_message_id: null }).eq("id", a.id).eq("telegram_message_id", a.telegram_message_id).select("id");
  if (!Array.isArray(pris) || !pris.length) return "rien"; // pris par un autre appel
  const r = await apiValidation("editMessageText", { chat_id: groupe, message_id: a.telegram_message_id, text: html, parse_mode: "HTML", disable_web_page_preview: true });
  return r.ok ? "modifie" : "refuse";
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
