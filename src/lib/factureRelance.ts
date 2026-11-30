import { partyBrand } from "./brandRecord";
import { findBrandContact, type BrandContact } from "./contractRegistry";
import type { RelanceInvoice, Reminders } from "./relance";

/*
 * Relance d'une facture envoyée DEPUIS L'APP (boîte de l'agence, délai « Annuler l'envoi »),
 * ouverte depuis Aujourd'hui, Facturation › Relances et la palette ⌘K. Logique PURE, testée
 * par factureRelance.test.ts ; la fenêtre est components/facture-relance.tsx.
 *   - destinataire : l'adresse saisie sur la facture, sinon le contact de la marque dans
 *     Contacts, sinon un champ vide à remplir ;
 *   - une relance d'impayé n'est comptée (compteur `invoiceReminders`, qui choisit le ton
 *     de la suivante) qu'une fois le mail vraiment parti : après le délai d'annulation et
 *     la réponse de Gmail, ou après « Confirmer l'envoi » quand on passe par son app mail.
 *     Un rappel avant l'échéance n'est jamais compté ;
 *   - une seule fenêtre à la fois, ouverte par `ouvrirRelanceFacture` (petit magasin sans
 *     React), et les pages qui affichent le compteur écoutent `ecouterRelanceNotee`.
 */

/** « relance » : facture en retard (comptée) ; « rappel » : avant l'échéance (jamais comptée). */
export type RelanceGenre = "relance" | "rappel";

export type RelanceDemande = {
  invoice: RelanceInvoice;
  genre: RelanceGenre;
  subject: string;
  body: string;
  /** Destinataire déjà choisi (fenêtre rouverte après un envoi annulé ou refusé). */
  to?: string;
  /** Boîte d'envoi déjà choisie (même cas). */
  box?: "partnerships" | "talent";
};

const EMAIL_RE = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/;
export const emailValide = (s: string | null | undefined): boolean => EMAIL_RE.test(String(s ?? "").trim());

export type DestinataireRelance = {
  to: string;
  origine: "facture" | "contact" | "aucune";
  /** Contact de la marque retenu (origine « contact »). */
  contact?: BrandContact;
};

/** Adresse de la facture, sinon contact de la marque (page Contacts), sinon rien. */
export function destinataireRelance(clientEmail: string | null | undefined, contacts: readonly BrandContact[], party: string | null | undefined): DestinataireRelance {
  const saisie = String(clientEmail ?? "").trim();
  if (emailValide(saisie)) return { to: saisie.toLowerCase(), origine: "facture" };
  const c = findBrandContact([...contacts], partyBrand(party));
  const email = String(c?.email ?? "").trim();
  if (c && emailValide(email)) return { to: email.toLowerCase(), origine: "contact", contact: c };
  return { to: "", origine: "aucune" };
}

/** Phrase d'aide sous le champ « À ». */
export function aideDestinataire(d: DestinataireRelance, party: string | null | undefined): string {
  if (d.origine === "facture") return "Adresse saisie sur la facture.";
  const marque = partyBrand(party);
  if (d.origine === "contact") {
    const qui = String(d.contact?.person ?? "").trim();
    return `Contact ${marque}${qui ? ` : ${qui}` : ""} (page Contacts).`;
  }
  return `Aucune adresse sur la facture ni dans Contacts${marque ? ` pour ${marque}` : ""} : saisis-la.`;
}

/** Ce qui est arrivé au mail. */
export type IssueEnvoi = "envoye" | "confirme" | "annule" | "echec" | "ouvert";

/**
 * La relance est-elle comptée ? Seulement une relance d'impayé vraiment partie : envoyée
 * par Gmail, ou confirmée par « Confirmer l'envoi » après l'ouverture dans l'app mail.
 */
export function compteLaRelance(genre: RelanceGenre, issue: IssueEnvoi): boolean {
  return genre === "relance" && (issue === "envoye" || issue === "confirme");
}

// ── Fenêtre unique (magasin sans React) ──────────────────────────────────────
let courante: RelanceDemande | null = null;
const ecouteurs = new Set<(d: RelanceDemande | null) => void>();
const emettre = () => {
  for (const f of ecouteurs) f(courante);
};

/** Ouvre la fenêtre de relance (remplace celle qui serait ouverte). */
export function ouvrirRelanceFacture(d: RelanceDemande): void {
  courante = d;
  emettre();
}
/** Rouvre la fenêtre après un envoi annulé ou refusé, si aucune autre n'est ouverte entre-temps. */
export function rouvrirRelanceFacture(d: RelanceDemande): boolean {
  if (courante) return false;
  ouvrirRelanceFacture(d);
  return true;
}
export function fermerRelanceFacture(): void {
  if (!courante) return;
  courante = null;
  emettre();
}
export const relanceFactureOuverte = (): RelanceDemande | null => courante;
export function ecouterRelanceFacture(fn: (d: RelanceDemande | null) => void): () => void {
  ecouteurs.add(fn);
  fn(courante);
  return () => {
    ecouteurs.delete(fn);
  };
}

// ── Compteur à jour tout de suite sur les pages ouvertes ─────────────────────
const notees = new Set<(r: Reminders) => void>();
/** Une relance vient d'être comptée : `r` = table `invoiceReminders` à jour. */
export function annoncerRelanceNotee(r: Reminders): void {
  for (const f of notees) f(r);
}
export function ecouterRelanceNotee(fn: (r: Reminders) => void): () => void {
  notees.add(fn);
  return () => {
    notees.delete(fn);
  };
}
