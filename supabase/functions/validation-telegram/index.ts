// ============================================================================
// validation-telegram : le webhook du bot « TTP Validation » (demande de Marc, 29/11/2026).
// ----------------------------------------------------------------------------
// Telegram appelle cette fonction à chaque clic sur « ✅ Confirmer » ou « ❌ Refuser » posté dans
// le groupe de validation (et à chaque « /id »). verify_jwt = false (Telegram n'a pas de jeton
// Supabase) : l'appel est authentifié par l'en-tête X-Telegram-Bot-Api-Secret-Token, posé avec
// setWebhook et rangé dans le secret VALIDATION_WEBHOOK_SECRET. Le clic ne compte que s'il vient
// de l'identifiant Telegram de Marc (TELEGRAM_CHAT_ID) dans le groupe (VALIDATION_CHAT_ID) ; la
// base fait le reste (agent.valider_par_telegram, au nom du compte VALIDATION_COMPTE_ID).
// Route /alertes : envoie les alertes du serveur rangées dans agent.alertes_telegram.
// Règles : _shared/validationTelegram.ts. Rien d'autre n'est possible par ce bot.
// ============================================================================
import { getServiceClient } from "../_shared/google.ts";
import { REFUS_CLIC, demandeId, lireClic, memeSecret, messageApres, texteResultat } from "../_shared/validationTelegram.ts";
import { apiValidation, groupeValidation, viderAlertes } from "../_shared/validationBot.ts";

const SECRET = Deno.env.get("VALIDATION_WEBHOOK_SECRET") ?? "";
const MARC = Deno.env.get("TELEGRAM_CHAT_ID") ?? "";
const COMPTE = Deno.env.get("VALIDATION_COMPTE_ID") ?? "";

// Toujours 200 vers Telegram (sinon il renvoie la même mise à jour en boucle), sauf secret faux.
const fini = () => new Response("ok", { status: 200 });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("method", { status: 405 });
  // Route /alertes (SQL 2026-11-29-alertes-telegram) : le réveil envoyé par la base après chaque
  // alerte rangée. Sans secret : elle ne fait que vider le carnet (rien n'entre par là), au plus
  // 20 alertes par appel.
  if (new URL(req.url).pathname.endsWith("/alertes")) {
    const n = await viderAlertes(getServiceClient()).catch(() => 0);
    return new Response(JSON.stringify({ ok: true, envoyees: n }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (!SECRET || !memeSecret(req.headers.get("x-telegram-bot-api-secret-token"), SECRET)) return new Response("unauthorized", { status: 401 });
  const u = await req.json().catch(() => ({})) as Record<string, any>;

  // « /id » de Marc : l'identifiant de la discussion, pour régler VALIDATION_CHAT_ID et ALFRED_GROUPE_ID.
  const idDemande = demandeId(u, MARC);
  if (idDemande !== null) {
    await apiValidation("sendMessage", { chat_id: idDemande, text: `Identifiant de cette discussion : ${idDemande}` });
    return fini();
  }

  const c = lireClic(u, { marcId: MARC, groupeId: groupeValidation() });
  if (!c.ok) {
    if (c.callbackId) await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: REFUS_CLIC[c.raison] ?? "Refusé.", show_alert: c.raison === "inconnu" });
    return fini();
  }
  if (!/^[0-9a-f-]{36}$/i.test(COMPTE)) {
    await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: texteResultat({ ok: false, raison: "compte" }), show_alert: true });
    return fini();
  }

  const debut = Date.now();
  const { data, error } = await getServiceClient().schema("agent").rpc("valider_par_telegram", { p_action: c.action, p_valider: c.valider, p_compte: COMPTE });
  const r = error ? null : (data as { ok?: boolean; statut?: string; raison?: string } | null);
  if (error) console.error(`validation-telegram : ${error.message.slice(0, 160)}`);
  await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: texteResultat(r), show_alert: !r?.ok });

  // Le message du groupe : la décision en tête, sans boutons (un deuxième clic ne fait rien de plus).
  const avant = String(u.callback_query?.message?.text ?? "");
  const html = messageApres(avant ? avant.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") : "", r);
  if (html) await apiValidation("editMessageText", { chat_id: c.chatId, message_id: c.messageId, text: html, parse_mode: "HTML", disable_web_page_preview: true });
  else if (r?.raison === "deja" || r?.raison === "perimee" || r?.raison === "introuvable") {
    await apiValidation("editMessageReplyMarkup", { chat_id: c.chatId, message_id: c.messageId, reply_markup: { inline_keyboard: [] } });
  }
  console.log(`validation-telegram : ${c.valider ? "confirmer" : "refuser"} ${r?.ok ? r.statut : r?.raison ?? "erreur"} en ${Date.now() - debut} ms`);
  return fini();
});
