// ============================================================================
// _shared/exclusNotes.ts : les exclusivités écrites dans une note, pas dans le registre (1er janvier
// 2027). Le contrôle automatique ne lit que la page Exclusivités : « elle reste en exclusivité chez
// Nova », noté dans la mémoire d'une créatrice ou dans une collab, ne se voyait pas. On les relit ici
// et on les montre « à vérifier » : jamais un refus, une note n'a ni dates ni liste de concurrents.
// Logique PURE, testée par exclusNotes.test.ts.
// ============================================================================

import { clauseExclusivite, excluState, foldName, memeCreateur, sameBrand, type Exclusivite } from "./exclusivites.ts";

export type NoteLue = { createur: string; ou: string; texte: unknown; marque?: string | null };
export type ExcluNotee = { createur: string; ou: string; phrase: string; marque: string };

/** Pas encore une exclusivité : à demander, à négocier, ou finie. */
const PAS_ENCORE = /\b(?:a (?:recueillir|demander|verifier|negocier|confirmer)|demandee? ?\?|(?:fin|finie?|terminee?|levee?) (?:de |l'|d')?(?:son |l')?exclusivit|exclusivit\w* (?:finie|terminee|levee|expiree)|plus (?:d'|aucune )exclusivit)/;
/** Une note n'est pas un contrat : « en exclusivité chez Nova », « exclusivité literie 2 semaines » suffisent. */
const PARLE = /\bexclusivit|\bnon[ -]?concurrence\b|\bexclusi(?:f|ve)s?\b/;
const NIE = /\b(?:pas|aucune?|sans|ni|non|jamais)\b[^.;:]{0,20}\bexclusi/;

/** Les phrases qui annoncent une exclusivité dans ces notes, sans celles que le registre connaît déjà. */
export function exclusDansNotes(notes: readonly NoteLue[], registre: readonly Exclusivite[], jour: string): ExcluNotee[] {
  const out: ExcluNotee[] = [];
  for (const n of notes) {
    if (!n.createur.trim()) continue;
    const marque = String(n.marque ?? "").trim();
    // Une exclusivité du registre, même finie, répond déjà pour cette marque.
    if (marque && registre.some((e) => memeCreateur(e.creator, n.createur) && sameBrand(e.brand, marque))) continue;
    for (const brut of String(n.texte ?? "").split(/(?<=[.!?;])\s+|\n/)) {
      const phrase = brut.replace(/\s+/g, " ").trim();
      const t = phrase.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/’/g, "'");
      if (!PARLE.test(t) || NIE.test(t) || PAS_ENCORE.test(t)) {
        if (clauseExclusivite(phrase, marque) !== "faible" || PAS_ENCORE.test(t)) continue;
      }
      // La marque en exclusivité est nommée dans la note et le registre la suit : déjà vue.
      if (registre.some((e) => memeCreateur(e.creator, n.createur) && excluState(e, jour) !== "terminee" && foldName(e.brand).length >= 3 && foldName(phrase).includes(foldName(e.brand)))) continue;
      if (out.some((x) => x.createur === n.createur && foldName(x.phrase) === foldName(phrase))) continue;
      out.push({ createur: n.createur, ou: n.ou, phrase: phrase.slice(0, 220), marque });
      break;
    }
  }
  return out;
}

export const ligneExcluNotee = (x: ExcluNotee) => `${x.createur} · ${x.ou} : « ${x.phrase} »`;
