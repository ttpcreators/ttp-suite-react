import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { notifyAgency, notifyCreator } from "./push";
import { useLiveKey } from "./useLive";
import { getCache, setCache } from "./viewCache";
import { filNouvelles, type Nouvelle } from "./nouvelles";

const COLS = "id, sender, body, creator, created_at";

/** Le fil d'un créateur (ou, sans nom, les nouvelles des 14 derniers jours de tous), le plus récent d'abord. */
export function useNouvelles(creator?: string | null): { liste: Nouvelle[]; /** La première lecture est finie. */ lues: boolean; relire: () => void } {
  const live = useLiveKey();
  const cle = `nouvelles:${creator ?? "*"}`;
  const [liste, setListe] = useState<Nouvelle[]>(() => getCache<Nouvelle[]>(cle) ?? []);
  const [lues, setLues] = useState(() => getCache<Nouvelle[]>(cle) != null);
  const [tour, setTour] = useState(0);
  useEffect(() => {
    let alive = true;
    const q = supabase.from("messages").select(COLS).order("created_at", { ascending: false });
    const lire = creator ? q.eq("thread_key", filNouvelles(creator)).limit(30) : q.like("thread_key", "nouvelles:%").gte("created_at", new Date(Date.now() - 14 * 86400_000).toISOString()).limit(200);
    void lire.then(({ data, error }) => {
      if (alive) setLues(true);
      if (!alive || error) return; // lecture ratée : on garde ce qui est affiché
      setListe((data as Nouvelle[] | null) ?? []);
      setCache(cle, data ?? []);
    });
    return () => {
      alive = false;
    };
  }, [creator, cle, live, tour]);
  return { liste, lues, relire: useCallback(() => setTour((n) => n + 1), []) };
}

/** Écrit dans le fil et prévient l'autre. Faux si l'écriture a échoué. */
export async function envoyerNouvelle(creator: string, de: "createur" | "agence", body: string): Promise<boolean> {
  const { error } = await supabase.from("messages").insert({ thread_key: filNouvelles(creator), sender: de, body, creator });
  if (error) {
    console.warn("[nouvelles] envoi", error);
    return false;
  }
  if (de === "createur") notifyAgency("nouvelle", creator, body);
  else notifyCreator("message", creator, body, "nouvelles");
  return true;
}
