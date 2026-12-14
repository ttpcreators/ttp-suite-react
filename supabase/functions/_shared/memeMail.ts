// ============================================================================
// _shared/memeMail.ts : reconnaître deux propositions qui portent LE MÊME mail
// (logique PURE, testée par memeMail.test.ts).
// ----------------------------------------------------------------------------
// Journal d'Alfred des 7 et 8 décembre 2026 :
//   - deux passages lancés en même temps (point et réponse rapide) préparaient la même réponse :
//     trois propositions pour un seul mail, Marc ne savait laquelle confirmer ;
//   - Alfred retouchait un brouillon déjà validé par Marc (formule de fin, petite correction) :
//     la validation tombait, et Marc devait revalider.
// Le même mail = la même boîte, les mêmes destinataires (À) et le même objet (sans « Re : »).
// La clé se lit dans l'en-tête que le serveur écrit lui même pour chaque proposition de mail
// (propositionBrouillon, verrouAgent.ts) : « brouillon <id> · boîte <b> · De : … · Objet : … · À : … ».
// ============================================================================

import { lireEntete, versionDe } from "./carteMail.ts";

export type CleMail = { boite: string; objet: string; a: string };

const ADRESSE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

/** « Re: RE : Fwd: TR: Objet » → « objet » (minuscules, espaces réduits). */
export function objetNormal(objet: unknown): string {
  let s = String(objet ?? "").trim();
  for (let i = 0; i < 10; i++) {
    const t = s.replace(/^(re|tr|fw|fwd|réf|ref)\s*:\s*/i, "");
    if (t === s) break;
    s = t;
  }
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}

/** Les adresses d'un champ À, en minuscules, triées, sans doublon : « a@x.fr,b@y.com ». */
export function adressesNormales(a: unknown): string {
  const vues = new Set((String(a ?? "").match(ADRESSE) ?? []).map((x) => x.toLowerCase()));
  return [...vues].sort().join(",");
}

/** La clé d'un mail, à partir de sa boîte, son objet et ses destinataires. Null sans destinataire. */
export function cleMail(boite: unknown, objet: unknown, a: unknown): CleMail | null {
  const dest = adressesNormales(a);
  if (!dest) return null;
  return { boite: String(boite ?? "").trim().toLowerCase(), objet: objetNormal(objet), a: dest };
}

/** La clé lue dans l'en-tête d'une proposition de mail (contexte écrit par le serveur). */
export function cleDeContexte(contexte: unknown): CleMail | null {
  const m = String(contexte ?? "").match(/brouillon \S+ · boîte ([^·]+?) · De : [^·]*? · Objet : ([^·]*?) · À : ([^·]*)/);
  if (!m) return null;
  // Deux versions du même mail (« Version A », « Version B » dans la note d'Alfred, 14 décembre
  // 2026) restent côte à côte : la version entre dans la clé.
  const v = versionDe(lireEntete(contexte)?.note);
  return cleMail(m[1], `${m[2] === "(sans objet)" ? "" : m[2]}${v ? ` #version ${v}` : ""}`, m[3]);
}

export const memeCle = (x: CleMail | null, y: CleMail | null): boolean =>
  !!x && !!y && x.boite === y.boite && x.a === y.a && x.objet === y.objet;

export type PropositionMail = { id: string; statut: string; contexte: string | null };

/**
 * Parmi les propositions de mail encore ouvertes de la même connexion, celles qui portent le
 * même mail que `cle` : `remplacees` (en attente ou remises à plus tard, à écarter au profit de
 * la nouvelle) et `validee` (déjà validée par Marc, à envoyer telle quelle).
 */
export function propositionsDuMemeMail(cle: CleMail | null, ouvertes: PropositionMail[], sauf = ""): { remplacees: string[]; validee: string | null } {
  const memes = ouvertes.filter((p) => p.id !== sauf && memeCle(cle, cleDeContexte(p.contexte)));
  return {
    remplacees: memes.filter((p) => p.statut === "a_valider" || p.statut === "reporte").map((p) => p.id),
    validee: memes.find((p) => p.statut === "valide")?.id ?? null,
  };
}

/** Le refus de creer_brouillon_mail quand Marc a déjà validé ce mail (sa validation tomberait). */
export function refusMailValide(proposition: string, brouillon: string | null, boite: string): string {
  return `Brouillon non modifié : Marc a déjà validé ce mail (proposition ${proposition}). Une retouche annulerait sa validation et il devrait revalider. Envoie-le tel quel${brouillon ? ` (envoyer_brouillon, boite « ${boite} », brouillon ${brouillon})` : ""}. Seulement si Marc demande lui même une correction : écarte d'abord cette proposition (ecarter_proposition), puis refais le brouillon et propose-le de nouveau.`;
}
