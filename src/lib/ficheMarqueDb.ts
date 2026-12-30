import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { rechercheMails, type FicheMail } from "./ficheMarque";

/*
 * Mails de la fiche marque (règles : ficheMarque.ts) : les fils Gmail échangés avec ses contacts,
 * lus par la même fonction que la page Mails. En mémoire seulement, jamais gardés sur l'appareil.
 */

type Res = { ok?: boolean; threads?: FicheMail[] } | null;

/** undefined : lecture en cours ; null : illisibles pour l'instant. */
export function useMailsMarque(emails: readonly string[]): FicheMail[] | null | undefined {
  const q = rechercheMails(emails);
  const [lu, setLu] = useState<{ q: string; mails: FicheMail[] | null } | null>(null);
  useEffect(() => {
    if (!q) return;
    let alive = true;
    void supabase.functions.invoke("gmail-history", { body: { inbox: true, box: "all", q } }).then(
      ({ data, error }) => {
        const r = data as Res;
        if (alive) setLu({ q, mails: !error && r?.ok && Array.isArray(r.threads) ? r.threads : null });
      },
      () => alive && setLu({ q, mails: null }),
    );
    return () => {
      alive = false;
    };
  }, [q]);
  if (!q) return [];
  return lu?.q === q ? lu.mails : undefined;
}
