/**
 * Générateur de CONTRAT DE REPRÉSENTATION (agence × créateur) — data-driven.
 * Partagé par l'app (src/lib/representationContract.ts, qui ajoute la mise en page PDF)
 * et le connecteur (preparer_contrat, lire_contrat). Logique pure, sans navigateur.
 * Spec produite + revue juridique/complétude par un workflow multi-agents,
 * calquée sur deux vrais contrats TTP AGENCY signés (exclusif « contrat test »
 * & non-exclusif « gestion boîte mail »). Un seul moteur configurable couvre
 * les deux variantes et tous les cas intermédiaires.
 */

import { agenceDe, agencePartie, agencePied, agenceSignataire, ajoutsDe, lireReglages, texteModele, titreModele, txtKey, variablesAgence, type ContractSettings } from "./contractSettings.ts";

export type FieldType = "text" | "textarea" | "number" | "date" | "select" | "bool";
export type RcField = {
  key: string;
  label: string;
  type: FieldType;
  default: string;
  options?: { value: string; label: string }[];
  help?: string;
  group: string;
};

export const RC_META = {
  brandTitle: "TTP AGENCY",
  brandSubtitle: "Talent Management & Influence Commerciale",
  footer: "TTP AGENCY • 143 avenue Thiers, 69006 Lyon • marc@ttpcreators.pro • ttpcreators.pro",
  agencyBlock:
    "L'AGENCE — TTP AGENCY, société immatriculée au Registre du Commerce et des Sociétés de Lyon sous le numéro 921 151 726, dont le siège social est sis 143 avenue Thiers, 69006 Lyon, représentée par Marc Maher Bouraoui, co-fondateur, dûment habilité aux fins des présentes.\nContact : marc@ttpcreators.pro · 07 66 25 98 03 · ttpcreators.pro.\nCi-après « l'Agence ».",
  preambule:
    "Considérant que le Talent exerce une activité d'influenceur au sens de l'article 1er de la loi n°2023-451 du 9 juin 2023 visant à encadrer l'influence commerciale (modifiée par l'ordonnance n°2024-978 du 6 novembre 2024), et dans le respect des dispositions du Code de la consommation relatives aux pratiques commerciales (articles L.121-1 et suivants) ;\n\nConsidérant que l'Agence dispose d'un réseau professionnel, d'une expertise en négociation et gestion de campagnes, ainsi que des outils de monétisation optimale de l'activité du Talent ;\n\nIl a été convenu ce qui suit.",
  signatures:
    "Fait à {lieuSignature}, le {dateSignature}, en deux (2) exemplaires originaux.\n\nPour l'Agence\nTTP AGENCY\nMarc Maher Bouraoui, Co-fondateur\n\n_______________________\n\nPour le Talent\n{talentNom}\n\n_______________________\n(signature précédée de la mention manuscrite « Lu et approuvé »)",
  emailAgence: "partnerships@ttpcreators.pro",
};

