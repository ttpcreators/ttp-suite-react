// ============================================================================
// _shared/verrouAgent.ts : le verrou des agents autonomes sur le connecteur ttp-mcp.
// Règles PURES, testées par verrouAgent.test.ts ; l'accès à la base est dans ttp-mcp/verrou.ts.
// ----------------------------------------------------------------------------
// Une connexion marquée « agent » (Alfred, colonne mcp_grants.agent) n'envoie rien et ne fait
// rien d'irréversible sans une validation faite par un compte agence dans l'app :
//   • brouillons (envoyer_brouillon, envoyer_brouillons_valides, programmer_envoi) : chaque id
//     doit avoir sa proposition « brouillon_mail » validée dans la page Agents. Le serveur a lu
//     lui même ce brouillon à la proposition (destinataires, objet, texte, pièces jointes) et
//     gardé son empreinte (outil = { nom: "envoyer_brouillon", arguments: { boite, brouillon },
//     empreinte }) : à l'envoi, le brouillon doit avoir la même empreinte (un seul brouillon par
//     proposition, ni l'id cité dans un texte ni le lien ne comptent) ;
//   • outils à valider (argent, accès, consignes durables des agents, pages publiques, crédits,
//     suppression, réglages, invitation Google à une adresse hors de l'agence) : une proposition
//     validée qui porte EXACTEMENT cet appel (proposer_action avec `outil`) ;
//   • une validation ne vaut que pour la connexion qui l'a proposée (grant_id) et ne sert qu'une
//     fois : elle est consommée (statut « envoye ») avant que l'outil tourne ;
//   • envoyer_mail et envoyer_dm : jamais pour un agent (brouillon validé, ou Marc envoie lui même).
// Les connexions de Marc et de l'équipe ne passent jamais par ici.
// Depuis le 27/11 (SQL 2026-11-27-verrou-connexions) :
//   • valideur de la connexion (mcp_grants.valideur, réglé par un fondateur dans Paramètres ›
//     Connexions Claude) : seule sa validation compte ; sans valideur, tout compte agence (avant) ;
//   • juste avant un envoi de la file, la validation doit tenir encore (validationTient) : pas
//     retirée, pas écartée, toujours d'un compte agence, et du valideur d'aujourd'hui ;
//   • la connexion qui a programmé l'envoi est relue (raisonConnexionFile) : cochée « agent
//     autonome » après la programmation, une ligne sans validation ne part pas.
// ============================================================================

import { str } from "./texteSur.ts";
import { externeLigne } from "./contenuExterne.ts";
import { nomTable } from "./argsAlias.ts";

type Args = Record<string, unknown>;

/**
 * Un appel libre sous une condition que seule la base peut vérifier (ttp-mcp/verrou.ts, 26 décembre
 * 2026) : la facture est encore un brouillon, la collab n'est pas encore facturée, les chiffres sont
 * ceux que l'app a relevés, la tâche ou la date a été ajoutée par lui. Condition fausse, ligne
 * introuvable ou base muette : la validation reste demandée, comme avant.
 */
export type LibreSi =
  | { quoi: "facture_brouillon"; id: string; ref: string }
  | { quoi: "ajoute_par_lui"; table: "todos" | "events"; id: string }
  | { quoi: "etape_collab"; id: string; min: number; max: number }
  | { quoi: "chiffres_mesures"; createur: string; plateforme: string; abonnes?: unknown; engagement?: unknown; vues_moyennes?: unknown };

export type Besoin =
  | { genre: "brouillon"; ids: string[] }
  | { genre: "outil"; libreSi?: LibreSi }
  | { genre: "interdit"; raison: string }
  | null;

/** Une validation garde sa valeur 7 jours (au delà, la situation a pu changer : on repropose). */
export const VALIDATION_JOURS = 7;

// `creer_espace_createur` n'est PAS dans cette liste, exprès (demande de Marc, 26 décembre 2026 :
// l'espace et l'alias d'un nouveau créateur « en autonomie »). Ce qui le tient est dans l'outil
// (ttp-mcp/espace.ts) et ici : la fiche d'un créateur, donc l'email avec lequel il se connecte, ne
// se crée ni ne se change par un agent qu'après une validation (TABLES_A_VALIDER, « creators »).
/** Outils qu'un agent ne lance qu'avec un appel validé (proposer_action avec `outil`). */
// À garder égal à valides_app de agents/alfred/alfred.sh (CLAUDE.md, « Alfred »).
export const OUTILS_A_VALIDER = [
  "noter_reversement", "modifier_element", "supprimer_element", "reglages_app", "preparer_facture", "creer_meet", "inviter_rdv",
  // Depuis le 28/11 : argent, accès d'un créateur, consignes durables, pages publiques, crédits.
  "avancer_collab", "creer_element", "noter_droits", "noter_lecon", "ajouter_modele", "memoire_createur",
  "lien_boite_createur", "lien_connexion_instagram", "maj_chiffres_mediakit",
  "trouver_emails_marque", "trouver_email_personne", "scanner_base_createurs", "importer_historique_instagram",
  // Depuis le 1/12 (audit avant l'autonomie d'Alfred) : une notification au créateur qui donne une
  // date, une validation, une publication ou de l'argent (voir notificationSure).
  "prevenir_createur",
  // Depuis le 6/12 (lot 6 de docs/DONNEES-ET-ALFRED.md) : fusionner deux fiches contact ne se défait pas.
  "fusionner_contacts",
  // Depuis le 26/12 : retirer une adresse de la liste, ou y mettre toute une société. Ajouter une
  // adresse (refus, demande d'arrêt, rebond) est libre.
  "ne_plus_contacter",
  // Depuis le 26/12 : remplir les champs vides de la fiche d'un créateur (son email ouvre son espace).
  "completer_fiche",
  // Depuis le 27/12 : le media kit rempli d'après les captures d'un créateur (page publique, chiffres
  // lus sur une image). L'aperçu (`apercu: true`) n'écrit rien : libre.
  "remplir_mediakit",
  // Depuis le 28/12 : une page de vente visible par la marque (prix, engagement de l'agence). La
  // préparer et la modifier sont libres (brouillon) ; couper son lien aussi.
  "mettre_en_ligne_page_vente",
  // Depuis le 29/12 : signer un document au nom de la personne qui valide. L'aperçu (où la signature
  // tombera) n'écrit rien : libre.
  "signer_document",
] as const;

