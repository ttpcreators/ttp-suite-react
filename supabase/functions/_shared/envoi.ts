// ============================================================================
// _shared/envoi.ts : les documents envoyés par lien, et leur confirmation (règles pures).
// ----------------------------------------------------------------------------
// Demande de Marc (31 décembre 2026). Le mail porte app.ttpcreators.pro/recu/?facture-2026-014-<code>.
// La marque ouvre et confirme (son nom et l'heure arrivent dans l'app), ou ouvre sans confirmer (rien
// n'est compté, ni ici ni ailleurs). Table envois, fonction `envoi`, page public/recu/.
// Sans réseau ni API Deno : testé par envoi.test.ts, partagé avec l'app.
// ============================================================================
import { dansAdresse } from "./lienCourt.ts";

export const PAGE_RECU = "https://app.ttpcreators.pro/recu/";
/** Durée d'un lien, et temps pendant lequel un nom confirmé est gardé (dit sur la page). */
export const ENVOI_JOURS = 60;
export const GARDE_MOIS = 12;
/** Au-delà, un lien ne prend plus de confirmation : quelqu'un s'amuse. */
export const CONFIRMATIONS_MAX = 30;

export const TYPES_ENVOI = ["brief", "bilan", "facture", "avoir", "devis", "contrat"] as const;
export type TypeEnvoi = (typeof TYPES_ENVOI)[number];
export type Vers = "marque" | "createur";
/** Ces documents parlent d'argent : fondateurs seulement, dans l'app comme dans les notifications. */
export const envoiArgent = (t: TypeEnvoi): boolean => t === "facture" || t === "avoir" || t === "devis";

export const lireJeton = (p: unknown): string | null => /^(?:[a-z0-9-]{1,40}-)?([0-9a-f]{24})$/.exec(String(p ?? ""))?.[1] ?? null;

type Doc = { type: TypeEnvoi; ref?: string | null; marque?: string | null; createur?: string | null; vers?: Vers | null };
/** L'autre partie, telle que la voit celui qui ouvre : la marque lit le nom du créateur, et l'inverse. */
const autre = (d: Doc): string => (d.vers === "createur" ? d.marque : d.createur)?.trim() ?? "";

/** « facture-2026-014 », « brief-lena-essai » : ce que le lien dit de lui-même. Jamais un montant. */
export function lienEnvoi(d: Doc, jeton: string): string {
  return `${PAGE_RECU}?${[d.type, dansAdresse(envoiArgent(d.type) ? d.ref ?? "" : autre(d)), jeton].filter(Boolean).join("-")}`;
}

/** Le document dans une phrase : « la facture 2026-014 », « le brief avec Léna Essai ». */
export function objetEnvoi(d: Doc, en: boolean): string {
  const ref = d.ref?.trim() ? ` ${d.ref.trim()}` : "", qui = autre(d);
  const avec = qui ? (en ? ` with ${qui}` : ` avec ${qui}`) : "";
  switch (d.type) {
    case "facture": return en ? (ref ? `invoice${ref}` : "the invoice") : `la facture${ref}`;
    case "avoir": return en ? (ref ? `credit note${ref}` : "the credit note") : `l'avoir${ref}`;
    case "devis": return en ? (ref ? `quote${ref}` : "the quote") : `le devis${ref}`;
    case "contrat": return (en ? "the contract" : "le contrat") + avec;
    case "bilan": return (en ? "the campaign report" : "le bilan de campagne") + avec;
    default: return (en ? "the brief" : "le brief") + avec;
  }
}

export type DemandeEnvoi = { geste: "confirmer"; jeton: string; nom: string } | { geste: "annuler"; jeton: string };
/** Ce que la page envoie. */
export function lireDemande(x: unknown): DemandeEnvoi | { erreur: string } {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const jeton = lireJeton(o.c);
  if (!jeton) return { erreur: "lien" };
  if (o.geste === "annuler") return { geste: "annuler", jeton };
  if (o.geste !== "confirmer") return { erreur: "geste" };
  // Un nom, sans retour à la ligne ni chevron : il s'affiche dans l'app et dans des mails.
  const nom = String(o.nom ?? "").replace(/[\p{Cc}\p{Cf}<>]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return nom ? { geste: "confirmer", jeton, nom } : { erreur: "nom" };
}

const TITRES: Record<TypeEnvoi, [string, string]> = {
  facture: ["Facture", "reçue"], avoir: ["Avoir", "reçu"], devis: ["Devis", "reçu"], contrat: ["Contrat", "reçu"], brief: ["Brief", "reçu"], bilan: ["Bilan", "reçu"],
};
/** La notification : qui a reçu quoi, jamais un montant ni le nom écrit par le visiteur. */
export function alerteEnvoi(d: Doc): { title: string; body: string } {
  const [mot, recu] = TITRES[d.type];
  const qui = (d.vers === "createur" ? d.createur : d.marque)?.trim();
  return { title: `${mot}${d.ref?.trim() ? ` ${d.ref.trim()}` : ""} : bien ${recu}`, body: qui ? `${qui} vient de confirmer.` : "La confirmation vient d'arriver." };
}
