/**
 * Contrat d'APPORTEUR D'AFFAIRES (droit français) : TTP Creators, micro-entreprise sans TVA,
 * rémunère une personne qui lui présente des marques ou des clients. Pur (ni React ni
 * Supabase) : la page Contrats s'en sert pour son formulaire, son aperçu et son PDF.
 *
 * Choix structurants (ne pas « simplifier » sans revérifier) :
 *  • Ce n'est PAS un contrat d'agent commercial (art. L134-1 C. com.) : l'apporteur ne
 *    négocie ni ne conclut rien au nom de l'agence. Sans ce verrou, le contrat risque d'être
 *    requalifié, avec l'indemnité de fin de contrat de l'agent (art. L134-12).
 *  • Ce n'est PAS un contrat de travail : aucun lien de subordination (liberté d'organisation,
 *    frais à sa charge). Une phrase ne suffit pas, c'est la réalité qui compte.
 *  • Commission due à la signature d'un contrat avec le client présenté, mais exigible
 *    seulement à l'encaissement effectif par l'agence (et à proportion).
 *  • L'agence en franchise de TVA (art. 293 B du CGI) ne récupère pas la TVA : avec un
 *    apporteur assujetti, on propose par défaut une commission « TVA comprise ».
 *  • Pas de clause attributive de compétence : elle n'est valable qu'entre commerçants
 *    (art. 48 CPC), ce que ni l'agence (activité libérale possible) ni un particulier ne sont.
 *  • Délais de paiement entre professionnels plafonnés (art. L441-10 C. com.) : 60 jours
 *    après la facture ou 45 jours fin de mois ; pénalités et indemnité de 40 €.
 *
 * Chaque article peut être réécrit à la main (clé `txt:<id>` du réglage) : le texte ajusté
 * remplace celui du modèle, et « Remettre le texte du modèle » efface la clé.
 */
import { ajoutsDe, lireReglages, remplir, texteModele, titreModele, variablesAgence, agenceDe, type Agence, type ContractSettings } from "./contractSettings.ts";

export type ApCfg = Record<string, string>;
export type ApFieldType = "text" | "textarea" | "number" | "date" | "select" | "bool";
export type ApField = {
  key: string;
  label: string;
  type: ApFieldType;
  default: string;
  group: string;
  options?: { value: string; label: string }[];
  placeholder?: string;
  help?: string;
  /** Clavier du téléphone. */
  keyboard?: "numeric" | "decimal" | "email";
  /** Champ affiché seulement si… (les autres réglages restent gardés). */
  when?: (c: ApCfg) => boolean;
};

export const AP_GROUPS = ["L'apporteur", "Commission", "Paiement", "Durée", "L'agence", "Signature", "Conditions particulières"] as const;

const isPro = (c: ApCfg) => (c.apporteurStatut ?? "pro") === "pro";
const isPct = (c: ApCfg) => (c.commType ?? "pourcentage") === "pourcentage";

