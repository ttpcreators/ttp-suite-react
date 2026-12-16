import { supabase } from "./supabase";
import { mergeAppStateKey } from "./appState";
import { myDisplayName } from "./team";
import { collabIdMissing } from "./collabLinks";
import { declaredKey, tvaRegleeKey, type ComptaCollab, type ComptaInvoice, type DeclKind } from "./compta";

/*
 * Accès base de la compta (page Compta et rappel de déclaration de l'Accueil). Logique dans
 * compta.ts. Réservé aux fondateurs : factures (RLS) et clé d'argent `comptaSettings`.
 */

/** Factures lues par la compta ; null si la lecture échoue. Avant le SQL `collab_id` : sans le lien. */
export async function loadComptaInvoices(): Promise<ComptaInvoice[] | null> {
  const withLink = await supabase.from("invoices").select("id,ref,amount,status,creator,collab_id,date,party,paid_at");
  if (!withLink.error) return (withLink.data as ComptaInvoice[]) ?? [];
  if (!collabIdMissing(withLink.error)) return null;
  const plain = await supabase.from("invoices").select("id,amount,status,creator,date,party");
  return plain.error ? null : ((plain.data as ComptaInvoice[]) ?? []);
}

/** Collabs lues par la compta (hors perdues) ; null si la lecture échoue. */
export async function loadComptaCollabs(): Promise<ComptaCollab[] | null> {
  const { data, error } = await supabase.from("collabs").select("id,brand,creator,cachet,status");
  if (error) return null;
  return ((data as ComptaCollab[]) ?? []).filter((c) => c.status !== "perdue");
}

/**
 * « C'est déclaré » (ou son annulation) : une seule entrée de `comptaSettings`, posée ou
 * retirée sous verrou (app_state_merge), sans toucher aux réglages ni aux autres
 * déclarations. Renvoie false si l'écriture a échoué.
 */
export async function setDeclared(kind: DeclKind, period: string, on: boolean, at = new Date().toISOString()): Promise<boolean> {
  const key = declaredKey(kind, period);
  if (!on) return mergeAppStateKey("comptaSettings", {}, [key]);
  const by = await myDisplayName().catch(() => "");
  return mergeAppStateKey("comptaSettings", { [key]: { at, ...(by ? { by } : {}) } });
}

/** « Réglée » (ou son annulation) sur une facture de « TVA à vérifier » : une entrée de `comptaSettings`. */
export async function setTvaReglee(invoiceId: string, on: boolean): Promise<boolean> {
  const key = tvaRegleeKey(invoiceId);
  if (!on) return mergeAppStateKey("comptaSettings", {}, [key]);
  const by = await myDisplayName().catch(() => "");
  return mergeAppStateKey("comptaSettings", { [key]: { at: new Date().toISOString(), ...(by ? { by } : {}) } });
}
