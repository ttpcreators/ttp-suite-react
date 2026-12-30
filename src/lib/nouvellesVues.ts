import { useEffect, useRef } from "react";
import { isMissingFunction } from "./appState";
import { supabase } from "./supabase";

const UNE_MINUTE = 60_000;

/**
 * Le créateur a son espace sous les yeux : ce qu'aucune notification ne lui avait porté est vu, et
 * son mail du soir ne le redira pas (fonction SQL `nouvelles_vues`, 2026-12-29 ; règles :
 * supabase/functions/_shared/mailDuSoirDb.ts). À l'ouverture, au retour dans l'app et quand il
 * change d'onglet, une fois par minute au plus. `actif` faux : aperçu par l'agence.
 */
export function useNouvellesVues(actif: boolean, onglet: string): void {
  const dernier = useRef(0);
  const absente = useRef(false); // avant le SQL : plus redemandée pendant la visite
  useEffect(() => {
    if (!actif) return;
    const dire = async () => {
      if (absente.current || document.visibilityState !== "visible" || Date.now() - dernier.current < UNE_MINUTE) return;
      dernier.current = Date.now();
      const { error } = await supabase.rpc("nouvelles_vues");
      if (isMissingFunction(error)) absente.current = true;
    };
    void dire();
    const auPremierPlan = () => void dire();
    document.addEventListener("visibilitychange", auPremierPlan);
    return () => document.removeEventListener("visibilitychange", auPremierPlan);
  }, [actif, onglet]);
}
