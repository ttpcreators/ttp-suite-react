// ============================================================================
// _shared/tacheResponsable.ts : « qui s'en charge » d'une tâche, pour le connecteur
// (creer_tache, taches, assigner_tache). Règles pures, testées par
// src/lib/tacheResponsableMcp.test.ts. La base (SQL 2026-12-20-taches-responsable) garde
// le dernier mot : une freelance ne reçoit jamais une tâche d'un créateur qu'elle ne suit pas.
// ============================================================================

import { quiBouge } from "./aFaire.ts";

export type PersonneMcp = { user_id: string; nom: string; freelance: boolean };

const plat = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

/**
 * Alfred s'en charge (1er janvier 2027) : il suit ou il prépare, personne n'a rien à faire. Pas de compte
 * en face (il travaille avec celui de Marc) : cette étiquette, que l'app garde, sans responsable.
 */
export const TAG_ALFRED = "Claude · Alfred s'en charge";
export const estAAlfred = (t: { source?: unknown; assignee?: unknown; tag?: unknown }): boolean => t.source !== "creator" && !t.assignee && t.tag === TAG_ALFRED;

type Connexion = { agent?: boolean; nomAgent?: string | null; valideur?: string | null };

/** Un message LinkedIn part à la main. Un post, une page ou le profil de Marc, non. */
export const messageLinkedIn = (titre: string): boolean =>
  /\blinkedin\b/.test(plat(titre)) && /\b(ecrire|envoyer|messages?|relancer|contacter|recontacter|repondre|inviter|invitations?)\b/.test(plat(titre)) && !/\b(posts?|publier|publication|profil|page)\b/.test(plat(titre));

/**
 * Alfred note une tâche sans dire pour qui : le prénom du titre, Gianni pour un message LinkedIn à envoyer
 * (règle du 1er janvier 2027), Alfred pour un suivi ou une réponse à préparer ; null : pas de règle, le compte
 * de la connexion. Vaut pour sa connexion seulement (pas un second agent, pas le Claude d'un associé).
 */
export function parDefaut(ctx: Connexion, titre: string, equipe: readonly PersonneMcp[]): { assignee: string | null; alfred?: true } | null {
  const nomme = pourDuTitre(titre, equipe);
  if (nomme) return { assignee: nomme };
  if (ctx.agent !== true || ctx.nomAgent || ctx.valideur) return null;
  const gianni = messageLinkedIn(titre) ? resoudrePour("Gianni", equipe, "") : null;
  if (gianni && "assignee" in gianni) return gianni;
  return quiBouge(titre) === "alfred" ? { assignee: null, alfred: true } : null;
}

/** Alfred suivait déjà cette tâche, et on la veut maintenant chez quelqu'un : elle y passe, au lieu de rester hors de sa liste. */
export const aRendre = (t: { source?: unknown; assignee?: unknown; tag?: unknown }, pour: { assignee: string | null; alfred?: true } | null): boolean => !!pour && !pour.alfred && estAAlfred(t);

/** « moi », « libre », « alfred », un prénom de l'équipe. Inconnu : message avec les prénoms possibles. */
export function resoudrePour(
  pour: string,
  personnes: readonly PersonneMcp[],
  moi: string,
): { assignee: string | null; alfred?: true } | { erreur: string } {
  const p = plat(pour);
  if (["moi", "me", "je"].includes(p)) return { assignee: moi };
  if (["libre", "personne", "tout le monde", "celui qui a le temps"].includes(p)) return { assignee: null };
  if (p === "alfred") return { assignee: null, alfred: true };
  const trouves = personnes.filter((x) => plat(x.nom) === p || plat(x.nom).split(/\s+/)[0] === p);
  if (trouves.length === 1) return { assignee: trouves[0].user_id };
  const noms = personnes.map((x) => x.nom).join(", ");
  return { erreur: trouves.length ? `Plusieurs personnes s'appellent « ${pour} » : écris le nom complet (${noms}).` : `Personne ne s'appelle « ${pour} ». Choix : moi, libre, alfred, ${noms}.` };
}

/** Titre « Prénom : … » (pistes d'Alfred) : la tâche va à ce prénom s'il est dans l'équipe. */
export function pourDuTitre(titre: string, personnes: readonly PersonneMcp[]): string | null {
  const m = /^\s*([^:]{2,30}?)\s*:\s/.exec(titre);
  if (!m) return null;
  const p = plat(m[1]);
  const trouves = personnes.filter((x) => !x.freelance && plat(x.nom) === p);
  return trouves.length === 1 ? trouves[0].user_id : null;
}

/** Ligne « qui » d'une tâche dans la liste : « · libre », « · Alfred s'en charge » ou « · pour Gianni (de Marc) ». */
export function ligneQui(
  t: { source?: unknown; assignee?: unknown; assigned_by?: unknown; tag?: unknown },
  nomDe: (id: string) => string,
): string {
  if (!("assignee" in t) || t.source === "creator") return "";
  if (!t.assignee) return estAAlfred(t) ? " · Alfred s'en charge" : " · libre";
  const de = t.assigned_by && t.assigned_by !== t.assignee ? ` (de ${nomDe(String(t.assigned_by))})` : "";
  return ` · pour ${nomDe(String(t.assignee))}${de}`;
}

/** Filtre « pour » de l'outil taches. */
export function garderPour(
  t: { source?: unknown; assignee?: unknown; assigned_by?: unknown; tag?: unknown },
  filtre: { libre: true } | { alfred: true } | { donneesPar: string } | { assignee: string } | null,
): boolean {
  if (!filtre) return true;
  if ("libre" in filtre) return t.source !== "creator" && !t.assignee && !estAAlfred(t);
  if ("alfred" in filtre) return estAAlfred(t);
  if ("donneesPar" in filtre) return t.assigned_by === filtre.donneesPar && !!t.assignee && t.assignee !== filtre.donneesPar;
  return t.assignee === filtre.assignee;
}

/** Refus de la base, en clair. */
export function erreurBase(message: string): string {
  if (/createur_non_assigne/.test(message)) return "Cette freelance ne suit pas ce créateur : choisis quelqu'un d'autre.";
  if (/responsable_invalide/.test(message)) return "Cette personne n'a pas (ou plus) accès à l'app.";
  return message;
}
