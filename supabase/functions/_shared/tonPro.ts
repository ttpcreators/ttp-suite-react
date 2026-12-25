// ============================================================================
// _shared/tonPro.ts : le ton de l'agence, sans familiarités (règle de Marc, 1er décembre 2026 :
// « plus de hello ma belle, hello toi, hello Lenaaa, hellooo la star, como estaaaa »).
// Un message de l'agence à un créateur ou à une marque reste chaleureux mais pro : « Hello Léa, »
// ou « Bonjour Léa, », jamais un surnom, une lettre étirée ou une formule pour rire.
// Copie dans agents/alfred/texte.mjs (tonFamilier) pour les WhatsApp : à garder identique.
// Logique PURE, testée par tonPro.test.ts.
// ============================================================================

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
const nomDeMarque = (w: string) => SIGLE.test(w) || (/^\p{Lu}/u.test(w) && !ETIRE.test(w.replace(DEBUT_CONSONNES, "")));
// Le mot salué (« Hello Lenaaa ») n'est jamais excusé, même si c'est le nom d'un compte.
const SALUE = /(?:^|[^\p{L}])(?:hello|coucou|salut|hey|hi|yo|bonjour|bonsoir|merci)[\s,!]+$/iu;

/** Les mots aux lettres étirées d'un texte, chacun une fois, sans les noms propres évidents. */
export function motsEtires(texte: string): string[] {
  // Les adresses, les @ et les liens ne comptent pas (« www »), ni un mot cité entre guillemets.
  const t = String(texte ?? "").replace(/\S*@\S+|\b(?:https?:\/\/|www\.)\S+/gi, " ").replace(/«[^«»\n]{1,40}»/g, " ");
  return [...new Set([...t.matchAll(/\p{L}+/gu)].map((m) => m[0]).filter((w) => ETIRE.test(w) && !nomDeMarque(w)))];
}

/**
 * Ce qui ne va pas dans le ton, en clair, ou null. `marques` : des noms de marques du carnet, dont
 * les lettres triplées sont normales (« Sweeet Déco »), sauf juste après un salut.
 */
export function tonFamilier(texte: string, marques: string[] = []): string | null {
  const t = String(texte ?? "");
  const s = SURNOM.exec(t);
  if (s) return `« ${s[2]} »`;
  const connus = new Set(marques.join(" ").toLowerCase().split(/[^\p{L}]+/u).filter((w) => ETIRE.test(w)));
  const salue = (w: string) => [...t.matchAll(new RegExp(`(?<!\\p{L})${w}(?!\\p{L})`, "gu"))].some((m) => SALUE.test(t.slice(0, m.index)));
  const mot = motsEtires(t).find((w) => !connus.has(w.toLowerCase()) || salue(w));
  if (mot) return `« ${mot} » (lettres étirées)`;
  return null;
}

export const refusTon = (texte: string, marques: string[] = []): string | null => {
  const f = tonFamilier(texte, marques);
  return f
    ? `Brouillon non créé : ton trop familier, ${f}. Règle de Marc : « Hello Léa, » ou « Bonjour Léa, », jamais de surnom (ma belle, la star, toi), de lettres étirées ou de formule pour rire. Réécris sobrement.`
    : null;
};
