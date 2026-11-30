import { supabase } from "./supabase";
import { insertCreatorDoc } from "./creatorDocsDb";
import { nomDepotContenu, texteDepotContenu, type ContenuEnvoi } from "./contenuEnvoye";

/*
 * « C'est fait » sur un contenu à rendre (page Aujourd'hui du créateur) : dépôt d'un petit
 * fichier texte dans SON dossier, comme « Envoyer mon contenu » (mêmes droits : règles
 * documents_creator_insert et documents_obj_creator_insert, chemin creator-uploads/<compte>/).
 * La base pose le repère « nouveau » de l'agence (documents_activity, SQL 2026-11-27) : le
 * dépôt apparaît dans « Les créateurs attendent ». Le push est envoyé par l'appelant.
 * Logique pure (nom, texte) : src/lib/contenuEnvoye.ts.
 */

export type DepotContenu = { id: string; creator: string; name: string; type: string; size: string; path: string; sort_order: number; collab_id?: string | null; created_at?: string | null };

/** Dépose la preuve d'envoi ; null si rien n'est enregistré (le créateur doit le savoir). */
export async function deposerContenuEnvoye(input: {
  creator: string;
  brand: string;
  collabId: string | null;
  envoi: ContenuEnvoi;
  /** Date affichée dans le nom (« 30 nov. ») et dans le texte. */
  jour: string;
}): Promise<DepotContenu | null> {
  try {
    const { data: u } = await supabase.auth.getUser();
    const uid = u?.user?.id;
    if (!uid || !input.creator.trim()) return null;
    const path = `creator-uploads/${uid}/contenu-${input.envoi.via === "lien" ? "lien" : "mail"}-${Date.now()}.txt`;
    const texte = texteDepotContenu({ creator: input.creator, brand: input.brand, envoi: input.envoi, quand: input.jour });
    const up = await supabase.storage
      .from("documents")
      .upload(path, new Blob([texte], { type: "text/plain;charset=utf-8" }), { contentType: "text/plain;charset=utf-8", upsert: false });
    if (up.error) return null;
    const created = await insertCreatorDoc(
      { creator: input.creator, name: nomDepotContenu(input.brand, input.envoi, input.jour), type: "contenu", size: "1 Ko", path, sort_order: 0 },
      input.collabId,
    );
    if (!created) {
      await supabase.storage.from("documents").remove([path]).catch(() => {});
      return null;
    }
    return created as DepotContenu;
  } catch {
    return null;
  }
}
