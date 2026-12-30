/**
 * Les réglages communs des contrats dans l'app (Contrats › Modèles) : lecture en direct du
 * blob agence (clé `contractSettings`), fiche de l'agence complétée par Facturation ›
 * Informations émetteur, et écriture sûre d'une modification (relecture, historique).
 * Le modèle lui-même est dans supabase/functions/_shared/contractSettings.ts (partagé avec Alfred).
 */
import { useMemo } from "react";
import { useAppState, updateAppStateKey, type AppState } from "@/lib/appState";
import { myDisplayName } from "@/lib/team";
import {
  CONTRACT_SETTINGS_KEY,
  agenceDe,
  copiePourContrat,
  lireReglages,
  modifierReglages,
  type Agence,
  type ContractSettings,
  type CtKind,
  type Modification,
} from "../../supabase/functions/_shared/contractSettings.ts";

export * from "../../supabase/functions/_shared/contractSettings.ts";
export { articlesModeles, estCalcule, titreArticle, type ArticleModele } from "../../supabase/functions/_shared/contractCatalog.ts";
import { estCalcule } from "../../supabase/functions/_shared/contractCatalog.ts";

type Issuer = { name?: string; address?: string; siret?: string; email?: string; phone?: string };

/** Facturation › Informations émetteur → repli de la fiche de l'agence. */
function repliEmetteur(i: Issuer | null | undefined): Partial<Agence> {
  if (!i) return {};
  return { nomCommercial: i.name ?? "", adresse: i.address ?? "", siret: i.siret ?? "", email: i.email ?? "", telephone: i.phone ?? "" };
}

/**
 * Les réglages et la fiche complète, à jour. `effectifs` : les réglages avec la fiche complétée
 * (à passer aux moteurs qui ne connaissent pas Facturation).
 */
export function useContractSettings(): { reglages: ContractSettings; agence: Agence; effectifs: ContractSettings; loading: boolean } {
  const { data, loading } = useAppState<{ raw: unknown; issuer: Issuer | null }>((s: AppState) => ({
    raw: s[CONTRACT_SETTINGS_KEY],
    issuer: (s["invoiceIssuer"] as Issuer) ?? null,
  }));
  const raw = data?.raw;
  const issuer = data?.issuer;
  return useMemo(() => {
    const reglages = lireReglages(raw);
    const agence = agenceDe(reglages, repliEmetteur(issuer));
    return { reglages, agence, effectifs: { ...reglages, agence }, loading };
  }, [raw, issuer, loading]);
}

/**
 * Applique une modification sur la version À JOUR des réglages (un autre poste, ou Alfred,
 * a pu écrire entre-temps). Rend un message d'erreur, ou null quand c'est fait.
 */
export async function modifierModele(m: Modification): Promise<string | null> {
  // Un texte calculé avec les réglages de chaque contrat ne se change pas pour tous (seul son titre).
  if (m.op === "texte" && !m.titre && m.texte !== null && estCalcule(m.type, m.id)) return "Ce texte se calcule avec les réglages de chaque contrat : ajuste-le dans le contrat.";
  const par = (await myDisplayName().catch(() => "")) || "L'équipe";
  let erreur: string | null = null;
  const issue = await updateAppStateKey<ContractSettings>(CONTRACT_SETTINGS_KEY, (cur) => {
    const r = modifierReglages(lireReglages(cur), m, par);
    if ("erreur" in r) {
      erreur = r.erreur;
      return undefined;
    }
    erreur = null;
    return r.reglages;
  });
  if (erreur) return erreur;
  if (issue.etat === "ok" || issue.etat === "annule") return null;
  return issue.etat === "conflit" ? "Quelqu'un d'autre vient de modifier les modèles : réessaie." : "Enregistrement impossible : vérifie ta connexion.";
}

/** Copie des réglages à garder dans un contrat généré (il se réimprimera tel quel). */
export function copieReglages(reglages: ContractSettings, type: CtKind, agence: Agence): string {
  return copiePourContrat(reglages, type, agence);
}
