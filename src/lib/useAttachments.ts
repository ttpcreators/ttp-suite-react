import { useState } from "react";
import { toast } from "@/components/ui/toast";
import { ATTACH_MAX_BYTES, readAttachment, type OutAttachment } from "@/lib/mailSend";
import { renommerPiece } from "@/lib/nomPiece";

/**
 * Pièces jointes d'un mail en cours d'écriture (18 Mo au total). `initial` : pièces déjà
 * jointes à l'ouverture (brouillon gardé, PDF d'une facture).
 */
export function useAttachments(initial?: OutAttachment[] | (() => OutAttachment[])) {
  const [files, setFiles] = useState<OutAttachment[]>(initial ?? []);
  const total = files.reduce((n, f) => n + f.size, 0);

  const add = async (list: FileList | null) => {
    if (!list?.length) return;
    let sum = total;
    const next: OutAttachment[] = [];
    for (const f of Array.from(list)) {
      if (sum + f.size > ATTACH_MAX_BYTES) {
        toast(`« ${f.name} » dépasse la limite de 18 Mo au total`);
        continue;
      }
      try {
        next.push(await readAttachment(f));
        sum += f.size;
      } catch {
        toast(`Impossible de lire « ${f.name} »`);
      }
    }
    if (next.length) setFiles((cur) => [...cur, ...next]);
  };
  const remove = (i: number) => setFiles((cur) => cur.filter((_, k) => k !== i));
  const clear = () => setFiles([]);
  /**
   * Donne un titre à la pièce `i` (son extension reste). Rend la pièce renommée, ou null
   * si son nom ne change pas (titre vide, même nom).
   */
  const rename = (i: number, titre: string): OutAttachment | null => {
    const f = files[i];
    if (!f) return null;
    const filename = renommerPiece(f.filename, titre);
    if (filename === f.filename) return null;
    const renamed = { ...f, filename };
    setFiles((cur) => cur.map((x) => (x === f ? renamed : x)));
    return renamed;
  };
  return { files, total, add, remove, clear, rename, setFiles };
}
