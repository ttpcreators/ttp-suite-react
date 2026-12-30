/** Demande d'ouvrir la feuille « Prévenir le créateur » (écoutée par PrevenirCreateurHost, monté une fois dans App). */
import { aPrevenir, type APrevenir } from "./prevenirCreateur";

export const EVENT_PREVENIR = "ttp:prevenir-createur";

/** Après une tâche cochée « Fait » : propose le message si la tâche s'y prête. */
export function proposerPrevenir(t: { text: string; creators?: readonly string[] | null; creator?: string | null }, roster: readonly string[]): void {
  const p = aPrevenir(t, roster);
  if (!p || typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<APrevenir>(EVENT_PREVENIR, { detail: p }));
}
