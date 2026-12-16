import { supabase } from "./supabase";
import { getAppState, invalidateAppState, mergeAppStateKey } from "./appState";
import { dbInsert, dbUpdate } from "./db";
import { todayISO } from "./dates";
import { addDaysISO } from "./quotes";
import { euro2, type Details } from "./factureHtml";
import { cents, totalsOf } from "./invoice";
import { commissionInvoiceLabel, readSettings } from "./compta";
import { etapeAAtteindre, ETAPE_PAIEMENT_MARQUE } from "../../supabase/functions/_shared/collabAuto.ts";
import { titleCase } from "./utils";
import { nomVendeur, type Brouillon, type FactureCreateur, type InfosFacturation, type SaisieInfos } from "./factureCreateur";

/*
 * Factures des créateurs : lectures et écritures (règles : factureCreateur.ts ; base :
 * supabase/sql/2026-12-17-factures-createur.sql). Toute écriture passe par une fonction de la base.
 */

/** Table ou fonction absente : le SQL n'est pas encore passé. */
const ABSENT = new Set(["42P01", "PGRST205", "PGRST202"]);
export const sqlAbsent = (e: { code?: string } | null | undefined): boolean => ABSENT.has(String(e?.code ?? ""));
type Lu<T> = { data: T } | { absent: true } | { erreur: true };

const facture = (f: FactureCreateur): FactureCreateur => ({ ...f, ht: Number(f.ht), tva: Number(f.tva), ttc: Number(f.ttc) });

/** Factures et avoirs, du plus récent au plus ancien. Un créateur ne reçoit que les siens (droits de la base). */
export async function lireFacturesCreateur(creatorId?: string): Promise<Lu<FactureCreateur[]>> {
  const base = supabase.from("factures_createur").select("*").order("created_at", { ascending: false });
  const { data, error } = await (creatorId ? base.eq("creator_id", creatorId) : base);
  if (error) return sqlAbsent(error) ? { absent: true } : { erreur: true };
  return { data: ((data as FactureCreateur[] | null) ?? []).map(facture) };
}

/** RIB, TVA et accord : tous pour un fondateur, les siens pour un créateur. */
export async function lireInfosFacturation(creatorId?: string): Promise<Lu<InfosFacturation[]>> {
  const base = supabase.from("creator_facturation").select("*");
  const { data, error } = await (creatorId ? base.eq("creator_id", creatorId) : base);
  if (error) return sqlAbsent(error) ? { absent: true } : { erreur: true };
  return { data: (data as InfosFacturation[] | null) ?? [] };
}

async function rpc<T>(nom: string, args: Record<string, unknown>): Promise<T | { erreur: string }> {
  const { data, error } = await supabase.rpc(nom, args);
  if (error) return { erreur: sqlAbsent(error) ? "Pas encore activé : rien n'a changé" : error.message || "Erreur, réessaie" };
  const r = (Array.isArray(data) ? data[0] : data) as T | null;
  return r ?? { erreur: "Réponse illisible : recharge la page avant de recommencer" };
}

/** Le créateur enregistre ses informations ; `accord` : le texte exact qu'il a sous les yeux, ou null. */
export const enregistrerInfos = (s: SaisieInfos, accord: string | null) =>
  rpc<InfosFacturation>("facturation_createur_enregistrer", {
    p_nom: s.nom, p_societe: s.societe, p_mentions: s.societe ? s.mentions : "", p_regime: s.regime, p_numero_tva: s.numeroTva,
    p_titulaire: s.titulaire, p_iban: s.iban, p_bic: s.bic, p_accord: accord,
  });

export async function emettreFacture(o: { creatorId: string; collabId: string | null; marque: string; b: Brouillon; emetteur: { nom: string; siret: string } }): Promise<FactureCreateur | { erreur: string }> {
  const r = await rpc<FactureCreateur>("facture_createur_emettre", {
    p_creator: o.creatorId, p_collab: o.collabId, p_echeance: o.b.echeance, p_prestation: o.b.prestation,
    p_client: o.b.client, p_lignes: o.b.lignes, p_marque: o.marque, p_emetteur: o.emetteur,
  });
  return "erreur" in r ? r : facture(r);
}
export async function suivreFacture(id: string, quoi: "envoyee" | "payee" | "impayee"): Promise<FactureCreateur | { erreur: string }> {
  const r = await rpc<FactureCreateur>("facture_createur_suivi", { p_id: id, p_quoi: quoi });
  return "erreur" in r ? r : facture(r);
}
export async function avoirFacture(id: string, motif: string): Promise<FactureCreateur | { erreur: string }> {
  const r = await rpc<FactureCreateur>("facture_createur_avoir", { p_id: id, p_motif: motif });
  return "erreur" in r ? r : facture(r);
}

/** La marque a payé le créateur : la collab atteint « Paiement marque reçu ». Jamais en arrière. */
export async function avancerCollabPayee(collabId: string | null): Promise<boolean> {
  if (!collabId) return false;
  const { data } = await supabase.from("collabs").select("step, status").eq("id", collabId).limit(1);
  const step = etapeAAtteindre((data as { step: number; status: string }[] | null)?.[0], ETAPE_PAIEMENT_MARQUE);
  return step !== null && dbUpdate("collabs", collabId, { step });
}

/**
 * Facture de la commission de l'agence au créateur, en brouillon : sans numéro, jamais envoyée ici.
 * « deja » : la collab a déjà une facture de l'agence pas annulée (on n'en crée pas une deuxième).
 */
export async function preparerCommission(o: { f: FactureCreateur; taux: number; email: string }): Promise<"creee" | "deja" | "echec"> {
  const { f, taux } = o;
  if (!f.collab_id) return "echec";
  const { data, error } = await supabase.from("invoices").select("id, status").eq("collab_id", f.collab_id);
  if (error) return "echec";
  if (((data as { status: string }[] | null) ?? []).some((x) => x.status !== "annulee")) return "deja";
  const commission = totalsOf([{ id: "c", label: "", qty: 1, unit: f.ht }], true, 0, taux).commission;
  try {
    invalidateAppState();
    const st = await getAppState();
    const franchise = readSettings(st.comptaSettings).vatRegime !== "assujetti";
    const items = [{ id: "c1", label: commissionInvoiceLabel(f.contenu.marque, taux), qty: 1, unit: cents(commission) }];
    const t = totalsOf(items, franchise, 20, 0);
    const vendeur = f.contenu.vendeur;
    const details: Details = {
      clientName: nomVendeur(vendeur), clientEmail: o.email, clientAddress: vendeur.adresse, clientSiret: vendeur.siren, clientVat: vendeur.numero_tva, tpoRef: "",
      issueDate: todayISO(), dueDate: addDaysISO(todayISO(), 30), items, franchise, vatRate: 20, commissionRate: 0,
      bankId: ((st.invoiceBankAccounts as { id: string }[] | undefined) ?? [])[0]?.id ?? "", notes: "", kind: "commission", serviceDate: f.contenu.prestation, reglement: "Virement",
    };
    const cree = await dbInsert("invoices", { party: titleCase(f.creator), amount: euro2(t.ttc), date: details.dueDate, status: "brouillon", creator: null, collab_id: f.collab_id });
    const id = (cree as { id?: string } | null)?.id;
    if (!id) return "echec";
    // Détails pas enregistrés : le brouillon existe, la page Facturation le rouvre avec son montant.
    return (await mergeAppStateKey("invoiceDetails", { [id]: details })) ? "creee" : "echec";
  } catch {
    return "echec";
  }
}
