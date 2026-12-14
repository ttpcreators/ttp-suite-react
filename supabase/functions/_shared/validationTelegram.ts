// ============================================================================
// _shared/validationTelegram.ts : le bot « TTP Validation » (demande de Marc, 29 novembre 2026,
// option « A » : un seul toucher sur « ✅ Confirmer », sans ouvrir de page).
// ----------------------------------------------------------------------------
// Un deuxième bot, géré seulement par le serveur : son jeton (VALIDATION_BOT_TOKEN) n'existe que
// dans les secrets Supabase, jamais sur l'iMac ni dans le dépôt. Il poste dans le groupe à trois
// (Marc, Alfred, TTP Validation : VALIDATION_CHAT_ID) chaque proposition de l'agent de Marc, telle
// que le serveur l'a lue, avec ✅ Confirmer et ❌ Refuser. Le clic arrive sur la fonction
// validation-telegram, qui ne l'accepte que :
//   • avec l'en-tête secret du webhook (VALIDATION_WEBHOOK_SECRET), comparé en temps constant ;
//   • venant de l'identifiant Telegram personnel de Marc (TELEGRAM_CHAT_ID), quel que soit le
//     groupe : un inconnu entré dans le groupe ne valide rien ;
//   • sur un message du groupe configuré.
// Puis agent.valider_par_telegram (SQL 2026-11-29-validation-telegram) fait le reste des
// contrôles (proposition encore à valider, moins de 7 jours, agent du compte de Marc).
// Règles PURES, testées par validationTelegram.test.ts.
// ============================================================================
import { carteMail, sansRisque } from "./carteMail.ts";

