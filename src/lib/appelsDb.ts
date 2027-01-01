/*
 * Les appels de Marc (Duo Calls App, 1er janvier 2027) : résumés et textes, lus par deux comptes seulement
 * (sql/2027-01-01-appels.sql). L'app lit, elle n'écrit jamais : Alfred dépose et retire.
 * Avant ce SQL, hors connexion ou pour un autre compte : rien ne s'affiche, la page n'est pas au menu.
 */
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useLiveKey } from "@/lib/useLive";
import { COLONNES_APPEL, lireAppel, parolesDe, type Appel, type Parole } from "../../supabase/functions/_shared/appels.ts";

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

/** Ce qui accompagne le résumé : le débrief de Marc et la voix qui manque. Une ligne ici : le texte peut se lire. */
export type NoteAppel = { debrief: string | null; manque: string | null };
export function useNotesAppels(actif: boolean): ReadonlyMap<string, NoteAppel> {
  const [notes, setNotes] = useState<ReadonlyMap<string, NoteAppel>>(new Map());
  const live = useLiveKey();
  useEffect(() => {
    if (!actif) return;
    let vif = true;
    void supabase.from("appels_textes").select("id, debrief, manque").limit(1000).then(({ data, error }) => {
      if (vif && !error) setNotes(new Map((data as ({ id: string } & NoteAppel)[]).map((l) => [l.id, l])));
    });
    return () => {
      vif = false;
    };
  }, [actif, live]);
  return notes;
}

/** Le texte entier d'un appel, demandé seulement quand on l'ouvre. */
export function useTexteAppel(id: string): { etat: "lecture" | "erreur" | "ok"; paroles: Parole[]; brut: string } {
  const [lu, setLu] = useState<{ etat: "lecture" | "erreur" | "ok"; paroles: Parole[]; brut: string }>({ etat: "lecture", paroles: [], brut: "" });
  useEffect(() => {
    let vif = true;
    void supabase.from("appels_textes").select("texte").eq("id", id).maybeSingle().then(({ data, error }) => {
      if (!vif) return;
      const texte = String((data as { texte?: string | null } | null)?.texte ?? "");
      setLu({ etat: error ? "erreur" : "ok", paroles: parolesDe(texte), brut: texte });
    });
    return () => {
      vif = false;
    };
  }, [id]);
  return lu;
}

/** Les appels dont le texte contient tous ces mots, avec les phrases trouvées. */
export function usePassages(mots: string): ReadonlyMap<string, string[]> {
  const [lu, setLu] = useState<{ mots: string; passages: ReadonlyMap<string, string[]> }>({ mots: "", passages: new Map() });
  const cherche = mots.trim();
  useEffect(() => {
    if (cherche.length < 2) return;
    let vif = true;
    const attente = window.setTimeout(() => {
      void supabase.rpc("chercher_appels", { p_mots: cherche }).then(({ data, error }) => {
        if (vif) setLu({ mots: cherche, passages: new Map(error ? [] : (data as { id: string; extraits: string[] | null }[]).map((l) => [l.id, l.extraits ?? []])) });
      });
    }, 300);
    return () => {
      vif = false;
      window.clearTimeout(attente);
    };
  }, [cherche]);
  return lu.mots === cherche ? lu.passages : AUCUN;
}
const AUCUN: ReadonlyMap<string, string[]> = new Map();
