// ============================================================================
// _shared/repetition.ts : deux mails d'Alfred ne commencent pas pareil.
// ----------------------------------------------------------------------------
// Marc (1er janvier 2027) : « que les textes ne fassent vraiment pas IA ». Relevé sur ses vrais
// mails préparés : aucun mot ne trahit, c'est le plan qui se répète. La moitié commençaient par un
// merci, puis la réponse, une question, « belle journée ». Une marque ou une agence qui en reçoit
// deux sent la machine. creer_brouillon_mail refuse donc, pour un agent, un début déjà pris :
//   - le dernier mail à la même personne commençait pareil ;
//   - ou MAX des DERNIERS mails aux autres commencent pareil.
// Seule la première phrase est à réécrire : le refus le dit. Un début qui ne ressemble à aucune
// famille passe toujours, donc jamais deux refus de suite. Logique PURE (repetition.test.ts).
// ============================================================================

export const DERNIERS = 10;
export const MAX = 4;

/** Un mail déjà préparé. `a` : ses destinataires ; `parti` : envoyé pour de vrai. */
export type MailPrepare = { texte: string; a: string[]; parti: boolean };

/** Les destinataires d'une carte : « À : lea@… · Cc : … » (verrouAgent.ts), sans les copies. */
export const destinatairesCarte = (cible: unknown): string[] =>
  [...String(cible ?? "").split(/\s·\s/)[0].matchAll(/[\w.+'-]+@[\w.-]+/g)].map((m) => m[0].toLowerCase());

const SALUT = /^\s*(?:bonjour|bonsoir|hello|hey|salut|coucou|hi|dear|good morning)(?=$|[^\p{L}])[^,!.\n]{0,60}[,!.]?\s*/iu;
// « Bonne année ! » en janvier fait partie du salut : c'est la phrase d'après qui compte.
const VOEUX = /^(?:et )?(?:(?:tr[eè]s )?(?:bonne|belle|heureuse) ann[ée]e|meilleurs v(?:oe|œ)ux|joyeuses f[êe]tes|happy new year)[^.!?\n]{0,60}?(?:[.!?]+|[:;]-?[)D]|(?=\n)|$)\s*/iu;
const FAMILLES: [string, RegExp][] = [
  ["un merci", /^(?:(?:un grand|encore|tout d'abord|avant tout),? )?merci(?=$|[^\p{L}])|merci (?:beaucoup |infiniment )?pour (?:ta|ton|tes|votre|vos) (?:r[ée]ponse|message|retour|mail|proposition|int[ée]r[êe]t)/iu],
  ["« Je reviens vers vous »", /^(?:comme (?:promis|convenu),? )?je (?:me permets de revenir|revien[st])/iu],
  ["« J'espère que… »", /^j'esp[eè]re que/iu],
  ["« Suite à… »", /^suite [àa]/iu],
  ["« C'est noté »", /^(?:c'est |bien )?(?:not[ée]|re[çc]u)(?=$|[^\p{L}])/iu],
  ["« Parfait », « Top », « Avec plaisir »", /^(?:avec plaisir|parfait|super|top|g[ée]nial|excellent)(?=$|[^\p{L}])/iu],
  ["« Thank you »", /^(?:many )?thank(?:s| you)/iu],
];

/** La première phrase du mail, sans le salut (sur sa ligne ou dans la même). */
export function premierePhrase(texte: string): string {
  const t = String(texte ?? "").replace(/[’ʼ]/g, "'").replace(/^\s+/, "").replace(SALUT, "").replace(VOEUX, "");
  const ligne = t.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  return (/^.*?[.!?…](?=\s|$)/u.exec(ligne)?.[0] ?? ligne).trim();
}

/** La famille de ce début, ou null s'il ne ressemble à aucune formule connue. */
export function familleDebut(texte: string): string | null {
  const p = premierePhrase(texte);
  return FAMILLES.find(([, re]) => re.test(p))?.[0] ?? null;
}

/**
 * Ce qui fait refuser le début, en clair, ou null. `avant` : ses mails préparés, le plus récent
 * d'abord, sans les écartés. À la même personne, seul un mail parti compte : refaire un brouillon
 * qui attend encore (Marc demande plus court) n'est pas se répéter.
 */
export function refusDebut(texte: string, a: string[], avant: MailPrepare[]): string | null {
  const famille = familleDebut(texte);
  if (!famille) return null;
  const moi = new Set(a.map((x) => x.toLowerCase()));
  const aElle = (m: MailPrepare) => m.a.some((x) => moi.has(x.toLowerCase()));
  const dernier = avant.find((m) => m.parti && aElle(m));
  const autres = avant.filter((m) => !aElle(m)).slice(0, DERNIERS);
  const pareils = autres.filter((m) => familleDebut(m.texte) === famille).length;
  const cause = dernier && familleDebut(dernier.texte) === famille
    ? `ton dernier mail à cette personne commençait déjà par ${famille}`
    : pareils >= MAX ? `${pareils} de tes ${autres.length} derniers mails commencent par ${famille}` : null;
  return cause
    ? `Brouillon non créé : ${cause}, et celui là aussi. C'est ce qui fait IA. Réécris seulement la première phrase : la réponse ou le fait d'abord (« Jeudi 14 h, c'est bon pour nous. », « Léa est partante. »). Un merci a sa place s'il dit de quoi, plus loin dans le mail. Garde le reste.`
    : null;
}
