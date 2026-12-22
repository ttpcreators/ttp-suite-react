/**
 * Textes des contrats Marque × Créateur et UGC : clauses de l'agence et options du générateur.
 * Pur (ni React ni Supabase) et partagé : l'app (src/lib/brandContract.ts, qui les réexporte)
 * et le connecteur d'Alfred (modèles de contrats) lisent exactement les mêmes textes.
 */
import { ajoutsDe, remplir, texteModele, titreModele, type ContractSettings } from "./contractSettings.ts";
export type CtType = "marque" | "repr" | "ugc";

export const TYPE_META: Record<CtType, { chip: string; label: string; title: string }> = {
  marque: { chip: "Marque × Créateur", label: "MARQUE × CRÉATEUR", title: "Contrat de partenariat commercial" },
  repr: { chip: "Représentation", label: "AGENCE × CRÉATEUR", title: "Contrat de représentation" },
  ugc: { chip: "Contrat UGC", label: "CONTRAT UGC", title: "Cession de droits UGC" },
};

/** Une clause ou une ligne des conditions : libellé, texte, et pour une clause son identifiant stable. */
export type Term = { l: string; v: string; id?: string };

// ══════════════════════════════════════════════════════════════════════════════
// Socle de clauses — rédigé au droit français, vérifié sur Légifrance.
//
// Choix structurants (ne pas « simplifier » sans revérifier) :
//  • Le DROIT D'AUTEUR (CPI) et le DROIT À L'IMAGE (art. 9 C. civ.) sont DEUX régimes
//    distincts → deux clauses séparées. La Cour de cassation (Civ. 1re, 11 déc. 2008,
//    n° 07-19.494 ; 9 juil. 2009, n° 07-19.758) juge que l'art. 9 est « seul applicable
//    en matière de cession de droit à l'image, à l'exclusion notamment du CPI », et que
//    détenir les droits sur l'ŒUVRE ne donne PAS le droit d'utiliser l'IMAGE de la
//    personne pour la promouvoir : autorisation distincte requise.
//  • Le droit moral (art. L121-1 CPI) est perpétuel, inaliénable et imprescriptible →
//    on ne le « rachète » jamais, on le rappelle.
//  • Cession per-livrable : la cession globale des œuvres FUTURES est nulle (L131-1).
//    Chaque droit cédé fait l'objet d'une mention distincte et le domaine d'exploitation
//    est délimité quant à l'étendue, la destination, le lieu et la durée (L131-3).
//  • INDÉPENDANCE : une clause « ceci n'est pas un contrat de travail » ne vaut rien
//    face à la présomption de salariat du mannequin (L7123-3/-4, non renversée par la
//    qualification des parties ni par l'autonomie ni par le statut). Ce qui protège,
//    c'est la RÉALITÉ : liberté éditoriale du créateur + redevance d'exploitation
//    proportionnelle (L7123-6), jamais un forfait « droits image » déguisé.
// ══════════════════════════════════════════════════════════════════════════════
export const CLAUSES: Term[] = [
  { id: "objet", l: "Art. 1 — Objet", v: "Le présent contrat définit les conditions de la prestation et les engagements réciproques des parties." },
  { id: "paiement", l: "Art. 2 — Rémunération et paiement", v: "Les sommes sont versées par virement à 30 jours. Tout retard entraîne des pénalités au taux BCE + 10 pts et une indemnité forfaitaire de 40 € (art. L441-10 C. com.)." },
  { id: "droits", l: "Art. 3 — Droits d'auteur sur les contenus", v: "Le créateur conserve la propriété de ses contenus. La cession éventuelle de droits d'exploitation porte sur des contenus déterminés (jamais sur ses œuvres futures — art. L131-1 CPI) : chaque droit cédé fait l'objet d'une mention distincte, le domaine d'exploitation étant délimité quant à son étendue, sa destination, son lieu et sa durée (art. L131-3 CPI). Toute réutilisation hors périmètre fait l'objet d'un avenant." },
  { id: "image", l: "Art. 4 — Droit à l'image", v: "L'autorisation d'utiliser l'image de la personne du créateur est distincte de la cession des droits d'auteur (art. 9 C. civ.) et limitée aux supports, au territoire, à la durée et aux contextes expressément stipulés. Elle exclut tout usage de nature à porter atteinte à sa réputation. Aucun usage hors de ce cadre sans accord écrit." },
  { id: "moral", l: "Art. 5 — Droit moral", v: "Le droit moral du créateur sur ses œuvres est inaliénable, perpétuel et imprescriptible (art. L121-1 CPI) : respect de son nom, de sa qualité et de l'intégrité de l'œuvre. Toute modification substantielle d'un contenu requiert son accord." },
  { id: "independance", l: "Art. 6 — Indépendance des parties", v: "Le créateur agit en prestataire indépendant : il conserve sa liberté éditoriale et de réalisation, n'est soumis à aucun lien de subordination et assume ses propres cotisations sociales. Aucune stipulation du contrat ne saurait caractériser un contrat de travail." },
  { id: "transparence", l: "Art. 7 — Transparence publicitaire", v: "Tout contenu à visée commerciale est identifié de façon claire et lisible (« Publicité » ou « Collaboration commerciale »), conformément à la loi n° 2023-451 du 9 juin 2023 encadrant l'influence commerciale (modifiée par l'ord. n° 2024-978 du 6 nov. 2024), au droit de la consommation et aux recommandations de l'ARPP. Le cas échéant, les images retouchées (« Images retouchées ») et générées par IA (« Images virtuelles ») sont signalées." },
  { id: "rgpd", l: "Art. 8 — Données personnelles (RGPD)", v: "Les parties traitent les données conformément au Règlement (UE) 2016/679 (RGPD) et à la loi Informatique et Libertés. Finalité limitée à l'exécution du contrat." },
  { id: "confidentialite", l: "Art. 9 — Confidentialité et résiliation", v: "Obligation de confidentialité réciproque. Résiliation possible pour manquement grave après mise en demeure restée infructueuse sous 15 jours." },
  { id: "force_majeure", l: "Art. 10 — Force majeure", v: "Aucune partie n'est responsable d'un manquement dû à un cas de force majeure au sens de l'art. 1218 C. civ. ; les obligations sont suspendues le temps de l'empêchement." },
  { id: "litiges", l: "Art. 11 — Droit applicable et litiges", v: "Contrat régi par le droit français. À défaut d'accord amiable (médiation préalable), compétence des tribunaux de {ville_tribunal} (art. 42 CPC — sous réserve des règles impératives protégeant le for du défendeur non-commerçant)." },
];

