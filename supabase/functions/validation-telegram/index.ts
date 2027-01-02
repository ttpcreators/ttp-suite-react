// ============================================================================
// validation-telegram : le webhook du bot « TTP Validation » (demande de Marc, 29/11/2026).
// ----------------------------------------------------------------------------
// Telegram appelle cette fonction à chaque clic sous une carte du groupe de validation (et à chaque
// « /id »). verify_jwt = false (Telegram n'a pas de jeton Supabase) : l'appel est authentifié par
// l'en-tête X-Telegram-Bot-Api-Secret-Token, posé avec setWebhook et rangé dans le secret
// VALIDATION_WEBHOOK_SECRET. Le clic ne compte que s'il vient de l'identifiant Telegram de Marc
// (TELEGRAM_CHAT_ID) dans le groupe (VALIDATION_CHAT_ID) ; la base fait le reste
// (agent.valider_par_telegram, au nom du compte VALIDATION_COMPTE_ID).
// Depuis le 1er janvier 2027, ce que Marc valide se fait tout de suite par le serveur
// (ttp-mcp/envoisValides.ts) : ici, on valide, on met le message à jour et on réveille l'envoi.
// Route /alertes : envoie les alertes du serveur rangées dans agent.alertes_telegram.
// Route /maj (histoire 3) : met à jour le message du groupe d'une proposition qui n'attend plus.
// Règles : _shared/validationTelegram.ts. Rien d'autre n'est possible par ce bot.
// ============================================================================
import { getServiceClient } from "../_shared/google.ts";
import { REFUS_CLIC, clavierPlus, consigneRapide, createurDuTitre, demandeDemain, demandeId, demandeNePasRepondre, demandePasClair, demandePrevenir, lireClic, lireConsignes, lotDe, memeSecret, messageDecide, messageProposition, propositionAvecMail, questionModifier, texteDemandeModifier, texteResultat, texteTout, titreCarte, type Bouton } from "../_shared/validationTelegram.ts";
import { sansRisque } from "../_shared/carteMail.ts";
import { mailDeLaCarte } from "./mail.ts";
import { estProspection, prochainMatin } from "../_shared/envoisValides.ts";
import { annulerValidations, apiValidation, decider, deplier, effacerMessages, enAttenteDans, groupeValidation, mailsAConfirmer, majMessage, majMessageGroupe, noterMessage, prendreMessage, rafraichirTout, rendreMessage, reveillerEnvois, validerPlusieurs, viderAlertes } from "../_shared/validationBot.ts";

const SECRET = Deno.env.get("VALIDATION_WEBHOOK_SECRET") ?? "";
const MARC = Deno.env.get("TELEGRAM_CHAT_ID") ?? "";
const COMPTE = Deno.env.get("VALIDATION_COMPTE_ID") ?? "";
const UUID = /^[0-9a-f-]{36}$/i;
const PLUS = "Ce mail n'est plus à confirmer.";

// Toujours 200 vers Telegram (sinon il renvoie la même mise à jour en boucle), sauf secret faux.
const fini = (journal = "") => {
  if (journal) console.log(`validation-telegram : ${journal}`);
  return new Response("ok", { status: 200 });
};
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });

