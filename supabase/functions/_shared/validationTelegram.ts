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
import { carteAction, carteActionDecidee } from "./carteAction.ts";
import { carteDecidee, carteMail, createurDuTitre, engagementsForts, titreCarte } from "./carteMail.ts";
import { blocMailRecu, type MailRecu } from "./mailDeplie.ts";
import { motifPerime } from "./cciLecture.ts";
import { enCapitales } from "./miseEnPageTelegram.ts";
import { estProspection, misDeCote, programmePlusTard, quandPart, raisonPasParti } from "./envoisValides.ts";
export { createurDuTitre, titreCarte } from "./carteMail.ts";

export type Clic =
  | { ok: true; valider: boolean; action: string; callbackId: string; chatId: number; messageId: number; tout?: PorteeTout; annulerLot?: boolean; relire?: boolean; modifier?: boolean; nePasRepondre?: boolean; pasClair?: boolean; plus?: boolean; retour?: boolean; demain?: boolean; annuler?: boolean; prevenir?: boolean; lireMail?: boolean; rapide?: string }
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
  // Sans « budget » : face à une marque intéressée, c'est nous qui donnons le prix (règle de Gianni).
  b: { bouton: "Envoyez le brief", consigne: "remplace tout par une réponse courte : avec plaisir, pouvez-vous m'envoyer le brief (format, dates, droits) ?" },
  p: { bouton: "Pas dispo, merci", consigne: "remplace tout par un refus poli et chaleureux : pas disponible cette fois, au plaisir pour une prochaine collaboration" },
};
/** La consigne d'un bouton rapide. `quand` : « demain », ou « lundi » un vendredi (prochainMatin). */
export function consigneRapide(code: string, quand = "demain"): { bouton: string; consigne: string } | null {
  const c = CONSIGNES_RAPIDES[code];
  return c ? { bouton: c.bouton.replace("demain", quand), consigne: c.consigne.replace("demain", quand) } : null;
}
export const donneeRapide = (code: string, id: string) => `q:${code}:${id}`;
export const donneePlus = (id: string) => `o:${id}`;
export const donneeRetour = (id: string) => `k:${id}`;
export const donneeDemain = (id: string) => `d:${id}`;
export const donneeAnnuler = (id: string) => `x:${id}`;
export const donneePrevenir = (id: string) => `l:${id}`;
export const donneeLire = (id: string) => `e:${id}`;

/** Le clavier « Plus… » : corrections, réponses toutes faites, envoi demain 9 h (lundi, si demain est un samedi), retour. */
export function clavierPlus(id: string, quand = "demain"): Bouton[][] {
  const b = (code: string) => ({ text: consigneRapide(code, quand)?.bouton ?? "", callback_data: donneeRapide(code, id) });
  return [
    [b("c"), b("h")],
    [b("v"), b("t")],
    [b("d")],
    [b("b"), b("p")],
    [{ text: `Envoyer ${quand} 9 h`, callback_data: donneeDemain(id) }, { text: "Pas clair", callback_data: donneePasClair(id) }],
    [{ text: "‹ Retour", callback_data: donneeRetour(id) }],
  ];
}

/** Le clavier après Confirmer : annuler tant que le mail n'est pas parti, puis prévenir le créateur du titre. */
export function clavierApres(id: string, createur: string | null, { parti = false, mail = true } = {}): Bouton[][] {
  if (!parti) return [[{ text: mail ? "Annuler l'envoi" : "Annuler", callback_data: donneeAnnuler(id), style: "danger" }]];
  return createur ? [[{ text: `Prévenir ${createur}`.slice(0, 30), callback_data: donneePrevenir(id) }]] : [];
}

/** La demande qu'Alfred reçoit après « Envoyer demain 9 h » sur un mail de prospection (les autres, le serveur les garde jusqu'à l'heure). */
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

/**
 * « Tout envoyer » (demande de Marc, 5 décembre 2026, refait le 1er janvier 2027 : « que ça le fasse
 * vraiment »). Un toucher, et tous les mails que le bouton annonce partent :
 *   • sous une carte, « va:<moment> » : ceux montrés dans le groupe jusqu'à ce moment (jamais un mail
 *     arrivé après, que Marc n'a pas vu) ;
 *   • sous un récapitulatif, « va:ici » : ceux de ce message ;
 *   • « va:mails » : les cartes d'avant le 1er janvier 2027, qui promettaient « sans risque » seulement.
 */
