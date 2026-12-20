import { supabase } from "@/lib/supabase";
import { isMissingFunction } from "@/lib/appState";
import {
  messageErreurFreelance,
  type FlBrief, type FlBrouillon, type FlCollab, type FlContenu, type FlCreateur, type FlIdee, type FlMarque, type FlRdv, type FlTache,
} from "@/lib/freelance";

/**
 * Accès freelance : appels aux fonctions SQL fl_* (espace du freelance) et freelance_*
 * (Réglages › Freelances, fondateurs). Un freelance ne lit jamais une table en direct : la
 * base le lui refuse (politique « sans_freelance »). Logique pure : lib/freelance.ts.
 */

export type FlDonnees = {
  createurs: FlCreateur[]; collabs: FlCollab[]; briefs: FlBrief[]; idees: FlIdee[]; taches: FlTache[];
  rdv: FlRdv[]; contenus: FlContenu[]; marques: FlMarque[]; brouillons: FlBrouillon[];
};
export type LectureFl = { etat: "ok"; d: FlDonnees } | { etat: "sql" } | { etat: "erreur" };

async function liste<T>(fn: string, args?: Record<string, unknown>): Promise<T[]> {
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw error;
  return (data as T[] | null) ?? [];
}

/** Tout ce que voit le freelance, en une fois (chaque fonction filtre sur ses créateurs). */
export async function lireEspaceFreelance(): Promise<LectureFl> {
  try {
    // Planning : à partir d'un mois en arrière (l'historique lointain n'aide pas le suivi).
    const depuis = new Date(Date.now() - 31 * 86_400_000).toISOString().slice(0, 10);
    const [createurs, collabs, briefs, idees, taches, rdv, contenus, marques, brouillons] = await Promise.all([
      liste<FlCreateur>("fl_mes_createurs"),
      liste<FlCollab>("fl_collabs"),
      liste<FlBrief>("fl_briefs"),
      liste<FlIdee>("fl_idees"),
      liste<FlTache>("fl_taches"),
      liste<FlRdv>("fl_planning", { p_depuis: depuis }),
      liste<FlContenu>("fl_contenus"),
      liste<FlMarque>("fl_marques"),
      liste<FlBrouillon>("fl_brouillons"),
    ]);
    return { etat: "ok", d: { createurs, collabs, briefs, idees, taches, rdv, contenus, marques, brouillons } };
  } catch (e) {
    return isMissingFunction(e as { code?: string; message?: string }) ? { etat: "sql" } : { etat: "erreur" };
  }
}

/** Son nom affiché (sa propre ligne de profil, la seule qu'il peut lire). */
export async function monNom(): Promise<string> {
  const { data: u } = await supabase.auth.getUser();
  if (!u?.user) return "";
  const { data } = await supabase.from("profiles").select("display_name").eq("user_id", u.user.id).maybeSingle();
  return ((data as { display_name?: string | null } | null)?.display_name ?? "").trim();
}

/** Une ligne de journal « connexion » (au plus toutes les 6 h, décidé par la base). */
export function direBonjour(): void {
  void supabase.rpc("fl_bonjour").then(() => {}, () => {});
}

/** null = fait ; sinon le message à montrer. */
async function ecrire(fn: string, args: Record<string, unknown>): Promise<string | null> {
  const { error } = await supabase.rpc(fn, args);
  return error ? messageErreurFreelance(error) : null;
}

export const ajouterIdee = (creator: string, text: string) => ecrire("fl_ajouter_idee", { p_creator: creator, p_text: text });
export const ajouterTache = (creator: string, text: string, due: string | null) =>
  ecrire("fl_ajouter_tache", { p_creator: creator, p_text: text, p_due: due || null });
