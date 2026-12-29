import { insertCreatorDoc } from "./creatorDocsDb";
import { supabase } from "./supabase";
import { refreshNow } from "./useLive";

export const DOC_MAX = 25 * 1024 * 1024;
const taille = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} Ko` : `${(n / 1024 / 1024).toFixed(1)} Mo`);
const propre = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "document";

/**
 * Range un fichier dans la page Documents. Un créateur dépose dans son propre dossier (seul endroit
 * que la base lui ouvre). Rend la ligne créée, ou null : rien ne reste dans le stockage.
 */
export async function rangerDocument(o: { fichier: File; nom: string; type: string; createur: string; collabId?: string | null; role: "agence" | "createur" }): Promise<{ id: string; path: string } | null> {
  let dossier = "";
  if (o.role === "createur") {
    const uid = (await supabase.auth.getSession()).data.session?.user.id;
    if (!uid) return null;
    dossier = `creator-uploads/${uid}/`;
  }
  const path = `${dossier}${Date.now()}-${propre(o.fichier.name)}`;
  const up = await supabase.storage.from("documents").upload(path, o.fichier, { upsert: false, contentType: o.fichier.type || undefined });
  if (up.error) return null;
  const ligne = await insertCreatorDoc({ name: o.nom, type: o.type, size: taille(o.fichier.size), creator: o.createur, path, sort_order: 0 }, o.collabId);
  if (!ligne) {
    await supabase.storage.from("documents").remove([path]).catch(() => {});
    return null;
  }
  refreshNow();
  return { id: ligne.id, path };
}
