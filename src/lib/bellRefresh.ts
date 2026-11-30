// ============================================================================
// bellRefresh.ts : le rythme de relecture de la cloche (notifications de l'agence).
// ----------------------------------------------------------------------------
// Avant (audit du 30/11) : 15 lectures de la base toutes les 20 s tant qu'on se servait de
// l'app. Maintenant, comme les pastilles du menu : au plus une fois par minute, tout de suite
// au retour dans l'app (useNotifications écoute visibilitychange), et peu après une action de
// l'utilisateur qui la concerne (facture, brief, rendez-vous, bug résolu, mail lu, réglages
// de la cloche…), signalée par signalBell depuis db.ts, appState.ts et quelques écritures
// directes. Sans React ni Supabase : testé par bellRefresh.test.ts.
// ============================================================================

/** Au plus une relecture par minute (le tick global passe toutes les 20 s). */
export const BELL_MIN_GAP_MS = 55_000;
/** Après une action : on laisse les écritures voisines finir, puis une seule relecture. */
export const BELL_SIGNAL_DELAY_MS = 1_500;

/** Tables lues par la cloche qu'une action dans l'app peut changer. */
export const BELL_TABLES: ReadonlySet<string> = new Set([
  "invoices",
  "briefs",
  "events",
  "error_log",
  "email_activity",
  "creator_mail_notes",
  "creator_mail_status_log",
  "creators",
]);

/**
 * Clés du blob agence lues par la cloche : ses réglages et les fins de contrat. Pas
 * `notifDismissed` : un effacement est déjà retiré de l'écran, le relire ne sert à rien.
 */
export const BELL_APP_KEYS: ReadonlySet<string> = new Set(["notifPrefs", "contractDeadlines"]);

/** La cloche doit-elle relire la base maintenant ? */
export function bellReadDue(s: { now: number; lastAt: number; forced: boolean }): boolean {
  return s.forced || s.now - s.lastAt >= BELL_MIN_GAP_MS;
}

const listeners = new Set<() => void>();

/** Une action a pu changer la cloche : une table écrite (ignorée si la cloche ne la lit pas), ou sans table (à relire). */
export function signalBell(table?: string): void {
  if (table !== undefined && !BELL_TABLES.has(table)) return;
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      /* un abonné en erreur ne bloque pas les autres */
    }
  }
}

/** Une clé du blob agence a été écrite (relecture seulement si la cloche la lit). */
export function signalBellKey(key: string): void {
  if (BELL_APP_KEYS.has(key)) signalBell();
}

/** S'abonne aux signaux (la cloche). Renvoie le désabonnement. */
export function onBellSignal(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
