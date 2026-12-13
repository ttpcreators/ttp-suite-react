/**
 * Écrire une clé du blob agence sans effacer ce qu'un autre poste vient d'écrire
 * (idée 4 des « 20 idées du 13 décembre » : plus d'écrasement entre Marc et Gianni).
 *
 * Logique pure, sans React ni Supabase (testée dans `ecritureConditionnelle.test.ts`) ;
 * le branchement sur la base vit dans `appState.ts` (`updateAppStateKey`,
 * `saveAppStateKeyIf`, fonction SQL `app_state_set_si`).
 *
 * - `ecrireSurDernier` relit la clé, applique la modification et demande une écriture
 *   CONDITIONNELLE : la base n'écrit que si la clé vaut encore ce qui a été lu. Si un autre
 *   poste a écrit entre-temps, elle renvoie sa version et la modification y est réappliquée
 *   (3 fois au plus). L'ajout de Marc et celui de Gianni restent donc tous les deux.
 * - `diffObjet` donne les seules entrées changées d'un objet { id: valeur }, pour
 *   `mergeAppStateKey` (écriture par entrée).
 */

/** Réponse d'une écriture conditionnelle (fonction SQL app_state_set_si). */
export type ReponseSi = { ok: true } | { ok: false; actuel: unknown } | { erreur: true };

/** Issue d'une écriture : faite, abandonnée par la modification, refusée 3 fois, ou ratée. */
export type Issue<T> = { etat: "ok"; valeur: T } | { etat: "annule" } | { etat: "conflit"; actuel: unknown } | { etat: "erreur" };

/** Nombre d'essais avant d'abandonner quand la clé change à chaque fois. */
export const ESSAIS = 3;

/** Absente ou null : « pas de valeur » (la base traite les deux pareil). */
const sansNull = (v: unknown) => (v === null ? undefined : v);

/**
 * Relit, modifie, écrit sous condition ; recommence sur la version de l'autre poste.
 * `modifier` reçoit la valeur actuelle (undefined si absente) et rend la nouvelle valeur,
 * ou undefined pour renoncer (rien n'est écrit). Elle peut être appelée plusieurs fois :
 * elle ne doit rien faire d'autre que calculer.
 */
export async function ecrireSurDernier<T>(
  lire: () => Promise<unknown>,
  ecrireSi: (valeur: T, avant: unknown) => Promise<ReponseSi>,
  modifier: (actuel: unknown) => T | undefined,
  essais = ESSAIS,
): Promise<Issue<T>> {
  let actuel: unknown;
  try {
    actuel = sansNull(await lire());
  } catch {
    return { etat: "erreur" };
  }
  for (let i = 0; i < essais; i++) {
    const valeur = modifier(actuel);
    if (valeur === undefined) return { etat: "annule" };
    let r: ReponseSi;
    try {
      r = await ecrireSi(valeur, actuel);
    } catch {
      return { etat: "erreur" };
    }
    if ("erreur" in r) return { etat: "erreur" };
    if (r.ok) return { etat: "ok", valeur };
    actuel = sansNull(r.actuel);
  }
  return { etat: "conflit", actuel };
}

/** Texte stable d'une valeur JSON (clés triées) : deux objets égaux donnent le même texte. */
function stable(v: unknown): string {
  if (v === undefined || v === null) return "null";
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

/** Même valeur JSON, sans tenir compte de l'ordre des clés ; absente = null. */
export function memeValeur(a: unknown, b: unknown): boolean {
  return stable(a) === stable(b);
}

const objetOuVide = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** Entrées à poser (nouvelles ou changées) et à retirer pour passer de `avant` à `apres`. */
export function diffObjet(avant: unknown, apres: Record<string, unknown>): { set: Record<string, unknown>; remove: string[] } {
  const a = objetOuVide(avant);
  const set: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(apres)) if (!(k in a) || !memeValeur(a[k], v)) set[k] = v;
  const remove = Object.keys(a).filter((k) => !(k in apres));
  return { set, remove };
}