export const RC_FIELDS: RcField[] = [
  { key: "variante", label: "Type de représentation", type: "select", default: "exclusif", group: "Général", options: [{ value: "exclusif", label: "Exclusif" }, { value: "nonexclusif", label: "Non exclusif" }], help: "Pilote la commission par défaut, l'exclusivité et le titre." },
  { key: "contratTest", label: "Mention « Contrat test » dans le titre", type: "bool", default: "true", group: "Général" },
  { key: "titrePersonnalise", label: "Sous-titre / mention personnalisée", type: "text", default: "", group: "Général" },
  { key: "lieuSignature", label: "Lieu de signature", type: "text", default: "Lyon", group: "Général" },
  { key: "dateSignature", label: "Date de signature", type: "date", default: "", group: "Général", help: "Vide : la date du jour où l'agence signe dans l'app." },

  { key: "talentNom", label: "Nom et prénom du Talent", type: "text", default: "", group: "Talent" },
  { key: "talentDateNaissance", label: "Date de naissance", type: "date", default: "", group: "Talent" },
  { key: "talentAdresse", label: "Adresse complète", type: "text", default: "", group: "Talent" },
  { key: "talentSiret", label: "SIRET / statut juridique", type: "text", default: "", group: "Talent" },
  { key: "talentMail", label: "Mail du Talent", type: "text", default: "", group: "Talent", help: "Le sien, pour lui écrire à propos du contrat." },
  { key: "talentPays", label: "Pays de résidence fiscale", type: "text", default: "", group: "Talent" },
  { key: "talentEmailPro", label: "Mail professionnel géré", type: "text", default: "", group: "Talent", help: "Requis si gestion de la boîte mail." },
  { key: "talentStatutTva", label: "Statut TVA du Talent", type: "select", default: "franchise", group: "Talent", options: [{ value: "franchise", label: "Franchise en base (non assujetti)" }, { value: "assujetti", label: "Assujetti à la TVA" }] },

  { key: "modeDuree", label: "Régime de durée", type: "select", default: "determinee", group: "Durée", options: [{ value: "determinee", label: "Durée déterminée (fin de plein droit)" }, { value: "reconductible", label: "Reconductible" }] },
  { key: "dureeMois", label: "Durée (mois)", type: "number", default: "2", group: "Durée" },
  { key: "dateDebut", label: "Date de début", type: "date", default: "", group: "Durée", help: "Si durée déterminée ; sinon = date de signature." },
  { key: "dateFin", label: "Date de fin (incluse)", type: "date", default: "", group: "Durée", help: "Auto = début + durée − 1 j si laissé vide." },
  { key: "taciteReconduction", label: "Tacite reconduction", type: "bool", default: "false", group: "Durée" },
  { key: "periodeReconductionMois", label: "Période de reconduction (mois)", type: "number", default: "4", group: "Durée" },
  { key: "preavisJours", label: "Préavis de dénonciation (jours)", type: "number", default: "30", group: "Durée" },
  { key: "essaiActif", label: "Période d'essai réciproque", type: "bool", default: "true", group: "Durée" },
  { key: "essaiJours", label: "Durée période d'essai (jours)", type: "number", default: "15", group: "Durée" },
  { key: "essaiParEmail", label: "Résiliation d'essai par mail admise", type: "bool", default: "false", group: "Durée" },
  { key: "resiliationLibre", label: "Résiliation libre à tout moment (mail ou message)", type: "bool", default: "false", group: "Durée", help: "Remplace l'article 10.1." },
  { key: "resiliationLibreJours", label: "Préavis de résiliation libre (jours)", type: "number", default: "1", group: "Durée" },
  { key: "art6Souple", label: "Article 6 simplifié : fin à tout moment par mail", type: "bool", default: "false", group: "Durée", help: "Durée indéterminée, résiliation libre par mail avec le préavis de dénonciation ci-dessus (30 jours par défaut), sans recommandé ni périodes de reconduction. Remplace aussi l'article 10.1." },

  { key: "modeCommission", label: "Barème de commission", type: "select", default: "parOrigine", group: "Commission", options: [{ value: "parOrigine", label: "Par origine du deal (apporté / initié)" }, { value: "uniforme", label: "Taux uniforme" }] },
  { key: "regimeFiscalComm", label: "Base de la commission", type: "select", default: "HT", group: "Commission", options: [{ value: "HT", label: "Hors taxes (HT)" }, { value: "TTC", label: "Toutes taxes comprises (TTC)" }] },
  { key: "commApportee", label: "Taux — deal apporté & géré Agence (%)", type: "number", default: "30", group: "Commission", help: "Mode par origine." },
  { key: "commInitiee", label: "Taux — deal initié Talent, géré Agence (%)", type: "number", default: "15", group: "Commission", help: "Mode par origine." },
  { key: "commUniforme", label: "Taux uniforme (%)", type: "number", default: "25", group: "Commission", help: "Mode uniforme." },
  { key: "commAutonome", label: "Taux — collaborations autonomes (%)", type: "number", default: "0", group: "Commission" },
  { key: "seuil", label: "Seuil de commission (€, avantages inclus)", type: "number", default: "100", group: "Commission" },
  { key: "avantagesNatureInclus", label: "Commission sur les avantages en nature et les collabs en cadeaux seuls (art. 4.1 et 4.4)", type: "bool", default: "true", group: "Commission", help: "Désactivé : commission sur le numéraire seulement, aucune commission sur une collab payée uniquement en produits." },
  { key: "giftingSeuilStrict", label: "Avantages comptés si gifting 100 % ET > seuil", type: "bool", default: "false", group: "Commission" },

  { key: "mandatEncaissement", label: "Mandat d'encaissement (l'Agence encaisse et reverse le net)", type: "bool", default: "true", group: "Encaissement" },
  { key: "reversJours", label: "Reversement du net (jours ouvrés)", type: "number", default: "7", group: "Encaissement" },
  { key: "contestationVirementJours", label: "Justificatif de non-réception (jours ouvrés)", type: "number", default: "5", group: "Encaissement" },

  { key: "gestionMail", label: "Gestion de la boîte mail professionnelle", type: "bool", default: "false", group: "Boîte mail" },
  { key: "mailChangementAccesHeures", label: "Info changement d'accès (heures)", type: "number", default: "24", group: "Boîte mail" },
  { key: "mailRevocationHeures", label: "Cessation de consultation après fin (heures)", type: "number", default: "24", group: "Boîte mail" },

  { key: "visibiliteEmail", label: "Afficher partnerships@ttpcreators.pro sur les profils", type: "bool", default: "true", group: "Options" },
  { key: "visibiliteMiseEnDemeureJours", label: "Mise en demeure visibilité (jours ouvrés)", type: "number", default: "7", group: "Options" },
  { key: "reportingMensuel", label: "Reporting mensuel", type: "bool", default: "true", group: "Options" },
  { key: "exclusivite", label: "Clause d'exclusivité active", type: "bool", default: "true", group: "Options" },
  { key: "collabAutonomeRegime", label: "Collaborations initiées par le Talent (Art. 7)", type: "select", default: "viaAgence", group: "Options", options: [{ value: "viaAgence", label: "Doivent passer par l'Agence" }, { value: "informer", label: "Gérées par le Talent, mais information de l'Agence" }, { value: "libre", label: "Gérées librement par le Talent, sans obligation d'informer" }], help: "Si le Talent démarche lui-même une marque / relance un ancien client : doit-il informer l'Agence, ou peut-il gérer entièrement de son côté ?" },
  { key: "declarationApproches", label: "Déclaration des approches de marques à l'Agence (art. 7)", type: "bool", default: "true", group: "Options", help: "Désactivé : le Talent n'a pas à signaler les marques qui le contactent directement, ni les collaborations qu'il gère seul." },
  { key: "charteEthique", label: "Charte éthique TTP / ARPP", type: "bool", default: "true", group: "Options" },

  { key: "clausePenaleActive", label: "Clause pénale (pénalité de l'article 10)", type: "bool", default: "true", group: "Juridique" },
  { key: "clausePenaleMois", label: "Clause pénale (mois de commission moyenne)", type: "number", default: "2", group: "Juridique" },
  { key: "retardPaiementJours", label: "Retard de paiement = faute grave (jours)", type: "number", default: "30", group: "Juridique" },
  { key: "imageApresTermeMois", label: "Droit à l'image après le terme (mois)", type: "number", default: "12", group: "Juridique", help: "0 = durée du contrat uniquement." },
  { key: "confidentialiteApresAns", label: "Confidentialité après le terme (années)", type: "number", default: "3", group: "Juridique" },
  { key: "approcheDirecteHeures", label: "Info d'une approche directe (heures)", type: "number", default: "48", group: "Juridique" },
  { key: "mediationOrg", label: "Organe de médiation", type: "select", default: "cciLyon", group: "Juridique", options: [{ value: "cciLyon", label: "CCI de Lyon" }, { value: "mediateurInfluence", label: "Médiateur spécialisé influence" }] },
  { key: "mediationDelaiJours", label: "Délai de médiation (jours)", type: "number", default: "30", group: "Juridique" },
  { key: "tribunal", label: "Tribunal compétent", type: "text", default: "Tribunal Judiciaire de Lyon", group: "Juridique" },
  { key: "clauseL44110", label: "Réf. art. L.441-10 (marque défaillante, hors mandat)", type: "bool", default: "false", group: "Juridique", help: "Intérêts + indemnité réclamés à la marque débitrice." },
  { key: "clauseRGPD", label: "Mention RGPD (données de la boîte mail)", type: "bool", default: "true", group: "Juridique" },

  { key: "conditionsParticulieres", label: "Conditions particulières (texte libre)", type: "textarea", default: "", group: "Conditions particulières", help: "Imprimé dans un encadré en fin de contrat, avec la mention qu'il prévaut sur toute stipulation contraire." },
];

export const CONDITIONS_TITLE = "Conditions particulières";
export const CONDITIONS_MENTION = "Les présentes conditions particulières prévalent sur toute stipulation contraire du contrat.";
export const CONDITIONS_MAX = 6000;

export const RC_GROUPS = ["Général", "Talent", "Durée", "Commission", "Encaissement", "Boîte mail", "Options", "Juridique", "Conditions particulières"];

type Variant = { key: string; label: string; title: string; commissionSummary: string; defaults: Record<string, string> };

