// ============================================================================
// _shared/aFaireDb.ts : la to-do d'un compte et ce qu'il en a déjà vu (règles : aFaire.ts).
// Lecture seule, sauf `noterMontrees` : une ligne dans le journal des agents, des identifiants seulement.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { ACTION_MONTREES, detailMontrees, donneeExpres, joursVus, quiBouge, type Priorite, type Tache } from "./aFaire.ts";
import { paris } from "./rdv.ts";
import { estAAlfred, pourDuTitre } from "./tacheResponsable.ts";
import { personnesTaches } from "./tacheResponsableDb.ts";
import { dueIso } from "./widget.ts";

type Json = Record<string, unknown>;

/**
 * Les tâches ouvertes de ce compte et celles que personne n'a prises. Jamais celles d'un créateur, ni
 * celles d'un autre (à son nom, ou un titre « Gianni : … »).
 */
export async function lireTaches(sb: SupabaseClient, compte: string): Promise<Tache[]> {
  const [{ data, error }, equipe] = await Promise.all([
    sb.from("todos").select("id, text, due, priority, source, creator, creators, assignee, assigned_at, tag, created_at, pour_createur").eq("done", false).limit(1000),
    personnesTaches(sb),
  ]);
  if (error) throw new Error(error.message);
  return ((data as Json[] | null) ?? []).flatMap((t) => {
    const texte = String(t.text ?? "").replace(/\s+/g, " ").trim();
    if (!texte || t.source === "creator" || t.pour_createur === true || (t.assignee && t.assignee !== compte)) return [];
    const nomme = pourDuTitre(texte, equipe);
    if (nomme && nomme !== compte) return [];
    const liste = (Array.isArray(t.creators) ? t.creators : []).map((x) => String(x ?? "").trim()).filter(Boolean);
    const cree = Date.parse(String(t.created_at ?? ""));
    return [{
      id: String(t.id), texte, jour: dueIso(t.due),
      priorite: (["haute", "basse"].includes(String(t.priority)) ? t.priority : "moyenne") as Priorite,
      creee: paris(new Date(Number.isFinite(cree) ? cree : Date.now())).jour,
      createurs: liste.length ? liste : t.creator ? [String(t.creator)] : [],
      libre: !t.assignee,
      externe: t.tag === "Mail",
      qui: estAAlfred(t) ? "alfred" : donneeExpres(t) ? "marc" : quiBouge(texte),
      aAlfred: estAAlfred(t),
    }];
  });
}

/** Les jours où il a vu chaque tâche, depuis deux mois. Illisible : rien n'est caché, tout peut revenir. */
export async function lireVus(sb: SupabaseClient): Promise<Map<string, string[]>> {
  const { data } = await sb.schema("agent").from("journal").select("detail").eq("action", ACTION_MONTREES)
    .gte("cree_le", new Date(Date.now() - 60 * 86_400_000).toISOString()).order("cree_le", { ascending: false }).limit(1000);
  return joursVus((data as Json[] | null) ?? []);
}

/** Il vient de les voir. Jamais bloquant : au pire, une tâche revient un peu trop tôt. */
export async function noterMontrees(sb: SupabaseClient, jour: string, ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  try {
    await sb.schema("agent").from("journal").insert({ action: ACTION_MONTREES, detail: detailMontrees(jour, [...new Set(ids)].slice(0, 60)) });
  } catch (e) {
    console.warn("taches_montrees", (e as Error).message);
  }
}