export const cocherTache = (id: string, done: boolean) => ecrire("fl_cocher_tache", { p_id: id, p_done: done });
/** « Je m'en charge » (une tâche libre de ses créateurs) ou la libérer (prendre = false). */
export const prendreTache = (id: string, prendre = true) => ecrire("fl_prendre_tache", { p_id: id, p_prendre: prendre });
export const proposerBrouillon = (b: { creator: string; pour: "createur" | "marque"; corps: string; objet?: string; destinataire?: string; collab?: string | null }) =>
  ecrire("fl_proposer", {
    p_creator: b.creator, p_pour: b.pour, p_corps: b.corps,
    p_objet: b.objet || null, p_destinataire: b.destinataire || null, p_collab: b.collab || null,
  });

// ── Fondateurs (Réglages › Freelances) ─────────────────────────────────────────

export type FreelanceCompte = {
  user_id: string; email: string; nom: string | null; actif: boolean; createurs: string[];
  derniere_action: string | null; a_valider: number; created_at: string;
};
export type BrouillonAValider = FlBrouillon & { user_id: string };
export type LigneJournal = { id: string; user_id: string; par: string | null; action: string; creator: string | null; cible: string | null; detail: string | null; created_at: string };
export type LectureFreelances =
  | { etat: "ok"; comptes: FreelanceCompte[]; brouillons: BrouillonAValider[]; journal: LigneJournal[] }
  | { etat: "sql" }
  | { etat: "erreur" };

export async function lireFreelances(): Promise<LectureFreelances> {
  const [c, b, j] = await Promise.all([
    supabase.rpc("freelances_liste"),
    supabase.from("freelance_brouillons").select("id,user_id,creator,pour,collab_id,destinataire,objet,corps,statut,note,traite_at,created_at")
      .order("created_at", { ascending: false }).limit(100),
    supabase.from("freelance_journal").select("id,user_id,par,action,creator,cible,detail,created_at")
      .order("created_at", { ascending: false }).limit(200),
  ]);
  if (c.error) return isMissingFunction(c.error) ? { etat: "sql" } : { etat: "erreur" };
  return {
    etat: "ok",
    comptes: (c.data as FreelanceCompte[] | null) ?? [],
    brouillons: b.error ? [] : ((b.data as BrouillonAValider[] | null) ?? []),
    journal: j.error ? [] : ((j.data as LigneJournal[] | null) ?? []),
  };
}

export const reglerCreateurs = (userId: string, createurs: string[], nom?: string) =>
  ecrire("freelance_regler", { p_user: userId, p_createurs: createurs, p_nom: nom ?? null });
export const retirerAcces = (userId: string) => ecrire("freelance_retirer", { p_user: userId });
export const rendreAcces = (userId: string) => ecrire("freelance_rendre", { p_user: userId });
export const traiterBrouillon = (id: string, valide: boolean, note?: string) =>
  ecrire("freelance_traiter", { p_id: id, p_valide: valide, p_note: note ?? null });

/** Crée le compte (fonction create-access) puis lui donne ses créateurs. */
export async function inviterFreelance(i: { email: string; nom: string; motDePasse: string; createurs: string[] }): Promise<{ ok: true } | { ok: false; message: string }> {
  const { data, error } = await supabase.functions.invoke("create-access", {
    body: { email: i.email.trim().toLowerCase(), password: i.motDePasse, role: "freelance", nom: i.nom.trim() },
  });
  const res = data as { ok?: boolean; userId?: string; role?: string; error?: string } | null;
  if (error || !res?.ok || !res.userId) {
    const code = res?.error ?? "";
    if (code === "email_deja_utilise") return { ok: false, message: "Cette adresse a déjà un compte." };
    if (code === "email_invalide") return { ok: false, message: "Adresse invalide." };
    return { ok: false, message: "Invitation impossible pour l'instant, réessaie." };
  }
  // Fonction create-access d'avant le 20/12 : elle aurait créé un compte créateur sans fiche.
  if (res.role !== "freelance") return { ok: false, message: "Compte créé sans le rôle freelance : la mise à jour de create-access n'est pas encore en ligne." };
  const err = await reglerCreateurs(res.userId, i.createurs, i.nom);
  return err ? { ok: false, message: `Compte créé, mais créateurs non enregistrés : ${err}` } : { ok: true };
}
