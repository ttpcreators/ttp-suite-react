// ============================================================================
// _shared/gardesMail.ts : quatre garde-fous de plus avant un brouillon d'agent (demande de Marc,
// 1er décembre 2026, « qu'il se trompe moins ») :
//   • la pièce jointe annoncée mais absente ;
//   • un montant qui ne vient de rien de connu (collab, prospect, négociation, fil) ;
//   • une date de publication ou de tournage qui contredit le Planning ;
//   • un nouveau mail alors qu'une discussion est déjà en cours avec la personne.
// Et la règle des boucles : le même appel refusé deux fois dans l'heure est bloqué.
// Logique PURE, testée par gardesMail.test.ts.
// ============================================================================

import { motsDuProspect } from "./reponseProspect.ts";

const plie = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// ── 1. La pièce jointe annoncée ────────────────────────────────────────────
const ANNONCE = "ci[- ]?jointe?s?|en pieces? jointes?|en pj|je (?:vous |te )?joins|vous trouverez joint|tu trouveras joint|attached";
const ANNONCE_PJ = new RegExp(`\\b(?:${ANNONCE})\\b`);
// La pièce de l'autre, pas la nôtre : « merci pour le brief en pièce jointe », « bien reçu le contrat ci-joint »,
// « pouvez-vous me renvoyer le contrat signé en pièce jointe ? ». « Merci pour votre retour, ci-joint le devis »
// reste une annonce : la virgule (ou « vous trouverez ») sépare les deux.
const ENVOYER = "(?:me |nous |m')?(?:le |la |les )?(?:(?:r|re)?envoyer|transmettre|retourner|adresser|partager)";
const PIECE_DE_L_AUTRE = new RegExp(
  `\\b(?:merci pour|recue?s?|thanks for|thank you for|received|merci de ${ENVOYER}|(?:pouvez|pourriez|pourrez|peux|pourrais)[- ](?:vous|tu) ${ENVOYER}|(?:r|re)?envoyez[- ](?:moi|nous)|(?:could|can|would) you (?:please )?(?:re)?send|please send)\\b` +
    `(?:(?!\\b(?:je|trouverez|trouveras|trouver|voici|find|here)\\b)[^.,;:!?\\n]){0,80}?\\b(?:${ANNONCE})\\b`,
  "g",
);

