import { supabase } from "./supabase";
import { dbUpdate } from "./db";
import { pokeTeam, myDisplayName } from "./team";
import { getAppState, mergeAppStateKey } from "./appState";
import { markProspectSigned } from "./prospectsDb";
import { IGNORES_KEY, type ControleInput, type Correction } from "./controle";
import { commissionMap } from "./commission";
import { fetchAllRows } from "./fetchAllRows";

/*
 * Accès base du contrôle qualité (logique pure : supabase/functions/_shared/controle.ts).
 * Chaque table est lue à part : une lecture ratée donne null et ses règles sont sautées,
 * jamais une fausse alerte. Les colonnes récentes ont un repli (`select *`).
 */

type Res = { data: unknown; error: { message: string } | null };

/** Lit `cols` en entier, et `*` si une colonne manque encore en prod. null si la table est illisible. */
async function lire<T>(table: string, cols: string): Promise<T[] | null> {
  const run = (c: string) => fetchAllRows<T>((de, a) => supabase.from(table).select(c).order("id").range(de, a) as unknown as Promise<{ data: T[] | null; error: Res["error"] }>);
  let r = await run(cols);
  if (r.error && cols !== "*") r = await run("*");
  return r.error ? null : r.data;
}

/** Noms des comptes créateurs (`profiles.creator_name`), lus par l'agence. null si illisible. */
async function lireComptes(): Promise<string[] | null> {
  const r = (await supabase.from("profiles").select("creator_name").eq("role", "creator").not("creator_name", "is", null).limit(1000)) as unknown as Res;
  return r.error ? null : ((r.data as { creator_name: string | null }[] | null) ?? []).map((p) => p.creator_name ?? "").filter(Boolean);
}

/** Toutes les données du contrôle. `founder` = false : ni factures ni versements (règles d'argent sautées). */
export async function chargerControle(founder: boolean, aujourdhui: string): Promise<ControleInput> {
  const [collabs, collabSteps, invoices, creators, briefs, prospects, todos, contacts, idees, comptes, st] = await Promise.all([
    lire<NonNullable<ControleInput["collabs"]>[number]>("collabs", "id,brand,creator,step,status,brief_id,cachet,created_at"),
    lire<NonNullable<ControleInput["collabSteps"]>[number]>("collab_steps", "collab_id,step,reached_at"),
    founder ? lire<NonNullable<ControleInput["invoices"]>[number]>("invoices", "id,ref,party,amount,date,status,creator,collab_id,paid_at") : Promise.resolve(null),
    // commission : taux de la fiche (reste dû par facture) ; mediakit : kit en ligne incomplet.
    lire<NonNullable<ControleInput["creators"]>[number] & { commission?: string | null }>("creators", "name,status,email,email_pro,phone,photo_url,platform,commission,mediakit"),
    lire<NonNullable<ControleInput["briefs"]>[number]>("briefs", "id,brand,creator,status"),
    lire<NonNullable<ControleInput["prospects"]>[number]>("prospects", "id,brand,stage,creator,collab_id,proposal,created_at"),
    // Visibilité et texte des tâches : règles « ce que voit chaque créateur ».
    lire<NonNullable<ControleInput["todos"]>[number]>("todos", "id,text,done,done_at,status,creator,creators,source,visible_createur,descr,progress,subtasks,tag,collab_id,created_at"),
    lire<NonNullable<ControleInput["contacts"]>[number]>("contacts", "id,tag"),
    lire<NonNullable<ControleInput["idees"]>[number]>("ideas", "id,text,creator,status"),
    lireComptes(),
    getAppState().catch(() => null),
  ]);
  return {
    aujourdhui,
    maintenant: new Date().toISOString(),
    collabs,
    collabSteps,
    invoices,
    creators,
    briefs,
    prospects,
    todos,
    contacts,
    idees,
    comptes,
    // Pastilles des créateurs : la règle de la base ne les montre pas à l'agence, seul le
    // connecteur (clé serveur) les vérifie (outil controle_donnees).
    reperes: null,
    payouts: founder && st ? ((st.creatorPayouts as Record<string, unknown> | undefined) ?? {}) : null,
    cashModes: st ? ((st.collabCashMode as Record<string, string> | undefined) ?? {}) : null,
    contractHistory: st ? (st.contractHistory ?? []) : null,
    droits: st ? (st.usageRights ?? []) : null,
    // Reste dû par facture (règle « Créateur payé », même calcul que Reversements) : fondateurs.
    details: founder && st ? ((st.invoiceDetails as Record<string, unknown> | undefined) ?? {}) : null,
    taux: founder && st && creators ? { roster: commissionMap(creators.map((c) => ({ name: c.name, commission: c.commission ?? null }))), memorises: (st.creatorCommission as Record<string, number> | undefined) ?? {} } : null,
    // Dépôts des créateurs : montrés par « Les créateurs attendent » (Aujourd'hui), pas répétés ici.
    depots: null,
  };
}

/** Applique une correction sûre. true = enregistrée. */
export async function appliquerCorrection(c: Correction): Promise<boolean> {
  if (c.type === "tache_fait") return dbUpdate("todos", c.todoId, { status: "Fait", done: true });
  if (c.type === "prospect_signe") return markProspectSigned(c.prospectId, c.collabId);
  // Lien de brief : retiré seulement s'il pointe toujours vers le brief supprimé.
  const { data, error } = await supabase.from("collabs").update({ brief_id: null }).eq("id", c.collabId).eq("brief_id", c.briefId).select("id");
  if (error || !data?.length) return false;
  pokeTeam("collabs");
  return true;
}

/** Masque un problème pour toute l'agence (blob `controleIgnores`). */
export async function ignorerProbleme(id: string): Promise<boolean> {
  return mergeAppStateKey(IGNORES_KEY, { [id]: { at: new Date().toISOString(), by: await myDisplayName().catch(() => "") } });
}
