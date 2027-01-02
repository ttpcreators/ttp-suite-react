// FICHIER GÉNÉRÉ par `npm run alfred:contrats` depuis src/lib/alfredDocs.ts : ne pas le modifier à la main.
// Les moteurs de documents de l'app TTP Suite (contrats, rapport de fin de collab), pour qu'Alfred envoie exactement ce que l'app ferait.
// supabase/functions/_shared/contractSettings.ts
const CT_KINDS = [
	"marque",
	"ugc",
	"repr",
	"apporteur"
];
const AGENCE_CHAMPS = [
	{
		key: "nomCommercial",
		label: "Nom commercial",
		placeholder: "TTP Creators"
	},
	{
		key: "entrepreneur",
		label: "Nom de l'entrepreneur",
		placeholder: "Prénom Nom",
		help: "La micro-entreprise est une entreprise individuelle : c'est l'entrepreneur qui signe."
	},
	{
		key: "siret",
		label: "SIRET",
		keyboard: "numeric"
	},
	{
		key: "adresse",
		label: "Adresse",
		placeholder: "Numéro, rue, code postal, ville"
	},
	{
		key: "email",
		label: "Mail de contact",
		keyboard: "email"
	},
	{
		key: "emailPartenariats",
		label: "Mail des partenariats",
		keyboard: "email",
		help: "L'adresse que les talents affichent sur leurs profils (contrat de représentation)."
	},
	{
		key: "telephone",
		label: "Téléphone",
		keyboard: "tel"
	},
	{
		key: "site",
		label: "Site",
		placeholder: "ttpcreators.pro"
	},
	{
		key: "accroche",
		label: "Sous le nom, en tête des contrats",
		placeholder: "Talent management · Lyon et Genève"
	},
	{
		key: "villeSignature",
		label: "Ville de signature (« Fait à »)",
		placeholder: "Lyon"
	},
	{
		key: "villeTribunal",
		label: "Ville des tribunaux en cas de litige",
		placeholder: "Lyon"
	}
];
const AGENCE_DEFAUT = {
	nomCommercial: "TTP Creators",
	entrepreneur: "",
	siret: "",
	adresse: "",
	email: "",
	emailPartenariats: "partnerships@ttpcreators.pro",
	telephone: "",
	site: "ttpcreators.pro",
	accroche: "Talent management · Lyon et Genève",
	villeSignature: "Lyon",
	villeTribunal: "Lyon"
};
const A_COMPLETER = "[à compléter]";
const ou = (s, repli = A_COMPLETER) => s.trim() ? s.trim() : repli;
const TEXTE_MAX = 6e3;
/** Une valeur de l'historique : un texte, ou un article ajouté entier en JSON (titre + texte). */
const HISTO_MAX = 6184;
const str = (v, max) => typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, max) : "";
/** Réglages lus du blob (ou d'une copie gardée dans un contrat), nettoyés : jamais d'erreur. */
function lireReglages(raw) {
	let o = raw;
	if (typeof raw === "string") try {
		o = JSON.parse(raw);
	} catch {
		o = null;
	}
	const r = o && typeof o === "object" ? o : {};
	const agence = {};
	const ra = r.agence && typeof r.agence === "object" ? r.agence : {};
	for (const f of AGENCE_CHAMPS) {
		const v = str(ra[f.key], 300);
		if (v) agence[f.key] = v;
	}
	const textes = {};
	const ajouts = {};
	const rt = r.textes && typeof r.textes === "object" ? r.textes : {};
	const rj = r.ajouts && typeof r.ajouts === "object" ? r.ajouts : {};
	for (const k of CT_KINDS) {
		const t = rt[k] && typeof rt[k] === "object" ? rt[k] : {};
		const clean = {};
		for (const [id, v] of Object.entries(t)) {
			const val = str(v, id.endsWith("#titre") ? 120 : TEXTE_MAX);
			if (val && /^[\w-]{1,64}(#titre)?$/.test(id)) clean[id] = val;
		}
		if (Object.keys(clean).length) textes[k] = clean;
		const a = (Array.isArray(rj[k]) ? rj[k] : []).map((x) => x && typeof x === "object" ? x : {}).map((x) => ({
			id: str(x.id, 24),
			titre: str(x.titre, 120),
			texte: str(x.texte, TEXTE_MAX)
		})).filter((x) => x.id && x.titre && x.texte).slice(0, 12);
		if (a.length) ajouts[k] = a;
	}
	return {
		agence,
		textes,
		ajouts,
		historique: (Array.isArray(r.historique) ? r.historique : []).map((x) => x && typeof x === "object" ? x : {}).map((x) => ({
			id: str(x.id, 24),
			ts: Number(x.ts) || 0,
			par: str(x.par, 40) || "?",
			quoi: str(x.quoi, 100),
			avant: str(x.avant, HISTO_MAX),
			apres: str(x.apres, HISTO_MAX)
		})).filter((x) => x.id && x.quoi).slice(0, 80)
	};
}
/** La fiche complète : valeurs par défaut < repli (ex. Facturation › Informations émetteur) < réglages. */
function agenceDe(s, repli = {}) {
	const out = { ...AGENCE_DEFAUT };
	for (const f of AGENCE_CHAMPS) {
		const r = String(repli[f.key] ?? "").trim();
		const v = String(s?.agence?.[f.key] ?? "").trim();
		if (v) out[f.key] = v;
		else if (r) out[f.key] = r;
	}
	return out;
}
/** « Prénom Nom, entrepreneur individuel (EI) exerçant sous le nom commercial TTP Creators… » */
function agencePartie(a) {
	return `${ou(a.entrepreneur)}, entrepreneur individuel (EI) exerçant sous le nom commercial ${ou(a.nomCommercial, "TTP Creators")}, en micro-entreprise, immatriculé sous le numéro SIRET ${ou(a.siret)}, domicilié ${ou(a.adresse)}${a.email ? ` (${a.email})` : ""}. TVA non applicable, art. 293 B du CGI.`;
}
/** Sous « Pour l'Agence » : « Prénom Nom EI » puis le nom commercial. */
function agenceSignataire(a) {
	return [a.entrepreneur.trim() ? `${a.entrepreneur.trim()} EI` : "", ou(a.nomCommercial, "TTP Creators")].filter(Boolean).join("\n");
}
/** Pied de page : nom · adresse · e-mail · site. */
function agencePied(a) {
	return [
		a.nomCommercial,
		a.adresse,
		a.email,
		a.site
	].map((x) => x.trim()).filter(Boolean).join(" · ");
}
/** Variables qu'un texte d'article peut contenir, par type de contrat (le reste est remplacé par le moteur). */
const VARIABLES = {
	marque: [
		{
			cle: "marque",
			sens: "nom de la marque"
		},
		{
			cle: "createur",
			sens: "nom du créateur"
		},
		{
			cle: "montant",
			sens: "montant du contrat"
		},
		{
			cle: "livrables",
			sens: "livrables"
		},
		{
			cle: "duree",
			sens: "durée du contrat"
		},
		{
			cle: "duree_droits",
			sens: "durée de la cession de droits"
		},
		{
			cle: "territoire",
			sens: "territoire"
		},
		{
			cle: "commission",
			sens: "commission TTP en %"
		},
		{
			cle: "agence",
			sens: "nom commercial de l'agence"
		},
		{
			cle: "ville_tribunal",
			sens: "ville des tribunaux"
		},
		{
			cle: "ville_signature",
			sens: "ville de signature"
		}
	],
	ugc: [],
	repr: [
		{
			cle: "talentNom",
			sens: "nom du talent"
		},
		{
			cle: "dateDebut",
			sens: "date de début"
		},
		{
			cle: "dateFin",
			sens: "date de fin"
		},
		{
			cle: "dureeMois",
			sens: "durée en mois"
		},
		{
			cle: "commUniforme",
			sens: "commission (taux unique)"
		},
		{
			cle: "preavisJours",
			sens: "préavis en jours"
		},
		{
			cle: "emailAgence",
			sens: "e-mail des partenariats"
		},
		{
			cle: "agence",
			sens: "nom commercial de l'agence"
		},
		{
			cle: "ville_tribunal",
			sens: "ville des tribunaux"
		},
		{
			cle: "ville_signature",
			sens: "ville de signature"
		}
	],
	apporteur: [
		{
			cle: "apporteurNom",
			sens: "nom de l'apporteur"
		},
		{
			cle: "commission",
			sens: "commission (résumé)"
		},
		{
			cle: "dureeMois",
			sens: "durée en mois"
		},
		{
			cle: "suiteMois",
			sens: "mois couverts après la présentation"
		},
		{
			cle: "preavisJours",
			sens: "préavis en jours"
		},
		{
			cle: "agence",
			sens: "nom commercial de l'agence"
		},
		{
			cle: "ville_tribunal",
			sens: "ville des tribunaux"
		},
		{
			cle: "ville_signature",
			sens: "ville de signature"
		}
	]
};
VARIABLES.ugc = VARIABLES.marque.map((v) => v.cle === "marque" ? {
	cle: "marque",
	sens: "nom du client"
} : v);
/** Variables communes à tous les contrats, tirées de la fiche de l'agence. */
function variablesAgence(a) {
	return {
		agence: a.nomCommercial,
		ville_tribunal: a.villeTribunal,
		ville_signature: a.villeSignature,
		emailAgence: a.emailPartenariats
	};
}
/** Remplace {cle} par sa valeur quand on la connaît (les autres accolades restent telles quelles). */
function remplir(texte, vars) {
	return texte.replace(/\{(\w+)\}/g, (m, k) => {
		const v = vars[k];
		return v === void 0 || v === "" ? m : v;
	});
}
/** Texte de l'article réécrit pour tous les contrats de ce type, s'il y en a un. */
function texteModele(s, type, id) {
	return s?.textes?.[type]?.[id] || void 0;
}
function titreModele(s, type, id) {
	return s?.textes?.[type]?.[`${id}#titre`] || void 0;
}
function ajoutsDe(s, type) {
	return s?.ajouts?.[type] ?? [];
}
/** Clé d'un texte ajusté pour UN contrat, dans ses réglages (même convention partout). */
const txtKey = (id) => `txt:${id}`;
// supabase/functions/_shared/representation.ts
/**
* Générateur de CONTRAT DE REPRÉSENTATION (agence × créateur) — data-driven.
* Partagé par l'app (src/lib/representationContract.ts, qui ajoute la mise en page PDF)
* et le connecteur (preparer_contrat, lire_contrat). Logique pure, sans navigateur.
* Spec produite + revue juridique/complétude par un workflow multi-agents,
* calquée sur deux vrais contrats TTP AGENCY signés (exclusif « contrat test »
* & non-exclusif « gestion boîte mail »). Un seul moteur configurable couvre
* les deux variantes et tous les cas intermédiaires.
*/
const RC_META = {
	brandTitle: "TTP AGENCY",
	brandSubtitle: "Talent Management & Influence Commerciale",
	footer: "TTP AGENCY • 143 avenue Thiers, 69006 Lyon • marc@ttpcreators.pro • ttpcreators.pro",
	agencyBlock: "L'AGENCE — TTP AGENCY, société immatriculée au Registre du Commerce et des Sociétés de Lyon sous le numéro 921 151 726, dont le siège social est sis 143 avenue Thiers, 69006 Lyon, représentée par Marc Maher Bouraoui, co-fondateur, dûment habilité aux fins des présentes.\nContact : marc@ttpcreators.pro · 07 66 25 98 03 · ttpcreators.pro.\nCi-après « l'Agence ».",
	preambule: "Considérant que le Talent exerce une activité d'influenceur au sens de l'article 1er de la loi n°2023-451 du 9 juin 2023 visant à encadrer l'influence commerciale (modifiée par l'ordonnance n°2024-978 du 6 novembre 2024), et dans le respect des dispositions du Code de la consommation relatives aux pratiques commerciales (articles L.121-1 et suivants) ;\n\nConsidérant que l'Agence dispose d'un réseau professionnel, d'une expertise en négociation et gestion de campagnes, ainsi que des outils de monétisation optimale de l'activité du Talent ;\n\nIl a été convenu ce qui suit.",
	signatures: "Fait à {lieuSignature}, le {dateSignature}, en deux (2) exemplaires originaux.\n\nPour l'Agence\nTTP AGENCY\nMarc Maher Bouraoui, Co-fondateur\n\n_______________________\n\nPour le Talent\n{talentNom}\n\n_______________________\n(signature précédée de la mention manuscrite « Lu et approuvé »)",
	emailAgence: "partnerships@ttpcreators.pro"
};
const RC_FIELDS = [
	{
		key: "variante",
		label: "Type de représentation",
		type: "select",
		default: "exclusif",
		group: "Général",
		options: [{
			value: "exclusif",
			label: "Exclusif"
		}, {
			value: "nonexclusif",
			label: "Non exclusif"
		}],
		help: "Pilote la commission par défaut, l'exclusivité et le titre."
	},
	{
		key: "contratTest",
		label: "Mention « Contrat test » dans le titre",
		type: "bool",
		default: "true",
		group: "Général"
	},
	{
		key: "titrePersonnalise",
		label: "Sous-titre / mention personnalisée",
		type: "text",
		default: "",
		group: "Général"
	},
	{
		key: "lieuSignature",
		label: "Lieu de signature",
		type: "text",
		default: "Lyon",
		group: "Général"
	},
	{
		key: "dateSignature",
		label: "Date de signature",
		type: "date",
		default: "",
		group: "Général",
		help: "Vide : la date du jour où l'agence signe dans l'app."
	},
	{
		key: "talentNom",
		label: "Nom et prénom du Talent",
		type: "text",
		default: "",
		group: "Talent"
	},
	{
		key: "talentDateNaissance",
		label: "Date de naissance",
		type: "date",
		default: "",
		group: "Talent"
	},
	{
		key: "talentAdresse",
		label: "Adresse complète",
		type: "text",
		default: "",
		group: "Talent"
	},
	{
		key: "talentSiret",
		label: "SIRET / statut juridique",
		type: "text",
		default: "",
		group: "Talent"
	},
	{
		key: "talentMail",
		label: "Mail du Talent",
		type: "text",
		default: "",
		group: "Talent",
		help: "Le sien, pour lui écrire à propos du contrat."
	},
	{
		key: "talentPays",
		label: "Pays de résidence fiscale",
		type: "text",
		default: "",
		group: "Talent"
	},
	{
		key: "talentEmailPro",
		label: "Mail professionnel géré",
		type: "text",
		default: "",
		group: "Talent",
		help: "Requis si gestion de la boîte mail."
	},
	{
		key: "talentStatutTva",
		label: "Statut TVA du Talent",
		type: "select",
		default: "franchise",
		group: "Talent",
		options: [{
			value: "franchise",
			label: "Franchise en base (non assujetti)"
		}, {
			value: "assujetti",
			label: "Assujetti à la TVA"
		}]
	},
	{
		key: "modeDuree",
		label: "Régime de durée",
		type: "select",
		default: "determinee",
		group: "Durée",
		options: [{
			value: "determinee",
			label: "Durée déterminée (fin de plein droit)"
		}, {
			value: "reconductible",
			label: "Reconductible"
		}]
	},
	{
		key: "dureeMois",
		label: "Durée (mois)",
		type: "number",
		default: "2",
		group: "Durée"
	},
	{
		key: "dateDebut",
		label: "Date de début",
		type: "date",
		default: "",
		group: "Durée",
		help: "Si durée déterminée ; sinon = date de signature."
	},
	{
		key: "dateFin",
		label: "Date de fin (incluse)",
		type: "date",
		default: "",
		group: "Durée",
		help: "Auto = début + durée − 1 j si laissé vide."
	},
	{
		key: "taciteReconduction",
		label: "Tacite reconduction",
		type: "bool",
		default: "false",
		group: "Durée"
	},
	{
		key: "periodeReconductionMois",
		label: "Période de reconduction (mois)",
		type: "number",
		default: "4",
		group: "Durée"
	},
	{
		key: "preavisJours",
		label: "Préavis de dénonciation (jours)",
		type: "number",
		default: "30",
		group: "Durée"
	},
	{
		key: "essaiActif",
		label: "Période d'essai réciproque",
		type: "bool",
		default: "true",
		group: "Durée"
	},
	{
		key: "essaiJours",
		label: "Durée période d'essai (jours)",
		type: "number",
		default: "15",
		group: "Durée"
	},
	{
		key: "essaiParEmail",
		label: "Résiliation d'essai par mail admise",
		type: "bool",
		default: "false",
		group: "Durée"
	},
	{
		key: "resiliationLibre",
		label: "Résiliation libre à tout moment (mail ou message)",
		type: "bool",
		default: "false",
		group: "Durée",
		help: "Remplace l'article 10.1."
	},
	{
		key: "resiliationLibreJours",
		label: "Préavis de résiliation libre (jours)",
		type: "number",
		default: "1",
		group: "Durée"
	},
	{
		key: "art6Souple",
		label: "Article 6 simplifié : fin à tout moment par mail",
		type: "bool",
		default: "false",
		group: "Durée",
		help: "Durée indéterminée, résiliation libre par mail avec le préavis de dénonciation ci-dessus (30 jours par défaut), sans recommandé ni périodes de reconduction. Remplace aussi l'article 10.1."
	},
	{
		key: "modeCommission",
		label: "Barème de commission",
		type: "select",
		default: "parOrigine",
		group: "Commission",
		options: [{
			value: "parOrigine",
			label: "Par origine du deal (apporté / initié)"
		}, {
			value: "uniforme",
			label: "Taux uniforme"
		}]
	},
	{
		key: "regimeFiscalComm",
		label: "Base de la commission",
		type: "select",
		default: "HT",
		group: "Commission",
		options: [{
			value: "HT",
			label: "Hors taxes (HT)"
		}, {
			value: "TTC",
			label: "Toutes taxes comprises (TTC)"
		}]
	},
	{
		key: "commApportee",
		label: "Taux — deal apporté & géré Agence (%)",
		type: "number",
		default: "30",
		group: "Commission",
		help: "Mode par origine."
	},
	{
		key: "commInitiee",
		label: "Taux — deal initié Talent, géré Agence (%)",
		type: "number",
		default: "15",
		group: "Commission",
		help: "Mode par origine."
	},
	{
		key: "commUniforme",
		label: "Taux uniforme (%)",
		type: "number",
		default: "25",
		group: "Commission",
		help: "Mode uniforme."
	},
	{
		key: "commAutonome",
		label: "Taux — collaborations autonomes (%)",
		type: "number",
		default: "0",
		group: "Commission"
	},
	{
		key: "seuil",
		label: "Seuil de commission (€, avantages inclus)",
		type: "number",
		default: "100",
		group: "Commission"
	},
	{
		key: "avantagesNatureInclus",
		label: "Commission sur les avantages en nature et les collabs en cadeaux seuls (art. 4.1 et 4.4)",
		type: "bool",
		default: "true",
		group: "Commission",
		help: "Désactivé : commission sur le numéraire seulement, aucune commission sur une collab payée uniquement en produits."
	},
	{
		key: "giftingSeuilStrict",
		label: "Avantages comptés si gifting 100 % ET > seuil",
		type: "bool",
		default: "false",
		group: "Commission"
	},
	{
		key: "mandatEncaissement",
		label: "Mandat d'encaissement (l'Agence encaisse et reverse le net)",
		type: "bool",
		default: "true",
		group: "Encaissement"
	},
	{
		key: "reversJours",
		label: "Reversement du net (jours ouvrés)",
		type: "number",
		default: "7",
		group: "Encaissement"
	},
	{
		key: "contestationVirementJours",
		label: "Justificatif de non-réception (jours ouvrés)",
		type: "number",
		default: "5",
		group: "Encaissement"
	},
	{
		key: "gestionMail",
		label: "Gestion de la boîte mail professionnelle",
		type: "bool",
		default: "false",
		group: "Boîte mail"
	},
	{
		key: "mailChangementAccesHeures",
		label: "Info changement d'accès (heures)",
		type: "number",
		default: "24",
		group: "Boîte mail"
	},
	{
		key: "mailRevocationHeures",
		label: "Cessation de consultation après fin (heures)",
		type: "number",
		default: "24",
		group: "Boîte mail"
	},
	{
		key: "visibiliteEmail",
		label: "Afficher partnerships@ttpcreators.pro sur les profils",
		type: "bool",
		default: "true",
		group: "Options"
	},
	{
		key: "visibiliteMiseEnDemeureJours",
		label: "Mise en demeure visibilité (jours ouvrés)",
		type: "number",
		default: "7",
		group: "Options"
	},
	{
		key: "reportingMensuel",
		label: "Reporting mensuel",
		type: "bool",
		default: "true",
		group: "Options"
	},
	{
		key: "exclusivite",
		label: "Clause d'exclusivité active",
		type: "bool",
		default: "true",
		group: "Options"
	},
	{
		key: "collabAutonomeRegime",
		label: "Collaborations initiées par le Talent (Art. 7)",
		type: "select",
		default: "viaAgence",
		group: "Options",
		options: [
			{
				value: "viaAgence",
				label: "Doivent passer par l'Agence"
			},
			{
				value: "informer",
				label: "Gérées par le Talent, mais information de l'Agence"
			},
			{
				value: "libre",
				label: "Gérées librement par le Talent, sans obligation d'informer"
			}
		],
		help: "Si le Talent démarche lui-même une marque / relance un ancien client : doit-il informer l'Agence, ou peut-il gérer entièrement de son côté ?"
	},
	{
		key: "declarationApproches",
		label: "Déclaration des approches de marques à l'Agence (art. 7)",
		type: "bool",
		default: "true",
		group: "Options",
		help: "Désactivé : le Talent n'a pas à signaler les marques qui le contactent directement, ni les collaborations qu'il gère seul."
	},
	{
		key: "charteEthique",
		label: "Charte éthique TTP / ARPP",
		type: "bool",
		default: "true",
		group: "Options"
	},
	{
		key: "clausePenaleActive",
		label: "Clause pénale (pénalité de l'article 10)",
		type: "bool",
		default: "true",
		group: "Juridique"
	},
	{
		key: "clausePenaleMois",
		label: "Clause pénale (mois de commission moyenne)",
		type: "number",
		default: "2",
		group: "Juridique"
	},
	{
		key: "retardPaiementJours",
		label: "Retard de paiement = faute grave (jours)",
		type: "number",
		default: "30",
		group: "Juridique"
	},
	{
		key: "imageApresTermeMois",
		label: "Droit à l'image après le terme (mois)",
		type: "number",
		default: "12",
		group: "Juridique",
		help: "0 = durée du contrat uniquement."
	},
	{
		key: "confidentialiteApresAns",
		label: "Confidentialité après le terme (années)",
		type: "number",
		default: "3",
		group: "Juridique"
	},
	{
		key: "approcheDirecteHeures",
		label: "Info d'une approche directe (heures)",
		type: "number",
		default: "48",
		group: "Juridique"
	},
	{
		key: "mediationOrg",
		label: "Organe de médiation",
		type: "select",
		default: "cciLyon",
		group: "Juridique",
		options: [{
			value: "cciLyon",
			label: "CCI de Lyon"
		}, {
			value: "mediateurInfluence",
			label: "Médiateur spécialisé influence"
		}]
	},
	{
		key: "mediationDelaiJours",
		label: "Délai de médiation (jours)",
		type: "number",
		default: "30",
		group: "Juridique"
	},
	{
		key: "tribunal",
		label: "Tribunal compétent",
		type: "text",
		default: "Tribunal Judiciaire de Lyon",
		group: "Juridique"
	},
	{
		key: "clauseL44110",
		label: "Réf. art. L.441-10 (marque défaillante, hors mandat)",
		type: "bool",
		default: "false",
		group: "Juridique",
		help: "Intérêts + indemnité réclamés à la marque débitrice."
	},
	{
		key: "clauseRGPD",
		label: "Mention RGPD (données de la boîte mail)",
		type: "bool",
		default: "true",
		group: "Juridique"
	},
	{
		key: "conditionsParticulieres",
		label: "Conditions particulières (texte libre)",
		type: "textarea",
		default: "",
		group: "Conditions particulières",
		help: "Imprimé dans un encadré en fin de contrat, avec la mention qu'il prévaut sur toute stipulation contraire."
	}
];
const CONDITIONS_MENTION = "Les présentes conditions particulières prévalent sur toute stipulation contraire du contrat.";
const CONDITIONS_MAX$1 = 6e3;
const RC_VARIANTS = [{
	key: "exclusif",
	label: "Exclusif — Contrat test (durée déterminée)",
	title: "CONTRAT DE REPRÉSENTATION — TALENT MANAGEMENT — EXCLUSIF",
	commissionSummary: "30 % HT si apporté & géré par l'Agence ; 15 % HT si initié par le Talent et géré par l'Agence ; 0 % pour les collaborations autonomes. Aucune commission < 100 €.",
	defaults: {
		variante: "exclusif",
		contratTest: "true",
		modeDuree: "determinee",
		dureeMois: "2",
		taciteReconduction: "false",
		preavisJours: "0",
		essaiActif: "true",
		essaiJours: "15",
		essaiParEmail: "false",
		mandatEncaissement: "true",
		reversJours: "7",
		contestationVirementJours: "5",
		gestionMail: "false",
		visibiliteEmail: "true",
		visibiliteMiseEnDemeureJours: "7",
		reportingMensuel: "true",
		modeCommission: "parOrigine",
		regimeFiscalComm: "HT",
		commApportee: "30",
		commInitiee: "15",
		commAutonome: "0",
		seuil: "100",
		avantagesNatureInclus: "true",
		giftingSeuilStrict: "false",
		exclusivite: "true",
		collabAutonomeRegime: "viaAgence",
		clausePenaleActive: "true",
		clausePenaleMois: "2",
		retardPaiementJours: "30",
		imageApresTermeMois: "12",
		confidentialiteApresAns: "3",
		approcheDirecteHeures: "48",
		charteEthique: "true",
		mediationOrg: "cciLyon",
		mediationDelaiJours: "30",
		talentStatutTva: "franchise"
	}
}, {
	key: "nonexclusif",
	label: "Non exclusif — Gestion boîte mail",
	title: "CONTRAT DE REPRÉSENTATION — TALENT MANAGEMENT — NON EXCLUSIF",
	commissionSummary: "20 % TTC pour les deals apportés ou gérés par l'Agence ; 0 % pour les collaborations gérées intégralement par le Talent. Aucune commission < 100 €.",
	defaults: {
		variante: "nonexclusif",
		contratTest: "false",
		modeDuree: "reconductible",
		dureeMois: "4",
		taciteReconduction: "true",
		periodeReconductionMois: "4",
		preavisJours: "30",
		essaiActif: "true",
		essaiJours: "30",
		essaiParEmail: "true",
		mandatEncaissement: "true",
		reversJours: "7",
		contestationVirementJours: "5",
		gestionMail: "true",
		mailChangementAccesHeures: "24",
		mailRevocationHeures: "24",
		visibiliteEmail: "true",
		visibiliteMiseEnDemeureJours: "7",
		reportingMensuel: "true",
		modeCommission: "uniforme",
		regimeFiscalComm: "TTC",
		commUniforme: "25",
		commAutonome: "0",
		seuil: "100",
		avantagesNatureInclus: "true",
		giftingSeuilStrict: "true",
		exclusivite: "false",
		collabAutonomeRegime: "informer",
		clausePenaleActive: "true",
		clausePenaleMois: "3",
		retardPaiementJours: "30",
		imageApresTermeMois: "0",
		confidentialiteApresAns: "3",
		approcheDirecteHeures: "48",
		charteEthique: "true",
		mediationOrg: "cciLyon",
		mediationDelaiJours: "30",
		talentStatutTva: "franchise"
	}
}];
const RC_ARTICLES = [
	{
		id: "parties",
		number: "",
		title: "Entre les soussignés",
		variant: "both",
		body: "ENTRE LES SOUSSIGNÉS :\n\n{agencyBlock}\n\nET\n\nLE TALENT — {talentNom}, né(e) le {talentDateNaissance}, demeurant {talentAdresse}, exerçant sous le SIRET / statut : {talentSiret}{talentContact}.\nCi-après « le Talent ».\n\nEnsemble « les Parties »."
	},
	{
		id: "art1_objet_exclusif",
		number: "Article 1",
		title: "Objet du contrat",
		variant: "exclusif",
		body: "Le Talent confie à l'Agence, qui l'accepte, un mandat de représentation de manière EXCLUSIVE aux fins de :\n• représenter le Talent auprès de toutes marques, annonceurs et tiers, pour toute collaboration commerciale ;\n{puceBoiteMail}• négocier et sécuriser les contrats (volets financier, juridique, logistique) ;\n• gérer les encaissements et paiements au nom et pour le compte du Talent (mandat d'encaissement) ;\n• accompagner le développement stratégique du Talent (conseil éditorial, positionnement, diversification).\n\nCaractère exclusif — Pendant toute la durée du présent contrat, le Talent s'interdit de conclure, directement ou par l'intermédiaire d'un tiers, toute collaboration commerciale sans intervention préalable de l'Agence, sous réserve des exceptions prévues à l'article 4."
	},
	{
		id: "art1_objet_nonexclusif",
		number: "Article 1",
		title: "Objet du contrat",
		variant: "nonexclusif",
		body: "Le Talent confie à l'Agence, qui l'accepte, un mandat de représentation à caractère NON EXCLUSIF aux fins de :\n• représenter le Talent pour les collaborations apportées ou gérées par l'Agence ;\n{puceBoiteMail}• négocier et sécuriser les contrats (volets financier, juridique, logistique) ;\n• gérer les encaissements et paiements dans le cadre des deals où l'Agence est impliquée (mandat d'encaissement) ;\n• accompagner le développement stratégique du Talent (conseil éditorial, positionnement, diversification).\n\nCaractère non exclusif — Le Talent conserve la liberté de conclure directement des collaborations sans passer par l'Agence, sans obligation de tout confier à cette dernière."
	},
	{
		id: "art2_champ_exclusif",
		number: "Article 2",
		title: "Champ d'application",
		variant: "exclusif",
		body: "Le présent contrat couvre l'ensemble des activités monétisables du Talent : publications, stories, Reels, contenus TikTok ; contenus UGC ; événements, shootings, activations ; lancements de produits ou projets gérés par l'Agence ; et toute rémunération, en numéraire ou en avantages en nature, d'une valeur supérieure ou égale à {seuil} €.\nL'exclusivité s'applique à toutes les plateformes, présentes ou futures (Instagram, TikTok, YouTube et autres)."
	},
	{
		id: "art2_champ_nonexclusif",
		number: "Article 2",
		title: "Champ d'application",
		variant: "nonexclusif",
		body: "Le présent contrat couvre les activités monétisables pour lesquelles le Talent fait appel à l'Agence : partenariats sponsorisés, contenus UGC, événements, rémunérations diverses{mentionBoiteMailChamp}.\nLe Talent n'a aucune obligation de tout confier à l'Agence."
	},
	{
		id: "art3_missions",
		number: "Article 3",
		title: "Missions de l'Agence",
		variant: "both",
		body: "L'Agence s'engage à :\n• prospecter et identifier des opportunités de collaboration ;\n• négocier les meilleures conditions (tarifs, droits, durées d'exploitation, exclusivités) ;\n• rédiger et sécuriser les contrats ;\n• gérer la logistique (briefs, validations, relances, reporting marques) ;\n• encaisser et reverser au Talent le montant NET, dans les {reversJours} jours ouvrés suivant la réception effective des fonds."
	},
	{
		id: "art3_mail_missions",
		number: "Article 3",
		title: "Missions de l'Agence — gestion de la boîte mail",
		variant: "both",
		includeIf: "gestionMail",
		body: "Au titre de la gestion complète de la boîte mail professionnelle du Talent, l'Agence assure : la consultation chaque jour ouvré, la qualification des demandes, la réponse aux sollicitations commerciales, le transfert immédiat des emails non commerciaux ou personnels, et l'archivage CRM."
	},
	{
		id: "art3_reporting",
		number: "Article 3",
		title: "Missions de l'Agence — reporting",
		variant: "both",
		includeIf: "reportingMensuel",
		body: "L'Agence établit un reporting mensuel synthétique (deals en cours, chiffre d'affaires généré, performances), incluant le cas échéant l'activité de la boîte mail professionnelle lorsque celle-ci est gérée par l'Agence."
	},
	{
		id: "art3bis_acces_mail",
		number: "Article 3 bis",
		title: "Accès à la boîte mail professionnelle",
		variant: "both",
		includeIf: "gestionMail",
		body: "3 bis.1 — Le Talent transmet à l'Agence les accès nécessaires (identifiants ou accès délégué de type Google Workspace) à la boîte mail {talentEmailPro}. Le Talent s'interdit de répondre directement aux emails professionnels à caractère commercial sans en informer l'Agence, et informe l'Agence de tout changement de mot de passe ou d'accès dans un délai de {mailChangementAccesHeures} heures.\n\n3 bis.2 — L'Agence s'engage à n'utiliser les accès à aucune fin étrangère à l'exécution du présent contrat, à une confidentialité stricte, et à ne prendre aucun engagement financier au nom du Talent sans son accord exprès.\n\n3 bis.3 — Les accès sont strictement limités à la durée du contrat. En cas de résiliation, les accès sont révoqués immédiatement et l'Agence cesse toute consultation dans un délai de {mailRevocationHeures} heures suivant la fin du préavis. Le traitement des données personnelles contenues dans la boîte mail s'effectue dans le respect du Règlement (UE) 2016/679 (RGPD)."
	},
	{
		id: "art_visibilite",
		number: "Article 7 bis",
		title: "Visibilité de l'Agence",
		variant: "both",
		includeIf: "visibiliteEmail",
		body: "Le Talent s'engage à afficher de manière visible l'adresse {emailAgence} sur l'ensemble de ses comptes et profils publics actifs (section Contact / Bio / Description ; bouton d'action « E-mail » sur Instagram, lien en bio TikTok, ou toute autre modalité claire), et ce pendant toute la durée du contrat.\nLe non-respect de cette obligation, après mise en demeure restée sans effet pendant {visibiliteMiseEnDemeureJours} jours ouvrés, constitue un manquement au sens de l'article relatif à la résiliation pour faute grave."
	},
	{
		id: "art4_remuneration_parOrigine",
		number: "Article 4",
		title: "Rémunération de l'Agence",
		variant: "both",
		includeIf: "modeCommissionParOrigine",
		body: "4.1 Principe — La commission de l'Agence est déterminée selon l'origine du deal et calculée sur {assietteCommission}. Elle s'entend {regimeFiscalComm}.\nSeuil — Aucune commission n'est due si la rémunération brute est inférieure à {seuil} €{seuilAvantages} ; les taux s'appliquent à compter de {seuil} €.\n\n4.2 Barème —\n• Deal apporté ET géré par l'Agence : {commApportee} % {regimeFiscalComm}.\n• Deal initié par le Talent, géré par l'Agence : {commInitiee} % {regimeFiscalComm}.\n• Collaboration autonome (article 4.3) : {commAutonome} %.\n\nCes conditions particulières, individuellement négociées, dérogent le cas échéant aux conditions générales.\n\n{art43}\n\n{art44}"
	},
	{
		id: "art4_remuneration_uniforme",
		number: "Article 4",
		title: "Rémunération de l'Agence",
		variant: "both",
		includeIf: "modeCommissionUniforme",
		body: "4.1 Principe — La commission de l'Agence est calculée sur {assietteCommission} et s'élève à {commUniforme} % {regimeFiscalComm}.\nSeuil — Aucune commission n'est due si la rémunération brute est inférieure à {seuil} €{seuilAvantages} ; les taux s'appliquent à compter de {seuil} €.\n\n4.2 Barème —\n• Deal apporté par l'Agence, géré par l'Agence : {commUniforme} % {regimeFiscalComm}.\n• Deal apporté par le Talent, géré / négocié par l'Agence à sa demande : {commUniforme} % {regimeFiscalComm}.\n• Deal apporté ET géré intégralement par le Talent : {commAutonome} %{mentionInformeAgence}.\n\nLes conditions particulières, individuellement négociées, dérogent le cas échéant aux conditions générales.\n\n4.3 Régime fiscal de la commission — La commission s'entend {regimeFiscalComm}. Lorsqu'elle s'entend TTC, le prélèvement s'opère net du taux applicable quelle que soit la situation fiscale du Talent.{mentionFranchiseTva}\n\n{art44}"
	},
	{
		id: "art5_mandat_encaissement",
		number: "Article 5",
		title: "Mandat d'encaissement",
		variant: "both",
		includeIf: "mandatEncaissement",
		body: "5.1 Le Talent donne mandat à l'Agence pour recevoir les rémunérations directement auprès des marques, en vérifier la conformité (montant, délais, conditions), et lui reverser le montant net dans les {reversJours} jours ouvrés suivant l'encaissement effectif, déduction faite de la commission. Une quittance et un relevé détaillé accompagnent chaque virement.\n\n5.2 Impayés — La responsabilité de tout impayé incombe exclusivement à la marque. L'Agence n'est pas garante des sommes dues et se limite à une diligence de recouvrement. Si le Talent conteste un virement, il fournit un justificatif bancaire de non-réception dans un délai de {contestationVirementJours} jours ouvrés."
	},
	{
		id: "art5_facturation_directe",
		number: "Article 5",
		title: "Modalités de paiement",
		variant: "both",
		includeIf: "mandatEncaissementFalse",
		body: "L'Agence ne procède à aucun encaissement pour le compte du Talent. Le Talent perçoit directement les rémunérations des marques et règle à l'Agence sa commission sur facture, à réception des fonds. En cas de défaillance de la marque, l'Agence assure une diligence de recouvrement ; la responsabilité de l'impayé incombe à la marque, l'Agence n'en étant pas garante.{clauseL44110Marque}"
	},
	{
		id: "art6_duree_determinee",
		number: "Article 6",
		title: "Durée et terme",
		variant: "both",
		includeIf: "modeDureeDeterminee",
		body: "6.1 Le présent contrat est conclu pour une durée DÉTERMINÉE de {dureeMois} mois, du {dateDebut} au {dateFin} inclus. Il ne fait l'objet d'AUCUNE tacite reconduction et prend fin de plein droit à son terme. Toute poursuite de la relation nécessite la conclusion d'un nouveau contrat.\n\n6.2 Période d'essai — Les Parties conviennent d'une période d'essai réciproque correspondant aux {essaiJours} premiers jours du contrat, durant laquelle chaque Partie peut résilier sans motif, par lettre recommandée avec accusé de réception, avec effet immédiat.{mentionEssaiEmail}"
	},
	{
		id: "art6_duree_reconductible",
		number: "Article 6",
		title: "Durée et renouvellement",
		variant: "both",
		includeIf: "modeDureeReconductible",
		body: "6.1 Le présent contrat est conclu pour une durée initiale de {dureeMois} mois à compter de la signature. Il est TACITEMENT reconductible par périodes successives de {periodeReconductionMois} mois, sauf dénonciation par lettre recommandée avec accusé de réception moyennant un préavis de {preavisJours} jours.\n\n6.2 Période d'essai — Les Parties conviennent d'une période d'essai réciproque correspondant aux {essaiJours} premiers jours du contrat, durant laquelle chaque Partie peut résilier sans motif, par lettre recommandée avec accusé de réception, avec effet immédiat.{mentionEssaiEmail}"
	},
	{
		id: "art6_souple",
		number: "Article 6",
		title: "Durée et fin du contrat",
		variant: "both",
		includeIf: "art6Souple",
		body: "6.1 Le présent contrat prend effet le {dateDebut} pour une durée indéterminée, sans période de reconduction. Chaque Partie peut y mettre fin à tout moment, sans motif, par simple e-mail, moyennant un préavis de {preavisSouple}, dans les conditions de l'article 10.1.{essaiSouple}"
	},
	{
		id: "art7_obligations",
		number: "Article 7",
		title: "Obligations du Talent",
		variant: "both",
		body: "Le Talent s'engage à :\n• fournir mensuellement ses insights analytics (plateformes, données démographiques, performances) ;\n• respecter les briefs, livrables et échéances convenus ;\n{puceApproches}• respecter la charte éthique TTP (aucun contenu illégal, haineux, discriminatoire ou contraire aux recommandations de l'ARPP) ;\n• assumer la responsabilité de ses contenus et indemniser l'Agence en cas de litige lié à ceux-ci.\n\n{art7Collab}"
	},
	{
		id: "art7_obligations_mail",
		number: "Article 7",
		title: "Obligations du Talent — accès mail",
		variant: "both",
		includeIf: "gestionMail",
		body: "Le Talent s'engage en outre à maintenir les accès à la boîte mail professionnelle actifs pendant toute la durée du contrat."
	},
	{
		id: "art8_pi_image",
		number: "Article 8",
		title: "Propriété intellectuelle et droit à l'image",
		variant: "both",
		body: "8.1 Le Talent conserve la pleine propriété de ses contenus. Les droits d'exploitation consentis aux marques sont négociés au cas par cas.\n\n8.2 Le Talent accorde à l'Agence un droit NON exclusif, gratuit et mondial d'utiliser son image, son nom et ses identifiants dans ses communications commerciales (portfolio, site, pitchs), {dureeDroitImage}."
	},
	{
		id: "art9_confidentialite",
		number: "Article 9",
		title: "Confidentialité",
		variant: "both",
		body: "Les Parties sont tenues à une obligation de confidentialité absolue portant sur les conditions financières, les stratégies internes et les informations relatives aux marques, prospects et partenaires{mentionContenuMail}. Cette obligation s'applique pendant toute la durée du contrat et pendant {confidentialiteApresAns} ans après son terme.{mentionRgpdConfid}"
	},
	{
		id: "art10_fin_terme",
		number: "Article 10",
		title: "Fin et résiliation",
		variant: "both",
		includeIf: "finAuTerme",
		body: "10.1 Le contrat prend fin de plein droit à son terme, le {dateFin}, sans qu'aucune formalité ne soit requise."
	},
	{
		id: "art10_fin_amiable",
		number: "Article 10",
		title: "Fin et résiliation",
		variant: "both",
		includeIf: "finAmiable",
		body: "10.1 Après la période d'essai, chaque Partie peut résilier à l'amiable, sans motif, par lettre recommandée avec accusé de réception, moyennant un préavis de {preavisJours} jours."
	},
	{
		id: "art10_resiliation_libre",
		number: "Article 10",
		title: "Fin et résiliation",
		variant: "both",
		includeIf: "resiliationLibre",
		body: "10.1 Résiliation libre — Chaque Partie peut résilier le présent contrat à tout moment, sans motif, par simple notification écrite (e-mail ou message), moyennant un préavis de {preavisResiliationLibre}. La résiliation prend effet {effetResiliationLibre}. Les deals signés avant cette date restent gérés par l'Agence jusqu'à leur terme, conformément à l'article 10.3, et la commission correspondante reste due."
	},
	{
		id: "art10_faute_grave",
		number: "Article 10",
		title: "Fin et résiliation — faute grave",
		variant: "both",
		body: "10.2 Résiliation anticipée pour faute grave — En cas de manquement grave (retard de paiement supérieur à {retardPaiementJours} jours, atteinte à l'image, violation de la confidentialité{mentionExclusiviteFaute}{mentionMailFaute}), la Partie lésée peut résilier par lettre recommandée avec accusé de réception motivée, avec effet immédiat.\n\n10.3 Deals en cours — L'Agence continue de gérer les deals en cours{mentionJusquauTerme} ; la commission correspondante reste due."
	},
	{
		id: "art10_revocation_mail",
		number: "Article 10",
		title: "Fin et résiliation — révocation des accès mail",
		variant: "both",
		includeIf: "gestionMail",
		body: "10.4 Révocation des accès — Les accès à la boîte mail sont révoqués à la date d'effet de la fin du contrat ; l'Agence cesse toute consultation dans un délai de {mailRevocationHeures} heures."
	},
	{
		id: "art10_clause_penale",
		number: "Article 10",
		title: "Fin et résiliation — clause pénale",
		variant: "both",
		includeIf: "clausePenaleActive",
		body: "10.{numClausePenale} Clause pénale — {libelleClausePenale} ouvre droit, au profit de l'Agence, à des dommages-intérêts forfaitaires égaux à {clausePenaleMois} mois de commission moyenne, sans préjudice de tout autre recours."
	},
	{
		id: "art11_responsabilite",
		number: "Article 11",
		title: "Responsabilité",
		variant: "both",
		body: "11.1 L'Agence est responsable de la bonne exécution de son mandat. Elle n'est pas responsable des contenus du Talent ni des impayés dès lors qu'elle a accompli les démarches de diligence et de recouvrement.\n\n11.2 Le Talent est seul responsable de ses contenus (respect de la loi, des recommandations de l'ARPP et des droits des tiers) et indemnise l'Agence de tout préjudice en résultant."
	},
	{
		id: "art11_responsabilite_mail",
		number: "Article 11",
		title: "Responsabilité — gestion de la boîte mail",
		variant: "both",
		includeIf: "gestionMail",
		body: "11.3 Gestion de la boîte mail — L'Agence agit avec diligence et loyauté. Elle n'est pas responsable d'un email manqué en cas d'indisponibilité technique ou de force majeure."
	},
	{
		id: "art12_litiges",
		number: "Article 12",
		title: "Litiges et loi applicable",
		variant: "both",
		body: "Le présent contrat est régi par le droit français. En cas de différend, les Parties s'engagent à rechercher une solution amiable préalable, au besoin par la médiation {organeMediation}. À défaut d'accord dans un délai de {mediationDelaiJours} jours, le {tribunal} sera seul compétent."
	},
	{
		id: "conditions_particulieres",
		number: "Article 13",
		title: "Conditions particulières",
		variant: "both",
		includeIf: "conditionsParticulieres",
		body: ""
	}
];
const MONTHS = [
	"janvier",
	"février",
	"mars",
	"avril",
	"mai",
	"juin",
	"juillet",
	"août",
	"septembre",
	"octobre",
	"novembre",
	"décembre"
];
function frLong(iso) {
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
function addMonthsMinusDay(iso, months) {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso ?? "").trim());
	if (!m) return "";
	const y = Number(m[1]);
	const mo = Number(m[2]) - 1 + (Number(months) || 0);
	const day = Number(m[3]);
	const lastDay = new Date(y, mo + 1, 0).getDate();
	const d = day > lastDay ? new Date(y, mo, lastDay) : new Date(y, mo, day - 1);
	const p = (n) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const is = (c, k) => c[k] === "true";
/**
* La date de fin saisie contredit-elle le début ou la durée ? Un contrat rangé disait « du 3 août au 3 août » :
* date touchée par erreur, ou gardée d'un ancien contrat qu'on rouvre pour le renouveler. `bloque` : la fin
* tombe le jour du début ou avant, le contrat ne se fait pas. Sinon un rappel, la date saisie reste.
*/
function finIncoherente(c) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(c.dateFin ?? "") || (c.modeDuree || "determinee") !== "determinee" || is(c, "art6Souple")) return null;
	const debut = c.dateDebut || c.dateSignature || "";
	const attendue = addMonthsMinusDay(debut, Number(c.dureeMois || "0"));
	if (!attendue || c.dateFin === attendue) return null;
	const juste = attendue > debut ? `Avec ${c.dureeMois} mois, la fin est le ${frLong(attendue)}` : "";
	if (c.dateFin <= debut) return {
		bloque: true,
		texte: `Le contrat finirait ${c.dateFin === debut ? "le jour où il commence" : "avant de commencer"}.${juste && ` ${juste}.`}`
	};
	return juste ? {
		bloque: false,
		texte: `${juste}, pas le ${frLong(c.dateFin)}.`
	} : null;
}
/** Réglages absents (anciens contrats) : comme avant, la clause est là. */
const approches = (c) => c.declarationApproches !== "false";
const avantages = (c) => c.avantagesNatureInclus !== "false";
/** Préavis de la résiliation libre : celui de l'article 6 simplifié (30 j par défaut), sinon le sien. */
function preavisLibre(c) {
	const n = is(c, "art6Souple") ? Number(c.preavisJours || "30") || 30 : Number(c.resiliationLibreJours || "1");
	return Number.isFinite(n) && n > 0 ? Math.round(n) : 1;
}
/** Valeur d'un placeholder (config / champ créateur / figé / calculé). */
function ph(key, c) {
	switch (key) {
		case "agencyBlock": return c.__agencyBlock || RC_META.agencyBlock;
		case "emailAgence": return c.__emailAgence || RC_META.emailAgence;
		case "talentNom": return c.talentNom || "……………";
		case "talentAdresse": return c.talentAdresse?.trim() || "……………";
		case "talentSiret": return c.talentSiret?.trim() || "……………";
		case "talentContact": return [["mail", c.talentMail], ["résidence fiscale", c.talentPays]].map(([l, v]) => v?.trim() ? `, ${l} : ${v.trim()}` : "").join("");
		case "talentDateNaissance": return frLong(c.talentDateNaissance);
		case "dateSignature": return frLong(c.dateSignature);
		case "dateDebut": return frLong(c.dateDebut || c.dateSignature);
		case "dateFin":
			if (c.dateFin) return frLong(c.dateFin);
			return frLong(addMonthsMinusDay(c.dateDebut || c.dateSignature, Number(c.dureeMois || "0")));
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
			if (regime === "informer" && !approches(c)) regime = "libre";
			if (regime === "libre") return "Collaborations initiées par le Talent — Le Talent demeure libre d'initier, de négocier et de gérer intégralement, par ses propres moyens (démarchage direct d'une marque, relance d'anciens partenaires, contacts personnels), les collaborations qu'il obtient de son propre chef. Ces collaborations, menées de bout en bout par le Talent, sont hors du périmètre du présent mandat : elles n'ouvrent droit à aucune commission au profit de l'Agence, et le Talent n'est pas tenu d'en informer cette dernière.";
			if (regime === "informer") return "Collaborations initiées par le Talent — Le Talent peut initier et gérer lui-même des collaborations qu'il obtient par ses propres moyens (démarchage direct d'une marque, relance d'anciens partenaires). Il s'engage toutefois à en informer l'Agence, à des fins de transparence, de suivi et de cohérence de son image ; la commission éventuellement applicable est celle prévue à l'article 4.";
			return "Collaborations initiées par le Talent — Toute opportunité de collaboration commerciale que le Talent viendrait à initier lui-même (démarchage direct d'une marque, relance d'anciens partenaires) est portée à la connaissance de l'Agence, qui en assure la gestion, la négociation et la conclusion. Le Talent s'interdit de conclure directement une collaboration commerciale sans l'intervention préalable de l'Agence.";
		}
		case "preavisResiliationLibre": return joursEnLettres(preavisLibre(c));
		case "effetResiliationLibre": return preavisLibre(c) === 1 ? "le lendemain de la notification" : "à l'expiration de ce préavis";
		case "preavisSouple": return joursEnLettres(preavisLibre(c));
		case "essaiSouple": return is(c, "essaiActif") ? `\n\n6.2 Période d'essai — Les Parties conviennent d'une période d'essai réciproque correspondant aux ${c.essaiJours || "15"} premiers jours du contrat, durant laquelle chaque Partie peut y mettre fin sans motif, par simple e-mail, avec effet immédiat.` : "";
		case "puceBoiteMail": return is(c, "gestionMail") ? "• assurer la gestion et le traitement des demandes entrantes via la boîte mail professionnelle du Talent (qualification, réponses, transfert, suivi) ;\n" : "";
		case "mentionBoiteMailChamp": return is(c, "gestionMail") ? ", ainsi que les demandes entrantes via la boîte mail professionnelle traitées par l'Agence" : "";
		case "art43":
			if (c.variante === "nonexclusif") return `4.3 Collaborations autonomes — Le présent mandat étant non exclusif, le Talent peut conclure directement, sans l'intervention de l'Agence, les collaborations qu'il obtient et gère lui même ; elles n'ouvrent droit à aucune commission${approches(c) ? ", le Talent en informant l'Agence conformément à l'article 7" : ""}.`;
			return `4.3 Collaborations autonomes (exception stricte) — À titre exceptionnel et sous réserve de l'accord écrit préalable de l'Agence, le Talent peut conclure directement, sans commission, des partenariats non commerciaux ou des échanges entre pairs. Toute collaboration commerciale conclue hors de ce cadre, sans accord préalable, constitue une violation de l'exclusivité${is(c, "clausePenaleActive") ? " et entraîne l'application de la clause pénale prévue à l'article Fin et résiliation" : ""}.`;
		case "puceApproches": return approches(c) ? `• informer l'Agence de toute approche directe de marque dans un délai de ${c.approcheDirecteHeures || "48"} heures ;\n` : "";
		case "mentionInformeAgence": return approches(c) ? " (le Talent en informe néanmoins l'Agence)" : "";
		case "assietteCommission": return avantages(c) ? "la rémunération brute perçue par le Talent (numéraire + valeur des avantages en nature)" : "la seule rémunération en numéraire perçue par le Talent, hors avantages en nature";
		case "seuilAvantages": return avantages(c) ? " (avantages inclus)" : "";
		case "art44": return avantages(c) ? `4.4 Avantages en nature — Les dotations ne sont pas réductrices du numéraire. Leur valeur n'est intégrée à l'assiette de la commission que si la contrepartie est à 100 % en gifting et que la valeur est supérieure à ${c.seuil || "100"} €.` : "4.4 Avantages en nature — Les dotations, produits offerts et avantages en nature n'entrent pas dans l'assiette de la commission. Une collaboration rémunérée uniquement en produits ou en avantages en nature (gifting) ne donne lieu à aucune commission au profit de l'Agence.";
		case "mentionJusquauTerme": return c.modeDuree === "determinee" ? " jusqu'à leur terme" : "";
		case "numClausePenale": return is(c, "gestionMail") ? "5" : "4";
		case "libelleClausePenale": return c.variante === "exclusif" ? "Toute violation avérée de l'exclusivité (collaboration conclue sans l'Agence, contournement)" : `Toute violation avérée des obligations du Talent ayant causé un préjudice à l'Agence (${approches(c) ? "non-déclaration d'une collaboration manageable, " : ""}contournement)`;
		case "organeMediation": return c.mediationOrg === "mediateurInfluence" ? "(médiateur spécialisé en influence commerciale)" : "(CCI de Lyon)";
		default: return c[key] ?? "";
	}
}
const NOMBRES = [
	"zéro",
	"un",
	"deux",
	"trois",
	"quatre",
	"cinq",
	"six",
	"sept",
	"huit",
	"neuf",
	"dix",
	"onze",
	"douze",
	"treize",
	"quatorze",
	"quinze",
	"seize"
];
/** 1 → « un (1) jour », 7 → « sept (7) jours » (chiffres seuls au-delà de seize). */
function joursEnLettres(n) {
	const v = Number.isFinite(n) && n > 0 ? Math.round(n) : 1;
	const unit = v > 1 ? "jours" : "jour";
	return NOMBRES[v] ? `${NOMBRES[v]} (${v}) ${unit}` : `${v} ${unit}`;
}
/**
* Espaces insécables dans les montants (typo FR) : "5 000 € HT" ne se coupe plus
* en fin de ligne — milliers, avant €/%, et entre €/% et HT/TTC.
*/
function nbspFr(text) {
	return text.replace(/(\d)[ \u202f](?=\d{3}(?!\d))/g, "$1\xA0").replace(/(\d) (?=[€%])/g, "$1\xA0").replace(/([€%]) (?=(?:HT|TTC)\b)/g, "$1\xA0");
}
function resolve(text, c) {
	return nbspFr(text.replace(/\{(\w+)\}/g, (_, k) => ph(k, c)));
}
const libre = (c) => is(c, "resiliationLibre") || is(c, "art6Souple");
/** Conditions particulières telles que saisies (retours à la ligne gardés), bornées. */
function conditionsText(c) {
	return String(c.conditionsParticulieres ?? "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, CONDITIONS_MAX$1);
}
function includeOk(token, c) {
	if (!token) return true;
	switch (token) {
		case "modeCommissionParOrigine": return c.modeCommission === "parOrigine";
		case "modeCommissionUniforme": return c.modeCommission === "uniforme";
		case "mandatEncaissementFalse": return !is(c, "mandatEncaissement");
		case "modeDureeDeterminee": return c.modeDuree === "determinee" && !is(c, "art6Souple");
		case "modeDureeReconductible": return c.modeDuree === "reconductible" && !is(c, "art6Souple");
		case "finAuTerme": return c.modeDuree === "determinee" && !libre(c);
		case "finAmiable": return c.modeDuree === "reconductible" && !libre(c);
		case "resiliationLibre": return libre(c);
		case "conditionsParticulieres": return !!conditionsText(c);
		default: return is(c, token);
	}
}
/**
* Le contrat est-il réglé « Contrat test » (mention dans le titre) ? Réglage par défaut de la
* formule exclusive (contrat d'essai). Un contrat signé se réimprime tel que réglé, mention
* comprise : la page Contrats prévient seulement avant de le marquer signé.
*/
const estContratTest = (config) => !!config && is(config, "contratTest");
/** Clé du réglage qui garde la copie des modèles prise quand le contrat a été fait. */
const RC_REGLAGES_KEY = "__reglages";
/** Signatures quand l'agence vient de la fiche (micro-entreprise). */
const SIGNATURES_FICHE = "Fait à {lieuSignature}, le {dateSignature}, en deux (2) exemplaires originaux.\n\nPour l'Agence\n{__signataire}\n\n_______________________\n\nPour le Talent\n{talentNom}\n\n_______________________\n(signature précédée de la mention manuscrite « Lu et approuvé »)";
/**
* Les réglages communs qui s'appliquent : ceux passés (contrat en cours), sinon la copie gardée
* dans le contrat, sinon aucun (ancien contrat : il se réimprime comme il a été signé).
*/
function reglagesDe(config, reglages) {
	if (reglages) return reglages;
	return config["__reglages"] ? lireReglages(config[RC_REGLAGES_KEY]) : null;
}
/** Assemble le contrat de représentation pour une configuration donnée (et les modèles de l'agence). */
function buildRepresentation(config, reglages) {
	const variante = config.variante === "nonexclusif" ? "nonexclusif" : "exclusif";
	const v = RC_VARIANTS.find((x) => x.key === variante) ?? RC_VARIANTS[0];
	const R = reglagesDe(config, reglages);
	const ag = R ? agenceDe(R) : null;
	const c = ag ? {
		...variablesAgence(ag),
		...config,
		__agencyBlock: `L'AGENCE — ${agencePartie(ag)}\nCi-après « l'Agence ».`,
		__emailAgence: ag.emailPartenariats,
		__signataire: agenceSignataire(ag)
	} : config;
	const texte = (id, origine) => (config[txtKey(id)] ?? "").trim() || texteModele(R, "repr", id) || origine;
	const titre = (id, origine) => (config[txtKey(`${id}#titre`)] ?? "").trim() || titreModele(R, "repr", id) || origine;
	const choisis = RC_ARTICLES.filter((a) => (a.variant === "both" || a.variant === variante) && includeOk(a.includeIf, c));
	const dernier = Math.max(0, ...choisis.filter((a) => a.id !== "conditions_particulieres").map((a) => Number(/^Article (\d+)/.exec(a.number)?.[1] ?? 0)));
	const ajouts = ajoutsDe(R, "repr").map((a, i) => ({
		id: `+${a.id}`,
		number: `Article ${dernier + 1 + i}`,
		title: titre(`+${a.id}`, a.titre),
		body: resolve((config[txtKey(`+${a.id}`)] ?? "").trim() || a.texte, c)
	}));
	const articles = [];
	for (const a of choisis) {
		let number = a.number;
		if (a.id === "art_visibilite") number = variante === "exclusif" ? "Article 7 bis" : "Article 3 ter";
		if (a.id === "conditions_particulieres") {
			articles.push(...ajouts);
			articles.push({
				id: a.id,
				number: ajouts.length ? `Article ${dernier + 1 + ajouts.length}` : number,
				title: a.title,
				body: `${nbspFr(conditionsText(config))}\n\n${CONDITIONS_MENTION}`
			});
			continue;
		}
		articles.push({
			id: a.id,
			number,
			title: titre(a.id, a.title),
			body: resolve(texte(a.id, a.body), c)
		});
	}
	if (!choisis.some((a) => a.id === "conditions_particulieres")) articles.push(...ajouts);
	const titleBits = [v.title];
	if (estContratTest(config)) titleBits.push("CONTRAT TEST");
	return {
		title: titleBits.join(" — "),
		subtitle: (config.titrePersonnalise || "").trim(),
		entete: ag ? {
			nom: ag.nomCommercial,
			accroche: ag.accroche
		} : {
			nom: RC_META.brandTitle,
			accroche: RC_META.brandSubtitle
		},
		pied: ag ? agencePied(ag) : RC_META.footer,
		articles,
		preambule: resolve(texte("preambule", RC_META.preambule), c),
		signatures: resolve(ag ? SIGNATURES_FICHE : RC_META.signatures, c)
	};
}
/** Réglages par défaut d'une variante (« exclusif » ou « nonexclusif ») : champs puis valeurs de la variante. */
function rcDefaultConfig(variant) {
	const base = {};
	for (const f of RC_FIELDS) base[f.key] = f.default;
	const v = RC_VARIANTS.find((x) => x.key === variant) ?? RC_VARIANTS[0];
	return {
		...base,
		...v.defaults
	};
}
// supabase/functions/_shared/contractDraft.ts
/**
* Brouillons de contrat Marque × Créateur, UGC ou représentation préparés par Claude (Alfred) avec l'outil
* `preparer_contrat` du connecteur. Rangés dans le blob agence, clé `contractDrafts` : la page
* Contrats les montre en haut, « Ouvrir » charge le formulaire du générateur, et le brouillon
* disparaît quand le contrat est généré. Logique pure (sans client Supabase), testée.
*
* Les valeurs permises reprennent celles des menus du générateur (`src/views/Contrats.tsx`) :
* le test vérifie qu'elles y existent toujours.
*/
const DRAFT_OPTS = {
	nature: [
		"sponso",
		"ugc",
		"gifting",
		"ambassador",
		"event"
	],
	droits: [
		"organic",
		"repost",
		"paid",
		"buyout"
	],
	duree_droits: [
		"3 mois",
		"6 mois",
		"12 mois",
		"illimitée"
	],
	territoire: [
		"France",
		"France + DOM-TOM",
		"Europe",
		"Monde"
	],
	paiement: [
		"30j",
		"livraison",
		"acompte",
		"45j"
	],
	tva: ["non", "20"],
	exclusivite: [
		"non",
		"cat30",
		"cat90",
		"total"
	]
};
/**
* Les réglages du contrat de représentation que Claude peut remplir (clés de `RC_FIELDS` dans
* `src/lib/representationContract.ts` : le test vérifie qu'elles y sont toutes).
*/
const REPR_KEYS = [
	"variante",
	"contratTest",
	"titrePersonnalise",
	"lieuSignature",
	"dateSignature",
	"talentNom",
	"talentDateNaissance",
	"talentAdresse",
	"talentSiret",
	"talentMail",
	"talentPays",
	"talentEmailPro",
	"talentStatutTva",
	"modeDuree",
	"dureeMois",
	"dateDebut",
	"dateFin",
	"taciteReconduction",
	"periodeReconductionMois",
	"preavisJours",
	"essaiActif",
	"essaiJours",
	"essaiParEmail",
	"resiliationLibre",
	"resiliationLibreJours",
	"modeCommission",
	"regimeFiscalComm",
	"commApportee",
	"commInitiee",
	"commUniforme",
	"commAutonome",
	"seuil",
	"avantagesNatureInclus",
	"giftingSeuilStrict",
	"mandatEncaissement",
	"reversJours",
	"contestationVirementJours",
	"gestionMail",
	"mailChangementAccesHeures",
	"mailRevocationHeures",
	"visibiliteEmail",
	"art6Souple",
	"declarationApproches",
	"approcheDirecteHeures",
	"collabAutonomeRegime",
	"exclusivite",
	"clausePenaleActive",
	"clausePenaleMois",
	"conditionsParticulieres"
];
/** Texte libre des conditions particulières : retours à la ligne gardés (6 000 caractères au plus). */
const CONDITIONS_MAX = 6e3;
function texteLibre(v) {
	return typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, CONDITIONS_MAX) : "";
}
const txt = (v, max = 300) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
/** L'outil demande un contrat de représentation (type « representation » ou « repr »). */
const estRepresentation = (a) => ["representation", "repr"].includes(txt(a.type, 20));
/** Les entrées de l'outil → un brouillon bien formé, ou l'erreur à dire à Claude. */
function normaliserBrouillon(a, { id, ts, ctName, by = "Claude", externe = false }) {
	if (estRepresentation(a)) return brouillonRepresentation(a, {
		id,
		ts,
		ctName,
		by,
		externe
	});
	const type = txt(a.type || "marque", 10) === "ugc" ? "ugc" : "marque";
	const brand = txt(a.marque, 120);
	if (!brand) return { erreur: "Indique la marque." };
	const choix = (cle, defaut) => {
		const v = txt(a[cle], 40);
		if (!v) return { v: defaut };
		const permis = DRAFT_OPTS[cle];
		const trouve = permis.find((p) => fold(p) === fold(v));
		return trouve ? { v: trouve } : {
			v: "",
			erreur: `« ${v} » n'est pas permis pour ${cle} : ${permis.join(", ")}.`
		};
	};
	const nature = choix("nature", type === "ugc" ? "ugc" : "sponso");
	const droits = choix("droits", "organic");
	const dureeDroits = choix("duree_droits", "6 mois");
	const territoire = choix("territoire", "France");
	const paiement = choix("paiement", "30j");
	const tva = choix("tva", "non");
	const exclusivite = choix("exclusivite", "non");
	for (const c of [
		nature,
		droits,
		dureeDroits,
		territoire,
		paiement,
		tva,
		exclusivite
	]) if (c.erreur) return { erreur: c.erreur };
	const commission = txt(a.commission, 6).replace(/[^0-9.,]/g, "").replace(",", ".") || "20";
	const extra = (Array.isArray(a.clauses) ? a.clauses : []).map((c, i) => {
		const o = c && typeof c === "object" ? c : {};
		return {
			id: `${id}x${i}`,
			l: txt(o.titre, 80),
			v: txt(o.texte, 1500)
		};
	}).filter((c) => c.l && c.v).slice(0, 6);
	const form = {
		ctType: type,
		brand,
		value: txt(a.montant, 60),
		commission,
		duration: txt(a.duree, 40),
		deliverables: txt(a.livrables, 300),
		excl: exclusivite.v !== "non",
		extra,
		collab: nature.v,
		rights: droits.v,
		rightsDuration: dureeDroits.v,
		territory: territoire.v,
		payment: paiement.v,
		tva: tva.v,
		exclScope: exclusivite.v,
		defraiement: a.defraiement === true
	};
	return { brouillon: {
		id,
		ts,
		by: txt(by, 40) || "Claude",
		ctType: type,
		ctName,
		brand,
		note: txt(a.note, 800),
		form
	} };
}
/** Valeur d'un réglage de représentation : texte court, nombre ou booléen (« true » / « false »). */
const reglage = (v) => typeof v === "boolean" || typeof v === "number" ? String(v) : txt(v, 300);
/** Brouillon de contrat de représentation : la variante et les réglages connus du générateur. */
function brouillonRepresentation(a, { id, ts, ctName, by = "Claude", externe = false }) {
	const r = a.representation && typeof a.representation === "object" && !Array.isArray(a.representation) ? a.representation : {};
	const inconnues = Object.keys(r).filter((k) => !REPR_KEYS.includes(k));
	if (inconnues.length) return { erreur: `Réglage inconnu du contrat de représentation : ${inconnues.join(", ")}. Permis : ${REPR_KEYS.join(", ")}.` };
	const config = {};
	for (const k of REPR_KEYS) {
		const v = k === "conditionsParticulieres" ? texteLibre(r[k]) : reglage(r[k]);
		if (v) config[k] = v;
	}
	const clauses = (Array.isArray(a.clauses) ? a.clauses : []).map((c) => c && typeof c === "object" ? c : {}).map((o) => ({
		l: txt(o.titre, 120),
		v: texteLibre(o.texte)
	})).filter((c) => c.v).slice(0, 6).map((c) => c.l ? `${c.l} — ${c.v}` : c.v);
	if (clauses.length) config.conditionsParticulieres = texteLibre([config.conditionsParticulieres ?? "", ...clauses].filter(Boolean).join("\n\n"));
	config.variante = config.variante === "nonexclusif" ? "nonexclusif" : "exclusif";
	if (!config.talentNom) config.talentNom = ctName;
	const fin = finIncoherente(config);
	if (fin?.bloque) return { erreur: `${fin.texte} Sans \`dateFin\`, l'app la calcule avec \`dateDebut\` et \`dureeMois\`.` };
	return { brouillon: {
		id,
		ts,
		by: txt(by, 40) || "Claude",
		ctType: "repr",
		ctName,
		...externe ? { externe: true } : {},
		brand: "",
		note: txt(a.note, 800),
		config
	} };
}
// src/lib/appNative.ts
/** Ouverte depuis l'app iPhone ? (le pont est posé par iOS avant le premier script) */
function estAppNative() {
	if (typeof window === "undefined") return false;
	return window.Capacitor?.isNativePlatform?.() === true;
}
// src/lib/pdfLayout.ts
/** Page A4 et marges de `@page` dans `BASE_CSS` (`src/lib/pdfDoc.ts`) : 14 mm, 14 mm, 16 mm. */
const PDF_PAGE = {
	width: 210,
	height: 297,
	top: 14,
	right: 14,
	bottom: 16,
	left: 14
};
/** Celles des contrats (`CONTRACT_CSS` les relit ici) : 16 mm, 17 mm, 18 mm. */
const PDF_PAGE_CONTRAT = {
	width: 210,
	height: 297,
	top: 16,
	right: 17,
	bottom: 18,
	left: 17
};
/** Largeur du contenu imprimé (210 − 2 × 14 mm). */
const pdfContentWidth = (p) => p.width - p.left - p.right;
/** Hauteur utile d'une page (297 − 14 − 16 mm). */
const pdfContentHeight = (p) => p.height - p.top - p.bottom;
pdfContentWidth(PDF_PAGE);
pdfContentHeight(PDF_PAGE);
/** Bas de page d'un contrat : la place des initiales de chacun, à gauche. */
const PARAPHES = "Paraphes\xA0:\xA0\xA0\xA0_______________\xA0\xA0\xA0_______________";
/** Nom CSS de la police des contrats (`@font-face` de `pdfDoc.ts`). */
const POLICE_LIVRE = "TTP Livre";
// src/lib/pdfDoc.ts
/**
* Identité des DOCUMENTS PDF de l'agence : brief, bilan de campagne, facture, contrats.
* Une seule feuille de style pour que tout ce qui sort de l'app se ressemble, et
* ressemble aux media kits du site (direction « Éditorial », 2026-10-07).
*
* Parti pris, pensé pour l'impression A4 :
*  - Instrument Serif pour les titres et les chiffres, Instrument Sans pour le texte
*    (les polices des media kits, servies par l'app : public/fonts/) ;
*  - un titre en deux temps, la fin en italique bordeaux (« Nike *× Romane* ») ;
*  - libellés en petites capitales espacées, valeurs reliées par des pointillés ;
*  - filets fins, aucun aplat de couleur, beaucoup de blanc.
*
* ⚠️ Réservé au PDF (via `printHtml`, qui attend le chargement des polices). NE PAS
* l'utiliser pour un corps d'EMAIL : Gmail/Outlook ignorent `<style>`, `@font-face`
* et `@page` (l'email a besoin de tableaux et de styles en ligne).
*/
function esc$2(s) {
	return String(s ?? "").replace(/[&<>"]/g, (c) => ({
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		"\"": "&quot;"
	})[c] ?? c);
}
/**
* URL ABSOLUE d'un fichier de `public/`. Absolue et non relative : les documents sont
* rendus dans un iframe `srcdoc` (base `about:srcdoc`), où une URL relative est ambiguë.
*/
function appAssetUrl(path) {
	const base = import.meta.env?.BASE_URL || "/";
	if (typeof window === "undefined") return `${APP_ORIGIN}${base}${path}`;
	try {
		return new URL(`${base}${path}`, estAppNative() ? `${APP_ORIGIN}/` : window.location.href).href;
	} catch {
		return `${base}${path}`;
	}
}
/** Adresse de l'app en ligne (documents fabriqués hors navigateur). */
const APP_ORIGIN = "https://app.ttpcreators.pro";
/** URL absolue du monogramme TTP (`public/logo.png`), pour l'en-tête des documents. */
function ttpLogoUrl() {
	return appAssetUrl("logo.png");
}
/** Monogramme TTP en image (coins arrondis). */
function ttpLogoImg(sizePx = 34) {
	return `<img src="${esc$2(ttpLogoUrl())}" alt="TTP Creators" width="${sizePx}" height="${sizePx}" style="width:${sizePx}px;height:${sizePx}px;border-radius:${Math.round(sizePx / 5)}px;display:block;flex:none">`;
}
/** Date du jour (« 7 octobre 2026 », ou « 7 October 2026 » pour un document en anglais). */
function docToday(locale = "fr-FR") {
	try {
		return (/* @__PURE__ */ new Date()).toLocaleDateString(locale, {
			day: "numeric",
			month: "long",
			year: "numeric"
		});
	} catch {
		return (/* @__PURE__ */ new Date()).toLocaleDateString(locale);
	}
}
function fontFaces() {
	const f = (file) => esc$2(appAssetUrl(`fonts/${file}`));
	return `@font-face{font-family:"Instrument Serif";font-style:normal;font-weight:400;font-display:block;src:url("${f("instrument-serif-normal.woff2")}") format("woff2")}@font-face{font-family:"Instrument Serif";font-style:italic;font-weight:400;font-display:block;src:url("${f("instrument-serif-italic.woff2")}") format("woff2")}@font-face{font-family:"Instrument Sans";font-style:normal;font-weight:400 700;font-display:block;src:url("${f("instrument-sans-normal.woff2")}") format("woff2")}`;
}
/**
* Feuille de style COMMUNE à tous les documents. Les documents particuliers (facture,
* contrats) ajoutent leurs règles propres après celle-ci, avec les mêmes jetons.
*/
const BASE_CSS = `
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
:root{
  --ink:#121212; --grey:#6e6e6b; --faint:#a3a39e; --soft:#e4e4e0; --accent:#4a0a0e;
  --serif:"Instrument Serif","Iowan Old Style",Georgia,"Times New Roman",serif;
  --sans:"Instrument Sans","Helvetica Neue",Helvetica,Arial,sans-serif;
}
html,body{margin:0;background:#fff}
body{font-family:var(--sans);color:var(--ink);font-size:9.6pt;line-height:1.6;
  -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
.wrap{max-width:182mm;margin:0 auto;padding:14mm 12mm}
i,em{font-style:italic}
.tnum{font-variant-numeric:tabular-nums}

/* En-tête : monogramme + « TTP Creators » à gauche, type de document / référence à droite. */
.mast{display:flex;align-items:center;justify-content:space-between;gap:8mm;
  padding-bottom:4mm;border-bottom:.5pt solid var(--soft)}
.mast .id{display:flex;align-items:center;gap:2.8mm}
.mast .wm{font-family:var(--serif);font-size:15pt;line-height:1;letter-spacing:-.01em;white-space:nowrap}
.mast .wm i{color:var(--accent)}
.mast .tl{margin-top:1mm;font-size:6.8pt;letter-spacing:.18em;text-transform:uppercase;color:var(--grey)}
.mast .r{text-align:right;font-size:6.8pt;letter-spacing:.18em;text-transform:uppercase;color:var(--grey);line-height:1.8}
.mast .r b{color:var(--ink);font-weight:600}

/* Bloc titre : petit libellé, grand titre serif dont la fin est en italique bordeaux. */
.kicker{font-size:7pt;letter-spacing:.24em;text-transform:uppercase;color:var(--grey);margin:13mm 0 3.5mm}
h1{font-family:var(--serif);font-weight:400;font-size:36pt;line-height:.98;letter-spacing:-.02em;margin:0;text-wrap:balance}
h1 i{color:var(--accent)}
.sub{margin:3.5mm 0 0;font-family:var(--serif);font-size:13pt;line-height:1.3;color:var(--grey)}

/* Informations : libellé · pointillés · valeur (comme les lignes des media kits). */
.meta{margin:9mm 0 0;padding:0}
.meta .row{display:flex;align-items:baseline;gap:3mm;padding:1.9mm 0;break-inside:avoid}
.meta dt{margin:0;font-size:8.6pt;color:var(--grey);white-space:nowrap}
.meta .lead{flex:1;min-width:6mm;border-bottom:.7pt dotted var(--faint);transform:translateY(-.9mm)}
.meta dd{margin:0;font-family:var(--serif);font-size:12.5pt;line-height:1.25;text-align:right;max-width:62%}

/* Sections : filet fin, petit libellé espacé, puis le contenu. */
.sec{margin-top:9mm;padding-top:4.5mm;border-top:.5pt solid var(--soft)}
.sec>h2{margin:0 0 3.5mm;font-size:7pt;font-weight:600;letter-spacing:.24em;text-transform:uppercase;color:var(--grey);break-after:avoid}
.pre{white-space:pre-wrap;font-size:9.8pt;line-height:1.72}
.lede{font-family:var(--serif);font-size:13pt;line-height:1.42;white-space:pre-wrap}
.muted{color:var(--grey)}

/* Chiffres clés : grands chiffres serif, séparés par des filets verticaux. */
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:5mm 0}
.kpi{padding:0 4mm;border-left:.5pt solid var(--soft);break-inside:avoid}
.kpi:nth-child(4n+1){border-left:0;padding-left:0}
.kpi .n{display:block;font-family:var(--serif);font-size:24pt;line-height:1;color:var(--accent);
  font-variant-numeric:tabular-nums;white-space:nowrap}
.kpi .c{display:block;margin-top:1.8mm;font-size:7.6pt;line-height:1.35;color:var(--grey)}

/* Liste à tirets */
ul.ticks{margin:0;padding:0;list-style:none}
ul.ticks li{position:relative;padding-left:6mm;margin:0 0 2.2mm;break-inside:avoid}
ul.ticks li::before{content:"—";position:absolute;left:0;color:var(--accent)}

/* Bandeau chiffré du bilan : budget → CA, retour sur investissement. */
.money{display:flex;align-items:flex-end;gap:7mm;flex-wrap:wrap;margin-top:9mm;padding:5mm 0;
  border-top:.5pt solid var(--soft);border-bottom:.5pt solid var(--soft)}
.money .k{display:block;font-size:7pt;letter-spacing:.22em;text-transform:uppercase;color:var(--grey);margin-bottom:1.6mm}
.money b{display:block;font-family:var(--serif);font-weight:400;font-size:24pt;line-height:1;white-space:nowrap}
.money .arrow{font-family:var(--serif);font-size:20pt;line-height:1;color:var(--faint);padding-bottom:.6mm}
.money .roi{margin-left:auto;text-align:right}
.money .roi b{color:var(--accent)}

/* Annexe de captures */
.shots{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm}
.shots figure{margin:0;border:.5pt solid var(--soft);border-radius:1.5mm;overflow:hidden;
  height:56mm;display:grid;place-items:center;background:#fafaf8;break-inside:avoid}
.shots img{width:100%;height:100%;object-fit:contain;display:block}

/* Pied de document */
.foot{margin-top:12mm;padding-top:3.5mm;border-top:.5pt solid var(--soft);display:flex;justify-content:space-between;
  gap:6mm;font-size:6.8pt;letter-spacing:.16em;text-transform:uppercase;color:var(--faint)}

/* Numéro de page en marge (navigateurs qui le gèrent, dont Chrome). */
@page{size:A4;margin:14mm 14mm 16mm;
  @bottom-right{content:counter(page) " / " counter(pages);font-family:"Instrument Sans",Helvetica,Arial,sans-serif;
    font-size:7pt;letter-spacing:.12em;color:#a3a39e}}
@media print{.wrap{max-width:none;padding:0}}
`;
/**
* Nom de fichier proposé à l'enregistrement PDF (= `<title>` du document).
* Assemble les morceaux non vides (« Facture TTP-2026-004 », « Nike x Sarah ») avec
* un tiret simple et retire ce qu'un nom de fichier n'accepte pas (/ : * ? " < > | …).
*/
function pdfFileTitle(...parts) {
	return parts.map((p) => String(p ?? "").replace(/[\u2013\u2014]/g, "-").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean).join(" - ").slice(0, 120).trim();
}
/** `<head>` complet : titre (= nom de fichier proposé), polices, style commun + style propre. */
function docHead(title, extraCss = "") {
	return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc$2(title)}</title><style>${fontFaces()}${BASE_CSS}${extraCss}</style></head>`;
}
/** En-tête commun. `right` = lignes de droite, DÉJÀ échappées (type de document, référence, date…). */
function docMast(right, tagline = "Talent management · Lyon et Genève", name = "TTP Creators") {
	const [first, ...rest] = name.trim().split(/\s+/);
	const tail = rest.join(" ");
	const wm = esc$2(first) + (tail ? ` <i>${esc$2(tail === tail.toUpperCase() ? tail.charAt(0) + tail.slice(1).toLowerCase() : tail)}</i>` : "");
	return `<header class="mast"><span class="id">${ttpLogoImg(30)}<span><span class="wm">${wm}</span><span class="tl" style="display:block">${esc$2(tagline)}</span></span></span><span class="r">${right.filter(Boolean).join("<br>")}</span></header>`;
}
/** Pied commun. */
function docFoot(left = "TTP Creators · Trust The Process", right = "partnerships@ttpcreators.pro") {
	return `<footer class="foot"><span>${esc$2(left)}</span><span>${esc$2(right)}</span></footer>`;
}
/**
* Titre en deux temps : `main` droit, `tail` en italique bordeaux.
* Les deux sont échappés ici.
*/
function docTitle(main, tail) {
	return esc$2(main) + (tail ? ` <i>${esc$2(tail)}</i>` : "");
}
/**
* CONTRATS (Marque × Créateur, UGC, représentation, apporteur d'affaires) : mise en page
* d'acte, comme un contrat signé chez un notaire (demande de Marc, 2026-12-22 : la police
* de titre étroite « fait IA »). Tout le contrat dans une serif de livre, titre aligné à gauche,
* numéros d'articles en marge, texte justifié, conditions en grille sur deux colonnes, signatures
* sur une ligne, paraphes et « Page n sur N » en bas de chaque page. Encre seule, aucune
* graisse forte. Classes préfixées `ct-` : rien ne déborde sur la facture, le brief ou le bilan.
*
* La police est embarquée (`public/fonts/livre.ttf` : Libre Baskerville réduite et renommée, comme
* sa licence OFL le demande) : le contrat est le même à l'écran, imprimé, joint à un mail et signé,
* sur tous les appareils. Les marges et le bas de page viennent de `pdfLayout.ts`, que le vrai
* fichier PDF (`htmlPdf.ts`) lit aussi.
*/
const BOOK = `"${POLICE_LIVRE}",Georgia,"Times New Roman",serif`;
/** La police des contrats, à déclarer dans le document. */
function livreFace() {
	return `@font-face{font-family:"${POLICE_LIVRE}";font-style:normal;font-weight:400;font-display:block;src:url("${esc$2(appAssetUrl("fonts/livre.ttf"))}") format("truetype")}`;
}
const mm = PDF_PAGE_CONTRAT;
const CONTRACT_CSS = `
@page{margin:${mm.top}mm ${mm.right}mm ${mm.bottom}mm;
  @bottom-left{content:"${PARAPHES.replace(/\u00a0/g, "\\00a0")}";font-family:${BOOK};
    font-size:6.8pt;letter-spacing:0;color:#8a8a85}
  @bottom-right{content:"Page " counter(page) " sur " counter(pages);font-family:${BOOK};
    font-size:6.8pt;letter-spacing:0;color:#8a8a85}}
.ct{--book:${BOOK};--gut:11mm;font-family:var(--book);font-size:8.7pt;line-height:1.7;color:#1d1d1b;font-variant-numeric:tabular-nums}
.ct-head{display:flex;align-items:flex-end;justify-content:space-between;gap:8mm;padding-bottom:3mm;border-bottom:.5pt solid var(--ink)}
.ct-head .id{display:flex;align-items:center;gap:2.6mm}
.ct-head .wm{display:block;font-family:var(--book);font-size:11.2pt;line-height:1.1;color:var(--ink)}
.ct-head .tl{display:block;margin-top:.6mm;font-size:7pt;color:var(--grey)}
.ct-head .r{text-align:right;font-size:7pt;line-height:1.7;color:var(--grey)}
.ct-head .r b{color:var(--ink);font-weight:400}
.ct-title{margin:12mm 0 0;padding-left:var(--gut)}
.ct-title h1{font-family:var(--book);font-weight:400;font-size:18pt;line-height:1.2;letter-spacing:0;margin:0;text-wrap:balance}
.ct-title p{margin:1.6mm 0 0;font-size:8.9pt;color:var(--grey)}
.ct-intro{margin:8mm 0 0;padding-left:var(--gut);text-align:justify;hyphens:auto;-webkit-hyphens:auto}
div.ct-intro{text-align:left;hyphens:manual;-webkit-hyphens:manual}
.ct-intro p{margin:0 0 1.5mm}
.ct-intro .nc{white-space:nowrap}
.ct-art{position:relative;margin-top:5.5mm;padding-left:var(--gut)}
.ct-art>h2{position:relative;margin:0 0 1.4mm;font-family:var(--book);font-size:9.7pt;font-weight:400;line-height:1.4;letter-spacing:0;
  text-transform:none;color:var(--ink);break-after:avoid;page-break-after:avoid}
.ct-art>h2 .no{position:absolute;left:calc(-1 * var(--gut));width:calc(var(--gut) - 3mm);color:var(--grey);font-size:8.7pt;line-height:inherit}
.ct-art>h3{margin:2.6mm 0 1mm;font-size:8.7pt;font-weight:400;color:var(--ink);text-decoration:underline;text-decoration-thickness:.4pt;text-underline-offset:1.2pt;break-after:avoid;page-break-after:avoid}
.ct-art p{margin:0 0 1.5mm;text-align:justify;hyphens:auto;-webkit-hyphens:auto;orphans:3;widows:3}
.ct-art ul{margin:.6mm 0 1.8mm;padding:0;list-style:none}
.ct-art li{position:relative;margin:0 0 .9mm;padding-left:5mm;text-align:justify;hyphens:auto;-webkit-hyphens:auto}
.ct-art li::before{content:"–";position:absolute;left:1.2mm;color:var(--grey)}
.ct-terms{display:grid;grid-template-columns:1fr 1fr;column-gap:9mm;margin:2mm 0 0;padding:0;border-bottom:.5pt solid var(--soft)}
.ct-terms>div{display:grid;grid-template-columns:28mm 1fr;gap:3mm;padding:1.5mm 0;border-top:.5pt solid var(--soft);break-inside:avoid}
.ct-terms dt{margin:0;font-size:7.7pt;color:var(--grey)}
.ct-terms dd{margin:0;font-size:8.4pt;color:var(--ink)}
.ct-sign{margin-top:8mm;padding-left:var(--gut);break-inside:avoid;page-break-inside:avoid}
.ct-sign .place{margin:0 0 4mm}
.ct-sign .cols{display:grid;grid-template-columns:1fr 1fr;gap:12mm}
.ct-sign .trois{grid-template-columns:1fr 1fr 1fr;gap:7mm}
.ct-sign .who{color:var(--ink);overflow-wrap:anywhere}
.ct-sign .det{margin-top:.6mm;min-height:9.6mm;font-size:8pt;line-height:1.6;color:var(--grey);white-space:pre-line}
.ct-sign .box{position:relative;margin-top:2mm;height:22mm;border-bottom:.5pt solid var(--ink)}
.ct-sign .box img.sig{position:absolute;inset:1.5mm 0 1.5mm 0;width:100%;height:calc(100% - 3mm);object-fit:contain;object-position:left bottom}
.ct-sign .cap{margin-top:1.4mm;font-size:7.1pt;line-height:1.5;color:var(--grey)}
.ct-signtext{margin-top:9mm;padding-left:var(--gut);white-space:pre-line;break-inside:avoid}
.ct-legal{margin-top:8mm;padding-top:3mm;border-top:.5pt solid var(--soft);font-size:7pt;line-height:1.6;color:var(--faint)}
`;
/** `<head>` d'un contrat : sa police et sa mise en page. `title` = nom de fichier proposé. */
function contractDocHead(title) {
	return docHead(title, livreFace() + CONTRACT_CSS);
}
/** En-tête de contrat : monogramme + nom à gauche, nature du document à droite (lignes déjà échappées). */
function contractHead(name, tagline, right) {
	const nice = name.trim().split(/\s+/).map((w, k) => k > 0 && w === w.toUpperCase() ? w.charAt(0) + w.slice(1).toLowerCase() : w).join(" ");
	return `<header class="ct-head"><span class="id">${ttpLogoImg(26)}<span><span class="wm">${esc$2(nice)}</span><span class="tl">${esc$2(tagline)}</span></span></span><span class="r">${right.filter(Boolean).join("<br>")}</span></header>`;
}
/** Titre de contrat, aligné à gauche, avec une ligne de précisions en dessous. */
function contractTitle(title, sub) {
	return `<div class="ct-title"><h1>${esc$2(title)}</h1>${sub ? `<p>${esc$2(sub)}</p>` : ""}</div>`;
}
/** Titre d'article : son numéro en marge (« 3 », « 7 bis »), comme dans un acte. */
function contractArtTitle(no, title) {
	return `<h2>${no ? `<span class="no">${esc$2(no)}</span>` : ""}${esc$2(title)}</h2>`;
}
/** Enveloppe complète d'un document simple (brief, bilan). `title` = nom de fichier proposé. */
function pdfShell(o) {
	return docHead(o.title) + `<body><div class="wrap">` + (o.lang === "en" ? docMast([o.ref ? `<b>Ref. ${esc$2(o.ref)}</b>` : "", esc$2(docToday("en-GB"))], "Talent management · Lyon and Geneva") : docMast([o.ref ? `<b>Réf. ${esc$2(o.ref)}</b>` : "", esc$2(docToday())])) + `<p class="kicker">${esc$2(o.eyebrow)}</p><h1>${o.heading}</h1>` + (o.sub ? `<p class="sub">${esc$2(o.sub)}</p>` : "") + o.body + docFoot() + `</div></body></html>`;
}
/** Titre « Marque × Créateur » : la partie créateur en italique bordeaux. */
function pdfHeading(left, right) {
	return docTitle(left, right ? `× ${right}` : void 0);
}
/** Informations en lignes à pointillés (les valeurs vides sont ignorées). */
function pdfMeta(rows) {
	const keep = rows.filter(([, v]) => v && String(v).trim() && String(v).trim() !== "—");
	if (!keep.length) return "";
	return `<dl class="meta">` + keep.map(([l, v]) => `<div class="row"><dt>${esc$2(l)}</dt><span class="lead"></span><dd>${esc$2(v)}</dd></div>`).join("") + `</dl>`;
}
function pdfSection(label, inner) {
	return `<section class="sec"><h2>${esc$2(label)}</h2>${inner}</section>`;
}
function pdfKpis(items) {
	const keep = items.filter((k) => k.v && k.v.trim() && k.v.trim() !== "—");
	if (!keep.length) return "";
	return `<div class="kpis">${keep.map((k) => `<div class="kpi"><span class="n">${esc$2(k.v)}</span><span class="c">${esc$2(k.l)}</span></div>`).join("")}</div>`;
}
function pdfTicks(items) {
	const keep = items.filter(Boolean);
	if (!keep.length) return "";
	return `<ul class="ticks">${keep.map((h) => `<li>${esc$2(h)}</li>`).join("")}</ul>`;
}
/** <img> de la signature pour le cadre de l'agence ("" si aucune ou désactivée). */
function sigImgHtml() {
	return "";
}
// src/lib/representationContract.ts
const esc$1 = (s) => String(s ?? "").replace(/[<>&]/g, (ch) => ({
	"<": "&lt;",
	">": "&gt;",
	"&": "&amp;"
})[ch] ?? ch);
function htmlBody(text) {
	return esc$1(text).split("\n").map((l) => l.startsWith("• ") ? `<li>${l.slice(2)}</li>` : l.trim() === "" ? "" : `<p>${l}</p>`).join("").replace(/(<li>.*?<\/li>)+/g, (m) => `<ul>${m}</ul>`);
}
/** « CONTRAT DE REPRÉSENTATION » → « Contrat de représentation » (titre en capitales → phrase). */
function sentence(s) {
	const low = s.trim().toLowerCase();
	return low.charAt(0).toUpperCase() + low.slice(1);
}
/** « Article 7 bis » → 7.1 (pour remettre les articles dans l'ordre) ; sans numéro → -1. */
function articleRank(n) {
	const m = /(\d+)\s*(bis|ter|quater)?/i.exec(n || "");
	if (!m) return -1;
	return Number(m[1]) + ({
		bis: .1,
		ter: .2,
		quater: .3
	}[(m[2] || "").toLowerCase()] ?? 0);
}
/**
* Signatures : « Fait à … » puis un bloc par partie, côte à côte, avec un cadre pour
* signer. Le texte vient tel quel de RC_META.signatures ; seules les lignes de
* soulignés sont remplacées par le cadre. Format inattendu → texte brut, sans perte.
*/
function signaturesHTML(text) {
	const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
	const parties = paras.filter((p) => /^Pour\s/.test(p));
	if (parties.length !== 2) return `<div class="ct-signtext">${esc$1(text)}</div>`;
	const place = paras.filter((p) => !/^Pour\s/.test(p) && !/^_{3,}/.test(p) && !/\(signature/i.test(p));
	const note = paras.find((p) => /\(signature/i.test(p))?.replace(/^_{3,}\s*/, "").trim() ?? "";
	const col = (p, withNote) => {
		const [who, ...rest] = p.split("\n");
		const sig = /TTP|agence/i.test(who) ? sigImgHtml() : "";
		return `<div><div class="who">${esc$1(who)}</div>${rest.length ? `<div class="det">${esc$1(rest.join("\n"))}</div>` : ""}<div class="box">${sig}</div>${withNote && note ? `<div class="cap">${esc$1(note)}</div>` : ""}</div>`;
	};
	return `<div class="ct-sign">${place.map((p) => `<p class="place">${esc$1(p)}</p>`).join("")}<div class="cols">${col(parties[0], false)}${col(parties[1], true)}</div></div>`;
}
/** Contrat HTML imprimable (PDF) : mise en page « contrat » commune (CONTRACT_CSS, pdfDoc.ts). */
function representationHTML(config, reglages) {
	const c = buildRepresentation(config, reglages);
	const indexed = c.articles.map((a, idx) => ({
		...a,
		idx,
		rank: articleRank(a.number)
	}));
	const head = indexed.filter((a) => a.rank < 0);
	const numbered = indexed.filter((a) => a.rank >= 0).sort((a, b) => a.rank - b.rank || a.idx - b.idx);
	const groups = [];
	for (const a of [...head, ...numbered]) {
		const [base, ...more] = a.title.split(/\s+—\s+/);
		const last = groups[groups.length - 1];
		if (last && a.number && last.number === a.number) last.parts.push({
			sub: more.join(" — ") || (base !== last.title ? base : ""),
			body: a.body
		});
		else groups.push({
			number: a.number,
			title: base,
			parts: [{
				sub: more.join(" — "),
				body: a.body
			}]
		});
	}
	const articles = groups.map((g) => {
		const first = g.parts[0]?.body.trim() ?? "";
		const h = !g.number && first.toLowerCase().startsWith(g.title.toLowerCase()) ? "" : contractArtTitle(g.number.replace(/^Article\s*/i, ""), g.title);
		if (g.title === "Conditions particulières") return `<section class="ct-art" style="border:1px solid #1a1a1a;border-radius:2mm;padding:4mm 5mm;margin-top:6mm;break-inside:avoid">${h}${g.parts.map((p) => htmlBody(p.body)).join("")}</section>`;
		return `<section class="ct-art">${h}${g.parts.map((p) => `${p.sub ? `<h3>${esc$1(sentence(p.sub))}</h3>` : ""}${htmlBody(p.body)}`).join("")}</section>`;
	}).join("");
	const [headTitle, ...more] = c.title.split(/\s+—\s+/);
	const details = [...more.map(sentence), c.subtitle].filter(Boolean).join(" · ");
	return `${contractDocHead(pdfFileTitle("Contrat de représentation", config.variante === "nonexclusif" ? "non exclusif" : "exclusif", config.talentNom))}<body><div class="wrap ct">
${contractHead(c.entete.nom, c.entete.accroche, [
		"<b>Contrat de représentation</b>",
		esc$1(docToday()),
		"Confidentiel"
	])}
${contractTitle(sentence(headTitle || c.title), details)}
<section class="ct-art" style="margin-top:9mm"><h2>Préambule</h2>${htmlBody(c.preambule)}</section>
${articles}
${signaturesHTML(c.signatures)}
<div class="ct-legal">${esc$1(c.pied)}</div>
</div></body></html>`;
}
// src/lib/money.ts
/**
* Helpers « argent » PURS (aucune dépendance : ni React, ni Supabase). Isolés
* ici pour que les tests Vitest puissent les couvrir SANS charger le client
* Supabase (qui, importé, initialise un client Realtime → plantait en CI sur
* Node sans WebSocket natif). Réexportés par appState.ts pour compatibilité.
*/
/** Lit UN nombre déjà isolé (sans signe ni suffixe) : "3000", "1200,50", "1.234,50", "1234.5".
*  Gère le séparateur décimal FR (virgule) sans l'écraser — sinon "3 000,00 €"
*  était lu 300000 (×100). Le point est lu comme séparateur de milliers quand
*  il y a aussi une virgule ("1.234,50") ou qu'il est suivi de 3 chiffres
*  ("5.000 €" → 5000) ; sinon comme décimale ("1234.5"). */
function readNumber(raw) {
	let s = raw.replace(/[^0-9.,-]/g, "");
	const lastComma = s.lastIndexOf(",");
	const lastDot = s.lastIndexOf(".");
	if (lastComma >= 0 && lastDot >= 0) {
		if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
		else s = s.replace(/,/g, "");
	} else if (lastComma >= 0) s = (s.match(/,/g) || []).length > 1 ? s.replace(/,/g, "") : s.replace(",", ".");
	else if (lastDot >= 0) {
		const dots = (s.match(/\./g) || []).length;
		const intPart = s.slice(0, s.indexOf(".")).replace("-", "");
		if (dots > 1 || /^\d+\.\d{3}$/.test(s.replace("-", "")) && intPart !== "0") s = s.replace(/\./g, "");
	}
	const n = parseFloat(s);
	return Number.isFinite(n) ? n : 0;
}
/** Les nombres d'une saisie, avec leur suffixe k/K (×1000) ou M (×1 000 000).
*  Les espaces entre groupes de 3 chiffres sont des séparateurs de milliers
*  ("3 000 €" = UN nombre) ; tout le reste sépare deux nombres ("2 x 500 €"). */
function amountTokens(s) {
	const joined = s.replace(/(\d)\s+(?=\d{3}(?!\d))/g, "$1");
	const out = [];
	for (const m of joined.matchAll(/(-?)(\d[\d.,]*)(?:\s*([kKmM])(?![a-zA-ZÀ-ÿ]))?/g)) {
		const mult = m[3] === "k" || m[3] === "K" ? 1e3 : m[3] === "m" || m[3] === "M" ? 1e6 : 1;
		const n = readNumber(m[2]) * mult;
		out.push(m[1] ? -n : n);
	}
	return out;
}
/**
* Montant texte → nombre, ou null si la saisie est vide, illisible ou AMBIGUË.
* Ambiguë = plusieurs nombres (« 800 € x 2 », « 2 x 500 € », « 1 000 + 500 »,
* « 800 / 1 000 », « 500 et 300 ») : on ne devine pas le calcul, on ne calcule rien.
* À utiliser partout où un montant faux partirait chez une marque ou un créateur
* (budget du bilan, cachets du rapport mensuel). « 3k » → 3000, « 1,5k€ » → 1500.
* Montant en dollars → null aussi (pas des euros).
*/
function parseAmountStrict(x) {
	if (typeof x === "number") return Number.isFinite(x) ? x : null;
	if (/\$|\busd\b|\bdollars?\b/i.test(String(x ?? ""))) return null;
	const tokens = amountTokens(String(x ?? ""));
	if (tokens.length !== 1) return null;
	const n = Math.round(tokens[0] * 100) / 100;
	return Number.isFinite(n) ? n : null;
}
/** Parse un montant texte ("3 000 €", "1 200,50 €", "1.234,50", "1234.5", "3k", "1,5 M€")
*  en nombre ; 0 si vide ou illisible. Saisie à plusieurs nombres : ancien comportement
*  conservé pour les écrans existants (chiffres collés) ; pour un calcul qui part chez
*  une marque, utiliser parseAmountStrict. */
function parseAmount(x) {
	if (typeof x === "number") return Number.isFinite(x) ? x : 0;
	const strict = parseAmountStrict(x);
	if (strict !== null) return strict;
	return readNumber(String(x ?? "").replace(/\s/g, ""));
}
// src/lib/partiesContrat.ts
const PAYS = "pays de résidence fiscale";
const COORDS_MARQUE = [
	{
		key: "marqueSociete",
		label: "Société",
		ex: "ex Maison Alba SAS"
	},
	{
		key: "marqueSiren",
		label: "SIREN",
		ex: "ex 123 456 789",
		clavier: "numeric"
	},
	{
		key: "marqueAdresse",
		label: "Adresse",
		large: true,
		requis: "adresse"
	},
	{
		key: "marqueMail",
		label: "Mail",
		clavier: "email",
		requis: "mail"
	},
	{
		key: "marquePays",
		label: "Pays de résidence fiscale",
		ex: "ex France",
		requis: PAYS
	},
	{
		key: "marqueSignataire",
		label: "Représentée par",
		ex: "ex Camille Martin, directrice marketing",
		large: true
	}
];
const COORDS_CREATEUR = [
	{
		key: "ctAdresse",
		label: "Adresse",
		large: true,
		requis: "adresse",
		aide: "La marque la verra. Tu peux mettre celle de l'agence."
	},
	{
		key: "ctMail",
		label: "Mail",
		clavier: "email",
		requis: "mail"
	},
	{
		key: "ctPays",
		label: "Pays de résidence fiscale",
		ex: "ex France",
		requis: PAYS
	},
	{
		key: "ctSiret",
		label: "SIRET",
		clavier: "numeric"
	}
];
const DE_LA_MARQUE = COORDS_MARQUE.map((f) => f.key);
const DU_CREATEUR = COORDS_CREATEUR.map((f) => f.key);
const lire = (c, k) => typeof c?.[k] === "string" ? c[k].replace(/\s+/g, " ").trim() : "";
/** Un nom comparé sans accents ni majuscules. */
const cleNom = (s) => typeof s === "string" ? s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim() : "";
/** Seulement ce qui est rempli ; undefined s'il n'y a rien (un ancien contrat garde alors sa phrase). */
function coordsPropres(c) {
	const l = [...DE_LA_MARQUE, ...DU_CREATEUR].flatMap((k) => lire(c, k) ? [[k, lire(c, k)]] : []);
	return l.length ? Object.fromEntries(l) : void 0;
}
/** « 123456789 » → « SIREN 123 456 789 » ; un numéro étranger, ou un statut, reste tel quel. */
function immatriculation(v) {
	const n = v.replace(/^siren?t?\s*:?\s*/i, "").replace(/[\s.]/g, "");
	if (/^\d{14}$/.test(n)) return `SIRET ${n.replace(/^(\d{3})(\d{3})(\d{3})/, "$1 $2 $3 ")}`;
	if (/^\d{9}$/.test(n)) return `SIREN ${n.replace(/^(\d{3})(\d{3})/, "$1 $2 ")}`;
	return v;
}
/** Les parties du contrat, un paragraphe chacune. Sans coordonnées : la phrase courte des anciens contrats. */
function phraseParties(o) {
	const { ugc, createur, agence: ag } = o;
	const c = coordsPropres(o.coords);
	if (!c) return ugc ? `Entre ${o.marque || "[Client]"} (le Client) et ${createur} (Créateur UGC), via ${ag.nomCommercial}.` : `Entre ${o.marque || "[Annonceur]"} (l'Annonceur) et ${createur}, représenté(e) par ${ag.nomCommercial} (l'Agent).`;
	const v = (k) => lire(c, k);
	const suite = (...l) => l.filter(Boolean).join(", ");
	const pays = (p) => p ? `résidence fiscale : ${p}` : "";
	const marque = o.marque.trim() || (ugc ? "[Client]" : "[Annonceur]");
	const societe = v("marqueSociete") && cleNom(v("marqueSociete")) !== cleNom(marque) ? `${v("marqueSociete")} (marque ${marque})` : marque;
	const signataire = v("marqueSignataire") ? `représentée par ${v("marqueSignataire")}` : "";
	return [
		`Entre ${suite(societe, immatriculation(v("marqueSiren")), v("marqueAdresse"), v("marqueMail"), pays(v("marquePays")), signataire)}, ci-après « ${ugc ? "le Client" : "l'Annonceur"} »,`,
		`${suite(createur, immatriculation(v("ctSiret")), v("ctAdresse"), v("ctMail"), pays(v("ctPays")))}, ci-après « ${ugc ? "le Créateur UGC" : "le Créateur"} »,`,
		`et ${suite(ag.entrepreneur.trim() ? `${ag.entrepreneur.trim()}, entrepreneur individuel sous le nom ${ag.nomCommercial}` : ag.nomCommercial, immatriculation(ag.siret), ag.adresse.trim(), (ag.emailPartenariats || ag.email).trim(), pays("France"))}, agent du Créateur, ci-après « l'Agent ».`
	].join("\n\n");
}
// supabase/functions/_shared/brandClauses.ts
/**
* Textes des contrats Marque × Créateur et UGC : clauses de l'agence et options du générateur.
* Pur (ni React ni Supabase) et partagé : l'app (src/lib/brandContract.ts, qui les réexporte)
* et le connecteur d'Alfred (modèles de contrats) lisent exactement les mêmes textes.
*/
const TYPE_META = {
	marque: {
		chip: "Marque × Créateur",
		label: "MARQUE × CRÉATEUR",
		title: "Contrat de partenariat commercial"
	},
	repr: {
		chip: "Représentation",
		label: "AGENCE × CRÉATEUR",
		title: "Contrat de représentation"
	},
	ugc: {
		chip: "Contrat UGC",
		label: "CONTRAT UGC",
		title: "Cession de droits UGC"
	}
};
const CLAUSES = [
	{
		id: "objet",
		l: "Art. 1 — Objet",
		v: "Le présent contrat définit les conditions de la prestation et les engagements réciproques des parties."
	},
	{
		id: "paiement",
		l: "Art. 2 — Rémunération et paiement",
		v: "Les sommes sont versées par virement à 30 jours. Tout retard entraîne des pénalités au taux BCE + 10 pts et une indemnité forfaitaire de 40 € (art. L441-10 C. com.)."
	},
	{
		id: "droits",
		l: "Art. 3 — Droits d'auteur sur les contenus",
		v: "Le créateur conserve la propriété de ses contenus. La cession éventuelle de droits d'exploitation porte sur des contenus déterminés (jamais sur ses œuvres futures — art. L131-1 CPI) : chaque droit cédé fait l'objet d'une mention distincte, le domaine d'exploitation étant délimité quant à son étendue, sa destination, son lieu et sa durée (art. L131-3 CPI). Toute réutilisation hors périmètre fait l'objet d'un avenant."
	},
	{
		id: "image",
		l: "Art. 4 — Droit à l'image",
		v: "L'autorisation d'utiliser l'image de la personne du créateur est distincte de la cession des droits d'auteur (art. 9 C. civ.) et limitée aux supports, au territoire, à la durée et aux contextes expressément stipulés. Elle exclut tout usage de nature à porter atteinte à sa réputation. Aucun usage hors de ce cadre sans accord écrit."
	},
	{
		id: "moral",
		l: "Art. 5 — Droit moral",
		v: "Le droit moral du créateur sur ses œuvres est inaliénable, perpétuel et imprescriptible (art. L121-1 CPI) : respect de son nom, de sa qualité et de l'intégrité de l'œuvre. Toute modification substantielle d'un contenu requiert son accord."
	},
	{
		id: "independance",
		l: "Art. 6 — Indépendance des parties",
		v: "Le créateur agit en prestataire indépendant : il conserve sa liberté éditoriale et de réalisation, n'est soumis à aucun lien de subordination et assume ses propres cotisations sociales. Aucune stipulation du contrat ne saurait caractériser un contrat de travail."
	},
	{
		id: "transparence",
		l: "Art. 7 — Transparence publicitaire",
		v: "Tout contenu à visée commerciale est identifié de façon claire et lisible (« Publicité » ou « Collaboration commerciale »), conformément à la loi n° 2023-451 du 9 juin 2023 encadrant l'influence commerciale (modifiée par l'ord. n° 2024-978 du 6 nov. 2024), au droit de la consommation et aux recommandations de l'ARPP. Le cas échéant, les images retouchées (« Images retouchées ») et générées par IA (« Images virtuelles ») sont signalées."
	},
	{
		id: "rgpd",
		l: "Art. 8 — Données personnelles (RGPD)",
		v: "Les parties traitent les données conformément au Règlement (UE) 2016/679 (RGPD) et à la loi Informatique et Libertés. Finalité limitée à l'exécution du contrat."
	},
	{
		id: "confidentialite",
		l: "Art. 9 — Confidentialité et résiliation",
		v: "Obligation de confidentialité réciproque. Résiliation possible pour manquement grave après mise en demeure restée infructueuse sous 15 jours."
	},
	{
		id: "force_majeure",
		l: "Art. 10 — Force majeure",
		v: "Aucune partie n'est responsable d'un manquement dû à un cas de force majeure au sens de l'art. 1218 C. civ. ; les obligations sont suspendues le temps de l'empêchement."
	},
	{
		id: "litiges",
		l: "Art. 11 — Droit applicable et litiges",
		v: "Contrat régi par le droit français. À défaut d'accord amiable (médiation préalable), compétence des tribunaux de {ville_tribunal} (art. 42 CPC — sous réserve des règles impératives protégeant le for du défendeur non-commerçant)."
	}
];
const COLLAB_OPTS = [
	{
		v: "sponso",
		label: "Post sponsorisé"
	},
	{
		v: "ugc",
		label: "UGC (sans diffusion)"
	},
	{
		v: "gifting",
		label: "Placement / gifting"
	},
	{
		v: "ambassador",
		label: "Ambassadeur (long terme)"
	},
	{
		v: "event",
		label: "Prestation événementielle"
	}
];
const RIGHTS_OPTS = [
	{
		v: "organic",
		label: "Organique, compte créateur seul"
	},
	{
		v: "repost",
		label: "Repost organique par la marque"
	},
	{
		v: "paid",
		label: "Paid media / whitelisting (ads)"
	},
	{
		v: "buyout",
		label: "Cession totale (buyout)"
	}
];
const DUR_OPTS = [
	{
		v: "3 mois",
		label: "3 mois"
	},
	{
		v: "6 mois",
		label: "6 mois"
	},
	{
		v: "12 mois",
		label: "12 mois"
	},
	{
		v: "illimitée",
		label: "Illimitée"
	}
];
const TERRITORY_OPTS = [
	{
		v: "France",
		label: "France"
	},
	{
		v: "France + DOM-TOM",
		label: "France + DOM-TOM"
	},
	{
		v: "Europe",
		label: "Europe"
	},
	{
		v: "Monde",
		label: "Monde entier"
	}
];
const PAYMENT_OPTS = [
	{
		v: "30j",
		label: "Virement · 30 j fin de mois"
	},
	{
		v: "livraison",
		label: "À la livraison"
	},
	{
		v: "acompte",
		label: "50 % acompte · 50 % livraison"
	},
	{
		v: "45j",
		label: "Virement · 45 j"
	}
];
const TVA_OPTS = [{
	v: "non",
	label: "Non assujetti (art. 293 B CGI)"
}, {
	v: "20",
	label: "TVA 20 %"
}];
const EXCL_OPTS = [
	{
		v: "non",
		label: "Aucune"
	},
	{
		v: "cat30",
		label: "Catégorie · 30 jours"
	},
	{
		v: "cat90",
		label: "Catégorie · 90 jours"
	},
	{
		v: "total",
		label: "Secteur complet · durée du contrat"
	}
];
const labelOf = (opts, v) => opts.find((o) => o.v === v)?.label ?? v;
const SCENARIO_DEFAULT = {
	collab: "sponso",
	rights: "organic",
	rightsDuration: "6 mois",
	territory: "France",
	payment: "30j",
	tva: "non",
	exclScope: "cat30",
	defraiement: false
};
function objetOf(collab, brand) {
	const b = brand || "—";
	switch (collab) {
		case "ugc": return `Production de contenus UGC pour ${b}`;
		case "gifting": return `Placement de produit · ${b}`;
		case "ambassador": return `Programme ambassadeur · ${b}`;
		case "event": return `Prestation événementielle · ${b}`;
		default: return `Campagne ${b}`;
	}
}
function rightsValue(s) {
	switch (s.rights) {
		case "repost": return `Repost organique · ${s.rightsDuration}`;
		case "paid": return `Paid media / whitelisting · ${s.rightsDuration}`;
		case "buyout": return `Cession totale (buyout) · ${s.rightsDuration}`;
		default: return "Organique, compte du créateur uniquement";
	}
}
function payClause(payment) {
	switch (payment) {
		case "livraison": return "Les sommes sont versées par virement à la livraison et à la validation des contenus. Tout retard entraîne des pénalités au taux BCE + 10 pts et une indemnité forfaitaire de 40 € (art. L441-10 C. com.).";
		case "acompte": return "50 % du montant sont versés à la signature (acompte), le solde à la livraison et à la validation des contenus. Tout retard entraîne les pénalités légales (art. L441-10 C. com.).";
		case "45j": return "Les sommes sont versées par virement à 45 jours. Tout retard entraîne des pénalités au taux BCE + 10 pts et une indemnité forfaitaire de 40 € (art. L441-10 C. com.).";
		default: return "Les sommes sont versées par virement à 30 jours fin de mois. Tout retard entraîne des pénalités au taux BCE + 10 pts et une indemnité forfaitaire de 40 € (art. L441-10 C. com.).";
	}
}
function rightsClause(s) {
	const terr = s.territory;
	const dur = s.rightsDuration;
	switch (s.rights) {
		case "repost": return `Le créateur conserve la propriété de ses contenus et autorise l'Annonceur à les reposter sur ses propres canaux organiques (sans achat média), pour une durée de ${dur}, sur le territoire : ${terr}. Toute diffusion payante fait l'objet d'un avenant.`;
		case "paid": return `Le créateur cède à l'Annonceur les droits d'exploitation des contenus en publicité payante (whitelisting / paid media), pour une durée de ${dur}, sur le territoire : ${terr}. Cession limitée aux supports et à la durée stipulés.`;
		case "buyout": return `Cession totale (buyout) : le créateur cède l'ensemble des droits d'exploitation des contenus, tous supports, sur le territoire : ${terr}, pour une durée de ${dur}. Rémunération incluse dans le montant.`;
		default: return "Le créateur conserve la pleine propriété de ses contenus, publiés sur son seul compte. Aucune réutilisation par l'Annonceur hors de son compte n'est autorisée sans avenant.";
	}
}
/**
* Clauses adaptées au cas de figure : Art. 2/3 réécrits + clauses optionnelles.
* `htValue` sert à insérer la clause de vigilance sociale quand elle devient obligatoire.
*/
function buildClauses(s, htValue = 0) {
	const base = [
		CLAUSES[0],
		{
			id: "paiement",
			l: "Art. 2 — Rémunération et paiement",
			v: payClause(s.payment)
		},
		{
			id: "droits",
			l: "Art. 3 — Droits d'auteur et droits d'usage",
			v: rightsClause(s)
		},
		...CLAUSES.slice(3)
	];
	let n = base.length + 1;
	const opt = [];
	if (s.exclScope !== "non") {
		const detail = s.exclScope === "total" ? "opérant dans le même secteur d'activité, pour toute la durée du contrat" : `de la même catégorie de produits, pendant ${s.exclScope === "cat90" ? "90" : "30"} jours à compter de la publication`;
		opt.push({
			id: "exclusivite",
			l: `Art. ${n++} — Exclusivité`,
			v: `Pendant la période d'exclusivité, le créateur s'interdit toute collaboration rémunérée avec une marque concurrente ${detail}.`
		});
	}
	if (s.defraiement) opt.push({
		id: "frais",
		l: `Art. ${n++} — Frais et défraiement`,
		v: "L'Annonceur prend en charge les produits nécessaires à la prestation ainsi que les frais de déplacement et d'hébergement engagés à sa demande, sur présentation de justificatifs."
	});
	if (htValue >= 5e3) opt.push({
		id: "vigilance",
		l: `Art. ${n++} — Vigilance sociale`,
		v: "La prestation étant d'un montant au moins égal à 5 000 € HT, le créateur remet à la signature, puis tous les six mois jusqu'au terme, une attestation de vigilance URSSAF de moins de six mois (art. L8222-1, R8222-1 et D8222-5 C. trav.), dont l'authenticité est vérifiée auprès de l'organisme de recouvrement."
	});
	return [...base, ...opt];
}
/** « Art. 3 — Droits d'auteur » → « Droits d'auteur ». */
const sansNumero = (l) => l.replace(/^Art(?:icle)?\.?\s*\d+\s*[—–-]\s*/i, "");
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
const CLAUSES_CALCULEES = (() => {
	const options = {
		collab: COLLAB_OPTS.map((o) => o.v),
		rights: RIGHTS_OPTS.map((o) => o.v),
		rightsDuration: DUR_OPTS.map((o) => o.v),
		territory: TERRITORY_OPTS.map((o) => o.v),
		payment: PAYMENT_OPTS.map((o) => o.v),
		tva: TVA_OPTS.map((o) => o.v),
		exclScope: EXCL_OPTS.map((o) => o.v),
		defraiement: [false, true]
	};
	const vus = /* @__PURE__ */ new Map();
	const noter = (s, ht) => {
		for (const c of buildClauses(s, ht)) if (c.id) (vus.get(c.id) ?? vus.set(c.id, /* @__PURE__ */ new Set()).get(c.id)).add(c.v);
	};
	const base = {
		...SCENARIO_DEFAULT,
		defraiement: true,
		exclScope: EXCL_OPTS.find((o) => o.v !== "non")?.v ?? SCENARIO_DEFAULT.exclScope
	};
	for (const ht of [
		0,
		1e3,
		6e3
	]) {
		noter(base, ht);
		for (const k of Object.keys(options)) for (const v of options[k]) noter({
			...base,
			[k]: v
		}, ht);
	}
	return new Set([...vus].filter(([, t]) => t.size > 1).map(([id]) => id));
})();
function appliquerModeles(clauses, type, reglages, vars, propres = {}) {
	const out = clauses.map((c) => {
		if (!c.id) return c;
		const titre = propres[`${c.id}#titre`]?.trim() || titreModele(reglages, type, c.id);
		const modele = CLAUSES_CALCULEES.has(c.id) ? void 0 : texteModele(reglages, type, c.id);
		const texte = propres[c.id]?.trim() || modele || c.v;
		return {
			...c,
			l: titre ?? c.l,
			v: remplir(texte, vars)
		};
	});
	const ajoutes = ajoutsDe(reglages, type).map((a) => {
		const id = `+${a.id}`;
		return {
			id,
			l: propres[`${id}#titre`]?.trim() || a.titre,
			v: remplir(propres[id]?.trim() || a.texte, vars)
		};
	});
	return [...out, ...ajoutes];
}
// src/lib/brandContract.ts
/**
* Moteur des contrats Marque × Créateur et UGC : clauses, conditions particulières et
* document HTML. Pur (ni React ni Supabase) : la page Contrats s'en sert pour son aperçu et
* son PDF, et Alfred (agents/alfred/contrats.mjs, généré depuis contractRender.ts) pour
* envoyer sur Telegram exactement le contrat que l'app aurait fait.
*/
const esc = (s) => String(s ?? "").replace(/[<>&]/g, (c) => ({
	"<": "&lt;",
	">": "&gt;",
	"&": "&amp;"
})[c] ?? c);
/** « 2400 » → « 2 400 € » : un montant tapé sans devise reste clair ; tout le reste est gardé tel quel. */
function montantEcrit(v) {
	const n = /^[\d\s.,]+$/.test(v.trim()) ? parseAmountStrict(v) : null;
	return nbspFr(n ? `${n.toLocaleString("fr-FR", { minimumFractionDigits: n % 1 ? 2 : 0 })} €` : v);
}
/** `ref` : le numéro donné quand le contrat est enregistré dans l'app ; sans lui, c'est un projet. */
function contractHTML(o) {
	const { ref, meta, ctName, brand, parties, terms, clauses } = o;
	const ag = o.agence ?? agenceDe(null);
	const termRows = terms.map((t) => `<div><dt>${esc(t.l)}</dt><dd>${esc(t.v)}</dd></div>`).join("");
	const clauseBlocks = clauses.map((c, i) => `<section class="ct-art">${contractArtTitle(String(i + 1), sansNumero(c.l))}<p>${esc(c.v)}</p></section>`).join("");
	const p = parties.split("\n\n");
	const para = (x) => `<p>${esc(x.replace(/ (?=[:»])/g, "\xA0").replace(/([«:]) /g, "$1\xA0")).replace(/[^\s,]+@[^\s,]+/g, "<span class=\"nc\">$&</span>")}</p>`;
	const intro = p.length > 1 ? `<div class="ct-intro">${p.map(para).join("")}</div>` : `<p class="ct-intro">${esc(parties)}</p>`;
	const kind = meta.label.charAt(0) + meta.label.slice(1).toLowerCase().replace("× créateur", "× Créateur").replace("ugc", "UGC");
	return `${contractDocHead(pdfFileTitle(`Contrat ${ref}`.trim(), [brand, ctName].filter(Boolean).join(" x ")))}<body><div class="wrap ct">
${contractHead(ag.nomCommercial, ag.accroche, [
		`<b>${esc(kind)}</b>`,
		`${ref ? `Réf. ${esc(ref)}` : "Projet"} · ${esc(docToday())}`,
		"Confidentiel"
	])}
${contractTitle(meta.title, `${ctName} × ${brand || "[Marque]"}`)}
${intro}
<section class="ct-art"><h2>Conditions particulières</h2><dl class="ct-terms">${termRows}</dl></section>
${clauseBlocks}
<div class="ct-sign"><p class="place">Fait à ${esc(ag.villeSignature)}.</p><div class="cols trois">
  <div><div class="who">Pour ${esc(ag.nomCommercial)}</div><div class="box">${sigImgHtml()}</div><div class="cap">Date et signature, précédées de « Lu et approuvé »</div></div>
  <div><div class="who">Pour ${esc(ctName)}</div><div class="box"></div><div class="cap">Date et signature, précédées de « Lu et approuvé »</div></div>
  <div><div class="who">Pour ${esc(brand || "la marque")}</div><div class="box"></div><div class="cap">Nom, fonction, date et signature, précédés de « Lu et approuvé »</div></div>
</div></div>
</div></body></html>`;
}
/** Les parties et les conditions particulières du contrat. */
function brandTerms(f, ctDisplay, agence) {
	const { ctType, brand, deliverables, value, duration, collab, territory, defraiement } = f;
	const ag = agence ?? agenceDe(null);
	const nomAg = ag.nomCommercial;
	const exclLabel = labelOf(EXCL_OPTS, f.exclScope);
	const commClean = String(f.commission).replace(/[^0-9.]/g, "") || "20";
	const payTerms = [{
		l: "Modalités",
		v: labelOf(PAYMENT_OPTS, f.payment)
	}, {
		l: "TVA",
		v: labelOf(TVA_OPTS, f.tva)
	}];
	if (ctType === "marque") return {
		parties: phraseParties({
			ugc: false,
			marque: brand,
			createur: ctDisplay,
			coords: f.coords,
			agence: ag
		}),
		terms: [
			{
				l: "Objet",
				v: objetOf(collab, brand)
			},
			{
				l: "Nature",
				v: labelOf(COLLAB_OPTS, collab)
			},
			{
				l: "Livrables",
				v: deliverables || "—"
			},
			{
				l: "Montant",
				v: montantEcrit(value || "—")
			},
			{
				l: "Cession de droits",
				v: rightsValue(f)
			},
			{
				l: "Territoire",
				v: territory
			},
			{
				l: "Exclusivité",
				v: exclLabel
			},
			{
				l: "Durée",
				v: duration || "—"
			},
			{
				l: "Commission TTP",
				v: `${commClean}% du montant`
			},
			...defraiement ? [{
				l: "Frais et produits",
				v: "Pris en charge par l'Annonceur"
			}] : [],
			...payTerms
		]
	};
	if (ctType === "repr") return {
		parties: `Entre ${ctDisplay} (le Créateur) et ${nomAg} (l'Agent), pour la gestion de sa carrière.`,
		terms: [
			{
				l: "Objet",
				v: "Représentation exclusive"
			},
			{
				l: "Commission",
				v: `${commClean}%`
			},
			{
				l: "Exclusivité",
				v: exclLabel
			},
			{
				l: "Durée",
				v: duration || "—"
			},
			{
				l: "Périmètre",
				v: "Négo · contrats · facturation"
			},
			...payTerms
		]
	};
	return {
		parties: phraseParties({
			ugc: true,
			marque: brand,
			createur: ctDisplay,
			coords: f.coords,
			agence: ag
		}),
		terms: [
			{
				l: "Objet",
				v: `Contenus UGC pour ${brand || "—"}`
			},
			{
				l: "Livrables",
				v: deliverables || "—"
			},
			{
				l: "Montant",
				v: montantEcrit(value || "—")
			},
			{
				l: "Cession de droits",
				v: rightsValue(f)
			},
			{
				l: "Territoire",
				v: territory
			},
			{
				l: "Exclusivité",
				v: exclLabel
			},
			{
				l: "Durée",
				v: duration || "—"
			},
			...defraiement ? [{
				l: "Frais et produits",
				v: "Pris en charge par l'Annonceur"
			}] : [],
			...payTerms
		]
	};
}
/** Valeurs des variables ({marque}, {montant}…) pour ce contrat. */
function brandVars(f, ctDisplay, agence) {
	return {
		...variablesAgence(agence),
		marque: f.brand || "[Marque]",
		createur: ctDisplay,
		montant: montantEcrit(f.value || "[montant]"),
		livrables: f.deliverables || "[livrables]",
		duree: f.duration || "[durée]",
		duree_droits: f.rightsDuration,
		territoire: f.territory,
		commission: String(f.commission).replace(/[^0-9.]/g, "") || "20"
	};
}
/**
* Toutes les clauses : socle adapté au cas de figure, modèles de l'agence et ajustements de ce
* contrat, articles ajoutés à tous les contrats, puis clauses ajoutées au contrat ; espaces insécables posées.
*/
function brandClauses(s, value, extra, o = {}) {
	const vars = o.vars ?? variablesAgence(agenceDe(o.reglages));
	return [...appliquerModeles(buildClauses(s, parseAmount(value)), o.type ?? "marque", o.reglages, vars, o.propres), ...extra.map((e) => ({
		l: e.l,
		v: e.v
	}))].map((c) => ({
		...c,
		v: nbspFr(c.v)
	}));
}
/** Nom du créateur tel qu'il s'affiche dans le contrat (« léa martin » → « Léa Martin »). */
function ctDisplayName(ctName) {
	if (ctName === "[Créateur]") return ctName;
	return String(ctName ?? "").toLowerCase().replace(/(^|[\s'’-])([a-zà-ÿ])/g, (_m, a, b) => a + b.toUpperCase());
}
/** Le contrat complet (HTML du PDF) pour ces réglages : le même que dans l'app, sans numéro (« Projet »). */
function brandContractDoc(f, ctName, o = {}) {
	const ctDisplay = ctDisplayName(ctName);
	const agence = o.agence ?? agenceDe(o.reglages);
	const meta = TYPE_META[f.ctType];
	const { parties, terms } = brandTerms(f, ctDisplay, agence);
	const type = f.ctType === "ugc" ? "ugc" : "marque";
	const clauses = brandClauses(f, f.value, f.extra, {
		type,
		reglages: o.reglages,
		vars: brandVars(f, ctDisplay, agence),
		propres: f.textes
	});
	const html = contractHTML({
		ref: "",
		meta,
		ctName: ctDisplay,
		brand: f.brand,
		parties,
		terms,
		clauses,
		agence
	});
	return {
		title: meta.title,
		html
	};
}
// src/lib/contractRender.ts
/**
* Contrat rendu hors de l'app, pour Alfred : à partir des mêmes entrées que l'outil
* `preparer_contrat` (marque, montant, livrables… ou `representation`), le HTML exact que la
* page Contrats aurait fait (même moteur, mêmes clauses, même mise en page). Alfred le reçoit
* tout fait dans `agents/alfred/contrats.mjs` (généré par `npm run alfred:contrats`) et
* l'envoie en PDF sur Telegram. La signature de l'agence n'y est pas : elle se pose quand Marc
* génère le contrat dans l'app.
*/
/**
* `a.reglages` : les modèles de l'agence (sortie de `modeles_contrats` avec format « json »),
* pour que le PDF d'Alfred ait les mêmes textes et la même fiche que l'app. Absent : modèles d'origine.
*/
function renderContract(a) {
	const reglages = lireReglages(a.reglages ?? null);
	const agence = agenceDe(reglages);
	const ctName = typeof a.createur === "string" ? a.createur.replace(/\s+/g, " ").trim().slice(0, 80) : "";
	if (!ctName) return { erreur: "Indique le créateur (createur)." };
	const r = normaliserBrouillon(a, {
		id: "alfred",
		ts: Date.now(),
		ctName,
		externe: estRepresentation(a)
	});
	if ("erreur" in r) return r;
	const d = r.brouillon;
	if (d.ctType === "repr") {
		const config = {
			...rcDefaultConfig(d.config?.variante ?? "exclusif"),
			...d.config
		};
		return {
			html: representationHTML(config, {
				...reglages,
				agence
			}),
			titre: `Contrat de représentation · ${config.talentNom}`
		};
	}
	if (!d.form) return { erreur: "Contrat incomplet." };
	const doc = brandContractDoc({
		...d.form,
		extra: d.form.extra.map((c) => ({
			l: c.l,
			v: c.v
		}))
	}, d.ctName, {
		reglages,
		agence
	});
	return {
		html: doc.html,
		titre: `${doc.title} · ${d.brand} × ${d.ctName}`
	};
}
// src/lib/rapportCollab.ts
/**
* Rapport de fin de collab pour la marque (demande de Marc, 24 novembre 2026) : Alfred écrit les
* données dans un fichier `.rapport.json`, ce module en fait le document, avec l'identité commune
* des PDF de l'app (`pdfDoc.ts` : celle des bilans et des media kits). Rien d'inventé : un chiffre
* absent n'apparaît pas, une rubrique vide disparaît.
*
* Embarqué dans `agents/alfred/contrats.mjs` (npm run alfred:contrats) pour qu'Alfred fabrique sur
* l'iMac exactement le document que l'app ferait.
*/
const nb = (v) => typeof v === "number" && Number.isFinite(v) ? Math.round(v).toLocaleString("fr-FR").replace(/ /g, " ") : "";
const httpsOk = (u) => typeof u === "string" && /^https:\/\/[^\s"'<>]+$/.test(u);
/** Une image : en ligne (https), ou un fichier de l'iMac déjà vérifié par telegram.mjs (file://). */
const imageOk$1 = (u) => httpsOk(u) || typeof u === "string" && /^file:\/\/\/[^"'<>]+\.(jpe?g|png|webp)$/i.test(u);
const liste = (v) => Array.isArray(v) ? v.map((x) => String(x ?? "").trim()).filter(Boolean) : [];
const COLONNES = [
	["vues", "Vues"],
	["couverture", "Couverture"],
	["likes", "Likes"],
	["commentaires", "Commentaires"],
	["partages", "Partages"],
	["enregistrements", "Enreg."]
];
/** Le tableau post par post : seulement les colonnes qui ont au moins un chiffre. */
function tableauPosts(posts) {
	const cols = COLONNES.filter(([k]) => posts.some((p) => nb(p[k])));
	const st = "border-bottom:.5pt solid var(--soft);padding:1.8mm 1.5mm;";
	return `<table style="width:100%;border-collapse:collapse;font-size:8.8pt">${`<tr><th style="${st}text-align:left;font-weight:500;color:var(--grey)">Publication</th>${cols.map(([, l]) => `<th style="${st}text-align:right;font-weight:500;color:var(--grey)">${esc$2(l)}</th>`).join("")}</tr>`}${posts.map((p) => {
		const titre = [
			p.reseau,
			p.format,
			p.date
		].map((x) => String(x ?? "").trim()).filter(Boolean).join(" · ") || "Publication";
		const cellule = httpsOk(p.lien) ? `<a href="${esc$2(p.lien)}" style="color:var(--ink)">${esc$2(titre)}</a>` : esc$2(titre);
		return `<tr><td style="${st}">${cellule}</td>${cols.map(([k]) => `<td style="${st}text-align:right;font-variant-numeric:tabular-nums">${esc$2(nb(p[k]) || "")}</td>`).join("")}</tr>`;
	}).join("")}</table>`;
}
/** Les contenus : trois images au plus (cadres de même hauteur que les captures des bilans ; la légende sert de texte alternatif). */
function captures(items) {
	return `<div class="shots">` + items.map((c) => `<figure><img src="${esc$2(c.url)}" alt="${esc$2(c.legende ?? "")}"></figure>`).join("") + `</div>`;
}
/** Données d'Alfred → HTML du rapport, ou la raison du refus. */
function renderRapportCollab(input) {
	const d = input && typeof input === "object" ? input : {};
	const marque = String(d.marque ?? "").trim();
	const createur = String(d.createur ?? "").trim();
	if (!marque || !createur) return { erreur: "il manque la marque ou le créateur" };
	const chiffres = (Array.isArray(d.chiffres) ? d.chiffres : []).map((c) => ({
		v: String(c?.valeur ?? "").trim(),
		l: String(c?.libelle ?? "").trim()
	})).filter((c) => c.v && c.l).slice(0, 4);
	const posts = (Array.isArray(d.posts) ? d.posts : []).filter((p) => p && typeof p === "object").slice(0, 12);
	const caps = (Array.isArray(d.captures) ? d.captures : []).filter((c) => imageOk$1(c?.url)).slice(0, 3);
	if (!chiffres.length && !posts.length) return { erreur: "aucun chiffre : le rapport attend les stats de la collab (stats_collab)" };
	const titre = pdfFileTitle("Rapport", `${marque} x ${createur}`);
	const body = pdfMeta([["Créateur", createur], ["Livrables", String(d.livrables ?? "").trim()]]) + (chiffres.length ? pdfSection("Les chiffres clés", pdfKpis(chiffres)) : "") + (posts.length ? pdfSection("Post par post", tableauPosts(posts)) : "") + (caps.length ? pdfSection("Les contenus", captures(caps)) : "") + (liste(d.points_forts).length ? pdfSection("Ce qui a marché", pdfTicks(liste(d.points_forts))) : "") + (liste(d.enseignements).length ? pdfSection("Ce que nous en retenons", pdfTicks(liste(d.enseignements))) : "") + (String(d.suite ?? "").trim() ? pdfSection("Pour la suite", `<p class="lede">${esc$2(String(d.suite).trim())}</p>`) : "");
	return {
		html: pdfShell({
			title: titre,
			eyebrow: "Rapport de collaboration",
			heading: pdfHeading(marque, createur),
			sub: String(d.periode ?? "").trim() || void 0,
			body
		}),
		titre
	};
}
// src/lib/documentTtp.ts
/**
* Les beaux documents de l'agence (demande de Marc, 16 décembre 2026) : idées de contenu, plan
* d'action, proposition, veille. Alfred écrit le fond dans un fichier `.document.json`, ce module
* fait la mise en page : couverture bordeaux, pages claires,
* polices de la charte (Bricolage Grotesque, Playfair Display italique : choix de Marc, ni l'une ni
* l'autre ne « fait IA »).
* Il ne dessine donc jamais lui même, et chaque document sort pareil.
*
* Ce module est aussi exigeant sur le fond : une idée sans accroche ou sans raison d'être de CE
* créateur, une étape sans date, sans responsable ou sans preuve de fin sont refusées, avec la
* liste complète de ce qu'il faut corriger.
*
* Embarqué dans `agents/alfred/contrats.mjs` (npm run alfred:contrats).
*/
const GENRES = {
	idees: "Idées de contenu",
	plan: "Plan d'action",
	proposition: "Proposition",
	veille: "Veille créative",
	bilan: "Bilan de collaboration",
	note: "Note"
};
const obj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : {};
const arr = (v) => Array.isArray(v) ? v.map(obj) : [];
/** Texte propre : pas de tiret long, espaces insécables devant la ponctuation double et les unités. */
const t = (v) => (typeof v === "string" || typeof v === "number" ? String(v) : "").replace(/\s+[—–]\s+/g, ", ").replace(/[—–]/g, "-").trim().replace(/ ([:;!?»€%])/g, "\xA0$1").replace(/(\p{L})'(?=[\p{L}\d«])/gu, "$1’").replace(/« /g, "«\xA0").replace(/(\d) (?=\d{3}\b)/g, "$1 ");
const h = (v) => esc$2(t(v));
/** Un titre : un ou deux mots entre étoiles passent en Playfair italique (« La gourde *oubliée* »). */
const titreH = (v) => h(v).replace(/\*([^*]+)\*/g, "<i>$1</i>");
const lignes = (v) => Array.isArray(v) ? v.map(t).filter(Boolean) : [];
const imageOk = (u) => typeof u === "string" && (/^https:\/\/[^\s"'<>]+$/.test(u) || /^file:\/\/\/[^"'<>]+\.(jpe?g|png|webp)$/i.test(u));
/** Ce qui trahit un document pas fini : un champ à remplir ou un texte d'attente. */
const PAS_FINI = /\[[^\]]{2,40}\]|\bXX+\b|\blorem\b|à compléter|\bTODO\b|\bTBD\b/i;
const CSS = `
:root{--bx:#49060E;--creme:#F4EFEA;--ink:#0B0B0D;--accent:#49060E;--sans:"Bricolage Grotesque","Helvetica Neue",Helvetica,Arial,sans-serif;--ital:"Playfair Display",Georgia,serif}
.wrap{max-width:none;padding:0}
body{font-size:10pt;line-height:1.55}
@page{size:A4;margin:17mm 18mm 19mm;
  @bottom-left{content:"TTP Creators";font-family:"Bricolage Grotesque",Helvetica,Arial,sans-serif;font-size:8.5pt;color:#8a8a86}
  @bottom-right{content:counter(page) " / " counter(pages);font-family:"Bricolage Grotesque",Helvetica,Arial,sans-serif;font-size:7.5pt;letter-spacing:0;color:#8a8a86}}
@page couv{margin:0;@bottom-left{content:none}@bottom-right{content:none}}

.couv{page:couv;position:relative;overflow:hidden;width:210mm;height:297mm;background:var(--bx);color:#fff;
  padding:18mm;display:flex;flex-direction:column;break-after:page}
.couv .photo{position:absolute;right:0;top:0;width:100%;height:150mm;object-fit:cover;object-position:center 25%}
.couv .voile{position:absolute;left:0;top:0;width:100%;height:150.5mm;background:linear-gradient(180deg,rgba(73,6,14,.35) 0,rgba(73,6,14,.1) 45%,#49060E 100%)}
.couv>.haut,.couv>.bloc,.couv>.bas{position:relative}
.couv .haut{display:flex;justify-content:space-between;align-items:flex-start;font-size:9pt}
.couv .haut img{height:17mm;width:auto;display:block}
.couv .bloc{margin-top:auto;padding-bottom:22mm}
.couv .genre{font-size:11pt;margin:0 0 6mm;color:#e9dcd8}
.couv h1{font-family:var(--sans);font-weight:500;font-size:60pt;line-height:1.02;letter-spacing:-.05em;max-width:165mm;color:#fff}
.couv h1.long{font-size:48pt}
h1 i,h2 i,h3 i,.p i,.hook i,.fin i{font-family:var(--ital);font-style:italic;font-weight:500;letter-spacing:-.015em;font-variant-numeric:lining-nums;color:inherit}
.couv h1 i{color:#fff}
.couv .sous{margin:8mm 0 0;font-size:12.5pt;line-height:1.5;max-width:120mm;color:#f1e7e4}
.couv .bas{display:flex;justify-content:space-between;gap:8mm;padding-top:5mm;border-top:.5pt solid rgba(255,255,255,.3);font-size:9pt;color:#f1e7e4}

.part{margin:0 0 13mm}
.part.neuve{break-before:page}
.part>h2{font-weight:500;font-size:20pt;line-height:1.12;letter-spacing:-.035em;margin:0 0 5mm;color:var(--bx);break-after:avoid;text-wrap:balance}
.part p,.etapes .d,.plans figcaption,.raisons dd{text-wrap:pretty}
.part p{margin:0 0 3mm;max-width:142mm;orphans:3;widows:3}
.part .intro{font-weight:500;font-size:13.5pt;line-height:1.4;letter-spacing:-.02em;max-width:155mm;color:var(--ink)}
.source{font-size:8pt;line-height:1.45;color:#6b6b67}
.source a{color:inherit}

.chiffres{display:flex;gap:9mm;margin:0}
.chiffres div{flex:1;border-top:1.2pt solid var(--bx);padding-top:3mm;break-inside:avoid}
.chiffres b{display:block;font-weight:500;font-size:26pt;line-height:1;letter-spacing:-.05em;white-space:nowrap}
.chiffres span{display:block;margin-top:2mm;font-size:8.8pt;line-height:1.4;color:#55554f}

.points{list-style:none;margin:0;padding:0}
.points li{padding:2.7mm 0;border-bottom:.5pt solid var(--soft);break-inside:avoid}
.points li:first-child{border-top:.5pt solid var(--soft)}
.points b{font-weight:600}

table.tab{width:100%;border-collapse:collapse;font-size:9.2pt;line-height:1.45}
.tab th{font-weight:600;text-align:left;padding:0 3mm 2.2mm 0;border-bottom:1pt solid var(--ink);vertical-align:bottom}
.tab td{padding:2.8mm 3mm 2.8mm 0;border-bottom:.5pt solid var(--soft);vertical-align:top}
.tab.court{break-inside:avoid}.tab tr{break-inside:avoid}.tab thead{display:table-header-group}
.tab .num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}

.dit{margin:0 0 13mm;padding:0;break-inside:avoid}
.dit q{quotes:none;display:block;font-family:var(--ital);font-style:italic;font-size:23pt;line-height:1.18;max-width:160mm;text-wrap:balance}
.dit cite{display:block;margin-top:3mm;font-style:normal;font-size:9pt;color:#55554f}

.but{background:var(--creme);border-radius:3mm;padding:9mm 10mm;margin:0 0 13mm;display:flex;justify-content:space-between;align-items:flex-end;gap:10mm;break-inside:avoid}
.but .p{font-weight:500;font-size:20pt;line-height:1.14;letter-spacing:-.04em;margin:1.5mm 0 0;max-width:108mm;text-wrap:balance}
.but small{font-size:9pt;color:#55554f}
.but .m{text-align:right;flex:none}
.but .m b{display:block;font-weight:500;font-size:30pt;line-height:1;letter-spacing:-.05em;color:var(--bx);white-space:nowrap}

.etapes{margin:0;padding:0;list-style:none}
.etapes li{display:grid;grid-template-columns:27mm 1fr 24mm;gap:0 5mm;padding:4mm 0;border-top:.5pt solid var(--soft);break-inside:avoid}
.etapes li:last-child{border-bottom:.5pt solid var(--soft)}
.etapes .q{font-weight:500;font-size:11.5pt;line-height:1.3;letter-spacing:-.025em;color:var(--bx)}
.etapes .a{font-weight:600;font-size:10.5pt;line-height:1.4}
.etapes .d{display:block;font-weight:400;font-size:9.4pt;color:#3c3c39;margin-top:1mm}
.etapes .f{display:flex;gap:2.2mm;font-size:9pt;color:#55554f;margin-top:2mm;line-height:1.45}
.etapes .f i{flex:none;width:3mm;height:3mm;margin-top:.75mm;border:.7pt solid var(--bx);border-radius:.6mm}
.etapes .o{font-size:9.4pt;text-align:right;line-height:1.4}

.idee{break-before:page;break-inside:avoid;height:255mm;display:flex;flex-direction:column}
.idee .tete{display:flex;justify-content:space-between;align-items:baseline;gap:8mm;font-size:9.2pt;color:#55554f;padding-bottom:3mm;border-bottom:.5pt solid var(--soft)}
.idee .tete b{color:var(--bx);font-weight:600}
.idee h3{font-weight:500;font-size:32pt;line-height:1.02;letter-spacing:-.045em;margin:8mm 0 4mm;text-wrap:balance}
.idee .pitch{font-size:10.6pt;line-height:1.5;margin:0;max-width:148mm}
.idee .hook{margin:7mm 0;background:var(--bx);color:#fff;border-radius:3mm;padding:6mm 8mm 6.5mm}
.idee .hook small{display:block;font-size:8.6pt;color:#e9dcd8;margin-bottom:1.6mm}
.idee .hook p{margin:0;font-weight:500;font-size:18pt;line-height:1.2;letter-spacing:-.035em;text-wrap:balance}
/* Les cadres prennent la place qui reste : une idée tient toujours sur sa page. */
.plans{flex:1 1 0;min-height:56mm;max-height:100mm;display:grid;grid-auto-flow:column;grid-auto-columns:1fr;grid-template-rows:minmax(0,1fr) auto;gap:0 5mm}
.plans.trois{max-height:108mm}
.plans figure{display:contents}
.plans .vue{position:relative;min-height:0;background:var(--creme);border-radius:2.5mm;overflow:hidden;display:flex;align-items:center;justify-content:center;padding:9mm 4mm 5mm}
.plans .vue img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.plans .vue em{position:absolute;left:3.4mm;top:3mm;font-style:normal;font-size:7.6pt;color:#6b6b67}
.plans .vue strong{font-weight:500;font-size:12.5pt;line-height:1.2;letter-spacing:-.03em;text-align:center;text-wrap:balance}
.plans.trois .vue strong{font-size:16pt}
.plans .vue u{text-decoration:none;font-size:8pt;color:#8a8a86}
.plans .img strong{position:absolute;left:3mm;right:3mm;bottom:4mm;color:#fff;background:rgba(11,11,13,.62);border-radius:1.5mm;padding:1.5mm 2mm;font-size:11pt}
.plans figcaption{margin-top:2.4mm;font-size:8.8pt;line-height:1.42}
.plans figcaption b{display:block;color:var(--bx);font-weight:600}
.raisons{display:grid;grid-template-columns:1fr 1fr;gap:5mm 9mm;margin:auto 0 0;padding-top:6mm}
.raisons div{border-top:.5pt solid var(--soft);padding-top:2.6mm}
.raisons dt{font-weight:600;font-size:9.2pt;margin:0 0 .8mm}
.raisons dd{margin:0;font-size:9.2pt;line-height:1.45;color:#3c3c39}
.idee .source{margin:4mm 0 0}

.couv.fin{break-before:page;break-after:auto}
.couv.fin .bloc{margin:auto 0;padding:0}
.couv.fin p{margin:0;max-width:150mm;font-weight:500;font-size:33pt;line-height:1.08;letter-spacing:-.055em;text-wrap:balance}
.couv.fin .sous{font-weight:400;font-size:12.5pt;line-height:1.5;letter-spacing:0;margin-top:8mm;max-width:120mm}
.agence{background:var(--creme);border-radius:3mm;padding:8mm 10mm 5mm;margin:0 0 13mm;break-inside:avoid}
.agence h2{font-weight:500;font-size:17pt;line-height:1.15;letter-spacing:-.035em;margin:0 0 4mm;color:var(--bx)}
.agence .points li{border-color:#dfd6ce}.agence .points li:first-child{border-top:0}.agence .points li:last-child{border-bottom:0}
.contenus{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,54mm);gap:6mm}
.contenus figure{margin:0;break-inside:avoid}
.contenus img{display:block;width:100%;height:88mm;object-fit:cover;object-position:top;border-radius:2.5mm;background:var(--creme)}
.contenus figcaption{margin-top:2.4mm;font-size:8.8pt;line-height:1.42}
.couv .marque{display:flex;align-items:center;gap:5mm}
.couv .marque span{font-size:15pt;line-height:1}
.couv .marque .lm{height:13mm;max-width:44mm;width:auto;object-fit:contain;background:#fff;border-radius:2mm;padding:2mm 3mm}
a{color:inherit;text-decoration-color:#b9aaa6;text-underline-offset:.6mm}
@media screen{body{background:#ddd}.corps{background:#fff;width:210mm;margin:0 auto;padding:17mm 18mm}.couv{margin:0 auto}}
`;
const titreIdee = (i) => t(i.titre).replace(/\*/g, "");
function verifierIdee(i, n) {
	const p = [];
	const ou = `idée ${n}${titreIdee(i) ? ` (${titreIdee(i)})` : ""}`;
	const trop = (cle, max) => {
		if (t(i[cle]).length > max) p.push(`${ou} : « ${cle} » trop long (${t(i[cle]).length} caractères, ${max} au plus)`);
	};
	if (!titreIdee(i)) p.push(`${ou} : il manque « titre »`);
	if (!t(i.accroche)) p.push(`${ou} : il manque « accroche », la phrase exacte des 3 premières secondes`);
	if (t(i.pourquoi_lui).length < 30) p.push(`${ou} : « pourquoi_lui » doit dire ce que seul ce créateur peut apporter`);
	if (!t(i.format)) p.push(`${ou} : il manque « format » (réseau et durée)`);
	const plans = arr(i.plans);
	if (plans.length < 3 || plans.length > 4) p.push(`${ou} : « plans » attend 3 ou 4 plans, il y en a ${plans.length}`);
	plans.forEach((pl, k) => {
		if (!t(pl.temps) || !t(pl.image)) p.push(`${ou}, plan ${k + 1} : il faut « temps » et « image » (ce qu'on voit)`);
		if (t(pl.image).length > 100) p.push(`${ou}, plan ${k + 1} : « image » trop long (100 caractères au plus)`);
		if (t(pl.ecran).length > 36) p.push(`${ou}, plan ${k + 1} : « ecran » trop long (36 caractères au plus)`);
	});
	trop("titre", 46);
	trop("pitch", 200);
	trop("accroche", 95);
	for (const c of [
		"pourquoi_lui",
		"marque",
		"tournage",
		"mesure"
	]) trop(c, 180);
	trop("source", 130);
	return p;
}
function pageIdee(i, n, total) {
	const plans = arr(i.plans).map((p) => {
		const photo = imageOk(p.photo) ? p.photo : "";
		return `<figure><div class="vue${photo ? " img" : ""}">` + (photo ? `<img src="${esc$2(photo)}" alt="">` : t(p.cadre) ? `<em>${h(p.cadre)}</em>` : "") + (t(p.ecran) ? `<strong>${h(p.ecran)}</strong>` : photo ? "" : `<u>sans texte</u>`) + `</div><figcaption><b>${h(p.temps)}</b>${h(p.image)}</figcaption></figure>`;
	}).join("");
	const raisons = [
		["Pourquoi ça n'appartient qu'à " + (t(i.createur) || "ce créateur"), i.pourquoi_lui],
		["La place de la marque", i.marque],
		["Le tournage", i.tournage],
		["Ce qu'on mesure", i.mesure]
	].filter(([, v]) => t(v)).map(([l, v]) => `<div><dt>${esc$2(l)}</dt><dd>${h(v)}</dd></div>`).join("");
	return `<article class="idee"><div class="tete"><b>Idée ${n} sur ${total}</b><span>${h(i.format)}</span></div><h3>${titreH(i.titre)}</h3>${t(i.pitch) ? `<p class="pitch">${h(i.pitch)}</p>` : ""}<div class="hook"><small>Les trois premières secondes</small><p>${titreH(i.accroche)}</p></div><div class="plans${arr(i.plans).length === 3 ? " trois" : ""}">${plans}</div><dl class="raisons">${raisons}</dl>` + (t(i.source) ? `<p class="source">D'où vient l'idée : ${h(i.source)}</p>` : "") + `</article>`;
}
/** Une case de tableau ou une légende : un texte, ou { "texte", "lien" } vers la publication. */
function cellule(c) {
	const o = obj(c);
	if (!t(o.texte)) return h(c);
	const lien = String(o.lien ?? "");
	return /^https:\/\/[^\s"'<>]+$/.test(lien) ? `<a href="${esc$2(lien)}">${h(o.texte)}</a>` : h(o.texte);
}
/** Une rubrique → son HTML, ou ce qui ne va pas. */
function rubrique(s, n, logo) {
	const soucis = [];
	const type = t(s.type);
	const ou = `rubrique ${n} (${t(s.titre) || type || "sans titre"})`;
	const titre = t(s.titre) ? `<h2>${titreH(s.titre)}</h2>` : "";
	const source = t(s.source) ? `<p class="source" style="margin-top:3mm">Source : ${h(s.source)}</p>` : "";
	const part = (dedans) => `<section class="part${s.nouvelle_page === true ? " neuve" : ""}">${titre}${dedans}${source}</section>`;
	const intro = t(s.intro) ? `<p>${h(s.intro)}</p>` : "";
	switch (type) {
		case "texte": {
			const ps = (Array.isArray(s.texte) ? lignes(s.texte) : t(s.texte).split(/\n{2,}/)).filter(Boolean);
			if (!ps.length) soucis.push(`${ou} : « texte » est vide`);
			return {
				html: part(ps.map((p, k) => `<p${k === 0 && s.grand === true ? " class=\"intro\"" : ""}>${h(p)}</p>`).join("")),
				soucis
			};
		}
		case "chiffres": {
			const c = arr(s.chiffres);
			if (!c.length || c.length > 4) soucis.push(`${ou} : un à quatre chiffres, il y en a ${c.length}`);
			for (const x of c) {
				if (!t(x.valeur) || !t(x.libelle)) soucis.push(`${ou} : chaque chiffre a une « valeur » et un « libelle »`);
				if (t(x.valeur).length > 10) soucis.push(`${ou} : « ${t(x.valeur)} » est trop long pour un chiffre (10 caractères au plus)`);
			}
			if (!t(s.source)) soucis.push(`${ou} : des chiffres sans « source » (d'où ils viennent, et leur date)`);
			return {
				html: part(intro + `<div class="chiffres">${c.map((x) => `<div><b>${h(x.valeur)}</b><span>${h(x.libelle)}</span></div>`).join("")}</div>`),
				soucis
			};
		}
		case "agence":
		case "points": {
			const li = (Array.isArray(s.points) ? s.points : []).map((p) => (typeof p === "string" ? h(p) : `<b>${h(obj(p).fort)}</b> ${h(obj(p).texte)}`).trim()).filter((x) => x && x !== "<b></b>");
			if (!li.length) soucis.push(`${ou} : « points » est vide`);
			const ul = `<ul class="points">${li.map((x) => `<li>${x}</li>`).join("")}</ul>`;
			if (type === "agence") return {
				html: `<section class="agence"><h2>${titreH(s.titre) || "Ce dont on s’est occupés"}</h2>${ul}</section>`,
				soucis
			};
			return {
				html: part(intro + ul),
				soucis
			};
		}
		case "contenus": {
			const c = arr(s.contenus).filter((x) => imageOk(x.photo));
			if (!c.length || c.length > 3) soucis.push(`${ou} : une à trois images lisibles (« photo » : https, ou un fichier de etat/ qui existe), il y en a ${c.length}`);
			return {
				html: part(intro + `<div class="contenus">${c.map((x) => `<figure><img src="${esc$2(x.photo)}" alt=""><figcaption>${cellule(x)}</figcaption></figure>`).join("")}</div>`),
				soucis
			};
		}
		case "tableau": {
			const col = lignes(s.colonnes);
			const rows = Array.isArray(s.lignes) ? s.lignes.filter(Array.isArray) : [];
			if (col.length < 2 || col.length > 5) soucis.push(`${ou} : deux à cinq « colonnes »`);
			if (!rows.length) soucis.push(`${ou} : « lignes » est vide`);
			if (rows.some((r) => r.length !== col.length)) soucis.push(`${ou} : chaque ligne a autant de cases que de colonnes`);
			const nombre = col.map((_, k) => rows.length > 0 && rows.every((r) => /^[\d\s  .,+-]+[€%kM]?$/.test(t(r[k])) && /\d/.test(t(r[k]))));
			const cl = (k) => nombre[k] ? " class=\"num\"" : "";
			return {
				html: part(intro + `<table class="tab${rows.length < 9 ? " court" : ""}"><thead><tr>${col.map((c, k) => `<th${cl(k)}>${esc$2(c)}</th>`).join("")}</tr></thead><tbody>` + rows.map((r) => `<tr>${r.map((c, k) => `<td${cl(k)}>${cellule(c)}</td>`).join("")}</tr>`).join("") + `</tbody></table>`),
				soucis
			};
		}
		case "citation":
			if (!t(s.texte)) soucis.push(`${ou} : « texte » est vide`);
			return {
				html: `<blockquote class="dit"><q>${h(s.texte)}</q>${t(s.qui) ? `<cite>${h(s.qui)}</cite>` : ""}</blockquote>`,
				soucis
			};
		case "objectif":
			if (!t(s.phrase)) soucis.push(`${ou} : il manque « phrase », l'objectif en une phrase`);
			if (!t(s.mesure) || !t(s.date)) soucis.push(`${ou} : un objectif a une « mesure » (le chiffre à atteindre) et une « date »`);
			if (t(s.mesure).length > 12) soucis.push(`${ou} : « mesure » est trop long (12 caractères au plus)`);
			return {
				html: `<section class="but"><div><small>L'objectif</small><p class="p">${titreH(s.phrase)}</p></div><div class="m"><b>${h(s.mesure)}</b><small>${h(s.date)}</small></div></section>`,
				soucis
			};
		case "etapes": {
			const e = arr(s.etapes);
			if (!e.length) soucis.push(`${ou} : « etapes » est vide`);
			e.forEach((x, k) => {
				const manque = [
					"quand",
					"action",
					"qui",
					"fini_quand"
				].filter((c) => !t(x[c]));
				if (manque.length) soucis.push(`${ou}, étape ${k + 1} : il manque ${manque.map((m) => `« ${m} »`).join(", ")}`);
				if (/^(bient[oô]t|asap|rapidement|d[eè]s que possible|prochainement|plus tard)\b/i.test(t(x.quand))) soucis.push(`${ou}, étape ${k + 1} : « ${t(x.quand)} » n'est pas une date`);
			});
			return {
				html: part(intro + `<ol class="etapes">${e.map((x) => `<li><span class="q">${h(x.quand)}</span><span><span class="a">${h(x.action)}</span>${t(x.detail) ? `<span class="d">${h(x.detail)}</span>` : ""}<span class="f"><i></i><span>Fini quand ${h(x.fini_quand).replace(/^(fini )?quand /i, "")}</span></span></span><span class="o">${h(x.qui)}</span></li>`).join("")}</ol>`),
				soucis
			};
		}
		case "idees": {
			const ids = arr(s.idees);
			if (!ids.length) soucis.push(`${ou} : « idees » est vide`);
			ids.forEach((i, k) => soucis.push(...verifierIdee(i, k + 1)));
			const titres = ids.map((i) => titreIdee(i).toLowerCase());
			if (new Set(titres).size < titres.length) soucis.push(`${ou} : deux idées ont le même titre`);
			return {
				html: ids.map((i, k) => pageIdee(i, k + 1, ids.length)).join(""),
				soucis
			};
		}
		case "suite":
			if (!t(s.texte)) soucis.push(`${ou} : « texte » est vide (la prochaine action)`);
			if (t(s.texte).length > 110) soucis.push(`${ou} : « texte » trop long (110 caractères au plus)`);
			return {
				html: "",
				fin: `<section class="couv fin"><div class="haut"><img src="${esc$2(logo)}" alt="TTP Creators"><span>La suite</span></div><div class="bloc"><p>${titreH(s.texte)}</p>${t(s.note) ? `<p class="sous">${h(s.note)}</p>` : ""}</div><div class="bas"><span>TTP Creators</span><span>partnerships@ttpcreators.pro</span></div></section>`,
				soucis
			};
		default: return {
			html: "",
			soucis: [`${ou} : type « ${type} » inconnu (texte, chiffres, points, tableau, contenus, agence, citation, objectif, etapes, idees, suite)`]
		};
	}
}
/** Les polices de la charte : Bricolage Grotesque partout, Playfair Display italique pour un mot ou deux. */
function polices(c) {
	const face = (nom, style, poids, u) => u && /^(data:font\/ttf;base64,[\w+/=]+|https:\/\/[^\s"'<>()]+)$/.test(u) ? `@font-face{font-family:"${nom}";font-style:${style};font-weight:${poids};font-display:block;src:url("${u}")}` : "";
	return face("Bricolage Grotesque", "normal", "200 800", c.bricolage) + face("Playfair Display", "italic", "500", c.playfair);
}
/** Toutes les phrases du document, pour chercher un texte pas fini. */
const textes = (v) => typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(textes) : [];
/** Données d'Alfred → HTML du document, ou la liste de ce qu'il faut corriger. */
function renderDocumentTtp(input, charte = {}) {
	const d = obj(input);
	const soucis = [];
	const genre = t(d.genre);
	if (!GENRES[genre]) soucis.push(`« genre » inconnu (${Object.keys(GENRES).join(", ")})`);
	if (!t(d.titre)) soucis.push("il manque « titre »");
	if ((t(d.titre) + t(d.titre_italique)).length > 70) soucis.push("le titre de couverture est trop long (70 caractères au plus, « titre_italique » compris)");
	if (!t(d.pour)) soucis.push("il manque « pour » (à qui s'adresse le document)");
	if (t(d.sous_titre).length > 220) soucis.push("« sous_titre » trop long (220 caractères au plus)");
	const logo = imageOk(charte.logo) ? charte.logo : ttpLogoUrl();
	const rubriques = arr(d.rubriques);
	if (!rubriques.length) soucis.push("il manque « rubriques »");
	const types = rubriques.map((r) => t(r.type));
	if (types.filter((x) => x === "suite").length !== 1 || types[types.length - 1] !== "suite") soucis.push("le document finit par une seule rubrique « suite » : la prochaine action, avec sa date");
	if (genre === "idees" && !types.includes("idees")) soucis.push("un document d'idées a une rubrique « idees »");
	if (genre === "plan") {
		for (const x of ["objectif", "etapes"]) if (!types.includes(x)) soucis.push(`un plan d'action a une rubrique « ${x} »`);
	}
	if (genre === "bilan") {
		if (!t(d.marque) || !t(d.createur)) soucis.push("un bilan a une « marque » et un « createur »");
		if (!types.includes("tableau")) soucis.push("un bilan montre, dans un « tableau », ce que la marque avait demandé et ce qui a été livré");
		if (!types.includes("agence")) soucis.push("un bilan a une rubrique « agence » : ce que TTP a fait, avec des faits de cette collab");
		if (!types.includes("chiffres") && t(d.sans_chiffres).length < 30) soucis.push("un bilan sans « chiffres » : dis dans « sans_chiffres » où tu les as cherchés et pourquoi ils manquent (ce texte n'est pas imprimé)");
	}
	const rendues = rubriques.map((r, k) => rubrique(r, k + 1, logo));
	soucis.push(...rendues.flatMap((r) => r.soucis));
	const trou = textes(d).find((x) => PAS_FINI.test(x));
	if (trou) soucis.push(`un texte n'est pas fini : « ${trou.slice(0, 80)} »`);
	if (soucis.length) return { erreur: soucis.join(" ; ") };
	const photo = imageOk(d.photo) ? d.photo : "";
	const long = (t(d.titre) + t(d.titre_italique)).length > 34;
	const titre = pdfFileTitle(GENRES[genre], [t(d.titre), t(d.titre_italique)].filter(Boolean).join(" "));
	const couv = `<section class="couv">${photo ? `<img class="photo" src="${esc$2(photo)}" alt=""><span class="voile"></span>` : ``}<div class="haut"><div class="marque"><img src="${esc$2(logo)}" alt="TTP Creators">${imageOk(d.logo_marque) ? `<span>×</span><img class="lm" src="${esc$2(d.logo_marque)}" alt="">` : ""}</div><span>${esc$2(t(d.date) || docToday())}</span></div><div class="bloc"><p class="genre">${esc$2(GENRES[genre])}</p><h1${long ? " class=\"long\"" : ""}>${h(d.titre)}${t(d.titre_italique) ? ` <i>${h(d.titre_italique)}</i>` : ""}</h1>${t(d.sous_titre) ? `<p class="sous">${h(d.sous_titre)}</p>` : ""}</div><div class="bas"><span>Pour ${h(d.pour)}</span><span>TTP Creators, Lyon et Genève</span></div></section>`;
	return {
		html: docHead(titre, polices(charte) + CSS) + `<body>${couv}<main class="corps">${rendues.map((r) => r.html).join("")}</main>${rendues.map((r) => r.fin ?? "").join("")}</body></html>`,
		titre
	};
}
export { renderContract, renderDocumentTtp, renderRapportCollab };
