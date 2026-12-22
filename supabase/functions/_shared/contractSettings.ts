/**
 * Réglages communs à tous les contrats (Marque × Créateur, UGC, représentation, apporteur) :
 * la fiche de l'agence, les textes d'articles réécrits « pour tous les contrats », les articles
 * ajoutés partout et l'historique des changements (avec retour en arrière).
 *
 * Rangés dans le blob agence, clé `contractSettings`. La page Contrats › Modèles les règle, et
 * Alfred aussi, avec les outils `modeles_contrats` et `modifier_modele_contrat` du connecteur
 * (après le « oui » de Marc). Logique pure (ni React ni Supabase), testée, partagée par l'app
 * et le connecteur.
 *
 * Priorité d'un texte d'article : ajusté pour CE contrat > modèle de l'agence > texte d'origine.
 * Les textes acceptent des variables entre accolades ({marque}, {montant}…) : voir VARIABLES.
 */

export const CONTRACT_SETTINGS_KEY = "contractSettings";

export const CT_KINDS = ["marque", "ugc", "repr", "apporteur"] as const;
export type CtKind = (typeof CT_KINDS)[number];
export const CT_KIND_LABEL: Record<CtKind, string> = {
  marque: "Marque × Créateur",
  ugc: "Contrat UGC",
  repr: "Représentation",
  apporteur: "Apporteur d'affaires",
};
export const isCtKind = (v: unknown): v is CtKind => typeof v === "string" && (CT_KINDS as readonly string[]).includes(v);

// ─── La fiche de l'agence ────────────────────────────────────────────────────

export type Agence = {
  nomCommercial: string;
  entrepreneur: string;
  siret: string;
  adresse: string;
  email: string;
  emailPartenariats: string;
  telephone: string;
  site: string;
  accroche: string;
  villeSignature: string;
  villeTribunal: string;
};
export type AgenceCle = keyof Agence;

export const AGENCE_CHAMPS: { key: AgenceCle; label: string; placeholder?: string; help?: string; keyboard?: "numeric" | "email" | "tel" }[] = [
  { key: "nomCommercial", label: "Nom commercial", placeholder: "TTP Creators" },
  { key: "entrepreneur", label: "Nom de l'entrepreneur", placeholder: "Prénom Nom", help: "La micro-entreprise est une entreprise individuelle : c'est l'entrepreneur qui signe." },
  { key: "siret", label: "SIRET", keyboard: "numeric" },
  { key: "adresse", label: "Adresse", placeholder: "Numéro, rue, code postal, ville" },
  { key: "email", label: "E-mail de contact", keyboard: "email" },
  { key: "emailPartenariats", label: "E-mail des partenariats", keyboard: "email", help: "L'adresse que les talents affichent sur leurs profils (contrat de représentation)." },
  { key: "telephone", label: "Téléphone", keyboard: "tel" },
  { key: "site", label: "Site", placeholder: "ttpcreators.pro" },
  { key: "accroche", label: "Sous le nom, en tête des contrats", placeholder: "Talent management · Lyon et Genève" },
  { key: "villeSignature", label: "Ville de signature (« Fait à »)", placeholder: "Lyon" },
  { key: "villeTribunal", label: "Ville des tribunaux en cas de litige", placeholder: "Lyon" },
];

export const AGENCE_DEFAUT: Agence = {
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
  villeTribunal: "Lyon",
};

const A_COMPLETER = "[à compléter]";
const ou = (s: string, repli = A_COMPLETER) => (s.trim() ? s.trim() : repli);

// ─── Les réglages ────────────────────────────────────────────────────────────

export type ArticleAjoute = { id: string; titre: string; texte: string };
export type Changement = {
  id: string;
  ts: number;
  /** Qui : Marc, Gianni, Alfred… */
  par: string;
  /** « agence.siret », « marque:paiement », « marque:paiement#titre », « marque:+a1b2 » (article ajouté). */
  quoi: string;
  avant: string;
  apres: string;
};
export type ContractSettings = {
  agence: Partial<Agence>;
  /** Textes réécrits pour tous les contrats d'un type : id d'article → texte (`id#titre` → titre). */
  textes: Partial<Record<CtKind, Record<string, string>>>;
  ajouts: Partial<Record<CtKind, ArticleAjoute[]>>;
  historique: Changement[];
};