export type Clic =
  | { ok: true; valider: boolean; action: string; callbackId: string; chatId: number; messageId: number; tout?: boolean; modifier?: boolean; nePasRepondre?: boolean; pasClair?: boolean }
  | { ok: false; raison: "pas_un_clic" | "inconnu" | "autre_groupe" | "donnee"; callbackId?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Comparaison en temps constant (le secret du webhook). Vide d'un côté : refusé. */
export function memeSecret(recu: string | null | undefined, attendu: string | null | undefined): boolean {
  const a = new TextEncoder().encode(String(recu ?? ""));
  const b = new TextEncoder().encode(String(attendu ?? ""));
  if (!a.length || !b.length || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

/** Les données d'un bouton : « v:<id> » (Confirmer) ou « r:<id> » (Refuser), 38 octets. */
export const donneeBouton = (valider: boolean, id: string) => `${valider ? "v" : "r"}:${id}`;

/** « Modifier » (demande de Marc, 5 décembre 2026) : « m:<id> ». Marc répond avec ses consignes. */
export const donneeModifier = (id: string) => `m:${id}`;

/**
 * « Ne pas répondre » (demande de Marc, 5 décembre 2026 : spam, arnaque, mail sans intérêt) :
 * « n:<id> ». La proposition est écartée et Alfred compte le mail comme traité.
 */
export const donneeNePasRepondre = (id: string) => `n:${id}`;

/**
 * « Pas clair » (demande de Marc, 14 décembre 2026) : « p:<id> ». Marc n'a pas compris la carte :
 * Alfred lui explique en deux lignes, et retient la leçon. Le mail reste à confirmer.
 */
export const donneePasClair = (id: string) => `p:${id}`;

/** La demande qu'Alfred reçoit après « Pas clair ». */
export function demandePasClair(a: { id: string; cible?: string | null; contexte?: string | null; contenu?: string | null }): { texte: string; contexte: string } {
  const cible = String(a.cible ?? "").slice(0, 120);
  return {
    texte: `Marc n'a pas compris la carte du mail ${cible} (bouton « Pas clair »). Explique-le lui dans un seul message de deux lignes : ce qui s'est passé, puis ce que fait ton mail et ce qui l'engage (prix, date, droits). Le mail reste à confirmer dans le groupe : ne le repropose pas. Puis propose la leçon pour que tes cartes soient claires du premier coup (voir « Apprendre de ses corrections »).`,
    contexte: `Bouton « Pas clair » de TTP Validation, proposition ${a.id} (toujours à confirmer).${a.contexte ? `\n${String(a.contexte).slice(0, 1000)}` : ""}\nBrouillon :\n${String(a.contenu ?? "").slice(0, 4000)}`,
  };
}

/** La demande qu'Alfred reçoit après « Ne pas répondre » : ne plus jamais remonter ce mail. */
export function demandeNePasRepondre(a: { id: string; cible?: string | null; contexte?: string | null; contenu?: string | null }): { texte: string; contexte: string } {
  const cible = String(a.cible ?? "").slice(0, 120);
  return {
    texte: `Ne réponds pas au mail ${cible} : Marc a touché « Ne pas répondre ». Supprime le brouillon, compte ce mail comme traité pour la boîte zéro et ne le repropose plus (ni relance, ni réponse d'attente). Rien à écrire à Marc.`,
    contexte: `Bouton « Ne pas répondre » de TTP Validation, proposition ${a.id} (écartée).${a.contexte ? `\n${String(a.contexte).slice(0, 400)}` : ""}\nBrouillon d'origine :\n${String(a.contenu ?? "").slice(0, 4000)}`,
  };
}

/** La question posée après Modifier ; la référence (8 premiers caractères) relie sa réponse au mail. */
export const questionModifier = (id: string, cible?: string | null) =>
  `Tes consignes pour le mail${cible ? ` ${String(cible).slice(0, 80)}` : ""} ? Réponds à ce message (« plus court », « enlève le prix », « tutoie-la »…). Réf. ${id.slice(0, 8)}`;

/**
 * La réponse de Marc à cette question, dans le groupe : { ref, consignes } ou null. Seulement Marc,
 * seulement en réponse à un message du bot qui porte « Réf. xxxxxxxx ».
 */
export function lireConsignes(
  u: { message?: { text?: string; from?: { id?: number | string }; chat?: { id?: number | string }; message_id?: number; reply_to_message?: { text?: string; from?: { is_bot?: boolean } } } },
  { marcId, groupeId }: { marcId: string; groupeId: string },
): { ref: string; consignes: string; chatId: number; messageId: number } | null {
  const m = u?.message;
  if (!m || !marcId || String(m.from?.id ?? "") !== String(marcId)) return null;
  if (!groupeId || String(m.chat?.id ?? "") !== String(groupeId)) return null;
  const q = m.reply_to_message;
  if (!q?.from?.is_bot) return null;
  const ref = /Réf\. ([0-9a-f]{8})\s*$/i.exec(String(q.text ?? ""))?.[1]?.toLowerCase();
  const consignes = String(m.text ?? "").trim();
  if (!ref || !consignes) return null;
  return { ref, consignes: consignes.slice(0, 2000), chatId: Number(m.chat?.id), messageId: Number(m.message_id) };
}

/** Histoire 2 : la consigne d'un Modifier peut devenir une leçon, que Marc confirme d'un toucher. */
export const PHRASE_LECON = "Si la consigne vaut au-delà de ce mail, propose la leçon (voir « Apprendre de ses corrections »).";

/** La demande qu'Alfred reçoit après les consignes de Marc sur Modifier : refaire le mail, puis la leçon. */
export function texteDemandeModifier(a: { id: string; cible?: string | null; contenu?: string | null }, consignes: string): { texte: string; contexte: string } {
  return {
    texte: `Modifie le mail ${a.cible ?? ""} selon les consignes de Marc, puis repropose-le dans le groupe (proposer_action, brouillon_mail) : « ${consignes} »\n${PHRASE_LECON}`,
    contexte: `Bouton « Modifier » de TTP Validation, proposition ${a.id} (écartée). Brouillon d'origine :\n${String(a.contenu ?? "").slice(0, 4000)}`,
  };
}

/** « Tout envoyer » (demande de Marc, 5 décembre 2026) : valide d'un toucher tous les mails à confirmer. */
export const DONNEE_TOUT = "va:mails";

type Update = { callback_query?: { id?: string; data?: string; from?: { id?: number | string }; message?: { message_id?: number; chat?: { id?: number | string } } } };

export function lireClic(u: Update, { marcId, groupeId }: { marcId: string; groupeId: string }): Clic {
  const c = u?.callback_query;
  if (!c?.id) return { ok: false, raison: "pas_un_clic" };
  const callbackId = String(c.id);
  if (!marcId || String(c.from?.id ?? "") !== String(marcId)) return { ok: false, raison: "inconnu", callbackId };
  const chat = c.message?.chat?.id;
  if (!groupeId || String(chat ?? "") !== String(groupeId)) return { ok: false, raison: "autre_groupe", callbackId };
  if (String(c.data ?? "") === DONNEE_TOUT) return { ok: true, valider: true, action: "", tout: true, callbackId, chatId: Number(chat), messageId: Number(c.message?.message_id) };
  const m = /^([vrmnp]):(.+)$/.exec(String(c.data ?? ""));
  if (!m || !UUID.test(m[2])) return { ok: false, raison: "donnee", callbackId };
  return { ok: true, valider: m[1] === "v", ...(m[1] === "m" ? { modifier: true } : {}), ...(m[1] === "n" ? { nePasRepondre: true } : {}), ...(m[1] === "p" ? { pasClair: true } : {}), action: m[2].toLowerCase(), callbackId, chatId: Number(chat), messageId: Number(c.message?.message_id) };
}

/** « /id » écrit par Marc (dans le groupe ou en privé) : le bot répond l'identifiant de la discussion. */
export function demandeId(u: { message?: { text?: string; from?: { id?: number | string }; chat?: { id?: number | string } } }, marcId: string): number | null {
  const m = u?.message;
  if (!m || !marcId || String(m.from?.id ?? "") !== String(marcId)) return null;
  if (!/^\/id(@\w+)?\s*$/i.test(String(m.text ?? "").trim())) return null;
  const id = Number(m.chat?.id);
  return Number.isFinite(id) ? id : null;
}

/** Réponse au clic (petite bulle de Telegram) selon ce que la base a répondu. */
export function texteResultat(r: { ok?: boolean; statut?: string; raison?: string } | null): string {
  if (!r) return "Erreur, réessaie dans un instant.";
  if (r.ok) return r.statut === "ecarte" ? "Refusé. Rien ne part." : "Validé. Alfred l'envoie dans la minute.";
  switch (r.raison) {
    case "deja": return r.statut === "ecarte" ? "Déjà refusée." : "Déjà validée.";
    case "perimee": return "Proposition de plus de 7 jours : demande à Alfred de la refaire.";
    case "introuvable": return "Proposition introuvable (supprimée ?).";
    case "connexion": return "Pas une proposition de ton agent : à valider dans la page Agents.";
    case "page_agents": return "Celle ci se valide dans la page Agents.";
    case "compte": return "Compte de validation mal réglé (secret VALIDATION_COMPTE_ID).";
    default: return "Erreur, réessaie dans un instant.";
  }
}

export const REFUS_CLIC: Record<string, string> = {
  inconnu: "Seul Marc peut valider.",
  autre_groupe: "Ce bouton ne vaut que dans le groupe de validation.",
  donnee: "Bouton illisible.",
};

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Le message posté dans le groupe : la proposition telle que le serveur l'a écrite (HTML de Telegram).
 * Un mail (demande de Marc, 14 décembre 2026) : la carte lisible en trois secondes de carteMail.ts
 * (titre, deux lignes, citation, « À lire » ou « Sans risque », le mail replié). `enAttente` : les
 * mails SANS RISQUE encore à confirmer ; « Tout envoyer » n'est que sous une carte sans risque.
 */
export function messageProposition(a: { id: string; type: string; cible?: string | null; contexte?: string | null; contenu?: string | null }, enAttente = 0): { text: string; boutons: { text: string; callback_data: string }[][] } {
  const mail = a.type === "brouillon_mail";
  const titre = mail ? "Mail à confirmer" : "Action à confirmer";
  const max = 3300; // Telegram : 4 096 caractères par message, balises comprises
  const contenu = String(a.contenu ?? "").trim();
  const corps = contenu.length > max ? `${contenu.slice(0, max)}…\n(suite dans la page Agents)` : contenu;
  const carte = mail ? carteMail(a) : null;
  const text = carte ?? [
    `<b>${esc(titre)}</b>${a.cible ? ` · ${esc(a.cible)}` : ""}`,
    a.contexte ? `<i>${esc(String(a.contexte).slice(0, 400))}</i>` : "",
    corps ? `<blockquote expandable>${esc(corps)}</blockquote>` : "",
  ].filter(Boolean).join("\n\n");
  const boutons = [[
    { text: "Confirmer", callback_data: donneeBouton(true, a.id) },
    ...(mail ? [{ text: "Modifier", callback_data: donneeModifier(a.id) }] : []),
    { text: "Refuser", callback_data: donneeBouton(false, a.id) },
  ]];
  // Ne pas répondre (spam, arnaque, mail sans intérêt : histoire 5) et Pas clair, sur la deuxième ligne.
  if (mail) boutons.push([{ text: "Ne pas répondre", callback_data: donneeNePasRepondre(a.id) }, { text: "Pas clair", callback_data: donneePasClair(a.id) }]);
  // Plusieurs mails sans risque à confirmer (celui ci compris) : un bouton pour les envoyer d'un toucher.
  if (mail && enAttente >= 2 && sansRisque(a.contenu)) boutons.push([{ text: `Tout envoyer (${enAttente} sans risque)`, callback_data: DONNEE_TOUT }]);
  return { text, boutons };
}

/** La bulle après « Tout envoyer ». */
export function texteTout(valides: number, refus: number, aLire = 0): string {
  const l = aLire ? ` ${aLire} à lire restent à confirmer un par un.` : "";
  if (!valides && !refus) return aLire ? `Aucun mail sans risque.${l}` : "Plus aucun mail à confirmer.";
  const v = valides ? `${valides} mail${valides > 1 ? "s" : ""} validé${valides > 1 ? "s" : ""}, Alfred ${valides > 1 ? "les " : "l'"}envoie dans la minute.` : "";
  const r = refus ? ` ${refus} à revoir dans la page Agents.` : "";
  return `${v}${r}${l}`.trim();
}

/** Le même message après le clic : sans boutons, avec la décision en tête. */
export function messageApres(texteAvant: string, r: { ok?: boolean; statut?: string } | null, { nePasRepondre = false, modifie = false } = {}): string | null {
  if (!r?.ok) return null;
  // Une icône, pas une phrase (demande de Marc, 1er décembre 2026) : on voit d'un coup d'œil que c'est fait.
  const tete = r.statut === "ecarte"
    ? (modifie ? "✏️ <b>Modifié</b>" : nePasRepondre ? "🚫 <b>Pas de réponse</b>" : "❌ <b>Refusé</b>")
    : "✅ <b>Validé</b>";
  return `${tete}\n\n${texteAvant}`.slice(0, 4000);
}

/**
 * Histoire 3 : le message du groupe quand l'état change ailleurs (Tout envoyer, page Agents, Alfred).
 * Le texte d'origine est reconstruit depuis la base (messageProposition), l'état en tête, sans
 * boutons. Null tant que la proposition attend (ou pour un état vide) : rien à changer.
 */
export function messageMaj(
  a: { id: string; type: string; cible?: string | null; contexte?: string | null; contenu?: string | null; statut?: string | null },
  { modifie = false } = {},
): string | null {
  const statut = String(a.statut ?? "");
  // « reporte » (lot 4) : Marc l'a remise à plus tard, elle attend encore sa décision.
  if (!statut || statut === "a_valider" || statut === "reporte") return null;
  return messageApres(messageProposition(a).text, { ok: true, statut: statut === "ecarte" ? "ecarte" : "valide" }, { modifie });
}

/**
 * Une alerte du serveur, présentée sobrement (demande de Marc, 29/11/2026 : « classe, pro,
 * concis, pas surchargé en emojis ») : sans emoji, le titre en gras, le détail en dessous.
 * « 💶 Facture payée : F-12 · Nova · 1 500 € » → « <b>Facture payée</b>\nF-12 · Nova · 1 500 € ».
 * Tout le texte est échappé : un nom de marque ne met rien en forme.
 */
export function alerteHtml(texte: string): string {
  const brut = String(texte ?? "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  const m = /^([^:]{3,60}?) : (.+)$/.exec(brut);
  // Une phrase prend sa majuscule (« l'iMac… » → « L'iMac… »), jamais une adresse ni une référence.
  const maj = (t: string) => (/^[a-zà-ÿ][a-zà-ÿ]*['’\s]/.test(t) ? t.charAt(0).toLocaleUpperCase("fr") + t.slice(1) : t);
  return m ? `<b>${esc(m[1])}</b>\n${esc(maj(m[2]))}` : esc(brut);
}