type Prop = { id: string; type: string; cible: string | null; contexte: string | null; contenu: string | null; lien_spark: string | null; statut: string; reporte_jusqu: string | null; telegram_message_id: number | null };
const attend = (a: Prop | null): a is Prop => !!a && ["a_valider", "reporte"].includes(a.statut);

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("method", { status: 405 });
  const sb = getServiceClient();
  const chemin = new URL(req.url).pathname;
  // Route /alertes (SQL 2026-11-29-alertes-telegram) : le réveil envoyé par la base après chaque
  // alerte rangée. Sans secret : elle ne fait que vider le carnet (rien n'entre par là), au plus
  // 20 alertes par appel.
  if (chemin.endsWith("/alertes")) return json({ ok: true, envoyees: await viderAlertes(sb).catch(() => 0) });
  // Route /maj (SQL 2026-12-05-validation-message-id) : le réveil envoyé par la base quand une
  // proposition quitte « a_valider » (page Agents, Alfred, groupe). Sans secret, comme /alertes :
  // elle ne fait que relire la base et mettre à jour un message du groupe.
  if (chemin.endsWith("/maj")) {
    const id = String(((await req.json().catch(() => ({}))) as { id?: unknown })?.id ?? "");
    return json({ ok: true, fait: UUID.test(id) ? await majMessage(sb, id).catch(() => "rien") : "rien" });
  }
  if (!SECRET || !memeSecret(req.headers.get("x-telegram-bot-api-secret-token"), SECRET)) return new Response("unauthorized", { status: 401 });
  const u = await req.json().catch(() => ({})) as Record<string, any>;
  const actions = () => sb.schema("agent").from("actions");
  const demander = (d: { texte: string; contexte: string }) => sb.schema("agent").from("demandes").insert({ ...d, auteur: "Marc (TTP Validation)", auteur_id: COMPTE });
  const ecrire = (chat: number, message: number, text: string, boutons: Bouton[][] = []) =>
    apiValidation("editMessageText", { chat_id: chat, message_id: message, text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: { inline_keyboard: boutons } });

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
    const repondre = (text: string) => apiValidation("sendMessage", { chat_id: consignes.chatId, text, reply_parameters: { message_id: consignes.messageId } });
    const { data: liste } = await actions().select("*").in("statut", ["a_valider", "reporte"]).eq("type", "brouillon_mail")
      .gte("cree_le", new Date(Date.now() - 7 * 86400000).toISOString()).limit(200);
    const a = ((liste ?? []) as Prop[]).find((x) => x.id.startsWith(consignes.ref));
    if (!a || !UUID.test(COMPTE)) {
      await repondre("Ce mail n'est plus à confirmer (déjà envoyé, refusé ou trop ancien) : écris ta demande à Alfred.");
      return fini();
    }
    // Le message du mail passe à ✏️ Modifié (pas ❌ Refusé) : ce chemin le met à jour lui même.
    const suivi = await prendreMessage(sb, a.id);
    if (!(await decider(sb, a.id, false))?.ok) {
      await rendreMessage(sb, a.id, suivi);
      await repondre("Je n'ai pas pu reprendre ce mail : écris ta demande à Alfred.");
      return fini();
    }
    // La demande se termine par la phrase sur la leçon (histoire 2) : une consigne durable devient une
    // leçon qu'Alfred propose, et que Marc confirme d'un toucher.
    await demander(texteDemandeModifier(a, consignes.consignes));
    const m = suivi ? messageDecide({ ...a, statut: "ecarte" }, { modifie: true }) : null;
    if (m && suivi) await ecrire(consignes.chatId, suivi, m.text);
    // Un 👌 sur sa réponse, pas de message en plus (demande de Marc, 1er décembre 2026 : une icône).
    await apiValidation("setMessageReaction", { chat_id: consignes.chatId, message_id: consignes.messageId, reaction: [{ type: "emoji", emoji: "👌" }] });
    await rafraichirTout(sb);
    return fini("consignes de modification transmises à Alfred");
  }

  const c = lireClic(u, { marcId: MARC, groupeId: groupeValidation() });
  if (!c.ok) {
    if (c.callbackId) await apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, text: REFUS_CLIC[c.raison] ?? "Refusé.", show_alert: c.raison === "inconnu" });
    return fini();
  }
  /** La petite bulle de Telegram ; `alerte` : à fermer, pour ce que Marc ne doit pas manquer. */
  const bulle = (text = "", alerte = false) => apiValidation("answerCallbackQuery", { callback_query_id: c.callbackId, ...(text ? { text } : {}), ...(alerte ? { show_alert: true } : {}) });
  const clavier = (boutons: Bouton[][]) => apiValidation("editMessageReplyMarkup", { chat_id: c.chatId, message_id: c.messageId, reply_markup: { inline_keyboard: boutons } });
  const lire = async (): Promise<Prop | null> => ((await actions().select("*").eq("id", c.action).maybeSingle()).data as Prop | null) ?? null;
  if (!UUID.test(COMPTE)) {
    await bulle(texteResultat({ ok: false, raison: "compte" }), true);
    return fini();
  }
  const debut = Date.now();
  const duree = () => `${Date.now() - debut} ms`;

  // « Tout envoyer » : un toucher, et tous les mails que le bouton annonçait partent (demande de Marc,
  // 1er janvier 2027). Chacun passe par la même fonction de la base que Confirmer. Le message touché
  // devient « ⏳ 26 mails partent », les autres cartes quittent le groupe.
  if (c.tout) {
    const t = c.tout;
    const rows = t.ou === "ici" ? await enAttenteDans(sb, c.messageId) : (await mailsAConfirmer(sb, t.ou === "groupe" ? { jusqua: t.jusqua } : {})).filter((x) => t.ou === "groupe" || sansRisque(x.contenu));
    const { valides, refus } = await validerPlusieurs(sb, rows, c.messageId);
    await bulle(texteTout(valides.length, refus), !valides.length);
    if (valides.length) reveillerEnvois();
    // Telegram l'a livré deux fois : le message garde ce qui part, et son « Annuler ».
    else if ((await majMessageGroupe(sb, c.messageId, { complet: true })) === "rien") await clavier([]);
    await rafraichirTout(sb);
    return fini(`tout envoyer, ${valides.length} validés, ${refus} refusés, en ${duree()}`);
  }
  // « Annuler » : rien n'est encore parti (20 secondes), ou l'heure choisie n'est pas venue. Les mails
  // attendent de nouveau sa décision, avec tous leurs boutons.
  if (c.annulerLot || c.annuler) {
    const { annules, tropTard } = await annulerValidations(sb, c.annulerLot ? { message: c.messageId } : { action: c.action });
    const n = annules.length;
    await bulle(!n ? "Trop tard : c'est déjà parti." : tropTard ? `Annulé pour ${n}. ${tropTard} ${tropTard > 1 ? "étaient déjà partis" : "était déjà parti"}.` : "Annulé, rien ne part.", !n || !!tropTard);
    if (!n) await majMessageGroupe(sb, c.messageId);
    return fini(`annulé ${n}, trop tard ${tropTard}`);
  }
  // « Les relire une par une » : huit cartes, sans sonner ; le récapitulatif garde le reste.
  if (c.relire) {
    const total = (await enAttenteDans(sb, c.messageId)).length;
    await bulle(total > 8 ? "Les 8 premiers, juste en dessous." : total ? "Juste en dessous." : "Plus aucun mail à confirmer.");
    const n = await deplier(sb, c.messageId);
    return fini(`relire ${n} sur ${total}`);
  }

  const a = await lire();
  // « Modifier » : le bot demande les consignes en réponse ; rien n'est validé ni écarté tant que
  // Marc n'a pas répondu (le mail reste à confirmer, ses boutons restent).
  if (c.modifier) {
    if (!attend(a)) await bulle(PLUS);
    else {
      await bulle();
      await apiValidation("sendMessage", {
        chat_id: c.chatId,
        text: questionModifier(a.id, a.cible),
        reply_parameters: { message_id: c.messageId, allow_sending_without_reply: true },
        reply_markup: { force_reply: true, input_field_placeholder: "Tes consignes pour ce mail" },
      });
    }
    return fini();
  }
  // « Plus… » et « ‹ Retour » : seul le clavier change, rien n'est décidé. « Tout envoyer » revient
  // seulement sous la dernière carte en attente.
  if (c.plus || c.retour) {
    if (!attend(a)) {
      await bulle(PLUS);
      return fini();
    }
    const tous = c.retour && a.type === "brouillon_mail" ? await mailsAConfirmer(sb) : [];
    await bulle();
    await clavier(c.plus ? clavierPlus(a.id, prochainMatin().quand) : messageProposition(a, tous.at(-1)?.id === a.id ? lotDe(tous.map((x) => x.contenu), Date.now()) : null).boutons);
    return fini();
  }
  // « Lire son mail » (1er janvier 2027) : le mail auquel on répond se déplie en bas de la carte, sans
  // message de plus. Rien n'est décidé, tous les boutons restent.
  if (c.lireMail) {
    if (!attend(a) || a.type !== "brouillon_mail") {
      await bulle(PLUS);
      return fini();
    }
    const recu = await mailDeLaCarte(sb, a).catch((e) => (console.error("validation-telegram : mail illisible", String((e as Error)?.message ?? e).slice(0, 120)), null));
    await bulle(recu ? "" : "Son mail ne s'ouvre pas ici. Touche « Voir le fil ».", !recu);
    if (recu) {
      const tous = await mailsAConfirmer(sb);
      const m = propositionAvecMail(a, tous.at(-1)?.id === a.id ? lotDe(tous.map((x) => x.contenu), Date.now()) : null, recu);
      await ecrire(c.chatId, c.messageId, m.text, m.boutons);
    }
    return fini(`lire son mail en ${duree()}`);
  }
  // Une correction ou une réponse d'un toucher (comme Modifier, avec la consigne déjà écrite), ou « Ne
  // pas répondre » (Alfred supprime le brouillon et compte le mail comme traité) : le mail est écarté.
  if (c.rapide || c.nePasRepondre) {
    const r0 = c.rapide ? consigneRapide(c.rapide, prochainMatin().quand) : null;
    if (!attend(a) || a.type !== "brouillon_mail" || (c.rapide && !r0)) {
      await bulle(PLUS);
      return fini();
    }
    const suivi = await prendreMessage(sb, a.id);
    const r = await decider(sb, a.id, false);
    if (!r?.ok) {
      await rendreMessage(sb, a.id, suivi);
      await bulle(texteResultat(r), true);
      return fini();
    }
    await demander(r0 ? texteDemandeModifier(a, r0.consigne) : demandeNePasRepondre(a));
    await bulle(r0 ? `Alfred refait le mail : ${r0.bouton.toLowerCase()}.` : "");
    const m = messageDecide({ ...a, statut: "ecarte" }, r0 ? { modifie: true } : { nePasRepondre: true });
    if (m) await ecrire(c.chatId, c.messageId, m.text);
    await rafraichirTout(sb);
    return fini(r0 ? `correction rapide ${c.rapide}` : `ne pas répondre en ${duree()}`);
  }
  // « Prévenir Léa » : Alfred envoie une notification au créateur du titre, une fois le mail parti.
  if (c.prevenir) {
    const createur = a ? createurDuTitre(titreCarte(a.contexte)) : null;
    if (!a || !createur || a.statut === "ecarte") {
      await bulle("Rien à prévenir pour ce mail.");
      return fini();
    }
    await demander(demandePrevenir(a, createur));
    await bulle(`Alfred prévient ${createur}.`);
    await clavier([]);
    return fini();
  }
  // « Pas clair » (14 décembre 2026) : Alfred reçoit une demande d'explication ; le mail reste à
  // confirmer, ses boutons restent. Une seule demande par mail toutes les 10 minutes.
  if (c.pasClair) {
    if (!attend(a)) {
      await bulle(PLUS);
      return fini();
    }
    const { data: deja } = await sb.schema("agent").from("demandes").select("id")
      .like("contexte", `Bouton « Pas clair » de TTP Validation, proposition ${c.action}%`)
      .gte("cree_le", new Date(Date.now() - 10 * 60000).toISOString()).limit(1);
    if (!(deja as unknown[] | null)?.length) await demander(demandePasClair(a));
    await bulle("Alfred t'explique ce mail dans un instant.");
    return fini("pas clair, explication demandée à Alfred");
  }

  // ── Confirmer, Refuser, « Envoyer demain 9 h » ──
  // Le brouillon n'est plus relu ici : le serveur le relit juste avant l'envoi, et n'envoie rien s'il a
  // changé depuis la carte (Alfred la refait). Marc a sa réponse tout de suite.
  const mail = a?.type === "brouillon_mail";
  const prospection = mail && estProspection(a?.contexte);
  const matin = c.demain ? prochainMatin() : null;
  if (c.demain && (!attend(a) || !mail)) {
    await bulle(PLUS);
    return fini();
  }
  if (attend(a)) {
    // L'heure choisie d'abord (rien ne doit partir avant) ; un vieux report ne retarde pas un Confirmer.
    const jusqua = matin && !prospection ? matin.iso : null;
    if (jusqua || a.reporte_jusqu) {
      const { error } = await actions().update({ reporte_jusqu: jusqua }).eq("id", a.id).in("statut", ["a_valider", "reporte"]);
      // L'heure n'est pas écrite : validé quand même, il partirait tout de suite.
      if (error && jusqua) {
        await bulle("L'app ne répond pas, réessaie dans un instant.", true);
        return fini("demain : heure pas écrite");
      }
    }
    // Le message touché est celui de la carte ; une vieille copie, elle, quitte le groupe.
    if (!a.telegram_message_id) await noterMessage(sb, a.id, c.messageId);
    else if (Number(a.telegram_message_id) !== c.messageId) await effacerMessages([c.messageId]);
    // Un mail de prospection part par la file d'Alfred : il doit savoir pour demain avant la validation.
    if (matin && prospection) await demander(demandeDemain(a));
  }
  const r = await decider(sb, c.action, c.demain || c.valider);
  if (!r?.ok && c.demain && !prospection) await actions().update({ reporte_jusqu: null }).eq("id", c.action).in("statut", ["a_valider", "reporte"]);
  await bulle(r?.ok && matin ? `Il part ${matin.quand} à 9 h.` : texteResultat(r, { quoi: prospection ? "prospection" : mail ? "mail" : "action" }), !r?.ok);
  if (r?.ok && r.statut === "valide" && !matin) reveillerEnvois();
  // Le message du groupe se recalcule depuis la base ; rien à montrer (carte disparue) : plus de boutons.
  const vu = await majMessageGroupe(sb, Number(a?.telegram_message_id) || c.messageId);
  if (vu === "rien" && !r?.ok && r) await clavier([]);
  if (r?.ok && mail) await rafraichirTout(sb);
  return fini(`${c.demain ? "demain" : c.valider ? "confirmer" : "refuser"} ${r?.ok ? r.statut : r?.raison ?? "erreur"} en ${duree()}`);
});
