// ============================================================================
// validation-telegram : le webhook du bot « TTP Validation » (demande de Marc, 29/11/2026).
// ----------------------------------------------------------------------------
// Telegram appelle cette fonction à chaque clic sur « ✅ Confirmer », « ❌ Refuser », « Modifier »
// ou « Ne pas répondre » posté dans
// le groupe de validation (et à chaque « /id »). verify_jwt = false (Telegram n'a pas de jeton
// Supabase) : l'appel est authentifié par l'en-tête X-Telegram-Bot-Api-Secret-Token, posé avec
// setWebhook et rangé dans le secret VALIDATION_WEBHOOK_SECRET. Le clic ne compte que s'il vient
// de l'identifiant Telegram de Marc (TELEGRAM_CHAT_ID) dans le groupe (VALIDATION_CHAT_ID) ; la
// base fait le reste (agent.valider_par_telegram, au nom du compte VALIDATION_COMPTE_ID).
// Route /alertes : envoie les alertes du serveur rangées dans agent.alertes_telegram.
// Route /maj (histoire 3) : met à jour le message du groupe d'une proposition qui n'attend plus.
// Règles : _shared/validationTelegram.ts. Rien d'autre n'est possible par ce bot.
// ============================================================================
import { getServiceClient } from "../_shared/google.ts";
import { CONSIGNES_RAPIDES, REFUS_CLIC, clavierApres, clavierPlus, createurDuTitre, demandeDemain, demandePrevenir, demandeId, demandeNePasRepondre, demandePasClair, messageProposition, titreCarte, lireClic, lireConsignes, memeSecret, messageApres, messageMaj, questionModifier, texteResultat, texteTout, texteDemandeModifier } from "../_shared/validationTelegram.ts";
import { sansRisque } from "../_shared/carteMail.ts";
import { demandeReproposer } from "../_shared/cciLecture.ts";
import { brouillonDe } from "../_shared/verrouAgent.ts";
import { perimerCarte, relireCartes, verifierCarte, type CarteMail } from "../ttp-mcp/cartesMail.ts";
import { apiValidation, groupeValidation, majMessage, prendreMessage, rendreMessage, viderAlertes } from "../_shared/validationBot.ts";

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
  // Route /maj (SQL 2026-12-05-validation-message-id) : le réveil envoyé par la base quand une
  // proposition quitte « a_valider » (Tout envoyer, page Agents, Alfred). Sans secret, comme
  // /alertes : elle ne fait que relire la base et mettre à jour un message du groupe, une seule fois.
  if (new URL(req.url).pathname.endsWith("/maj")) {
    const corps = await req.json().catch(() => ({})) as { id?: unknown };
    const id = String(corps?.id ?? "");
    const fait = /^[0-9a-f-]{36}$/i.test(id) ? await majMessage(getServiceClient(), id).catch(() => "rien" as const) : "rien";
    if (fait !== "rien") console.log(`validation-telegram : maj ${fait}`);
    return new Response(JSON.stringify({ ok: true, fait }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (!SECRET || !memeSecret(req.headers.get("x-telegram-bot-api-secret-token"), SECRET)) return new Response("unauthorized", { status: 401 });
  const u = await req.json().catch(() => ({})) as Record<string, any>;

  // « /id » de Marc : l'identifiant de la discussion, pour régler VALIDATION_CHAT_ID et ALFRED_GROUPE_ID.
  const idDemande = demandeId(u, MARC);
  if (idDemande !== null) {
    await apiValidation("sendMessage", { chat_id: idDemande, text: `Identifiant de cette discussion : ${idDemande}` });
    return fini();
  }

  // Les consignes de Marc après « Modifier » (sa réponse à la question du bot) : le mail est écarté
  // et Alfred reçoit une demande pour le refaire ; il le repropose ensuite dans le groupe.
  const consignes = lireConsignes(u, { marcId: MARC, groupeId: groupeValidation() });
  if (consignes) {
    const sb = getServiceClient();
    const { data: liste } = await sb.schema("agent").from("actions").select("id, type, cible, contexte, contenu")
      .eq("statut", "a_valider").eq("type", "brouillon_mail")
      .gte("cree_le", new Date(Date.now() - 7 * 86400000).toISOString()).limit(100);
    const a = ((liste ?? []) as { id: string; type: string; cible: string | null; contexte: string | null; contenu: string | null }[]).find((x) => x.id.startsWith(consignes.ref));
    if (!a || !/^[0-9a-f-]{36}$/i.test(COMPTE)) {
      await apiValidation("sendMessage", { chat_id: consignes.chatId, text: "Ce mail n'est plus à confirmer (déjà envoyé, refusé ou trop ancien) : écris ta demande à Alfred.", reply_parameters: { message_id: consignes.messageId } });
      return fini();
    }
    // Le message du mail passe à ✏️ Modifié (pas ❌ Refusé) : ce chemin le met à jour lui même.
    const suivi = await prendreMessage(sb, a.id);
    const { data: r } = await sb.schema("agent").rpc("valider_par_telegram", { p_action: a.id, p_valider: false, p_compte: COMPTE });
    if (!(r as { ok?: boolean } | null)?.ok) {
      await rendreMessage(sb, a.id, suivi);
      await apiValidation("sendMessage", { chat_id: consignes.chatId, text: "Je n'ai pas pu reprendre ce mail : écris ta demande à Alfred.", reply_parameters: { message_id: consignes.messageId } });
      return fini();
    }
    // La demande se termine par la phrase sur la leçon (histoire 2) : une consigne durable devient une
    // leçon qu'Alfred propose, et que Marc confirme d'un toucher.
    await sb.schema("agent").from("demandes").insert({
      ...texteDemandeModifier(a, consignes.consignes),
      auteur: "Marc (TTP Validation)",
      auteur_id: COMPTE,
    });
    const htmlM = suivi ? messageMaj({ ...a, statut: "ecarte" }, { modifie: true }) : null;
    if (htmlM) await apiValidation("editMessageText", { chat_id: consignes.chatId, message_id: suivi, text: htmlM, parse_mode: "HTML", disable_web_page_preview: true });
    // Un 👌 sur sa réponse, pas de message en plus (demande de Marc, 1er décembre 2026 : une icône).
    await apiValidation("setMessageReaction", { chat_id: consignes.chatId, message_id: consignes.messageId, reaction: [{ type: "emoji", emoji: "👌" }] });
    console.log("validation-telegram : consignes de modification transmises à Alfred");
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
  // « Modifier » : le bot demande les consignes en réponse ; rien n'est validé ni écarté tant que
  // Marc n'a pas répondu (le mail reste à confirmer, ses boutons restent).
  if (c.modifier) {
    const { data: a } = await getServiceClient().schema("agent").from("actions").select("cible, statut").eq("id", c.action).maybeSingle();
    if (!a || (a as { statut: string }).statut !== "a_valider") {
      await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: "Ce mail n'est plus à confirmer." });
      return fini();
    }
    await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId });
    await apiValidation("sendMessage", {
      chat_id: c.chatId,
      text: questionModifier(c.action, (a as { cible: string | null }).cible),
      reply_parameters: { message_id: c.messageId, allow_sending_without_reply: true },
      reply_markup: { force_reply: true, input_field_placeholder: "Tes consignes pour ce mail" },
    });
    return fini();
  }
  // ── Deuxième série (14 décembre 2026) ─────────────────────────────────────────────────
  type Prop = { id: string; type: string; cible: string | null; contexte: string | null; contenu: string | null; lien_spark: string | null; statut: string };
  const lire = async (id: string): Promise<Prop | null> => {
    const { data } = await getServiceClient().schema("agent").from("actions").select("id, type, cible, contexte, contenu, lien_spark, statut").eq("id", id).maybeSingle();
    return (data as Prop | null) ?? null;
  };
  const sansRisqueEnAttente = async (): Promise<number> => {
    const { data } = await getServiceClient().schema("agent").from("actions").select("contenu")
      .eq("statut", "a_valider").eq("type", "brouillon_mail").not("grant_id", "is", null)
      .gte("cree_le", new Date(Date.now() - 7 * 86400000).toISOString()).limit(30);
    return ((data ?? []) as { contenu: string | null }[]).filter((x) => sansRisque(x.contenu)).length;
  };
  // « Plus… » et « ‹ Retour » : seul le clavier change, rien n'est décidé.
  if (c.plus || c.retour) {
    const a = await lire(c.action);
    if (!a || a.statut !== "a_valider") {
      await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: "Ce mail n'est plus à confirmer." });
      return fini();
    }
    const clavier = c.plus ? clavierPlus(a.id) : messageProposition(a, await sansRisqueEnAttente()).boutons;
    await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId });
    await apiValidation("editMessageReplyMarkup", { chat_id: c.chatId, message_id: c.messageId, reply_markup: { inline_keyboard: clavier } });
    return fini();
  }
  // Une correction ou une réponse d'un toucher : comme Modifier, avec la consigne déjà écrite.
  if (c.rapide) {
    const sb = getServiceClient();
    const a = await lire(c.action);
    const r0 = CONSIGNES_RAPIDES[c.rapide];
    if (!a || a.statut !== "a_valider" || a.type !== "brouillon_mail" || !r0) {
      await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: "Ce mail n'est plus à confirmer." });
      return fini();
    }
    const suivi = await prendreMessage(sb, a.id);
    const { data: rr } = await sb.schema("agent").rpc("valider_par_telegram", { p_action: a.id, p_valider: false, p_compte: COMPTE });
    if (!(rr as { ok?: boolean } | null)?.ok) {
      await rendreMessage(sb, a.id, suivi);
      await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: "Je n'ai pas pu reprendre ce mail : écris ta demande à Alfred.", show_alert: true });
      return fini();
    }
    await sb.schema("agent").from("demandes").insert({ ...texteDemandeModifier(a, r0.consigne), auteur: "Marc (TTP Validation)", auteur_id: COMPTE });
    await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: `Alfred refait le mail : ${r0.bouton.toLowerCase()}.` });
    const htmlR = messageMaj({ ...a, statut: "ecarte" }, { modifie: true });
    if (htmlR) await apiValidation("editMessageText", { chat_id: c.chatId, message_id: c.messageId, text: htmlR, parse_mode: "HTML", disable_web_page_preview: true });
    console.log(`validation-telegram : correction rapide ${c.rapide}`);
    return fini();
  }
  // Confirmer ou Envoyer demain : le brouillon est relu dans Gmail AVANT de valider (15 décembre
  // 2026). S'il a changé depuis la carte, Marc n'a pas lu ce qui partirait : rien n'est validé, la
  // carte est périmée et Alfred la refait. Gmail muet : comme avant, l'envoi relit l'empreinte.
  const reproposer = async (x: CarteMail & { cible?: string | null }) => {
    const b = brouillonDe({ type: x.type, outil: x.outil });
    if (b) await getServiceClient().schema("agent").from("demandes").insert({ ...demandeReproposer(x, b.brouillon, String(b.boite)), auteur: "Marc (TTP Validation)", auteur_id: COMPTE });
  };
  if (c.demain || (c.valider && !c.tout)) {
    const sb = getServiceClient();
    const { data } = await sb.schema("agent").from("actions").select("id, type, cible, statut, contexte, outil").eq("id", c.action).maybeSingle();
    const x = data as (CarteMail & { cible: string | null }) | null;
    const etat = x?.type === "brouillon_mail" ? await verifierCarte(sb, x).catch(() => "inconnu" as const) : "inconnu";
    if (x && (etat === "change" || etat === "absent")) {
      const fait = await perimerCarte(sb, x, etat).catch(() => false);
      if (fait && etat === "change") await reproposer(x);
      await apiValidation("answerCallbackQuery", {
        callback_query_id: c.callbackId, show_alert: true,
        text: etat === "change" ? "Le brouillon a changé depuis cette carte : rien n'est validé. Alfred te renvoie la carte à jour." : "Ce brouillon n'existe plus dans Gmail (déjà envoyé ou supprimé) : rien n'est validé.",
      });
      await apiValidation("editMessageReplyMarkup", { chat_id: c.chatId, message_id: c.messageId, reply_markup: { inline_keyboard: [] } });
      console.log(`validation-telegram : carte périmée (${etat})`);
      return fini();
    }
  }
  // « Envoyer demain 9 h » : la demande d'abord (Alfred ne doit pas l'envoyer tout de suite), puis la validation.
  if (c.demain) {
    const sb = getServiceClient();
    const a = await lire(c.action);
    if (!a || a.statut !== "a_valider" || a.type !== "brouillon_mail") {
      await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: "Ce mail n'est plus à confirmer." });
      return fini();
    }
    const { data: dem } = await sb.schema("agent").from("demandes").insert({ ...demandeDemain(a), auteur: "Marc (TTP Validation)", auteur_id: COMPTE }).select("id").maybeSingle();
    const suivi = await prendreMessage(sb, a.id);
    const { data: rd, error: ed } = await sb.schema("agent").rpc("valider_par_telegram", { p_action: a.id, p_valider: true, p_compte: COMPTE });
    const r = ed ? null : (rd as { ok?: boolean; statut?: string; raison?: string } | null);
    if (!r?.ok) {
      await rendreMessage(sb, a.id, suivi);
      if ((dem as { id?: string } | null)?.id) await sb.schema("agent").from("demandes").delete().eq("id", (dem as { id: string }).id);
      await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: texteResultat(r), show_alert: true });
      return fini();
    }
    await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: "Validé : Alfred l'envoie demain à 9 h." });
    const htmlD = messageApres(messageProposition(a, 0, { apres: true }).text, r, { demain: true });
    if (htmlD) await apiValidation("editMessageText", { chat_id: c.chatId, message_id: c.messageId, text: htmlD, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: { inline_keyboard: clavierApres(a.id, createurDuTitre(titreCarte(a.contexte))) } });
    console.log("validation-telegram : validé pour demain 9 h");
    return fini();
  }
  // « Annuler l'envoi » : seulement tant que le mail validé n'est pas parti (et dans les 10 minutes).
  if (c.annuler) {
    const sb = getServiceClient();
    const { data: pris } = await sb.schema("agent").from("actions").update({ statut: "ecarte", traite_le: new Date().toISOString() })
      .eq("id", c.action).eq("statut", "valide").gte("valide_le", new Date(Date.now() - 10 * 60000).toISOString()).select("id, type, cible, contexte, contenu, lien_spark, statut");
    const a = ((pris ?? []) as Prop[])[0];
    if (!a) {
      const b = await lire(c.action);
      await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: b?.statut === "envoye" ? "Trop tard : le mail est déjà parti." : "Trop tard pour annuler (plus de 10 minutes) : écris à Alfred.", show_alert: true });
      return fini();
    }
    await sb.schema("agent").from("demandes").insert({
      texte: `Marc a annulé l'envoi du mail ${String(a.cible ?? "").slice(0, 120)} (bouton « Annuler l'envoi ») : ne l'envoie pas, retire un éventuel rappel d'envoi, garde le brouillon. Rien à écrire à Marc.`,
      contexte: `Bouton « Annuler l'envoi » de TTP Validation, proposition ${a.id} (écartée).`,
      auteur: "Marc (TTP Validation)", auteur_id: COMPTE,
    });
    await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: "Envoi annulé. Rien ne part." });
    const htmlX = messageApres(messageProposition(a).text, { ok: true, statut: "ecarte" }, { annule: true });
    if (htmlX) await apiValidation("editMessageText", { chat_id: c.chatId, message_id: c.messageId, text: htmlX, parse_mode: "HTML", disable_web_page_preview: true });
    console.log("validation-telegram : envoi annulé");
    return fini();
  }
  // « Prévenir Léa » : Alfred envoie une notification au créateur du titre, une fois le mail parti.
  if (c.prevenir) {
    const sb = getServiceClient();
    const a = await lire(c.action);
    const createur = a ? createurDuTitre(titreCarte(a.contexte)) : null;
    if (!a || !createur || a.statut === "ecarte") {
      await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: "Rien à prévenir pour ce mail." });
      return fini();
    }
    await sb.schema("agent").from("demandes").insert({ ...demandePrevenir(a, createur), auteur: "Marc (TTP Validation)", auteur_id: COMPTE });
    await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: `Alfred prévient ${createur}.` });
    await apiValidation("editMessageReplyMarkup", { chat_id: c.chatId, message_id: c.messageId, reply_markup: { inline_keyboard: [] } });
    return fini();
  }
  // « Pas clair » (14 décembre 2026) : Alfred reçoit une demande d'explication ; le mail reste à
  // confirmer, ses boutons restent. Une seule demande par mail toutes les 10 minutes.
  if (c.pasClair) {
    const sb = getServiceClient();
    const { data: a } = await sb.schema("agent").from("actions").select("id, cible, contexte, contenu, statut").eq("id", c.action).maybeSingle();
    if (!a || (a as { statut: string }).statut !== "a_valider") {
      await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: "Ce mail n'est plus à confirmer." });
      return fini();
    }
    const { data: deja } = await sb.schema("agent").from("demandes").select("id")
      .like("contexte", `Bouton « Pas clair » de TTP Validation, proposition ${c.action}%`)
      .gte("cree_le", new Date(Date.now() - 10 * 60000).toISOString()).limit(1);
    if (!(deja as unknown[] | null)?.length) {
      const d = demandePasClair(a as { id: string; cible: string | null; contexte: string | null; contenu: string | null });
      await sb.schema("agent").from("demandes").insert({ texte: d.texte, contexte: d.contexte, auteur: "Marc (TTP Validation)", auteur_id: COMPTE });
    }
    await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: "Alfred t'explique ce mail dans un instant." });
    console.log("validation-telegram : pas clair, explication demandée à Alfred");
    return fini();
  }
  // « Tout envoyer » : chaque mail SANS RISQUE encore à confirmer (moins de 7 jours : ni prix, ni
  // date, ni droits, carteMail.ts) passe par la même fonction de la base que Confirmer, un par un :
  // elle refait tous ses contrôles pour chacun. Les mails « À lire » attendent leur propre Confirmer.
  if (c.tout) {
    const sb = getServiceClient();
    const { data: tous } = await sb.schema("agent").from("actions").select("id, type, cible, statut, contexte, outil, contenu")
      .eq("statut", "a_valider").eq("type", "brouillon_mail").not("grant_id", "is", null)
      .gte("cree_le", new Date(Date.now() - 7 * 86400000).toISOString()).order("cree_le").limit(30);
    const candidats = ((tous ?? []) as (CarteMail & { cible: string | null; contenu: string | null })[]).filter((x) => sansRisque(x.contenu));
    const aLire = ((tous ?? []) as unknown[]).length - candidats.length;
    // Comme Confirmer : un brouillon changé depuis sa carte n'est pas validé (périmée, refaite par Alfred).
    const etats = await relireCartes(sb, candidats, 4000);
    const liste = candidats.filter((x) => !["change", "absent"].includes(etats.get(x.id) ?? ""));
    for (const x of candidats) if (etats.get(x.id) === "change") await reproposer(x);
    let valides = 0, refus = 0;
    for (const a of liste) {
      const { data: r } = await sb.schema("agent").rpc("valider_par_telegram", { p_action: a.id, p_valider: true, p_compte: COMPTE });
      if ((r as { ok?: boolean } | null)?.ok) valides++;
      else refus++;
    }
    await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: texteTout(valides, refus, aLire, candidats.length - liste.length) });
    // Chaque message du groupe passe à ✅ par la route /maj, réveillée par la base (histoire 3).
    // Ici, on retire seulement le bouton Tout envoyer, pour qu'il ne serve pas deux fois.
    await apiValidation("editMessageReplyMarkup", { chat_id: c.chatId, message_id: c.messageId, reply_markup: { inline_keyboard: [] } });
    console.log(`validation-telegram : tout envoyer, ${valides} validés, ${refus} refusés, en ${Date.now() - debut} ms`);
    return fini();
  }
  // « Ne pas répondre » : la proposition est écartée (même fonction que Refuser), puis Alfred reçoit
  // une demande : supprimer le brouillon et compter le mail comme traité. Pas de bulle (une icône).
  if (c.nePasRepondre) {
    const sb = getServiceClient();
    const { data: a } = await sb.schema("agent").from("actions").select("id, cible, contexte, contenu").eq("id", c.action).maybeSingle();
    const suiviN = await prendreMessage(sb, c.action);
    const { data: rn, error: en } = await sb.schema("agent").rpc("valider_par_telegram", { p_action: c.action, p_valider: false, p_compte: COMPTE });
    const r = en ? null : (rn as { ok?: boolean; statut?: string; raison?: string } | null);
    if (!r?.ok || !a) {
      if (!r?.ok) await rendreMessage(sb, c.action, suiviN);
      await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: texteResultat(r), show_alert: true });
      return fini();
    }
    const d = demandeNePasRepondre(a as { id: string; cible: string | null; contexte: string | null; contenu: string | null });
    await sb.schema("agent").from("demandes").insert({ texte: d.texte, contexte: d.contexte, auteur: "Marc (TTP Validation)", auteur_id: COMPTE });
    await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId });
    const avantN = String(u.callback_query?.message?.text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const htmlN = messageApres(avantN, r, { nePasRepondre: true });
    if (htmlN) await apiValidation("editMessageText", { chat_id: c.chatId, message_id: c.messageId, text: htmlN, parse_mode: "HTML", disable_web_page_preview: true });
    console.log(`validation-telegram : ne pas répondre en ${Date.now() - debut} ms`);
    return fini();
  }
  // Ce clic met son message à jour lui même : /maj ne repasse pas derrière (sauf si rien n'a changé).
  const sbC = getServiceClient();
  const suiviC = await prendreMessage(sbC, c.action);
  const { data, error } = await sbC.schema("agent").rpc("valider_par_telegram", { p_action: c.action, p_valider: c.valider, p_compte: COMPTE });
  const r = error ? null : (data as { ok?: boolean; statut?: string; raison?: string } | null);
  if (!r?.ok) await rendreMessage(sbC, c.action, suiviC);
  if (error) console.error(`validation-telegram : ${error.message.slice(0, 160)}`);
  await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: texteResultat(r), show_alert: !r?.ok });

  // Le message du groupe : la décision en tête, sans boutons (un deuxième clic ne fait rien de plus).
  // Un mail validé (14 décembre 2026) : la carte refaite depuis la base, avec « Ensuite : », et les
  // boutons Annuler l'envoi et Prévenir <créateur>.
  const pv = r?.ok && c.valider ? await lire(c.action) : null;
  if (pv && pv.type === "brouillon_mail") {
    const htmlV = messageApres(messageProposition(pv, 0, { apres: true }).text, r);
    if (htmlV) await apiValidation("editMessageText", { chat_id: c.chatId, message_id: c.messageId, text: htmlV, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: { inline_keyboard: clavierApres(pv.id, createurDuTitre(titreCarte(pv.contexte))) } });
    console.log(`validation-telegram : confirmer ${r?.statut} en ${Date.now() - debut} ms`);
    return fini();
  }
  const avant = String(u.callback_query?.message?.text ?? "");
  const html = messageApres(avant ? avant.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") : "", r);
  if (html) await apiValidation("editMessageText", { chat_id: c.chatId, message_id: c.messageId, text: html, parse_mode: "HTML", disable_web_page_preview: true });
  else if (r?.raison === "deja" || r?.raison === "perimee" || r?.raison === "introuvable") {
    await apiValidation("editMessageReplyMarkup", { chat_id: c.chatId, message_id: c.messageId, reply_markup: { inline_keyboard: [] } });
  }
  console.log(`validation-telegram : ${c.valider ? "confirmer" : "refuser"} ${r?.ok ? r.statut : r?.raison ?? "erreur"} en ${Date.now() - debut} ms`);
  return fini();
});