export const RC_VARIANTS: Variant[] = [
  {
    key: "exclusif",
    label: "Exclusif — Contrat test (durée déterminée)",
    title: "CONTRAT DE REPRÉSENTATION — TALENT MANAGEMENT — EXCLUSIF",
    commissionSummary: "30 % HT si apporté & géré par l'Agence ; 15 % HT si initié par le Talent et géré par l'Agence ; 0 % pour les collaborations autonomes. Aucune commission < 100 €.",
    defaults: { variante: "exclusif", contratTest: "true", modeDuree: "determinee", dureeMois: "2", taciteReconduction: "false", preavisJours: "0", essaiActif: "true", essaiJours: "15", essaiParEmail: "false", mandatEncaissement: "true", reversJours: "7", contestationVirementJours: "5", gestionMail: "false", visibiliteEmail: "true", visibiliteMiseEnDemeureJours: "7", reportingMensuel: "true", modeCommission: "parOrigine", regimeFiscalComm: "HT", commApportee: "30", commInitiee: "15", commAutonome: "0", seuil: "100", avantagesNatureInclus: "true", giftingSeuilStrict: "false", exclusivite: "true", collabAutonomeRegime: "viaAgence", clausePenaleActive: "true", clausePenaleMois: "2", retardPaiementJours: "30", imageApresTermeMois: "12", confidentialiteApresAns: "3", approcheDirecteHeures: "48", charteEthique: "true", mediationOrg: "cciLyon", mediationDelaiJours: "30", talentStatutTva: "franchise" },
  },
  {
    key: "nonexclusif",
    label: "Non exclusif — Gestion boîte mail",
    title: "CONTRAT DE REPRÉSENTATION — TALENT MANAGEMENT — NON EXCLUSIF",
    commissionSummary: "20 % TTC pour les deals apportés ou gérés par l'Agence ; 0 % pour les collaborations gérées intégralement par le Talent. Aucune commission < 100 €.",
    defaults: { variante: "nonexclusif", contratTest: "false", modeDuree: "reconductible", dureeMois: "4", taciteReconduction: "true", periodeReconductionMois: "4", preavisJours: "30", essaiActif: "true", essaiJours: "30", essaiParEmail: "true", mandatEncaissement: "true", reversJours: "7", contestationVirementJours: "5", gestionMail: "true", mailChangementAccesHeures: "24", mailRevocationHeures: "24", visibiliteEmail: "true", visibiliteMiseEnDemeureJours: "7", reportingMensuel: "true", modeCommission: "uniforme", regimeFiscalComm: "TTC", commUniforme: "25", commAutonome: "0", seuil: "100", avantagesNatureInclus: "true", giftingSeuilStrict: "true", exclusivite: "false", collabAutonomeRegime: "informer", clausePenaleActive: "true", clausePenaleMois: "3", retardPaiementJours: "30", imageApresTermeMois: "0", confidentialiteApresAns: "3", approcheDirecteHeures: "48", charteEthique: "true", mediationOrg: "cciLyon", mediationDelaiJours: "30", talentStatutTva: "franchise" },
  },
];

type Article = { id: string; number: string; title: string; variant: "both" | "exclusif" | "nonexclusif"; includeIf?: string; body: string };

