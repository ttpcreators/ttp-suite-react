/*
 * Tâches · « Qui s'en charge » : accès base (logique pure dans todoResponsable.ts).
 * L'app marche AVANT le SQL : sans la colonne `todos.assignee`, rien n'est affiché ni envoyé.
 */
import { supabase } from "./supabase";
import { pokeTeam } from "./team";
import { TAG_ALFRED } from "../../supabase/functions/_shared/tacheResponsable.ts";
import { ALFRED, erreurResponsable, LIBRE, type Personne } from "./todoResponsable";

let personnes: Personne[] | null = null;
let chargement: Promise<Personne[]> | null = null;

/** Comptes qui peuvent recevoir une tâche (agence puis freelances). [] avant le SQL. */
export function chargerPersonnes(): Promise<Personne[]> {
  if (personnes) return Promise.resolve(personnes);
  chargement ??= (async () => {
    const { data, error } = await supabase.rpc("taches_personnes");
    chargement = null;
    if (error) return [];
    personnes = ((data ?? []) as Personne[]).filter((p) => p.user_id);
    return personnes;
  })();
  return chargement;
}

/** Ce que « Qui s'en charge » écrit : un compte, personne (Libre), ou l'étiquette d'Alfred, retirée quand il ne s'en charge plus. */
export function champsResponsable(qui: string | null, tagActuel?: string | null): { assignee: string | null; tag?: string } {
  if (qui === ALFRED) return { assignee: null, tag: TAG_ALFRED };
  return { assignee: !qui || qui === LIBRE ? null : qui, ...(tagActuel === TAG_ALFRED ? { tag: "Claude" } : {}) };
}

/** Désigne quelqu'un (user_id), Alfred, ou Libre (null / LIBRE). Renvoie null si c'est fait, sinon le message. */
export async function designer(id: string, qui: string | null, tagActuel?: string | null): Promise<string | null> {
  const champs = champsResponsable(qui, tagActuel);
  const { assignee } = champs;
  const { error } = await supabase.from("todos").update(champs).eq("id", id);
  if (error) return erreurResponsable(error.message);
  pokeTeam("todos", { assignee });
  return null;
}

/** « Je m'en charge » : seulement si elle est encore Libre (deux personnes au même moment). */
export async function prendre(id: string, moi: string): Promise<string | null> {
  const { data, error } = await supabase.from("todos").update({ assignee: moi }).eq("id", id).is("assignee", null).select("id");
  if (error) return erreurResponsable(error.message);
  if (!data?.length) return erreurResponsable("deja_prise");
  return null;
}

/** Relit qui s'en charge (après « Je m'en charge », pour afficher qui l'a vraiment). */
export async function relireResponsable(id: string): Promise<{ assignee: string | null; assigned_by: string | null } | null> {
  const { data } = await supabase.from("todos").select("assignee, assigned_by").eq("id", id).maybeSingle<{ assignee: string | null; assigned_by: string | null }>();
  return data ?? null;
}

let colonne: boolean | null = null;
/** Note ce que dit une lecture `select *` déjà faite (la colonne est là ou pas). */
export function noteResponsableColumn(rows: readonly Record<string, unknown>[] | null | undefined): void {
  if (rows && rows.length) colonne = "assignee" in rows[0];
}
/** La colonne `todos.assignee` existe-t-elle (SQL lancé) ? Sondée une fois si rien n'est encore lu. */
export async function todosHaveAssignee(): Promise<boolean> {
  if (colonne !== null) return colonne;
  const { error } = await supabase.from("todos").select("assignee").limit(1);
  if (!error) colonne = true;
  else if (/assignee/i.test(error.message)) colonne = false;
  return colonne ?? false;
}
