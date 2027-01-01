/*
 * Le dossier privé d'un créateur (Gianni, 1er janvier 2027) : fondateurs seulement, comme la table
 * `dossiers_createurs` (sql/2027-01-01-dossiers-createurs.sql). Avant ce SQL, ou pour un autre compte,
 * la lecture rend null et la fiche n'affiche rien.
 */
import { supabase } from "@/lib/supabase";
import { myDisplayName } from "@/lib/team";
import { lireDossier, type DossierPrive } from "../../supabase/functions/_shared/dossierPrive.ts";

export type LigneDossier = { dossier: DossierPrive; version: number };
export async function lireDossierPrive(creatorId: string): Promise<LigneDossier | null> {
  const { data, error } = await supabase.from("dossiers_createurs").select("contenu, version").eq("creator_id", creatorId).maybeSingle();
  return error ? null : { dossier: lireDossier(data?.contenu), version: data?.version ?? 0 };
}

/** `version` 0 : premier enregistrement. null : le dossier a changé ailleurs, ou rien n'est écrit. */
export async function ecrireDossierPrive(creatorId: string, version: number, dossier: DossierPrive): Promise<number | null> {
  const ligne = { contenu: lireDossier(dossier), maj_par: await myDisplayName() };
  const t = supabase.from("dossiers_createurs");
  const { data, error } = version
    ? await t.update(ligne).eq("creator_id", creatorId).eq("version", version).select("version")
    : await t.insert({ creator_id: creatorId, ...ligne }).select("version");
  return error || !data?.length ? null : (data[0].version as number);
}