export const RC_ARTICLES: Article[] = [
  { id: "parties", number: "", title: "Entre les soussignés", variant: "both", body: "ENTRE LES SOUSSIGNÉS :\n\n{agencyBlock}\n\nET\n\nLE TALENT — {talentNom}, né(e) le {talentDateNaissance}, demeurant {talentAdresse}, exerçant sous le SIRET / statut : {talentSiret}{talentContact}.\nCi-après « le Talent ».\n\nEnsemble « les Parties »." },
  { id: "art1_objet_exclusif", number: "Article 1", title: "Objet du contrat", variant: "exclusif", body: "Le Talent confie à l'Agence, qui l'accepte, un mandat de représentation de manière EXCLUSIVE aux fins de :\n• représenter le Talent auprès de toutes marques, annonceurs et tiers, pour toute collaboration commerciale ;\n{puceBoiteMail}• négocier et sécuriser les contrats (volets financier, juridique, logistique) ;\n• gérer les encaissements et paiements au nom et pour le compte du Talent (mandat d'encaissement) ;\n• accompagner le développement stratégique du Talent (conseil éditorial, positionnement, diversification).\n\nCaractère exclusif — Pendant toute la durée du présent contrat, le Talent s'interdit de conclure, directement ou par l'intermédiaire d'un tiers, toute collaboration commerciale sans intervention préalable de l'Agence, sous réserve des exceptions prévues à l'article 4." },
  { id: "art1_objet_nonexclusif", number: "Article 1", title: "Objet du contrat", variant: "nonexclusif", body: "Le Talent confie à l'Agence, qui l'accepte, un mandat de représentation à caractère NON EXCLUSIF aux fins de :\n• représenter le Talent pour les collaborations apportées ou gérées par l'Agence ;\n{puceBoiteMail}• négocier et sécuriser les contrats (volets financier, juridique, logistique) ;\n• gérer les encaissements et paiements dans le cadre des deals où l'Agence est impliquée (mandat d'encaissement) ;\n• accompagner le développement stratégique du Talent (conseil éditorial, positionnement, diversification).\n\nCaractère non exclusif — Le Talent conserve la liberté de conclure directement des collaborations sans passer par l'Agence, sans obligation de tout confier à cette dernière." },
  { id: "art2_champ_exclusif", number: "Article 2", title: "Champ d'application", variant: "exclusif", body: "Le présent contrat couvre l'ensemble des activités monétisables du Talent : publications, stories, Reels, contenus TikTok ; contenus UGC ; événements, shootings, activations ; lancements de produits ou projets gérés par l'Agence ; et toute rémunération, en numéraire ou en avantages en nature, d'une valeur supérieure ou égale à {seuil} €.\nL'exclusivité s'applique à toutes les plateformes, présentes ou futures (Instagram, TikTok, YouTube et autres)." },
  { id: "art2_champ_nonexclusif", number: "Article 2", title: "Champ d'application", variant: "nonexclusif", body: "Le présent contrat couvre les activités monétisables pour lesquelles le Talent fait appel à l'Agence : partenariats sponsorisés, contenus UGC, événements, rémunérations diverses{mentionBoiteMailChamp}.\nLe Talent n'a aucune obligation de tout confier à l'Agence." },
  { id: "art3_missions", number: "Article 3", title: "Missions de l'Agence", variant: "both", body: "L'Agence s'engage à :\n• prospecter et identifier des opportunités de collaboration ;\n• négocier les meilleures conditions (tarifs, droits, durées d'exploitation, exclusivités) ;\n• rédiger et sécuriser les contrats ;\n• gérer la logistique (briefs, validations, relances, reporting marques) ;\n• encaisser et reverser au Talent le montant NET, dans les {reversJours} jours ouvrés suivant la réception effective des fonds." },
  { id: "art3_mail_missions", number: "Article 3", title: "Missions de l'Agence — gestion de la boîte mail", variant: "both", includeIf: "gestionMail", body: "Au titre de la gestion complète de la boîte mail professionnelle du Talent, l'Agence assure : la consultation chaque jour ouvré, la qualification des demandes, la réponse aux sollicitations commerciales, le transfert immédiat des emails non commerciaux ou personnels, et l'archivage CRM." },
  { id: "art3_reporting", number: "Article 3", title: "Missions de l'Agence — reporting", variant: "both", includeIf: "reportingMensuel", body: "L'Agence établit un reporting mensuel synthétique (deals en cours, chiffre d'affaires généré, performances), incluant le cas échéant l'activité de la boîte mail professionnelle lorsque celle-ci est gérée par l'Agence." },
  { id: "art3bis_acces_mail", number: "Article 3 bis", title: "Accès à la boîte mail professionnelle", variant: "both", includeIf: "gestionMail", body: "3 bis.1 — Le Talent transmet à l'Agence les accès nécessaires (identifiants ou accès délégué de type Google Workspace) à la boîte mail {talentEmailPro}. Le Talent s'interdit de répondre directement aux emails professionnels à caractère commercial sans en informer l'Agence, et informe l'Agence de tout changement de mot de passe ou d'accès dans un délai de {mailChangementAccesHeures} heures.\n\n3 bis.2 — L'Agence s'engage à n'utiliser les accès à aucune fin étrangère à l'exécution du présent contrat, à une confidentialité stricte, et à ne prendre aucun engagement financier au nom du Talent sans son accord exprès.\n\n3 bis.3 — Les accès sont strictement limités à la durée du contrat. En cas de résiliation, les accès sont révoqués immédiatement et l'Agence cesse toute consultation dans un délai de {mailRevocationHeures} heures suivant la fin du préavis. Le traitement des données personnelles contenues dans la boîte mail s'effectue dans le respect du Règlement (UE) 2016/679 (RGPD)." },
  { id: "art_visibilite", number: "Article 7 bis", title: "Visibilité de l'Agence", variant: "both", includeIf: "visibiliteEmail", body: "Le Talent s'engage à afficher de manière visible l'adresse {emailAgence} sur l'ensemble de ses comptes et profils publics actifs (section Contact / Bio / Description ; bouton d'action « E-mail » sur Instagram, lien en bio TikTok, ou toute autre modalité claire), et ce pendant toute la durée du contrat.\nLe non-respect de cette obligation, après mise en demeure restée sans effet pendant {visibiliteMiseEnDemeureJours} jours ouvrés, constitue un manquement au sens de l'article relatif à la résiliation pour faute grave." },
  { id: "art4_remuneration_parOrigine", number: "Article 4", title: "Rémunération de l'Agence", variant: "both", includeIf: "modeCommissionParOrigine", body: "4.1 Principe — La commission de l'Agence est déterminée selon l'origine du deal et calculée sur {assietteCommission}. Elle s'entend {regimeFiscalComm}.\nSeuil — Aucune commission n'est due si la rémunération brute est inférieure à {seuil} €{seuilAvantages} ; les taux s'appliquent à compter de {seuil} €.\n\n4.2 Barème —\n• Deal apporté ET géré par l'Agence : {commApportee} % {regimeFiscalComm}.\n• Deal initié par le Talent, géré par l'Agence : {commInitiee} % {regimeFiscalComm}.\n• Collaboration autonome (article 4.3) : {commAutonome} %.\n\nCes conditions particulières, individuellement négociées, dérogent le cas échéant aux conditions générales.\n\n{art43}\n\n{art44}" },
  { id: "art4_remuneration_uniforme", number: "Article 4", title: "Rémunération de l'Agence", variant: "both", includeIf: "modeCommissionUniforme", body: "4.1 Principe — La commission de l'Agence est calculée sur {assietteCommission} et s'élève à {commUniforme} % {regimeFiscalComm}.\nSeuil — Aucune commission n'est due si la rémunération brute est inférieure à {seuil} €{seuilAvantages} ; les taux s'appliquent à compter de {seuil} €.\n\n4.2 Barème —\n• Deal apporté par l'Agence, géré par l'Agence : {commUniforme} % {regimeFiscalComm}.\n• Deal apporté par le Talent, géré / négocié par l'Agence à sa demande : {commUniforme} % {regimeFiscalComm}.\n• Deal apporté ET géré intégralement par le Talent : {commAutonome} %{mentionInformeAgence}.\n\nLes conditions particulières, individuellement négociées, dérogent le cas échéant aux conditions générales.\n\n4.3 Régime fiscal de la commission — La commission s'entend {regimeFiscalComm}. Lorsqu'elle s'entend TTC, le prélèvement s'opère net du taux applicable quelle que soit la situation fiscale du Talent.{mentionFranchiseTva}\n\n{art44}" },
  { id: "art5_mandat_encaissement", number: "Article 5", title: "Mandat d'encaissement", variant: "both", includeIf: "mandatEncaissement", body: "5.1 Le Talent donne mandat à l'Agence pour recevoir les rémunérations directement auprès des marques, en vérifier la conformité (montant, délais, conditions), et lui reverser le montant net dans les {reversJours} jours ouvrés suivant l'encaissement effectif, déduction faite de la commission. Une quittance et un relevé détaillé accompagnent chaque virement.\n\n5.2 Impayés — La responsabilité de tout impayé incombe exclusivement à la marque. L'Agence n'est pas garante des sommes dues et se limite à une diligence de recouvrement. Si le Talent conteste un virement, il fournit un justificatif bancaire de non-réception dans un délai de {contestationVirementJours} jours ouvrés." },
  { id: "art5_facturation_directe", number: "Article 5", title: "Modalités de paiement", variant: "both", includeIf: "mandatEncaissementFalse", body: "L'Agence ne procède à aucun encaissement pour le compte du Talent. Le Talent perçoit directement les rémunérations des marques et règle à l'Agence sa commission sur facture, à réception des fonds. En cas de défaillance de la marque, l'Agence assure une diligence de recouvrement ; la responsabilité de l'impayé incombe à la marque, l'Agence n'en étant pas garante.{clauseL44110Marque}" },
  { id: "art6_duree_determinee", number: "Article 6", title: "Durée et terme", variant: "both", includeIf: "modeDureeDeterminee", body: "6.1 Le présent contrat est conclu pour une durée DÉTERMINÉE de {dureeMois} mois, du {dateDebut} au {dateFin} inclus. Il ne fait l'objet d'AUCUNE tacite reconduction et prend fin de plein droit à son terme. Toute poursuite de la relation nécessite la conclusion d'un nouveau contrat.\n\n6.2 Période d'essai — Les Parties conviennent d'une période d'essai réciproque correspondant aux {essaiJours} premiers jours du contrat, durant laquelle chaque Partie peut résilier sans motif, par lettre recommandée avec accusé de réception, avec effet immédiat.{mentionEssaiEmail}" },
  { id: "art6_duree_reconductible", number: "Article 6", title: "Durée et renouvellement", variant: "both", includeIf: "modeDureeReconductible", body: "6.1 Le présent contrat est conclu pour une durée initiale de {dureeMois} mois à compter de la signature. Il est TACITEMENT reconductible par périodes successives de {periodeReconductionMois} mois, sauf dénonciation par lettre recommandée avec accusé de réception moyennant un préavis de {preavisJours} jours.\n\n6.2 Période d'essai — Les Parties conviennent d'une période d'essai réciproque correspondant aux {essaiJours} premiers jours du contrat, durant laquelle chaque Partie peut résilier sans motif, par lettre recommandée avec accusé de réception, avec effet immédiat.{mentionEssaiEmail}" },
  { id: "art6_souple", number: "Article 6", title: "Durée et fin du contrat", variant: "both", includeIf: "art6Souple", body: "6.1 Le présent contrat prend effet le {dateDebut} pour une durée indéterminée, sans période de reconduction. Chaque Partie peut y mettre fin à tout moment, sans motif, par simple e-mail, moyennant un préavis de {preavisSouple}, dans les conditions de l'article 10.1.{essaiSouple}" },
  { id: "art7_obligations", number: "Article 7", title: "Obligations du Talent", variant: "both", body: "Le Talent s'engage à :\n• fournir mensuellement ses insights analytics (plateformes, données démographiques, performances) ;\n• respecter les briefs, livrables et échéances convenus ;\n{puceApproches}• respecter la charte éthique TTP (aucun contenu illégal, haineux, discriminatoire ou contraire aux recommandations de l'ARPP) ;\n• assumer la responsabilité de ses contenus et indemniser l'Agence en cas de litige lié à ceux-ci.\n\n{art7Collab}" },
  { id: "art7_obligations_mail", number: "Article 7", title: "Obligations du Talent — accès mail", variant: "both", includeIf: "gestionMail", body: "Le Talent s'engage en outre à maintenir les accès à la boîte mail professionnelle actifs pendant toute la durée du contrat." },
  { id: "art8_pi_image", number: "Article 8", title: "Propriété intellectuelle et droit à l'image", variant: "both", body: "8.1 Le Talent conserve la pleine propriété de ses contenus. Les droits d'exploitation consentis aux marques sont négociés au cas par cas.\n\n8.2 Le Talent accorde à l'Agence un droit NON exclusif, gratuit et mondial d'utiliser son image, son nom et ses identifiants dans ses communications commerciales (portfolio, site, pitchs), {dureeDroitImage}." },
  { id: "art9_confidentialite", number: "Article 9", title: "Confidentialité", variant: "both", body: "Les Parties sont tenues à une obligation de confidentialité absolue portant sur les conditions financières, les stratégies internes et les informations relatives aux marques, prospects et partenaires{mentionContenuMail}. Cette obligation s'applique pendant toute la durée du contrat et pendant {confidentialiteApresAns} ans après son terme.{mentionRgpdConfid}" },
  { id: "art10_fin_terme", number: "Article 10", title: "Fin et résiliation", variant: "both", includeIf: "finAuTerme", body: "10.1 Le contrat prend fin de plein droit à son terme, le {dateFin}, sans qu'aucune formalité ne soit requise." },
  { id: "art10_fin_amiable", number: "Article 10", title: "Fin et résiliation", variant: "both", includeIf: "finAmiable", body: "10.1 Après la période d'essai, chaque Partie peut résilier à l'amiable, sans motif, par lettre recommandée avec accusé de réception, moyennant un préavis de {preavisJours} jours." },
  { id: "art10_resiliation_libre", number: "Article 10", title: "Fin et résiliation", variant: "both", includeIf: "resiliationLibre", body: "10.1 Résiliation libre — Chaque Partie peut résilier le présent contrat à tout moment, sans motif, par simple notification écrite (e-mail ou message), moyennant un préavis de {preavisResiliationLibre}. La résiliation prend effet {effetResiliationLibre}. Les deals signés avant cette date restent gérés par l'Agence jusqu'à leur terme, conformément à l'article 10.3, et la commission correspondante reste due." },
  { id: "art10_faute_grave", number: "Article 10", title: "Fin et résiliation — faute grave", variant: "both", body: "10.2 Résiliation anticipée pour faute grave — En cas de manquement grave (retard de paiement supérieur à {retardPaiementJours} jours, atteinte à l'image, violation de la confidentialité{mentionExclusiviteFaute}{mentionMailFaute}), la Partie lésée peut résilier par lettre recommandée avec accusé de réception motivée, avec effet immédiat.\n\n10.3 Deals en cours — L'Agence continue de gérer les deals en cours{mentionJusquauTerme} ; la commission correspondante reste due." },
  { id: "art10_revocation_mail", number: "Article 10", title: "Fin et résiliation — révocation des accès mail", variant: "both", includeIf: "gestionMail", body: "10.4 Révocation des accès — Les accès à la boîte mail sont révoqués à la date d'effet de la fin du contrat ; l'Agence cesse toute consultation dans un délai de {mailRevocationHeures} heures." },
  { id: "art10_clause_penale", number: "Article 10", title: "Fin et résiliation — clause pénale", variant: "both", includeIf: "clausePenaleActive", body: "10.{numClausePenale} Clause pénale — {libelleClausePenale} ouvre droit, au profit de l'Agence, à des dommages-intérêts forfaitaires égaux à {clausePenaleMois} mois de commission moyenne, sans préjudice de tout autre recours." },
  { id: "art11_responsabilite", number: "Article 11", title: "Responsabilité", variant: "both", body: "11.1 L'Agence est responsable de la bonne exécution de son mandat. Elle n'est pas responsable des contenus du Talent ni des impayés dès lors qu'elle a accompli les démarches de diligence et de recouvrement.\n\n11.2 Le Talent est seul responsable de ses contenus (respect de la loi, des recommandations de l'ARPP et des droits des tiers) et indemnise l'Agence de tout préjudice en résultant." },
  { id: "art11_responsabilite_mail", number: "Article 11", title: "Responsabilité — gestion de la boîte mail", variant: "both", includeIf: "gestionMail", body: "11.3 Gestion de la boîte mail — L'Agence agit avec diligence et loyauté. Elle n'est pas responsable d'un email manqué en cas d'indisponibilité technique ou de force majeure." },
  { id: "art12_litiges", number: "Article 12", title: "Litiges et loi applicable", variant: "both", body: "Le présent contrat est régi par le droit français. En cas de différend, les Parties s'engagent à rechercher une solution amiable préalable, au besoin par la médiation {organeMediation}. À défaut d'accord dans un délai de {mediationDelaiJours} jours, le {tribunal} sera seul compétent." },
  { id: "conditions_particulieres", number: "Article 13", title: "Conditions particulières", variant: "both", includeIf: "conditionsParticulieres", body: "" },
];

