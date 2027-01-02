/**
 * Pas de tâche en double dans la to-do (demande de Marc, 2026-11-13 : Alfred en symbiose avec la
 * to-do). Avant d'ajouter une tâche, `creer_tache` cherche une tâche ouverte qui dit la même chose
 * pour le même créateur, y compris celles créées par les automatismes (gmail-poll, exclusivités).
 * Logique pure, testée.
 */

import { ditSuivi, estSuivi } from "./suiviClaude.ts";
import { estAAlfred } from "./tacheResponsable.ts";

export type TacheOuverte = { id: string; text: string; creator?: string | null; creators?: string[] | null; due?: string | null; source?: string | null; tag?: string | null; assignee?: string | null; done?: boolean | null; descr?: string | null };

const VIDES = new Set([
  "le", "la", "les", "l", "un", "une", "des", "de", "du", "d", "a", "à", "au", "aux", "et", "pour", "avec", "sur", "en", "par",
  "son", "sa", "ses", "ce", "cette", "qui", "que", "pas", "plus", "chez", "x",
]);

/** Les mots qui portent le sens d'un titre, sans accents ni majuscules. */
export function motsCles(titre: string): string[] {
  return String(titre ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9€]+/)
    .filter((m) => m.length > 1 && !VIDES.has(m));
}

const createursDe = (t: { creator?: string | null; creators?: string[] | null }) =>
  [...(t.creators ?? []), ...(t.creator ? [t.creator] : [])].map((c) => c.trim().toLowerCase()).filter(Boolean);

// Relevé du 26 décembre 2026 : 34 tâches refusées comme doublons en 14 jours, 18 recréées ensuite
// avec « forcer ». « Contacter la marque A » et « Contacter la marque B » pour le même créateur
// partageaient le verbe, le prénom et la fête : 70 % des mots, mais pas le sujet. On compare donc
// l'action d'un côté, le sujet de l'autre.

/** Le verbe d'une tâche → son geste. Deux gestes différents ne font jamais un doublon. */
const VERBES: Record<string, string> = {
  contacter: "ecrire", recontacter: "ecrire", relancer: "ecrire", repondre: "ecrire", ecrire: "ecrire", prospecter: "ecrire",
  appeler: "parler", rappeler: "parler",
  facturer: "facturer",
  envoyer: "envoyer", transmettre: "envoyer", renvoyer: "envoyer", partager: "envoyer",
  preparer: "preparer", creer: "preparer", rediger: "preparer", faire: "preparer",
  payer: "payer", regler: "payer", virer: "payer", encaisser: "encaisser",
  decaler: "decaler", reporter: "decaler", annuler: "annuler",
  valider: "valider", confirmer: "confirmer", verifier: "verifier", controler: "verifier", lire: "lire", relire: "lire",
  signer: "signer", publier: "publier", poster: "publier", tourner: "tourner", negocier: "negocier", choisir: "choisir",
  demander: "demander", recuperer: "demander", ajouter: "ajouter", corriger: "corriger", modifier: "corriger", supprimer: "supprimer",
};
/** Le même geste dit par un nom : il ne compte que si le titre n'a pas de verbe (« Réponse à lire »). */
const NOMS: Record<string, string> = {
  relance: "ecrire", relances: "ecrire", reponse: "ecrire", contact: "ecrire",
  appel: "parler", call: "parler", visio: "parler", meet: "parler", rdv: "parler",
  facture: "facturer", factures: "facturer", facturation: "facturer",
  envoi: "envoyer", paiement: "payer", publication: "publier", tournage: "tourner", signature: "signer",
};
/** Mots qui ne disent pas DE QUI ou DE QUOI parle une tâche (saison, date, équipe, mots de métier). */
const GENERIQUES = new Set([
  "gianni", "marc", "alfred", "tache", "agence", "marque", "marques", "createur", "createurs", "creatrice", "creatrices",
  "recrutement", "prospection", "prospect", "piste", "pistes", "vraie", "vrai", "creneau", "creneaux", "question", "questions",
  "mail", "mails", "email", "message", "messages", "dm", "whatsapp", "instagram", "linkedin", "retenu", "retenus", "retenue", "retenues",
  "antispam", "spam", "si", "sans", "rien", "avant", "apres", "des", "fin", "debut", "semaine", "mois", "jour", "matin", "soir",
  "saint", "valentin", "noel", "paques", "fete", "fetes", "ete", "hiver", "printemps", "automne", "rentree", "campagne",
  "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche", "demain",
  "janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre",
  "rendez", "vous",
]);
const estDate = (m: string) => /^\d{1,2}(h\d{0,2}|er)?$/.test(m) || /^20\d\d$/.test(m);

/** Le geste d'une tâche, ou null quand le titre n'en dit aucun. */
export function gesteDe(titre: string): string | null {
  const mots = motsCles(titre);
  const verbe = mots.find((m) => VERBES[m]);
  // « Préparer la facture », « envoyer la facture » : facturer.
  if (verbe && ["envoyer", "preparer"].includes(VERBES[verbe]) && mots.some((m) => NOMS[m] === "facturer")) return "facturer";
  if (verbe) return VERBES[verbe];
  const nom = mots.find((m) => NOMS[m]);
  return nom ? NOMS[nom] : null;
}

