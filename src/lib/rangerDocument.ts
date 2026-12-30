import { toast } from "@/components/ui/toast";
import { insertCreatorDoc } from "./creatorDocsDb";
import { notifyCreator } from "./push";
import { supabase } from "./supabase";
import { titleCase } from "./utils";
import { refreshNow } from "./useLive";

export const DOC_MAX = 25 * 1024 * 1024;
const taille = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} Ko` : `${(n / 1024 / 1024).toFixed(1)} Mo`);
const propre = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "document";

/**
 * Range un fichier dans la page Documents. Un créateur dépose dans son propre dossier (seul endroit
 * que la base lui ouvre). Rend la ligne créée, ou null : rien ne reste dans le stockage.
 */
export async function rangerDocument(o: { fichier: File; nom: string; type: string; createur: string; collabId?: string | null; role: "agence" | "createur"; /** Le document signé d'où il vient (`sourceSignee`). */ source?: string }): Promise<{ id: string; path: string } | null> {
  let dossier = "";
  if (o.role === "createur") {
    const uid = (await supabase.auth.getSession()).data.session?.user.id;
    if (!uid) return null;
    dossier = `creator-uploads/${uid}/`;
  }
  const path = `${dossier}${Date.now()}-${o.source ? `de-${o.source}-` : ""}${propre(o.fichier.name)}`;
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

/**
 * Remplace le fichier d'un document sans créer de seconde ligne : le contrat signé par l'agence prend
 * la place de sa version à signer, là où le créateur le regarde. L'ancien fichier reste dans le stockage.
 * `chemin` : pour un contrat (HTML), qui doit rester dans « contracts/ » pour s'ouvrir (fichierSur.ts).
 */
export async function remplacerFichier(id: string, fichier: File, nom?: string, chemin?: string): Promise<{ id: string; path: string } | null> {
  const path = chemin ?? `${Date.now()}-${propre(fichier.name)}`;
  const up = await supabase.storage.from("documents").upload(path, fichier, { upsert: false, contentType: fichier.type || undefined });
  if (up.error) return null;
  const { data, error } = await supabase.from("documents").update({ path, size: taille(fichier.size), ...(nom ? { name: nom } : {}) }).eq("id", id).select("id");
  if (error || !data?.length) {
    await supabase.storage.from("documents").remove([path]).catch(() => {});
    return null;
  }
  refreshNow();
  return { id, path };
}

/** « Partager avec Léna » : le document entre dans ses documents, et elle est prévenue. */
export async function partagerDocument(id: string, createur: string, nom: string): Promise<void> {
  const { data, error } = await supabase.from("documents").select("creator").eq("id", id).maybeSingle<{ creator: string | null }>();
  if (error || !data) return void toast("Partage impossible, réessaie");
  if (data.creator === createur) return void toast(`Déjà dans les documents de ${titleCase(createur)}`);
  const r = await supabase.from("documents").update({ creator: createur }).eq("id", id);
  if (r.error) return void toast("Partage impossible, réessaie");
  notifyCreator("document", createur, nom, id);
  refreshNow();
  toast(`Ajouté aux documents de ${titleCase(createur)} ✓`);
}
