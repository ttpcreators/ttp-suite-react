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
import { carteAction } from "./carteAction.ts";
import { carteMail, sansRisque } from "./carteMail.ts";
import { motifPerime } from "./cciLecture.ts";
export { createurDuTitre, titreCarte } from "./carteMail.ts";

export type Clic =
  | { ok: true; valider: boolean; action: string; callbackId: string; chatId: number; messageId: number; tout?: boolean; modifier?: boolean; nePasRepondre?: boolean; pasClair?: boolean; plus?: boolean; retour?: boolean; demain?: boolean; annuler?: boolean; prevenir?: boolean; rapide?: string }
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

/** `style` : la couleur du bouton (Telegram, 2026) : success vert, danger rouge, primary bleu. */
export type Bouton = { text: string; callback_data: string; style?: "success" | "danger" | "primary" };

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

// ── Deuxième série (demande de Marc, 14 décembre 2026) ───────────────────────────────────
/**
 * Les corrections et réponses d'un seul toucher, sous « Plus… » : « q:<code>:<id> ». Chacune fait
 * comme Modifier avec une consigne déjà écrite : le mail est écarté, Alfred le refait.
 */
export const CONSIGNES_RAPIDES: Record<string, { bouton: string; consigne: string }> = {
  c: { bouton: "Plus court", consigne: "plus court : trois phrases au plus, l'essentiel seulement" },
  h: { bouton: "Plus chaleureux", consigne: "plus chaleureux et plus humain, sans en faire trop" },
  v: { bouton: "Vouvoyer", consigne: "vouvoie la personne dans tout le mail" },
  t: { bouton: "Tutoyer", consigne: "tutoie la personne dans tout le mail" },
  d: { bouton: "Je reviens demain", consigne: "remplace tout par une réponse courte : je reviens vers vous demain avec une réponse complète" },
  b: { bouton: "Envoyez le brief", consigne: "remplace tout par une réponse courte : avec plaisir, pouvez-vous m'envoyer le brief (format, dates, budget, droits) ?" },
  p: { bouton: "Pas dispo, merci", consigne: "remplace tout par un refus poli et chaleureux : pas disponible cette fois, au plaisir pour une prochaine collaboration" },
};
export const donneeRapide = (code: string, id: string) => `q:${code}:${id}`;
export const donneePlus = (id: string) => `o:${id}`;
export const donneeRetour = (id: string) => `k:${id}`;
export const donneeDemain = (id: string) => `d:${id}`;
export const donneeAnnuler = (id: string) => `x:${id}`;
export const donneePrevenir = (id: string) => `l:${id}`;

/** Le clavier « Plus… » : corrections, réponses toutes faites, envoi demain 9 h, retour. */
export function clavierPlus(id: string): Bouton[][] {
  const b = (code: string) => ({ text: CONSIGNES_RAPIDES[code].bouton, callback_data: donneeRapide(code, id) });
  return [
    [b("c"), b("h")],
    [b("v"), b("t")],
    [b("d")],
    [b("b"), b("p")],
    [{ text: "Envoyer demain 9 h", callback_data: donneeDemain(id) }, { text: "Pas clair", callback_data: donneePasClair(id) }],
    [{ text: "‹ Retour", callback_data: donneeRetour(id) }],
  ];
}

/** Le clavier après Confirmer : annuler tant que rien n'est parti, et prévenir le créateur du titre. */
export function clavierApres(id: string, createur: string | null): Bouton[][] {
  return [[{ text: "Annuler l'envoi", callback_data: donneeAnnuler(id), style: "danger" }, ...(createur ? [{ text: `Prévenir ${createur}`.slice(0, 30), callback_data: donneePrevenir(id) }] : [])]];
}