// ─── Résolution ──────────────────────────────────────────────────────────────

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
function frLong(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso ?? "").trim());
  if (!m) return iso || "……………";
  const d = Number(m[3]);
  return `${d === 1 ? "1er" : d} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}
/**
 * Dernier jour du contrat : début + N mois, moins un jour (15 mars + 12 mois = 14 mars).
 * Quand le mois d'arrivée n'a pas ce jour (31 août + 6 mois : pas de 31 février), le
 * contrat finit le dernier jour de ce mois (28 février), jamais en mars.
 */
export function addMonthsMinusDay(iso: string, months: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso ?? "").trim());
  if (!m) return "";
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1 + (Number(months) || 0);
  const day = Number(m[3]);
  const lastDay = new Date(y, mo + 1, 0).getDate();
  const d = day > lastDay ? new Date(y, mo, lastDay) : new Date(y, mo, day - 1);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const is = (c: Record<string, string>, k: string) => c[k] === "true";

/**
 * La date de fin saisie contredit-elle le début ou la durée ? Un contrat rangé disait « du 3 août au 3 août » :
 * date touchée par erreur, ou gardée d'un ancien contrat qu'on rouvre pour le renouveler. `bloque` : la fin
 * tombe le jour du début ou avant, le contrat ne se fait pas. Sinon un rappel, la date saisie reste.
 */
export function finIncoherente(c: Record<string, string>): { bloque: boolean; texte: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.dateFin ?? "") || (c.modeDuree || "determinee") !== "determinee" || is(c, "art6Souple")) return null;
  const debut = c.dateDebut || c.dateSignature || "";
  const attendue = addMonthsMinusDay(debut, Number(c.dureeMois || "0"));
  if (!attendue || c.dateFin === attendue) return null;
  // Durée vide : aucune date juste à donner.
  const juste = attendue > debut ? `Avec ${c.dureeMois} mois, la fin est le ${frLong(attendue)}` : "";
  if (c.dateFin <= debut) return { bloque: true, texte: `Le contrat finirait ${c.dateFin === debut ? "le jour où il commence" : "avant de commencer"}.${juste && ` ${juste}.`}` };
  return juste ? { bloque: false, texte: `${juste}, pas le ${frLong(c.dateFin)}.` } : null;
}
/** Réglages absents (anciens contrats) : comme avant, la clause est là. */
const approches = (c: Record<string, string>) => c.declarationApproches !== "false";
const avantages = (c: Record<string, string>) => c.avantagesNatureInclus !== "false";
/** Préavis de la résiliation libre : celui de l'article 6 simplifié (30 j par défaut), sinon le sien. */
function preavisLibre(c: Record<string, string>): number {
  const n = is(c, "art6Souple") ? Number(c.preavisJours || "30") || 30 : Number(c.resiliationLibreJours || "1");
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 1;
}

/** Valeur d'un placeholder (config / champ créateur / figé / calculé). */
function ph(key: string, c: Record<string, string>): string {
  switch (key) {
    case "agencyBlock": return c.__agencyBlock || RC_META.agencyBlock;
    case "emailAgence": return c.__emailAgence || RC_META.emailAgence;
    case "talentNom": return c.talentNom || "……………";
    case "talentAdresse": return c.talentAdresse?.trim() || "……………";
    case "talentSiret": return c.talentSiret?.trim() || "……………";
    // Absents des contrats faits avant le 30 décembre 2026 : leur texte ne change pas.
    case "talentContact": return [["mail", c.talentMail], ["résidence fiscale", c.talentPays]].map(([l, v]) => (v?.trim() ? `, ${l} : ${v.trim()}` : "")).join("");
    case "talentDateNaissance": return frLong(c.talentDateNaissance);
    case "dateSignature": return frLong(c.dateSignature);
    case "dateDebut": return frLong(c.dateDebut || c.dateSignature);
    case "dateFin": {
      if (c.dateFin) return frLong(c.dateFin);
      const start = c.dateDebut || c.dateSignature;
      const auto = addMonthsMinusDay(start, Number(c.dureeMois || "0"));
      return frLong(auto);
    }
    case "mentionFranchiseTva": return c.regimeFiscalComm === "TTC" && c.talentStatutTva === "franchise" ? " Le Talent relevant de la franchise en base de TVA, aucune TVA additionnelle n'est due." : "";
    case "clauseL44110Marque": return is(c, "clauseL44110") ? " Les intérêts de retard et l'indemnité forfaitaire de recouvrement prévus à l'article L.441-10 du Code de commerce sont, le cas échéant, réclamés à la marque défaillante." : "";
    case "mentionEssaiEmail": return is(c, "essaiParEmail") ? " La résiliation durant la période d'essai peut également intervenir par email confirmé." : "";
    case "dureeDroitImage": {
      const n = Number(c.imageApresTermeMois || "0");
      return n > 0 ? `pour la durée du contrat ET pendant ${n} mois suivant son terme` : "pour la seule durée du contrat, ce droit prenant fin à la date d'effet de la résiliation ou du non-renouvellement";
    }
    case "mentionContenuMail": return is(c, "gestionMail") ? ", ainsi que sur le contenu de la boîte mail professionnelle consulté par l'Agence" : "";
    case "mentionRgpdConfid": return is(c, "gestionMail") && is(c, "clauseRGPD") ? " Le traitement des données personnelles s'effectue conformément au Règlement (UE) 2016/679 (RGPD)." : "";
    case "mentionExclusiviteFaute": return c.variante === "exclusif" && is(c, "exclusivite") ? " ou de l'exclusivité" : "";
    case "mentionMailFaute": return is(c, "gestionMail") ? ", utilisation abusive des accès à la boîte mail" : "";
    case "art7Collab": {
      let regime = c.collabAutonomeRegime || (c.variante === "exclusif" ? "viaAgence" : "informer");
      // Sans déclaration des approches, le Talent n'a pas non plus à signaler ce qu'il gère seul.
      if (regime === "informer" && !approches(c)) regime = "libre";
      if (regime === "libre")
        return "Collaborations initiées par le Talent — Le Talent demeure libre d'initier, de négocier et de gérer intégralement, par ses propres moyens (démarchage direct d'une marque, relance d'anciens partenaires, contacts personnels), les collaborations qu'il obtient de son propre chef. Ces collaborations, menées de bout en bout par le Talent, sont hors du périmètre du présent mandat : elles n'ouvrent droit à aucune commission au profit de l'Agence, et le Talent n'est pas tenu d'en informer cette dernière.";
      if (regime === "informer")
        return "Collaborations initiées par le Talent — Le Talent peut initier et gérer lui-même des collaborations qu'il obtient par ses propres moyens (démarchage direct d'une marque, relance d'anciens partenaires). Il s'engage toutefois à en informer l'Agence, à des fins de transparence, de suivi et de cohérence de son image ; la commission éventuellement applicable est celle prévue à l'article 4.";
      return "Collaborations initiées par le Talent — Toute opportunité de collaboration commerciale que le Talent viendrait à initier lui-même (démarchage direct d'une marque, relance d'anciens partenaires) est portée à la connaissance de l'Agence, qui en assure la gestion, la négociation et la conclusion. Le Talent s'interdit de conclure directement une collaboration commerciale sans l'intervention préalable de l'Agence.";
    }
    case "preavisResiliationLibre": return joursEnLettres(preavisLibre(c));
    case "effetResiliationLibre": return preavisLibre(c) === 1 ? "le lendemain de la notification" : "à l'expiration de ce préavis";
    case "preavisSouple": return joursEnLettres(preavisLibre(c));
    case "essaiSouple": return is(c, "essaiActif") ? `\n\n6.2 Période d'essai — Les Parties conviennent d'une période d'essai réciproque correspondant aux ${c.essaiJours || "15"} premiers jours du contrat, durant laquelle chaque Partie peut y mettre fin sans motif, par simple e-mail, avec effet immédiat.` : "";
    case "puceBoiteMail": return is(c, "gestionMail") ? "• assurer la gestion et le traitement des demandes entrantes via la boîte mail professionnelle du Talent (qualification, réponses, transfert, suivi) ;\n" : "";
    case "mentionBoiteMailChamp": return is(c, "gestionMail") ? ", ainsi que les demandes entrantes via la boîte mail professionnelle traitées par l'Agence" : "";
    case "art43": {
      if (c.variante === "nonexclusif")
        return `4.3 Collaborations autonomes — Le présent mandat étant non exclusif, le Talent peut conclure directement, sans l'intervention de l'Agence, les collaborations qu'il obtient et gère lui même ; elles n'ouvrent droit à aucune commission${approches(c) ? ", le Talent en informant l'Agence conformément à l'article 7" : ""}.`;
      return `4.3 Collaborations autonomes (exception stricte) — À titre exceptionnel et sous réserve de l'accord écrit préalable de l'Agence, le Talent peut conclure directement, sans commission, des partenariats non commerciaux ou des échanges entre pairs. Toute collaboration commerciale conclue hors de ce cadre, sans accord préalable, constitue une violation de l'exclusivité${is(c, "clausePenaleActive") ? " et entraîne l'application de la clause pénale prévue à l'article Fin et résiliation" : ""}.`;
    }
    case "puceApproches": return approches(c) ? `• informer l'Agence de toute approche directe de marque dans un délai de ${c.approcheDirecteHeures || "48"} heures ;\n` : "";
    case "mentionInformeAgence": return approches(c) ? " (le Talent en informe néanmoins l'Agence)" : "";
    case "assietteCommission": return avantages(c) ? "la rémunération brute perçue par le Talent (numéraire + valeur des avantages en nature)" : "la seule rémunération en numéraire perçue par le Talent, hors avantages en nature";
    case "seuilAvantages": return avantages(c) ? " (avantages inclus)" : "";
    case "art44": return avantages(c)
      ? `4.4 Avantages en nature — Les dotations ne sont pas réductrices du numéraire. Leur valeur n'est intégrée à l'assiette de la commission que si la contrepartie est à 100 % en gifting et que la valeur est supérieure à ${c.seuil || "100"} €.`
      : "4.4 Avantages en nature — Les dotations, produits offerts et avantages en nature n'entrent pas dans l'assiette de la commission. Une collaboration rémunérée uniquement en produits ou en avantages en nature (gifting) ne donne lieu à aucune commission au profit de l'Agence.";
    case "mentionJusquauTerme": return c.modeDuree === "determinee" ? " jusqu'à leur terme" : "";
    case "numClausePenale": return is(c, "gestionMail") ? "5" : "4";
    case "libelleClausePenale": return c.variante === "exclusif" ? "Toute violation avérée de l'exclusivité (collaboration conclue sans l'Agence, contournement)" : `Toute violation avérée des obligations du Talent ayant causé un préjudice à l'Agence (${approches(c) ? "non-déclaration d'une collaboration manageable, " : ""}contournement)`;
    case "organeMediation": return c.mediationOrg === "mediateurInfluence" ? "(médiateur spécialisé en influence commerciale)" : "(CCI de Lyon)";
    default: return c[key] ?? "";
  }
}

