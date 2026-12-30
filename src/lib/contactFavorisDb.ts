/*
 * Contacts · FAVORIS : accès base (logique pure dans supabase/functions/_shared/contactFavoris.ts).
 * L'app marche AVANT le SQL : sans la table `contact_favoris`, ni étoile ni onglet Favoris.
 */
import { supabase } from "./supabase";
import { chargerPersonnes } from "./todoResponsableDb";
import { noteFavori, typeFavori, type Favori, type FavoriType } from "../../supabase/functions/_shared/contactFavoris.ts";

/** Table absente (SQL pas encore lancé) ? */
const tableAbsente = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /contact_favoris/i.test(e.message ?? ""));

/** Tous les favoris de l'agence, ou null si la table n'existe pas encore. */
export async function chargerFavoris(): Promise<Favori[] | null> {
  const { data, error } = await supabase
    .from("contact_favoris")
    .select("id, contact_id, user_id, type, note, created_at")
    .order("created_at")
    .limit(5000);
  if (error) return tableAbsente(error) ? null : [];
  return (data ?? []) as Favori[];
}

/** user_id → nom du compte (« Gianni.V »), pour afficher qui a mis l'étoile. */
export async function chargerNomsEquipe(): Promise<Map<string, string>> {
  const l = await chargerPersonnes();
  return new Map(l.map((p) => [p.user_id, p.nom]));
}

/** Met l'étoile (ou change le type / la note du sien). Renvoie la ligne, ou null en cas d'échec. */
export async function poserFavori(contactId: string, moi: string, type: FavoriType, note?: string | null): Promise<Favori | null> {
  const row = { contact_id: contactId, user_id: moi, type: typeFavori(type) ?? "Autre", note: noteFavori(note) };
  const { data, error } = await supabase
    .from("contact_favoris")
    .upsert(row, { onConflict: "contact_id,user_id" })
    .select("id, contact_id, user_id, type, note, created_at")
    .maybeSingle<Favori>();
  if (error || !data) return null;
  return data;
}

/** Retire l'étoile du compte connecté (jamais celle d'un autre : la RLS le refuse aussi). */
export async function retirerFavori(contactId: string, moi: string): Promise<boolean> {
  const { error } = await supabase.from("contact_favoris").delete().eq("contact_id", contactId).eq("user_id", moi);
  return !error;
}
