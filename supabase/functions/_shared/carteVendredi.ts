// ============================================================================
// _shared/carteVendredi.ts : « Ce que l'agence a fait pour toi », la carte du vendredi.
// ----------------------------------------------------------------------------
// Chaque vendredi, chaque créateur voit dans son espace (et reçoit en push) ce que
// l'agence a fait pour lui dans la semaine (lundi → dimanche, heure de Paris) :
//   - les tâches de l'agence terminées pour lui (dont celles d'Alfred), seulement si
//     elles sont cochées « Visible par le créateur » (visible_createur) ;
//   - les étapes de ses collabs franchies ;
//   - les briefs et les documents que l'agence lui a envoyés.
// Seulement des titres reformulés, jamais rien d'interne : pas de montant, de taux,
// d'adresse mail, de lien, de téléphone, de nom d'un autre créateur ni de mot d'argent.
// Une ligne douteuse est retirée, jamais « caviardée » à moitié.
// Lu par la fonction carte-vendredi (espace créateur et push du vendredi). Règles PURES,
// sans réseau ni API Deno : testées par carteVendredi.test.ts (vitest).
// ============================================================================

export type CarteType = "tache" | "etape" | "brief" | "document";

/** Une ligne de la carte : un texte français (clé de traduction) et ses variables. */
export type CarteItem = {
  type: CarteType;
  /** Texte français à variables : sert de clé à t() dans l'app (traductions : CARTE_EN). */
  cle: string;
  vars: Record<string, string>;
  /** Jour (heure de Paris) « AAAA-MM-JJ ». */
  date: string;
};

export type Carte = {
  /** Lundi et dimanche de la semaine, « AAAA-MM-JJ ». */
  du: string;
  au: string;
  /** Vendredi, samedi ou dimanche à Paris : la carte s'affiche. */
  visible: boolean;
  items: CarteItem[];
  /** Nombre de lignes avant la coupe à MAX_ITEMS. */
  total: number;
};

export type TodoIn = {
  text?: unknown;
  creator?: unknown;
  creators?: unknown;
  source?: unknown;
  visible_createur?: unknown;
  done?: unknown;
  done_at?: unknown;
};
export type CollabIn = { id?: unknown; brand?: unknown; creator?: unknown };
export type EtapeIn = { collab_id?: unknown; step?: unknown; reached_at?: unknown };
export type BriefIn = { brand?: unknown; creator?: unknown; created_at?: unknown };
export type DocumentIn = { creator?: unknown; type?: unknown; path?: unknown; created_at?: unknown };

export type CarteIn = {
  /** Nom du créateur (profiles.creator_name / creators.name). */
  createur: string;
  /** Tous les noms du roster : ceux des AUTRES créateurs ne doivent jamais apparaître. */
  roster: string[];
  todos: TodoIn[];
  collabs: CollabIn[];
  etapes: EtapeIn[];
  briefs: BriefIn[];
  documents: DocumentIn[];
  now: Date;
};

export const MAX_ITEMS = 8;
/** Un titre de ligne : 45 caractères au plus (règles d'écriture de l'interface). */
export const TITRE_MAX = 45;
const MARQUE_MAX = 28;

// ─── Textes (français = clé ; anglais pour le push et l'app) ─────────────────
export const TITRE_PUSH = { fr: "Ce que l'agence a fait pour toi", en: "What your agency did for you" } as const;

const ETAPE_CLE: Record<number, string> = {
  1: "Nouvelle collab avec {marque}",
  2: "Brief {marque} transmis",
  3: "Concept {marque} validé",
  4: "Tournage {marque} noté",
  5: "Contenu {marque} validé par la marque",
  6: "Publication {marque} notée",
  7: "Stats à 7 jours {marque} relevées",
  8: "Facture envoyée à {marque}",
  9: "Paiement de {marque} reçu",
  10: "Ta part {marque} est versée",
  11: "Bilan {marque} fait",
};
const BRIEF_CLE = "Brief {marque} envoyé";
const BRIEF_SANS_MARQUE = "Nouveau brief envoyé";
const DOC_CLE: Record<string, string> = {
  contract: "Contrat ajouté à tes documents",
  mediakit: "Media kit ajouté à tes documents",
  brief: "Brief ajouté à tes documents",
  facture: "Facture ajoutée à tes documents",
  stats: "Stats ajoutées à tes documents",
  contenu: "Contenu ajouté à tes documents",
  autre: "Nouveau document dans tes documents",
};
const TACHE_CLE = "{texte}";

