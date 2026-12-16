// ============================================================================
// _shared/relanceFigeesDb.ts : écritures de la tâche « Relancer » des missions figées.
// ----------------------------------------------------------------------------
// Règles : _shared/relanceFigees.ts. Appelée une fois par jour par daily-digest (passage de
// 8 h à Paris), avec le client serveur. Ne lève jamais : une lecture ratée arrête tout
// (rien n'est créé ni coché à partir d'une lecture incomplète), une écriture ratée est
// comptée dans `erreurs` et le résumé du matin part quand même. Relancée le même jour, elle
// ne fait rien de plus (une seule tâche ouverte par collab).
// ============================================================================

import { ETAPE_FIN_MISSION, TAG_RELANCE, missionsFigees, type CcCollab, type CcStep } from "./controleCreateurs.ts";
import { ligneRelance, relanceFaite, relancesACreer, relancesAFermer, type TacheRelance } from "./relanceFigees.ts";

// deno-lint-ignore no-explicit-any
type Sb = { from: (table: string) => any };
type DbError = { code?: string; message?: string } | null;
type Res<T> = { data: T[] | null; error: DbError };

export type BilanRelance = { creees: number; fermees: number; erreurs: number; arret?: string };

const COLS_COLLAB = "id, brand, creator, step, status, created_at";

/** Colonne pas encore créée en prod (ici `pour_createur`) : on recommence sans elle. */
const colonneAbsente = (e: DbError) => !!e && (e.code === "42703" || e.code === "PGRST204" || /pour_createur/.test(e.message ?? ""));

/** `dejaSuivies` : collabs qui ont déjà une tâche « Contenu attendu » ouverte (_shared/livraisonsDb.ts). */
export async function relancerFigees(sb: Sb, aujourdhui: string, now = new Date(), dejaSuivies: ReadonlySet<string> = new Set()): Promise<BilanRelance> {
  const bilan: BilanRelance = { creees: 0, fermees: 0, erreurs: 0 };
  try {
    // 1) Collabs suivies (active ou gagnée, avant la publication) et tâches de relance.
    const [ouvertes, taches] = (await Promise.all([
      sb.from("collabs").select(COLS_COLLAB).in("status", ["active", "gagnee"]).or(`step.is.null,step.lt.${ETAPE_FIN_MISSION}`).limit(2000),
      sb.from("todos").select("id, tag, collab_id, done, done_at, created_at, descr").eq("tag", TAG_RELANCE).not("collab_id", "is", null)
        .order("created_at", { ascending: false }).limit(2000),
    ])) as [Res<CcCollab>, Res<TacheRelance>];
    if (ouvertes.error || taches.error) return { ...bilan, arret: `lecture impossible (${(ouvertes.error ?? taches.error)?.message ?? "?"})` };
    const collabs = ouvertes.data ?? [];
    const relances = taches.data ?? [];

    // 2) Collabs des tâches ouvertes qui ne sont plus suivies (publiées, perdues…) : pour les cocher.
    const connues = new Set(collabs.map((c) => c.id));
    const manquantes = [...new Set(relances.filter((t) => t.done !== true && t.collab_id && !connues.has(t.collab_id)).map((t) => t.collab_id as string))];
    let autres: CcCollab[] = [];
    if (manquantes.length) {
      const r = (await sb.from("collabs").select(COLS_COLLAB).in("id", manquantes)) as Res<CcCollab>;
      if (r.error) return { ...bilan, arret: `lecture impossible (${r.error.message ?? "?"})` };
      autres = r.data ?? [];
    }

    // 3) Historique des étapes, seulement pour ces collabs (pas de plafond de lignes atteint).
    const ids = [...new Set([...collabs.map((c) => c.id), ...autres.map((c) => c.id)])];
    let steps: CcStep[] = [];
    if (ids.length) {
      const r = (await sb.from("collab_steps").select("collab_id, step, reached_at").in("collab_id", ids).limit(10000)) as Res<CcStep>;
      if (r.error) return { ...bilan, arret: `lecture impossible (${r.error.message ?? "?"})` };
      steps = r.data ?? [];
    }

    // 4) La collab a avancé : la tâche ouverte se coche toute seule (seulement si encore ouverte).
    for (const t of relancesAFermer(relances, [...collabs, ...autres], steps)) {
      const { error } = await sb.from("todos").update(relanceFaite(t.descr, now)).eq("id", t.id).eq("done", false);
      if (error) bilan.erreurs++;
      else bilan.fermees++;
    }

    // 5) Missions figées sans tâche ouverte (ni cochée depuis moins de 7 jours) : une tâche chacune.
    const aCreer = relancesACreer(missionsFigees(collabs, steps, aujourdhui).filter((m) => !dejaSuivies.has(m.collab.id)), relances, now);
    if (aCreer.length) {
      const lignes = aCreer.map((m) => ligneRelance(m, now));
      let { error } = await sb.from("todos").insert(lignes);
      if (colonneAbsente(error)) {
        ({ error } = await sb.from("todos").insert(lignes.map(({ pour_createur: _p, ...l }) => l)));
      }
      if (error) bilan.erreurs += aCreer.length;
      else bilan.creees = aCreer.length;
    }
    return bilan;
  } catch (e) {
    return { ...bilan, arret: e instanceof Error ? e.message : String(e) };
  }
}
