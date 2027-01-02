/** Écriture de « Contenus reçus » : les dépôts notés transmis à la marque (blob agence, par fusion). */
import { mergeAppStateKey } from "./appState";
import { LIEN_DEPOT, lienDuDepot } from "./contenuEnvoye";
import { supabase } from "./supabase";
import { myDisplayName } from "./team";
import { CLE_CONTENUS_TRANSMIS } from "./contenusRecus";

/** Contenu rendu par lien : l'adresse WeTransfer ou Drive elle-même, pas le petit fichier qui la porte. Null sinon. */
export async function lienDepose(path: string | null | undefined): Promise<string | null> {
  if (!path || !LIEN_DEPOT.test(path)) return null;
  const { data } = await supabase.storage.from("documents").download(path);
  return data ? lienDuDepot(await data.text()) : null;
}

/** Après le mail « Envoyer à la marque » parti : chaque dépôt passe « Transmis à la marque ». */
export async function noterContenusTransmis(ids: readonly string[]): Promise<boolean> {
  if (!ids.length) return true;
  const par = await myDisplayName().catch(() => "");
  const at = new Date().toISOString();
  return mergeAppStateKey(CLE_CONTENUS_TRANSMIS, Object.fromEntries(ids.map((id) => [id, { at, ...(par ? { par } : {}) }])));
}
