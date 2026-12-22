/**
 * Statuts : UN sens par couleur dans toute l'app (jetons --st-* de index.css).
 *   ok        payé, signé, à jour, validé
 *   progress  en cours, envoyé
 *   info      brief, idée, agent, nouveau
 *   wait      à relancer, en attente, à vérifier
 *   late      argent en retard UNIQUEMENT
 *   closed    clôturé, écarté, refusé
 */
export type StatusTone = "ok" | "progress" | "info" | "wait" | "late" | "closed";

export const STATUS_TONES: StatusTone[] = ["ok", "progress", "info", "wait", "late", "closed"];

/** Pastille douce : fond teinté + texte de la couleur du statut. */
export const TONE_SOFT: Record<StatusTone, string> = {
  // Style verre (Marc, 22/12) : fond teinté translucide, reflet en haut, lueur de la couleur.
  ok: "verre verre-ok text-ok",
  progress: "verre verre-progress text-progress",
  info: "verre verre-violet text-info",
  wait: "verre verre-late text-wait",
  late: "verre verre-late text-late",
  closed: "bg-closed-soft text-closed",
};

/** Point plein (légendes, listes). */
export const TONE_DOT: Record<StatusTone, string> = {
  ok: "bg-ok lueur-ok",
  progress: "bg-progress lueur-progress",
  info: "bg-info lueur-violet",
  wait: "bg-wait lueur-late",
  late: "bg-late lueur-late",
  closed: "bg-closed",
};

/** Texte seul (montants, jours de retard). */
export const TONE_TEXT: Record<StatusTone, string> = {
  ok: "text-ok",
  progress: "text-progress",
  info: "text-info",
  wait: "text-wait",
  late: "text-late",
  closed: "text-closed",
};

/** Contour seul (ronds à cocher d'une tâche, anneaux). */
export const TONE_RING: Record<StatusTone, string> = {
  ok: "border-ok",
  progress: "border-progress",
  info: "border-info",
  wait: "border-wait",
  late: "border-late",
  closed: "border-closed",
};

/** Aplat plein + texte lisible dessus (boutons de choix, disques). */
export const TONE_SOLID: Record<StatusTone, string> = {
  ok: "bg-ok text-on-status",
  progress: "bg-progress text-on-status",
  info: "bg-info text-on-status",
  wait: "bg-wait text-on-status",
  late: "bg-late text-on-status",
  closed: "bg-closed text-on-status",
};

/** Tuile sélectionnable : contour + fond doux de la couleur du statut. */
export const TONE_TILE: Record<StatusTone, string> = {
  ok: "border-ok/70 bg-ok-soft text-ok",
  progress: "border-progress/70 bg-progress-soft text-progress",
  info: "border-info/70 bg-info-soft text-info",
  wait: "border-wait/70 bg-wait-soft text-wait",
  late: "border-late/70 bg-late-soft text-late",
  closed: "border-closed/70 bg-closed-soft text-closed",
};
