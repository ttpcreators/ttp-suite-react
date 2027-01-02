/**
 * Écriture du journal d'accompagnement d'un créateur (blob agence `creatorJournal`, carte
 * « Journal » de sa fiche). Une fois le journal enregistré, les pages sont relues tout de suite :
 * le bloc « Où on en est » et la phrase d'alerte de la même fiche lisent ce journal dans l'état
 * partagé, qui sans cela ne se relit qu'au passage suivant (20 s) et laissait croire que
 * l'échange n'était pas noté.
 * Alfred range aussi ses points dans ce journal (janvier 2027) : il est relu juste avant d'écrire,
 * pour qu'une fiche ouverte depuis ce matin n'efface pas le point noté à midi.
 * Testé par creatorJournalDb.test.ts.
 */
import { getAppStateKey, mergeAppStateKey } from "./appState";
import { JOURNAL_KEY, type JournalEntry } from "./creatorTracking";
import { refreshNow } from "./useLive";

const pareil = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Le journal à écrire : ce qui a été ajouté, changé ou supprimé ICI depuis `depart` (ce que la fiche
 * montrait) l'emporte, tout le reste suit `base` (ce que la base contient maintenant).
 */
export function fusionnerJournal(depart: readonly JournalEntry[], ici: readonly JournalEntry[], base: readonly JournalEntry[]): JournalEntry[] {
  const avant = new Map(depart.map((x) => [x.id, x]));
  const miens = new Map(ici.map((x) => [x.id, x]));
  const touche = (x: JournalEntry) => !pareil(x, avant.get(x.id));
  const neufs = ici.filter((x) => touche(x) && !base.some((y) => y.id === x.id));
  const gardes = base.filter((x) => miens.has(x.id) || !avant.has(x.id)).map((x) => {
    const mien = miens.get(x.id);
    return mien && touche(mien) ? mien : x;
  });
  return [...neufs, ...gardes];
}

/**
 * Enregistre le journal de CE créateur seulement (fusion côté base), sans perdre ce qu'un autre a noté depuis
 * `depart`. Rend le journal écrit ; null : la base a refusé, rien n'est enregistré.
 */
export async function enregistrerJournal(cle: string, liste: JournalEntry[], depart: readonly JournalEntry[]): Promise<JournalEntry[] | null> {
  const enBase = ((await getAppStateKey(JOURNAL_KEY, true)) as Record<string, JournalEntry[]> | undefined)?.[cle];
  const ecrit = fusionnerJournal(depart, liste, Array.isArray(enBase) ? enBase : []);
  if (!(await mergeAppStateKey(JOURNAL_KEY, { [cle]: ecrit }))) return null;
  refreshNow();
  return ecrit;
}
