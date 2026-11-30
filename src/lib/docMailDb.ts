import { supabase } from "@/lib/supabase";
import { getAppState, invalidateAppState, listAppStateKey } from "@/lib/appState";
import { todayISO } from "@/lib/dates";
import { likeExact, pickContactEmail } from "@/lib/docMail";

/**
 * Adresse de la marque dans Contacts (fiche au nom exact de la marque, sans tenir compte
 * des majuscules ; la plus récemment contactée d'abord). "" si rien, ou si la lecture échoue :
 * le rédacteur s'ouvre alors avec un destinataire à saisir.
 * Fiches de l'agence seulement (`creator` vide) : un créateur peut ajouter ses propres
 * contacts, qui ne doivent jamais recevoir une facture ou un devis de l'agence.
 */
export async function brandContactEmail(names: string[]): Promise<string> {
  for (const name of names) {
    const b = likeExact(name);
    if (!b) continue;
    try {
      const { data, error } = await supabase
        .from("contacts")
        .select("email, last_contacted")
        .ilike("brand", b)
        .is("creator", null)
        .not("email", "is", null)
        .order("last_contacted", { ascending: false, nullsFirst: false })
        .limit(5);
      if (error) continue;
      const email = pickContactEmail(data as { email: string | null }[] | null);
      if (email) return email;
    } catch {
      /* réseau : on essaie le nom suivant */
    }
  }
  return "";
}

/** Devis du blob agence (clé `quotes`) : les champs lus ici. */
type QuoteRow = { id: string; ref?: string; status?: string; sentAt?: string };

/**
 * Mail d'un devis vraiment parti, depuis sa fenêtre d'envoi ou par « Réessayer » (envois
 * échoués) : un brouillon passe « Envoyé » (date gardée pour les relances J+2, J+5, J+10).
 * Devis relu juste avant : un changement fait ailleurs pendant le délai d'annulation n'est
 * pas écrasé. Renvoie le devis modifié, null s'il n'y avait rien à changer (déjà envoyé,
 * accepté, supprimé). Lève si la lecture ou l'écriture échoue.
 */
export async function markQuoteSent<T extends QuoteRow>(id: string): Promise<T | null> {
  invalidateAppState();
  const list = (await getAppState())["quotes"];
  const fresh = (Array.isArray(list) ? (list as T[]) : []).find((x) => x?.id === id);
  if (!fresh || fresh.status !== "brouillon") return null;
  const next = { ...fresh, status: "envoye", sentAt: fresh.sentAt ?? todayISO() } as T;
  if (!(await listAppStateKey("quotes", [next]))) throw new Error("devis");
  return next;
}
