// ============================================================================
// _shared/livraisonsDb.ts : lectures et écritures des contenus attendus.
// ----------------------------------------------------------------------------
// Règles : _shared/livraisons.ts. `lireLivraisons` sert aussi à l'outil
// `messages_createurs_du_jour` (ttp-mcp) et au mail du soir (_shared/mailDuSoirDb.ts) : eux seuls
// demandent qui n'a pas de notifications.
// `alerterLivraisons` est appelée par daily-digest au passage de 8 h. Ne lève jamais : une
// lecture ratée arrête tout, sans alerte (jamais de fausse alerte).
// ============================================================================

import { estRelance, TAG_RELANCE } from "./controleCreateurs.ts";
import { TAG_LIVRAISON, ligneLivraison, livraisonFaite, livraisonsACreer, livraisonsAFermer, type Livraison, type TacheLivraison } from "./livraisons.ts";
import { contenusARendre, type RcBrief, type RcCollab } from "./rappelsCreateurs.ts";
import { colonneAbsente, groupe, lireContenus } from "./rappelsCreateursDb.ts";

// deno-lint-ignore no-explicit-any
type Sb = { from: (table: string) => any };
type DbError = { code?: string; message?: string } | null;
type Res<T> = { data: T[] | null; error: DbError };

const raison = (quoi: string, e: DbError) => ({ arret: `${quoi} illisibles (${e?.message ?? "?"})` });

/** Contenus encore à rendre par les créateurs actifs (ou `parmi` ceux-là), toutes échéances, et tous leurs briefs lus. */
export async function lireLivraisons(sb: Sb, aujourdhui: string, now = Date.now(), parmi?: string[]): Promise<{ attendus: Livraison[]; briefIds: string[] } | { arret: string }> {
  const lecture = sb.from("creators").select("name,status").limit(2000);
  const fiches = (await (parmi ? lecture.in("name", parmi) : lecture)) as Res<{ name: string; status: string | null }>;
  if (fiches.error) return raison("fiches", fiches.error);
  const noms = (fiches.data ?? []).filter((f) => f.name && String(f.status ?? "actif").toLowerCase() !== "inactif").map((f) => f.name);
  if (!noms.length) return { attendus: [], briefIds: [] };
  const [briefs, collabs, contenus] = await Promise.all([
    sb.from("briefs").select("id,brand,due,status,creator").in("creator", noms).limit(5000) as Promise<Res<RcBrief & { creator: string }>>,
    sb.from("collabs").select("id,brand,creator,step,status,brief_id").in("creator", noms).limit(5000) as Promise<Res<RcCollab & { creator: string }>>,
    lireContenus(sb, noms, aujourdhui),
  ]);
  if (briefs.error) return raison("briefs", briefs.error);
  if (collabs.error) return raison("collabs", collabs.error);
  if (!contenus) return { arret: "dépôts illisibles" };
  const briefsDe = groupe(briefs.data ?? []);
  const collabsDe = groupe(collabs.data ?? []);
  const contenusDe = groupe(contenus);
  const attendus = noms.flatMap((creator) =>
    contenusARendre({ aujourdhui, briefs: briefsDe.get(creator) ?? [], collabs: collabsDe.get(creator) ?? [], contenus: contenusDe.get(creator) ?? [] }, now)
      .map((l) => ({ ...l, creator })));
  return { attendus, briefIds: (briefs.data ?? []).map((b) => b.id) };
}

/** Créateurs avec au moins un appareil abonné aux notifications ; null : illisible. */
export async function createursAbonnes(sb: Sb): Promise<Set<string> | null> {
  const subs = (await sb.from("push_subscriptions").select("user_id").not("user_id", "is", null).limit(5000)) as Res<{ user_id: string }>;
  if (subs.error) return null;
  const ids = [...new Set((subs.data ?? []).map((s) => s.user_id))];
  if (!ids.length) return new Set();
  const prof = (await sb.from("profiles").select("user_id,creator_name").eq("role", "creator").in("user_id", ids)) as Res<{ creator_name: string | null }>;
  if (prof.error) return null;
  return new Set((prof.data ?? []).map((p) => String(p.creator_name ?? "")).filter(Boolean));
}

export type BilanLivraisons = { attendus: number; creees: number; fermees: number; erreurs: number; arret?: string };

/** `collabsSuivies` : collabs qui ont une tâche LIVRAISON ouverte (pas de « Relancer » en plus). */
export async function alerterLivraisons(sb: Sb, aujourdhui: string, now = new Date()): Promise<{ bilan: BilanLivraisons; collabsSuivies: Set<string> }> {
  const bilan: BilanLivraisons = { attendus: 0, creees: 0, fermees: 0, erreurs: 0 };
  const collabsSuivies = new Set<string>();
  try {
    const lu = (await sb.from("todos").select("id,tag,collab_id,done,created_at,descr").in("tag", [TAG_LIVRAISON, TAG_RELANCE])
      .order("created_at", { ascending: false }).limit(2000)) as Res<TacheLivraison>;
    if (lu.error) return { bilan: { ...bilan, arret: `tâches illisibles (${lu.error.message ?? "?"})` }, collabsSuivies };
    const taches = lu.data ?? [];
    for (const t of taches) if (!estRelance(t) && t.done !== true && t.collab_id) collabsSuivies.add(t.collab_id);

    const l = await lireLivraisons(sb, aujourdhui, now.getTime());
    if ("arret" in l) return { bilan: { ...bilan, arret: l.arret }, collabsSuivies };
    bilan.attendus = l.attendus.filter((x) => x.jours === 0).length;

    for (const t of livraisonsAFermer(taches, l.briefIds, l.attendus)) {
      const { error } = await sb.from("todos").update(livraisonFaite(t.descr, now)).eq("id", t.id).eq("done", false);
      if (error) bilan.erreurs++;
      else {
        bilan.fermees++;
        if (t.collab_id) collabsSuivies.delete(t.collab_id);
      }
    }
    const aCreer = livraisonsACreer(l.attendus, taches);
    if (aCreer.length) {
      const lignes = aCreer.map((x) => ligneLivraison(x, now));
      let { error } = await sb.from("todos").insert(lignes);
      if (colonneAbsente(error, "pour_createur")) ({ error } = await sb.from("todos").insert(lignes.map(({ pour_createur: _p, ...r }) => r)));
      if (error) bilan.erreurs += aCreer.length;
      else {
        bilan.creees = aCreer.length;
        for (const x of aCreer) if (x.collab) collabsSuivies.add(x.collab.id);
      }
    }
    return { bilan, collabsSuivies };
  } catch (e) {
    return { bilan: { ...bilan, arret: e instanceof Error ? e.message : String(e) }, collabsSuivies };
  }
}