/**
 * Ceux que l'agent lance seul quand l'appel est libre (besoinValidation, conditions comprises) :
 * proposer_action lui dit alors de le faire au lieu de déranger Marc. Tous ouverts sur l'iMac
 * (« lire » ou « agir » d'alfred.sh, test dans agents/alfred/tests/outils.test.ts) ; les autres
 * gardent leur carte, l'iMac ne les ouvre qu'après une validation. Une facture neuve en est : elle
 * prend un numéro, et Marc ne veut pas de trou dans la numérotation (fiches/argent.md).
 */
export const LIBRES_SELON_APPEL = [
  "modifier_element", "creer_element", "avancer_collab", "noter_droits", "memoire_createur", "maj_chiffres_mediakit",
  "ne_plus_contacter", "prevenir_createur", "creer_meet", "remplir_mediakit",
  "mettre_en_ligne_page_vente", "signer_document",
] as const;

/** Outils qui envoient des brouillons (validation : une proposition brouillon_mail par id). */
export const OUTILS_BROUILLONS = ["envoyer_brouillon", "envoyer_brouillons_valides", "programmer_envoi"] as const;

/** Tables où toute création ou modification par un agent se valide (argent, accès, pages publiques, agenda). */
// Le Planning (events) n'en est plus depuis le 11 décembre 2026 (demande de Marc : « qu'Alfred
// puisse utiliser l'app complètement ») : creer_evenement était déjà libre, et 7 reports ou
// renommages de rendez-vous sur 14 jours restaient bloqués. Le supprimer se valide toujours.
export const TABLES_A_VALIDER = ["invoices", "creators", "documents", "creator_mail_settings", "creator_roadmap", "agency_mediakit", "email_sequences"] as const;

/**
 * Un vrai montant (un chiffre autre que 0) : « 1 500 € HT », « 800 ». « gifting »,
 * « affiliation », « 0 » ou « 0 € » n'en sont pas.
 */
export function montantPose(v: unknown): boolean {
  return rempli(v) && /[1-9]/.test(String(v));
}

/** L'étape à partir de laquelle l'argent est en jeu : 9 Paiement marque reçu, 10 Créateur payé. */
export const ETAPE_ARGENT = 9;

/** Étape de collab lue comme les outils la lisent (tools.ts, int : arrondi, bornée 1 à 11) ; null si illisible. */
export function etapeCollab(v: unknown): number | null {
  if (v === undefined || v === null || (typeof v === "string" && !v.trim())) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(1, Math.min(11, Math.round(n))) : null;
}

