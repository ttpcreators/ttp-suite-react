// ============================================================================
// texte.mjs : ce qui part chez quelqu'un d'autre que Marc ne contient QUE le message.
// Demande de Marc (2026-11-13) : dans un texte à copier (WhatsApp, DM, mail), aucune note qui lui
// est destinée (« À VÉRIFIER », « Note pour Marc », « Voici le message : », un « [prénom] » à
// compléter) : le destinataire comprendrait que le texte vient d'une IA. Même règle côté
// connecteur pour les brouillons Gmail (supabase/functions/_shared/texteDestinataire.ts).
// ============================================================================

/** Une ligne qui s'adresse à Marc et non au destinataire. */
const NOTE = /^\s*[(\[*_]*\s*(à vérifier|a verifier|à compléter|a completer|vigilance\s*:|(note|nb|n\.b\.|remarque|astuce)\s*(pour|à|a)\s+marc|pour marc\b|marc\s*:|stratégie\s*:|strategie\s*:|à adapter|a adapter|alfred\s*:)/i;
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

/** Ce qui ne va pas dans le ton, en clair, ou null. */
export function tonFamilier(texte) {
  const t = String(texte ?? "");
  const s = SURNOM.exec(t);
  if (s) return `« ${s[2]} »`;
  // Les adresses et les liens ne comptent pas (« www »).
  const mot = t.replace(/\S+@\S+|\b(?:https?:\/\/|www\.)\S+/gi, " ").split(/[^\p{L}]+/u).find((w) => ETIRE.test(w));
  if (mot) return `« ${mot} » (lettres étirées)`;
  return null;
}
