import { supabase } from "./supabase";

/*
 * Avoirs (supabase/sql/2026-12-16-factures-avoirs.sql) : un avoir annule toute une facture émise et
 * pas payée. La base donne le numéro « AV-AAAA-NNN » et annule la facture en une seule opération ;
 * un avoir ne se modifie plus et ne se supprime pas. Réservé aux fondateurs.
 */
export type Avoir<C = unknown> = {
  id: string; ref: string; invoice_id: string; invoice_ref: string; date_emission: string; motif: string;
  ht: number; tva: number; ttc: number; contenu: C;
  /** Son PDF dans le stockage (SQL 2026-12-30-factures-figees.sql ; absent avant). */
  pdf_path?: string | null;
};

const lu = <C,>(a: Avoir<C>): Avoir<C> => ({ ...a, ht: Number(a.ht), tva: Number(a.tva), ttc: Number(a.ttc) });

/** Avoirs émis, du plus récent au plus ancien ; null si la lecture échoue (ou avant le SQL). */
export async function loadAvoirs<C>(): Promise<Avoir<C>[] | null> {
  try {
    const { data, error } = await supabase.from("avoirs").select("*").order("created_at", { ascending: false });
    return error ? null : ((data as Avoir<C>[] | null) ?? []).map(lu);
  } catch {
    return null;
  }
}

/** Peut-on faire un avoir sur cette facture ? (émise, pas payée, sans avoir) */
export const avoirPossible = (f: { status: string; ref: string }, dejaFait: boolean): boolean =>
  !dejaFait && !!f.ref.trim() && ["attente", "retard", "annulee"].includes(f.status);

export async function creerAvoir<C>(o: { invoiceId: string; motif: string; ht: number; tva: number; ttc: number; contenu: C }): Promise<Avoir<C> | { erreur: string }> {
  const { data, error } = await supabase.rpc("facture_avoir", { p_invoice: o.invoiceId, p_motif: o.motif, p_ht: o.ht, p_tva: o.tva, p_ttc: o.ttc, p_contenu: o.contenu });
  if (error) {
    // Fonction absente : le SQL des avoirs n'est pas encore passé.
    if (error.code === "PGRST202") return { erreur: "Les avoirs ne sont pas encore activés : rien n'a changé" };
    return { erreur: error.message || "Avoir non créé, réessaie" };
  }
  const a = (Array.isArray(data) ? data[0] : data) as Avoir<C> | null;
  return a?.ref ? lu(a) : { erreur: "Avoir illisible : recharge la page avant de recommencer" };
}
