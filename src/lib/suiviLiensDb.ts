import { useEffect, useState } from "react";
import { fetchAllRows } from "./fetchAllRows";
import type { ContactSuivi, LigneSuivi } from "./suiviLiens";
import { supabase } from "./supabase";
import { useLiveKey } from "./useLive";
import { getCache, setCache } from "./viewCache";

/* Lectures du suivi des liens (vue `suivi_resume`, SQL 2027-01-01-suivi-liens). SQL pas encore lancé : « absente ». */

const COLONNES = "email, page, premier_envoi, dernier_envoi, envois, ouvertures, premiere, derniere";
const absente = (e: { code?: string } | null) => /42P01|PGRST205/.test(e?.code ?? "");

/** Les pages envoyées à une adresse. null : rien à montrer (pas encore lu, pas encore en service, erreur). */
export function useSuiviContact(email: string | null | undefined): LigneSuivi[] | null {
  const e = (email ?? "").trim().toLowerCase();
  const [lu, setLu] = useState<{ e: string; l: LigneSuivi[] } | null>(null);
  const live = useLiveKey();
  useEffect(() => {
    if (!e) return;
    let vif = true;
    void supabase.from("suivi_resume").select(COLONNES).eq("email", e).limit(100).then(({ data, error }) => {
      if (vif && !error) setLu({ e, l: (data as LigneSuivi[] | null) ?? [] });
    });
    return () => {
      vif = false;
    };
  }, [e, live]);
  return lu && lu.e === e ? lu.l : null;
}

type Lecture = { etat: "lecture" | "absente" | "erreur" | "ok"; lignes: LigneSuivi[]; contacts: ContactSuivi[]; pages: Record<string, string> };
/** Tout le suivi, avec les fiches contact et le nom des pages de vente. */
export function useSuiviLiens(): Lecture {
  const [lu, setLu] = useState<Lecture>(() => getCache<Lecture>("suivi-liens") ?? { etat: "lecture", lignes: [], contacts: [], pages: {} });
  const live = useLiveKey();
  useEffect(() => {
    let vif = true;
    void (async () => {
      const s = await fetchAllRows<LigneSuivi>((de, a) => supabase.from("suivi_resume").select(COLONNES).order("email").order("page").range(de, a));
      if (!vif) return;
      if (s.error) return setLu((x) => (x.etat === "ok" ? x : { ...x, etat: absente(s.error as { code?: string }) ? "absente" : "erreur" }));
      const [c, p] = await Promise.all([
        fetchAllRows<ContactSuivi>((de, a) => supabase.from("contacts").select("id, email, brand, person").order("id").range(de, a)),
        supabase.from("propositions").select("jeton, marque").limit(1000),
      ]);
      if (!vif) return;
      const neuf: Lecture = {
        etat: "ok", lignes: s.data, contacts: c.data,
        pages: Object.fromEntries(((p.data as { jeton: string; marque: string }[] | null) ?? []).map((x) => [`proposition/${x.jeton.slice(0, 12)}`, x.marque])),
      };
      setCache("suivi-liens", neuf);
      setLu(neuf);
    })();
    return () => {
      vif = false;
    };
  }, [live]);
  return lu;
}
