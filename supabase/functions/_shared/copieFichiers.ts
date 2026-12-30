// ============================================================================
// _shared/copieFichiers.ts : la copie des fichiers de l'agence dans Google Drive (demande de
// Marc, 29 décembre 2026) : où va chaque fichier, sous quel nom, ce qui n'est pas copié, quels
// mails lire, et la phrase d'état de Paramètres. Logique pure, testée.
// Lecture, envoi et registre : copie-fichiers/index.ts.
// ============================================================================

export const COPIE_FICHIERS_KEY = "copieFichiers";
/** Le dossier que l'app crée dans Drive. Marc peut le déplacer ou le renommer : il est retrouvé par sa marque. */
export const RACINE_DRIVE = "TTP Suite · Fichiers";
/** Dossier des fichiers rattachés à aucun créateur. */
export const SANS_CREATEUR = "Agence";
/** Au-delà, le fichier n'est pas copié (c'est aussi le maximum du stockage de l'app). */
export const OCTETS_MAX = 25 * 1024 * 1024;
/** Un fichier refusé cinq nuits de suite n'est plus essayé. */
export const ESSAIS_MAX = 5;
/** Les mails sont repris depuis ce jour au premier passage. */
export const MAILS_DEPUIS = "2026-01-01";

export type Genre = "contrat" | "facture" | "devis" | "capture" | "brief" | "bilan" | "mediakit" | "contenu" | "autre";
export type Sens = "depose" | "recu" | "envoye";
export type BoiteCopiee = "partnerships" | "talent";

export const DOSSIERS: Readonly<Record<Genre, string>> = {
  contrat: "Contrats", facture: "Factures", devis: "Devis et commandes", capture: "Captures", brief: "Briefs",
  bilan: "Bilans", mediakit: "Media kits", contenu: "Contenus", autre: "Autres",
};
export const GENRES = Object.keys(DOSSIERS) as Genre[];