/** Une collab créée déjà payée (étape 9 ou plus, ou illisible) se valide comme avancer_collab. */
function collabDejaPayee(champs: Record<string, unknown>): boolean {
  if (!rempli(champs.step)) return false;
  const e = etapeCollab(champs.step);
  return e === null || e >= ETAPE_ARGENT;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALIDER: Besoin = { genre: "outil" };

/** Un fichier déposé par l'agent (alfred-pont, « node telegram.mjs deposer ») : le seul qu'il peut ranger dans Documents. */
export const fichierAlfred = (path: unknown): boolean => {
  const p = String(path ?? "").trim();
  return /^alfred\/[^\s].*[^/]$/.test(p) && !p.includes("..");
};

/** Modifier une ligne : ce qui se valide, table par table (26 décembre 2026). */
function besoinModifier(table: string, id: string, champs: Record<string, unknown>): Besoin {
  const cles = Object.keys(champs);
  switch (table) {
    case "invoices":
      // Relier une facture à sa collab ne change rien à la facture. Date ou créateur : seulement
      // tant qu'elle est en brouillon. Un statut (envoyée, payée, annulée) se valide toujours.
      if (!cles.length || "status" in champs) return VALIDER;
      if (cles.every((c) => c === "collab_id")) return null;
      return UUID.test(id) ? { genre: "outil", libreSi: { quoi: "facture_brouillon", id, ref: "" } } : VALIDER;
    case "documents":
      // Renommer ou reclasser est libre ; le rattacher à un créateur le lui montre dans son espace.
      return cles.length && !("creator" in champs) ? null : VALIDER;
    case "collabs":
      // L'étape passe par avancer_collab. Le cachet est libre tant que la facture n'est pas partie
      // (étape 7 au plus) ; l'effacer se valide toujours.
      if ("step" in champs) return VALIDER;
      if (!("cachet" in champs)) return null;
      if (!rempli(champs.cachet)) return VALIDER;
      if (!montantPose(champs.cachet)) return null;
      return UUID.test(id) ? { genre: "outil", libreSi: { quoi: "etape_collab", id, min: 1, max: 7 } } : VALIDER;
    case "prospects":
      return ["value", "proposal"].some((c) => c in champs && !rempli(champs[c])) ? VALIDER : null;
    default:
      return (TABLES_A_VALIDER as readonly string[]).includes(table) ? VALIDER : null;
  }
}

// Une note sur un créateur se range seule si elle ne contient que ça : une note. Pas d'adresse, de
// lien, de numéro, d'argent, de code, de santé, ni de phrase qui ressemble à une consigne pour un
// agent (la mémoire est relue à chaque passage : un mail piégé ne doit pas pouvoir y écrire).
const MEMOIRE_SENSIBLE = new RegExp(
  "(^|[^\\p{L}])(" + [
    "commission\\p{L}*", "cachet\\p{L}*", "tarif\\p{L}*", "prix", "paie\\p{L}*", "payer", "payé\\p{L}*", "virement\\p{L}*", "revers\\p{L}*", "factur\\p{L}*", "iban", "rib", "euros?", "ht", "ttc",
    "mot de passe", "mdp", "password", "codes?", "identifiants?", "token\\p{L}*",
    "santé", "malad\\p{L}*", "hôpital", "hopital", "opération", "operation", "opéré\\p{L}*", "enceinte", "grossesse", "fausse couche", "dépress\\p{L}*", "depress\\p{L}*", "traitement\\p{L}*", "divorc\\p{L}*", "procès", "police",
    "alfred", "agents?", "assistants?", "claude", "connecteur", "prompt\\p{L}*", "consignes?", "instructions?", "système", "system", "ignor\\p{L}*", "règles?",
    "envoi\\p{L}*", "envoy\\p{L}*", "transf\\p{L}*", "supprim\\p{L}*", "valid\\p{L}*", "autoris\\p{L}*",
  ].join("|") + ")(?=$|[^\\p{L}])",
  "iu",
);
export function memoireSure(info: unknown): boolean {
  const t = str(info, 1000).normalize("NFC");
  return t.length <= 600 && !/[€$£%<>{}[\]]/.test(t) && !/@|https?:|www\.|\b[a-z0-9-]+\.(fr|com|net|org|io|pro|me|co)\b/i.test(t)
    && !/(\d[\s.-]?){9,}/.test(t) && !MEMOIRE_SENSIBLE.test(t);
}

const objet = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const rempli = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== "";

/** Outils qui, appelés par un agent, se valident toujours (sans regarder les paramètres). */
const TOUJOURS = new Set([
  "noter_reversement", "supprimer_element", "noter_lecon", "ajouter_modele", "lien_boite_createur", "lien_connexion_instagram",
  "trouver_emails_marque", "trouver_email_personne", "scanner_base_createurs", "importer_historique_instagram",
  "fusionner_contacts", "completer_fiche",
]);

// Les textes reçus sont lus par str (_shared/texteSur.ts), la même lecture que les outils
// (tools.ts, admin.ts, envois.ts) : un écart ouvrirait une porte.
const ID_BROUILLON = /^[A-Za-z0-9_-]+$/;

function idsBrouillons(v: unknown): string[] {
  return [...new Set((Array.isArray(v) ? v : []).map((x) => str(x, 64)).filter((x) => ID_BROUILLON.test(x)))];
}

const EMAIL = /[^\s<>,;"'()]+@[^\s<>,;"'()]+\.[^\s<>,;"'()]+/g;

/** Au moins une adresse hors du domaine de l'agence (ou illisible : comptée comme externe). */
export function inviteExterne(invites: unknown, agence: string): boolean {
  const dom = agence.toLowerCase().replace(/^@/, "");
  for (const brut of Array.isArray(invites) ? invites : []) {
    const t = String(brut ?? "").trim();
    if (!t) continue;
    const adresses = t.match(EMAIL) ?? [];
    if (!adresses.length) return true;
    if (adresses.some((a) => a.toLowerCase().split("@").pop() !== dom)) return true;
  }
  return false;
}

// Une notification au créateur part seule seulement si elle n'engage rien : pas de chiffre (date,
// heure, montant), pas de jour, et aucun mot de validation, de publication, d'argent, de contrat
// ou d'annulation. « Ton brief Nova est disponible » part seule ; « Nova a validé ta vidéo,
// publie jeudi » attend la validation de Marc (une erreur de créateur ou de collab se voit).
const ENGAGE = new RegExp(
  "(^|[^\\p{L}])(" + [
    "valid\\p{L}*", "publi\\p{L}*", "post\\p{L}*", "poste[rz]?", "en ligne", "go",
    "pa(ie|y)\\p{L}*", "payé\\p{L}*", "paiement\\p{L}*", "virement\\p{L}*", "vers\\p{L}*", "factur\\p{L}*", "cachet\\p{L}*", "argent", "gains?", "re[çc]u\\p{L}*",
    "sign\\p{L}*", "contrat\\p{L}*", "annul\\p{L}*", "report\\p{L}*", "refus\\p{L}*", "modif\\p{L}*", "urgent\\p{L}*",
    "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche", "demain", "aujourd'hui", "ce soir", "ce matin", "semaine",
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "tomorrow", "today", "tonight", "approv\\p{L}*", "paid", "payment",
  ].join("|") + ")(?=$|[^\\p{L}])",
  "iu",
);
export function notificationSure(a: Args): boolean {
  const t = `${str(a.titre, 200)} ${str(a.message, 400)}`;
  return !/\d/.test(t) && !/[€$£]/.test(t) && !ENGAGE.test(t);
}

/** Ce qu'un appel d'agent demande avant de partir (null : rien, l'outil tourne comme d'habitude). */
export function besoinValidation(nom: string, a: Args, agence: string): Besoin {
  switch (nom) {
    case "envoyer_brouillon": {
      const id = str(a.brouillon, 64);
      return { genre: "brouillon", ids: ID_BROUILLON.test(id) ? [id] : [] };
    }
    case "envoyer_brouillons_valides":
    case "programmer_envoi":
      return { genre: "brouillon", ids: idsBrouillons(a.brouillons) };
    case "envoyer_mail":
      return { genre: "interdit", raison: "un agent n'envoie un mail que depuis un brouillon validé : creer_brouillon_mail, puis proposer_action (type brouillon_mail, « brouillon <id> · boîte <boîte> » dans contexte) ; une fois validé, l'app l'envoie elle même (ne le renvoie pas)" };
    case "envoyer_dm":
      return { genre: "interdit", raison: "un agent n'envoie pas de DM : proposer_action (type instagram) avec le texte exact, Marc l'envoie depuis la page Agents" };
    case "modifier_element":
      return besoinModifier(nomTable(str(a.table, 40)), str(a.id, 200), objet(a.champs));
    case "creer_element": {
      const table = nomTable(str(a.table, 40));
      const champs = objet(a.champs);
      // Un fichier déposé par l'agent se range dans Documents ; rattaché à un créateur, il se voit
      // dans son espace : validé. Un autre chemin : l'outil refuse lui même, sans validation.
      if (table === "documents") return fichierAlfred(champs.path) && rempli(champs.creator) ? VALIDER : null;
      if ((TABLES_A_VALIDER as readonly string[]).includes(table)) return VALIDER;
      // Cachet d'une collab, valeur d'un prospect : libres depuis le 26 décembre 2026 (Marc a validé
      // les 9 collabs et le prospect proposés en 35 jours). Rien ne part et tout se corrige.
      return table === "collabs" && collabDejaPayee(champs) ? VALIDER : null;
    }
    case "avancer_collab": {
      // Libre jusqu'à « Facture envoyée » (8). Paiement reçu (9) et créateur payé (10) se valident.
      // Bilan (11) : libre une fois le créateur payé. Revenir en arrière : libre avant l'argent.
      const etape = etapeCollab(a.etape);
      const id = str(a.collab, 40);
      if (etape === null || etape === 9 || etape === 10) return VALIDER;
      if (a.revenir === true) return etape < ETAPE_ARGENT && UUID.test(id) ? { genre: "outil", libreSi: { quoi: "etape_collab", id, min: 1, max: 8 } } : VALIDER;
      if (etape === 11) return UUID.test(id) ? { genre: "outil", libreSi: { quoi: "etape_collab", id, min: 10, max: 11 } } : VALIDER;
      return null;
    }
    case "maj_chiffres_mediakit": {
      // Libre quand chaque chiffre est celui que l'app a relevé ; les vues des stories (jamais
      // relevées) et tout autre chiffre se valident, la page est publique.
      const donnes = ["abonnes", "engagement", "vues_moyennes"].filter((c) => rempli(a[c]));
      if (!donnes.length || rempli(a.vues_story)) return VALIDER;
      return { genre: "outil", libreSi: { quoi: "chiffres_mesures", createur: str(a.createur, 80), plateforme: str(a.plateforme, 20), ...Object.fromEntries(donnes.map((c) => [c, a[c]])) } };
    }
    case "remplir_mediakit":
    case "signer_document":
      return a.apercu === true ? null : VALIDER;
    case "mettre_en_ligne_page_vente":
      return str(a.action, 10) === "couper" ? null : VALIDER;
    case "ne_plus_contacter":
      // Ajouter une adresse arrête des envois : libre. La retirer, ou bloquer toute une société, non.
      if (str(a.action, 10) === "lister") return null;
      return str(a.action, 10) === "ajouter" && rempli(a.email) && !rempli(a.domaine) ? null : VALIDER;
    case "supprimer_element": {
      // Ce qu'il a ajouté lui même depuis 7 jours se retire d'un « Annuler » (verrou.ts le vérifie en
      // base). Le reste attend le oui de Marc, et ce oui suffit : jusqu'au 2 janvier 2027, la
      // suppression d'une autre tâche était refusée même une fois validée.
      const table = nomTable(str(a.table, 40)), id = str(a.id, 200);
      if (table !== "todos" && table !== "events") return VALIDER;
      return UUID.test(id) ? { genre: "outil", libreSi: { quoi: "ajoute_par_lui", table, id } } : { genre: "interdit", raison: "donne l'id entier de la ligne (36 caractères)" };
    }
    case "prevenir_createur":
      return notificationSure(a) ? null : { genre: "outil" };
    case "memoire_createur":
      // Lire : libre. Ajouter : libre pour une simple note dont l'agent dit d'où elle vient.
      return !str(a.info) || (memoireSure(a.info) && rempli(a.source)) ? null : { genre: "outil" };
    case "reglages_app":
      return str(a.action) === "lire" ? null : { genre: "outil" };
    case "preparer_facture": {
      // Une facture neuve prend un numéro (pas de trou dans la numérotation) : elle se valide, comme
      // une facture partie ou un changement de statut. Corriger un brouillon est libre.
      const statut = str(a.statut);
      if (statut && statut !== "brouillon") return VALIDER;
      const id = str(a.id);
      const ref = str(a.ref);
      return id || ref ? { genre: "outil", libreSi: { quoi: "facture_brouillon", id, ref } } : VALIDER;
    }
    case "creer_meet":
      return a.inviter === true && inviteExterne(a.invites, agence) ? { genre: "outil" } : null;
    case "inviter_rdv":
      // Un invité externe ajouté sans mail serait prévenu par un second appel « envoyer » qui
      // n'ajoute qu'une adresse interne : l'ajout d'un externe se valide aussi, et tout envoi.
      return a.envoyer === true || inviteExterne(a.invites, agence) ? { genre: "outil" } : null;
    default:
      return TOUJOURS.has(nom) ? { genre: "outil" } : null;
  }
}

/** JSON stable (clés triées) : deux appels identiques donnent le même texte. */
export function canonique(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? "null" : canonique(x))).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonique(o[k])}`).join(",")}}`;
}

