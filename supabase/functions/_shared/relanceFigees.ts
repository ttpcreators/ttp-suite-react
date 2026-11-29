// ============================================================================
// _shared/relanceFigees.ts : la tâche « Relancer » des missions figées (logique PURE).
// ----------------------------------------------------------------------------
// Décision de Marc (29/11/2026) : quand une collab en cours n'a pas changé d'étape depuis
// 14 jours (missionsFigees, _shared/controleCreateurs.ts, règle mission_figee du contrôle),
// une tâche « Relancer <Marque> pour <Créateur> : étape <n> depuis <j> jours » est créée
// toute seule chaque matin pour l'agence (acquisition et suivi des marques).
//   • tâche INTERNE : source « agency », visible_createur false, pour_createur false ; le
//     créateur ne la voit jamais (règle todos_read) ;
//   • marqueur : étiquette RELANCE (TAG_RELANCE) + collab liée (collab_id), jamais le texte ;
//   • une seule tâche ouverte par collab ; cochée alors que la collab est toujours figée :
//     pas de nouvelle tâche avant 7 jours après la coche (JOURS_APRES_COCHE) ;
//   • la collab avance (étape changée après la création de la tâche, publiée, perdue ou
//     archivée) : la tâche ouverte se coche toute seule.
// Aucune personne n'est désignée : la To-do n'a pas de colonne « confiée à » (voir la PR).
// Écritures : _shared/relanceFigeesDb.ts, appelée par daily-digest (passage de 8 h).
// Testé par relanceFigees.test.ts.
// ============================================================================

import { ETAPE_FIN_MISSION, TAG_RELANCE, estRelance, type CcCollab, type CcStep, type MissionFigee } from "./controleCreateurs.ts";
import { jourCourt, nomCollab, titleCase, urlDe } from "./controle.ts";

/** Jours d'attente après une tâche de relance cochée, si la collab est toujours figée. */
export const JOURS_APRES_COCHE = 7;
/** « Fait par » de la tâche cochée toute seule. */
export const FAIT_PAR_RELANCE = "Automatique (collab avancée)";

/** Tâche de relance telle qu'on la lit (todos). */
export type TacheRelance = {
  id: string;
  tag: string | null;
  collab_id: string | null;
  done: boolean | null;
  done_at?: string | null;
  created_at?: string | null;
  descr?: string | null;
};

const txt = (v: unknown) => String(v ?? "").trim();
const temps = (v: unknown): number => {
  const t = Date.parse(txt(v));
  return Number.isFinite(t) ? t : NaN;
};

/** « Relancer Alpha pour Zoé Test : étape 3 depuis 21 jours ». */
export function texteRelance(m: MissionFigee): string {
  const marque = txt(m.collab.brand) || "la marque";
  const createur = titleCase(txt(m.collab.creator)) || "le créateur";
  return `Relancer ${marque} pour ${createur} : étape ${Number(m.collab.step) || 0} depuis ${m.jours} jours`;
}

/** Détail de la tâche : depuis quand, quoi faire, lien vers la collab. Ni montant ni adresse. */
export function detailRelance(m: MissionFigee): string {
  return [
    `La collab ${nomCollab(m.collab)} est à l'étape ${Number(m.collab.step) || 0} depuis le ${jourCourt(m.depuis)}, sans changement.`,
    "Relancer la marque, puis avancer la collab si elle a bougé : la tâche se coche toute seule quand l'étape change.",
    `Collab : ${urlDe({ vue: "collabs", item: m.collab.id })}`,
  ].join("\n");
}

/** Jour à Paris (AAAA-MM-JJ), pour l'échéance. */
export const jourParis = (d: Date): string =>
  new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/**
 * Ligne à insérer dans todos. Interne : visible_createur et pour_createur à false (le
 * créateur ne la lit pas, même s'il est cité). Échéance : le jour même.
 */
export function ligneRelance(m: MissionFigee, now: Date): Record<string, unknown> {
  const createur = txt(m.collab.creator) || null;
  return {
    text: texteRelance(m),
    descr: detailRelance(m),
    due: jourParis(now),
    creator: createur,
    creators: createur ? [createur] : [],
    tag: TAG_RELANCE,
    priority: "moyenne",
    source: "agency",
    status: "À faire",
    done: false,
    visible_createur: false,
    pour_createur: false,
    collab_id: m.collab.id,
    sort_order: Math.floor(now.getTime() / 1000),
  };
}

/**
 * Missions figées qui reçoivent une tâche aujourd'hui : aucune tâche de relance ouverte pour
 * la collab, et la dernière cochée l'a été il y a au moins JOURS_APRES_COCHE jours (date de
 * coche, sinon de création ; aucune date lisible : on attend, jamais de doublon).
 */
export function relancesACreer(figees: readonly MissionFigee[], taches: readonly TacheRelance[], now: Date): MissionFigee[] {
  const parCollab = new Map<string, TacheRelance[]>();
  for (const t of taches) {
    if (!estRelance(t)) continue;
    const id = txt(t.collab_id);
    parCollab.set(id, [...(parCollab.get(id) ?? []), t]);
  }
  const limite = now.getTime() - JOURS_APRES_COCHE * 86400000;
  return figees.filter((m) => {
    const siennes = parCollab.get(m.collab.id) ?? [];
    if (siennes.some((t) => t.done !== true)) return false;
    return siennes.every((t) => {
      const quand = temps(t.done_at ?? t.created_at);
      return Number.isFinite(quand) && quand <= limite;
    });
  });
}

/**
 * Tâches de relance ouvertes à cocher toute seules : la collab a avancé. Soit une étape a
 * été notée (collab_steps) APRÈS la création de la tâche, soit la collab n'est plus suivie
 * (publiée ou plus loin, plus active ni gagnée). Collab introuvable (pas lue, ou supprimée)
 * ou date de création illisible : on ne touche à rien.
 */
export function relancesAFermer(taches: readonly TacheRelance[], collabs: readonly CcCollab[], steps: readonly CcStep[]): TacheRelance[] {
  const parId = new Map(collabs.map((c) => [c.id, c]));
  const derniere = new Map<string, number>();
  for (const s of steps) {
    const t = temps(s.reached_at);
    if (Number.isFinite(t) && t > (derniere.get(s.collab_id) ?? -Infinity)) derniere.set(s.collab_id, t);
  }
  return taches.filter((t) => {
    if (!estRelance(t) || t.done === true) return false;
    const c = parId.get(txt(t.collab_id));
    if (!c) return false;
    const plusSuivie = !(c.status === "active" || c.status === "gagnee") || (Number(c.step) || 0) >= ETAPE_FIN_MISSION;
    if (plusSuivie) return true;
    const creee = temps(t.created_at);
    return Number.isFinite(creee) && (derniere.get(c.id) ?? -Infinity) > creee;
  });
}

/** Champs de la tâche cochée toute seule (la collab a avancé). */
export function relanceFaite(descr: string | null | undefined, now: Date): Record<string, unknown> {
  const jour = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" }).format(now);
  return {
    done: true,
    status: "Fait",
    done_at: now.toISOString(),
    done_by: FAIT_PAR_RELANCE,
    descr: [txt(descr), `Cochée toute seule le ${jour} : la collab a avancé.`].filter(Boolean).join("\n\n"),
  };
}
