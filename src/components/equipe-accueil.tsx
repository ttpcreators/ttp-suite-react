import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useLiveKey } from "@/lib/useLive";
import { getCache, setCache } from "@/lib/viewCache";

type Proposition = { contexte: string | null; agent_id?: string | null; grant_id?: string | null };

/** Propositions des agents qui attendent un accord. null : pas encore lu, ou réservé aux fondateurs. */
export function useAccords(actif: boolean): { n: number; propositions: Proposition[] } | null {
  const live = useLiveKey();
  const [n, setN] = useState<{ n: number; propositions: Proposition[] } | null>(() => getCache("aujourdhui:accords"));
  useEffect(() => {
    if (!actif) return;
    let vivant = true;
    void supabase.schema("agent").from("actions").select("contexte, agent_id, grant_id").eq("statut", "a_valider").limit(500).then(({ data, error }) => {
      if (!vivant || error) return;
      // Même compte que la page Agents : une proposition déclarée périmée par l'agent n'attend plus.
      const propositions = ((data as Proposition[] | null) ?? []).filter((a) => !/^\s*p[ée]rim[ée]/i.test(a.contexte ?? ""));
      const lu = { n: propositions.length, propositions };
      setN(lu);
      setCache("aujourdhui:accords", lu);
    });
    return () => {
      vivant = false;
    };
  }, [actif, live]);
  return actif ? n : null;
}
