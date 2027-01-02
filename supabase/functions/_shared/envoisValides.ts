// ============================================================================
// _shared/envoisValides.ts : ce que Marc valide se fait tout seul, par le serveur (demande de Marc,
// 1er janvier 2027 : « ça me propose d'envoyer les 26 mails d'un coup, que ça le fasse vraiment »).
// ----------------------------------------------------------------------------
// Avant, « Confirmer » et « Tout envoyer » posaient seulement la validation : l'envoi, ou l'action,
// attendait Alfred, sur l'iMac. Relevé du 30 décembre 2026 : 21 mails validés partis plus d'une
// demi-heure après, certains presque cinq heures, parce que l'iMac était bloqué.
// Maintenant le serveur le fait lui même (ttp-mcp/envoisValides.ts) :
//   1. 20 secondes après le toucher, le temps d'« Annuler » (GRACE_MS) ;
//   2. un passage chaque minute reprend ce qui reste (page Agents de l'app, panne, coupure) ;
//   3. Alfred ne reprend la main que si rien n'est fait après 5 minutes (SECOURS_MS).
// Jamais deux fois. Un mail : le serveur prend la ligne pour 5 minutes avant d'envoyer (`traite_le`
// dans le futur, BAIL_MS) ; un autre passage, Alfred et « Annuler » la voient prise et n'y touchent
// pas. Une action : la validation est consommée avant l'outil (ttp-mcp/verrou.ts), comme avant.
// « Envoyer demain 9 h » range l'heure dans `reporte_jusqu` : rien ne part avant.
// Les mails de prospection restent à Alfred (file étalée aux heures de bureau, programmer_envoi).
// Règles PURES, testées par envoisValides.test.ts.
// ============================================================================

import { brouillonDe, lireOutil, OUTIL_BROUILLON, VALIDATION_JOURS } from "./verrouAgent.ts";
import { jourFerie } from "./joursFeries.ts";
import { instantParis, paris } from "./rdv.ts";

/** Le temps laissé à « Annuler » avant que ça parte. */
export const GRACE_MS = 20_000;
/** Un envoi en cours garde la ligne 5 minutes ; au delà (fonction coupée), un autre passage la reprend. */
export const BAIL_MS = 5 * 60_000;
/** Toujours rien après 5 minutes : Alfred reçoit la validation et s'en charge, comme avant. */
export const SECOURS_MS = 5 * 60_000;
/** Après 10 minutes d'échecs (boîte coupée, Gmail en panne), un essai toutes les 5 minutes suffit. */
const PRESSE_MS = 10 * 60_000;

export type MailValide = {
  id: string;
  type: string;
  statut: string;
  contexte?: string | null;
  outil?: unknown;
  valide_par?: string | null;
  valide_le?: string | null;
  traite_le?: string | null;
  reporte_jusqu?: string | null;
  grant_id?: string | null;
};

const ms = (v: string | null | undefined) => {
  const t = Date.parse(String(v ?? ""));
  return Number.isFinite(t) ? t : 0;
};

/** Un mail de prospection : il part par la file étalée d'Alfred, jamais d'un bloc. */
export const estProspection = (contexte: unknown) => /^Prospection\s*·/i.test(String(contexte ?? ""));

export const estMail = (a: Pick<MailValide, "type">) => a.type === "brouillon_mail";

/**
 * Ce que le serveur fait lui même une fois validé : un brouillon relevé par lui (pas de la
 * prospection), ou l'appel d'outil exact que la carte a montré. Un message à copier (WhatsApp, DM)
 * n'a pas d'outil : il reste à la main.
 */
export function parLeServeur(a: Pick<MailValide, "type" | "contexte" | "outil" | "grant_id">): boolean {
  if (!a.grant_id) return false;
  if (estMail(a)) return !estProspection(a.contexte) && !!brouillonDe({ type: a.type, outil: a.outil });
  const p = lireOutil(a.outil);
  return !!p && p.nom !== OUTIL_BROUILLON;
}

/** L'heure choisie par Marc (« Envoyer demain 9 h ») n'est pas encore venue. */
export const programmePlusTard = (a: Pick<MailValide, "reporte_jusqu">, maintenant: number) => ms(a.reporte_jusqu) > maintenant;

/** Gmail n'a pas répondu à un envoi : la ligne en garde la trace (61 secondes après la validation), sans être « en cours ». */
const TRACE_MS = 61_000;
export const traceEssai = (a: Pick<MailValide, "valide_le">, maintenant: number) => new Date(Math.max(maintenant, ms(a.valide_le) + TRACE_MS)).toISOString();

