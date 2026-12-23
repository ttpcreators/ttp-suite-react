/**
 * Écriture du journal d'accompagnement d'un créateur (blob agence `creatorJournal`, carte
 * « Journal » de sa fiche). Une fois le journal enregistré, les pages sont relues tout de suite :
 * le bloc « Où on en est » et la phrase d'alerte de la même fiche lisent ce journal dans l'état
 * partagé, qui sans cela ne se relit qu'au passage suivant (20 s) et laissait croire que
 * l'échange n'était pas noté.
 * Testé par creatorJournalDb.test.ts.
 */
import { mergeAppStateKey } from "./appState";
import { JOURNAL_KEY, type JournalEntry } from "./creatorTracking";
import { refreshNow } from "./useLive";

/** Enregistre le journal de CE créateur seulement (fusion côté base). true : c'est écrit. */
export async function enregistrerJournal(cle: string, liste: JournalEntry[]): Promise<boolean> {
  const ok = await mergeAppStateKey(JOURNAL_KEY, { [cle]: liste });
  if (ok) refreshNow();
  return ok;
}
