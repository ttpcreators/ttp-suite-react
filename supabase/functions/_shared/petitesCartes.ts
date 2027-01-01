// ============================================================================
// _shared/petitesCartes.ts : les cartes qui n'ont rien à demander à Marc (1er janvier 2027). Sur 21
// jours, une vingtaine de cartes l'ont dérangé pour rien : une note à ranger sans sa source, des
// chiffres de kit vides, un lien Instagram que Marc a arrêté de proposer. Le refus dit quoi faire à
// la place. Règle PURE, testée par petitesCartes.test.ts. Ce qui engage l'agence garde sa carte.
// ============================================================================

import { str } from "./texteSur.ts";
import { memoireSure } from "./verrouAgent.ts";

export const CHIFFRES_VIDES = "aucun chiffre donné : cet outil écrit un chiffre, il n'en efface pas. Retirer un chiffre du media kit se fait dans la fiche du créateur, page Créateurs › Media kit : dis le à Marc en une ligne dans ton prochain point.";

/** Pourquoi cette carte est inutile, et quoi faire ; null si elle a lieu d'être. `raison` : ce que l'agent écrit à Marc. */
export function carteInutile(nom: string, a: Record<string, unknown>, raison: string): string | null {
  if (nom === "memoire_createur" && str(a.info) && !str(a.source) && memoireSure(a.info))
    return "cette note se range sans Marc dès que tu dis d'où elle vient. Appelle memoire_createur toi même avec `source` (« WhatsApp du 12/12 », « mail du 5/12 »), sans rien lui demander.";
  if (nom === "maj_chiffres_mediakit" && [a.abonnes, a.engagement, a.vues_moyennes, a.vues_story].every((v) => str(v, 40) === "")) return CHIFFRES_VIDES;
  if (nom === "lien_connexion_instagram" && !/\bmarc\b[^.\n]{0,40}\b(?:demande|veut|souhaite|a dit)/i.test(raison))
    return "Marc a arrêté la connexion Instagram le 27 décembre 2026, les stats viennent des captures d'écran. Réponds au créateur que ses captures suffisent (fiches/talents.md, « Les captures de stats remplissent le media kit »). Si Marc te demande lui même ce lien, écris le dans `contenu` (« Marc demande le lien de … »).";
  return null;
}
