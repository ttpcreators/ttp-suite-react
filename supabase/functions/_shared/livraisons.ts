// ============================================================================
// _shared/livraisons.ts : l'alerte à l'agence quand un contenu n'arrive pas (logique PURE).
// ----------------------------------------------------------------------------
// Règle validée par Marc le 16/12/2026 : le créateur est prévenu d'abord (J-3, J-1 et J,
// _shared/rappelsCreateurs.ts) ; l'agence seulement le matin du jour J, si rien n'est déposé.
//   • tâche INTERNE (visible_createur et pour_createur à false), étiquette LIVRAISON ;
//   • repère : le lien vers le brief dans la description, jamais le texte ;
//   • une seule tâche par brief et par échéance, et aucune si la collab a déjà une tâche
//     « Relancer » ouverte (_shared/relanceFigees.ts) ;
//   • elle se coche toute seule quand le contenu est déposé, que la collab avance ou que
//     l'échéance est repoussée.
// Un contenu reçu hors de l'app (WhatsApp, mail) n'est pas vu : la tâche le rappelle.
// Écritures : _shared/livraisonsDb.ts. Testé par livraisons.test.ts.
// ============================================================================

import { jourCourt, titleCase, urlDe } from "./controle.ts";
import { estRelance } from "./controleCreateurs.ts";
import { jourParis, type ARendre } from "./rappelsCreateurs.ts";

export const TAG_LIVRAISON = "LIVRAISON";
export const FAIT_PAR_LIVRAISON = "Automatique (contenu suivi)";

export type Livraison = ARendre & { creator: string };
export type TacheLivraison = {
  id: string;
  tag: string | null;
  collab_id: string | null;
  done: boolean | null;
  created_at?: string | null;
  descr?: string | null;
};

const txt = (v: unknown) => String(v ?? "").trim();
const marqueDe = (l: Livraison) => txt(l.brief.brand) || txt(l.collab?.brand);
const lienBrief = (id: string) => urlDe({ vue: "briefs", item: id });

/** La tâche parle-t-elle de ce brief ? */
export const tacheDuBrief = (t: Pick<TacheLivraison, "tag" | "descr">, briefId: string): boolean =>
  t.tag === TAG_LIVRAISON && txt(t.descr).split(/\s+/).includes(lienBrief(briefId));

/** Ligne à insérer dans todos, à échéance du jour même. */
export function ligneLivraison(l: Livraison, now: Date): Record<string, unknown> {
  const prenom = titleCase(txt(l.creator).split(/\s+/)[0] ?? "");
  const marque = marqueDe(l);
  return {
    text: `Contenu attendu : ${prenom}${marque ? ` pour ${marque}` : ""}`,
    descr: [
      `À rendre le ${jourCourt(l.due)}, rien n'est déposé dans l'app. ${prenom} a déjà ses rappels s'il a activé les notifications.`,
      "Reçu par WhatsApp ou par mail : coche cette tâche et fais avancer la collab. Sinon, écris-lui.",
      `Brief : ${lienBrief(l.brief.id)}`,
    ].join("\n"),
    due: l.due,
    creator: l.creator,
    creators: [l.creator],
    tag: TAG_LIVRAISON,
    priority: "haute",
    source: "agency",
    status: "À faire",
    done: false,
    visible_createur: false,
    pour_createur: false,
    collab_id: l.collab?.id ?? null,
    sort_order: Math.floor(now.getTime() / 1000),
  };
}

/** Contenus attendus aujourd'hui qui n'ont pas encore leur tâche. */
export function livraisonsACreer(attendus: readonly Livraison[], taches: readonly TacheLivraison[]): Livraison[] {
  return attendus.filter((l) => {
    if (l.jours !== 0) return false;
    if (l.collab && taches.some((t) => estRelance(t) && t.collab_id === l.collab!.id && t.done !== true)) return false;
    // Ouverte, ou déjà créée aujourd'hui (même cochée) : rien de plus.
    return !taches.some((t) => tacheDuBrief(t, l.brief.id) && (t.done !== true || jourParis(t.created_at) >= l.due));
  });
}

/**
 * Tâches ouvertes à cocher : leur brief est connu, mais plus rien n'y est en retard (déposé,
 * collab avancée, échéance repoussée). Brief introuvable : on ne touche à rien.
 */
export function livraisonsAFermer(taches: readonly TacheLivraison[], briefIds: readonly string[], attendus: readonly Livraison[]): TacheLivraison[] {
  const enRetard = new Set(attendus.filter((l) => l.jours <= 0).map((l) => l.brief.id));
  return taches.filter((t) => {
    if (t.tag !== TAG_LIVRAISON || t.done === true) return false;
    const id = briefIds.find((b) => tacheDuBrief(t, b));
    return !!id && !enRetard.has(id);
  });
}

export function livraisonFaite(descr: string | null | undefined, now: Date): Record<string, unknown> {
  return {
    done: true,
    status: "Fait",
    done_at: now.toISOString(),
    done_by: FAIT_PAR_LIVRAISON,
    descr: [txt(descr), `Cochée toute seule le ${jourCourt(jourParis(now))} : plus rien n'est attendu à cette date.`].filter(Boolean).join("\n\n"),
  };
}

/** Ligne du résumé de 8 h, sans nom ; "" s'il n'y a rien. */
export const ligneResume = (n: number): string => (n > 0 ? `${n} contenu${n > 1 ? "s" : ""} attendu${n > 1 ? "s" : ""} aujourd'hui, rien reçu` : "");
