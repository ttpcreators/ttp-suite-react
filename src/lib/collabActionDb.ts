import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { fetchAllRows } from "./fetchAllRows";
import { useLiveKey } from "./useLive";
import { LIEN_DEPOT, lienDuDepot } from "./contenuEnvoye";
import { writeTodoStatus } from "./todoStatus";
import { autoTaskFor } from "./collabLinks";
import type { BriefFaits, FactureFaits } from "./collabAction";
import type { NsDoc } from "./creatorNextStep";
import type { RelanceInvoice } from "./relance";
import type { FactureCreateur } from "./factureCreateur";
import { lireFacturesCreateur } from "./factureCreateurDb";

/*
 * Ce que la page Collabs lit pour choisir l'action de chaque collab (règles pures :
 * collabAction.ts). Une lecture ratée reste `undefined` : l'écran ne prétend rien.
 */

export type BriefCollab = BriefFaits & { brand: string | null; creator: string | null; collab_id?: string | null; created_at?: string | null; deliverables: string | null; due: string | null; resume?: Record<string, unknown> | null; concept_link?: string | null };
export type DepotCollab = NsDoc & { id: string; creator: string | null };
export type FactureCollab = FactureFaits & RelanceInvoice & { collab_id: string | null };
export type FaitsCollabs = { briefs?: BriefCollab[]; depots?: DepotCollab[]; factures?: FactureCollab[]; facturesCreateur?: FactureCreateur[] };

/** null tant que la première lecture n'est pas finie. Factures : fondateurs seulement. */
export function useFaitsCollabs(fondateur: boolean): FaitsCollabs | null {
  const [faits, setFaits] = useState<FaitsCollabs | null>(null);
  const live = useLiveKey();
  useEffect(() => {
    let alive = true;
    const depuis = new Date(Date.now() - 31 * 86_400_000).toISOString();
    void Promise.all([
      fetchAllRows<BriefCollab>((a, b) => supabase.from("briefs").select("*").order("id").range(a, b)),
      supabase.from("documents").select("id, type, name, path, creator, collab_id, created_at").eq("type", "contenu").gte("created_at", depuis).order("created_at"),
      fondateur
        ? fetchAllRows<FactureCollab>((a, b) => supabase.from("invoices").select("id, ref, party, amount, date, status, creator, collab_id, created_at").not("collab_id", "is", null).order("id").range(a, b))
        : null,
      // Absentes avant leur SQL : `undefined`, la page garde l'ancien parcours.
      fondateur ? lireFacturesCreateur() : null,
    ]).then(([b, d, f, fc]) => {
      if (!alive) return;
      setFaits((prev) => ({
        briefs: b.error ? prev?.briefs : ((b.data as BriefCollab[] | null) ?? []),
        depots: d.error ? prev?.depots : ((d.data as DepotCollab[] | null) ?? []),
        factures: !f ? undefined : f.error ? prev?.factures : ((f.data as FactureCollab[] | null) ?? []),
        facturesCreateur: !fc ? undefined : "data" in fc ? fc.data : "absent" in fc ? undefined : prev?.facturesCreateur,
      }));
    }, () => alive && setFaits((prev) => prev ?? {}));
    return () => {
      alive = false;
    };
  }, [live, fondateur]);
  return faits;
}

/**
 * Liens à donner à la marque : le lien collé par le créateur (WeTransfer, Drive), sinon un lien
 * de 7 jours vers son fichier (même durée que « Partager » de Documents). `null` : un lien n'a
 * pas pu être préparé. « Envoyé par mail » n'a pas de lien : le contenu est à joindre.
 */
export async function liensDuContenu(depots: readonly DepotCollab[]): Promise<{ liens: string[]; parMail: boolean } | null> {
  const liens: string[] = [];
  let parMail = false;
  for (const d of depots) {
    const path = d.path ?? "";
    if (/\/contenu-mail-[^/]*\.txt$/.test(path)) {
      parMail = true;
      continue;
    }
    if (LIEN_DEPOT.test(path)) {
      const file = await supabase.storage.from("documents").download(path);
      const url = file.data ? lienDuDepot(await file.data.text()) : null;
      if (!url) return null;
      liens.push(url);
      continue;
    }
    const { data, error } = await supabase.storage.from("documents").createSignedUrl(path, 60 * 60 * 24 * 7);
    if (error || !data?.signedUrl) return null;
    liens.push(data.signedUrl);
  }
  return { liens: [...new Set(liens)], parMail };
}

/** Téléphone et langue du créateur, lus au moment de le relancer. */
export async function joindreCreateur(name: string): Promise<{ phone: string | null; lang: "fr" | "en" } | null> {
  const { data, error } = await supabase.from("creators").select("*").eq("name", name).limit(1);
  const c = (data as { phone?: string | null; lang?: string | null }[] | null)?.[0];
  return error || !c ? null : { phone: c.phone ?? null, lang: c.lang === "en" ? "en" : "fr" };
}

/**
 * La tâche que l'étape atteinte vient de créer (« Envoyer le contenu à … ») est déjà faite quand
 * c'est le gros bouton qui a fait avancer la collab : elle est cochée, jamais laissée en double.
 */
export async function cocherTacheEtape(c: { id: string; brand: string; creator: string | null }, step: number): Promise<void> {
  const texte = autoTaskFor(step, c)?.text;
  if (!texte) return;
  const { data } = await supabase.from("todos").select("id, text, done").eq("collab_id", c.id);
  for (const t of (data as { id: string; text: string; done: boolean | null }[] | null) ?? []) {
    if (t.text === texte && !t.done) await writeTodoStatus(t.id, "Fait");
  }
}