export const TEXTE_MAX = 6000;
export const TITRE_MAX = 120;
/** Une valeur de l'historique : un texte, ou un article ajouté entier en JSON (titre + texte). */
const HISTO_MAX = TEXTE_MAX + TITRE_MAX + 64;
export const AJOUTS_MAX = 12;
export const HISTORIQUE_MAX = 80;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, max) : "");

/** Réglages lus du blob (ou d'une copie gardée dans un contrat), nettoyés : jamais d'erreur. */
export function lireReglages(raw: unknown): ContractSettings {
  let o: unknown = raw;
  if (typeof raw === "string") {
    try {
      o = JSON.parse(raw);
    } catch {
      o = null;
    }
  }
  const r = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
  const agence: Partial<Agence> = {};
  const ra = (r.agence && typeof r.agence === "object" ? r.agence : {}) as Record<string, unknown>;
  for (const f of AGENCE_CHAMPS) {
    const v = str(ra[f.key], 300);
    if (v) agence[f.key] = v;
  }
  const textes: ContractSettings["textes"] = {};
  const ajouts: ContractSettings["ajouts"] = {};
  const rt = (r.textes && typeof r.textes === "object" ? r.textes : {}) as Record<string, unknown>;
  const rj = (r.ajouts && typeof r.ajouts === "object" ? r.ajouts : {}) as Record<string, unknown>;
  for (const k of CT_KINDS) {
    const t = (rt[k] && typeof rt[k] === "object" ? rt[k] : {}) as Record<string, unknown>;
    const clean: Record<string, string> = {};
    for (const [id, v] of Object.entries(t)) {
      const val = str(v, id.endsWith("#titre") ? TITRE_MAX : TEXTE_MAX);
      if (val && /^[\w-]{1,64}(#titre)?$/.test(id)) clean[id] = val;
    }
    if (Object.keys(clean).length) textes[k] = clean;
    const list = Array.isArray(rj[k]) ? (rj[k] as unknown[]) : [];
    const a = list
      .map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}))
      .map((x) => ({ id: str(x.id, 24), titre: str(x.titre, TITRE_MAX), texte: str(x.texte, TEXTE_MAX) }))
      .filter((x) => x.id && x.titre && x.texte)
      .slice(0, AJOUTS_MAX);
    if (a.length) ajouts[k] = a;
  }
  const historique = (Array.isArray(r.historique) ? r.historique : [])
    .map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}))
    .map((x) => ({ id: str(x.id, 24), ts: Number(x.ts) || 0, par: str(x.par, 40) || "?", quoi: str(x.quoi, 100), avant: str(x.avant, HISTO_MAX), apres: str(x.apres, HISTO_MAX) }))
    .filter((x) => x.id && x.quoi)
    .slice(0, HISTORIQUE_MAX);
  return { agence, textes, ajouts, historique };
}