/** Traductions anglaises (clé = texte français). Reprises par src/lib/i18n/en-creatorSpace.ts. */
export const CARTE_EN: Record<string, string> = {
  [TITRE_PUSH.fr]: TITRE_PUSH.en,
  "Nouvelle collab avec {marque}": "New collab with {marque}",
  "Brief {marque} transmis": "{marque} brief passed on to you",
  "Concept {marque} validé": "{marque} concept approved",
  "Tournage {marque} noté": "{marque} shoot logged",
  "Contenu {marque} validé par la marque": "{marque} approved your content",
  "Publication {marque} notée": "{marque} post logged",
  "Stats à 7 jours {marque} relevées": "{marque} 7 day stats collected",
  "Facture envoyée à {marque}": "Invoice sent to {marque}",
  "Paiement de {marque} reçu": "{marque} payment received",
  "Ta part {marque} est versée": "Your {marque} share is paid",
  "Bilan {marque} fait": "{marque} wrap up done",
  "Brief {marque} envoyé": "{marque} brief sent",
  "Nouveau brief envoyé": "New brief sent",
  "Contrat ajouté à tes documents": "Contract added to your documents",
  "Media kit ajouté à tes documents": "Media kit added to your documents",
  "Brief ajouté à tes documents": "Brief added to your documents",
  "Facture ajoutée à tes documents": "Invoice added to your documents",
  "Stats ajoutées à tes documents": "Stats added to your documents",
  "Contenu ajouté à tes documents": "Content added to your documents",
  "Nouveau document dans tes documents": "New file in your documents",
  "{n} action cette semaine": "{n} action this week",
  "{n} actions cette semaine": "{n} actions this week",
};

/** Le texte d'une ligne dans la langue voulue (variables remplacées). */
export function rendre(item: Pick<CarteItem, "cle" | "vars">, lang: "fr" | "en" = "fr"): string {
  const tpl = lang === "en" ? (CARTE_EN[item.cle] ?? item.cle) : item.cle;
  return tpl.replace(/\{(\w+)\}/g, (m, k: string) => (Object.prototype.hasOwnProperty.call(item.vars, k) ? item.vars[k] : m));
}

/** Texte du push : « 3 actions cette semaine · Brief Marque envoyé ». */
export function textePush(carte: Carte, lang: "fr" | "en" = "fr"): string {
  const n = carte.total;
  const cle = n > 1 ? "{n} actions cette semaine" : "{n} action cette semaine";
  const tete = rendre({ cle, vars: { n: String(n) } }, lang);
  const premier = carte.items[0] ? rendre(carte.items[0], lang) : "";
  return premier ? `${tete} · ${premier}` : tete;
}

// ─── Dates (heure de Paris) ──────────────────────────────────────────────────
const JOUR_PARIS = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" });
const SEMAINE_PARIS = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", weekday: "short" });
const JOURS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Instant (ISO, Date) → jour à Paris « AAAA-MM-JJ », "" si illisible. */
export function jourParis(v: unknown): string {
  if (v == null || v === "") return "";
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? "" : JOUR_PARIS.format(d);
}

