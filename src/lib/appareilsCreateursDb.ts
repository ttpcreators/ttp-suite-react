import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { createursPrevenus, type Abonnement, type CompteCreateur, type Prevenu } from "@/lib/appareilsCreateurs";

/** null : pas encore lu, ou lecture impossible (rien n'est affiché plutôt qu'un faux « pas activées »). */
export function useCreateursPrevenus(noms: readonly string[]): Prevenu[] | null {
  const [lu, setLu] = useState<{ comptes: CompteCreateur[]; abonnements: Abonnement[] } | null>(null);
  useEffect(() => {
    let vif = true;
    void Promise.all([
      supabase.from("profiles").select("user_id, creator_name").eq("role", "creator"),
      supabase.from("push_subscriptions").select("user_id, ua"),
    ]).then(([c, a]) => {
      if (vif && !c.error && !a.error) setLu({ comptes: (c.data ?? []) as CompteCreateur[], abonnements: (a.data ?? []) as Abonnement[] });
    });
    return () => {
      vif = false;
    };
  }, []);
  return lu && createursPrevenus(noms, lu.comptes, lu.abonnements);
}
