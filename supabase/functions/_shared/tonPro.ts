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

/** Ce qui ne va pas dans le ton, en clair, ou null. */
export function tonFamilier(texte: string): string | null {
  const t = String(texte ?? "");
  const s = SURNOM.exec(t);
  if (s) return `« ${s[2]} »`;
  // Les adresses et les liens ne comptent pas (« www »).
  const mot = t.replace(/\S+@\S+|\b(?:https?:\/\/|www\.)\S+/gi, " ").split(/[^\p{L}]+/u).find((w) => ETIRE.test(w));
  if (mot) return `« ${mot} » (lettres étirées)`;
  return null;
}

export const refusTon = (texte: string): string | null => {
  const f = tonFamilier(texte);
  return f
    ? `Brouillon non créé : ton trop familier, ${f}. Règle de Marc : « Hello Léa, » ou « Bonjour Léa, », jamais de surnom (ma belle, la star, toi), de lettres étirées ou de formule pour rire. Réécris sobrement.`
    : null;
};
