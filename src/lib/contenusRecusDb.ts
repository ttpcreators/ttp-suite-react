/** Écriture de « Contenus reçus » : les dépôts notés transmis à la marque (blob agence, par fusion). */
import { mergeAppStateKey } from "./appState";
import { myDisplayName } from "./team";
import { CLE_CONTENUS_TRANSMIS } from "./contenusRecus";

/** Après le mail « Envoyer à la marque » parti : chaque dépôt passe « Transmis à la marque ». */
export async function noterContenusTransmis(ids: readonly string[]): Promise<boolean> {
  if (!ids.length) return true;
  const par = await myDisplayName().catch(() => "");
  const at = new Date().toISOString();
  return mergeAppStateKey(CLE_CONTENUS_TRANSMIS, Object.fromEntries(ids.map((id) => [id, { at, ...(par ? { par } : {}) }])));
}
