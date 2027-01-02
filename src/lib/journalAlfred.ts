// Le journal d'Alfred (agent.journal) : des phrases qu'il écrit, et des codes posés par l'app ou le
// connecteur (« marc_valide »). Ici, leurs noms en français, et ce qui a sa place dans le fil d'une
// marque. Logique PURE, testée par journalAlfred.test.ts.
import { raconteUnAppel } from "../../supabase/functions/_shared/appels.ts";

/** Affichage seulement : les valeurs stockées ne changent pas. */
const NOMS: Record<string, string> = {
  marc_envoye: "Message envoyé",
  marc_ecarte: "Action écartée",
  marc_prospect_valide: "Prospect validé",
  marc_prospect_ecarte: "Prospect écarté",
  marc_prospect_statut: "Statut du prospect changé",
  marc_cercle_valide: "Ajouté au cercle",
  marc_cercle_retire: "Retiré du cercle",
  marc_memoire_suppr: "Info supprimée",
  marc_lecon: "Nouvelle leçon",
  agent_session: "Consignes relues",
  proposition: "Proposition déposée",
  lecon: "Leçon retenue",
  marc_agent: "Agent modifié",
  marc_valide: "Validé dans l'app",
  marc_ordre: "Ordre donné à Alfred",
  marc_modifie: "Texte modifié",
  marc_etape: "Étape de collab avancée",
  marc_reporte: "Remis à plus tard",
  connexion_reglee: "Connexion réglée",
  connexion_modifiee: "Connexion modifiée",
  visio_notee: "Appel raconté",
  mot_createur: "Mot proposé à un créateur",
  deal_ouvert: "Deal ouvert",
  deal_ecarte: "Pas un deal",
  date_proposee: "Date proposée",
  carte_remontree: "Carte remontrée",
  ventes_rangees: "Ventes rangées",
  candidature: "Candidature traitée",
  alfred_hors_ligne: "Alfred hors ligne",
  veille_alfred: "Alfred surveillé",
};

/** Un code (« mon_code », ou un code connu), par opposition à une phrase d'Alfred (« relance »). */
const estCode = (action: string) => Object.hasOwn(NOMS, action) || /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(action);

/** Le nom lisible d'une entrée. Code inconnu : « mon_code » devient « Mon code ». Note sans titre : « Note ». */
export function nomJournal(action: string): string {
  const a = action.trim();
  const t = NOMS[a] ?? (estCode(a) ? a.replace(/_/g, " ") : a);
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "Note";
}

/** Les seuls codes qui apprennent quelque chose dans le fil d'une marque. */
const CODES_DU_FIL = ["deal_ouvert", "deal_ecarte", "date_proposee"];
/** Écartés dès la lecture, pour que la limite de lignes serve : la carte ou la tâche est déjà dans le fil. */
export const DOUBLONS_DU_FIL = ["marc_valide", "marc_ecarte", "marc_envoye", "marc_reporte", "proposition", "carte_remontree", "visio_notee", "agent_session", "taches_montrees", "Tâche cochée"];
/** La tâche est déjà dans le fil. */
const COCHEE = /^t[âa]che coch/i;
/** Les points, bilans et tournées parlent de dix marques à la fois, sauf quand leur titre en nomme une. */
const GROUPE = /^(point (du|de|contenu)|bilan (du|de la|des)|prospection (du|de|des)|tour (de|des)|tourn[ée]e|vigie|veille|revue|m[ée]nage|mise [àa] jour|boucle|rapport|brief prospection)/i;

/** Sans les repères du serveur (fil, boîte, adresse), et les dates comme on les dit. */
const pourLire = (t: string) =>
  t
    .replace(/ · (fil|boîte) \S+/g, "")
    .replace(/ · [^\s@]+@[^\s@]+/g, "")
    .replace(/\b\d{4}-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?/g, (_, m: string, j: string, h?: string, mi?: string) => `${j}/${m}${h ? ` à ${Number(h)} h${mi === "00" ? "" : ` ${mi}`}` : ""}`)
    .trim();

/** Le détail d'une entrée, pour la page Agents : sans repère du serveur, ni code (« brouillon_mail · Nova » devient « Brouillon mail · Nova »). */
export function detailJournal(detail: string | null | undefined): string {
  return pourLire(String(detail ?? "").trim()).replace(/^[a-z]+(?:_[a-z]+)+(?= · |$)/, (code) => nomJournal(code));
}

/** À montrer dans la page Agents : pas une note vide, ni ce qui s'est dit dans un appel (réservé à la page Appels). */
export const journalVisible = (j: { action?: string | null; detail?: string | null }): boolean =>
  !!`${j.action ?? ""}${j.detail ?? ""}`.trim() && !raconteUnAppel(j.action?.trim() || j.detail);

/** La phrase du texte qui cite la marque, prise un peu avant son nom quand il arrive tard. */
function passage(texte: string, cite: (t: string) => boolean): string {
  const phrase = texte.replace(/([.!?;])\s+/g, "$1\n").split("\n").find(cite) ?? texte;
  const debuts = [0, ...[...phrase.matchAll(/\s+/g)].map((m) => (m.index ?? 0) + m[0].length)];
  const nom = debuts.filter((i) => cite(phrase.slice(i))).pop() ?? 0;
  if (nom < 70) return phrase;
  return `… ${phrase.slice(debuts.find((i) => i >= nom - 40) ?? nom)}`;
}

/**
 * Ce qu'une entrée du journal dit d'une marque, ou null : elle ne la cite pas, elle double une ligne du fil, ou
 * elle raconte un appel (réservé à la page Appels, décision de Marc du 1er janvier 2027).
 */
export function ligneDuFil(j: { action: string; detail?: string | null }, cite: (texte: string) => boolean): { titre: string; detail?: string } | null {
  const action = j.action.trim();
  const detail = String(j.detail ?? "").trim();
  if (estCode(action)) return CODES_DU_FIL.includes(action) && cite(detail) ? { titre: nomJournal(action), detail: pourLire(detail) || undefined } : null;
  if (COCHEE.test(action) || raconteUnAppel(action || detail)) return null;
  if (action && cite(action)) return { titre: action, detail: pourLire(detail) || undefined };
  return !GROUPE.test(action) && cite(detail) ? { titre: nomJournal(action), detail: pourLire(passage(detail, cite)) } : null;
}