function plusJours(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** La semaine (lundi → dimanche, Paris) qui contient `now`, et si la carte s'affiche. */
export function semaine(now: Date): { du: string; au: string; visible: boolean; jour: number } {
  const jour = JOURS.indexOf(SEMAINE_PARIS.format(now)); // 0 = lundi
  const du = plusJours(JOUR_PARIS.format(now), -Math.max(0, jour));
  return { du, au: plusJours(du, 6), visible: jour >= 4, jour };
}

// ─── Filtres : rien d'interne ────────────────────────────────────────────────
/** Minuscules sans accents, pour comparer des noms. */
export function normaliser(s: unknown): string {
  return String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Mot entier (lettres Unicode), insensible à la casse et aux accents (texte normalisé). */
function motsRe(mots: string[]): RegExp {
  return new RegExp(`(?<![\\p{L}\\d])(?:${mots.join("|")})(?![\\p{L}\\d])`, "u");
}

const EMAIL_RE = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const ARROBASE_RE = /@\w/; // un compte (@pseudo) : peut être celui d'un autre créateur
const LIEN_RE = /https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|fr|io|net|org|co|me|app|pro|be|ch)\b/i;
const TEL_RE = /(?:\+|\b0)\d(?:[\s.-]?\d){7,}/;
const MONTANT_RE = /\d[\d\s.,]*\s?(?:€|k€|\$|£|eur\b|euros?\b|k\b)|[€$£]\s?\d/i;
const TAUX_RE = /\d\s?%|%\s?\d/;
// Mots d'argent, de contrat chiffré ou d'interne (texte normalisé, sans accents).
const MOTS_INTERDITS = motsRe([
  "factur\\w*", "paiements?", "payer", "paye\\w*", "virements?", "commissions?", "cachets?",
  "tarifs?", "prix", "budgets?", "devis", "reversements?", "reverser", "iban", "rib", "honoraires?",
  "marges?", "taux", "montants?", "ht", "ttc", "tva", "remuneration\\w*", "salaires?", "argent",
  "interne", "confidentiel\\w*", "prive\\w*", "secret\\w*", "mot de passe", "password",
  "impaye\\w*", "acompte\\w*",
]);

/** Vrai si le texte contient quelque chose qui ne doit jamais sortir de l'agence. */
export function texteSensible(texte: unknown): boolean {
  const s = String(texte ?? "");
  if (!s.trim()) return false;
  if (EMAIL_RE.test(s) || ARROBASE_RE.test(s) || LIEN_RE.test(s) || TEL_RE.test(s)) return true;
  if (MONTANT_RE.test(s) || TAUX_RE.test(s)) return true;
  return MOTS_INTERDITS.test(normaliser(s));
}

/**
 * Noms à ne jamais montrer à `createur` : le nom complet de chaque AUTRE créateur et son
 * prénom (3 lettres au moins), sauf un mot qui fait aussi partie du nom du créateur.
 */
export function nomsInterdits(createur: string, roster: string[]): string[] {
  const moi = normaliser(createur);
  const mesMots = new Set(moi.split(" ").filter(Boolean));
  const out = new Set<string>();
  for (const r of roster) {
    const n = normaliser(r);
    if (!n || n === moi) continue;
    out.add(n);
    for (const mot of n.split(" ")) if (mot.length >= 3 && !mesMots.has(mot)) out.add(mot);
  }
  return [...out];
}

function citeUnNom(texte: string, noms: string[]): boolean {
  if (!noms.length) return false;
  const s = normaliser(texte);
  const echap = noms.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return motsRe(echap).test(s);
}

/** Coupe à `max` caractères au dernier espace, avec « … ». */
export function couper(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return (sp > max * 0.5 ? cut.slice(0, sp) : cut).replace(/[\s,.;:·-]+$/u, "") + "…";
}

/**
 * Titre de tâche reformulé : sans préfixe d'outil (« Claude · », « [x] », « TODO : »), sans
 * tiret long ni émoji, majuscule en tête, sans ponctuation finale, 45 caractères au plus.
 * "" si le texte est vide ou trop court pour dire quelque chose.
 */
export function reformuler(texte: unknown): string {
  let s = String(texte ?? "")
    .split(/\r?\n/)[0]
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/\s+[—–]\s+/g, " · ")
    .replace(/[—–]/g, "-")
    .replace(/^\s*(?:\[[^\]]*\]\s*)+/, "")
    .replace(/^\s*(?:claude|alfred|todo|tache|tâche)\s*[·:>-]\s*/i, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/[\s.,;:!?·-]+$/u, "");
  if (s.length < 3) return "";
  s = s.charAt(0).toUpperCase() + s.slice(1);
  return couper(s, TITRE_MAX);
}

/** Marque affichable, "" si vide ; null si elle contient quelque chose d'interdit. */
function marqueSure(brand: unknown, noms: string[]): string | null {
  const b = String(brand ?? "").replace(/\s+/g, " ").trim();
  if (!b) return "";
  if (texteSensible(b) || citeUnNom(b, noms)) return null;
  return couper(b, MARQUE_MAX);
}