/** Les références d'un document citées dans un titre (« F-2026-012 »), en minuscules. */
export const referencesDe = (titre: string): string[] =>
  (String(titre ?? "").toLowerCase().match(/\b[a-z]{1,5}[- ]?\d{2,4}-\d{1,5}\b/g) ?? []).map((r) => r.replace(/\s/g, "-"));

/** De qui, de quoi : les mots d'un titre sans le geste, les dates, les mots de métier ni les créateurs. */
function sujetDe(titre: string, createurs: Set<string>): Set<string> {
  return new Set(motsCles(titre).filter((m) => !VERBES[m] && !NOMS[m] && !GENERIQUES.has(m) && !estDate(m) && !createurs.has(m)));
}

const enCommun = (a: Set<string>, b: Set<string>) => [...a].filter((m) => b.has(m)).length;

/**
 * La tâche ouverte qui fait doublon avec ce titre, ou null. Il faut : le même créateur (ou aucun des
 * deux), le même geste (ou un titre qui n'en dit pas), et le même sujet, c'est à dire au moins 70 %
 * des mots du plus court des deux. `roster` (les noms du roster) : deux titres qui nomment des
 * créateurs différents ne sont jamais des doublons.
 */
export function tacheEnDouble(titre: string, createurs: string[], ouvertes: TacheOuverte[], roster: string[] = []): TacheOuverte | null {
  const tous = new Set(motsCles(titre));
  if (!tous.size) return null;
  const qui = createurs.map((c) => c.trim().toLowerCase()).filter(Boolean);
  const geste = gesteDe(titre);
  const refs = referencesDe(titre);
  const prenoms = new Set(roster.map((n) => motsCles(n)[0]).filter((m) => m && m.length >= 3));
  const nommes = (mots: Set<string>) => new Set([...mots].filter((m) => prenoms.has(m)));
  let meilleure: { t: TacheOuverte; score: number } | null = null;
  for (const t of ouvertes) {
    const siens = createursDe(t);
    const memeQui = qui.length && siens.length ? qui.some((c) => siens.includes(c)) : !qui.length && !siens.length;
    if (!memeQui) continue;
    const leurs = new Set(motsCles(t.text));
    if (!leurs.size) continue;
    const sonGeste = gesteDe(t.text);
    if (geste && sonGeste && geste !== sonGeste) continue;
    const leursRefs = referencesDe(t.text);
    if (refs.length && leursRefs.length && !refs.some((r) => leursRefs.includes(r))) continue;
    const n1 = nommes(tous);
    const n2 = nommes(leurs);
    if (n1.size && n2.size && !enCommun(n1, n2)) continue;
    const noms = new Set([...qui, ...siens, ...roster].flatMap((n) => motsCles(n)));
    const a = sujetDe(titre, noms);
    const b = sujetDe(t.text, noms);
    let score: number;
    if (refs.some((r) => leursRefs.includes(r))) score = 1;
    // Un titre sans sujet propre (« Relancer Léa ») : doublon seulement si l'autre titre dit tout ce qu'il dit.
    else if (!a.size || !b.size) score = enCommun(tous, leurs) === Math.min(tous.size, leurs.size) ? 1 : 0;
    else score = enCommun(a, b) / Math.min(a.size, b.size);
    if (score >= 0.7 && (!meilleure || score > meilleure.score)) meilleure = { t, score };
  }
  return meilleure?.t ?? null;
}

/** La tâche déjà là : dans la to-do d'abord, sinon parmi les suivis qui en sont sortis (suiviClaude.ts). */
export function doubleOuSuivi(titre: string, createurs: string[], taches: TacheOuverte[], roster: string[] = []): TacheOuverte | null {
  return tacheEnDouble(titre, createurs, taches.filter((t) => !estSuivi(t)), roster) ?? tacheEnDouble(titre, createurs, taches.filter(estSuivi), roster);
}

/** Ce que le connecteur répond quand la tâche existe déjà : rien n'est créé, ce n'est pas une erreur. */
export function texteDejaLa(t: TacheOuverte, echeance: string | null = null): string {
  if (estSuivi(t)) return `Déjà dans les suivis, rien à créer : « ${t.text} » (id ${t.id}) est ${ditSuivi(t)}. Marc ou Gianni la veut dans sa to-do : cocher_tache avec fait = false. C'est fait : cocher_tache. Vraiment une autre tâche : creer_tache avec forcer = true.`;
  const sienne = t.due && t.due !== "—" ? t.due : "";
  const autreDate = echeance && echeance !== sienne ? ` Tu demandais l'échéance ${echeance} : mets-la avec modifier_element (table todos, champ due).` : "";
  const suivie = estAAlfred(t) ? " Alfred s'en charge : elle n'est pas sur la liste de Marc (pour la lui rendre : assigner_tache, pour : moi)." : "";
  return `Déjà dans la to-do, rien à créer : « ${t.text} » (id ${t.id}${sienne ? `, échéance ${sienne}` : ""}).${suivie}${autreDate} Une info de plus : modifier_element. C'est fait : cocher_tache. Vraiment une autre tâche : creer_tache avec forcer = true.`;
}
