import { supabase } from "./supabase";
import { tableMailsAbsente, type CollabMail } from "./collabMails";

/** Les mails reliés à une collab, les plus récents d'abord ; [] si la table n'existe pas encore. */
export async function loadCollabMails(collabId: string): Promise<CollabMail[]> {
  const { data, error } = await supabase.from("collab_mails").select("*").eq("collab_id", collabId).order("cree_le", { ascending: false }).limit(50);
  if (error) {
    if (!tableMailsAbsente(error)) console.warn("[collab_mails]", error.message);
    return [];
  }
  return (data as CollabMail[]) ?? [];
}