const estMoi = (v: unknown, moi: string) => normaliser(v) !== "" && normaliser(v) === moi;
const dansListe = (v: unknown, moi: string) => Array.isArray(v) && v.some((x) => estMoi(x, moi));

// ─── La carte ────────────────────────────────────────────────────────────────
const ORDRE: Record<CarteType, number> = { etape: 0, brief: 1, document: 2, tache: 3 };

export function carteVendredi(input: CarteIn): Carte {
  const { du, au, visible } = semaine(input.now);
  const moi = normaliser(input.createur);
  if (!moi) return { du, au, visible, items: [], total: 0 };
  const noms = nomsInterdits(input.createur, input.roster ?? []);
  const dansSemaine = (v: unknown) => {
    const j = jourParis(v);
    return j !== "" && j >= du && j <= au ? j : "";
  };
  const items: CarteItem[] = [];

  // 1) Tâches de l'agence terminées pour lui, cochées « Visible par le créateur ».
  for (const t of input.todos ?? []) {
    if (t.source !== "agency" || t.visible_createur !== true || t.done !== true) continue;
    if (!estMoi(t.creator, moi) && !dansListe(t.creators, moi)) continue;
    const date = dansSemaine(t.done_at);
    if (!date) continue;
    if (texteSensible(t.text) || citeUnNom(String(t.text ?? ""), noms)) continue;
    const texte = reformuler(t.text);
    if (!texte || texteSensible(texte) || citeUnNom(texte, noms)) continue;
    items.push({ type: "tache", cle: TACHE_CLE, vars: { texte }, date });
  }

  // 2) Étapes de SES collabs franchies.
  const mesCollabs = new Map<string, CollabIn>();
  for (const c of input.collabs ?? []) if (c.id != null && estMoi(c.creator, moi)) mesCollabs.set(String(c.id), c);
  for (const e of input.etapes ?? []) {
    const c = mesCollabs.get(String(e.collab_id ?? ""));
    const cle = ETAPE_CLE[Number(e.step)];
    if (!c || !cle) continue;
    const date = dansSemaine(e.reached_at);
    if (!date) continue;
    const marque = marqueSure(c.brand, noms);
    if (!marque) continue; // marque vide ou douteuse : la phrase ne dirait rien
    items.push({ type: "etape", cle, vars: { marque }, date });
  }

  // 3) Briefs envoyés.
  for (const b of input.briefs ?? []) {
    if (!estMoi(b.creator, moi)) continue;
    const date = dansSemaine(b.created_at);
    if (!date) continue;
    const marque = marqueSure(b.brand, noms);
    if (marque === null) continue;
    items.push(marque ? { type: "brief", cle: BRIEF_CLE, vars: { marque }, date } : { type: "brief", cle: BRIEF_SANS_MARQUE, vars: {}, date });
  }

  // 4) Documents déposés par l'agence (jamais ses propres dépôts) : le type seulement,
  //    jamais le nom du fichier.
  for (const d of input.documents ?? []) {
    if (!estMoi(d.creator, moi)) continue;
    if (String(d.path ?? "").startsWith("creator-uploads/")) continue;
    const date = dansSemaine(d.created_at);
    if (!date) continue;
    const type = String(d.type ?? "autre");
    items.push({ type: "document", cle: DOC_CLE[type] ?? DOC_CLE.autre, vars: {}, date });
  }

  // Une phrase une seule fois (un brief et l'étape « Brief transmis », deux mêmes documents…).
  const vus = new Set<string>();
  const uniques: CarteItem[] = [];
  for (const it of items.sort((a, b) => b.date.localeCompare(a.date) || ORDRE[a.type] - ORDRE[b.type])) {
    const k = rendre(it).toLowerCase();
    const kMarque = it.type === "brief" || (it.type === "etape" && it.cle === ETAPE_CLE[2]) ? `brief|${normaliser(it.vars.marque)}` : "";
    if (vus.has(k) || (kMarque && vus.has(kMarque))) continue;
    vus.add(k);
    if (kMarque) vus.add(kMarque);
    uniques.push(it);
  }
  return { du, au, visible, items: uniques.slice(0, MAX_ITEMS), total: uniques.length };
}