// ══════════════════════════════════════════════════════════════════
// Cas de figure — sélecteurs qui adaptent AUTOMATIQUEMENT le contrat
// (termes + clauses) pour que le template colle à la réalité du deal.
// ══════════════════════════════════════════════════════════════════
export type Opt = { v: string; label: string };

export const COLLAB_OPTS: Opt[] = [
  { v: "sponso", label: "Post sponsorisé" },
  { v: "ugc", label: "UGC (sans diffusion)" },
  { v: "gifting", label: "Placement / gifting" },
  { v: "ambassador", label: "Ambassadeur (long terme)" },
  { v: "event", label: "Prestation événementielle" },
];
export const RIGHTS_OPTS: Opt[] = [
  { v: "organic", label: "Organique, compte créateur seul" },
  { v: "repost", label: "Repost organique par la marque" },
  { v: "paid", label: "Paid media / whitelisting (ads)" },
  { v: "buyout", label: "Cession totale (buyout)" },
];
export const DUR_OPTS: Opt[] = [
  { v: "3 mois", label: "3 mois" },
  { v: "6 mois", label: "6 mois" },
  { v: "12 mois", label: "12 mois" },
  { v: "illimitée", label: "Illimitée" },
];
export const TERRITORY_OPTS: Opt[] = [
  { v: "France", label: "France" },
  { v: "France + DOM-TOM", label: "France + DOM-TOM" },
  { v: "Europe", label: "Europe" },
  { v: "Monde", label: "Monde entier" },
];
export const PAYMENT_OPTS: Opt[] = [
  { v: "30j", label: "Virement · 30 j fin de mois" },
  { v: "livraison", label: "À la livraison" },
  { v: "acompte", label: "50 % acompte · 50 % livraison" },
  { v: "45j", label: "Virement · 45 j" },
];
export const TVA_OPTS: Opt[] = [
  { v: "non", label: "Non assujetti (art. 293 B CGI)" },
  { v: "20", label: "TVA 20 %" },
];
export const EXCL_OPTS: Opt[] = [
  { v: "non", label: "Aucune" },
  { v: "cat30", label: "Catégorie · 30 jours" },
  { v: "cat90", label: "Catégorie · 90 jours" },
  { v: "total", label: "Secteur complet · durée du contrat" },
];

export const labelOf = (opts: Opt[], v: string) => opts.find((o) => o.v === v)?.label ?? v;

export type Scenario = {
  collab: string;
  rights: string;
  rightsDuration: string;
  territory: string;
  payment: string;
  tva: string;
  exclScope: string;
  defraiement: boolean;
};

