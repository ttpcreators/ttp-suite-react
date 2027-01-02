// ============================================================================
// texte.mjs : ce qui part chez quelqu'un d'autre que Marc ne contient QUE le message.
// Demande de Marc (2026-11-13) : dans un texte à copier (WhatsApp, DM, mail), aucune note qui lui
// est destinée (« À VÉRIFIER », « Note pour Marc », « Voici le message : », un « [prénom] » à
// compléter) : le destinataire comprendrait que le texte vient d'une IA. Même règle côté
// connecteur pour les brouillons Gmail (supabase/functions/_shared/texteDestinataire.ts).
// ============================================================================

/** Une ligne qui s'adresse à Marc et non au destinataire. */
const NOTE = /^\s*[([*_]*\s*(à vérifier|a verifier|à compléter|a completer|vigilance\s*:|(note|nb|n\.b\.|remarque|astuce)\s*(pour|à|a)\s+marc|pour marc\b|marc\s*:|contexte\s*:|stratégie\s*:|strategie\s*:|à adapter|a adapter|alfred\s*:)/i;
/** Une introduction pour Marc en tête du texte (« Voici le message : », « Proposition : »). */
const INTRO = /^\s*(voici|ci-dessous|ci dessous|proposition|suggestion|brouillon|texte|message)\b[^\n]{0,60}:\s*$/i;
/** Un trou à compléter : « [prénom] », « [date] », « [MONTANT] ». */
const TROU = /\[[^\]\n]{1,40}\]/g;

/**
 * Sépare le texte à envoyer des notes pour Marc. Renvoie `texte` (seulement le message),
 * `notes` (les lignes pour Marc, à montrer à part) et `trous` (les « [ … ] » à compléter).
 */
export function separerNotes(brut) {
  const lignes = String(brut ?? "").replace(/\r\n/g, "\n").split("\n");
  const garde = [];
  const notes = [];
  lignes.forEach((l, i) => {
    if (NOTE.test(l) || (i === 0 && INTRO.test(l))) notes.push(l.trim());
    else garde.push(l);
  });
  const texte = garde.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { texte, notes: notes.filter(Boolean), trous: [...new Set(texte.match(TROU) ?? [])] };
}

// ── Le ton de l'agence, sans familiarités (règle de Marc, 1er décembre 2026) ─────────────
// Copie de supabase/functions/_shared/tonPro.ts (tonFamilier) : à garder identique.
const SURNOMS = [
  "ma belle", "ma bell", "ma star", "la star", "ma superstar", "la superstar", "ma ch[ée]rie", "ma puce", "ma reine", "ma queen", "ma jolie",
  "ma beaut[ée]", "ma biche", "ma bichette", "mon c(oe|œ)ur", "mon chou", "mon ange", "ma championne", "darling", "babe", "ciao bella", "hey girl",
  "(hello|coucou|salut|hey|hi|yo) toi", "como esta?s?", "que tal",
];
const SURNOM = new RegExp(`(^|[^\\p{L}])(${SURNOMS.join("|")})(?=$|[^\\p{L}])`, "iu");
// Une lettre répétée trois fois ou plus dans un mot (« Lenaaa », « hellooo », « superrr »).
const ETIRE = /(\p{L})\1{2,}/u;

// Une marque peut s'écrire avec une lettre triplée (25 décembre 2026 : des mails refusés à cause du
// nom de la marque ou de son produit). Passent, sans rien demander : un sigle (« AAA », « bbb ») et
// un nom à majuscule qui COMMENCE par des consonnes triplées (« Grrrmousse »).
const SIGLE = /^(?:(\p{Lu})\1\1|([bcdgjklnpqtvwx])\2\2)$/u;
const DEBUT_CONSONNES = /^[^aeiouyàâäéèêëîïôöùûüœæ]+(?=[aeiouyàâäéèêëîïôöùûüœæ])/iu;
const nomDeMarque = (w) => SIGLE.test(w) || (/^\p{Lu}/u.test(w) && !ETIRE.test(w.replace(DEBUT_CONSONNES, "")));
// Le mot salué (« Hello Lenaaa ») n'est jamais excusé, même si c'est le nom d'un compte.
const SALUE = /(?:^|[^\p{L}])(?:hello|coucou|salut|hey|hi|yo|bonjour|bonsoir|merci)[\s,!]+$/iu;

/** Les mots aux lettres étirées d'un texte, chacun une fois, sans les noms propres évidents. */
export function motsEtires(texte) {
  // Les adresses, les @ et les liens ne comptent pas (« www »), ni un mot cité entre guillemets.
  const t = String(texte ?? "").replace(/\S*@\S+|\b(?:https?:\/\/|www\.)\S+/gi, " ").replace(/«[^«»\n]{1,40}»/g, " ");
  return [...new Set([...t.matchAll(/\p{L}+/gu)].map((m) => m[0]).filter((w) => ETIRE.test(w) && !nomDeMarque(w)))];
}

/**
 * Ce qui ne va pas dans le ton, en clair, ou null. `marques` : des noms de marques du carnet, dont
 * les lettres triplées sont normales (« Sweeet Déco »), sauf juste après un salut.
 */
export function tonFamilier(texte, marques = []) {
  const t = String(texte ?? "");
  const s = SURNOM.exec(t);
  if (s) return `« ${s[2]} »`;
  const connus = new Set(marques.join(" ").toLowerCase().split(/[^\p{L}]+/u).filter((w) => ETIRE.test(w)));
  const salue = (w) => [...t.matchAll(new RegExp(`(?<!\\p{L})${w}(?!\\p{L})`, "gu"))].some((m) => SALUE.test(t.slice(0, m.index)));
  const mot = motsEtires(t).find((w) => !connus.has(w.toLowerCase()) || salue(w));
  if (mot) return `« ${mot} » (lettres étirées)`;
  return null;
}

// ── Zéro remplissage dans les messages à Marc (demande de Marc, 1er décembre 2026 : « qu'il ne
// parle pas pour rien, qu'il aille à l'essentiel ») ─────────────────────────────────────
// Retire les lignes vides de sens en tête (« Bien reçu ! », « C'est noté. ») et en fin
// (« N'hésite pas… », « Je reste dispo », « Bonne journée »). Seulement pour les messages À Marc,
// jamais pour un texte à envoyer (mail, WhatsApp, à copier). Un message fait d'une seule de ces
// lignes reste tel quel (ce peut être toute la réponse).
const DEBUT_VIDE = /^\s*(bien re[çc]u|re[çc]u|compris|c'est not[ée]|not[ée]|parfait|top|super|d'accord|ok|tr[eè]s bien|entendu|avec plaisir|bonne question)\s*[!.,:…]*\s*$/i;
const FIN_VIDE = /^\s*(n'h[ée]site (pas|surtout pas)\b.*|je reste (dispo|disponible|[àa] ta disposition)\b.*|(dis|fais)[- ]moi si (tu as besoin|besoin|[çc]a te va)\b.*|bonne (journ[ée]e|soir[ée]e|fin de journ[ée]e)\b.*|[àa] (ta|votre) disposition\b.*|j'esp[eè]re que [çc]a (t'aide|aide)\b.*)\s*$/i;

export function sansRemplissage(texte) {
  const lignes = String(texte ?? "").split("\n");
  const pleines = () => lignes.filter((l) => l.trim()).length;
  while (pleines() > 1 && lignes.length && (DEBUT_VIDE.test(lignes[0]) || !lignes[0].trim())) {
    if (lignes[0].trim() && pleines() <= 1) break;
    lignes.shift();
  }
  while (pleines() > 1 && lignes.length && (FIN_VIDE.test(lignes[lignes.length - 1]) || !lignes[lignes.length - 1].trim())) lignes.pop();
  return lignes.join("\n").replace(/\n+$/, "");
}


// ── La cuisine interne hors des messages à Marc (demande de Marc, 13 décembre 2026) ──────────
// Ses points étaient pleins d'ids (« fil 1a26545d8f100d45 », « tâche 88aa776b »,
// « brouillon r-8404… ») et d'adresses entre parenthèses : ça ne lui sert à rien sur son
// téléphone, ça reste dans le journal. Les lignes `Bouton :`, les liens et les blocs de code ne
// sont pas touchés (leurs ids servent aux boutons). Une adresse seule dans une phrase reste
// (« adresse à remplacer : presse@… »), seule celle rangée entre parenthèses part.
const HEX = "(?=[0-9a-f]*\\d)[0-9a-f]";
const UUID = new RegExp(`\\b${HEX}{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\b`, "gi");
const FIL = new RegExp(`,?\\s*\\b(?:fil|thread)\\s+(?:(?:talent|partnerships)@\\S*\\s+)?${HEX}{12,20}\\b`, "gi");
const ID_APRES_MOT = new RegExp(`\\b(t[âa]che|proposition|brouillon|collab|contact|facture|relance)\\s+${HEX}{8}\\b(?!-)`, "gi");
const BROUILLON_R = /(\b[Bb]rouillon)?\s*\br-\d{6,}/g;
const MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;

function nettoyerParentheses(ligne) {
  return ligne.replace(/\(([^()]*)\)/g, (tout, dedans) => {
    if (!MAIL.test(dedans)) return tout;
    const reste = dedans.split(/\s*,\s*/).filter((m) => m.trim() && !MAIL.test(m)).join(", ");
    return reste ? `(${reste})` : "";
  });
}

export function sansCuisine(texte) {
  let code = false;
  return String(texte ?? "").split("\n").map((ligne) => {
    if (/^\s*```/.test(ligne)) { code = !code; return ligne; }
    if (code || /^\s*Bouton\s*:/i.test(ligne)) return ligne;
    // Les liens d'abord mis de côté, pour ne pas abîmer leurs ids.
    const liens = [];
    let l = ligne.replace(/https?:\/\/\S+/g, (u) => `\u0000${liens.push(u) - 1}\u0000`);
    l = l.replace(UUID, "").replace(FIL, "").replace(BROUILLON_R, (_, mot) => mot ?? "").replace(ID_APRES_MOT, "$1");
    // Ce qui ne restait que pour porter l'id : « (tâche) », « (proposition) ».
    l = l.replace(/\s*\(\s*(?:t[âa]che|proposition|brouillon|collab|contact)\s*\)/gi, "");
    l = nettoyerParentheses(l);
    l = l.replace(/\(\s*[,;:]?\s*\)/g, "").replace(/\(\s*,\s*/g, "(").replace(/\s*,\s*\)/g, ")")
      .replace(/\s+([,.)])/g, "$1").replace(/,\s*,/g, ",").replace(/ {2,}/g, " ").replace(/\s+$/, "");
    return l.replace(/\u0000(\d+)\u0000/g, (_, i) => liens[Number(i)]);
  }).join("\n");
}

// ── Les tics d'écriture IA (demande de Marc, 10 décembre 2026 : deux créateurs trouvent que les
// messages « font IA ») ───────────────────────────────────────────────────────────────────────
// Adapté de blader/humanizer (licence MIT, Siqi Chen) pour le français et pour WhatsApp et les DM.
// Seulement les tics que Marc n'écrit jamais à un créateur : le reste (rythme, contrastes, phrases
// en trois temps) se juge à la relecture, voir fiches/voix.md, « La relecture anti-IA ».
export const FORMULES_IA = [
  "j'esp[eè]re que (ce|mon) (message|mail) (te|vous) trouve",
  "n'h[ée]site[sz]? pas [àa] (revenir vers moi|me recontacter|me solliciter)",
  "si (tu as|vous avez) la moindre question",
  "je reste [àa] (ta|votre) (enti[eè]re )?disposition",
  "dans l'attente de (ton|votre) retour",
  "(je te|je vous) remercie par avance",
  "il est (important|essentiel|crucial) de (noter|souligner|rappeler)",
  "il convient de",
  "en (somme|d[ée]finitive)",
  "force est de constater",
  "(une|un) (v[ée]ritable|vrai) (atout|game[- ]changer|p[ée]pite|levier)",
  "au c(oe|œ)ur de (ton|ta|tes|votre|vos|notre|nos)",
  "(sublimer|sublime) (ton|ta|tes|votre|vos)",
  "plonge[rz]? (au c(oe|œ)ur|dans l'univers)",
  "(parfaite|parfaitement) (align[ée]e?s?|en phase) avec",
  "(une|cette) (belle|superbe|magnifique) (opportunit[ée]|aventure)",
  "je pr[ée]f[eè]re [êe]tre (franc|franche|honn[êe]te|transparente?|claire?)",
  "pour [êe]tre (tout [àa] fait |totalement |parfaitement )?(franc|franche|honn[êe]te|transparente?)",
  "en toute (transparence|franchise|honn[êe]tet[ée])",
  "merci d'avoir pris le temps de",
  "je comprends (tout [àa] fait|parfaitement|totalement)",
];
const FORMULE_IA = new RegExp(`(^|[^\\p{L}])(${FORMULES_IA.join("|")})(?=$|[^\\p{L}])`, "iu");
const EMOJI = /\p{Extended_Pictographic}/gu;

/** Le tic d'écriture IA trouvé dans un texte à envoyer, en clair, ou null. */
export function ticsIA(texte) {
  const t = String(texte ?? "").replace(/[’ʼ]/g, "'");
  if (/\*\*|__|^\s*#{1,6}\s/m.test(t)) return "mise en forme de chatbot (gras en **, titre en #)";
  if (/^\s*[-•*]\s.*\n\s*[-•*]\s/m.test(t)) return "liste à puces";
  const f = FORMULE_IA.exec(t);
  if (f) return `« ${f[2]} »`;
  const emojis = t.match(EMOJI) ?? [];
  if (emojis.length > 2) return `${emojis.length} emojis (Marc en met un, deux au plus)`;
  return null;
}

// ── Talent managers, pas une agence (Marc et Gianni, 1er janvier 2027) ───────────────────────────
// Un WhatsApp qui présente TTP comme une agence ne part pas. COPIE de _shared/talentManager.ts.
const PETITE = "(petite |jeune |vraie )?";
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
const EN_AGENCE = new RegExp(`(^|[^\\p{L}])(${PRESENTATION_AGENCE.join("|")})(?=$|[^\\p{L}])`, "iu");

/** Sans ce qu'on cite de quelqu'un d'autre, sauf si tout le texte est entre guillemets. */
function sansCitation(t) {
  const r = t.replace(/^\s*>.*$/gm, " ").replace(/«[^»]{0,300}»|"[^"\n]{0,300}"/g, " ");
  return (r.match(/\p{L}{2,}/gu)?.length ?? 0) > 3 ? r : t;
}

/** Le passage qui présente TTP comme une agence, tel qu'écrit, ou null. */
export function presenteEnAgence(texte) {
  const t = sansCitation(String(texte ?? "")).replace(/[’ʼ]/g, "'").replace(/\S+@\S+|\b(?:https?:\/\/|www\.)\S+/gi, " ").replace(/[ \t\u00a0]+/g, " ");
  return EN_AGENCE.exec(t)?.[2] ?? null;
}

/** Ce qui empêche un texte de partir au nom de Marc (ton familier, tic IA, TTP présenté en agence), en clair, ou null. */
export function tonAReprendre(texte) {
  const familier = tonFamilier(texte);
  if (familier) return `ton trop familier, ${familier}`;
  const tic = ticsIA(texte);
  if (tic) return `ça fait IA, ${tic}`;
  const agence = presenteEnAgence(texte);
  return agence ? `« ${agence} », alors que Marc se présente en talent manager` : null;
}