/** Un passage est en train de l'envoyer (la ligne est prise pour 5 minutes). 5 secondes de marge : l'horloge d'un téléphone. */
export const enCours = (a: Pick<MailValide, "traite_le" | "valide_le">, maintenant: number) => ms(a.traite_le) > maintenant + 5_000 && ms(a.traite_le) !== ms(a.valide_le) + TRACE_MS;

/** Un envoi a déjà été tenté (la ligne a été prise après la validation) : un brouillon disparu depuis est un mail parti. */
export const dejaTente = (a: Pick<MailValide, "traite_le" | "valide_le">) => ms(a.traite_le) - ms(a.valide_le) > 60_000;

/** Remis à plus tard par Marc, et son heure n'est pas venue : « Tout envoyer » ne le prend pas. */
export const misDeCote = (a: { statut?: string | null; reporte_jusqu?: string | null }, maintenant: number) => a.statut === "reporte" && (!ms(a.reporte_jusqu) || programmePlusTard(a, maintenant));

/** Pourquoi ça ne part pas à cet instant, ou null : ça part. */
export function pourquoiAttendre(a: MailValide, maintenant: number): "autre" | "pas_valide" | "perimee" | "programme" | "delai" | "en_cours" | "espace" | null {
  if (!parLeServeur(a)) return "autre";
  if (a.statut !== "valide" || !a.valide_par || !a.valide_le) return "pas_valide";
  const valide = ms(a.valide_le);
  if (!valide || maintenant - valide > VALIDATION_JOURS * 86_400_000) return "perimee";
  if (programmePlusTard(a, maintenant)) return "programme";
  if (maintenant - valide < GRACE_MS) return "delai";
  if (enCours(a, maintenant)) return "en_cours";
  const depuis = Math.max(valide, ms(a.reporte_jusqu));
  return maintenant - depuis > PRESSE_MS && Math.floor(maintenant / 60_000) % 5 !== 0 ? "espace" : null;
}

// ── Ce qu'Alfred apprend d'une validation (alfred-pont) ─────────────────────────────────────

/** L'id de la proposition dans une nouvelle « validé » (« … [action <id>] », posée par la base). */
export const actionDeLaNouvelle = (detail: unknown) => /\[action ([0-9a-f-]{36})\]/i.exec(String(detail ?? ""))?.[1]?.toLowerCase() ?? null;

export type SortNouvelle = "donner" | "garder" | "parti" | "jeter";

/**
 * Une nouvelle « validé » de ce que le serveur fait : gardée tant qu'il s'en occupe, jetée si Marc a
 * annulé, et donnée telle quelle si rien n'est fait après 5 minutes (Alfred prend le relais). Un mail
 * parti devient « mail parti » ; une action faite est jetée, le serveur a déjà écrit à Alfred son
 * résultat (« action_faite »). Toute autre validation est donnée tout de suite.
 */
export function sortDeLaNouvelle(a: MailValide | null | undefined, maintenant: number): SortNouvelle {
  if (!a || !parLeServeur(a)) return "donner";
  if (a.statut === "envoye") return estMail(a) ? "parti" : "jeter";
  if (a.statut !== "valide") return "jeter";
  const depuis = Math.max(ms(a.valide_le), ms(a.reporte_jusqu));
  return maintenant - depuis < SECOURS_MS ? "garder" : "donner";
}

/** Les actions qui n'appellent aucune suite : Alfred l'apprend à son prochain passage, sans se réveiller pour ça. */
const SANS_SUITE = ["noter_lecon", "memoire_createur", "maj_chiffres_mediakit", "noter_reversement", "noter_droits", "ne_plus_contacter", "fusionner_contacts", "completer_fiche", "modifier_element", "supprimer_element", "reglages_app", "ajouter_modele", "inviter_rdv", "prevenir_createur"];
export const sansSuite = (outil: string) => SANS_SUITE.includes(outil);

type Nouvelle = { id: unknown; type?: unknown; detail?: unknown };
/**
 * Les nouvelles remises à l'iMac à ce pouls (`donner`), et celles marquées livrées (`livres`) : ce que le
 * serveur est en train de faire attend le pouls suivant. 50 au plus à la fois.
 */
