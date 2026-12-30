/**
 * Démarrage de l'app quand le réseau manque (règles pures, sans React ni Supabase).
 *
 * Un compte agence s'ouvre sur la copie gardée sur l'appareil (viewCopy.ts, sessionHorsLigne.ts).
 * Un créateur n'en a pas : sans ces règles, il restait devant des blocs gris, puis sur l'écran de
 * connexion une fois sa session expirée, comme s'il avait été déconnecté.
 */
import { lireSessionGardee } from "./sessionHorsLigne";

/** Temps laissé au chargement avant de dire ce qui se passe. */
export const ATTENTE_HORS_LIGNE_MS = 1_200;
export const ATTENTE_SILENCE_MS = 8_000;
/** Toujours rien : on le dit franchement, avec une sortie (Se déconnecter). */
export const ATTENTE_ABANDON_MS = 25_000;
/** Déconnexion : temps laissé au serveur, puis l'appareil oublie la session tout seul. */
export const DELAI_DECONNEXION_MS = 4_000;
/** Lecture du profil : sans réponse au bout de ce temps, on recommence. */
export const DELAI_PROFIL_MS = 10_000;

export function delaiAvantMessage(enLigne: boolean): number {
  return enLigne ? ATTENTE_SILENCE_MS : ATTENTE_HORS_LIGNE_MS;
}

/**
 * Pas de session alors que l'appareil en garde une : le réseau a manqué pour la rafraîchir.
 * (Refusée par le serveur, Supabase l'aurait effacée : là, on demande bien de se reconnecter.)
 */
export function sessionEnAttente(session: unknown, gardee: string | null | undefined): boolean {
  return !session && lireSessionGardee(gardee) !== null;
}

export type RaisonAttente = "hors-ligne" | "lent" | "echec";

export function raisonAttente(enLigne: boolean, echec: boolean): RaisonAttente {
  if (!enLigne) return "hors-ligne";
  return echec ? "echec" : "lent";
}

/** Titre et phrase de l'écran (clés de traduction). */
export const TEXTES_ATTENTE: Record<RaisonAttente, { titre: string; texte: string }> = {
  "hors-ligne": { titre: "Pas de connexion", texte: "Ton espace s'ouvre dès que le réseau revient." },
  lent: { titre: "Ça met du temps à répondre", texte: "Ton réseau est peut-être faible. On continue d'essayer." },
  echec: { titre: "Impossible d'ouvrir ton espace", texte: "Réessaie dans un instant." },
};
