/**
 * Faire installer l'app et activer les notifications dès l'arrivée (règles PURES, testées par
 * notifIncitation.test.ts). Carte compacte en haut de l'Accueil de l'espace créateur
 * (src/components/notif-incitation.tsx), en deux temps :
 *   1. « installer » : iPhone hors écran d'accueil (Safari) : le push n'y marche pas tant que
 *      l'app n'est pas ajoutée à l'écran d'accueil (état `needs-install` de src/lib/push.ts) ;
 *   2. « activer » : notifications possibles sur cet appareil mais pas encore actives (iPhone
 *      installé, Android, ordinateur).
 * Rien quand elles sont actives, impossibles (navigateur incompatible), bloquées dans les
 * réglages du téléphone (un geste dans l'app n'y peut rien : le Menu › Réglages l'explique),
 * coupées exprès par le créateur (« Désactiver »), dans l'aperçu de l'agence, ou pendant
 * « Plus tard » (3 jours, sur cet appareil).
 *
 * Sans React ni Supabase : l'état vient de usePush (src/lib/push.ts).
 */

/** Même liste que PushState (src/lib/push.ts), recopiée pour garder ce module pur. */
export type EtatPush = "unsupported" | "needs-install" | "default" | "denied" | "enabled" | "disabled";

export type EtapeNotif = "installer" | "activer";

const JOUR_MS = 86_400_000;
/** « Plus tard » replie la carte pendant 3 jours. */
export const PLUS_TARD_NOTIF_MS = 3 * JOUR_MS;
/** Clé localStorage de « Plus tard » (date de fin, en millisecondes). */
export const CLE_PLUS_TARD_NOTIF = "ttp:notif-incitation:plus-tard";

/** Clé localStorage posée par usePush().disable (« Désactiver » de Menu › Réglages) et retirée
 *  par une activation réussie : notifications coupées exprès sur cet appareil. */
export const CLE_NOTIF_COUPEES = "ttp:push:coupees";

/** Date de fin à enregistrer quand le créateur touche « Plus tard ». */
export const finPlusTardNotif = (now = Date.now()): number => now + PLUS_TARD_NOTIF_MS;

/**
 * Lit la valeur gardée par « Plus tard ». null si absente, illisible, déjà passée ou plus loin
 * que 3 jours (valeur abîmée ou horloge changée : la carte ne disparaît jamais pour toujours).
 */
export function lirePlusTardNotif(raw: string | null | undefined, now = Date.now()): number | null {
  const n = Number(String(raw ?? "").trim());
  if (!raw || !Number.isFinite(n)) return null;
  if (n <= now || n - now > PLUS_TARD_NOTIF_MS) return null;
  return n;
}

export function etapeNotif(x: {
  /** État des notifications sur cet appareil ; null tant qu'il n'est pas lu (pas de clignotement). */
  etat: EtatPush | null;
  /** Aperçu de l'espace par l'agence. */
  apercu: boolean;
  /** Fin du masquage « Plus tard » (lirePlusTardNotif), null si aucun. */
  plusTardJusqua: number | null;
  /** Il les a coupées lui-même sur cet appareil (CLE_NOTIF_COUPEES) : on respecte son choix. */
  coupeesExpres?: boolean;
}, now = Date.now()): EtapeNotif | null {
  if (x.apercu || x.etat === null) return null;
  if (x.plusTardJusqua != null && now < x.plusTardJusqua) return null;
  if (x.etat === "needs-install") return "installer";
  if (x.etat === "default") return "activer";
  // Autorisées mais plus abonnées : abonnement perdu (on repropose), sauf s'il a touché « Désactiver ».
  if (x.etat === "disabled") return x.coupeesExpres ? null : "activer";
  return null;
}
