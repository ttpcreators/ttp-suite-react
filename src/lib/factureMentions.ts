/**
 * Mentions d'une facture (logique PURE, testée) : ce que la loi demande d'écrire et ce qui manque
 * avant de l'émettre. Sources et limites : docs/compta-micro.md, « Mentions des factures ».
 */

export const REGLEMENTS = ["Virement", "Carte", "PayPal", "Chèque", "Espèces"] as const;

/** Texte « paiement par … » des conditions de règlement. */
export const parReglement = (r: unknown): string => {
  const v = String(r ?? "").trim() || "Virement";
  return v === "PayPal" ? "PayPal" : v.toLowerCase();
};

/** SIREN (9 premiers chiffres) d'un SIRET ou d'un SIREN, "" si illisible. */
export function sirenDe(siret: unknown): string {
  const d = String(siret ?? "").replace(/\D/g, "");
  return d.length === 14 || d.length === 9 ? d.slice(0, 9) : "";
}

/** Identité légale, une ligne par numéro : « SIREN 123456789 », « SIRET 12345678900014 ». Numéro illisible : écrit tel quel. */
export function lignesSiret(siret: unknown): string[] {
  const brut = String(siret ?? "").trim();
  const siren = sirenDe(brut);
  if (!siren) return brut ? [`SIRET ${brut}`] : [];
  const d = brut.replace(/\D/g, "");
  return d.length === 14 ? [`SIREN ${siren}`, `SIRET ${d}`] : [`SIREN ${siren}`];
}

const EI = /\bEI\b|entrepreneur individuel|entreprise individuelle/i;
const INDIVIDUEL = /micro|auto[- ]?entrepr/i;

/** Nom du vendeur, suivi de « EI » pour une micro-entreprise qui ne l'écrit nulle part (art. R526-27 du Code de commerce). */
export function nomAvecEI(name: unknown, legalForm: unknown): string {
  const n = String(name ?? "").trim();
  const f = String(legalForm ?? "");
  return n && INDIVIDUEL.test(f) && !EI.test(`${n} ${f}`) ? `${n} EI` : n;
}

export type MentionsFacture = {
  clientName?: string | null;
  clientAddress?: string | null;
  clientSiret?: string | null;
  serviceDate?: string | null;
  /** Facture d'acompte : la prestation n'a pas encore eu lieu, donc pas de date à écrire. */
  acompteDevis?: string | null;
  items?: { label?: string | null; unit?: number | null }[] | null;
  /** Vendeur imprimé : l'agence, ou le créateur si la facture est à son nom. */
  vendeur: { address?: string | null; siret?: string | null };
};

/** Ce qu'il manque pour une facture complète (dans l'ordre de l'écran). */
export function mentionsManquantes(f: MentionsFacture): string[] {
  const vide = (v: unknown) => !String(v ?? "").trim();
  const items = f.items ?? [];
  return [
    vide(f.clientName) && "nom du client",
    vide(f.clientAddress) && "adresse du client",
    !sirenDe(f.clientSiret) && "SIRET du client",
    (!items.length || items.some((i) => vide(i.label))) && "désignation",
    vide(f.serviceDate) && !f.acompteDevis && "date de la prestation",
    vide(f.vendeur.address) && "adresse du vendeur",
    !sirenDe(f.vendeur.siret) && "SIRET du vendeur",
  ].filter((v): v is string => !!v);
}
