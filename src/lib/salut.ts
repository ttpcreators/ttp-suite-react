/*
 * L'emoji à la fin des titres d'accueil (Marc, 29 déc. 2026) : « Aujourd'hui » côté agence, « Bonjour »
 * côté créateur. Sur iPhone, c'est l'emoji d'Apple.
 */

/** Le soleil en journée, la lune le soir et la nuit. */
export function emojiDuJour(heure: number = new Date().getHours()): string {
  return heure >= 6 && heure < 20 ? "☀️" : "🌙";
}

export const EMOJI_BONJOUR = "👋";