export const AP_FIELDS: ApField[] = [
  // L'apporteur
  { key: "apporteurNom", label: "Nom ou société", type: "text", default: "", group: "L'apporteur", placeholder: "ex Camille Martin ou Studio Nord" },
  {
    key: "apporteurStatut", label: "Statut", type: "select", default: "pro", group: "L'apporteur",
    options: [
      { value: "pro", label: "Professionnel (société, auto-entrepreneur)" },
      { value: "particulier", label: "Particulier (apport occasionnel)" },
    ],
  },
  { key: "apporteurSiret", label: "SIRET ou immatriculation", type: "text", default: "", group: "L'apporteur", placeholder: "ex 123 456 789 00012", keyboard: "numeric", when: isPro },
  { key: "apporteurRepresentant", label: "Représenté par (si société)", type: "text", default: "", group: "L'apporteur", placeholder: "ex Camille Martin, gérante", when: isPro },
  {
    key: "apporteurTva", label: "TVA de l'apporteur", type: "select", default: "franchise", group: "L'apporteur", when: isPro,
    options: [
      { value: "franchise", label: "Pas de TVA (franchise, art. 293 B)" },
      { value: "assujetti", label: "Assujetti à la TVA" },
    ],
  },
  { key: "apporteurAdresse", label: "Adresse", type: "text", default: "", group: "L'apporteur", placeholder: "ex 12 rue de la Paix, 69002 Lyon" },
  { key: "apporteurEmail", label: "E-mail", type: "text", default: "", group: "L'apporteur", placeholder: "ex camille@exemple.fr", keyboard: "email" },
  {
    key: "clientsVises", label: "Clients à présenter", type: "textarea", group: "L'apporteur",
    default: "des marques, annonceurs et agences susceptibles de confier à l'Agence des campagnes avec les créateurs qu'elle représente (influence, contenus UGC, événements)",
    help: "Complète la phrase « Sont visés : … ».",
  },
  { key: "territoire", label: "Territoire", type: "text", default: "France", group: "L'apporteur", placeholder: "ex France" },

  // Commission
  {
    key: "commType", label: "Type de commission", type: "select", default: "pourcentage", group: "Commission",
    options: [
      { value: "pourcentage", label: "Pourcentage" },
      { value: "fixe", label: "Montant fixe" },
    ],
  },
  { key: "commTaux", label: "Taux (%)", type: "number", default: "10", group: "Commission", keyboard: "decimal", when: isPct },
  {
    key: "commAssiette", label: "Calculé sur", type: "select", default: "agence", group: "Commission", when: isPct,
    options: [
      { value: "agence", label: "Ce que gagne l'agence (sa commission)" },
      { value: "total", label: "Le montant total du contrat client" },
    ],
    help: "« Ce que gagne l'agence » exclut la part reversée au créateur.",
  },
  { key: "commFixe", label: "Montant", type: "text", default: "", group: "Commission", placeholder: "ex 300 €", keyboard: "decimal", when: (c) => !isPct(c) },
  {
    key: "commFixeUnite", label: "Versé", type: "select", default: "contrat", group: "Commission", when: (c) => !isPct(c),
    options: [
      { value: "contrat", label: "Par contrat signé" },
      { value: "client", label: "Une fois par client" },
    ],
  },
  {
    key: "commTvaMode", label: "La commission s'entend", type: "select", default: "ttc", group: "Commission",
    when: (c) => isPro(c) && c.apporteurTva === "assujetti",
    options: [
      { value: "ttc", label: "TVA comprise (conseillé)" },
      { value: "ht", label: "Hors taxes, TVA en plus" },
    ],
    help: "L'agence n'a pas de TVA : elle ne la récupère pas.",
  },
  {
    key: "commContrats", label: "Contrats commissionnés", type: "select", default: "periode", group: "Commission",
    options: [
      { value: "periode", label: "Tous ceux signés pendant la période" },
      { value: "premier", label: "Le premier contrat seulement" },
    ],
  },
  { key: "suiteMois", label: "Période après présentation (mois)", type: "number", default: "12", group: "Commission", keyboard: "numeric", help: "Contrats signés avec le client dans ce délai après sa présentation." },

  // Paiement
  {
    key: "delaiPaiement", label: "Délai de paiement", type: "select", default: "30", group: "Paiement",
    options: [
      { value: "15", label: "15 jours" },
      { value: "30", label: "30 jours" },
      { value: "45fdm", label: "45 jours fin de mois" },
    ],
  },

  // Durée
  { key: "dateDebut", label: "Début", type: "date", default: "", group: "Durée", help: "Vide : le jour de la signature." },
  { key: "dureeMois", label: "Durée (mois)", type: "number", default: "12", group: "Durée", keyboard: "numeric" },
  { key: "reconduction", label: "Renouvelé tout seul à la fin (tacite reconduction)", type: "bool", default: "true", group: "Durée" },
  { key: "preavisJours", label: "Préavis pour arrêter (jours)", type: "number", default: "30", group: "Durée", keyboard: "numeric" },
  { key: "confidentialiteAns", label: "Confidentialité après la fin (ans)", type: "number", default: "2", group: "Durée", keyboard: "numeric" },

  // L'agence (prérempli depuis Facturation › Informations émetteur)
  { key: "agenceNom", label: "Nom commercial", type: "text", default: "TTP Creators", group: "L'agence" },
  { key: "agenceEntrepreneur", label: "Nom de l'entrepreneur", type: "text", default: "", group: "L'agence", placeholder: "Prénom Nom", help: "La micro-entreprise est une entreprise individuelle : elle signe à ce nom, suivi de « EI »." },
  { key: "agenceSiret", label: "SIRET", type: "text", default: "", group: "L'agence", keyboard: "numeric" },
  { key: "agenceAdresse", label: "Adresse", type: "text", default: "", group: "L'agence" },
  { key: "agenceEmail", label: "E-mail", type: "text", default: "", group: "L'agence", keyboard: "email" },

  // Signature
  { key: "lieuSignature", label: "Fait à", type: "text", default: "Lyon", group: "Signature" },
  { key: "dateSignature", label: "Le", type: "date", default: "", group: "Signature", help: "Vide : la date s'écrit à la main." },

  // Conditions particulières
  { key: "conditionsParticulieres", label: "Conditions particulières", type: "textarea", default: "", group: "Conditions particulières", placeholder: "ex Par exception, la commission sur le client Nova est de 15 %.", help: "Elles priment sur le reste du contrat." },
];

