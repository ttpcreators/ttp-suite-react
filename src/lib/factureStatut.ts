import { factureDonneReversement } from "./argentPush";
import { partyBrand } from "./brandRecord";

/*
 * Ce qui suit un changement de statut de facture, quel que soit l'écran qui le fait
 * (badge de statut de Facturation, bouton « Payée » d'Aujourd'hui). Logique PURE, testée
 * par factureStatut.test.ts ; les écritures sont dans factureStatutDb.ts.
 *   - la facture PASSE payée (elle ne l'était pas) et donne un reversement au créateur
 *     (ni facture de commission, ni collab où la marque paie le créateur en direct) :
 *     le créateur est prévenu « <Marque> a payé · ton versement arrive » (constat W15),
 *     sans montant ni numéro de facture ;
 *   - la facture PASSE payée : sa collab avance à « Paiement marque reçu » (étape 9).
 */

export type PassageStatut = {
  /** Statut avant le changement. */
  before: string;
  /** Nouveau statut. */
  status: string;
  creator: string | null;
  /** Libellé « Marque × Créateur » de la facture. */
  party: string | null;
  /** Type de facture (blob `invoiceDetails`) : « commission » ne donne aucun reversement. */
  kind?: string | null;
  collabId?: string | null;
};

export type EffetsStatut = {
  /** Notification « La marque a payé » au créateur, ou null. */
  prevenir: { creator: string; brand: string; texte: string; collabId?: string } | null;
  /** La collab de la facture avance à « Paiement marque reçu ». */
  avancerCollab: boolean;
};

/** Texte de la notification « La marque a payé » (le serveur le traduit pour le créateur). */
export const texteMarqueAPaye = (brand: string): string => `${brand} a payé · ton versement arrive`;

/** La facture passe-t-elle payée avec ce changement ? */
export const passePayee = (before: string, status: string): boolean => status === "payee" && before !== "payee";

export function effetsStatutFacture(p: PassageStatut, collabModes: Record<string, string>): EffetsStatut {
  const payee = passePayee(p.before, p.status);
  const brand = partyBrand(p.party);
  const prevenir =
    payee && p.creator && brand && factureDonneReversement({ kind: p.kind, collabId: p.collabId }, collabModes)
      ? { creator: p.creator, brand, texte: texteMarqueAPaye(brand), ...(p.collabId ? { collabId: p.collabId } : {}) }
      : null;
  return { prevenir, avancerCollab: payee };
}