/** Sans accents, en minuscules, tout ce qui n'est ni lettre ni chiffre devient une espace. */
export const plier = (s: unknown): string =>
  String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const TYPES: Readonly<Record<string, Genre>> = {
  contract: "contrat", contrat: "contrat", facture: "facture", invoice: "facture", stats: "capture",
  brief: "brief", mediakit: "mediakit", contenu: "contenu", bilan: "bilan", debrief: "bilan",
};
const CHEMINS: readonly [RegExp, Genre][] = [
  [/^contra(ts|cts)\//, "contrat"], [/^factures\//, "facture"], [/^briefs\//, "brief"], [/^mediakits\//, "mediakit"], [/^debrief\//, "capture"],
  [/^creator-uploads\/[^/]+\/facture-/, "facture"], [/^creator-uploads\/[^/]+\/stats-/, "capture"], [/^creator-uploads\/[^/]+\/contenu-/, "contenu"],
];
/** Mots sûrs, dans le nom du fichier comme dans l'objet du mail. L'ordre compte. */
const MOTS: readonly [Genre, RegExp][] = [
  ["mediakit", /\b(media ?kits?|kit media|rate ?cards?|fiches? tarifs?|grille tarifaire)\b/],
  ["devis", /\b(devis|quotes?|quotation|estimate|proforma|bons? de commande|purchase orders?)\b/],
  ["facture", /\b(factures?|invoices?|avoir (n|no|numero|\d+)|credit note|rechnung|fattura|factura|note d honoraires)\b/],
  ["contrat", /\b(contrats?|contracts?|conventions?|agreements?|avenants?|nda|cession de droits|mandat de representation)\b/],
  ["brief", /\b(briefs?|briefing|guidelines?|cahier des charges|mood ?boards?)\b/],
  ["bilan", /\b(bilans?|debrief|reporting)\b/],
];
/** Mots qui veulent dire autre chose dans une phrase (« report du tournage ») : nom du fichier seulement. */
const MOTS_DU_NOM: readonly [Genre, RegExp][] = [
  ["contrat", /\b(mandats?(?! sepa)|accord|cession|confidentialite|exclusivite)\b/],
  ["devis", /\b(po|bdc) ?\d+/], ["facture", /\b(receipt|recu)\b/], ["bilan", /\b(reports?|rapports?|recap)\b/],
];

/** Le type d'un fichier : celui de la page Documents, sinon son dossier, sinon les mots de son nom puis de l'objet. */
export function genreDe(f: { type?: string | null; chemin?: string | null; nom?: string | null; objet?: string | null }): Genre {
  const type = TYPES[plier(f.type)];
  if (type) return type;
  const chemin = CHEMINS.find(([re]) => re.test(f.chemin ?? ""));
  if (chemin) return chemin[1];
  const nom = plier(f.nom), objet = plier(f.objet);
  return [...MOTS, ...MOTS_DU_NOM].find(([, re]) => re.test(nom))?.[0] ?? MOTS.find(([, re]) => re.test(objet))?.[0] ?? "autre";
}

const VIDEO = /\.(mp4|mov|m4v|webm|avi|mkv|3gp|mpe?g)$/i;
/** Jamais de vidéo (décision de Marc : trop lourd pour commencer), ni au-delà de 25 Mo. */
export function aCopier(f: { mime?: string | null; nom?: string | null; chemin?: string | null; octets?: number | null }): "oui" | "video" | "trop_lourd" {
  if (/^video\//i.test(f.mime ?? "") || VIDEO.test(f.chemin ?? "") || VIDEO.test(f.nom ?? "")) return "video";
  return Number(f.octets ?? 0) > OCTETS_MAX ? "trop_lourd" : "oui";
}

const EXT_DU_TYPE: Readonly<Record<string, string>> = {
  "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/heic": ".heic", "text/html": ".html", "text/plain": ".txt",
  "application/msword": ".doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
};
/** Une vraie extension de fichier (« Brief Nova.com » et « Contrat v1.2 » n'en ont pas). */
export const extension = (nom: string): string =>
  /\.(pdf|docx?|xlsx?|pptx?|odt|ods|rtf|csv|txt|html?|pages|numbers|key|png|jpe?g|webp|hei[cf]|gif|avif|svg|zip|eml|ics|json|mp[34]|mov|m4[av]|webm|avi|mkv|3gp|mpe?g|wav|aac)$/i.exec(nom)?.[0] ?? "";
/** Lisible sur un Mac, un PC et dans Drive : ni barre, ni guillemet, ni caractère invisible. */
const propre = (s: string): string =>
  s.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff/\\:*?"<>|]+/g, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "");

/** Le nom d'un fichier sans fiche, tiré de son chemin (« contrats/maison-alba-1766990000000.pdf » → « Maison alba.pdf »). */
export function nomLisible(chemin: string): string {
  const seg = chemin.split("/");
  const fichier = seg[seg.length - 1] ?? "";
  const ext = extension(fichier);
  const nu = seg[0] === "alfred" ? fichier.replace(/^[0-9a-f]{8}-/, "") : fichier;
  const brut = seg[0] === "debrief" && seg.length > 2 ? `bilan-${seg[1]}` : nu.slice(0, nu.length - ext.length).replace(/^\d{13}-/, "").replace(/^de-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}-/, "").replace(/[-_]?\d{13}(-\d+)?$/, "");
  // « 2026-014 » garde son tiret : c'est un numéro de facture ou de contrat.
  const t = brut.replace(/(20\d\d)-(?=\d{3}(\D|$))/g, "$1\u0001").replace(/[-_]+/g, " ").replace(/\u0001/g, "-").trim().replace(/^\d{1,3}$/, "");
  return `${t ? t.charAt(0).toUpperCase() + t.slice(1) : "Fichier"}${ext}`;
}

/** « 2026-12-29 · Maison Alba · Contrat.pdf ». Deux fichiers du même nom dans un dossier : « (2) ». */
export function nomDrive(f: { jour: string; nom: string; mime?: string | null; marque?: string | null }, pris: ReadonlySet<string>): string {
  const deja = extension(f.nom);
  const ext = (deja || EXT_DU_TYPE[(f.mime ?? "").split(";")[0].trim().toLowerCase()] || "").toLowerCase();
  const base = propre(deja ? f.nom.slice(0, -deja.length) : f.nom) || "Fichier";
  const marque = propre(f.marque ?? "");
  const entier = marque && !` ${plier(base)} `.includes(` ${plier(marque)} `) ? `${marque} · ${base}` : base;
  const tronc = `${f.jour} · ${[...entier].slice(0, 110).join("").trim()}`;
  let nom = `${tronc}${ext}`;
  for (let n = 2; pris.has(nom.toLowerCase()); n++) nom = `${tronc} (${n})${ext}`;
  return nom;
}

/** « LÉNA ESSAI » au roster devient « Léna Essai » : tous les dossiers s'écrivent pareil. Un nom déjà bien écrit ne change pas. */
const enNomPropre = (s: string): string =>
  s === s.toLocaleUpperCase("fr-FR") ? s.toLocaleLowerCase("fr-FR").replace(/(^|[^\p{L}])(\p{L})/gu, (_m, p: string, c: string) => p + c.toLocaleUpperCase("fr-FR")) : s;
/** Les deux sous-dossiers : le créateur (ou « Agence »), puis le type. */
export const dossiersDe = (f: { createur?: string | null; genre: Genre }): [string, string] => [enNomPropre(propre(f.createur ?? "")) || SANS_CREATEUR, DOSSIERS[f.genre]];

/** Ce que l'app sait d'un fichier qui n'a pas de fiche dans Documents, ou pas tout : facture, avoir, contrat signé, exclusivité. */
export type FicheConnue = { createur?: string | null; marque?: string | null; nom?: string; jour?: string };
/** Le PDF d'un contrat marqué signé sans en avoir un (signé sur papier, ou avant ce circuit) : son texte, rangé par l'app sous l'identifiant du contrat. */
export const pdfDuContrat = (id: string): string => `contracts/${id}.pdf`;
type Entree = Record<string, unknown>;
const entrees = (v: unknown): Entree[] => (Array.isArray(v) ? v.filter((x): x is Entree => !!x && typeof x === "object") : []);
const texte = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const ENTITES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };
/** Le nom d'un contrat de marque : le titre de son document. */
const titreDuDocument = (html: unknown): string =>
  (/<title>([^<]*)<\/title>/i.exec(typeof html === "string" ? html : "")?.[1] ?? "").replace(/&(amp|lt|gt|quot|#39);/g, (_m, c: string) => ENTITES[c]).trim();
/** Le jour à Paris, « AAAA-MM-JJ » ; vide si la date est illisible. */
export function jourParis(v: unknown): string {
  const d = v instanceof Date ? v : new Date(typeof v === "number" || (typeof v === "string" && v) ? v : NaN);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Les contrats du blob : par identifiant de document (signé dans l'app), et par chemin (`pdfDuContrat`). */
export function contratsConnus(marques: unknown, representations: unknown): { parDocument: Map<string, FicheConnue>; parChemin: Map<string, FicheConnue> } {
  const parDocument = new Map<string, FicheConnue>(), parChemin = new Map<string, FicheConnue>();
  const voir = (c: Entree, f: FicheConnue) => {
    // Signé hors de l'app : la date de son statut, sinon celle du contrat, pas celle du jour où son PDF est fabriqué.
    // Son nom le dit : ce n'est que le texte, l'exemplaire signé est ailleurs.
    if (texte(c.id)) parChemin.set(pdfDuContrat(texte(c.id)), { ...f, nom: `${f.nom} (non signé)`, jour: jourParis(c.statusAt) || jourParis(c.ts) || jourParis(c.createdAt) || undefined });
    for (const d of [texte(c.docSigne), texte(c.docFinal)]) if (d) parDocument.set(d, { createur: f.createur, marque: f.marque });
  };
  for (const c of entrees(marques)) {
    // « Externe » n'est pas un créateur, et le contrat d'un apporteur n'en a pas.
    const nom = c.ctType === "apporteur" ? "" : texte(c.ctName);
    voir(c, { createur: /^(externe|\[.*\])?$/i.test(nom) ? null : nom, marque: texte(c.brand) || null, nom: titreDuDocument(c.html) || "Contrat" });
  }
  for (const c of entrees(representations)) voir(c, { createur: texte(c.creator) || null, marque: null, nom: texte(c.title) || "Contrat de représentation" });
  return { parDocument, parChemin };
}

/** Ce que l'outil des bots cherche : tout ce qui nomme le fichier, sans accents. */
export const texteRecherche = (f: { createur?: string | null; marque?: string | null; nom?: string | null; objet?: string | null; genre: Genre }): string =>
  [...new Set(plier([f.createur, f.marque, f.nom, f.objet, DOSSIERS[f.genre]].filter(Boolean).join(" ")).split(" "))].join(" ").slice(0, 1000);

// ── Les mails ──────────────────────────────────────────────────────────────
const JOUR = 86_400_000;
/** Un mail peut arriver en retard dans la boîte : les trois derniers jours sont relus chaque nuit. */
export const JOURS_RELUS = 3;
export const JOURS_PAR_FENETRE = 7;

/** Les sept jours de mails à lire à partir de `curseur` (« AAAA-MM-JJ », exclu du registre tant qu'ils ne sont pas finis). */
export function fenetre(curseur: string | null | undefined, maintenant: Date): { de: number; a: number; suivant: string; derniere: boolean } {
  const relu = Math.floor(maintenant.getTime() / JOUR) * JOUR - JOURS_RELUS * JOUR;
  const lu = Date.parse(`${/^\d{4}-\d{2}-\d{2}$/.test(curseur ?? "") ? curseur : MAILS_DEPUIS}T00:00:00Z`);
  const de = Math.min(Number.isFinite(lu) ? lu : relu, relu);
  const a = de + JOURS_PAR_FENETRE * JOUR;
  const derniere = a > maintenant.getTime();
  return { de, a, suivant: new Date(derniere ? maintenant.getTime() : a).toISOString().slice(0, 10), derniere };
}

/** Recherche Gmail : les mails partis ou reçus avec un PDF ou un Word, jamais un brouillon. */
export const requeteMails = (f: { de: number; a: number }): string =>
  `has:attachment (filename:pdf OR filename:docx OR filename:doc) after:${Math.floor(f.de / 1000) - 60} before:${Math.ceil(f.a / 1000)} -in:spam -in:trash -in:drafts -in:chats`;

const VALEURS = (() => {
  const t = new Uint8Array(128).fill(255);
  [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"].forEach((c, i) => (t[c.charCodeAt(0)] = i));
  t[45] = 62; // « - » et « _ » : la version de Gmail (base64url)
  t[95] = 63;
  return t;
})();
/** Les octets d'une pièce de Gmail, en un seul passage (25 Mo sans copie intermédiaire du texte). */
export function octetsDeBase64(s: string): Uint8Array {
  let n = s.length;
  while (n && s.charCodeAt(n - 1) === 61) n--;
  const out = new Uint8Array(Math.floor((n * 3) / 4));
  let o = 0, acc = 0, bits = 0;
  for (let i = 0; i < n; i++) {
    const v = VALEURS[s.charCodeAt(i) & 127];
    if (v === 255) continue;
    acc = ((acc << 6) | v) & 0xffff;
    bits += 6;
    if (bits >= 8) out[o++] = (acc >> (bits -= 8)) & 255;
  }
  return o === out.length ? out : out.slice(0, o);
}

export type Partie = { filename?: string; mimeType?: string; body?: { attachmentId?: string; size?: number }; parts?: Partie[] };
export type PieceMail = { rang: number; nom: string; mime: string; octets: number; attachmentId: string };
const DOC_MIME = /^application\/(pdf|msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/i;

/** Les PDF et les Word d'un mail. `rang` : la place de la pièce dans le mail, stable d'une lecture à l'autre. */
export function piecesDuMail(racine: Partie | null | undefined): PieceMail[] {
  const out: PieceMail[] = [];
  let rang = 0;
  const voir = (p: Partie | null | undefined): void => {
    if (!p) return;
    const nom = (p.filename ?? "").trim();
    if (nom && p.body?.attachmentId) {
      rang++;
      if (/\.(pdf|docx?)$/i.test(nom) || DOC_MIME.test(p.mimeType ?? "")) {
        out.push({ rang, nom, mime: (p.mimeType ?? "").toLowerCase(), octets: Number(p.body.size ?? 0), attachmentId: p.body.attachmentId });
      }
    }
    for (const c of p.parts ?? []) voir(c);
  };
  voir(racine);
  return out;
}

export type Reperes = {
  /** Adresse (en minuscules) → créateur. */
  adresses: ReadonlyMap<string, string>;
  /** Libellé Gmail → créateur. */
  libelles: ReadonlyMap<string, string>;
  /** Fil relié à une collab → son créateur et sa marque. */
  fils: ReadonlyMap<string, { createur: string | null; marque: string | null }>;
  noms: readonly string[];
};

const seul = (s: Set<string>): string | null => (s.size === 1 ? [...s][0] : null);
/**
 * Le créateur d'un mail : son adresse ou son libellé, sinon la collab reliée au fil, sinon son nom
 * complet dans l'objet ou le nom du fichier. Dans le doute (deux créateurs, prénom seul) : personne,
 * le fichier va dans « Agence » plutôt que chez le mauvais créateur.
 */
export function createurDuMail(m: { adresses: readonly string[]; libelles: readonly string[]; fil: string; texte: string }, r: Reperes): string | null {
  const direct = new Set<string>();
  for (const a of m.adresses) if (r.adresses.has(a)) direct.add(r.adresses.get(a)!);
  for (const l of m.libelles) if (r.libelles.has(l)) direct.add(r.libelles.get(l)!);
  if (direct.size === 1) return seul(direct);
  const fil = r.fils.get(m.fil)?.createur;
  if (fil) return fil;
  if (direct.size > 1) return null;
  const texte = ` ${plier(m.texte)} `;
  return seul(new Set(r.noms.filter((n) => plier(n).includes(" ") && texte.includes(` ${plier(n)} `))));
}

// ── L'état affiché dans Paramètres ─────────────────────────────────────────
export type EtatCopie = {
  at: string;
  ok: boolean;
  /** « ok », ou la raison (_shared/drive.ts, « google_non_connecte »). */
  drive: string;
  fichiers: number;
  videos: number;
  videosOctets: number;
  echecs: number;
  restants: number;
  /** Le dossier dans Drive (lien de Paramètres). */
  dossier?: string;
  /** Jusqu'où chaque boîte a été lue. */
  mails?: Partial<Record<BoiteCopiee, string>>;
  /** Boîtes qui n'ont pas répondu cette fois. */
  boitesEnPanne?: BoiteCopiee[];
  /** Tout était copié à ce moment ; absent : rattrapage en cours. */
  complet?: string;
  /** Dernier passage sans panne, et dernière alerte envoyée (une par jour au plus). */
  dernierOk?: string;
  alerte?: string;
};

const HEURE = 3_600_000;
const depuis = (iso: string | undefined, maintenant: Date): number => (iso ? maintenant.getTime() - Date.parse(iso) : Infinity);
/** Cette nuit, tout est déjà copié : les passages suivants n'ont rien à faire. */
export const dejaFait = (e: Partial<EtatCopie> | null | undefined, maintenant: Date): boolean => !!e?.ok && depuis(e.complet, maintenant) < 8 * HEURE;
/** Une alerte seulement si aucun passage n'a marché depuis plus d'un jour, et une par jour. */
export const aAlerter = (e: Partial<EtatCopie>, maintenant: Date): boolean =>
  (!e.ok || !!e.boitesEnPanne?.length) && depuis(e.dernierOk, maintenant) > 26 * HEURE && depuis(e.alerte, maintenant) > 20 * HEURE;

const pluriel = (n: number, mot: string) => `${n.toLocaleString("fr-FR")} ${mot}${n > 1 ? "s" : ""}`;
export const poids = (o: number): string => {
  const mo = o / 1048576;
  return mo >= 1024 ? `${(mo / 1024).toFixed(1).replace(".", ",")} Go` : `${Math.max(1, Math.round(mo))} Mo`;
};

/** Pourquoi la copie s'est arrêtée, en mots simples (Paramètres et alerte Telegram). */
export const raisonArret = (code: string | undefined): string =>
  code === "google_non_connecte" ? "Google n'est plus relié, reconnecte-le dans Planning"
    : code === "autorisation_manquante" ? "Drive n'est pas autorisé, reconnecte Google dans Planning"
    : code === "lecture_impossible" ? "les fichiers de l'app n'ont pas pu être lus"
    : "Drive n'a pas répondu";

/** Le plus récent des deux états (celui du blob, celui qu'un passage vient de rendre). */
export function etatRecent(a: unknown, b: unknown): Partial<EtatCopie> | null {
  const lu = (x: unknown) => (x && typeof x === "object" && (x as Partial<EtatCopie>).at ? (x as Partial<EtatCopie>) : null);
  const x = lu(a), y = lu(b);
  return x && y ? (Date.parse(y.at!) > Date.parse(x.at!) ? y : x) : x ?? y;
}

/** La ligne sous « Copie des fichiers » : trois éléments au plus. */
export function ligneEtatCopie(e: unknown, fmtJour: (iso: string) => string): { texte: string; echec: boolean; lien: string | null } {
  const s = e && typeof e === "object" ? (e as Partial<EtatCopie>) : null;
  if (!s?.at) return { texte: "Pas encore de copie.", echec: false, lien: null };
  const lien = s.dossier && /^[A-Za-z0-9_-]{10,}$/.test(s.dossier) ? `https://drive.google.com/drive/folders/${s.dossier}` : null;
  if (!s.ok) {
    return { texte: `${fmtJour(s.at)} : copie arrêtée, ${raisonArret(s.drive)}.`, echec: true, lien };
  }
  const suite = s.boitesEnPanne?.length ? "une boîte mail n'a pas répondu"
    : !s.complet ? "rattrapage en cours"
    : s.echecs ? `${pluriel(s.echecs, "fichier")} pas passé${s.echecs > 1 ? "s" : ""}`
    : s.videos ? `sans ${pluriel(s.videos, "vidéo")} (${poids(s.videosOctets ?? 0)})` : "";
  return { texte: [`Dernière copie : ${fmtJour(s.at)}`, pluriel(s.fichiers ?? 0, "fichier"), suite].filter(Boolean).join(" · "), echec: !!s.boitesEnPanne?.length || !!(s.complet && s.echecs), lien };
}
