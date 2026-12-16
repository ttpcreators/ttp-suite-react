import { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";
import { fetchAllRows } from "./fetchAllRows";
import { useLiveKey } from "./useLive";
import { getCache, setCache } from "./viewCache";
import { cleMarque, IMMOBILE_JOURS, joursDepuis } from "./prospectMouvement";
import { pistesARelancer, type MarqueContact, type MarqueProspect, type MarqueSequence } from "./marquesDuJour";

/**
 * Lectures des marques à relancer d'Aujourd'hui (règles : lib/marquesDuJour.ts). Gardées en
 * mémoire seulement, jamais sur l'appareil. Le Répertoire est lourd : on ne lit les échanges que
 * des marques dont la ligne du pipeline n'a pas bougé depuis 14 jours. Une lecture ratée garde ce
 * qui est affiché et ne signale rien : jamais de marque « sans nouvelle » par erreur.
 */
export function useMarquesDuJour(enabled: boolean): { prospects: MarqueProspect[] | null; contacts: MarqueContact[] | null; sequences: MarqueSequence[] | null } {
  const live = useLiveKey();
  const [prospects, setProspects] = useState<MarqueProspect[] | null>(() => getCache("aujourdhui:prospects"));
  const [sequences, setSequences] = useState<MarqueSequence[] | null>(() => getCache("aujourdhui:sequences"));
  const [contacts, setContacts] = useState<MarqueContact[] | null>(() => getCache("aujourdhui:marquesContacts"));

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void supabase
      .from("prospects")
      .select("id,brand,contact,value,stage,creator,contact_id,updated_at")
      .order("sort_order")
      .then(({ data, error }) => {
        if (!alive || error) return;
        const list = (data as MarqueProspect[]) ?? [];
        setCache("aujourdhui:prospects", list);
        setProspects(list);
      });
    void fetchAllRows<MarqueSequence>((from, to) =>
      supabase.from("contacts").select("id,brand,person,email,sequence,email_check,touches").eq("sequence->>statut", "en_cours").order("id").range(from, to),
    ).then(({ data, error }) => {
      if (!alive || error) return;
      setCache("aujourdhui:sequences", data);
      setSequences(data);
    });
    return () => {
      alive = false;
    };
  }, [live, enabled]);

  // Marques à vérifier : seule une nouvelle liste relance la lecture des fiches.
  const aVerifier = useMemo(
    () =>
      JSON.stringify(
        pistesARelancer(prospects ?? [])
          .filter((p) => !p.updated_at || joursDepuis(p.updated_at, Date.now()) >= IMMOBILE_JOURS)
          .map((p) => [cleMarque(p.brand), p.contact_id ?? ""]),
      ),
    [prospects],
  );
  useEffect(() => {
    if (!enabled) return;
    const pistes = JSON.parse(aVerifier) as [string, string][];
    if (!pistes.length) return;
    let alive = true;
    void (async () => {
      const noms = new Set(pistes.map(([k]) => k).filter(Boolean));
      const liees = new Set(pistes.map(([, id]) => id).filter(Boolean));
      const { data, error } = await fetchAllRows<{ id: string; brand: string | null }>((from, to) => supabase.from("contacts").select("id,brand").order("id").range(from, to));
      if (!alive || error) return;
      const ids = data.filter((c) => liees.has(c.id) || noms.has(cleMarque(c.brand))).map((c) => c.id);
      const out: MarqueContact[] = [];
      // Par paquets : l'adresse d'une requête a une longueur maximale.
      for (let i = 0; i < ids.length; i += 100) {
        const r = await supabase.from("contacts").select("id,brand,person,email,touches,last_contacted").in("id", ids.slice(i, i + 100));
        if (!alive || r.error) return;
        out.push(...((r.data as MarqueContact[]) ?? []));
      }
      setCache("aujourdhui:marquesContacts", out);
      setContacts(out);
    })();
    return () => {
      alive = false;
    };
  }, [aVerifier, enabled]);

  return { prospects, contacts, sequences };
}
