// ============================================================================
// _shared/talentManager.ts : Marc et Gianni se présentent en talent managers, pas en agence.
// ----------------------------------------------------------------------------
// Leur décision (1er janvier 2027) : « on ne veut plus communiquer comme étant une agence, mais
// des talent managers indépendants ». Un mail, un WhatsApp, un DM, un message LinkedIn ou une page
// de vente qui présente TTP comme une agence est refusé, avec la phrase à mettre à la place. Le mot
// reste permis pour l'agence de quelqu'un d'autre (« votre agence », « l'agence Kora »), dans les
// contrats, factures et mentions légales (ces textes ne passent pas ici), et dans le nom commercial
// déclaré (« TTP CREATORS BY TTP AGENCY »), qu'une marque demande pour son contrat.
// Ce qu'on cite d'un autre, entre guillemets, ne compte pas non plus.
// PRESENTATION_AGENCE est une COPIE de agents/alfred/texte.mjs (contrôle des WhatsApp sur l'iMac) :
// talentManager.test.ts vérifie que les deux listes restent égales. Logique PURE.
// ============================================================================

const PETITE = "(petite |jeune |vraie )?";
/** Une agence qui n'est pas la nôtre : « mon agence immobilière », « j'ai une agence partenaire ». */
const AUTRE = "(?! (partenaire|amie|cliente|concurrente|immobili|bancaire|postale|web|de voyages?|de com|de pub))";
const AGENCY = "((talent|creator|influencer|influence|management|small|young|french|sports?) )*agency(?! (partner|friend|contact|client))";

export const PRESENTATION_AGENCE = [
  `(notre|mon) ${PETITE}agence${AUTRE}`,
  "agence ttp",
  `ttp( creators)?\\s*[,:(]?\\s*(est |c'est )?(une |notre )?${PETITE}agence`,
  "ttp( creators)?\\s*[,:(]?\\s*(est |c'est )?l'agence(?= (qui|de|des|du|d')( |\\p{L}))",
  `j'ai (une|mon) ${PETITE}agence${AUTRE}((?=[^.!?\\n]{0,40} qui (g[eè]re|s'occupe|accompagne|repr[ée]sente|manage))|(?! (pour|avec|en face|int[ée]ress)|[^.!?\\n]{0,40} (qui|dont) ))`,
  `j'ai (cr[ée]{2}|mont[ée]|fond[ée]|lanc[ée]) (une|mon|notre) ${PETITE}agence`,
  `je (dirige|g[eè]re) (une |l'|cette )${PETITE}agence`,
  `(on est|nous sommes|on forme|nous formons) une ${PETITE}agence`,
  `(our|my) ${AGENCY}`,
  `ttp( creators)?\\s*[,:(]?\\s*(is )?(a|an|the|our) ${AGENCY}`,
  `(we are|we're|we run|i run) (a|an) ${AGENCY}`,
];

const MOTIF = new RegExp(`(^|[^\\p{L}])(${PRESENTATION_AGENCE.join("|")})(?=$|[^\\p{L}])`, "iu");

/** Sans ce qu'on cite de quelqu'un d'autre (« … », "…", > …), sauf si tout le texte est entre guillemets. */
function sansCitation(t: string): string {
  const r = t.replace(/^\s*>.*$/gm, " ").replace(/«[^»]{0,300}»|"[^"\n]{0,300}"/g, " ");
  return (r.match(/\p{L}{2,}/gu)?.length ?? 0) > 3 ? r : t;
}

/** Le passage qui présente TTP comme une agence, tel qu'écrit, ou null. Les liens, adresses et citations ne comptent pas. */
export function presenteEnAgence(texte: string): string | null {
  const t = sansCitation(String(texte ?? "")).replace(/[’ʼ]/g, "'").replace(/\S+@\S+|\b(?:https?:\/\/|www\.)\S+/gi, " ").replace(/[ \t\u00a0]+/g, " ");
  return MOTIF.exec(t)?.[2] ?? null;
}

/** Quoi écrire à la place : la même phrase dans tous les refus. */
export const A_LA_PLACE = "Marc et Gianni se présentent en talent managers (1er janvier 2027) : « Je suis Marc, talent manager chez TTP Creators, et j'accompagne Léa », une seule fois, au premier contact. Ailleurs : « je m'occupe de Léa », « les créateurs que j'accompagne », ou rien. Le mot agence reste pour celle de quelqu'un d'autre.";

export const refusAgence = (texte: string, quoi = "Brouillon non créé"): string | null => {
  const vu = presenteEnAgence(texte);
  return vu ? `${quoi} : ça présente TTP comme une agence (« ${vu} »). ${A_LA_PLACE}` : null;
};