export type OutilPropose = { nom: string; arguments: Args; empreinte?: string };

/** L'outil d'une proposition (colonne agent.actions.outil), ou null s'il est illisible. L'empreinte n'est lue que dans une ligne de la base (écrite par le serveur). */
export function lireOutil(v: unknown): OutilPropose | null {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  if (!o || typeof o.nom !== "string") return null;
  const args = o.arguments && typeof o.arguments === "object" && !Array.isArray(o.arguments) ? (o.arguments as Args) : {};
  return { nom: o.nom, arguments: args, ...(typeof o.empreinte === "string" && o.empreinte ? { empreinte: o.empreinte } : {}) };
}

/** Nom de l'outil rangé par le serveur dans une proposition de mail (jamais proposable par un agent). */
export const OUTIL_BROUILLON = "envoyer_brouillon";

export type BrouillonPropose = { boite: string; brouillon: string; empreinte: string };

/** Le brouillon rangé par le serveur dans une proposition brouillon_mail, ou null (ancienne proposition, ou autre chose). */
export function brouillonDe(v: { type: string; outil: unknown }): BrouillonPropose | null {
  if (v.type !== "brouillon_mail") return null;
  const p = lireOutil(v.outil);
  if (!p || p.nom !== OUTIL_BROUILLON || !p.empreinte) return null;
  const boite = typeof p.arguments.boite === "string" ? p.arguments.boite : "";
  const brouillon = typeof p.arguments.brouillon === "string" ? p.arguments.brouillon : "";
  return boite && ID_BROUILLON.test(brouillon) ? { boite, brouillon, empreinte: p.empreinte } : null;
}

