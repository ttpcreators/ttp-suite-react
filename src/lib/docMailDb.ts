import { supabase } from "@/lib/supabase";
import { likeExact, pickContactEmail } from "@/lib/docMail";

/**
 * Adresse de la marque dans Contacts (fiche au nom exact de la marque, sans tenir compte
 * des majuscules ; la plus récemment contactée d'abord). "" si rien, ou si la lecture échoue :
 * le rédacteur s'ouvre alors avec un destinataire à saisir.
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
