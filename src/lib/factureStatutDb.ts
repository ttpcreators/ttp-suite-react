import { supabase } from "./supabase";
import { dbUpdate } from "./db";
import { notifyCreator } from "./push";
import { autoFacturePayee } from "./collabAutoDb";
import { effetsStatutFacture, type PassageStatut } from "./factureStatut";
import { estStatutEmis, numeroDe, passeEmise, prochainNumeroFacture, retourBrouillonInterdit } from "../../supabase/functions/_shared/factureNumero.ts";

/*
 * Changement de statut d'une facture et ses suites, partagé par le badge de statut de
 * Facturation et le bouton « Payée » d'Aujourd'hui (règles : factureStatut.ts) :
 *   0. une facture émise ne redevient jamais un brouillon (refus, rien n'est écrit) ;
 *   1. le statut est écrit (`invoices.status`) ; refusé par la base : rien d'autre ne se passe ;
 *   2. un brouillon qui passe émis reçoit son numéro (numeroApresEmission) ;
 *   3. la facture passe payée et donne un reversement : « ton versement arrive » au créateur ;
 *   4. la facture passe payée : sa collab avance à « Paiement marque reçu » (jamais bloquant,
 *      les textes de l'avance arrivent ensuite par `onMessage`).
 * Ce changement ne touche jamais au numéro ni aux lignes d'une facture émise.
 * Renvoie false (rien n'a changé) ou le numéro de la facture après le changement.
 */
export async function changerStatutFacture(
  f: { id: string; ref?: string | null } & Omit<PassageStatut, "status">,
  status: string,
  collabModes: Record<string, string>,
  onMessage?: (m: string) => void,
): Promise<false | { ref: string }> {
  // Sans numéro connu, on suppose la facture émise si elle n'est pas un brouillon (prudence).
  const avant = { status: f.before, ref: f.ref === undefined ? (f.before === "brouillon" ? "" : "?") : f.ref };
  if (retourBrouillonInterdit(avant, status)) return false;
  if (!(await dbUpdate("invoices", f.id, { status }))) return false;
  let ref = numeroDe(f.ref);
  if (passeEmise(avant, status)) ref = (await numeroApresEmission(f.id)) ?? "";
  const e = effetsStatutFacture({ ...f, status }, collabModes);
  if (e.prevenir) notifyCreator("brand-paid", e.prevenir.creator, e.prevenir.texte, e.prevenir.collabId, e.prevenir.brand);
  if (e.avancerCollab) void autoFacturePayee(f.id).then((msgs) => msgs.forEach((m) => onMessage?.(m)));
  return { ref };
}

/**
 * Numéro d'une facture qui vient d'être émise, relu en base. Avec le SQL du 1er décembre
 * (déclencheur invoices_numero_emission), la base l'a déjà donné, sous verrou. Sans lui
 * (app en ligne avant le SQL), l'app le donne ici : le plus grand numéro de l'année + 1,
 * écrit seulement si la facture n'en a toujours pas (le numéro unique en base empêche un
 * doublon ; on réessaie alors avec le suivant). null : numéro illisible, réessayer.
 */
export async function numeroApresEmission(id: string): Promise<string | null> {
  const lire = async () => {
    const { data, error } = await supabase.from("invoices").select("ref, status").eq("id", id).maybeSingle();
    return error || !data ? null : (data as { ref: string | null; status: string | null });
  };
  const lu = await lire();
  if (!lu) return null;
  if (numeroDe(lu.ref) || !estStatutEmis(lu.status)) return numeroDe(lu.ref);
  for (let essai = 0; essai < 3; essai++) {
    const { data: refs, error } = await supabase.from("invoices").select("ref");
    if (error) return null;
    const next = prochainNumeroFacture(((refs as { ref: string | null }[] | null) ?? []).map((x) => x.ref));
    const { data: pose } = await supabase.from("invoices").update({ ref: next }).eq("id", id).or("ref.is.null,ref.eq.").select("ref");
    const posee = numeroDe((pose as { ref: string | null }[] | null)?.[0]?.ref);
    if (posee) return posee;
    const relu = await lire();
    if (relu && numeroDe(relu.ref)) return numeroDe(relu.ref);
  }
  return null;
}

/**
 * Corrige le numéro d'une facture (« Changer le numéro »). La base vérifie qu'il est libre et garde
 * l'ancien (facture_changer_numero, supabase/sql/2026-12-30-factures-figees.sql) ; avant ce SQL, l'app
 * écrit elle-même, seulement si la facture porte encore `avant` (le numéro unique en base empêche un doublon).
 */
export async function changerNumeroFacture(id: string, avant: string, nouveau: string): Promise<{ ref: string } | { erreur: string }> {
  try {
    const { data, error } = await supabase.rpc("facture_changer_numero", { p_invoice: id, p_ref: nouveau });
    if (!error) return { ref: numeroDe(data) || nouveau };
    if (error.code !== "PGRST202") return { erreur: error.message || "Numéro non enregistré, réessaie" };
    const { data: lignes, error: refus } = await supabase.from("invoices").update({ ref: nouveau }).eq("id", id).eq("ref", avant).select("ref");
    if (refus) return { erreur: refus.code === "23505" ? `Le ${nouveau} est déjà pris par une autre facture` : "Numéro non enregistré, réessaie" };
    return lignes?.length ? { ref: nouveau } : { erreur: "Cette facture a changé sur un autre appareil : recharge la page" };
  } catch {
    return { erreur: "Numéro non enregistré, réessaie" };
  }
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