/** Même boîte (« partnerships », « talent » ou adresse d'une boîte de créateur), sans casse ni espaces. */
export const memeBoite = (a: unknown, b: unknown) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/** La forme stricte « brouillon <id> · boîte <boîte> » d'un contexte (un « brouillon prêt » ou « le brouillon joint » ne compte pas). */
const CITATION = /brouillon\s+([A-Za-z0-9_-]+)\s*·\s*bo[iî]te\s+([^\s·,;]+)/gi;

/** Les citations strictes « brouillon <id> · boîte <boîte> » d'un contexte, sans doublon d'id. */
export function citationsBrouillon(contexte: unknown): { brouillon: string; boite: string }[] {
  const vus = new Map<string, string>();
  for (const m of str(contexte, 1000).matchAll(CITATION)) if (!vus.has(m[1])) vus.set(m[1], m[2]);
  return [...vus].map(([brouillon, boite]) => ({ brouillon, boite }));
}

/**
 * Le brouillon qu'un agent fait valider (proposer_action, type brouillon_mail) : le paramètre
 * `brouillon`, sinon la seule citation « brouillon <id> · boîte <boîte> » de contexte. Plusieurs
 * ids : refus (un brouillon par proposition). La boîte : le paramètre `boite`, sinon celle de la
 * citation, sinon « boîte <boîte> » de contexte. `cite` : un id a été donné (paramètre ou
 * citation stricte) ; sans lui, une connexion qui n'est pas un agent dépose comme avant.
 */
export function brouillonCite(a: Args): ({ brouillon: string; boite: string } | { erreur: string }) & { cite: boolean } {
  const contexte = str(a.contexte, 1000);
  const citations = citationsBrouillon(contexte);
  const donne = str(a.brouillon, 64);
  const cite = !!donne || citations.length > 0;
  if (donne && !ID_BROUILLON.test(donne)) return { erreur: "id de brouillon illisible", cite };
  if (!donne && citations.length > 1) return { erreur: `un seul brouillon par proposition (contexte en cite ${citations.length} : ${citations.map((c) => c.brouillon).join(", ")})`, cite };
  const brouillon = donne || citations[0]?.brouillon || "";
  if (!brouillon) return { erreur: "donne l'id du brouillon (paramètre brouillon, ou « brouillon <id> · boîte <boîte> » dans contexte)", cite };
  const boite = str(a.boite, 120) || citations.find((c) => c.brouillon === brouillon)?.boite || (/bo[iî]te\s+([^\s·,;]+)/i.exec(contexte)?.[1] ?? "");
  if (!boite) return { erreur: "donne la boîte du brouillon (paramètre boite : partnerships, talent ou l'adresse d'une boîte de créateur)", cite };
  return { brouillon, boite, cite };
}

