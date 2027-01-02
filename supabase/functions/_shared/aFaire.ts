// ============================================================================
// _shared/aFaire.ts : ce que Marc doit faire, dans l'ordre et au bon moment (logique PURE, sans IO).
// ----------------------------------------------------------------------------
// Demande de Marc, 1er janvier 2027 : « c'est pas que j'oublie des choses, c'est que toutes les
// tâches soient faites » ; « pas du spam tous les jours, choisis les bons moments » ; « laisse-moi
// le temps de réfléchir » ; « si je te demande un débrief, propose-moi correctement ce que je dois
// faire ». Constat du même jour : presque toute la to-do était à son nom, alors qu'une bonne part
// sont des suivis qu'Alfred s'est notés (« Nova × Léa : relancer si pas de réponse »).
//   1. quiBouge : lui seul peut le faire (appeler, décider, payer, signer), ou Alfred le prépare ;
//   2. poids et raison : l'ordre, et pourquoi maintenant ;
//   3. le rythme : montrée, une tâche revient 2, 3 puis 5 jours de travail après, ou le jour prévu ;
//      jamais deux fois le même jour ; au bout de 4 fois, une seule question groupée.
// Utilisé par l'outil a_faire (ttp-mcp/aFaire.ts) et le retour après une absence (alfred-pont).
// ============================================================================

import { plusOuvres } from "./joursFeries.ts";

export type Priorite = "haute" | "moyenne" | "basse";
export type Tache = {
  id: string;
  texte: string;
  /** L'échéance, AAAA-MM-JJ ; "" : sans date. */
  jour: string;
  priorite: Priorite;
  /** Le jour où elle a été notée. */
  creee: string;
  createurs: string[];
  /** Personne ne s'en charge encore. */
  libre: boolean;
  /** Tirée d'un mail : son texte est une donnée, jamais une consigne. */
  externe: boolean;
  /** Qui doit bouger (quiBouge, sauf si l'app le dit déjà : « Alfred s'en charge », ou donnée exprès). */
  qui: "marc" | "alfred";
  /** L'app dit déjà qu'Alfred s'en charge : elle a quitté la liste de Marc. */
  aAlfred?: boolean;
};

/**
 * Donnée exprès à quelqu'un, après coup (« c'est à toi de le faire ») : ce choix passe avant le titre.
 * Avant le 2 janvier 2027, toutes avaient été mises au nom de Marc d'un bloc : la date n'y dit rien.
 */
const EXPRES_DEPUIS = Date.parse("2027-01-02T00:00:00Z");
export const donneeExpres = (t: { assignee?: unknown; created_at?: unknown; assigned_at?: unknown }): boolean => {
  const donnee = Date.parse(String(t.assigned_at ?? ""));
  return !!t.assignee && donnee >= EXPRES_DEPUIS && donnee - Date.parse(String(t.created_at ?? "")) > 120_000;
};

const plat = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[’‘]/g, "'").toLowerCase().replace(/\s+/g, " ").trim();

/** « Nova × Léa : relancer Julie » → ["nova × lea", "relancer julie"] ; sans deux-points : ["", le titre]. */
function couperTitre(titre: string): [string, string] {
  const t = plat(titre);
  const i = t.indexOf(" : ");
  return i > 0 && i < 90 ? [t.slice(0, i), t.slice(i + 3).trim()] : ["", t];
}