export const DONNEE_TOUT = "va:mails";
export const DONNEE_TOUT_ICI = "va:ici";
export const donneeTout = (jusqua: number) => `va:${Math.ceil(jusqua / 1000).toString(36)}`;
/** « Annuler » sous un envoi groupé, et « Les relire une par une » sous un récapitulatif. */
export const DONNEE_ANNULER_LOT = "xa:ici";
export const DONNEE_RELIRE = "ka:ici";
export type PorteeTout = { ou: "ici" } | { ou: "anciens" } | { ou: "groupe"; jusqua: number };

/** Ce que « Tout envoyer » annonce : combien de mails, et combien engagent l'agence (un prix, un contrat…). */
export type LotMails = { n: number; forts: number; prix: boolean; jusqua?: number };
export function lotDe(contenus: (string | null | undefined)[], jusqua?: number): LotMails {
  const forts = contenus.map(engagementsForts).filter((e) => e.length);
  return { n: contenus.length, forts: forts.length, prix: forts.length > 0 && forts.every((e) => e.some((x) => x.startsWith("un prix"))), ...(jusqua ? { jusqua } : {}) };
}
/** « Tout envoyer (26) », ou « Tout envoyer (26, dont 3 avec un prix) » : ce qui engage se voit avant le toucher. */
export const libelleTout = (l: LotMails) => `Tout envoyer (${l.n}${l.forts ? `, dont ${l.forts} ${l.prix ? "avec un prix" : l.forts > 1 ? "qui engagent" : "qui engage"}` : ""})`;

type Update = { callback_query?: { id?: string; data?: string; from?: { id?: number | string }; message?: { message_id?: number; chat?: { id?: number | string } } } };

