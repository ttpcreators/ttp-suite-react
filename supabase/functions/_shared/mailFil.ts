// ============================================================================
// _shared/mailFil.ts : lire un long fil de mails sans perdre la fin.
// ----------------------------------------------------------------------------
// Cas Prison Island (17 novembre 2026) : un fil long, lu du plus ancien au plus récent
// avec un budget fixe, perdait ses DERNIERS messages (« bien reçu la facture »), et Alfred
// a préparé un doublon. Deux règles :
//   1. Les citations (« Le … a écrit : », « > … », « De : … Envoyé : ») sont retirées :
//      chaque message les répète, elles mangent le budget.
//   2. Le budget va d'abord aux messages les plus RÉCENTS ; les anciens sont raccourcis,
//      mais aucun n'est sauté (expéditeur et date toujours là).
// Cas du mail transféré (1er janvier 2027) : un créateur transfère le mail d'une marque avec « tu en
// penses quoi ? ». Le mail de la marque partait avec les citations, et Alfred ne trouvait plus de quoi
// il s'agissait. Une troisième règle :
//   3. Un mail TRANSFÉRÉ, et ce que cite le PREMIER message du fil, ne sont écrits nulle part ailleurs :
//      ils restent, sous une étiquette. Tout le reste des citations part comme avant.
// ============================================================================

const DEBUTS_CITATION = [
  /^\s*(le|on)\s.{3,200}\s(a écrit|wrote)\s*:\s*$/i,
  /^\s*-{2,}\s*(original message|message d'origine|forwarded message|message transféré)\s*-{2,}/i,
  /^\s*(de|from)\s*:\s.+$/i, // suivi de « Envoyé : » / « Sent: » juste après
  /^\s*_{10,}\s*$/,
];

/** « ---------- Forwarded message --------- » (Gmail), « Début du message transféré : » (iPhone, Mac). */
const TRANSFERT = /^[\s>]*(-{2,}\s*(forwarded message|message transféré|message réexpédié)\s*-{2,}|(début du message (transféré|réexpédié)|begin forwarded message)\s*:?)\s*$/i;
/** « Fwd: », « TR : » : Outlook recopie un mail transféré comme une réponse, seul l'objet le dit. « Re: Fwd: » est une réponse, elle. */
export const objetTransfere = (objet: string): boolean => /^\s*(fwd?|tr|wg|rv|enc)\s*:/i.test(String(objet ?? ""));

const ETIQUETTE_TRANSFERT = "[mail transféré, recopié ici en entier : c'est souvent lui le sujet]";
const ETIQUETTE_AVANT = "[échange d'avant, cité dans ce premier message et absent de cette boîte]";
/** Le texte recopié (à partir de `debut`) gardé sous son étiquette, sans les « > » qui le citaient. `fin` : la ligne où s'arrête le message. */
const sousEtiquette = (lignes: string[], fin: number, debut: number, etiquette: string) => {
  const suite = lignes.slice(debut).map((l) => l.replace(/^[\s>]*>\s?/, "")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const avant = lignes.slice(0, fin).join("\n").trim();
  return suite ? `${avant}${avant ? "\n\n" : ""}${etiquette}\n${suite}` : avant;
};

/**
 * Le texte du message sans la partie citée (les messages précédents recopiés). `transfere` : l'objet
 * du mail dit que c'est un transfert. `premier` : premier message du fil, sa citation n'est lisible nulle
 * part ailleurs. Dans ces deux cas la partie recopiée reste, sous une étiquette.
 */
export function sansCitation(texte: string, { transfere = false, premier = false } = {}): string {
  const lignes = String(texte ?? "").split(/\r?\n/);
  for (let i = 0; i < lignes.length; i++) {
    const l = lignes[i];
    if (TRANSFERT.test(l)) return sousEtiquette(lignes, i, i + 1, ETIQUETTE_TRANSFERT);
    const cite = i > 0 && (DEBUTS_CITATION[0].test(l) || DEBUTS_CITATION[1].test(l) ||
      (DEBUTS_CITATION[2].test(l) && /^\s*(envoyé|sent|date)\s*:/i.test(lignes[i + 1] ?? "")) ||
      (DEBUTS_CITATION[3].test(l) && /^\s*(de|from)\s*:/i.test(lignes[i + 1] ?? "")));
    if (!cite) continue;
    if (transfere) return sousEtiquette(lignes, i, i, ETIQUETTE_TRANSFERT);
    return premier ? sousEtiquette(lignes, i, i, ETIQUETTE_AVANT) : garder(lignes, i);
  }
  // Un transfert dont on ne voit que des « > » (certains téléphones) : gardé aussi.
  if (transfere || premier) {
    const i = lignes.findIndex((l, j) => /^\s*>/.test(l) && /^\s*>/.test(lignes[j + 1] ?? ""));
    if (i >= 0) return sousEtiquette(lignes, i, i, transfere ? ETIQUETTE_TRANSFERT : ETIQUETTE_AVANT);
  }
  // Citations « > » : on enlève les lignes citées.
  return lignes.filter((l) => !/^\s*>/.test(l)).join("\n").trim();
}

function garder(lignes: string[], fin: number): string {
  const t = lignes.slice(0, fin).filter((l) => !/^\s*>/.test(l)).join("\n").trim();
  return t ? `${t}\n[citation des messages précédents retirée]` : lignes.join("\n").trim();
}

/**
 * Combien de caractères donner à chaque message (dans l'ordre du fil), du plus récent au plus
 * ancien : 8 000 au plus par message, 40 000 en tout, et au moins 400 pour chaque ancien message.
 */
export function partsDuBudget(longueurs: number[], total = 40_000, parMessage = 8_000, minimum = 400): number[] {
  const parts = longueurs.map(() => 0);
  let reste = total;
  for (let i = longueurs.length - 1; i >= 0; i--) {
    const anciensApres = i; // messages plus anciens encore à servir
    const reserve = anciensApres * minimum;
    const part = Math.min(longueurs[i], parMessage, Math.max(minimum, reste - reserve));
    parts[i] = Math.max(0, part);
    reste -= parts[i];
  }
  return parts;
}

/**
 * Quel message du fil montrer à Marc (1er janvier 2027) : celui qu'il demande (`rang`, 1 = le premier), sinon
 * le dernier reçu, sinon le dernier. `deNous` : pour chaque message, parti de chez nous ou non. -1 : fil vide.
 */
export function mailAMontrer(deNous: boolean[], rang = 0): number {
  if (rang >= 1 && rang <= deNous.length) return rang - 1;
  const recu = deNous.lastIndexOf(false);
  return recu >= 0 ? recu : deNous.length - 1;
}

/** Un mail agréable à lire sur un téléphone : sans les « [image: …] », les très longs liens réduits à leur site. */
export function mailLisible(texte: string): string {
  return String(texte ?? "")
    .replace(/\[(image|cid)\s*:[^\]\n]{0,200}\]/gi, "")
    .replace(/<?\bhttps?:\/\/(?:www\.)?([^\s/<>?#]+)([^\s<>]*)>?/gi, (tout, site, chemin) => (chemin.length > 40 ? `(lien ${site})` : tout.replace(/^<|>$/g, "")))
    .replace(/<mailto:[^>\s]+>/gi, "")
    .replace(/[\u200b-\u200f\u2060\ufeff\u00ad]|\u034f/g, "")
    .replace(/[ \t\u00a0]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
}