export function refusPieceJointe(texte: string, nbPieces: number): string | null {
  if (nbPieces > 0) return null;
  const t = plie(texte).replace(/’/g, "'").replace(PIECE_DE_L_AUTRE, " ");
  const m = t.match(ANNONCE_PJ);
  if (!m) return null;
  // « ci-joint le lien : https://… » : le lien tient lieu de pièce jointe.
  if (/https?:\/\/|\bttpcreators\.pro\//i.test(texte)) return null;
  return `Brouillon non créé : le mail annonce une pièce jointe (« ${m[0]} ») mais aucune n'est jointe. Ajoute pieces_jointes, ou retire la phrase.`;
}

/**
 * La même règle juste avant l'envoi (« envoie tous les mails » en valide plusieurs d'un coup) : sur nos mots
 * seulement, le mail cité d'une réponse annonce souvent sa propre pièce.
 */
export const pieceManquante = (texte: string, nbPieces: number): boolean => refusPieceJointe(motsDuProspect(texte), nbPieces) !== null;

// ── 2. Les montants ────────────────────────────────────────────────────────
const MONTANT = /(\d{1,3}(?:[ .  ]\d{3})+|\d+)(?:,(\d{1,2}))?\s*(k)?\s*(?:€|euros?\b|eur\b)/gi;

/** Les montants en euros écrits dans le texte (« 1 200 € », « 800 euros », « 1,5 k€ »). */
export function montantsDuTexte(texte: string): number[] {
  const out: number[] = [];
  for (const m of texte.matchAll(MONTANT)) {
    let n = Number(m[1].replace(/[ .  ]/g, "")) + (m[2] ? Number(`0.${m[2]}`) : 0);
    if (m[3]) n *= 1000;
    if (n > 0) out.push(n);
  }
  return out;
}

/** Un montant est connu s'il égale (à 1 € près) un montant de la base, en HT ou en TTC (20 %). */
export function montantConnu(n: number, connus: number[]): boolean {
  return connus.some((k) => k > 0 && [k, k * 1.2, k / 1.2].some((v) => Math.abs(v - n) <= 1));
}

export function refusMontant(texte: string, connus: number[], verifie: boolean): string | null {
  if (verifie) return null;
  const inconnus = [...new Set(montantsDuTexte(texte).filter((n) => !montantConnu(n, connus)))];
  if (!inconnus.length) return null;
  const liste = inconnus.slice(0, 3).map((n) => `${n.toLocaleString("fr-FR")} €`).join(", ");
  return `Brouillon non créé : ${liste} ne correspond à aucun montant connu (cachet de la collab, prospect, négociation, mails du fil). Vérifie d'où vient ce chiffre. S'il vient d'un fait vérifié pour CE mail (devis, mail de la marque, Marc te l'a donné) : montant_ok: true.`;
}

// ── 3. Les dates face au Planning ──────────────────────────────────────────
const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
const DATE_TXT = new RegExp(`\\b(\\d{1,2})(?:er)?\\s+(${MOIS.join("|")})\\b|\\b(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?\\b`, "g");
const QUOI: Record<"publication" | "tournage", RegExp> = {
  publication: /\b(publication|publier|publie|post|mise en ligne|mettre en ligne|en ligne le|diffusion)\b/,
  tournage: /\b(tournage|tourner|shooting|filmer|captation)\b/,
};

export type Evenement = { date: string; title: string };

function jourIso(j: number, mois: number, annee: number | null, auj: Date): string | null {
  let y = annee ?? auj.getUTCFullYear();
  let d = new Date(Date.UTC(y, mois, j));
  if (annee === null && d.getTime() < auj.getTime() - 60 * 86400000) d = new Date(Date.UTC(++y, mois, j));
  return d.getUTCDate() === j && d.getUTCMonth() === mois ? d.toISOString().slice(0, 10) : null;
}

/** Les dates du texte, rangées par sujet (publication ou tournage) d'après leur phrase. */
export function datesEvoquees(texte: string, auj: Date): { quoi: "publication" | "tournage"; jour: string }[] {
  const out: { quoi: "publication" | "tournage"; jour: string }[] = [];
  for (const phrase of plie(texte).split(/(?<=[.!?\n])/)) {
    const quoi = (Object.keys(QUOI) as ("publication" | "tournage")[]).find((k) => QUOI[k].test(phrase));
    if (!quoi) continue;
    for (const m of phrase.matchAll(DATE_TXT)) {
      const jour = m[1]
        ? jourIso(Number(m[1]), MOIS.indexOf(m[2]), null, auj)
        : jourIso(Number(m[3]), Number(m[4]) - 1, m[5] ? Number(m[5].length === 2 ? `20${m[5]}` : m[5]) : null, auj);
      if (jour) out.push({ quoi, jour });
    }
  }
  return out;
}

/**
 * Une date de publication ou de tournage qui contredit le Planning : la marque (ou le créateur) a
 * un événement de ce type dans les 90 jours, et aucun ce jour là. Rien au Planning : pas de refus.
 */
export function refusDatePlanning(texte: string, evenements: Evenement[], auj: Date): string | null {
  for (const d of datesEvoquees(texte, auj)) {
    const memes = evenements.filter((e) => QUOI[d.quoi].test(plie(e.title)) && Math.abs(Date.parse(e.date) - Date.parse(d.jour)) <= 90 * 86400000);
    if (!memes.length || memes.some((e) => e.date.slice(0, 10) === d.jour)) continue;
    const prevu = memes.map((e) => e.date.slice(0, 10).split("-").reverse().join("/")).slice(0, 2).join(" ou ");
    return `Brouillon non créé : le mail parle d'un(e) ${d.quoi} le ${d.jour.split("-").reverse().join("/")}, mais le Planning dit le ${prevu} (« ${memes[0].title} »). Si la date a changé, mets d'abord le Planning à jour ; sinon corrige le mail.`;
  }
  return null;
}

// ── 4. Le bon fil ──────────────────────────────────────────────────────────
export type Echange = { thread_id: string | null; created_at: string; subject?: string | null };

/** Un nouveau mail alors qu'on a échangé avec cette adresse dans les 30 derniers jours : il faut répondre dans ce fil. */
export function refusNouveauFil(o: { fil: string; nouveauFil: boolean; echanges: Echange[]; maintenant: number }): string | null {
  if (o.fil || o.nouveauFil) return null;
  const recents = o.echanges
    .filter((e) => e.thread_id && o.maintenant - Date.parse(e.created_at) <= 30 * 86400000)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (!recents.length) return null;
  const e = recents[0];
  return `Brouillon non créé : une discussion est déjà en cours avec cette personne (fil ${e.thread_id}${e.subject ? `, « ${String(e.subject).slice(0, 60)} »` : ""}, dernier échange le ${e.created_at.slice(0, 10).split("-").reverse().join("/")}). Réponds dans ce fil (fil: "${e.thread_id}"). Vraiment un autre sujet : nouveau_fil: true.`;
}

// ── 5. Les boucles ─────────────────────────────────────────────────────────
/** Le même appel (même outil, mêmes arguments) déjà refusé deux fois dans l'heure : le troisième est bloqué. */
export const BOUCLE = { essais: 2, minutes: 60 };

export function texteBoucle(outil: string): string {
  return `Bloqué : ${outil} avec ces arguments a déjà été refusé ${BOUCLE.essais} fois dans l'heure. Ne réessaie plus : lis la raison du premier refus, corrige la cause ou propose à Marc (proposer_action), puis passe à autre chose. Marc est prévenu.`;
}
