// ============================================================================
// _shared/strategie.ts : la stratégie commerciale de l'agence, en un seul endroit.
// ----------------------------------------------------------------------------
// Source : « TTP Creators : stratégie pour signer 10 à 20 k€ de collabs par mois »,
// Gianni, 20 novembre 2026, adoptée par Marc. Lue par Alfred et les assistants (outil
// MCP `strategie`), et rappelée par methode_tarif et preparer_devis.
// Le dépôt est PUBLIC : le texte (dossiers, noms, montants) vit dans la table
// agent.strategie, réservée aux fondateurs. Ici, seulement les chiffres que l'app utilise
// et le remplissage des repères {{…}} du texte. N'écrire ici aucun nom de marque, de
// personne ni montant d'un dossier. Règles PURES, testées par strategie.test.ts.
// ============================================================================

import { prochainTempsFort, tempsFortsDe, tempsFortsOuverts, texteTempsFort } from "./tempsForts.ts";

/** Deal minimum, sauf test stratégique décidé par Marc. */
export const DEAL_MINIMUM_HT = 500;
/** Commission des NOUVEAUX contrats de représentation (les contrats signés ne changent pas). */
export const COMMISSION_NOUVEAUX_CONTRATS = 25;

/** Cibles de montant HT signé par mois (plan 90 jours). */
export const CIBLES_MENSUELLES: { mois: string; montantHT: number }[] = [
  { mois: "2026-12", montantHT: 8000 },
  { mois: "2027-02", montantHT: 12000 },
  { mois: "2027-03", montantHT: 15000 },
];

/** Volumes d'une semaine (règles de Gianni, décembre 2026 : 160 mails et 20 DM à des marques par jour ouvré). */
export const VOLUMES_SEMAINE = {
  mailsOneToOne: 800,
  invitationsLinkedIn: 100,
  dmInstagramMarques: 100,
  whatsappRelations: "10 à 15",
  approchesCreatrices: 25,
  objectif: "10 à 12 réponses positives et 6 à 8 visios",
};

/** Alerte quand un devis ou un deal est sous le minimum ; null sinon. */
export function alerteDealMinimum(montantHT: number): string | null {
  if (!Number.isFinite(montantHT) || montantHT <= 0 || montantHT >= DEAL_MINIMUM_HT) return null;
  return `⚠ ${Math.round(montantHT)} € HT : sous le deal minimum de ${DEAL_MINIMUM_HT} € HT (stratégie de l'agence). À garder seulement si Marc en fait un test stratégique ; sinon proposer un pack ou une option sur 3 mois.`;
}

const fmt = (n: number) => n.toLocaleString("fr-FR").replace(/\u202f/g, " ");

/** Le texte de la stratégie et les règles de prix, rangés dans agent.strategie (jamais dans le dépôt). */
export type StrategiePrivee = { texte: string; regles: string; version: string };

/** Remplace chaque repère {{nom}} ; un repère inconnu est une erreur, jamais un trou silencieux. */
export function remplir(modele: string, valeurs: Record<string, string>): string {
  return modele.replace(/\{\{([^{}]*)\}\}/g, (_, nom: string) => {
    const v = Object.hasOwn(valeurs, nom) ? valeurs[nom] : undefined;
    if (v === undefined) throw new Error(`repère inconnu dans la stratégie : ${nom}`);
    return v;
  });
}

const communs = (version: string): Record<string, string> => ({
  version,
  deal_minimum: String(DEAL_MINIMUM_HT),
  commission: String(COMMISSION_NOUVEAUX_CONTRATS),
});

/** Règles de prix et d'offre, rappelées par methode_tarif. */
export const reglesOffre = (s: StrategiePrivee): string => remplir(s.regles, communs(s.version));

/** Le minimum connu du code, quand la table ne peut pas être lue. */
export const REGLES_SECOURS = `## Règles commerciales de l'agence
- Deal minimum ${DEAL_MINIMUM_HT} € HT, sauf test stratégique décidé par Marc.
- Commission des nouveaux contrats de représentation : ${COMMISSION_NOUVEAUX_CONTRATS} % (les contrats en cours gardent leur taux).
- ⚠ Les autres règles (offres, droits) n'ont pas pu être lues : le dire à Marc avant de proposer un prix.`;

/** La stratégie complète, en texte, avec ce qui s'applique le jour donné. */
export function strategieTexte(s: StrategiePrivee, jour: string): string {
  const moments = tempsFortsOuverts(jour);
  // En fin d'année, les fenêtres utiles sont celles des temps forts de l'année suivante.
  const annee = Number(jour.slice(0, 4)) + (jour.slice(5) >= "11-01" ? 1 : 0);
  return remplir(s.texte, {
    ...communs(s.version),
    jour,
    regles: reglesOffre(s),
    cibles: CIBLES_MENSUELLES.map((c) => `${c.mois} ${fmt(c.montantHT)} €`).join(" · "),
    temps_forts: moments.length ? moments.map(texteTempsFort).join(" ; ") : "aucune fenêtre ouverte",
    prochain_temps_fort: texteTempsFort(prochainTempsFort(jour)),
    annee: String(annee),
    calendrier: tempsFortsDe(annee).map(texteTempsFort).join(" ; "),
    mails: String(VOLUMES_SEMAINE.mailsOneToOne),
    linkedin: String(VOLUMES_SEMAINE.invitationsLinkedIn),
    dm_instagram: String(VOLUMES_SEMAINE.dmInstagramMarques),
    whatsapp: VOLUMES_SEMAINE.whatsappRelations,
    approches: String(VOLUMES_SEMAINE.approchesCreatrices),
    objectif_semaine: VOLUMES_SEMAINE.objectif,
  });
}