export const SCENARIO_DEFAULT: Scenario = {
  collab: "sponso",
  rights: "organic",
  rightsDuration: "6 mois",
  territory: "France",
  payment: "30j",
  tva: "non",
  exclScope: "cat30",
  defraiement: false,
};

export function objetOf(collab: string, brand: string): string {
  const b = brand || "—";
  switch (collab) {
    case "ugc": return `Production de contenus UGC pour ${b}`;
    case "gifting": return `Placement de produit · ${b}`;
    case "ambassador": return `Programme ambassadeur · ${b}`;
    case "event": return `Prestation événementielle · ${b}`;
    default: return `Campagne ${b}`;
  }
}

export function rightsValue(s: Scenario): string {
  switch (s.rights) {
    case "repost": return `Repost organique · ${s.rightsDuration}`;
    case "paid": return `Paid media / whitelisting · ${s.rightsDuration}`;
    case "buyout": return `Cession totale (buyout) · ${s.rightsDuration}`;
    default: return "Organique, compte du créateur uniquement";
  }
}

export function payClause(payment: string): string {
  switch (payment) {
    case "livraison": return "Les sommes sont versées par virement à la livraison et à la validation des contenus. Tout retard entraîne des pénalités au taux BCE + 10 pts et une indemnité forfaitaire de 40 € (art. L441-10 C. com.).";
    case "acompte": return "50 % du montant sont versés à la signature (acompte), le solde à la livraison et à la validation des contenus. Tout retard entraîne les pénalités légales (art. L441-10 C. com.).";
    case "45j": return "Les sommes sont versées par virement à 45 jours. Tout retard entraîne des pénalités au taux BCE + 10 pts et une indemnité forfaitaire de 40 € (art. L441-10 C. com.).";
    default: return "Les sommes sont versées par virement à 30 jours fin de mois. Tout retard entraîne des pénalités au taux BCE + 10 pts et une indemnité forfaitaire de 40 € (art. L441-10 C. com.).";
  }
}

export function rightsClause(s: Scenario): string {
  const terr = s.territory;
  const dur = s.rightsDuration;
  switch (s.rights) {
    case "repost": return `Le créateur conserve la propriété de ses contenus et autorise l'Annonceur à les reposter sur ses propres canaux organiques (sans achat média), pour une durée de ${dur}, sur le territoire : ${terr}. Toute diffusion payante fait l'objet d'un avenant.`;
    case "paid": return `Le créateur cède à l'Annonceur les droits d'exploitation des contenus en publicité payante (whitelisting / paid media), pour une durée de ${dur}, sur le territoire : ${terr}. Cession limitée aux supports et à la durée stipulés.`;
    case "buyout": return `Cession totale (buyout) : le créateur cède l'ensemble des droits d'exploitation des contenus, tous supports, sur le territoire : ${terr}, pour une durée de ${dur}. Rémunération incluse dans le montant.`;
    default: return "Le créateur conserve la pleine propriété de ses contenus, publiés sur son seul compte. Aucune réutilisation par l'Annonceur hors de son compte n'est autorisée sans avenant.";
  }
}

/** Seuil (HT) au-delà duquel la vérification de vigilance URSSAF est obligatoire (art. R8222-1). */
export const VIGILANCE_SEUIL_EUR = 5000;

/**
 * Clauses adaptées au cas de figure : Art. 2/3 réécrits + clauses optionnelles.
 * `htValue` sert à insérer la clause de vigilance sociale quand elle devient obligatoire.
 */
