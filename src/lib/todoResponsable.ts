/*
 * Tâches · « Qui s'en charge » (SQL 2026-12-20-taches-responsable) : règles pures.
 *
 * Chaque tâche a un responsable (todos.assignee : un compte de l'agence ou une freelance) ou
 * personne : elle est « Libre », celui qui a le temps la prend. todos.assigned_by dit qui l'a
 * donnée (ou prise). Une tâche écrite par un créateur n'a pas de responsable : c'est la sienne.
 * L'accès à la base vit dans todoResponsableDb.ts.
 */

export type Personne = { user_id: string; nom: string; genre: "agence" | "freelance" };

export type AvecResponsable = {
  source?: string | null;
  done?: boolean | null;
  assignee?: string | null;
  assigned_by?: string | null;
};

/** Filtre « Qui » de la page Tâches : tout le monde, moi, libres, données par moi, ou une personne. */
export type FiltreQui = "tous" | "moi" | "libres" | "donnees" | `u:${string}`;

/** La colonne existe-t-elle sur cette ligne (SQL lancé) ? Sinon, rien n'est affiché. */
export const aLaColonne = (r: object): boolean => "assignee" in r;

/** Une tâche du créateur (sa propre to-do) : pas de responsable dans l'agence. */
export const tacheDuCreateur = (r: AvecResponsable): boolean => r.source === "creator";

export const estLibre = (r: AvecResponsable): boolean => !tacheDuCreateur(r) && !r.assignee;

/** Prénom d'un compte (liste de taches_personnes), « Quelqu'un » s'il n'y est plus. */
export function nomDe(id: string | null | undefined, personnes: readonly Personne[]): string {
  if (!id) return "";
  return personnes.find((p) => p.user_id === id)?.nom || "Quelqu'un";
}

/**
 * Ce que montre une ligne : « Libre », « Gianni », et « de Marc » quand quelqu'un d'autre l'a
 * donnée. Pas de « de … » quand la personne l'a créée ou prise elle-même.
 */
export function libelleResponsable(
  r: AvecResponsable,
  personnes: readonly Personne[],
): { qui: string; de: string | null; libre: boolean } | null {
  if (tacheDuCreateur(r)) return null;
  if (!r.assignee) return { qui: "Libre", de: null, libre: true };
  const de = r.assigned_by && r.assigned_by !== r.assignee ? nomDe(r.assigned_by, personnes) : null;
  return { qui: nomDe(r.assignee, personnes), de, libre: false };
}

export function filtrerQui<T extends AvecResponsable>(rows: readonly T[], filtre: FiltreQui, moi: string | null): T[] {
  if (filtre === "tous") return [...rows];
  if (filtre === "libres") return rows.filter(estLibre);
  if (!moi && (filtre === "moi" || filtre === "donnees")) return [];
  if (filtre === "moi") return rows.filter((r) => r.assignee === moi);
  if (filtre === "donnees") return rows.filter((r) => donneeParMoi(r, moi));
  const id = filtre.slice(2);
  return rows.filter((r) => r.assignee === id);
}

/** Donnée par moi à quelqu'un d'autre (pas Libre). */
export const donneeParMoi = (r: AvecResponsable, moi: string | null): boolean =>
  !!moi && r.assigned_by === moi && !!r.assignee && r.assignee !== moi;

/** Mon espace : mes tâches à faire, celles que j'ai données, les libres (ouvertes seulement). */
export function mesTaches<T extends AvecResponsable>(rows: readonly T[], moi: string | null) {
  const ouvertes = rows.filter((r) => !r.done);
  return {
    aFaire: moi ? ouvertes.filter((r) => r.assignee === moi) : [],
    donnees: ouvertes.filter((r) => donneeParMoi(r, moi)),
    libres: ouvertes.filter(estLibre),
  };
}

/** Options du choix « Qui s'en charge » : moi d'abord, puis l'équipe, puis les freelances, puis Libre. */
export function optionsResponsable(personnes: readonly Personne[], moi: string | null): { value: string; label: string }[] {
  const moiP = personnes.find((p) => p.user_id === moi);
  const autres = personnes.filter((p) => p.user_id !== moi);
  return [
    ...(moiP ? [{ value: moiP.user_id, label: `Moi (${moiP.nom})` }] : []),
    ...autres.filter((p) => p.genre === "agence").map((p) => ({ value: p.user_id, label: p.nom })),
    ...autres.filter((p) => p.genre === "freelance").map((p) => ({ value: p.user_id, label: `${p.nom} (freelance)` })),
    { value: LIBRE, label: "Libre : celui qui a le temps" },
  ];
}

/** Valeur du choix pour « Libre » (un Select ne garde pas null). */
export const LIBRE = "__libre__";

/** Message clair pour un refus de la base. */
export function erreurResponsable(message: string): string {
  if (/createur_non_assigne/.test(message)) return "Cette freelance ne suit pas ce créateur : choisis quelqu'un d'autre";
  if (/responsable_invalide/.test(message)) return "Cette personne n'a plus accès à l'app";
  if (/deja_prise/.test(message)) return "Quelqu'un vient de la prendre";
  return "Erreur, réessaie";
}
