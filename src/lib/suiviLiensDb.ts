import { useEffect, useState } from "react";
import { fetchAllRows } from "./fetchAllRows";
import { periodeSuivi, type BilanSuivi, type ContactSuivi, type Filtre, type LigneSuivi, type Periode } from "./suiviLiens";
import { siteSlugs, type MkRow } from "./mediakitSlug";
import { supabase } from "./supabase";
import { useLiveKey } from "./useLive";
import { titleCase } from "./utils";
import { getCache, setCache } from "./viewCache";

/* Lectures du suivi des liens (vue `suivi_resume` et fonction `suivi_bilan`, SQL 2027-01-01-suivi-liens). SQL pas encore lancé : « absente ». */

const COLONNES = "email, page, premier_envoi, dernier_envoi, envois, ouvertures, premiere, derniere";
const absente = (e: { code?: string } | null) => /42P01|42883|PGRST20[25]/.test(e?.code ?? "");

/** « mediakit/anamilanovic » → « Ana Milanovic » : l'adresse d'un media kit n'est pas toujours le prénom. */
async function nomsKits(): Promise<Record<string, string>> {
  const { data } = await supabase.from("public_mediakit").select("name, mediakit, sort_order").order("sort_order").limit(500);
  return Object.fromEntries([...siteSlugs((data as MkRow[] | null) ?? [])].map(([nom, s]) => [`mediakit/${s}`, titleCase(nom)]));
}

/** Les pages envoyées à une adresse. null : rien à montrer (pas encore lu, pas encore en service, erreur). */
export function useSuiviContact(email: string | null | undefined): { lignes: LigneSuivi[]; noms: Record<string, string> } | null {
  const e = (email ?? "").trim().toLowerCase();
  const [lu, setLu] = useState<{ e: string; l: { lignes: LigneSuivi[]; noms: Record<string, string> } } | null>(null);
  const live = useLiveKey();
  useEffect(() => {
    if (!e) return;
    let vif = true;
    void supabase.from("suivi_resume").select(COLONNES).eq("email", e).limit(100).then(async ({ data, error }) => {
      const lignes = (data as LigneSuivi[] | null) ?? [];
      const noms = vif && lignes.length ? await nomsKits() : {};
      if (vif && !error) setLu({ e, l: { lignes, noms } });
    });
    return () => {
      vif = false;
    };
  }, [e, live]);
  return lu && lu.e === e ? lu.l : null;
}

type Lecture = { etat: "lecture" | "absente" | "erreur" | "ok"; bilan: BilanSuivi | null; contacts: ContactSuivi[]; pages: Record<string, string> };
const VIDE: Lecture = { etat: "lecture", bilan: null, contacts: [], pages: {} };
/** Les liens envoyés pendant la période, comptés par la base, avec les fiches contact et le nom des pages de vente. */
export function useSuiviLiens(periode: Periode, filtre: Filtre): Lecture {
  const cle = `suivi-liens:${periode}:${filtre}`;
  const [lu, setLu] = useState<{ cle: string; l: Lecture }>(() => ({ cle, l: getCache<Lecture>(cle) ?? VIDE }));
  const live = useLiveKey();
  useEffect(() => {
    let vif = true;
    void (async () => {
      const p = periodeSuivi({ jours: Number(periode) });
      if ("erreur" in p) return;
      const [s, c, v, noms] = await Promise.all([
        supabase.rpc("suivi_bilan", { p_du: p.p_du, p_au: p.p_au, p_ouvert: filtre === "ouverts", p_limite: 1000 }),
        fetchAllRows<ContactSuivi>((de, a) => supabase.from("contacts").select("id, email, brand, person").order("id").range(de, a)),
        supabase.from("propositions").select("jeton, marque").limit(1000),
        nomsKits(),
      ]);
      if (!vif) return;
      if (s.error || !s.data) return setLu((x) => (x.cle === cle && x.l.etat === "ok" ? x : { cle, l: { ...VIDE, etat: absente(s.error) ? "absente" : "erreur" } }));
      const l: Lecture = {
        etat: "ok", bilan: s.data as BilanSuivi, contacts: c.data,
        pages: { ...noms, ...Object.fromEntries(((v.data as { jeton: string; marque: string }[] | null) ?? []).map((x) => [`proposition/${x.jeton.slice(0, 12)}`, x.marque])) },
      };
      setCache(cle, l);
      setLu({ cle, l });
    })();
    return () => {
      vif = false;
    };
  }, [cle, periode, filtre, live]);
  return lu.cle === cle ? lu.l : (getCache<Lecture>(cle) ?? VIDE);
}