/** La demande qu'Alfred reçoit après « Envoyer demain 9 h » : le mail est validé, il attend 9 h. */
export function demandeDemain(a: { id: string; cible?: string | null; contexte?: string | null }): { texte: string; contexte: string } {
  return {
    texte: `Marc a validé le mail ${String(a.cible ?? "").slice(0, 120)} pour DEMAIN 9 h (bouton « Envoyer demain 9 h »). Ne l'envoie pas maintenant : ajoute le rappel « envoie le mail validé ${a.id} » demain à 9 h dans etat/rappels.md, et envoie-le alors avec envoyer_brouillon, sans le modifier. Rien à écrire à Marc.`,
    contexte: `Bouton « Envoyer demain 9 h » de TTP Validation, proposition ${a.id} (validée pour demain 9 h).${a.contexte ? `\n${String(a.contexte).slice(0, 1000)}` : ""}`,
  };
}

/** La demande qu'Alfred reçoit après « Prévenir Léa » : une notification au créateur, sans date ni montant. */
export function demandePrevenir(a: { id: string; cible?: string | null }, createur: string): { texte: string; contexte: string } {
  return {
    texte: `Préviens ${createur} avec prevenir_createur (bouton « Prévenir ${createur} ») que le mail ${String(a.cible ?? "").slice(0, 120)} est parti : une phrase de 140 caractères au plus, sans date, sans montant ni validation. S'il n'est pas encore parti, attends qu'il le soit. Rien à écrire à Marc.`,
    contexte: `Bouton « Prévenir » de TTP Validation, proposition ${a.id}.`,
  };
}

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
  const q = /^q:([a-z]):(.+)$/.exec(String(c.data ?? ""));
  if (q) {
    if (!UUID.test(q[2]) || !CONSIGNES_RAPIDES[q[1]]) return { ok: false, raison: "donnee", callbackId };
    return { ok: true, valider: false, rapide: q[1], action: q[2].toLowerCase(), callbackId, chatId: Number(chat), messageId: Number(c.message?.message_id) };
  }
  const m = /^([vrmnpokdxl]):(.+)$/.exec(String(c.data ?? ""));
  if (!m || !UUID.test(m[2])) return { ok: false, raison: "donnee", callbackId };
  const drapeau = ({ m: "modifier", n: "nePasRepondre", p: "pasClair", o: "plus", k: "retour", d: "demain", x: "annuler", l: "prevenir" } as Record<string, string>)[m[1]];
  return { ok: true, valider: m[1] === "v", ...(drapeau ? { [drapeau]: true } : {}), action: m[2].toLowerCase(), callbackId, chatId: Number(chat), messageId: Number(c.message?.message_id) };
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
export function messageProposition(a: { id: string; type: string; cible?: string | null; contexte?: string | null; contenu?: string | null; lien_spark?: string | null }, enAttente = 0, { apres = false } = {}): { text: string; boutons: Bouton[][] } {
  const mail = a.type === "brouillon_mail";
  const titre = mail ? "Mail à confirmer" : "Action à confirmer";
  const max = 3300; // Telegram : 4 096 caractères par message, balises comprises
  const contenu = String(a.contenu ?? "").trim();
  const corps = contenu.length > max ? `${contenu.slice(0, max)}…\n(suite dans la page Agents)` : contenu;
  const carte = mail ? carteMail(a, 3000, { apres }) : carteAction(a);
  const text = carte ?? [
    `<b>${esc(titre)}</b>${a.cible ? ` · ${esc(a.cible)}` : ""}`,
    a.contexte ? `<i>${esc(String(a.contexte).slice(0, 400))}</i>` : "",
    corps ? `<blockquote expandable>${esc(corps)}</blockquote>` : "",
  ].filter(Boolean).join("\n\n");
  // Le geste principal seul sur sa ligne et en vert, deux boutons au plus sur les autres (demande de Marc, 27 décembre 2026) : le pouce ne
  // se trompe pas, et rien n'est coupé sur le téléphone. « Pas clair » est passé dans « Plus… ».
  const refuser: Bouton = { text: "Refuser", callback_data: donneeBouton(false, a.id), style: "danger" };
  const boutons: Bouton[][] = [[{ text: mail ? "Confirmer l'envoi" : "Confirmer", callback_data: donneeBouton(true, a.id), style: "success" }]];
  if (mail) {
    boutons.push([{ text: "Modifier", callback_data: donneeModifier(a.id) }, refuser]);
    // Ne pas répondre : spam, arnaque, mail sans intérêt (histoire 5).
    boutons.push([{ text: "Ne pas répondre", callback_data: donneeNePasRepondre(a.id) }, { text: "Plus…", callback_data: donneePlus(a.id) }]);
  } else boutons.push([refuser]);
  // Voir le fil : ouvre la conversation d'origine dans Spark (lien écrit par le serveur).
  if (mail && /^https:\/\/sparkmailapp\.com\//.test(String(a.lien_spark ?? ""))) boutons.push([{ text: "Voir le fil", url: String(a.lien_spark) } as unknown as Bouton]);
  // Plusieurs mails sans risque à confirmer (celui ci compris) : un bouton pour les envoyer d'un toucher.
  if (mail && enAttente >= 2 && sansRisque(a.contenu)) boutons.push([{ text: `Tout envoyer (${enAttente} sans risque)`, callback_data: DONNEE_TOUT, style: "primary" }]);
  return { text, boutons };
}

/** La bulle après « Tout envoyer ». */
export function texteTout(valides: number, refus: number, aLire = 0, changes = 0): string {
  const ch = changes ? ` ${changes} pas validé${changes > 1 ? "s" : ""} : brouillon changé, Alfred refait la carte.` : "";
  const l = ch + (aLire ? ` ${aLire} à lire restent à confirmer un par un.` : "");
  if (!valides && !refus) return !aLire && changes ? ch.trim() : aLire ? `Aucun mail sans risque.${l}` : "Plus aucun mail à confirmer.";
  const v = valides ? `${valides} mail${valides > 1 ? "s" : ""} validé${valides > 1 ? "s" : ""}, Alfred ${valides > 1 ? "les " : "l'"}envoie dans la minute.` : "";
  const r = refus ? ` ${refus} à revoir dans la page Agents.` : "";
  return `${v}${r}${l}`.trim();
}

/** Le même message après le clic : sans boutons, avec la décision en tête. */
export function messageApres(texteAvant: string, r: { ok?: boolean; statut?: string } | null, { nePasRepondre = false, modifie = false, demain = false, annule = false, perimee = null as string | null } = {}): string | null {
  if (!r?.ok) return null;
  // Une icône, pas une phrase (demande de Marc, 1er décembre 2026) : on voit d'un coup d'œil que c'est fait.
  const tete = perimee
    ? `⌛ <b>${perimee}</b>`
    : annule
    ? "↩️ <b>Envoi annulé</b>"
    : r.statut === "ecarte"
      ? (modifie ? "✏️ <b>Modifié</b>" : nePasRepondre ? "🚫 <b>Pas de réponse</b>" : "❌ <b>Refusé</b>")
      : demain ? "🕘 <b>Validé pour demain 9 h</b>" : "✅ <b>Validé</b>";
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
  return messageApres(messageProposition(a, 0, { apres: statut !== "ecarte" }).text, { ok: true, statut: statut === "ecarte" ? "ecarte" : "valide" }, { modifie, perimee: statut === "ecarte" ? motifPerime(a.contexte) : null });
}

/**
 * Une alerte du serveur, présentée sobrement (demande de Marc, 29/11/2026 : « classe, pro,
 * concis, pas surchargé en emojis ») : sans emoji, le titre en gras, le détail en dessous.
 * « 💶 Facture payée : F-12 · Nova · 1 500 € » → « <b>Facture payée</b>\nF-12 · Nova · 1 500 € ».
 * Tout le texte est échappé : un nom de marque ne met rien en forme.
 */
export function alerteHtml(texte: string): string {
  const brut = String(texte ?? "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]|\u{FE0F}|\u{200D}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  const m = /^([^:]{3,60}?) : (.+)$/.exec(brut);
  // Une phrase prend sa majuscule (« l'iMac… » → « L'iMac… »), jamais une adresse ni une référence.
  const maj = (t: string) => (/^[a-zà-ÿ][a-zà-ÿ]*['’\s]/.test(t) ? t.charAt(0).toLocaleUpperCase("fr") + t.slice(1) : t);
  return m ? `<b>${esc(m[1])}</b>\n${esc(maj(m[2]))}` : esc(brut);
}
