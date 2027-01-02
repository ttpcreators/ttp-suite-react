// ============================================================================
// alfred-pont/fichier.ts : un fichier de l'agence pour l'iMac d'Alfred (demande de Marc, 31 décembre
// 2026 : « qu'il puisse les télécharger »). LECTURE SEULE. L'id vient de l'outil `fichiers` (copie
// Drive de la nuit) ou d'une fiche de la page Documents (un fichier déposé aujourd'hui).
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { lireFichier } from "../_shared/drive.ts";
import { getAccessToken } from "../_shared/google.ts";
import { nomPropre, typeAccepte, typeDuNom } from "../_shared/piecesJointes.ts";

const MAX = 25 * 1024 * 1024;
export type FichierAgence = { nom: string; type: string; octets: ArrayBuffer } | { erreur: string };

/** Le nom avec son extension (une fiche s'appelle souvent « Contrat Nova », sans « .pdf »), et le type s'il est pris. */
export function nomEtType(nom: string, chemin: string): { nom: string; type: string } | null {
  const ext = /\.[a-z0-9]{2,5}$/i.exec(chemin)?.[0] ?? "";
  const complet = nomPropre(typeDuNom(nom) ? nom : `${nom}${ext}`);
  const type = typeDuNom(complet);
  return type && typeAccepte(type) ? { nom: complet, type } : null;
}

/** Un contenu rendu par un lien (WeTransfer, Drive…) est rangé dans un petit texte : c'est son adresse qui sert, pas le fichier. */
const lienRendu = (texte: string) => /^Lien : (https?:\/\/\S+)\s*$/m.exec(texte)?.[1] ?? null;
const parLien = (lien: string) => ({ erreur: `pas de fichier : le contenu a été rendu par ce lien, à ouvrir ou à donner tel quel : ${lien}` });

export async function fichierAgence(sb: SupabaseClient, id: string, lire = async (drive: string) => lireFichier(await getAccessToken(sb), drive)): Promise<FichierAgence> {
  const inconnu = { erreur: "fichier inconnu : reprends l'id avec fichiers, ou dans la page Documents" };
  const pasPris = { erreur: "ce type de fichier ne se télécharge pas ici (PDF, image, Word, Excel ou PowerPoint)" };
  const trop = { erreur: "fichier de plus de 25 Mo : à ouvrir dans l'app" };
  const { data: copie } = await sb.from("fichiers_copies").select("nom, octets, drive_id").eq("id", id).eq("etat", "copie").maybeSingle();
  if (copie) {
    const c = copie as { nom: string; octets: number | null; drive_id: string };
    const n = nomEtType(c.nom, c.nom);
    if (!n) {
      const texte = /\.txt$/i.test(c.nom) && Number(c.octets ?? 0) < 20_000 ? await lire(c.drive_id) : null;
      const lien = texte && lienRendu(new TextDecoder().decode(texte));
      return lien ? parLien(lien) : pasPris;
    }
    if (Number(c.octets ?? 0) > MAX) return trop;
    const octets = await lire(c.drive_id);
    return octets ? { ...n, octets: new Uint8Array(octets).buffer } : { erreur: "ce fichier n'est plus dans Drive (supprimé à la main)" };
  }
  const { data: doc } = await sb.from("documents").select("name, path").eq("id", id).maybeSingle();
  if (!doc) return inconnu;
  const d = doc as { name: string | null; path: string };
  const n = nomEtType(String(d.name || d.path.split("/").pop()), d.path);
  const rendu = /\/contenu-lien-[^/]*\.txt$/.test(d.path);
  if (!n && !rendu) return pasPris;
  const { data: f, error } = await sb.storage.from("documents").download(d.path);
  if (error || !f) return { erreur: "fichier introuvable dans le stockage" };
  const lien = rendu ? lienRendu(await f.text()) : null;
  if (!n) return lien ? parLien(lien) : pasPris;
  return f.size > MAX ? trop : { ...n, octets: await f.arrayBuffer() };
}
