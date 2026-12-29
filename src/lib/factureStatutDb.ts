import { supabase } from "./supabase";
import { dbUpdate } from "./db";
import { notifyCreator } from "./push";
import { autoFacturePayee } from "./collabAutoDb";
import { effetsStatutFacture, type PassageStatut } from "./factureStatut";

/*
 * Changement de statut d'une facture et ses suites, partagé par le badge de statut de
 * Facturation et le bouton « Payée » d'Aujourd'hui (règles : factureStatut.ts) :
 *   1. le statut est écrit (`invoices.status`) ; refusé par la base : rien d'autre ne se passe ;
 *   2. la facture passe payée et donne un reversement : « ton versement arrive » au créateur ;
 *   3. la facture passe payée : sa collab avance à « Paiement marque reçu » (jamais bloquant,
 *      les textes de l'avance arrivent ensuite par `onMessage`).
 * Une facture émise garde toujours son numéro et ses lignes : seul le statut change.
 */
export async function changerStatutFacture(
  f: { id: string } & Omit<PassageStatut, "status">,
  status: string,
  collabModes: Record<string, string>,
  onMessage?: (m: string) => void,
): Promise<boolean> {
  if (!(await dbUpdate("invoices", f.id, { status }))) return false;
  const e = effetsStatutFacture({ ...f, status }, collabModes);
  if (e.prevenir) notifyCreator("brand-paid", e.prevenir.creator, e.prevenir.texte, e.prevenir.collabId, e.prevenir.brand);
  if (e.avancerCollab) void autoFacturePayee(f.id).then((msgs) => msgs.forEach((m) => onMessage?.(m)));
  return true;
}

export type FactureLue = { id: string; ref: string; party: string | null; creator: string | null; status: string; collab_id: string | null };

/**
 * Facture relue en base juste avant de la passer payée depuis un autre écran que Facturation
 * (statut réel, collab reliée). `select("*")` : marche avec ou sans la colonne `collab_id`.
 * null : lecture impossible ; `absente` : la facture n'existe plus.
 */
export async function lireFacture(id: string): Promise<FactureLue | "absente" | null> {
  try {
    const { data, error } = await supabase.from("invoices").select("*").eq("id", id).maybeSingle();
    if (error) return null;
    if (!data) return "absente";
    const r = data as Record<string, unknown>;
    const txt = (v: unknown) => (typeof v === "string" ? v : null);
    return { id, ref: txt(r.ref) ?? "", party: txt(r.party), creator: txt(r.creator), status: txt(r.status) ?? "", collab_id: txt(r.collab_id) };
  } catch {
    return null;
  }
}