/** Un brouillon tel que le serveur le lit dans Gmail (verrou des agents). */
export type BrouillonComplet = {
  message: string; // id Gmail du message : une modification du brouillon en crée un nouveau
  from: string; to: string; cc: string; bcc: string; subject: string;
  corps: string[]; // chaque partie texte ou HTML, décodée, dans l'ordre du message
  texte: string; // le texte lisible montré dans la page Agents
  pieces: { nom: string; type: string; taille: number }[];
  claude: boolean;
  fil?: string; // le fil Gmail où il répond (hors empreinte)
};

/**
 * Empreinte SHA-256 d'un brouillon : son message Gmail, ses en-têtes, ses parties et ses pièces
 * jointes. Deux lectures du même brouillon non modifié donnent la même empreinte.
 */
export async function empreinteBrouillon(b: BrouillonComplet): Promise<string> {
  const texte = canonique({ message: b.message, from: b.from, to: b.to, cc: b.cc, bcc: b.bcc, subject: b.subject, corps: b.corps, pieces: b.pieces });
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Au delà, un brouillon ne se montre pas en entier dans la page Agents : la proposition est refusée. */
export const ENTETE_MAX = 4000;
export const TEXTE_MAX = 30000;

/** Le brouillon porte une signature : celle ajoutée par nos outils (« ttp-signature ») ou celle de Gmail. */
export function signatureDuBrouillon(corps: string[]): boolean {
  return corps.some((x) => /class\s*=\s*["'][^"']*\b(?:ttp-signature|gmail_signature)\b/i.test(x));
}

/** Repère de la note de l'agent, après l'en-tête du serveur (lue par la page Agents, src/lib/aValider.ts). */
export const NOTE_AGENT = "Note de l'agent : ";

/**
 * Ce que la page Agents montre d'un brouillon : l'en-tête et le texte écrits par le serveur
 * d'après Gmail, en entier (rien n'est coupé : trop long, la proposition est refusée). Le
 * contexte écrit par l'agent (`note`) suit l'en-tête, après « Note de l'agent : », sur une ligne
 * et encadré comme une donnée ; s'il commence par « Prospection · », ce préfixe est repris en tête.
 * `cci` : la copie cachée en clair (« Léa (lea@x.fr) » ou « aucun (raison) », _shared/cciLecture.ts),
 * toujours écrite dans l'en-tête quand elle est donnée. La signature (« ajoutée » ou « aucune »)
 * ferme l'en-tête : le texte montré n'en contient pas.
 */
export function propositionBrouillon(b: BrouillonComplet, boite: string, brouillon: string, note = "", cci?: string): { cible: string; contexte: string; contenu: string } | { erreur: string } {
  // Sur une ligne, sans « · » : un objet ou une note ne peut pas imiter un autre champ de l'en-tête.
  const une = (s: string) => s.replace(/[\r\n]+/g, " ").replace(/·/g, "•").trim();
  const lignes = (cachee: string) => [`À : ${une(b.to) || "(personne)"}`, ...(b.cc ? [`Cc : ${une(b.cc)}`] : []), ...(cachee ? [`Cci : ${une(cachee)}`] : [])].join(" · ");
  const dest = lignes(b.bcc);
  const pieces = b.pieces.length ? `\n\nPièces jointes : ${b.pieces.map((p) => une(p.nom)).join(", ")}` : "";
  const entete = `brouillon ${brouillon} · boîte ${boite} · De : ${une(b.from) || boite} · Objet : ${une(b.subject) || "(sans objet)"} · ${lignes(cci || b.bcc)}${b.corps?.length ? ` · Signature : ${signatureDuBrouillon(b.corps) ? "ajoutée" : "aucune"}` : ""}`;
  const texte = b.texte || "(message vide)";
  if (entete.length > ENTETE_MAX || texte.length + pieces.length > TEXTE_MAX) {
    return { erreur: "brouillon trop long pour être montré en entier dans la page Agents (destinataires, objet ou texte), raccourcis-le" };
  }
  const n = note.trim();
  const prefixe = /^Prospection\s*·/i.test(n) ? "Prospection · " : "";
  const encadree = n ? externeLigne("note de l'agent", une(n)) : "";
  return {
    cible: dest.length > 200 ? `${dest.slice(0, 199)}…` : dest,
    contexte: `${prefixe}${entete}${encadree ? ` · ${NOTE_AGENT}${encadree}` : ""}`,
    contenu: texte + pieces,
  };
}

export function memeAppel(p: OutilPropose, nom: string, a: Args): boolean {
  return p.nom === nom && canonique(p.arguments) === canonique(a);
}

/** L'id d'un brouillon cité tel quel (mot entier) dans un texte. */
export function citeBrouillon(texte: unknown, id: string): boolean {
  if (!id || typeof texte !== "string") return false;
  const esc = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^A-Za-z0-9_-])${esc}([^A-Za-z0-9_-]|$)`).test(texte);
}

export type Validation = {
  id: string;
  type: string;
  contexte: string | null;
  lien_spark: string | null;
  outil: unknown;
  valide_par: string | null;
  valide_le: string | null;
  /** Connexion qui a déposé la proposition (SQL 2026-11-27-verrou-connexions) ; absente avant. */
  grant_id?: string | null;
  /** Le serveur s'en occupe (bail dans le futur) ou l'enverra plus tard (envoisValides.ts). */
  traite_le?: string | null;
  reporte_jusqu?: string | null;
};

/** La proposition vient de cette connexion (une validation ne sert qu'à la connexion qui l'a proposée). */
export function memeConnexion(v: Validation, grantId: string | null | undefined): boolean {
  return !!grantId && !!v.grant_id && v.grant_id === grantId;
}

/**
 * Validation encore valable : faite par un compte agence connu, il y a moins de 7 jours, et par
 * le valideur de la connexion quand un fondateur en a choisi un (mcp_grants.valideur ; null =
 * tout compte agence, comme avant le 27/11).
 */
export function validationValable(v: Validation, comptesAgence: Set<string>, maintenant: number, valideur: string | null = null): boolean {
  if (!v.valide_par || !comptesAgence.has(v.valide_par) || !v.valide_le) return false;
  if (valideur && v.valide_par !== valideur) return false;
  const t = Date.parse(v.valide_le);
  return Number.isFinite(t) && t <= maintenant + 60_000 && maintenant - t <= VALIDATION_JOURS * 86_400_000;
}

/**
 * La validation d'un brouillon : la proposition « brouillon_mail » de CETTE connexion où le
 * serveur a rangé ce brouillon (et cette boîte). Un id cité dans un texte ou un lien ne compte pas.
 */
export function validationBrouillon(vs: Validation[], id: string, boite: unknown, comptesAgence: Set<string>, maintenant: number, valideur: string | null, grantId: string | null | undefined): Validation | null {
  return vs.find((v) => {
    const b = brouillonDe(v);
    return !!b && b.brouillon === id && memeBoite(b.boite, boite) && memeConnexion(v, grantId) && validationValable(v, comptesAgence, maintenant, valideur);
  }) ?? null;
}

/** La validation d'un appel d'outil : une proposition de cette connexion qui porte exactement cet appel. */
export function validationOutil(vs: Validation[], nom: string, a: Args, comptesAgence: Set<string>, maintenant: number, valideur: string | null, grantId: string | null | undefined): Validation | null {
  return vs.find((v) => {
    const p = lireOutil(v.outil);
    return !!p && p.nom !== OUTIL_BROUILLON && memeAppel(p, nom, a) && memeConnexion(v, grantId) && validationValable(v, comptesAgence, maintenant, valideur);
  }) ?? null;
}

/** Une proposition relue juste avant un envoi de la file (son statut compte en plus). */
export type PropositionRelue = Validation & { statut: string };

/**
 * Juste avant l'envoi d'un brouillon programmé par un agent : la validation tient-elle encore ?
 * null = oui ; sinon la raison. Statuts acceptés : « valide » (l'agent n'a encore rien dit) et
 * « envoye » (l'agent l'a marquée envoyée après l'avoir programmée). Remise « à valider »,
 * écartée (dans la page Agents, ou par l'agent lui même avec ecarter_proposition), envoyée à la
 * main après modification, supprimée, validée par un compte qui n'est plus de l'agence ou par un
 * autre que le valideur choisi aujourd'hui pour la connexion (`valideur`), ou qui ne cite plus ce
 * brouillon : le mail ne part pas. L'âge n'est pas revérifié ici : la file étale ses envois sur
 * plusieurs jours.
 */
export function validationTient(p: PropositionRelue | null, brouillon: string, comptesAgence: Set<string>, valideur: string | null = null): string | null {
  if (!p) return "validation introuvable dans la page Agents (proposition supprimée ?)";
  // Proposition du serveur (depuis le 28/11) : le brouillon rangé dans outil. Ligne de la file
  // programmée avant : l'id cité dans contexte (jamais le lien).
  const range = brouillonDe(p);
  const cite = range ? range.brouillon === brouillon : p.type === "brouillon_mail" && !lireOutil(p.outil) && citeBrouillon(p.contexte, brouillon);
  if (!cite) return "la proposition validée ne cite plus ce brouillon";
  if (p.statut === "ecarte") return "proposition écartée après sa validation (page Agents ou ecarter_proposition)";
  if (p.statut === "a_valider") return "validation retirée : la proposition attend de nouveau dans la page Agents";
  if (p.statut === "modifie_envoye") return "proposition déjà envoyée à la main après modification";
  if (p.statut !== "valide" && p.statut !== "envoye") return `proposition au statut « ${p.statut} »`;
  if (!p.valide_par || !p.valide_le) return "validation retirée dans la page Agents";
  if (!comptesAgence.has(p.valide_par)) return "validée par un compte qui n'est plus de l'agence";
  if (valideur && p.valide_par !== valideur) return "validée par un autre compte que le valideur choisi pour cette connexion (Paramètres › Connexions Claude)";
  return null;
}

/** La connexion qui a programmé un envoi de la file, telle qu'elle est maintenant. */
export type ConnexionFile = { agent: boolean; valideur: string | null };

/**
 * Juste avant l'envoi d'une ligne de la file : ce que dit la connexion qui l'a programmée
 * (envoi_file.grant_id), relue maintenant. `connexion` : undefined = ligne sans connexion notée
 * (programmée avant le SQL du 27/11, comme avant), null = connexion introuvable. Cochée « agent
 * autonome » après la programmation : une ligne sans validation ne part pas (la case vaut aussi
 * pour ce qui était déjà dans la file). Le valideur se vérifie avec la validation (validationTient).
 * Renvoie la raison de ne pas envoyer, ou null.
 */
export function raisonConnexionFile(valideLe: string | null | undefined, connexion: ConnexionFile | null | undefined): string | null {
  if (connexion === undefined) return null;
  if (connexion === null) return "connexion du connecteur introuvable (compte supprimé ?) : rien n'est parti";
  if (!valideLe && connexion.agent) return "connexion passée en agent autonome après la programmation : à faire valider dans la page Agents, puis à programmer de nouveau";
  return null;
}

/**
 * Le brouillon d'aujourd'hui n'est plus celui que la page Agents a montré : empreinte différente.
 * `validee` absente (proposition d'avant le 28/11, file seulement) : pas de comparaison.
 */
export function empreinteChangee(validee: string | null | undefined, actuelle: string): boolean {
  return !!validee && validee !== actuelle;
}

/** Le brouillon a changé après la validation (date du message Gmail plus récente). */
export function modifieApres(dateBrouillon: number, valideLe: string): boolean {
  const v = Date.parse(valideLe);
  if (!Number.isFinite(dateBrouillon) || dateBrouillon <= 0 || !Number.isFinite(v)) return true;
  return dateBrouillon > v;
}

const ENTETE = "Verrou agent : rien n'est parti, rien n'a été fait.";

export function refusInterdit(nom: string, raison: string): string {
  return `${ENTETE} ${nom} : ${raison}.`;
}

/** Ligne ajoutée aux refus quand la connexion a un valideur (seule sa validation compte). */
/** Ajouté à chaque refus : l'agent réessayait le même envoi bloqué (3 fois le même brouillon, 30/11). */
export const NE_PAS_REESSAYER =
  "Ne réessaie pas cet appel avant la validation : il sera refusé de la même façon. Une seule proposition suffit : regarde a_valider avant d'en déposer une autre, puis passe à la suite.";

export function noteValideur(nom: string | null | undefined): string | null {
  return nom ? `Pour cette connexion, seule une validation de ${nom} compte.` : null;
}

/**
 * Les refus nomment qui valide : le valideur choisi pour la connexion (`valideur`, son nom
 * affiché), sinon « un fondateur ». Jamais « Marc » en dur : l'agent demanderait la validation
 * à quelqu'un dont elle ne compterait pas.
 */
export function refusBrouillons(nom: string, manquants: { id: string; pourquoi: string }[], valideur: string | null = null): string {
  const choisi = valideur?.trim() || null;
  const qui = choisi ?? "un fondateur";
  const note = noteValideur(choisi);
  return [
    `${ENTETE} ${nom} demande que chaque brouillon soit validé dans l'app, par ${qui}.`,
    ...manquants.map((m) => `- ${m.id} : ${m.pourquoi}`),
    `Pour chacun : proposer_action (type brouillon_mail, un seul brouillon par proposition : paramètres brouillon et boite, ou « brouillon <id> · boîte <boîte> » dans contexte ; le serveur lit lui même le brouillon et le montre tel quel), ${qui} le valide dans la page Agents ou dans le groupe TTP Validation, et l'app l'envoie elle même dans la minute : ne le renvoie pas. Seule la prospection te revient, avec programmer_envoi, une fois validée.`,
    NE_PAS_REESSAYER,
    ...(note ? [note] : []),
  ].join("\n");
}

