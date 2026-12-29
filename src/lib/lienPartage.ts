/*
 * Le lien à envoyer pour un fichier du stockage : court et à notre nom (_shared/lienCourt.ts), au
 * lieu de l'adresse technique du stockage. SQL 2026-12-29-liens-courts pas encore passé, ou base
 * muette : l'ancien lien signé, qui marche toujours. null : fichier introuvable.
 */
import { supabase } from "@/lib/supabase";
import { viewableUrl } from "@/lib/openLater";
import { LIEN_JOURS_DEFAUT, lienCourt, titreFichier } from "../../supabase/functions/_shared/lienCourt.ts";

export async function lienPartage(chemin: string, nom: string, jours = LIEN_JOURS_DEFAUT): Promise<string | null> {
  // D'abord le fichier : un lien court vers un fichier absent partirait chez une marque.
  const { data, error } = await supabase.storage.from("documents").createSignedUrl(chemin, 60 * 60 * 24 * jours);
  if (error || !data?.signedUrl) return null;
  const titre = titreFichier(nom || (chemin.split("/").pop() ?? ""));
  const r = await supabase.from("liens_courts").insert({ titre, cible: chemin, expire_le: new Date(Date.now() + jours * 86_400_000).toISOString() }).select("code").single();
  return r.data?.code ? lienCourt("fichier", titre, String(r.data.code)) : viewableUrl(data.signedUrl);
}