export function nouvellesALivrer<E extends Nouvelle>(liste: E[], actions: Map<string, MailValide>, maintenant: number): { donner: E[]; livres: unknown[] } {
  const donner: E[] = [];
  const livres: unknown[] = [];
  for (const e of liste) {
    if (donner.length >= 50) break;
    const id = e.type === "valide_dans_app" ? actionDeLaNouvelle(e.detail) : null;
    const sort = id ? sortDeLaNouvelle(actions.get(id), maintenant) : "donner";
    if (sort === "garder") continue;
    livres.push(e.id);
    // Un mail parti : lu au prochain passage (la tâche à cocher, la relance à prévoir), sans réveiller Alfred.
    if (sort !== "jeter") donner.push(sort === "parti" ? { ...e, type: "mail_envoye", silencieux: true } : e);
  }
  return { donner, livres };
}

// ── Un échec, rangé ─────────────────────────────────────────────────────────────────────────

export type Echec =
  | { etat: "change" } // le brouillon n'est plus celui que Marc a lu
  | { etat: "absent" } // il n'est plus dans Gmail
  | { etat: "depasse"; qui: string; nous: boolean } // quelqu'un a écrit dans le fil depuis la carte
  | { etat: "refuse"; raison: string } // il ne partira pas comme ça
  | { etat: "accord" } // validé par Gianni : il manque le « oui » de Marc (connexionsClaude.ts, attendMarc)
  /** Gmail ne répond pas : le passage suivant recommence. `tente` : l'envoi a été demandé et sa réponse s'est perdue (faux : le brouillon est toujours là). */
  | { etat: "reessai"; raison: string; tente?: boolean };