/** La fiche complète : valeurs par défaut < repli (ex. Facturation › Informations émetteur) < réglages. */
export function agenceDe(s: ContractSettings | null | undefined, repli: Partial<Agence> = {}): Agence {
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
export function agencePartie(a: Agence): string {
  return `${ou(a.entrepreneur)}, entrepreneur individuel (EI) exerçant sous le nom commercial ${ou(a.nomCommercial, "TTP Creators")}, en micro-entreprise, immatriculé sous le numéro SIRET ${ou(a.siret)}, domicilié ${ou(a.adresse)}${a.email ? ` (${a.email})` : ""}. TVA non applicable, art. 293 B du CGI.`;
}

/** Sous « Pour l'Agence » : « Prénom Nom EI » puis le nom commercial. */
export function agenceSignataire(a: Agence): string {
  return [a.entrepreneur.trim() ? `${a.entrepreneur.trim()} EI` : "", ou(a.nomCommercial, "TTP Creators")].filter(Boolean).join("\n");
}

/** Pied de page : nom · adresse · e-mail · site. */
export function agencePied(a: Agence): string {
  return [a.nomCommercial, a.adresse, a.email, a.site].map((x) => x.trim()).filter(Boolean).join(" · ");
}

// ─── Variables ───────────────────────────────────────────────────────────────

/** Variables qu'un texte d'article peut contenir, par type de contrat (le reste est remplacé par le moteur). */
export const VARIABLES: Record<CtKind, { cle: string; sens: string }[]> = {
  marque: [
    { cle: "marque", sens: "nom de la marque" },
    { cle: "createur", sens: "nom du créateur" },
    { cle: "montant", sens: "montant du contrat" },
    { cle: "livrables", sens: "livrables" },
    { cle: "duree", sens: "durée du contrat" },
    { cle: "duree_droits", sens: "durée de la cession de droits" },
    { cle: "territoire", sens: "territoire" },
    { cle: "commission", sens: "commission TTP en %" },
    { cle: "agence", sens: "nom commercial de l'agence" },
    { cle: "ville_tribunal", sens: "ville des tribunaux" },
    { cle: "ville_signature", sens: "ville de signature" },
  ],
  ugc: [],
  repr: [
    { cle: "talentNom", sens: "nom du talent" },
    { cle: "dateDebut", sens: "date de début" },
    { cle: "dateFin", sens: "date de fin" },
    { cle: "dureeMois", sens: "durée en mois" },
    { cle: "commUniforme", sens: "commission (taux unique)" },
    { cle: "preavisJours", sens: "préavis en jours" },
    { cle: "emailAgence", sens: "e-mail des partenariats" },
    { cle: "agence", sens: "nom commercial de l'agence" },
    { cle: "ville_tribunal", sens: "ville des tribunaux" },
    { cle: "ville_signature", sens: "ville de signature" },
  ],
  apporteur: [
    { cle: "apporteurNom", sens: "nom de l'apporteur" },
    { cle: "commission", sens: "commission (résumé)" },
    { cle: "dureeMois", sens: "durée en mois" },
    { cle: "suiteMois", sens: "mois couverts après la présentation" },
    { cle: "preavisJours", sens: "préavis en jours" },
    { cle: "agence", sens: "nom commercial de l'agence" },
    { cle: "ville_tribunal", sens: "ville des tribunaux" },
    { cle: "ville_signature", sens: "ville de signature" },
  ],
};
VARIABLES.ugc = VARIABLES.marque.map((v) => (v.cle === "marque" ? { cle: "marque", sens: "nom du client" } : v));

/** Variables communes à tous les contrats, tirées de la fiche de l'agence. */
export function variablesAgence(a: Agence): Record<string, string> {
  return { agence: a.nomCommercial, ville_tribunal: a.villeTribunal, ville_signature: a.villeSignature, emailAgence: a.emailPartenariats };
}

/** Remplace {cle} par sa valeur quand on la connaît (les autres accolades restent telles quelles). */
export function remplir(texte: string, vars: Record<string, string | undefined>): string {
  return texte.replace(/\{(\w+)\}/g, (m, k: string) => {
    const v = vars[k];
    return v === undefined || v === "" ? m : v;
  });
}

// ─── Lire un texte ───────────────────────────────────────────────────────────

/** Texte de l'article réécrit pour tous les contrats de ce type, s'il y en a un. */
export function texteModele(s: ContractSettings | null | undefined, type: CtKind, id: string): string | undefined {
  return s?.textes?.[type]?.[id] || undefined;
}
export function titreModele(s: ContractSettings | null | undefined, type: CtKind, id: string): string | undefined {
  return s?.textes?.[type]?.[`${id}#titre`] || undefined;
}
export function ajoutsDe(s: ContractSettings | null | undefined, type: CtKind): ArticleAjoute[] {
  return s?.ajouts?.[type] ?? [];
}

/** Clé d'un texte ajusté pour UN contrat, dans ses réglages (même convention partout). */
export const txtKey = (id: string) => `txt:${id}`;

/**
 * Ce qu'un contrat garde des réglages au moment où il est fait (fiche de l'agence + textes de
 * son type) : relu plus tard, il s'imprime tel qu'il a été généré, même si les modèles changent.
 */
export function copiePourContrat(s: ContractSettings, type: CtKind, agence: Agence): string {
  return JSON.stringify({ agence, textes: { [type]: s.textes[type] ?? {} }, ajouts: { [type]: s.ajouts[type] ?? [] }, historique: [] });
}

// ─── Modifier ────────────────────────────────────────────────────────────────

export type Modification =
  | { op: "agence"; champ: AgenceCle; valeur: string }
  | { op: "texte"; type: CtKind; id: string; texte: string | null; titre?: boolean }
  | { op: "ajouter"; type: CtKind; titre: string; texte: string; id?: string }
  | { op: "retirer"; type: CtKind; id: string }
  | { op: "revenir"; changement: string };

const nouvelId = () => Math.random().toString(36).slice(2, 10);

function changer(s: ContractSettings, quoi: string, avant: string, apres: string, par: string, ts: number): ContractSettings {
  const c: Changement = { id: nouvelId(), ts, par: par.trim().slice(0, 40) || "?", quoi, avant: avant.slice(0, HISTO_MAX), apres: apres.slice(0, HISTO_MAX) };
  return { ...s, historique: [c, ...s.historique].slice(0, HISTORIQUE_MAX) };
}

/** Valeur actuelle de ce que désigne `quoi` (pour l'historique et le retour en arrière). */
function valeurDe(s: ContractSettings, quoi: string): string {
  const m = /^agence\.(\w+)$/.exec(quoi);
  if (m) return String(s.agence[m[1] as AgenceCle] ?? "");
  const t = /^(\w+):\+([\w-]+)$/.exec(quoi);
  if (t && isCtKind(t[1])) {
    const a = (s.ajouts[t[1]] ?? []).find((x) => x.id === t[2]);
    return a ? JSON.stringify({ titre: a.titre, texte: a.texte }) : "";
  }
  const x = /^(\w+):([\w-]+(?:#titre)?)$/.exec(quoi);
  if (x && isCtKind(x[1])) return s.textes[x[1]]?.[x[2]] ?? "";
  return "";
}

function poser(s: ContractSettings, quoi: string, valeur: string): ContractSettings | string {
  const m = /^agence\.(\w+)$/.exec(quoi);
  if (m) {
    if (!AGENCE_CHAMPS.some((f) => f.key === m[1])) return `Champ inconnu : ${m[1]}.`;
    const agence = { ...s.agence };
    if (valeur.trim()) agence[m[1] as AgenceCle] = valeur.trim().slice(0, 300);
    else delete agence[m[1] as AgenceCle];
    return { ...s, agence };
  }
  const t = /^(\w+):\+([\w-]+)$/.exec(quoi);
  if (t && isCtKind(t[1])) {
    const type = t[1];
    const list = (s.ajouts[type] ?? []).filter((x) => x.id !== t[2]);
    let next = list;
    if (valeur) {
      let o: { titre?: unknown; texte?: unknown } = {};
      try {
        o = JSON.parse(valeur);
      } catch {
        return "Article ajouté illisible.";
      }
      const titre = str(o.titre, TITRE_MAX);
      const texte = str(o.texte, TEXTE_MAX);
      if (!titre || !texte) return "Un article ajouté a besoin d'un titre et d'un texte.";
      const old = (s.ajouts[type] ?? []).findIndex((x) => x.id === t[2]);
      const item = { id: t[2], titre, texte };
      next = [...list];
      next.splice(old >= 0 ? old : next.length, 0, item);
      if (next.length > AJOUTS_MAX) return `${AJOUTS_MAX} articles ajoutés au plus par type de contrat.`;
    }
    const ajouts = { ...s.ajouts, [type]: next };
    if (!next.length) delete ajouts[type];
    return { ...s, ajouts };
  }
  const x = /^(\w+):([\w-]+(?:#titre)?)$/.exec(quoi);
  if (x && isCtKind(x[1])) {
    const type = x[1];
    const cur = { ...(s.textes[type] ?? {}) };
    const max = x[2].endsWith("#titre") ? TITRE_MAX : TEXTE_MAX;
    const v = valeur.replace(/\r\n?/g, "\n").trim();
    if (v.length > max) return `Texte trop long (${max} caractères au plus).`;
    if (v) cur[x[2]] = v;
    else delete cur[x[2]];
    const textes = { ...s.textes, [type]: cur };
    if (!Object.keys(cur).length) delete textes[type];
    return { ...s, textes };
  }
  return `Je ne sais pas modifier « ${quoi} ».`;
}

/**
 * Applique une modification et la note dans l'historique. `texte: null` (ou vide) remet le
 * texte d'origine ; `revenir` rétablit ce qu'il y avait avant un changement de l'historique.
 */
export function modifierReglages(
  s: ContractSettings,
  m: Modification,
  par: string,
  ts = Date.now(),
): { reglages: ContractSettings; quoi: string; avant: string; apres: string } | { erreur: string } {
  let quoi: string;
  let valeur: string;
  if (m.op === "agence") {
    quoi = `agence.${m.champ}`;
    valeur = m.valeur ?? "";
  } else if (m.op === "texte") {
    if (!/^[\w-]{1,64}$/.test(m.id)) return { erreur: `Article inconnu : ${m.id}.` };
    quoi = `${m.type}:${m.id}${m.titre ? "#titre" : ""}`;
    valeur = m.texte ?? "";
  } else if (m.op === "ajouter") {
    const id = m.id && /^[\w-]{1,24}$/.test(m.id) ? m.id : nouvelId();
    quoi = `${m.type}:+${id}`;
    valeur = JSON.stringify({ titre: m.titre, texte: m.texte });
  } else if (m.op === "retirer") {
    quoi = `${m.type}:+${m.id}`;
    if (!valeurDe(s, quoi)) return { erreur: `Article ajouté introuvable : ${m.id}.` };
    valeur = "";
  } else {
    const c = s.historique.find((h) => h.id === m.changement);
    if (!c) return { erreur: `Changement introuvable dans l'historique : ${m.changement}.` };
    quoi = c.quoi;
    valeur = c.avant;
  }
  const avant = valeurDe(s, quoi);
  const next = poser(s, quoi, valeur);
  if (typeof next === "string") return { erreur: next };
  const apres = valeurDe(next, quoi);
  if (apres === avant) return { erreur: "Rien ne change : c'est déjà ce texte." };
  return { reglages: changer(next, quoi, avant, apres, par, ts), quoi, avant, apres };
}

/** « marque:paiement#titre » → « Marque × Créateur · titre de l'article paiement ». */
export function libelleQuoi(quoi: string, titreArticle?: (type: CtKind, id: string) => string | undefined): string {
  const m = /^agence\.(\w+)$/.exec(quoi);
  if (m) return `Agence · ${AGENCE_CHAMPS.find((f) => f.key === m[1])?.label ?? m[1]}`;
  const t = /^(\w+):\+([\w-]+)$/.exec(quoi);
  if (t && isCtKind(t[1])) return `${CT_KIND_LABEL[t[1]]} · article ajouté`;
  const x = /^(\w+):([\w-]+)(#titre)?$/.exec(quoi);
  if (x && isCtKind(x[1])) return `${CT_KIND_LABEL[x[1]]} · ${x[3] ? "titre de " : ""}« ${titreArticle?.(x[1], x[2]) ?? x[2]} »`;
  return quoi;
}