export function apDefaultConfig(): ApCfg {
  return Object.fromEntries(AP_FIELDS.map((f) => [f.key, f.default]));
}

/** Les champs visibles avec ces réglages. */
export const apVisibleFields = (c: ApCfg, group?: string) => AP_FIELDS.filter((f) => (!group || f.group === group) && (!f.when || f.when(c)));

// ── Lecture des réglages ────────────────────────────────────────────────────────

const TODO = "[à compléter]";
const v = (c: ApCfg, k: string) => (c[k] ?? AP_FIELDS.find((f) => f.key === k)?.default ?? "").trim();
const or = (s: string, fb = TODO) => (s ? s : fb);
/** Valeur d'un réglage (défaut du champ sinon) et repli « [à compléter] » : pour le PDF (src/lib/apporteurContract.ts). */
export const apValue = v;
export const apOr = or;
const num = (c: ApCfg, k: string, fb: number) => {
  const n = parseFloat(v(c, k).replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : fb;
};
const fmtNum = (n: number) => String(n).replace(".", ",");

/** "2027-01-15" → "15 janvier 2027" ; vide si non reconnu. */
export function apDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return "";
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

/** Le montant fixe tel qu'écrit, avec « € » s'il n'a pas d'unité. */
function fixedAmount(c: ApCfg): string {
  const raw = v(c, "commFixe");
  if (!raw) return TODO;
  return /€|eur/i.test(raw) ? raw : `${raw} €`;
}

/** « 10 % de ce que gagne l'agence » / « 300 € par contrat signé ». */
export function commissionSummary(c: ApCfg): string {
  if (isPct(c)) return `${fmtNum(num(c, "commTaux", 10))} % ${v(c, "commAssiette") === "total" ? "du montant du contrat client" : "de la rémunération de l'agence"}`;
  return `${fixedAmount(c)} ${v(c, "commFixeUnite") === "client" ? "par client" : "par contrat signé"}`;
}

const delaiLabel = (c: ApCfg) => {
  const d = v(c, "delaiPaiement");
  return d === "15" ? "quinze jours" : d === "45fdm" ? "quarante-cinq jours fin de mois" : "trente jours";
};

// ── Le texte du contrat ─────────────────────────────────────────────────────────

/** `adjusted` : réécrit pour CE contrat ; `modele` : texte du modèle de l'agence (Contrats › Modèles). */
export type ApArticle = { id: string; title: string; body: string; adjusted: boolean; modele?: boolean };

/** Les articles du modèle (avant tout ajustement à la main), dans l'ordre. */
export function apModelArticles(c: ApCfg): { id: string; title: string; body: string }[] {
  const pro = isPro(c);
  const assujetti = pro && v(c, "apporteurTva") === "assujetti";
  const suite = num(c, "suiteMois", 12);
  const preavis = num(c, "preavisJours", 30);
  const duree = num(c, "dureeMois", 12);
  const confAns = num(c, "confidentialiteAns", 2);
  const premier = v(c, "commContrats") === "premier";

  const montant = isPct(c)
    ? `une commission de ${fmtNum(num(c, "commTaux", 10))} % calculée sur ${
        v(c, "commAssiette") === "total"
          ? "le montant hors taxes du contrat conclu avec le Client"
          : "la rémunération hors taxes que l'Agence perçoit pour son compte au titre du contrat conclu avec le Client, à l'exclusion des sommes qu'elle reverse aux créateurs"
      }`
    : `une commission forfaitaire de ${fixedAmount(c)} ${v(c, "commFixeUnite") === "client" ? "par Client, versée une seule fois quel que soit le nombre de contrats conclus avec lui" : "par contrat conclu avec un Client"}`;

  const tva = !pro
    ? "La commission est versée pour son montant brut. Il appartient à l'Apporteur de la déclarer au titre de ses revenus ; l'Agence déclare les sommes versées lorsque la loi l'exige (art. 240 du CGI)."
    : !assujetti
      ? "L'Apporteur bénéficiant de la franchise en base de TVA, la commission est versée sans TVA."
      : v(c, "commTvaMode") === "ht"
        ? "La commission s'entend hors taxes ; la TVA au taux en vigueur s'y ajoute."
        : "La commission s'entend toutes taxes comprises : l'Agence, non assujettie à la TVA (art. 293 B du CGI), ne la récupère pas.";

  const factu = pro
    ? `L'Apporteur adresse alors à l'Agence une facture comportant les mentions obligatoires (art. L441-9 C. com. et art. 242 nonies A de l'annexe II au CGI)${assujetti ? "" : ", dont la mention « TVA non applicable, art. 293 B du CGI »"}. La commission est payée par virement dans un délai de ${delaiLabel(c)} à compter de la réception de la facture. Tout retard de paiement entraîne, de plein droit, des pénalités au taux appliqué par la Banque centrale européenne à son opération de refinancement la plus récente majoré de dix points, et une indemnité forfaitaire pour frais de recouvrement de 40 € (art. L441-10 C. com.).`
    : `L'Agence établit alors un relevé de commission, que l'Apporteur lui retourne signé. La commission est payée par virement dans un délai de ${delaiLabel(c)} à compter de la réception de ce relevé signé. Tout retard de paiement fait courir les intérêts au taux légal (art. 1231-6 C. civ.).`;

  const debut = apDate(v(c, "dateDebut"));
  const conditions = v(c, "conditionsParticulieres");

  const arts = [
    {
      id: "objet",
      title: "Objet",
      body: `L'Apporteur s'engage à identifier et à présenter à l'Agence des clients susceptibles de conclure un contrat avec elle (ci-après « les Clients »). Sont visés : ${or(v(c, "clientsVises"))}. Territoire : ${or(v(c, "territoire"))}.\nLa mission de l'Apporteur se limite à la mise en relation. La négociation et la conclusion des contrats relèvent de la seule Agence, libre d'y donner suite ou non, sans avoir à s'en justifier.`,
    },
    {
      id: "presentation",
      title: "Présentation des Clients",
      body: "Chaque présentation est faite par écrit (courriel) et indique au moins le nom du Client, la personne à contacter et son besoin. L'Agence en accuse réception dans les huit jours.\nUne présentation n'ouvre droit à commission que si le Client n'était pas déjà en relation avec l'Agence. Dans ce même délai, l'Agence signale, éléments à l'appui, tout Client déjà connu d'elle (échange, devis ou contrat au cours des douze derniers mois). Un Client présenté par plusieurs personnes revient à la première présentation écrite reçue.",
    },
    {
      id: "commission",
      title: "Commission",
      body: `En rémunération de sa mission, l'Apporteur perçoit ${montant}.\nOuvre${premier ? "" : "nt"} droit à commission ${premier ? "le premier contrat conclu" : "les contrats conclus"} entre l'Agence et un Client présenté dans les ${fmtNum(suite)} mois qui suivent sa présentation. ${tva}\nLa commission couvre tous les frais engagés par l'Apporteur pour sa mission, sauf accord écrit préalable de l'Agence. Aucune avance n'est due.`,
    },
    {
      id: "paiement",
      title: "Fait générateur et paiement",
      body: `Le droit à commission naît de la signature d'un contrat entre l'Agence et le Client présenté. La commission n'est exigible qu'après l'encaissement effectif, par l'Agence, des sommes dues par le Client, et à proportion de cet encaissement : en cas de paiement en plusieurs fois, elle est due au fur et à mesure.\nAucune commission n'est due sur les sommes que l'Agence n'encaisse pas (impayé, annulation, avoir). Si une somme déjà commissionnée est rendue au Client, la commission correspondante est déduite des commissions suivantes ou remboursée par l'Apporteur.\nL'Agence informe l'Apporteur de chaque encaissement ouvrant droit à commission et de son montant. ${factu}`,
    },
    {
      id: "duree",
      title: "Durée",
      body: `Le contrat prend effet ${debut ? `le ${debut}` : "le jour de sa signature"} pour une durée de ${fmtNum(duree)} mois. ${
        v(c, "reconduction") === "false"
          ? "Il prend fin à son terme, sans formalité."
          : `Il se renouvelle ensuite par tacite reconduction pour des périodes de même durée, sauf si l'une des Parties y met fin au moins ${fmtNum(preavis)} jours avant l'échéance, par courriel avec accusé de réception ou par lettre recommandée.`
      }`,
    },
    {
      id: "exclusivite",
      title: "Non-exclusivité",
      body: "Le contrat n'est pas exclusif. L'Apporteur reste libre d'apporter des affaires à d'autres entreprises, dans le respect de son obligation de confidentialité. L'Agence reste libre de prospecter elle-même, directement ou avec d'autres apporteurs, tout client et sur tout territoire. Seuls les Clients présentés par l'Apporteur dans les conditions de l'article 2 ouvrent droit à sa commission.",
    },
    {
      id: "independance",
      title: "Indépendance de l'Apporteur",
      body: `L'Apporteur exerce sa mission en toute indépendance : il organise librement son activité, son temps et ses moyens, sans aucun lien de subordination avec l'Agence, et assume seul ses frais, ses obligations fiscales et sociales et ses assurances. Le contrat n'est pas un contrat de travail.\nL'Apporteur n'est ni mandataire ni agent commercial de l'Agence (art. L134-1 C. com.). Il n'a aucun pouvoir pour négocier en son nom, accepter une commande, signer un contrat, encaisser une somme ni engager l'Agence de quelque manière que ce soit. Il ne se présente pas comme salarié, agent ou représentant de l'Agence, et ne fait au Client aucune promesse sur les prix, les créateurs ou les délais sans l'accord écrit de l'Agence.${pro ? " Il déclare être régulièrement immatriculé et à jour de ses obligations déclaratives et sociales." : ""}`,
    },
    {
      id: "confidentialite",
      title: "Confidentialité",
      body: `Chaque Partie garde confidentielles les informations reçues de l'autre au titre du contrat, notamment les clients, les créateurs représentés, les tarifs, les conditions commerciales et le montant des commissions. Elle ne les utilise que pour exécuter le contrat et ne les communique à personne sans accord écrit. Cette obligation vaut pendant le contrat et ${fmtNum(confAns)} an${confAns > 1 ? "s" : ""} après sa fin. Elle ne vise pas les informations publiques ni celles dont la communication est exigée par la loi ou une autorité.`,
    },
    {
      id: "loyaute",
      title: "Loyauté et données personnelles",
      body: "L'Apporteur s'interdit de proposer ou de verser au Client, ou à ses représentants, un avantage quelconque pour obtenir la conclusion d'un contrat, et de lui rétrocéder tout ou partie de sa commission.\nLes coordonnées transmises par l'Apporteur doivent avoir été obtenues et communiquées de façon licite. Chaque Partie traite les données personnelles reçues conformément au règlement (UE) 2016/679 (RGPD) et à la loi Informatique et Libertés, pour la seule exécution du contrat.",
    },
    {
      id: "resiliation",
      title: "Résiliation",
      body: `Chaque Partie peut mettre fin au contrat à tout moment, sans avoir à se justifier, avec un préavis de ${fmtNum(preavis)} jours, par courriel avec accusé de réception ou par lettre recommandée.\nEn cas de manquement grave d'une Partie à ses obligations, l'autre peut résilier le contrat de plein droit quinze jours après une mise en demeure restée sans effet (art. 1224 et 1225 C. civ.).\nLa fin du contrat, pour quelque cause que ce soit, n'ouvre droit à aucune indemnité. Restent dues, au fur et à mesure des encaissements, les commissions sur les contrats conclus avec un Client présenté avant la fin du contrat, dans le délai prévu à l'article 3.`,
    },
    {
      id: "litiges",
      title: "Droit applicable et litiges",
      body: "Le contrat est régi par le droit français. En cas de désaccord, les Parties cherchent d'abord une solution amiable. À défaut, le litige est porté devant la juridiction compétente selon les règles de droit commun.",
    },
  ];
  if (conditions) arts.push({ id: "conditions", title: "Conditions particulières", body: `${conditions}\nLes présentes conditions particulières prévalent sur toute stipulation contraire du contrat.` });
  return arts;
}

/** La clé qui garde le texte ajusté d'un article. */
export const apTxtKey = (id: string) => `txt:${id}`;

/** Clé du réglage qui garde la copie des modèles prise quand le contrat a été fait. */
export const AP_REGLAGES_KEY = "__reglages";

/** Les réglages communs qui s'appliquent : ceux passés, sinon la copie gardée dans le contrat. */
export function apReglages(c: ApCfg, reglages?: ContractSettings | null): ContractSettings | null {
  if (reglages) return reglages;
  return c[AP_REGLAGES_KEY] ? lireReglages(c[AP_REGLAGES_KEY]) : null;
}

/** L'agence de ce contrat : la fiche (Contrats › Modèles), puis ce qui a été tapé dans ce contrat. */
export function apAgence(c: ApCfg, reglages?: ContractSettings | null): Agence {
  const ag = agenceDe(apReglages(c, reglages));
  const own: Partial<Agence> = { nomCommercial: v(c, "agenceNom"), entrepreneur: v(c, "agenceEntrepreneur"), siret: v(c, "agenceSiret"), adresse: v(c, "agenceAdresse"), email: v(c, "agenceEmail"), villeSignature: v(c, "lieuSignature") };
  for (const [k, x] of Object.entries(own) as [keyof Agence, string][]) if (x) ag[k] = x;
  return ag;
}

/** Valeurs des variables ({apporteurNom}, {commission}…) pour ce contrat. */
export function apVars(c: ApCfg, reglages?: ContractSettings | null): Record<string, string> {
  const ag = apAgence(c, reglages);
  return {
    ...variablesAgence(ag),
    apporteurNom: or(v(c, "apporteurNom")),
    commission: commissionSummary(c),
    dureeMois: fmtNum(num(c, "dureeMois", 12)),
    suiteMois: fmtNum(num(c, "suiteMois", 12)),
    preavisJours: fmtNum(num(c, "preavisJours", 30)),
  };
}

/**
 * Les articles tels qu'ils s'imprimeront : texte ajusté pour ce contrat, sinon modèle de
 * l'agence (Contrats › Modèles), sinon celui du modèle d'origine ; puis les articles ajoutés à
 * tous les contrats d'apport. `adjusted` : le texte n'est plus celui d'origine.
 */
/**
 * Les articles dont le texte se CALCULE avec les champs du contrat (commission, durée, clients
 * visés, paiement…) : trouvés en faisant varier chaque champ. Un texte modèle unique y figerait
 * les valeurs d'un seul contrat : ils ne s'ajustent que contrat par contrat (titre réglable pour tous).
 */
export const AP_CALCULES: ReadonlySet<string> = (() => {
  const base = apDefaultConfig();
  const valeurs = (f: ApField): string[] => {
    if (f.type === "bool") return ["true", "false"];
    if (f.type === "select") return (f.options ?? []).map((o) => o.value);
    if (f.type === "number") return [String(Number(f.default || 1) + 7), "3"];
    if (f.type === "date") return ["2027-03-04"];
    return ["Zz Essai", "Yy Autre"];
  };
  const vus = new Map<string, Set<string>>();
  const noter = (c: ApCfg) => {
    for (const a of apModelArticles(c)) (vus.get(a.id) ?? vus.set(a.id, new Set()).get(a.id)!).add(a.body);
  };
  noter(base);
  for (const f of AP_FIELDS) for (const v of valeurs(f)) noter({ ...base, [f.key]: v });
  return new Set([...vus].filter(([, t]) => t.size > 1).map(([id]) => id));
})();

export function apArticles(c: ApCfg, reglages?: ContractSettings | null): ApArticle[] {
  const R = apReglages(c, reglages);
  const vars = apVars(c, R);
  const arts = apModelArticles(c).map((a) => {
    const own = (c[apTxtKey(a.id)] ?? "").trim();
    const modele = AP_CALCULES.has(a.id) ? undefined : texteModele(R, "apporteur", a.id);
    const titre = (c[apTxtKey(`${a.id}#titre`)] ?? "").trim() || titreModele(R, "apporteur", a.id) || a.title;
    return { ...a, title: titre, body: remplir(own || modele || a.body, vars), adjusted: !!own, modele: !own && !!modele };
  });
  const ajouts = ajoutsDe(R, "apporteur").map((x) => {
    const id = `+${x.id}`;
    const own = (c[apTxtKey(id)] ?? "").trim();
    return { id, title: (c[apTxtKey(`${id}#titre`)] ?? "").trim() || x.titre, body: remplir(own || x.texte, vars), adjusted: !!own, modele: !own };
  });
  const cond = arts.findIndex((a) => a.id === "conditions");
  return cond >= 0 ? [...arts.slice(0, cond), ...ajouts, ...arts.slice(cond)] : [...arts, ...ajouts];
}

/** Le bloc « Entre les soussignés ». */
export function apParties(c: ApCfg, reglages?: ContractSettings | null): { agence: string; apporteur: string } {
  // L'agence : ce qui est tapé dans ce contrat, sinon la fiche de Contrats › Modèles.
  const ag = apAgence(c, reglages);
  const agence = `${or(ag.entrepreneur)}, entrepreneur individuel (EI) exerçant sous le nom commercial ${or(ag.nomCommercial, "TTP Creators")}, en micro-entreprise, immatriculé sous le numéro SIRET ${or(ag.siret)}, domicilié ${or(ag.adresse)}${ag.email ? ` (${ag.email})` : ""}. TVA non applicable, art. 293 B du CGI.`;
  const nom = or(v(c, "apporteurNom"));
  const mail = v(c, "apporteurEmail") ? ` (${v(c, "apporteurEmail")})` : "";
  const apporteur = isPro(c)
    ? `${nom}, immatriculé(e) sous le numéro ${or(v(c, "apporteurSiret"))}, dont l'adresse est ${or(v(c, "apporteurAdresse"))}${mail}${v(c, "apporteurRepresentant") ? `, représenté(e) par ${v(c, "apporteurRepresentant")}` : ""}.`
    : `${nom}, agissant en qualité de particulier, demeurant ${or(v(c, "apporteurAdresse"))}${mail}.`;
  return { agence, apporteur };
}

export const AP_PREAMBULE =
  "L'Agence représente des créateurs de contenu et des sportifs et conclut pour eux des partenariats avec des marques. L'Apporteur dispose d'un réseau de relations professionnelles. Les Parties souhaitent que l'Apporteur présente des clients à l'Agence, dans les conditions ci-après.\nLe présent contrat est un contrat d'apport d'affaires. Il ne constitue ni un contrat de travail, ni un contrat d'agent commercial, ni un mandat.";

/** L'essentiel du contrat, en tête du document. */
export function apTerms(c: ApCfg): { l: string; v: string }[] {
  const pro = isPro(c);
  return [
    { l: "Apporteur", v: or(v(c, "apporteurNom")) },
    { l: "Statut", v: pro ? "Professionnel" : "Particulier" },
    { l: "Commission", v: commissionSummary(c) },
    { l: "Période", v: `${fmtNum(num(c, "suiteMois", 12))} mois après présentation` },
    { l: "Exigible", v: "À l'encaissement par l'Agence" },
    { l: "Paiement", v: `Virement à ${delaiLabel(c).replace("quinze", "15").replace("trente", "30").replace("quarante-cinq", "45")}` },
    { l: "Durée", v: `${fmtNum(num(c, "dureeMois", 12))} mois${v(c, "reconduction") === "false" ? "" : ", renouvelable"}` },
    { l: "Exclusivité", v: "Aucune" },
  ];
}

/** Référence imprimée : TTP-AA-2026-123 (stable pour un même apporteur). */
export function apRef(c: ApCfg, year = new Date().getFullYear()): string {
  const name = v(c, "apporteurNom") || "apporteur";
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 900;
  return `TTP-AA-${year}-${String(100 + h).padStart(3, "0")}`;
}

export const AP_TITLE = "Contrat d'apporteur d'affaires";

/** Le texte brut du contrat (bouton « Copier »). */
export function apporteurText(c: ApCfg, reglages?: ContractSettings | null): string {
  const { agence, apporteur } = apParties(c, reglages);
  return [
    AP_TITLE.toUpperCase(),
    `Réf. ${apRef(c)}`,
    "",
    "ENTRE LES SOUSSIGNÉS :",
    agence,
    "Ci-après « l'Agence »,",
    "ET",
    apporteur,
    "Ci-après « l'Apporteur ».",
    "",
    "PRÉAMBULE",
    AP_PREAMBULE,
    "",
    ...apTerms(c).map((t) => `• ${t.l} : ${t.v}`),
    "",
    ...apArticles(c, reglages).flatMap((a, i) => [`Article ${i + 1}. ${a.title}`, a.body, ""]),
    `Fait à ${or(v(c, "lieuSignature"), "…")}, le ${apDate(v(c, "dateSignature")) || "…"}, en deux exemplaires.`,
    "Pour l'Agence / Pour l'Apporteur",
  ].join("\n");
}
