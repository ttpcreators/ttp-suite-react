// ============================================================================
// _shared/tacheDiscrete.ts : prévenir AU MOMENT D'ÉCRIRE une tâche visible qui en dit trop
// (logique PURE, testée par tacheDiscrete.test.ts).
// ----------------------------------------------------------------------------
// Même détection que la règle tache_indiscrete du contrôle quotidien (controleCreateurs.ts :
// indiscretionsTache) : un autre créateur du roster, une adresse mail hors agence, un
// montant, un taux de commission. Deux usages (décision de Marc du 29/11) :
//   - l'app (formulaire et fiche d'une tâche de la To-do) : un avertissement en ligne, avec
//     « Passer en interne » ; rien n'est bloqué ;
//   - le connecteur (creer_tache, creer_element, modifier_element : chemin d'Alfred et de
//     Gianni) : la tâche est écrite en interne, et le résultat dit pourquoi et comment la
//     rendre visible.
// Le texte dit QUOI (« une adresse mail, un montant »), jamais la valeur trouvée.
// ============================================================================

import { ditIndiscretions, indiscretionsTache, nomsTache, type CcTodo, type Indiscretion } from "./controleCreateurs.ts";

/** Ce qu'on écrit sur une tâche (titre, détail, points, sous-tâches, créateurs), tel qu'il
 *  arrive (formulaire, champs d'un outil) : chaque valeur est relue comme du texte. */
export type TacheEcrite = { text?: unknown; descr?: unknown; progress?: unknown; subtasks?: unknown; creator?: unknown; creators?: unknown };

/** Lu comme une tâche du contrôle (les fonctions de controleCreateurs.ts relisent tout en texte). */
const commeTache = (t: TacheEcrite): CcTodo => ({ text: null, ...(t as Partial<CcTodo>), id: "", done: false });
export type AlerteTache = { trouve: Indiscretion[]; autres: string[]; dit: string };

/**
 * Ce que la tâche dirait de trop aux créateurs qui la liraient, sinon null. À n'appeler que
 * pour une tâche qui serait visible (l'appelant le sait : case cochée, valeur par défaut).
 * Sans créateur, personne ne la lit : null.
 */
export function alerteTache(t: TacheEcrite, roster: string[], titleCase: (s: string) => string = (s) => s): AlerteTache | null {
  const tache = commeTache(t);
  if (!nomsTache(tache).length) return null;
  const v = indiscretionsTache(tache, roster);
  return v.trouve.length ? { ...v, dit: ditIndiscretions(v, titleCase) } : null;
}

/** Une tâche de l'agence est-elle lue par ses créateurs (case « Visible », ou demandée) ? Même règle que todos_read. */
export const tacheAgenceLue = (t: { source?: unknown; visible_createur?: unknown; pour_createur?: unknown } & TacheEcrite): boolean =>
  nomsTache(commeTache(t)).length > 0 && (t.source !== "agency" || t.visible_createur === true || t.pour_createur === true);

/** Champs qui font lire la tâche par le créateur ou changent ce qu'il y lit. */
const CHAMPS_LUS = ["text", "descr", "progress", "subtasks", "creator", "creators", "visible_createur", "pour_createur", "source"] as const;

/**
 * modifier_element sur une tâche : faut-il la (re)passer en interne ? Oui si, après la
 * modification, une tâche de l'agence serait lue par ses créateurs avec un passage de trop,
 * ET que la modification la rend visible ou change ce qu'il y lit. Une modification qui ne
 * touche ni au texte, ni aux créateurs, ni à la visibilité (échéance, statut…) ne la cache
 * pas : `alerte` est alors rendue seule, pour le signaler.
 */
export function verdictModification(
  avant: Record<string, unknown>,
  champs: Record<string, unknown>,
  roster: string[],
  titleCase?: (s: string) => string,
): { interne: boolean; alerte: AlerteTache | null } {
  const apres = { ...avant, ...champs } as Record<string, unknown> & TacheEcrite;
  if (apres.source !== "agency" || !tacheAgenceLue(apres)) return { interne: false, alerte: null };
  const alerte = alerteTache(apres, roster, titleCase);
  if (!alerte) return { interne: false, alerte: null };
  const touche = CHAMPS_LUS.some((k) => k in champs);
  return { interne: touche, alerte };
}

/** Champs à écrire pour rendre la tâche interne (les deux cases à false, comme « Passer en interne » de l'app). */
export const CHAMPS_INTERNE = { visible_createur: false, pour_createur: false } as const;

/** Les créateurs d'une tâche écrite (`creator` puis `creators`), sans doublon. */
export const nomsEcrits = (t: TacheEcrite): string[] => nomsTache(commeTache(t));

/** « Zoé Fictive », « Zoé Fictive et Lina Exemple », « 3 créateurs ». */
const qui = (noms: string[], titleCase: (s: string) => string) =>
  noms.length > 2 ? `${noms.length} créateurs` : noms.map(titleCase).join(" et ") || "le créateur";

/**
 * Phrase du résultat d'un outil du connecteur : pourquoi la tâche est interne et comment la
 * rendre visible. `id` : l'id de la tâche (pour modifier_element), s'il est connu.
 */
export function phraseInterne(alerte: AlerteTache, noms: string[], titleCase: (s: string) => string = (s) => s, id?: string): string {
  const cible = id ? `table todos, id ${id}` : "table todos";
  return `Tâche gardée interne : elle contient ${alerte.dit}, que ${qui(noms, titleCase)} ${noms.length > 1 ? "ne doivent" : "ne doit"} pas lire. Pour la rendre visible : retire ce passage du titre ou du détail (modifier_element, ${cible}, champs text ou descr), puis modifier_element avec visible_createur true.`;
}

/** Ligne d'avertissement quand la tâche reste visible (modification sans rapport avec le texte). */
export function phraseAVoir(alerte: AlerteTache, noms: string[], titleCase: (s: string) => string = (s) => s): string {
  return `Attention : cette tâche, visible par ${qui(noms, titleCase)}, contient ${alerte.dit}. Retire ce passage, ou rends-la interne (modifier_element, visible_createur false et pour_createur false).`;
}