const NOMBRES = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize"];

/** 1 → « un (1) jour », 7 → « sept (7) jours » (chiffres seuls au-delà de seize). */
export function joursEnLettres(n: number): string {
  const v = Number.isFinite(n) && n > 0 ? Math.round(n) : 1;
  const unit = v > 1 ? "jours" : "jour";
  return NOMBRES[v] ? `${NOMBRES[v]} (${v}) ${unit}` : `${v} ${unit}`;
}

/**
 * Espaces insécables dans les montants (typo FR) : "5 000 € HT" ne se coupe plus
 * en fin de ligne — milliers, avant €/%, et entre €/% et HT/TTC.
 */
export function nbspFr(text: string): string {
  return text
    .replace(/(\d)[ \u202f](?=\d{3}(?!\d))/g, "$1\u00a0")
    .replace(/(\d) (?=[€%])/g, "$1\u00a0")
    .replace(/([€%]) (?=(?:HT|TTC)\b)/g, "$1\u00a0");
}

function resolve(text: string, c: Record<string, string>): string {
  return nbspFr(text.replace(/\{(\w+)\}/g, (_, k) => ph(k, c)));
}

const libre = (c: Record<string, string>) => is(c, "resiliationLibre") || is(c, "art6Souple");

/** Conditions particulières telles que saisies (retours à la ligne gardés), bornées. */
export function conditionsText(c: Record<string, string>): string {
  return String(c.conditionsParticulieres ?? "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, CONDITIONS_MAX);
}

function includeOk(token: string | undefined, c: Record<string, string>): boolean {
  if (!token) return true;
  switch (token) {
    case "modeCommissionParOrigine": return c.modeCommission === "parOrigine";
    case "modeCommissionUniforme": return c.modeCommission === "uniforme";
    case "mandatEncaissementFalse": return !is(c, "mandatEncaissement");
    // Article 6 simplifié : il remplace les deux régimes de durée.
    case "modeDureeDeterminee": return c.modeDuree === "determinee" && !is(c, "art6Souple");
    case "modeDureeReconductible": return c.modeDuree === "reconductible" && !is(c, "art6Souple");
    // 10.1 : la résiliation libre (seule, ou avec l'article 6 simplifié) remplace la fin au terme / la résiliation amiable.
    case "finAuTerme": return c.modeDuree === "determinee" && !libre(c);
    case "finAmiable": return c.modeDuree === "reconductible" && !libre(c);
    case "resiliationLibre": return libre(c);
    case "conditionsParticulieres": return !!conditionsText(c);
    default: return is(c, token);
  }
}

export type BuiltContract = {
  title: string;
  subtitle: string;
  /** En-tête et pied du document : la fiche de l'agence (Contrats › Modèles), ou l'ancien en-tête. */
  entete: { nom: string; accroche: string };
  pied: string;
  /** `id` : celui de RC_ARTICLES (« +xxx » pour un article ajouté dans Contrats › Modèles). */
  articles: { id?: string; number: string; title: string; body: string }[];
  signatures: string;
  preambule: string;
};

/**
 * Le contrat est-il réglé « Contrat test » (mention dans le titre) ? Réglage par défaut de la
 * formule exclusive (contrat d'essai). Un contrat signé se réimprime tel que réglé, mention
 * comprise : la page Contrats prévient seulement avant de le marquer signé.
 */
export const estContratTest = (config: Record<string, string> | null | undefined) => !!config && is(config, "contratTest");

/** Clé du réglage qui garde la copie des modèles prise quand le contrat a été fait. */
export const RC_REGLAGES_KEY = "__reglages";

/** Signatures quand l'agence vient de la fiche (micro-entreprise). */
const SIGNATURES_FICHE =
  "Fait à {lieuSignature}, le {dateSignature}, en deux (2) exemplaires originaux.\n\nPour l'Agence\n{__signataire}\n\n_______________________\n\nPour le Talent\n{talentNom}\n\n_______________________\n(signature précédée de la mention manuscrite « Lu et approuvé »)";

/**
 * Les réglages communs qui s'appliquent : ceux passés (contrat en cours), sinon la copie gardée
 * dans le contrat, sinon aucun (ancien contrat : il se réimprime comme il a été signé).
 */
function reglagesDe(config: Record<string, string>, reglages?: ContractSettings | null): ContractSettings | null {
  if (reglages) return reglages;
  return config[RC_REGLAGES_KEY] ? lireReglages(config[RC_REGLAGES_KEY]) : null;
}

/** Assemble le contrat de représentation pour une configuration donnée (et les modèles de l'agence). */
export function buildRepresentation(config: Record<string, string>, reglages?: ContractSettings | null): BuiltContract {
  const variante = config.variante === "nonexclusif" ? "nonexclusif" : "exclusif";
  const v = RC_VARIANTS.find((x) => x.key === variante) ?? RC_VARIANTS[0];
  const R = reglagesDe(config, reglages);
  const ag = R ? agenceDe(R) : null;
  const c: Record<string, string> = ag
    ? { ...variablesAgence(ag), ...config, __agencyBlock: `L'AGENCE — ${agencePartie(ag)}\nCi-après « l'Agence ».`, __emailAgence: ag.emailPartenariats, __signataire: agenceSignataire(ag) }
    : config;
  // Texte d'un article : ajusté pour ce contrat (clé txt:<id>) > modèle de l'agence > texte d'origine.
  const texte = (id: string, origine: string) => (config[txtKey(id)] ?? "").trim() || texteModele(R, "repr", id) || origine;
  const titre = (id: string, origine: string) => (config[txtKey(`${id}#titre`)] ?? "").trim() || titreModele(R, "repr", id) || origine;

  const choisis = RC_ARTICLES.filter((a) => (a.variant === "both" || a.variant === variante) && includeOk(a.includeIf, c));
  const dernier = Math.max(0, ...choisis.filter((a) => a.id !== "conditions_particulieres").map((a) => Number(/^Article (\d+)/.exec(a.number)?.[1] ?? 0)));
  // Articles ajoutés à tous les contrats (Contrats › Modèles) : numérotés après le dernier, avant les conditions particulières.
  const ajouts = ajoutsDe(R, "repr").map((a, i) => ({ id: `+${a.id}`, number: `Article ${dernier + 1 + i}`, title: titre(`+${a.id}`, a.titre), body: resolve((config[txtKey(`+${a.id}`)] ?? "").trim() || a.texte, c) }));
  const articles: BuiltContract["articles"] = [];
  for (const a of choisis) {
    let number = a.number;
    if (a.id === "art_visibilite") number = variante === "exclusif" ? "Article 7 bis" : "Article 3 ter";
    // Texte libre : jamais passé par les {réglages} (une accolade saisie reste telle quelle).
    if (a.id === "conditions_particulieres") {
      articles.push(...ajouts);
      articles.push({ id: a.id, number: ajouts.length ? `Article ${dernier + 1 + ajouts.length}` : number, title: a.title, body: `${nbspFr(conditionsText(config))}\n\n${CONDITIONS_MENTION}` });
      continue;
    }
    articles.push({ id: a.id, number, title: titre(a.id, a.title), body: resolve(texte(a.id, a.body), c) });
  }
  if (!choisis.some((a) => a.id === "conditions_particulieres")) articles.push(...ajouts);

  const titleBits = [v.title];
  if (estContratTest(config)) titleBits.push("CONTRAT TEST");
  return {
    title: titleBits.join(" — "),
    subtitle: (config.titrePersonnalise || "").trim(),
    entete: ag ? { nom: ag.nomCommercial, accroche: ag.accroche } : { nom: RC_META.brandTitle, accroche: RC_META.brandSubtitle },
    pied: ag ? agencePied(ag) : RC_META.footer,
    articles,
    preambule: resolve(texte("preambule", RC_META.preambule), c),
    signatures: resolve(ag ? SIGNATURES_FICHE : RC_META.signatures, c),
  };
}

/** Texte brut (copie / .txt). */
export function representationText(config: Record<string, string>, reglages?: ContractSettings | null): string {
  const c = buildRepresentation(config, reglages);
  const lines = [c.entete.nom, c.entete.accroche, "", c.title];
  if (c.subtitle) lines.push(c.subtitle);
  lines.push("", "PRÉAMBULE", c.preambule, "");
  for (const a of c.articles) {
    lines.push([a.number, a.title].filter(Boolean).join(" — "));
    lines.push(a.body, "");
  }
  lines.push("SIGNATURES", c.signatures, "", c.pied);
  return lines.join("\n");
}

/** Réglages par défaut d'une variante (« exclusif » ou « nonexclusif ») : champs puis valeurs de la variante. */
export function rcDefaultConfig(variant: string): Record<string, string> {
  const base: Record<string, string> = {};
  for (const f of RC_FIELDS) base[f.key] = f.default;
  const v = RC_VARIANTS.find((x) => x.key === variant) ?? RC_VARIANTS[0];
  return { ...base, ...v.defaults };
}