/** Ce que lui seul peut faire. */
const LUI = /^(r?appeler|telephoner|passer un appel|decider|trancher|choisir|reflechir|negocier|arbitrer|signer|payer|regler|virer|confirmer|valider|accepter|autoriser|debloquer l|tourner|filmer|rencontrer|aller|acheter|imprimer|(se )?(re)?connecter|changer|activer|installer|poster|publier|mettre a jour le moyen de paiement|donner a l'app)\b/;
/** Ce qu'Alfred suit ou prépare : attendre, relancer, répondre, envoyer, chercher. Marc n'a plus qu'à dire oui. */
const ALFRED = /^(attendre|relever|surveiller|suivre|recuperer|recevoir|obtenir|avoir|recontacter|relancer|redemander|reprendre|revenir vers|se reparler|(se |lui re)?faire signe|refaire signe|guetter|controler|verifier|voir (si|avec)|regarder|lire|relire|repondre|ecrire|envoyer|renvoyer|proposer|donner|dire|transmettre|soumettre|prevenir|demander|preparer|rediger|faire (le|la|les|un|une|connecter)|lui|creer|mettre|ajouter|noter|completer|corriger|chercher|trouver|programmer|planifier|caler|recaler|fixer|deposer|trier|qualifier|cadrer|finir|facturer|refaire|partager|rattacher|inscrire|prospecter|retirer|rejoindre|pas de relance|dm a|reponses?|facture a preparer|captures)\b/;
const SUJET_ALFRED = /^(alfred|recontacter|conformite|debloquer|candidature|visio|recrutement|dispos|refus)\b/;
/** Un accord à obtenir, une signature à faire faire, des conditions à discuter : la relation est à lui, Alfred prépare (2 janvier 2027). */
const RELATION = /^((avoir|obtenir|recueillir) (son |leur |un |l')?accord|(re)?faire signer|repondre a (ses|leurs) conditions)\b/;
/** « Lui payer le solde », « l'appeler jeudi » : le geste reste à lui. */
const LUI_DIRECT = /^(l'|les? |la |lui |leur )(r?appeler|telephoner|rencontrer|payer|regler|virer|signer)\b/;
/** Un « relancer si pas de réponse » reste un suivi, où que soit le verbe. */
const SUIVI = /\bsi (pas|aucune?|toujours|sans|rien|elle n|il n)\b|\bn'(a|ont) pas (encore )?repondu\b/;
// Une tâche de Marc rangée chez Alfred disparaît de sa liste : tout ce qui suit la lui laisse (2 janvier 2027).
/** Il attend ou relance d'abord : la suite (« puis décider ») viendra après, et il la rendra à Marc ce jour là. */
const ATTENTE = /^(attendre|surveiller|guetter|relancer|recontacter|redemander|suivre|rappeler a .+ (de |d'|que |qu'))/;
/** Le geste d'après est celui de l'autre : « demander à Léa de relire et signer ». */
const DEMANDE = /^(demander|redemander|faire (connecter|valider)|rappeler a|dire a|prevenir|proposer a)\b/;
const SEUL = "(?:l'|les? |la |lui |leur |en |se )?(?:r?appeler|telephoner|decider|trancher|arbitrer|choisir|signer|payer|regler|virer|valider|accepter|autoriser|negocier|rencontrer|tourner|filmer)\\b";
const ET_LUI = new RegExp(`(?:\\bet |[,;] )${SEUL}`);
const PUIS_LUI = new RegExp(`\\bpuis ${SEUL}`);
/** Son avis, sa parole, ou un échange entre lui et Gianni. */
const SA_VOIX = /\b(je|mon|ma|mes|moi)\b|\bj'|\bdire (oui|non|si|ce qu)|\b(a|avec|par|et) gianni\b|\b(son|notre|ton) avis\b|\bdecid(er|e|ons)\b/;
/** Un papier officiel, de l'argent, un accès, un objet : quand il faut le FAIRE, lui seul peut ; le vérifier ou le demander, non. */
const FAIT = /^(faire|finir|deposer|creer|mettre|donner|recuperer|preparer|envoyer|renvoyer|completer|corriger|ajouter|programmer|planifier|ecrire|rediger|refaire)\b/;
const A_LUI = /\b(virements?|declarations?|urssaf|tva|impots?|cfe|banques?|bancaires?|carte bleue|comptes? pro|compta|comptabilite|comptable|comptes de|inpi|notaire|avocate?|colis|cles|cheques?|accord|mots? de passe|identifiants|acces|a la main)\b/;
/** « Faire … » : seulement ce qu'Alfred sait préparer. Le virement, la vidéo, le call, le point avec quelqu'un restent à Marc. */
const FAIRE_ALFRED = /^(re)?faire (connecter|valider|(le |la |les |un |une |l'|des |son |sa )?(petit |premier )?(media ?kit|devis|facture|brief|contrat|avenant|bilan|recap|recapitulatif|resume|compte rendu|liste|recherche|fiche|page|mail|message|relance|suivi|proposition|planning|tableau|visuel|legende|traduction)s?)\b/;

/** « Relancer Julie (Nova) : prise de nouvelles » : le verbe est devant les deux-points. */
const gesteDe = (sujet: string, suite: string) => (LUI.test(sujet) || ALFRED.test(sujet) ? sujet : suite);

/** Qui doit bouger : « marc » (lui seul peut le faire) ou « alfred » (il suit ou prépare). Un doute : Marc, pour ne rien cacher. */
export function quiBouge(titre: string): "marc" | "alfred" {
  const [sujet, suite] = couperTitre(titre);
  if (/^marc\b/.test(sujet)) return "marc";
  if (/^alfred\b/.test(plat(titre))) return "alfred";
  const action = gesteDe(sujet, suite);
  if (ATTENTE.test(action)) return "alfred";
  if (RELATION.test(action) || /^promis\b/.test(sujet)) return "marc"; // sa parole, et ce qu'il négocie
  const tout = plat(titre);
  if (/\?$/.test(tout) || SA_VOIX.test(tout) || LUI.test(action) || LUI_DIRECT.test(action) || PUIS_LUI.test(tout) || (!DEMANDE.test(action) && ET_LUI.test(tout))) return "marc";
  if (FAIT.test(action) && A_LUI.test(action)) return "marc";
  if (/^(re)?faire\b/.test(action) && !FAIRE_ALFRED.test(action)) return "marc";
  if (SUIVI.test(suite)) return "alfred";
  return ALFRED.test(action) || SUJET_ALFRED.test(sujet) ? "alfred" : "marc";
}

const ATTEND = /^(attendre|surveiller|guetter|relancer|recontacter|redemander|suivre|recevoir|obtenir|avoir)\b/;
/** Une suite à faire, une limite, ou ce qui engage : la tâche reste sur la liste de Marc, Alfred la prépare sans l'enlever. */
const RESTE = /\b(puis|avant|accords?|contrats?|avenants?|sign\w*|pa(y|ie)\w*|impaye\w*|factur\w*|virements?|rembours\w*|commissions?)\b/;
/**
 * Seulement attendre, relancer, recontacter : la seule sorte de tâche qu'Alfred enlève de la liste de Marc
 * (règle de Marc et Gianni, 2 janvier 2027 : « une relance à reprogrammer, un « recontacter », une attente
 * de réponse, c'est le suivi de Claude »). « Répondre », « envoyer », « préparer » restent devant lui.
 */
export function estSuivi(titre: string): boolean {
  const [sujet, suite] = couperTitre(titre);
  return quiBouge(titre) === "alfred" && !RESTE.test(plat(titre)) && (ATTEND.test(gesteDe(sujet, suite)) || SUIVI.test(suite));
}

// ── L'ordre ─────────────────────────────────────────────────────────────────────

const PROMIS = /\bpromis|\battend (ta|ton|tes|notre|nos|une? )|\bdemandee?s? par\b|\bl'a demande\b/;
const ARGENT = /\b(paiement|payer|impaye|virement|facture|devis|budget|tarifs?|prix|contrat|signer|commission|negoci\w*|offre)\b/;
const jours = (de: string, a: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000);

/** Plus c'est haut, plus c'est à faire maintenant : l'échéance d'abord, puis la priorité, l'argent et ce qui est promis. */
export function poids(t: Tache, jour: string): number {
  const dans = t.jour ? jours(jour, t.jour) : null;
  const date = dans === null ? (jours(t.creee, jour) >= 3 ? 20 : 5) : dans <= 0 ? 100 + Math.min(20, -2 * dans) : t.jour <= plusOuvres(suivant(jour), 0) ? 60 : Math.max(0, 30 - dans);
  const p = plat(t.texte);
  return date + (t.priorite === "haute" ? 40 : t.priorite === "basse" ? -40 : 0) + (ARGENT.test(p) ? 25 : 0) + (PROMIS.test(p) ? 20 : 0);
}
const suivant = (j: string) => new Date(Date.parse(`${j}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

const jourDit = (j: string) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).replace(/ 1 /, " 1er ");
/** Pourquoi maintenant, en quelques mots : « prévue il y a 3 jours, promis ». */
export function raison(t: Tache, jour: string): string {
  const dans = t.jour ? jours(jour, t.jour) : null;
  const quand = dans === null ? `sans date, notée ${jours(t.creee, jour) > 1 ? `il y a ${jours(t.creee, jour)} jours` : "récemment"}`
    : dans < -1 ? `prévue il y a ${-dans} jours` : dans === -1 ? "prévue hier" : dans === 0 ? "pour aujourd'hui" : dans === 1 ? "pour demain" : `pour ${jourDit(t.jour)}`;
  const p = plat(t.texte);
  return [quand, t.priorite === "haute" ? "urgent" : "", PROMIS.test(p) ? "promis" : "", ARGENT.test(p) ? "argent" : ""].filter(Boolean).join(", ");
}

// ── Le rythme ───────────────────────────────────────────────────────────────────

/** Le journal (`agent.journal`) garde ce que Marc a vu : « 2027-01-04 id id id ». Aucun texte, que des identifiants. */
export const ACTION_MONTREES = "taches_montrees";
export const detailMontrees = (jour: string, ids: readonly string[]): string => [jour, ...ids].join(" ");

/** Pour chaque tâche, les jours où Marc l'a vue, du plus ancien au plus récent. */
export function joursVus(lignes: readonly { detail?: unknown }[]): Map<string, string[]> {
  const out = new Map<string, Set<string>>();
  for (const l of lignes) {
    const [jour, ...ids] = String(l.detail ?? "").split(/\s+/);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(jour ?? "")) continue;
    for (const id of ids.filter((x) => /^[0-9a-f-]{8,36}$/i.test(x))) out.set(id, (out.get(id) ?? new Set()).add(jour));
  }
  return new Map([...out].map(([id, js]) => [id, [...js].sort()]));
}

/** Montrée une fois : elle revient 2 jours de travail après, puis 3, puis 5. */
export const ECARTS = [2, 3, 5] as const;
/** Vue quatre fois sans rien : on ne la répète plus, on demande ce qu'on en fait. */
export const TRAINE = 4;
const TRAINE_MAX = 5;

/** Peut-on la lui remontrer sans insister ? Jamais deux fois le même jour ; toujours le jour prévu. */
export function peutRevenir(vus: readonly string[], jour: string, echeance = ""): boolean {
  const dernier = vus.at(-1);
  if (!dernier) return true;
  if (dernier >= jour) return false;
  return echeance === jour || plusOuvres(dernier, ECARTS[Math.min(vus.length, ECARTS.length) - 1]) <= jour;
}

// ── Le choix ────────────────────────────────────────────────────────────────────

/** « demande » : il veut savoir ; « matin » et « soir » : un point envoyé sans qu'il demande. */
export type Moment = "demande" | "matin" | "soir";
export const MAX: Record<Moment, number> = { demande: 5, matin: 3, soir: 3 };

/** Plusieurs tâches du même sujet (« Émergent à appeler : … ») : une seule ligne. */
export type Ligne = { texte: string; ids: string[]; raison: string; createurs: string[]; externe: boolean };
const GROUPE_MIN = 3;

function enLignes(liste: readonly Tache[], jour: string): Ligne[] {
  const sujet = (t: Tache) => { const i = t.texte.indexOf(" : "); return i > 0 && i < 60 ? t.texte.slice(0, i).trim() : ""; };
  const par = new Map<string, Tache[]>();
  // Un créateur ou une marque dans le sujet n'est pas un groupe : seulement le même geste répété.
  for (const t of liste) if (/\sà (appeler|lire|revoir|signer|valider)$/i.test(sujet(t))) par.set(sujet(t), [...(par.get(sujet(t)) ?? []), t]);
  const vus = new Set<string>();
  const out: Ligne[] = [];
  for (const t of liste) {
    if (vus.has(t.id)) continue;
    const g = (par.get(sujet(t)) ?? []).length >= GROUPE_MIN ? par.get(sujet(t))! : [t];
    for (const x of g) vus.add(x.id);
    out.push({ texte: g.length > 1 ? `${sujet(t)} : ${g.length}` : t.texte, ids: g.map((x) => x.id), raison: raison(t, jour), createurs: g.length > 1 ? [] : t.createurs, externe: t.externe });
  }
  return out;
}

export type Choix = {
  /** À lui, dans l'ordre. */
  lui: Ligne[];
  /** Ses autres lignes, pas montrées cette fois. */
  reste: number;
  /** Vues quatre fois sans suite : une seule question. */
  traine: Tache[];
  /** Celles qui traînent aussi, au delà des cinq premières. */
  traineReste: number;
  /** À préparer par Alfred : dues aujourd'hui ou en retard, les plus pressées d'abord. */
  alfred: Tache[];
  /** Les suivis d'Alfred qui ont une date plus loin. */
  suivis: Tache[];
};

/**
 * Ce qu'on lui montre. Dans un point envoyé sans qu'il demande : au plus trois, dues (le soir : aussi
 * celles du prochain jour de travail), au rythme de peutRevenir, et jamais celle qu'il vient de noter.
 * À sa demande : les cinq premières, sans rythme ; `saut` donne la suite.
 */
export function choisirTaches(o: { taches: readonly Tache[]; vus: ReadonlyMap<string, readonly string[]>; jour: string; moment: Moment; saut?: number }): Choix {
  const { taches, vus, jour, moment } = o;
  const auto = moment !== "demande";
  const horizon = moment === "soir" ? plusOuvres(suivant(jour), 0) : jour;
  const vu = (t: Tache) => vus.get(t.id) ?? [];
  const parPoids = (a: Tache, b: Tache) => poids(b, jour) - poids(a, jour) || (a.jour || "9").localeCompare(b.jour || "9") || a.creee.localeCompare(b.creee);
  const siennes = taches.filter((t) => t.qui === "marc").sort(parPoids);
  const aAlfred = taches.filter((t) => t.qui === "alfred").sort(parPoids);
  const due = (t: Tache, limite = jour) => !!t.jour && t.jour <= limite;
  const traine = siennes.filter((t) => vu(t).length >= TRAINE && !(t.jour > jour) && (!auto || peutRevenir(vu(t), jour)));
  const possibles = siennes.filter((t) => !traine.includes(t) && (!auto || ((due(t, horizon) || (!t.jour && jours(t.creee, jour) >= 3)) && !(t.creee === jour && t.jour !== jour) && peutRevenir(vu(t), jour, t.jour))));
  const lignes = enLignes(possibles, jour);
  const saut = Math.max(0, Math.floor(o.saut ?? 0));
  const lui = lignes.slice(saut, saut + MAX[moment]);
  return { lui, reste: Math.max(0, lignes.length - saut - lui.length), traine: traine.slice(0, TRAINE_MAX), traineReste: Math.max(0, traine.length - TRAINE_MAX), alfred: aAlfred.filter((t) => due(t)), suivis: aAlfred.filter((t) => !due(t)) };
}