export function buildClauses(s: Scenario, htValue = 0): Term[] {
  const base: Term[] = [
    CLAUSES[0], // Art. 1 — Objet
    { id: "paiement", l: "Art. 2 — Rémunération et paiement", v: payClause(s.payment) },
    { id: "droits", l: "Art. 3 — Droits d'auteur et droits d'usage", v: rightsClause(s) },
    ...CLAUSES.slice(3), // Art. 4 (droit à l'image) → Art. 11 (litiges)
  ];
  let n = base.length + 1;
  const opt: Term[] = [];
  if (s.exclScope !== "non") {
    const detail =
      s.exclScope === "total"
        ? "opérant dans le même secteur d'activité, pour toute la durée du contrat"
        : `de la même catégorie de produits, pendant ${s.exclScope === "cat90" ? "90" : "30"} jours à compter de la publication`;
    opt.push({ id: "exclusivite", l: `Art. ${n++} — Exclusivité`, v: `Pendant la période d'exclusivité, le créateur s'interdit toute collaboration rémunérée avec une marque concurrente ${detail}.` });
  }
  if (s.defraiement) {
    opt.push({ id: "frais", l: `Art. ${n++} — Frais et défraiement`, v: "L'Annonceur prend en charge les produits nécessaires à la prestation ainsi que les frais de déplacement et d'hébergement engagés à sa demande, sur présentation de justificatifs." });
  }
  // Prestation ≥ 5 000 € HT → le donneur d'ordre DOIT vérifier la vigilance URSSAF, à la
  // signature et tous les 6 mois (art. L8222-1, R8222-1, D8222-5 C. trav.), sous peine de
  // solidarité financière (L8222-2). On matérialise l'obligation dans le contrat.
  if (htValue >= VIGILANCE_SEUIL_EUR) {
    opt.push({ id: "vigilance", l: `Art. ${n++} — Vigilance sociale`, v: "La prestation étant d'un montant au moins égal à 5 000 € HT, le créateur remet à la signature, puis tous les six mois jusqu'au terme, une attestation de vigilance URSSAF de moins de six mois (art. L8222-1, R8222-1 et D8222-5 C. trav.), dont l'authenticité est vérifiée auprès de l'organisme de recouvrement." });
  }
  return [...base, ...opt];
}

/** « Art. 3 — Droits d'auteur » → « Droits d'auteur ». */
export const sansNumero = (l: string) => l.replace(/^Art(?:icle)?\.?\s*\d+\s*[—–-]\s*/i, "");

/**
 * Les clauses après les modèles de l'agence (Contrats › Modèles) et les ajustements de CE
 * contrat (`propres`, clés `id` et `id#titre`), variables remplies, puis les articles ajoutés à
 * tous les contrats de ce type.
 */
/**
 * Les articles dont le texte se CALCULE avec les réglages de chaque contrat (paiement, droits,
 * exclusivité, frais, vigilance…) : trouvés en faisant varier chaque réglage. Un texte modèle
 * unique les rendrait faux (le tableau des conditions dirait autre chose) : ils ne s'ajustent
 * que contrat par contrat ; seul leur titre se règle pour tous.
 */
export const CLAUSES_CALCULEES: ReadonlySet<string> = (() => {
  const options: Record<keyof Scenario, readonly (string | boolean)[]> = {
    collab: COLLAB_OPTS.map((o) => o.v),
    rights: RIGHTS_OPTS.map((o) => o.v),
    rightsDuration: DUR_OPTS.map((o) => o.v),
    territory: TERRITORY_OPTS.map((o) => o.v),
    payment: PAYMENT_OPTS.map((o) => o.v),
    tva: TVA_OPTS.map((o) => o.v),
    exclScope: EXCL_OPTS.map((o) => o.v),
    defraiement: [false, true],
  };
  const vus = new Map<string, Set<string>>();
  const noter = (s: Scenario, ht: number) => {
    for (const c of buildClauses(s, ht)) if (c.id) (vus.get(c.id) ?? vus.set(c.id, new Set()).get(c.id)!).add(c.v);
  };
  const base = { ...SCENARIO_DEFAULT, defraiement: true, exclScope: EXCL_OPTS.find((o) => o.v !== "non")?.v ?? SCENARIO_DEFAULT.exclScope };
  for (const ht of [0, 1000, VIGILANCE_SEUIL_EUR + 1000]) {
    noter(base, ht);
    for (const k of Object.keys(options) as (keyof Scenario)[]) for (const v of options[k]) noter({ ...base, [k]: v } as Scenario, ht);
  }
  return new Set([...vus].filter(([, t]) => t.size > 1).map(([id]) => id));
})();

export function appliquerModeles(
  clauses: Term[],
  type: "marque" | "ugc",
  reglages: ContractSettings | null | undefined,
  vars: Record<string, string>,
  propres: Record<string, string> = {},
): Term[] {
  const out = clauses.map((c) => {
    if (!c.id) return c;
    const titre = propres[`${c.id}#titre`]?.trim() || titreModele(reglages, type, c.id);
    // Article calculé : jamais de texte modèle (il suit les réglages du contrat), seulement l'ajustement de CE contrat.
    const modele = CLAUSES_CALCULEES.has(c.id) ? undefined : texteModele(reglages, type, c.id);
    const texte = propres[c.id]?.trim() || modele || c.v;
    return { ...c, l: titre ?? c.l, v: remplir(texte, vars) };
  });
  const ajoutes = ajoutsDe(reglages, type).map((a) => {
    const id = `+${a.id}`;
    return { id, l: propres[`${id}#titre`]?.trim() || a.titre, v: remplir(propres[id]?.trim() || a.texte, vars) };
  });
  return [...out, ...ajoutes];
}