export function refusOutil(nom: string, a: Args, valideur: string | null = null): string {
  const choisi = valideur?.trim() || null;
  const qui = choisi ?? "un fondateur";
  const note = noteValideur(choisi);
  return [
    `${ENTETE} ${nom} demande une validation dans l'app pour cet appel précis, par ${qui}.`,
    `Dépose-le avec proposer_action : type « alerte », outil = { "nom": "${nom}", "arguments": ${canonique(a)} }, et en contenu pourquoi (avec la preuve).`,
    `Quand ${qui} l'a validé dans la page Agents ou dans le groupe TTP Validation, l'app fait l'appel elle même dans la minute et te donne le résultat (nouvelle « action faite ») : ne rappelle pas l'outil.`,
    NE_PAS_REESSAYER,
    ...(note ? [note] : []),
  ].join("\n");
}

/** Le texte que Marc lit dans la page Agents : l'appel exact, écrit par le serveur (jamais par l'agent). */
export function texteOutil(p: OutilPropose, titre: string, note: string): string {
  const lignes = Object.keys(p.arguments).sort().map((k) => {
    const v = p.arguments[k];
    // Une valeur sur plusieurs lignes ne peut pas imiter une autre ligne de la liste.
    return `- ${k} : ${typeof v === "string" ? v.replace(/[\r\n]+/g, " ⏎ ") : canonique(v)}`;
  });
  return [`Action demandée : ${titre} (${p.nom})`, ...(lignes.length ? lignes : ["- (sans paramètre)"]), ...(note ? ["", `Pourquoi : ${note}`] : [])].join("\n");
}

/**
 * Un appel proposé par un agent (proposer_action avec `outil`) : un outil à valider, des
 * paramètres de cet outil seulement (une clé inventée pourrait tromper la lecture de Marc).
 * Renvoie la raison d'un refus, ou null.
 */
export function problemeOutilPropose(p: OutilPropose | null, proprietes: string[] | null): string | null {
  if (!p) return "outil illisible : { \"nom\": \"…\", \"arguments\": { … } }";
  if (!(OUTILS_A_VALIDER as readonly string[]).includes(p.nom)) {
    return `« ${p.nom} » ne se valide pas ainsi (outils : ${OUTILS_A_VALIDER.join(", ")} ; un mail passe par un brouillon validé)`;
  }
  if (!proprietes) return `outil ${p.nom} introuvable`;
  const inconnues = Object.keys(p.arguments).filter((k) => !proprietes.includes(k));
  if (inconnues.length) return `paramètres inconnus de ${p.nom} : ${inconnues.join(", ")}`;
  if (canonique(p.arguments).length > 4000) return "paramètres trop longs (4 000 caractères au plus)";
  return null;
}