/** Ce que veut dire l'erreur d'un envoi, en clair. Dans le doute : on recommence, jamais deux envois (le brouillon parti n'existe plus). */
export function lireEchec(message: string): Echec {
  const m = String(message ?? "");
  const propre = (s: string) => s.replace(/^Rien n'est envoyé : /, "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (m === "draft_changed") return { etat: "change" };
  if (/gmail_404/.test(m)) return { etat: "absent" };
  if (m.startsWith("kit_refuse: ")) return { etat: "refuse", raison: propre(m.slice(12)) };
  if (m === "not_claude") return { etat: "refuse", raison: "ce brouillon n'a pas été préparé par Alfred" };
  if (/gmail_400/.test(m)) return { etat: "refuse", raison: "Gmail refuse l'adresse ou le contenu du mail" };
  if (/gmail_413/.test(m)) return { etat: "refuse", raison: "pièces jointes trop lourdes pour Gmail" };
  // La base de l'app, pas Gmail (oauth.ts, verrou.ts) : rien n'a été tenté.
  if (/^(?:connexion illisible|comptes illisibles)/.test(m)) return { etat: "reessai", raison: "l'app ne répond pas" };
  if (/not_connected|invalid_grant/.test(m)) return { etat: "reessai", raison: "la boîte mail n'est plus connectée à l'app" };
  if (/gmail_403|insufficient/i.test(m)) return { etat: "reessai", raison: "Gmail refuse l'envoi depuis cette boîte" };
  return { etat: "reessai", raison: "Gmail ne répond pas" };
}

const PAS_PARTI = "Pas parti : ";

/** Le contexte d'un mail validé qui ne partira pas : la raison en tête, l'en-tête d'origine derrière. */
export const contextePasParti = (contexte: string | null | undefined, raison: string) =>
  `${PAS_PARTI}${raison.replace(/\s+/g, " ").replace(/·/g, ",").trim().slice(0, 200)} · ${String(contexte ?? "").replace(/^Pas parti : [^·]* · /, "")}`;

/** La raison rangée par contextePasParti, ou null. */
export const raisonPasParti = (contexte: unknown) => /^Pas parti : ([^·]*?) ·/.exec(String(contexte ?? ""))?.[1]?.trim() ?? null;

/** La même demande pour une action : l'outil a répondu une erreur. */
export function demandeRefaire(a: { id: string; cible?: string | null }, nom: string, raison: string): { texte: string; contexte: string } {
  return {
    texte: `Marc a validé l'action ${nom}${a.cible ? ` (${String(a.cible).slice(0, 120)})` : ""}, mais l'app a répondu : ${raison}. Règle le problème toi même, puis repropose l'action corrigée avec proposer_action. Si tu ne peux pas, dis à Marc pourquoi en une ligne. Le groupe lui a déjà dit que ce n'est pas fait : ne le répète pas.`,
    contexte: `Action du serveur refusée, proposition ${a.id} (écartée par le serveur, pas par Marc).`,
  };
}

/** La demande qu'Alfred reçoit quand un mail validé n'est pas parti : il corrige et repropose, Marc n'a rien à faire. */
export function demandeCorriger(a: { id: string; cible?: string | null }, raison: string, brouillon: string, boite: string): { texte: string; contexte: string } {
  return {
    texte: `Marc a validé le mail ${String(a.cible ?? "").slice(0, 120)}, mais il n'est pas parti : ${raison}. Règle le problème toi même (boite ${boite}, brouillon ${brouillon}), puis repropose le mail avec proposer_action. Si tu ne peux pas, dis à Marc pourquoi en une ligne. Le groupe lui a déjà dit qu'il n'est pas parti : ne le répète pas.`,
    contexte: `Envoi du serveur refusé, proposition ${a.id} (écartée par le serveur, pas par Marc).`,
  };
}

/** Ce que Gianni a validé dans l'app et qui attend le « oui » de Marc : une seule ligne dans le groupe, les cartes y sont déjà. */
export const texteAccord = (qui: string, noms: string[]) => `${qui} est d'accord : ${noms.length > 3 ? `${noms.length} envois` : noms.join(", ")}. Il manque ton oui.`;

/** Ce que le groupe affiche quand le fil a avancé depuis la carte. */
export const raisonDepasse = (qui: string, nous: boolean) => (nous ? "une réponse est déjà partie dans ce fil" : `${qui} a écrit entre temps`);

/** Le fil a avancé depuis la carte : la réponse préparée tomberait à côté, Alfred la refait. */
export function demandeActualiser(a: { id: string; cible?: string | null }, qui: string, nous: boolean, brouillon: string, boite: string): { texte: string; contexte: string } {
  return {
    texte: `Marc a validé le mail ${String(a.cible ?? "").slice(0, 120)}, mais ${nous ? "une réponse de l'équipe est déjà partie dans ce fil" : `${qui} a écrit dans ce fil`} depuis sa carte : il n'est pas parti (boite ${boite}, brouillon ${brouillon}). Relis le fil avec lire_mail. ${nous ? "S'il n'apporte plus rien, supprime le brouillon et n'en parle pas ; sinon, refais le" : "Refais la réponse pour qu'elle réponde à ce dernier message"} et repropose avec proposer_action, sans rien écrire à Marc : le groupe lui a déjà dit pourquoi.`,
    contexte: `Fil avancé depuis la carte, proposition ${a.id} (écartée par le serveur, pas par Marc).`,
  };
}

// ── « Envoyer demain 9 h », ou lundi ────────────────────────────────────────────────────────

const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const jourSuivant = (jour: string, n: number) => new Date(Date.parse(`${jour}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Le prochain matin où un mail pro se lit : demain 9 h, ou le premier jour ouvré (week-end et jours
 * fériés sautés). Un vendredi soir, le bouton dit « lundi 9 h », pas « demain ».
 */
export function prochainMatin(maintenant = new Date()): { iso: string; quand: string } {
  const auj = paris(maintenant).jour;
  let n = 1;
  while (n < 10) {
    const j = jourSuivant(auj, n);
    const semaine = new Date(`${j}T12:00:00Z`).getUTCDay() || 7;
    if (semaine <= 5 && !jourFerie(j)) break;
    n++;
  }
  const jour = jourSuivant(auj, n);
  const nom = JOURS[(new Date(`${jour}T12:00:00Z`).getUTCDay() || 7) - 1];
  return { iso: new Date(instantParis(jour, "09:00")).toISOString(), quand: n === 1 ? "demain" : nom };
}

/** « demain à 9 h », « lundi à 9 h » ou « le 5 janvier à 9 h » : quand part un mail programmé. */
export function quandPart(iso: string | null | undefined, maintenant = new Date()): string {
  const t = ms(iso);
  if (!t) return "";
  const p = paris(new Date(t));
  const ecart = Math.round((Date.parse(`${p.jour}T12:00:00Z`) - Date.parse(`${paris(maintenant).jour}T12:00:00Z`)) / 86_400_000);
  const [h, m] = p.heure.split(":");
  const heure = `${Number(h)} h${m === "00" ? "" : ` ${m}`}`;
  const jour = ecart <= 0 ? "aujourd'hui" : ecart === 1 ? "demain" : ecart < 7 ? JOURS[p.semaine - 1] : `le ${new Date(t).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long" })}`;
  return `${jour} à ${heure}`;
}
