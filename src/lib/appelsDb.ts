/*
 * Les appels de Marc (Duo Calls App, 1er janvier 2027) : leurs résumés, lus par deux comptes seulement
 * (sql/2027-01-01-appels.sql). L'app lit, elle n'écrit jamais : Alfred dépose et retire.
 * Avant ce SQL, hors connexion ou pour un autre compte : rien ne s'affiche, la page n'est pas au menu.
 */
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useLiveKey } from "@/lib/useLive";
import { COLONNES_APPEL, lireAppel, type Appel } from "../../supabase/functions/_shared/appels.ts";

/** Ce compte peut-il lire les appels ? Faux tant que la base n'a pas dit oui. */
export function useLitAppels(fondateur: boolean): boolean {
  const [lit, setLit] = useState(false);
  useEffect(() => {
    if (!fondateur) return;
    let vif = true;
    void supabase.rpc("lit_appels").then(({ data, error }) => {
      if (vif) setLit(!error && data === true);
    });
    return () => {
      vif = false;
    };
  }, [fondateur]);
  return fondateur && lit;
}

export type LectureAppels = { etat: "lecture" | "erreur" | "ok"; appels: Appel[] };
/** Les appels, les plus récents d'abord ; ceux d'un créateur si on le donne. Jamais gardés sur l'appareil. */
export function useAppels(actif: boolean, creatorId?: string): LectureAppels {
  const [lu, setLu] = useState<LectureAppels>({ etat: "lecture", appels: [] });
  const live = useLiveKey();
  useEffect(() => {
    if (!actif) return;
    let vif = true;
    let q = supabase.from("appels_resumes").select(COLONNES_APPEL).order("jour", { ascending: false }).order("heure", { ascending: false }).limit(1000);
    if (creatorId) q = q.eq("creator_id", creatorId);
    void q.then(({ data, error }) => {
      if (!vif) return;
      // Une coupure ne vide pas la liste déjà lue.
      if (error) setLu((x) => (x.etat === "ok" ? x : { etat: "erreur", appels: [] }));
      else setLu({ etat: "ok", appels: (data as Record<string, unknown>[]).map(lireAppel) });
    });
    return () => {
      vif = false;
    };
  }, [actif, creatorId, live]);
  return lu;
}
