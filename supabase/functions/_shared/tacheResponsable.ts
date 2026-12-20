// ============================================================================
// _shared/tacheResponsable.ts : « qui s'en charge » d'une tâche, pour le connecteur
// (creer_tache, taches, assigner_tache). Règles pures, testées par
// src/lib/tacheResponsableMcp.test.ts. La base (SQL 2026-12-20-taches-responsable) garde
// le dernier mot : une freelance ne reçoit jamais une tâche d'un créateur qu'elle ne suit pas.
// ============================================================================

export type PersonneMcp = { user_id: string; nom: string; freelance: boolean };

const plat = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

/** « moi », « libre », un prénom de l'équipe. Inconnu : message avec les prénoms possibles. */
export function resoudrePour(
  pour: string,
  personnes: readonly PersonneMcp[],
  moi: string,
): { assignee: string | null } | { erreur: string } {
  const p = plat(pour);
  if (["moi", "me", "je"].includes(p)) return { assignee: moi };
  if (["libre", "personne", "tout le monde", "celui qui a le temps"].includes(p)) return { assignee: null };
  const trouves = personnes.filter((x) => plat(x.nom) === p || plat(x.nom).split(/\s+/)[0] === p);
  if (trouves.length === 1) return { assignee: trouves[0].user_id };
  const noms = personnes.map((x) => x.nom).join(", ");
  return { erreur: trouves.length ? `Plusieurs personnes s'appellent « ${pour} » : écris le nom complet (${noms}).` : `Personne ne s'appelle « ${pour} ». Choix : moi, libre, ${noms}.` };
}

/** Titre « Prénom : … » (pistes d'Alfred) : la tâche va à ce prénom s'il est dans l'équipe. */
export function pourDuTitre(titre: string, personnes: readonly PersonneMcp[]): string | null {
  const m = /^\s*([^:]{2,30}?)\s*:\s/.exec(titre);
  if (!m) return null;
  const p = plat(m[1]);
  const trouves = personnes.filter((x) => !x.freelance && plat(x.nom) === p);
  return trouves.length === 1 ? trouves[0].user_id : null;
}

/** Ligne « qui » d'une tâche dans la liste : « · libre » ou « · pour Gianni (de Marc) ». */
export function ligneQui(
  t: { source?: unknown; assignee?: unknown; assigned_by?: unknown },
  nomDe: (id: string) => string,
): string {
  if (!("assignee" in t) || t.source === "creator") return "";
  if (!t.assignee) return " · libre";
  const de = t.assigned_by && t.assigned_by !== t.assignee ? ` (de ${nomDe(String(t.assigned_by))})` : "";
  return ` · pour ${nomDe(String(t.assignee))}${de}`;
}

/** Filtre « pour » de l'outil taches. */
export function garderPour(
  t: { source?: unknown; assignee?: unknown; assigned_by?: unknown },
  filtre: { libre: true } | { donneesPar: string } | { assignee: string } | null,
): boolean {
  if (!filtre) return true;
  if ("libre" in filtre) return t.source !== "creator" && !t.assignee;
  if ("donneesPar" in filtre) return t.assigned_by === filtre.donneesPar && !!t.assignee && t.assignee !== filtre.donneesPar;
  return t.assignee === filtre.assignee;
}

/** Refus de la base, en clair. */
export function erreurBase(message: string): string {
  if (/createur_non_assigne/.test(message)) return "Cette freelance ne suit pas ce créateur : choisis quelqu'un d'autre.";
  if (/responsable_invalide/.test(message)) return "Cette personne n'a pas (ou plus) accès à l'app.";
  return message;
}