export function lireClic(u: Update, { marcId, groupeId }: { marcId: string; groupeId: string }): Clic {
  const c = u?.callback_query;
  if (!c?.id) return { ok: false, raison: "pas_un_clic" };
  const callbackId = String(c.id);
  if (!marcId || String(c.from?.id ?? "") !== String(marcId)) return { ok: false, raison: "inconnu", callbackId };
  const chat = c.message?.chat?.id;
  if (!groupeId || String(chat ?? "") !== String(groupeId)) return { ok: false, raison: "autre_groupe", callbackId };
  const d = String(c.data ?? "");
  const ici = { action: "", callbackId, chatId: Number(chat), messageId: Number(c.message?.message_id) };
  if (d === DONNEE_TOUT) return { ok: true, valider: true, tout: { ou: "anciens" }, ...ici };
  if (d === DONNEE_TOUT_ICI) return { ok: true, valider: true, tout: { ou: "ici" }, ...ici };
  const t = /^va:([0-9a-z]{6,8})$/.exec(d);
  if (t) return { ok: true, valider: true, tout: { ou: "groupe", jusqua: parseInt(t[1], 36) * 1000 }, ...ici };
  if (d === DONNEE_ANNULER_LOT) return { ok: true, valider: false, annulerLot: true, ...ici };
  if (d === DONNEE_RELIRE) return { ok: true, valider: false, relire: true, ...ici };
  const q = /^q:([a-z]):(.+)$/.exec(String(c.data ?? ""));
  if (q) {
    if (!UUID.test(q[2]) || !CONSIGNES_RAPIDES[q[1]]) return { ok: false, raison: "donnee", callbackId };
    return { ok: true, valider: false, rapide: q[1], action: q[2].toLowerCase(), callbackId, chatId: Number(chat), messageId: Number(c.message?.message_id) };
  }
  const m = /^([vrmnpokdxle]):(.+)$/.exec(String(c.data ?? ""));
  if (!m || !UUID.test(m[2])) return { ok: false, raison: "donnee", callbackId };
  const drapeau = ({ m: "modifier", n: "nePasRepondre", p: "pasClair", o: "plus", k: "retour", d: "demain", x: "annuler", l: "prevenir", e: "lireMail" } as Record<string, string>)[m[1]];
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

/** Réponse au clic (petite bulle de Telegram) selon ce que la base a répondu. `quoi` : ce qui a été confirmé. */
export function texteResultat(r: { ok?: boolean; statut?: string; raison?: string } | null, { quoi = "mail" }: { quoi?: "mail" | "prospection" | "action" } = {}): string {
  if (!r) return "Erreur, réessaie dans un instant.";
  if (r.ok) return r.statut === "ecarte" ? "Refusé. Rien ne part." : ({ mail: "Il part dans 20 secondes.", prospection: "Validé. Il part aux heures de bureau.", action: "C'est fait dans 20 secondes." })[quoi];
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

export type Proposition = { id: string; type: string; cible?: string | null; contexte?: string | null; contenu?: string | null; lien_spark?: string | null };

/**
 * Le message posté dans le groupe : la proposition telle que le serveur l'a écrite (HTML de Telegram).
 * Un mail (demande de Marc, 14 décembre 2026) : la carte lisible en trois secondes de carteMail.ts
 * (titre, deux lignes, citation, « À lire » ou « Sans risque », le mail replié). `lot` : les mails du
 * groupe encore à confirmer, celui ci compris ; à partir de deux, « Tout envoyer » les envoie tous.
 */
export function messageProposition(a: Proposition, lot: LotMails | null = null, { apres = false } = {}): { text: string; boutons: Bouton[][] } {
  const mail = a.type === "brouillon_mail";
  const titre = mail ? "Mail à confirmer" : "Action à confirmer";
  const max = 3300; // Telegram : 4 096 caractères par message, balises comprises
  const contenu = String(a.contenu ?? "").trim();
  const corps = contenu.length > max ? `${contenu.slice(0, max)}…\n(suite dans la page Agents)` : contenu;
  const carte = mail ? carteMail(a, 3000, { apres }) : carteAction(a);
  const text = carte ?? [
    `${mail ? "✉️" : "⚙️"} <b>${esc(enCapitales(titre))}</b>${a.cible ? ` · ${esc(a.cible)}` : ""}`,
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
  // Voir le fil : ouvre la conversation d'origine dans Spark (lien écrit par le serveur). Lire son mail :
  // celui auquel on répond, déplié dans la carte (1er janvier 2027).
  if (mail && /^https:\/\/sparkmailapp\.com\//.test(String(a.lien_spark ?? ""))) {
    boutons.push([...(REPONSE.test(String(a.contexte ?? "")) ? [{ text: LIRE, callback_data: donneeLire(a.id) }] : []), { text: "Voir le fil", url: String(a.lien_spark) } as unknown as Bouton]);
  }
  // Plusieurs mails à confirmer (celui ci compris) : un bouton pour les envoyer tous d'un toucher.
  if (mail && lot && lot.n >= 2) boutons.push([{ text: libelleTout(lot), callback_data: donneeTout(lot.jusqua ?? Date.now()), style: "primary" }]);
  return { text, boutons };
}

const LIRE = "Lire son mail";
/** L'objet écrit par le serveur dit une réponse, ou un mail transféré : il y a un mail à lire. */
const REPONSE = /· Objet : (re|ré|ref|fwd?|tr)\s*:/i;
/** La carte avec le mail auquel elle répond, replié en bas. Un brouillon très long se raccourcit pour lui laisser la place. */
export function propositionAvecMail(a: Proposition, lot: LotMails | null, recu: MailRecu, maintenant = Date.now()): { text: string; boutons: Bouton[][] } {
  const p = messageProposition(a, lot);
  const voulu = Math.min(recu.texte.length + 150, 1800);
  const carte = 4000 - p.text.length < voulu ? carteMail(a, 1200) ?? p.text : p.text;
  return { text: `${carte}\n\n${blocMailRecu(recu, 3990 - carte.length, maintenant)}`, boutons: p.boutons.map((l) => l.filter((b) => b.text !== LIRE)).filter((l) => l.length) };
}

const mails = (n: number) => `${n} mail${n > 1 ? "s" : ""}`;

/** La bulle après « Tout envoyer ». */
export function texteTout(valides: number, refus = 0): string {
  if (!valides && !refus) return "Plus aucun mail à confirmer.";
  const v = valides ? `${mails(valides)} ${valides > 1 ? "partent" : "part"} dans 20 secondes.` : "";
  return `${v}${refus ? ` ${refus} à revoir dans la page Agents.` : ""}`.trim();
}

// ── Le message du groupe suit l'état de la base (histoire 3, refait le 1er janvier 2027) ─────
// Un message montre une proposition (une carte) ou plusieurs (un récapitulatif, un envoi groupé) :
// toutes celles qui portent son numéro dans agent.actions.telegram_message_id. Son texte et ses
// boutons se calculent ici depuis la base, par n'importe quel chemin (bouton du groupe, page Agents,
// Alfred, envoi du serveur) : jamais deux messages pour la même chose.

export type ActionGroupe = Proposition & { statut?: string | null; reporte_jusqu?: string | null };
export type MessageGroupe = { text: string; boutons: Bouton[][]; /** Plus rien ne bougera. */ fini: boolean };

type Etat = "attend" | "part" | "programme" | "etale" | "parti" | "fait" | "pas_parti" | "perimee" | "refusee";

/** Où en est une proposition. « reporte » (remise à plus tard par Marc) attend encore sa décision. */
export function etatDe(a: ActionGroupe, maintenant = Date.now()): Etat {
  const s = String(a.statut ?? "");
  if (!s || s === "a_valider" || s === "reporte") return "attend";
  if (s === "ecarte") return raisonPasParti(a.contexte) ? "pas_parti" : motifPerime(a.contexte) ? "perimee" : "refusee";
  const mail = a.type === "brouillon_mail";
  if (mail && estProspection(a.contexte)) return "etale"; // la file d'Alfred l'étale aux heures de bureau
  if (s !== "valide") return mail ? "parti" : "fait";
  return programmePlusTard(a, maintenant) ? "programme" : "part";
}

/** Telegram refuse au delà de 4 096 caractères : coupé sans casser une balise ni un caractère échappé. */
function tient(t: string): string {
  if (t.length <= 4000) return t;
  const c = t.slice(0, 3970).replace(/&[a-z]*$/i, "").replace(/<[^>]*$/, "");
  const ouvertes = (c.match(/<blockquote/g) ?? []).length - (c.match(/<\/blockquote>/g) ?? []).length;
  return `${c}…${ouvertes > 0 ? "</blockquote>" : ""}`;
}

const phrase = (s: string) => `${s.charAt(0).toLocaleUpperCase("fr")}${s.slice(1)}${/[.!?]$/.test(s) ? "" : "."}`;

/**
 * La carte d'une proposition décidée : une ligne, le reste replié. Null tant qu'elle attend.
 * `modifie`, `nePasRepondre` et `retire` : ce que la base ne dit pas (elle les range tous « écartés »).
 * `raison` : pourquoi un mail validé n'est pas encore parti (nouvel essai dans la minute).
 */
export function messageDecide(a: ActionGroupe, { modifie = false, nePasRepondre = false, retire = "", raison = "", maintenant = Date.now() } = {}): MessageGroupe | null {
  const etat = etatDe(a, maintenant);
  if (etat === "attend") return null;
  const mail = a.type === "brouillon_mail";
  const perime = etat === "perimee" ? motifPerime(a.contexte) ?? "" : "";
  const [tete, detail] = ({
    part: [`⏳ <b>${mail ? "ENVOI EN COURS" : "EN COURS"}</b>`, raison ? `${phrase(raison)} Il part dès que possible.` : ""],
    programme: [`🕘 <b>${enCapitales(`Part ${quandPart(a.reporte_jusqu, new Date(maintenant))}`)}</b>`, ""],
    etale: ["✅ <b>VALIDÉ</b>", "Il part aux heures de bureau."],
    parti: ["✅ <b>ENVOYÉ</b>", ""],
    fait: ["✅ <b>FAIT</b>", ""],
    pas_parti: [`⚠️ <b>${mail ? "PAS PARTI" : "PAS FAIT"}</b>`, `${phrase(raisonPasParti(a.contexte) ?? "")} Alfred s'en occupe.`],
    perimee: ["⌛ <b>PÉRIMÉE</b>", `${phrase(perime.replace(/^Périmée : /, ""))}${/changé/.test(perime) ? " Alfred te renvoie la carte à jour." : ""}`],
    refusee: modifie ? ["✏️ <b>MODIFIÉ</b>", "Alfred refait le mail."] : nePasRepondre ? ["🚫 <b>PAS DE RÉPONSE</b>", ""] : retire ? ["➖ <b>RETIRÉ</b>", phrase(retire)] : ["❌ <b>REFUSÉ</b>", ""],
  } as Record<Exclude<Etat, "attend">, [string, string]>)[etat];
  const text = mail ? carteDecidee(a, tete, { suite: etat === "parti", detail }) : carteActionDecidee(a, tete, detail);
  const createur = mail ? createurDuTitre(titreCarte(a.contexte)) : null;
  const boutons = etat === "part" || etat === "programme" ? clavierApres(a.id, createur, { mail }) : etat === "parti" ? clavierApres(a.id, createur, { parti: true }) : [];
  return { text: tient(text), boutons, fini: etat !== "part" && etat !== "programme" && etat !== "etale" };
}

const LIGNES_VISIBLES = 8;

/**
 * Plusieurs mails dans un seul message : « 5 mails à confirmer » (une ligne chacun, ce qui engage en
 * tête), puis « 5 mails partent », puis une seule ligne : « ✅ 5 mails envoyés ». Ce qui n'est pas
 * parti est nommé, avec la raison.
 */
export function messageLot(rows: ActionGroupe[], { maintenant = Date.now(), raisons = new Map<string, string>() } = {}): MessageGroupe {
  const tard = rows.filter((a) => misDeCote(a, maintenant));
  const par = (...e: Etat[]) => rows.filter((a) => !tard.includes(a) && e.includes(etatDe(a, maintenant)));
  const attend = par("attend"), part = par("part", "programme"), partis = par("parti", "fait"), etales = par("etale"), rates = par("pas_parti", "perimee"), refuses = par("refusee");
  const nom = (a: ActionGroupe) => titreCarte(a.contexte) ?? String(a.cible ?? "").replace(/^À : /, "");
  const nb = (n: number, un: string, plus: string) => `${n} ${n > 1 ? plus : un}`;
  const tete = attend.length
    ? `✉️ <b>${enCapitales(`${mails(attend.length)} à confirmer`)}</b>`
    : part.length
      ? `⏳ <b>${enCapitales(`${mails(part.length)} ${part.length > 1 ? "partent" : "part"}`)}</b>`
      : partis.length ? `✅ <b>${enCapitales(nb(partis.length, "mail envoyé", "mails envoyés"))}</b>` : etales.length ? `✅ <b>${enCapitales(nb(etales.length, "mail validé", "mails validés"))}</b>` : "✅ <b>PLUS RIEN À CONFIRMER</b>";
  const raison = [...raisons.entries()].find(([id]) => part.some((a) => a.id === id))?.[1];
  const ajouts = [
    (attend.length || part.length) && partis.length ? nb(partis.length, "déjà envoyé", "déjà envoyés") : "",
    etales.length && (attend.length || part.length || partis.length) ? `${etales.length} de prospection ${etales.length > 1 ? "partent" : "part"} aux heures de bureau` : "",
    refuses.length ? nb(refuses.length, "écarté", "écartés") : "",
    tard.length ? nb(tard.length, "remis à plus tard", "remis à plus tard") : "",
  ].filter(Boolean).join(", ");
  const pourquoi = (a: ActionGroupe) => raisonPasParti(a.contexte) ?? (motifPerime(a.contexte) ?? "").replace(/^Périmée : /, "");
  const ligne = (a: ActionGroupe) => {
    const forts = attend.includes(a) ? engagementsForts(a.contenu) : [];
    return `• ${esc(nom(a).slice(0, 90))}${forts.length ? ` · ⚠️ ${esc(forts.join(", "))}` : ""}`;
  };
  const montres = attend.length ? attend : part.length ? part : partis;
  const visibles = attend.length ? montres.slice(0, LIGNES_VISIBLES) : [];
  // Le reste est replié ; ce qui dépasserait la taille d'un message est compté, jamais coupé au milieu.
  const replies: string[] = [];
  for (const l of montres.slice(visibles.length).map(ligne)) {
    if (replies.join("\n").length + l.length > 2400) break;
    replies.push(l);
  }
  const reste = montres.length - visibles.length - replies.length;
  const text = [
    `${tete}${ajouts ? ` (${ajouts})` : ""}`,
    raison ? esc(`${phrase(raison)} Ils partent dès que possible.`) : "",
    rates.length ? `⚠️ ${nb(rates.length, "pas parti", "pas partis")} : ${esc(rates.slice(0, 6).map((a) => `${nom(a)} (${pourquoi(a)})`).join(", "))}. Alfred s'en occupe.` : "",
    visibles.map(ligne).join("\n"),
    replies.length ? `<blockquote expandable>${[...replies, ...(reste > 0 ? [`et ${reste} autres`] : [])].join("\n")}</blockquote>` : "",
  ].filter(Boolean).join("\n");
  const boutons: Bouton[][] = [];
  if (attend.length) {
    const lot = lotDe(attend.map((a) => a.contenu));
    boutons.push([{ text: libelleTout(lot), callback_data: DONNEE_TOUT_ICI, style: "primary" }], [{ text: "Les relire une par une", callback_data: DONNEE_RELIRE }]);
  } else if (part.length) boutons.push([{ text: "Annuler", callback_data: DONNEE_ANNULER_LOT, style: "danger" }]);
  return { text: tient(text), boutons, fini: !attend.length && !part.length };
}

/** L'icône d'une alerte : celle que son texte porte déjà, sinon celle de son sujet. Jamais deux. */
const ICONES_ALERTES: [RegExp, string][] = [
  [/^contr[ôo]le du matin/i, "⚠️"], [/^(?:sauvegarde|copie des fichiers)/i, "💾"], [/^visio réservée/i, "📅"],
  [/sa page de vente$/i, "👀"], [/est d'accord$/i, "👍"], [/^contrat signé/i, "✍️"],
];
const EMOJIS = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]\u{FE0F}?|\u{FE0F}|\u{200D}/gu;
/** Les alertes écrites sans « : » : le titre, sa précision entre parenthèses, la suite. */
const SANS_DEUX_POINTS = /^(Bug dans l'app|.{2,50}? (?:vient d'ouvrir|a rouvert) sa page de vente)(?: \(([^)]*)\))?[,.]\s*(.*)$/;

/**
 * Une alerte du serveur : une icône, un titre en gras et en capitales, le détail dessous, les montants en
 * gras (demande de Marc, 2 janvier 2027). Le reste de sa demande du 29/11/2026 tient toujours : « classe,
 * pro, concis, pas surchargé en emojis », donc une seule icône par alerte.
 * « 💶 Facture payée : F-12 · Nova · 1 500 € » → « 💶 <b>FACTURE PAYÉE</b>\nF-12 · Nova · <b>1 500 €</b> ».
 * Tout le texte est échappé : un nom de marque ne met rien en forme. Le lien vers l'app se touche.
 */
export function alerteHtml(texte: string): string {
  const entier = String(texte ?? "");
  const lien = /\sOuvrir dans l'app : (https:\/\/app\.ttpcreators\.pro\/\S*)\s*$/.exec(entier);
  const corps = lien ? entier.slice(0, lien.index) : entier;
  const brut = corps.replace(EMOJIS, "").replace(/\s+/g, " ").trim();
  // Une phrase prend sa majuscule (« l'iMac… » → « L'iMac… »), jamais une adresse ni une référence.
  const maj = (t: string) => (/^[a-zà-ÿ][a-zà-ÿ]*['’\s]/.test(t) ? t.charAt(0).toLocaleUpperCase("fr") + t.slice(1) : t);
  const s = SANS_DEUX_POINTS.exec(brut);
  const m = s ? null : /^([^:]{3,60}?) : (.+)$/.exec(brut);
  const titre = s?.[1] ?? m?.[1] ?? "";
  const detail = s ? [s[2] ? phrase(s[2]) : "", maj(s[3])].filter(Boolean).join(" ") : maj(m?.[2] ?? (titre ? "" : brut));
  const icone = corps.match(EMOJIS)?.find((x) => x.length > 1 || /\p{Extended_Pictographic}/u.test(x)) ?? ICONES_ALERTES.find(([r]) => r.test(titre))?.[1];
  const montants = (t: string) => t.replace(/\d[\d \u00a0\u202f]*(?:[.,]\d+)?[ \u00a0\u202f]?€(?:[ \u00a0](?:HT|TTC)(?!\p{L}))?/gu, "<b>$&</b>");
  return [
    titre ? `${icone ? `${icone} ` : ""}<b>${esc(enCapitales(titre))}</b>` : "",
    detail ? `${!titre && icone ? `${icone} ` : ""}${montants(esc(detail))}` : "",
    lien ? `<a href="${esc(lien[1]).replace(/"/g, "%22")}">Ouvrir dans l'app</a>` : "",
  ].filter(Boolean).join("\n");
}
