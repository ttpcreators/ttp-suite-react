/**
 * Le catalogue des articles de chaque type de contrat, tel que la page Contrats › Modèles et
 * Alfred (outil `modeles_contrats`) le montrent : identifiant, titre, texte d'origine, texte
 * actuel (modèle de l'agence s'il y en a un) et quand l'article s'applique. Pur et partagé.
 */
import { SCENARIO_DEFAULT, buildClauses, sansNumero } from "./brandClauses.ts";
import { RC_ARTICLES, RC_META } from "./representation.ts";
import { apDefaultConfig, apModelArticles } from "./apporteur.ts";
import { ajoutsDe, texteModele, titreModele, type ContractSettings, type CtKind } from "./contractSettings.ts";

export type ArticleModele = {
  id: string;
  titre: string;
  titreOrigine: string;
  origine: string;
  /** Texte qui s'imprime aujourd'hui (modèle de l'agence, sinon origine), variables non remplies. */
  actuel: string;
  modifie: boolean;
  /** Quand l'article ne s'imprime pas toujours. */
  note?: string;
  /** Article ajouté à tous les contrats de ce type (id « +xxxx »). */
  ajoute?: boolean;
};

const NOTES_MARQUE: Record<string, string> = {
  paiement: "Calculé selon le paiement choisi. Un texte modèle remplace ce calcul pour tous les contrats.",
  droits: "Calculé selon la cession de droits choisie. Un texte modèle remplace ce calcul pour tous les contrats.",
  exclusivite: "Seulement quand une exclusivité est choisie (texte calculé selon sa durée).",
  frais: "Seulement quand les frais sont pris en charge par la marque.",
  vigilance: "Seulement à partir de 5 000 € HT.",
};

const NOTES_REPR: Record<string, string> = {
  gestionMail: "Seulement avec la gestion de la boîte mail.",
  reportingMensuel: "Seulement avec le reporting mensuel.",
  visibiliteEmail: "Seulement avec la visibilité de l'adresse de l'agence.",
  modeCommissionParOrigine: "Commission selon l'origine du deal.",
  modeCommissionUniforme: "Commission à taux unique.",
  mandatEncaissement: "Seulement avec le mandat d'encaissement.",
  mandatEncaissementFalse: "Seulement sans mandat d'encaissement.",
  modeDureeDeterminee: "Durée déterminée.",
  modeDureeReconductible: "Durée reconductible.",
  art6Souple: "Durée souple.",
  finAuTerme: "Fin au terme.",
  finAmiable: "Fin à l'amiable.",
  resiliationLibre: "Résiliation libre.",
  clausePenaleActive: "Seulement avec la clause pénale.",
};

function origines(type: CtKind): { id: string; titre: string; texte: string; note?: string }[] {
  if (type === "marque" || type === "ugc") {
    return buildClauses({ ...SCENARIO_DEFAULT, defraiement: true }, 6000).map((c) => ({ id: c.id ?? "", titre: sansNumero(c.l), texte: c.v, note: NOTES_MARQUE[c.id ?? ""] }));
  }
  if (type === "repr") {
    return [
      { id: "preambule", titre: "Préambule", texte: RC_META.preambule },
      ...RC_ARTICLES.filter((a) => a.id !== "conditions_particulieres").map((a) => ({
        id: a.id,
        titre: a.title,
        texte: a.body,
        note: [a.variant === "exclusif" ? "Formule exclusive." : a.variant === "nonexclusif" ? "Formule non exclusive." : "", a.includeIf ? (NOTES_REPR[a.includeIf] ?? "Selon les options.") : ""].filter(Boolean).join(" ") || undefined,
      })),
    ];
  }
  return apModelArticles(apDefaultConfig())
    .filter((a) => a.id !== "conditions")
    .map((a) => ({ id: a.id, titre: a.title, texte: a.body }));
}

/** Les articles d'un type de contrat, avec leur texte d'origine et celui qui s'imprime aujourd'hui. */
export function articlesModeles(type: CtKind, reglages: ContractSettings | null | undefined): ArticleModele[] {
  const base = origines(type)
    .filter((a) => a.id)
    .map((a) => {
      const t = texteModele(reglages, type, a.id);
      const ti = titreModele(reglages, type, a.id);
      return { id: a.id, titre: ti ?? a.titre, titreOrigine: a.titre, origine: a.texte, actuel: t ?? a.texte, modifie: !!t || !!ti, note: a.note };
    });
  const ajoutes = ajoutsDe(reglages, type).map((a) => ({ id: `+${a.id}`, titre: a.titre, titreOrigine: a.titre, origine: "", actuel: a.texte, modifie: true, ajoute: true }));
  return [...base, ...ajoutes];
}

/** Titre d'un article (pour l'historique), modèle compris. */
export function titreArticle(type: CtKind, id: string, reglages?: ContractSettings | null): string | undefined {
  return articlesModeles(type, reglages).find((a) => a.id === id || a.id === `+${id}`)?.titreOrigine;
}
