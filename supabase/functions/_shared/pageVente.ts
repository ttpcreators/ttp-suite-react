// ============================================================================
// _shared/pageVente.ts : la page de vente privée d'une marque (docs/pages-de-vente.md).
// ----------------------------------------------------------------------------
// UN seul code pour l'app (éditeur, aperçu), la fonction publique `proposition` et le connecteur
// (outils d'Alfred) : la forme du contenu, ce qui sort vers la marque, les montants, les contrôles
// avant la mise en ligne et les modifications champ par champ. Règles PURES, testées par
// pageVente.test.ts.
//
// Ce qui sort vers la marque est choisi champ par champ (pagePublique) : un champ ajouté au
// contenu reste interne tant qu'il n'y est pas écrit. Jamais de commission, de plancher, de
// reversement, de note interne ni d'autre marque.
// ============================================================================

import { dansAdresse, lireCode } from "./lienCourt.ts";
import { enLangue, languePage, type LanguePage } from "./pageVenteLangue.ts";
import { pointsDuCreateur, type Donnees, type ReleveLu } from "./pointsCreateur.ts";
import { arrondi } from "./prixGrille.ts";
import { prixCampagne, prixEnsemble, REMISES_ENSEMBLE } from "./prixEnsemble.ts";
import { presenteEnAgence } from "./talentManager.ts";
import { couper } from "./texteSur.ts";

type Json = Record<string, unknown>;

export type Titre = { fin: string; gras: string };
export type Temps = { titre: string; texte: string; secondes: number; image: string; video: string };
export type Idee = Titre & { temps: Temps[] };
export type Ouverture = Titre & { phrase: string; legende: string; image: string; video: string };
/** Un chiffre montré à une marque porte TOUJOURS d'où il vient et son jour (AAAA-MM-JJ) : sans eux, la page ne part pas. */
export type ChiffrePage = { nom: string; valeur: string; source: string; date: string };
/** Une idée de contenu d'un créateur pour cette marque : elle ne marcherait avec personne d'autre. Assez détaillée
 *  pour que la marque voie la vidéo (Gianni, 1er janvier 2027 : « une seule ligne, c'est pas suffisant »). */
export type IdeeCreateur = {
  titre: string;
  /** L'idée racontée, en deux ou trois phrases. */ resume: string;
  /** « Reel de 30 à 45 secondes ». */ format: string;
  /** Ce qu'on entend ou voit à la première seconde. */ debut: string;
  /** La vidéo, moment par moment. */ deroule: { moment: string; texte: string }[];
  /** Comment on voit le produit. */ produit: string;
  /** Ce que racontent les stories autour. */ stories: string;
  /** Pourquoi ça marche avec lui, et pour elle. */ pourquoi: string;
};
/** Une collaboration déjà faite, montrée comme preuve. Remplie par Marc : vraie, avec sa source et sa date pour un résultat, et le nom de qui parle pour un avis. */
export type CollabPassee = { marque: string; quoi: string; resultat: string; source: string; date: string; avis: string; auteur: string; image: string; video: string; /** La publication, sur son réseau. */ lien: string };
/** Le prix d'un contenu seul, avant remise : un Reel, un carrousel, une photo, un lot de 3 stories. `ugc` : une vidéo tournée pour la
 *  marque et pas publiée, jamais remisée ; 0 : il n'en fait pas ; null : pas encore rempli. */
export type Unites = { reel: number; carrousel: number; post: number; lots: number; ugc: number | null };
export type CreateurPage = {
  /** creators.id : interne, ne sort jamais. */
  id: string;
  nom: string; compte: string;
  /** Ce qu'il apporte, en quelques mots : « Il installe la confiance ». */
  role: string;
  accroche: string; photo: string;
  /** Ce qu'il a pour lui, deux ou trois phrases courtes. */
  atouts: string[];
  /** « Choisissez-le si vous voulez… » : ce qui le distingue des autres. */
  choisir: string;
  /** INTERNE : ce qui pourrait gêner la marque, pour que Marc soit prêt. Ne sort jamais. */
  limites: string;
  /** Ce qu'il a déjà fait pour d'autres marques. */
  collabs: CollabPassee[];
  /** Deux ou trois idées, toujours (Gianni, 1er janvier 2027). */
  idees: IdeeCreateur[];
  chiffres: ChiffrePage[];
  /** Prix HT par formule (id de la formule), seul. */
  prix: Record<string, number>;
  /** Interne : le prix à l'unité de chaque formule dans la grille, avant remise. Sert au prix à plusieurs. */
  pleins: Record<string, number>;
  /** Pour la campagne sur mesure. null : la page ne la propose pas. */
  unites: Unites | null;
};
export type Formule = { id: string; nom: string; phrase: string; contenu: string; mois: string[]; parMois: string; comparer: { avec: string; fois: number } | null };
export type OptionPage = { id: string; nom: string; detail: string; pct: number; /** Mois par tranche, et tranches au plus : « 1 mois, jusqu'à 3 ». */ pas: number; max: number; incluse: string[]; /** Paliers offerts : la publicité se paie à partir du mois suivant. */ offerts: number };
export type Etape = { titre: string; texte: string };
export type PageVente = {
  /** La langue de la page : les textes de départ et tout ce que la page ajoute (boutons, dates, montants). */
  langue: LanguePage;
  marque: string;
  ouverture: Ouverture;
  /** « Ce qu'on a compris de vous » : des faits lus chez la marque. */
  compris: string;
  idee: Idee;
  titres: { compris: Titre; idees: Titre; createurs: Titre; ensemble: Titre; formules: Titre; suite: Titre; questions: Titre; preuves: Titre };
  createurs: CreateurPage[];
  /** « Pourquoi ensemble » : montré seulement à partir de deux créateurs. */
  ensemble: { points: Etape[]; /** Dans quel ordre ils publient, et comment les vidéos se répondent. */ ordre: Etape[]; conseil: string };
  /** Les questions qu'une marque se pose avant de dire oui, repliées en bas de la page. */
  questions: Etape[];
  source: string;
  formules: Formule[];
  options: OptionPage[];
  suite: Etape[];
  conditions: string[];
  /** AAAA-MM-JJ, dernier jour compris (heure de Paris). */
  validite: string;
  /** Note pour l'équipe : ne sort jamais. */
  note: string;
  /** Remise de plus pour CETTE marque, en %, après négociation (Gianni, 1er janvier 2027). 0 : aucune. */
  geste: number;
};

/** Le dossier de vente d'un créateur, repris dans chaque nouvelle page (table fiches_vente). */
export type FicheVente = {
  compte: string; role: string; accroche: string; photo: string; atouts: string[]; limites: string; collabs: CollabPassee[];
  /** Son nombre d'abonnés ne se cite jamais. */
  sansAbonnes: boolean;
  ouverture: { image: string; video: string; phrase: string };
  idee: Idee;
  prix: Record<string, number>;
};

export const MAX = { createurs: 3, formules: 5, options: 5, temps: 5, mois: 12, chiffres: 6, atouts: 3, collabs: 3, conditions: 10, suite: 6, points: 4, idees: 3, deroule: 6, questions: 8 } as const;
export const BUCKET_PAGES = "pages-vente";
/** L'adresse de la page, sans le jeton. */
export const ADRESSE_PAGE = "https://app.ttpcreators.pro/proposition/";
/** Un lien court qui inspire confiance (Marc, 29 décembre 2026) : le nom de la marque, puis les 12 premiers signes du jeton.
 *  `&l=en` : une page fermée ou en chargement ne sait pas encore sa langue. */
export const lienPage = (jeton: string, marque: string, langue: LanguePage = "fr", origine = ADRESSE_PAGE) => `${origine}?${[dansAdresse(marque), jeton.slice(0, 12)].filter(Boolean).join("-")}${langue === "en" ? "&l=en" : ""}`;
/** Ce qui désigne la page dans un lien : le jeton entier (ancien lien) ou son début, 48 bits au hasard. Le nom ne compte pas. Rien : null. */
export function lireLien(p: unknown): { jeton: string } | { debut: string } | null {
  const s = String(p ?? "");
  if (JETON.test(s)) return { jeton: s };
  const debut = lireCode(s);
  return debut ? { debut } : null;
}
export const JETON = /^[0-9a-f]{64}$/;

// ── Lecture d'un contenu ─────────────────────────────────────────────────────

const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const liste = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
/** Texte d'une page : coupé, espaces rangés, jamais de tiret long. */
const txt = (v: unknown, max: number): string =>
  typeof v === "string" || typeof v === "number" ? couper(String(v).replace(/\s*[—–]\s+|\s+[—–]\s*/g, ", ").replace(/[—–]/g, "-").replace(/[ \t]+/g, " ").trim(), max) : "";
const entier = (v: unknown, max: number): number => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/[\s€]/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.min(max, Math.round(n)) : 0;
};
const PRIX_MAX = 1_000_000;

/** Une image ou une vidéo du stockage public de l'agence, sinon rien : aucun site tiers n'est appelé depuis la page. */
export function media(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  return /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/(avatars|pages-vente)\/[A-Za-z0-9._%/-]+(\?[A-Za-z0-9=&._-]*)?$/.test(s) && !s.includes("..") ? s.slice(0, 500) : "";
}
export const estVideo = (url: string) => /\.mp4(\?|$)/i.test(url);

const titre = (v: unknown, d: Titre = { fin: "", gras: "" }): Titre => {
  const o = obj(v);
  return { fin: "fin" in o ? txt(o.fin, 90) : d.fin, gras: "gras" in o ? txt(o.gras, 90) : d.gras };
};
const temps = (v: unknown): Temps[] => liste(v, MAX.temps).map((x) => {
  const o = obj(x);
  return { titre: txt(o.titre, 60), texte: txt(o.texte, 260), secondes: entier(o.secondes, 600), image: estVideo(media(o.image)) ? "" : media(o.image), video: estVideo(media(o.video)) ? media(o.video) : "" };
});
const idee = (v: unknown): Idee => ({ ...titre(v), temps: temps(obj(v).temps) });
const ideeCreateur = (v: unknown): IdeeCreateur => {
  const o = obj(v);
  return {
    // `scene` : le seul texte d'une idée d'avant le 1er janvier 2027 au soir.
    titre: txt(o.titre, 80), resume: txt(o.resume || o.scene, 500), format: txt(o.format, 90), debut: txt(o.debut, 260),
    deroule: liste(o.deroule, MAX.deroule).map((x) => ({ moment: txt(obj(x).moment, 40), texte: txt(obj(x).texte, 300) })),
    produit: txt(o.produit, 360), stories: txt(o.stories, 360), pourquoi: txt(o.pourquoi, 400),
  };
};
const LIEN_POST = /^https:\/\/(?:www\.)?(?:instagram\.com|tiktok\.com|youtube\.com|youtu\.be)\/[^\s"'<>]{1,200}$/;
const collabs = (v: unknown): CollabPassee[] => liste(v, MAX.collabs).map((y) => {
  const x = obj(y), m = (k: string) => media(x[k]);
  return { marque: txt(x.marque, 60), quoi: txt(x.quoi, 220), resultat: txt(x.resultat, 60), source: txt(x.source, 60), date: /^\d{4}-\d{2}-\d{2}$/.test(String(x.date ?? "")) ? String(x.date) : "", avis: txt(x.avis, 300), auteur: txt(x.auteur, 90), image: estVideo(m("image")) ? "" : m("image"), video: estVideo(m("video")) ? m("video") : "", lien: LIEN_POST.test(String(x.lien ?? "").trim()) ? String(x.lien).trim() : "" };
});
const unitesDe = (v: unknown): Unites | null => {
  const o = obj(v), u = { reel: entier(o.reel, PRIX_MAX), carrousel: entier(o.carrousel, PRIX_MAX), post: entier(o.post, PRIX_MAX), lots: entier(o.lots, PRIX_MAX), ugc: o.ugc === null || o.ugc === undefined ? null : entier(o.ugc, PRIX_MAX) };
  return u.reel || u.carrousel || u.post || u.lots ? u : null;
};
const chiffres = (v: unknown): ChiffrePage[] => liste(v, MAX.chiffres).map((x) => ({ nom: txt(obj(x).nom, 90), valeur: txt(obj(x).valeur, 40), source: txt(obj(x).source, 60), date: /^\d{4}-\d{2}-\d{2}$/.test(String(obj(x).date ?? "")) ? String(obj(x).date) : "" }));
const prix = (v: unknown): Record<string, number> => {
  const sortie: Record<string, number> = {};
  for (const [k, n] of Object.entries(obj(v)).slice(0, 12)) if (ID.test(k)) sortie[k] = entier(n, PRIX_MAX);
  return sortie;
};
const ID = /^[a-z0-9]{1,24}$/;
/** Des identifiants courts et uniques : une formule sans id reçoit le sien, un doublon aussi. */
function avecIds<T extends { id: string }>(l: T[], lettre: string): T[] {
  const vus = new Set<string>();
  return l.map((x, i) => {
    let id = ID.test(x.id) ? x.id : `${lettre}${i + 1}`;
    while (vus.has(id)) id = `${lettre}${vus.size + i + 1}x`.slice(0, 24);
    vus.add(id);
    return { ...x, id };
  });
}

export const TITRES: PageVente["titres"] = {
  compris: { fin: "Ce qu'on a", gras: "compris de vous" },
  idees: { fin: "Nos idées", gras: "pour vous" },
  ensemble: { fin: "Pourquoi", gras: "ensemble" },
  createurs: { fin: "Devant", gras: "la caméra" },
  formules: { fin: "Composez", gras: "votre campagne" },
  suite: { fin: "Tout est", gras: "compris" },
  preuves: { fin: "Déjà fait", gras: "pour d'autres marques" },
  questions: { fin: "Vous vous demandez", gras: "peut-être" },
};
/** Des réponses vraies pour toute campagne : elles disent la même chose que les étapes et les conditions. */
export const QUESTIONS: Etape[] = [
  { titre: "Est-ce que je valide la vidéo avant qu'elle sorte ?", texte: "Oui. Vous la recevez avant tout le monde, et une série de retouches est comprise. Rien n'est publié sans votre accord." },
  { titre: "Est-ce que les idées peuvent changer ?", texte: "Oui. Elles sont là pour lancer la discussion. On les ajuste ensemble avant le tournage, avec le créateur." },
  { titre: "Qui s'occupe de l'organisation ?", texte: "Marc. Il suit le contrat, le planning, l'envoi des produits et les publications. Vous avez une seule personne à qui écrire." },
  { titre: "Est-ce que je peux réutiliser les vidéos ?", texte: "Oui, avec les options de la campagne : sur vos comptes, ou dans vos publicités. La durée se choisit dans le simulateur." },
  { titre: "Comment je sais si ça a marché ?", texte: "Vous recevez les résultats de chaque publication 30 jours après sa sortie. Un lien suivi et un code promo au nom du créateur sont compris, sans supplément : vous voyez les visites et les ventes qui viennent de la campagne." },
];
export const SUITE: Etape[] = [
  { titre: "Vous répondez au mail", texte: "Une phrase suffit, sans engagement." },
  { titre: "Vous signez le devis", texte: "Marc vous l'envoie avec le contrat." },
  { titre: "Vous validez la vidéo", texte: "Avant tout le monde, avec une série de retouches comprise." },
  { titre: "Vous recevez les résultats", texte: "30 jours après la publication." },
];
export const CONDITIONS: string[] = [
  "Prix nets, TVA non applicable (article 293 B du CGI).",
  "Acompte de 50 % à la signature, le solde après publication.",
  "Tournage sous 3 semaines après réception des produits.",
  "Mention « Collaboration commerciale » sur chaque publication, obligatoire.",
];

/** Un contenu quelconque ramené à la forme d'une page : tout champ inconnu tombe, tout est borné. */
export function lirePage(v: unknown): PageVente {
  const o = obj(v), ou = obj(o.ouverture), ti = obj(o.titres);
  const langue = languePage(o.langue);
  const T = enLangue(TITRES, langue);
  const formules = avecIds(liste(o.formules, MAX.formules).map((x): Formule => {
    const f = obj(x), c = obj(f.comparer);
    return {
      id: txt(f.id, 24), nom: txt(f.nom, 40), phrase: txt(f.phrase, 320), contenu: txt(f.contenu, 160),
      mois: liste(f.mois, MAX.mois).map((m) => txt(m, 30)), parMois: txt(f.parMois, 60),
      comparer: ID.test(String(c.avec ?? "")) && entier(c.fois, 24) > 1 ? { avec: String(c.avec), fois: entier(c.fois, 24) } : null,
    };
  }), "f");
  return {
    langue,
    marque: txt(o.marque, 120),
    ouverture: { ...titre(ou), phrase: txt(ou.phrase, 280), legende: txt(ou.legende, 80), image: estVideo(media(ou.image)) ? "" : media(ou.image), video: estVideo(media(ou.video)) ? media(ou.video) : "" },
    idee: idee(o.idee),
    compris: txt(o.compris, 600),
    titres: { compris: titre(ti.compris, T.compris), idees: titre(ti.idees, T.idees), createurs: titre(ti.createurs, T.createurs), ensemble: titre(ti.ensemble, T.ensemble), formules: titre(ti.formules, T.formules), suite: titre(ti.suite, T.suite), preuves: titre(ti.preuves, T.preuves), questions: titre(ti.questions, T.questions) },
    createurs: liste(o.createurs, MAX.createurs).map((x): CreateurPage => {
      const c = obj(x);
      return { id: /^[0-9a-f-]{36}$/i.test(String(c.id ?? "")) ? String(c.id) : "", nom: txt(c.nom, 60), compte: txt(c.compte, 100), role: txt(c.role, 60), accroche: txt(c.accroche, 400), atouts: liste(c.atouts, MAX.atouts).map((x) => txt(x, 140)), choisir: txt(c.choisir, 200), limites: txt(c.limites, 600), collabs: collabs(c.collabs), photo: media(c.photo), idees: (Array.isArray(c.idees) ? liste(c.idees, MAX.idees) : Object.values(obj(c.idee)).some(Boolean) ? [c.idee] : []).map(ideeCreateur), chiffres: chiffres(c.chiffres), prix: prix(c.prix), pleins: prix(c.pleins), unites: unitesDe(c.unites) };
    }),
    ensemble: { points: liste(obj(o.ensemble).points, MAX.points).map((x) => ({ titre: txt(obj(x).titre, 50), texte: txt(obj(x).texte, 320) })), ordre: liste(obj(o.ensemble).ordre, MAX.points).map((x) => ({ titre: txt(obj(x).titre, 50), texte: txt(obj(x).texte, 260) })), conseil: txt(obj(o.ensemble).conseil, 360) },
    questions: ("questions" in o ? liste(o.questions, MAX.questions) : enLangue(QUESTIONS, langue)).map((x) => ({ titre: txt(obj(x).titre, 110), texte: txt(obj(x).texte, 400) })),
    source: txt(o.source, 260),
    formules,
    options: avecIds(liste(o.options, MAX.options).map((x): OptionPage => {
      const p = obj(x);
      return { id: txt(p.id, 24), nom: txt(p.nom, 60), detail: txt(p.detail, 160), pct: entier(p.pct, 300), pas: entier(p.pas, 12) || (p.id === "dro" ? 3 : 1), max: entier(p.max, 6) || 3, offerts: entier(p.offerts, 6), incluse: liste(p.incluse, MAX.formules).map(String).filter((k) => ID.test(k)) };
    }), "o"),
    suite: ("suite" in o ? liste(o.suite, MAX.suite) : enLangue(SUITE, langue)).map((x) => ({ titre: txt(obj(x).titre, 50), texte: txt(obj(x).texte, 220) })),
    conditions: ("conditions" in o ? liste(o.conditions, MAX.conditions) : enLangue(CONDITIONS, langue)).map((x) => txt(x, 220)),
    validite: /^\d{4}-\d{2}-\d{2}$/.test(String(o.validite ?? "")) ? String(o.validite) : "",
    note: txt(o.note, 1000),
    geste: entier(o.geste, 40),
  };
}

export function lireFiche(v: unknown): FicheVente {
  const o = obj(v), ou = obj(o.ouverture);
  return {
    compte: txt(o.compte, 100), role: txt(o.role, 60), accroche: txt(o.accroche, 400), atouts: liste(o.atouts, MAX.atouts).map((x) => txt(x, 140)), limites: txt(o.limites, 600), collabs: collabs(o.collabs), photo: media(o.photo), sansAbonnes: o.sansAbonnes === true,
    ouverture: { image: estVideo(media(ou.image)) ? "" : media(ou.image), video: estVideo(media(ou.video)) ? media(ou.video) : "", phrase: txt(ou.phrase, 280) },
    idee: idee(o.idee), prix: prix(o.prix),
  };
}

// ── Ce que la marque voit ────────────────────────────────────────────────────

/** Le prix d'une formule pour un choix de créateurs, calculé ici et nulle part ailleurs : la page l'affiche tel quel. */
export type Tarif = { total: number; /** À l'unité, sans remise ; égal au total s'il n'y a rien à comparer. */ plein: number; bonus: boolean };
export type PagePublique = Omit<PageVente, "createurs" | "note" | "formules"> & {
  createurs: (Omit<CreateurPage, "id" | "pleins" | "prix" | "limites"> & { cle: string; /** Ses vues habituelles par Reel, si la page les montre. */ vues: number | null })[];
  /** `q` : ce que la formule contient, pour le calendrier et le détail. null : formule écrite à la main. */
  formules: (Formule & { q: Omit<Unites, "ugc"> | null })[];
  /** Un par choix possible de créateurs : « c1 », « c2 », « c1+c2 »… puis par formule. Pas de prix : la formule n'y est pas. */
  tarifs: Record<string, Record<string, Tarif>>;
};

/** Le prix à l'unité d'un créateur : celui de la grille ; un prix changé à la main le fait bouger d'autant. */
function pleinDe(c: CreateurPage, f: string): number {
  const seul = c.prix[f] ?? 0, grille = c.pleins[f] ?? 0, pct = REMISES_ENSEMBLE[f]?.[0];
  if (!seul || pct === undefined) return seul;
  const attendu = grille ? prixEnsemble(f, [grille])!.total : 0;
  return grille && Math.abs(attendu - seul) <= Math.max(10, grille * 0.02) ? grille : Math.round(seul / (1 - pct / 100));
}
export function tarif(createurs: readonly CreateurPage[], f: string): Tarif | null {
  const seuls = createurs.map((c) => c.prix[f] ?? 0);
  if (!createurs.length || seuls.some((n) => !n)) return null;
  const somme = seuls.reduce((a, n) => a + n, 0), pleins = createurs.map((c) => pleinDe(c, f));
  if (createurs.length === 1) { const g = createurs[0].pleins[f] ?? 0; return { total: somme, plein: g > somme ? g : somme, bonus: false }; }
  const e = prixEnsemble(f, pleins);
  return e ? { total: Math.min(e.total, somme), plein: Math.max(e.plein, somme), bonus: e.bonus } : { total: somme, plein: somme, bonus: false };
}

/** Les quatre prix à l'unité sont là : la marque peut composer. */
export const unitesPretes = (u: Unites | null): u is Unites => !!u && u.reel > 0 && u.carrousel > 0 && u.post > 0 && u.lots > 0;
const avecGeste = (total: number, geste: number) => (geste ? arrondi(total * (1 - geste / 100)) : total);
/** Les vues habituelles montrées sur la page, et seulement elles : « 136 000 vues, par Reel d'habitude ». */
function vuesDe(c: CreateurPage): number | null {
  const x = c.chiffres.find((y) => y.source && y.date && /^(?:par|per) Reel/.test(y.nom) && /^[\d\s.,]+ ?(?:vues|views)$/.test(y.valeur));
  return x ? Number(x.valeur.replace(/\D/g, "")) || null : null;
}
/** Un prix qui compte dans les formules a changé (l'UGC n'y est pas). */
export const unitesChangees = (a: Unites | null, b: Unites | null) => (["reel", "carrousel", "post", "lots"] as const).some((k) => (a?.[k] ?? 0) !== (b?.[k] ?? 0));
/** Un prix à l'unité change : les formules de départ suivent, avec les remises de toujours. */
export function depuisUnites(c: CreateurPage): CreateurPage {
  if (!unitesPretes(c.unites)) return c;
  const prix = { ...c.prix }, pleins = { ...c.pleins };
  for (const [k, q] of Object.entries(COMPOS)) {
    const lots = q.stories / 3, e = prixCampagne(q.reel + (q.carrousel ?? 0) + lots, [q.reel * c.unites.reel + (q.carrousel ?? 0) * c.unites.carrousel + lots * c.unites.lots]);
    if (e) { prix[k] = e.total; pleins[k] = e.plein; }
  }
  return { ...c, prix, pleins };
}

/** Ce qui sort vers la marque, champ par champ. Les lignes vides ne s'affichent pas. */
export function pagePublique(p: PageVente): PagePublique {
  const formules = p.formules.filter((f) => f.nom);
  const ids = new Set(formules.map((f) => f.id));
  const presents = p.createurs.map((c, i) => ({ c, cle: `c${i + 1}` })).filter(({ c }) => c.nom);
  const tarifs: PagePublique["tarifs"] = {};
  for (let m = 1; m < 1 << presents.length; m++) {
    const pris = presents.filter((_, i) => m & (1 << i));
    tarifs[pris.map((x) => x.cle).join("+")] = Object.fromEntries(formules.flatMap((f) => { const t = tarif(pris.map((x) => x.c), f.id); return t ? [[f.id, { ...t, total: avecGeste(t.total, p.geste) }]] : []; }));
  }
  return {
    langue: p.langue,
    marque: p.marque,
    ouverture: { fin: p.ouverture.fin, gras: p.ouverture.gras, phrase: p.ouverture.phrase, legende: p.ouverture.legende, image: p.ouverture.image, video: p.ouverture.video },
    compris: p.compris,
    idee: { fin: p.idee.fin, gras: p.idee.gras, temps: p.idee.temps.filter((t) => t.titre || t.texte).map((t) => ({ titre: t.titre, texte: t.texte, secondes: t.secondes, image: t.image, video: t.video })) },
    titres: p.titres,
    createurs: presents.map(({ c, cle }) => ({
      cle, nom: c.nom, compte: c.compte, role: c.role, accroche: c.accroche, atouts: c.atouts.filter(Boolean), choisir: c.choisir, collabs: c.collabs.filter((x) => x.marque).map((x) => ({ marque: x.marque, quoi: x.quoi, resultat: x.resultat, source: x.source, date: x.date, avis: x.avis, auteur: x.auteur, image: x.image, video: x.video, lien: x.lien })), vues: vuesDe(c), photo: c.photo, unites: c.unites && presents.every((x) => unitesPretes(x.c.unites)) ? { reel: c.unites.reel, carrousel: c.unites.carrousel, post: c.unites.post, lots: c.unites.lots, ugc: c.unites.ugc ?? 0 } : null,
      idees: c.idees.filter((i) => i.titre || i.resume).map((i) => ({ titre: i.titre, resume: i.resume, format: i.format, debut: i.debut, deroule: i.deroule.filter((d) => d.texte).map((d) => ({ moment: d.moment, texte: d.texte })), produit: i.produit, stories: i.stories, pourquoi: i.pourquoi })),
      chiffres: c.chiffres.filter((x) => x.nom && x.valeur && x.source && x.date).map((x) => ({ nom: x.nom, valeur: x.valeur, source: x.source, date: x.date })),
    })),
    tarifs,
    ensemble: presents.length > 1 ? { points: p.ensemble.points.filter((x) => x.titre || x.texte).map((x) => ({ titre: x.titre, texte: x.texte })), ordre: p.ensemble.ordre.filter((x) => x.titre || x.texte).map((x) => ({ titre: x.titre, texte: x.texte })), conseil: p.ensemble.conseil } : { points: [], ordre: [], conseil: "" },
    questions: p.questions.filter((x) => x.titre && x.texte).map((x) => ({ titre: x.titre, texte: x.texte })),
    source: p.source,
    geste: p.geste,
    formules: formules.map((f) => ({ id: f.id, nom: f.nom, phrase: f.phrase, contenu: f.contenu, mois: f.mois.filter(Boolean), parMois: f.parMois, comparer: f.comparer && ids.has(f.comparer.avec) ? f.comparer : null, q: contenuDe(f) })),
    options: p.options.filter((o) => o.nom && o.pct > 0).map((o) => ({ id: o.id, nom: o.nom, detail: o.detail, pct: o.pct, pas: o.pas, max: o.max, offerts: o.offerts, incluse: o.incluse.filter((k) => ids.has(k)) })),
    suite: p.suite.filter((e) => e.titre).map((e) => ({ titre: e.titre, texte: e.texte })),
    conditions: p.conditions.filter(Boolean),
    validite: p.validite,
  };
}

export type LignePage = { publie?: unknown; publie_le?: string | null; coupe_le?: string | null; brouillon?: unknown };
export type EtatPage = "brouillon" | "en_ligne" | "expiree" | "coupee";

/** L'état du lien aujourd'hui (jour de Paris, AAAA-MM-JJ). */
export function etatPage(l: LignePage, jour: string): EtatPage {
  if (!l.publie || !l.publie_le) return "brouillon";
  if (l.coupe_le) return "coupee";
  const fin = lirePage(l.publie).validite;
  return !fin || fin < jour ? "expiree" : "en_ligne";
}

/** Le brouillon dit autre chose que la page en ligne. */
export function aRepublier(l: LignePage): boolean {
  return !!l.publie && JSON.stringify(pagePublique(lirePage(l.brouillon))) !== JSON.stringify(pagePublique(lirePage(l.publie)));
}

// ── Les montants ─────────────────────────────────────────────────────────────

export const euros = (n: number) => `${Math.round(n).toLocaleString("fr-FR").replace(/\s/g, "\u00a0")}\u00a0€`;

// ── Avant de mettre en ligne ─────────────────────────────────────────────────

/** Mots qui ne doivent jamais arriver chez une marque (argent interne de l'agence). */
const INTERNE = /(^|[^\p{L}])(commissions?|plancher|reversements?|revers[ée]e?s?|marge|part agence|net cr[ée]at\p{L}*|taux agence|en interne|note interne|agency (?:fee|cut)|floor price|margin|payout|internal note)(?=$|[^\p{L}])/iu;

/** « 245 000 abonnés », « 1,2 M de vues », « 68 % » : un chiffre de créateur écrit en toutes lettres échappe au contrôle. */
const CHIFFRE_LIBRE = /\d[\d\s.,]*(?:k|m|mille|millions?|thousand)?\s?(?:de\s|d['’])?(?:vues|abonn\p{L}*|followers|views|comptes touch\p{L}*|%|pour cent|percent)/iu;
const textesLibres = (p: PagePublique) => textes({ ouverture: { ...p.ouverture, image: "", video: "" }, compris: p.compris, idee: p.idee.temps.map((t) => ({ titre: t.titre, texte: t.texte })), createurs: p.createurs.map((c) => ({ role: c.role, accroche: c.accroche, atouts: c.atouts, choisir: c.choisir, faits: c.collabs.map((x) => x.quoi), idees: c.idees })), ensemble: p.ensemble, questions: p.questions });

function textes(v: unknown, chemin = ""): [string, string][] {
  if (typeof v === "string") return [[chemin, v]];
  if (Array.isArray(v)) return v.flatMap((x, i) => textes(x, `${chemin}.${i + 1}`));
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => textes(x, chemin ? `${chemin}.${k}` : k));
  return [];
}

/** Ce qui empêche la mise en ligne (vide : tout est bon). */
export function problemes(p: PageVente, jour: string): string[] {
  const pub = pagePublique(p);
  const out: string[] = [];
  if (!pub.marque) out.push("Le nom de la marque manque");
  if (!pub.ouverture.fin && !pub.ouverture.gras) out.push("Le grand titre manque");
  if (!pub.createurs.length) out.push("Aucun créateur");
  if (!pub.formules.length) out.push("Aucune formule");
  for (const c of pub.createurs) {
    const sans = pub.formules.filter((f) => !pub.tarifs[c.cle][f.id]).map((f) => f.nom);
    if (sans.length) out.push(`Prix manquant pour ${c.nom} : ${sans.join(", ")}`);
  }
  // Aucun chiffre faux chez une marque (Gianni, 1er janvier 2027) : une source, une date, et pas trop vieux.
  for (const c of p.createurs.filter((x) => x.nom)) {
    for (const x of c.chiffres.filter((y) => y.nom || y.valeur)) {
      const nom = `« ${[x.valeur, x.nom].filter(Boolean).join(" ")} » (${c.nom})`, jours = x.date ? Math.round((Date.parse(jour) - Date.parse(x.date)) / 864e5) : 0;
      if (!x.nom || !x.valeur || !x.source || !x.date) out.push(`Chiffre sans preuve : ${nom}, il manque ${!x.source ? "sa source" : !x.date ? "sa date" : "son texte"}`);
      else if (jours < 0) out.push(`Chiffre daté dans le futur : ${nom}`);
      else if (jours > (/Instagram/.test(x.source) ? 7 : 90)) out.push(`Chiffre trop ancien : ${nom}, relis ses chiffres`);
    }
  }
  if (p.createurs.some((c) => c.chiffres.some((x) => /relev[ée]|statistiques de/.test(x.source) === (p.langue === "en") && x.source))) out.push("Les chiffres sont dans l'autre langue : relis les chiffres");
  for (const [ou, t] of textesLibres(pub)) { const m = CHIFFRE_LIBRE.exec(t); if (m) out.push(`« ${m[0].trim()} » est un chiffre écrit dans un texte (${ou}) : mets le dans ses chiffres, avec sa source`); }
  // Deux idées complètes par créateur, toujours : une seule ligne ne fait pas choisir (Gianni, 1er janvier 2027).
  for (const c of pub.createurs) {
    const pretes = c.idees.filter((i) => i.titre && i.resume && i.deroule.length >= 3 && i.produit && i.pourquoi).length;
    if (pretes < IDEES_MIN) out.push(`${c.nom} ${pretes ? "a une seule idée complète" : "n'a aucune idée complète"} : il en faut ${IDEES_MIN} au moins (l'idée racontée, trois moments, le produit, pourquoi lui)`);
  }
  if (pub.createurs.length > 1 && pub.ensemble.points.length < 2) out.push("« Pourquoi ensemble » est trop court : dis au moins deux façons dont ils se complètent");
  // La campagne sur mesure est sur toutes les pages, toujours (Gianni, 1er janvier 2027, 20 h 14).
  for (const c of p.createurs) if (c.nom && !unitesPretes(c.unites)) out.push(`Les prix à l'unité de ${c.nom} manquent : sans eux, la marque ne peut pas composer sa campagne`);
  for (const c of pub.createurs) for (const x of c.collabs) {
    if (x.resultat && (!x.source || !x.date)) out.push(`Le résultat de ${c.nom} pour ${x.marque} n'a pas sa source ou sa date`);
    if (x.avis && !x.auteur) out.push(`L'avis de ${x.marque} n'a pas de nom : dis qui l'a écrit`);
  }
  if (!p.validite) out.push("La date de fin manque");
  else if (p.validite < jour) out.push("La date de fin est passée");
  for (const [ou, t] of textes(pub)) {
    const m = INTERNE.exec(t);
    if (m) out.push(`« ${m[2]} » est un mot interne (${ou})`);
    const agence = presenteEnAgence(t);
    if (agence) out.push(`« ${agence} » présente TTP comme une agence (${ou}) : écris « Marc, talent manager », « les créateurs que j'accompagne »`);
  }
  return [...new Set(out)];
}

/** Longueur visée, en signes : au-delà, une marque décroche sur son téléphone (Marc, 29 décembre 2026). */
export const COURT = { ouverture: 150, temps: 90, accroche: 200, compris: 420, resume: 220, moment: 170, idee: 240, role: 40, point: 200, phrase: 90, contenu: 90, detail: 60, suite: 70 } as const;
export const IDEES_MIN = 2;
function tropLongs(p: PageVente): string[] {
  const l: [string, string, number][] = [
    ["la phrase d'ouverture", p.ouverture.phrase, COURT.ouverture],
    ...p.idee.temps.map((t): [string, string, number] => [`l'idée « ${t.titre} »`, t.texte, COURT.temps]),
    ["ce qu'on a compris", p.compris, COURT.compris],
    ...p.createurs.flatMap((c): [string, string, number][] => [[`l'accroche de ${c.nom}`, c.accroche, COURT.accroche], [`le rôle de ${c.nom}`, c.role, COURT.role], ...c.idees.flatMap((i): [string, string, number][] => [[`« ${i.titre} » (resume)`, i.resume, COURT.resume], ...i.deroule.map((d): [string, string, number] => [`« ${i.titre} » (${d.moment || "un moment"})`, d.texte, COURT.moment]), ...(["debut", "produit", "stories", "pourquoi"] as const).map((k): [string, string, number] => [`« ${i.titre} » (${k})`, i[k], COURT.idee])])]),
    ...p.ensemble.points.map((x): [string, string, number] => [`« ${x.titre} »`, x.texte, COURT.point]),
    ...p.formules.flatMap((f): [string, string, number][] => [[`la phrase de « ${f.nom} »`, f.phrase, COURT.phrase], [`le contenu de « ${f.nom} »`, f.contenu, COURT.contenu]]),
    ...p.options.map((o): [string, string, number] => [`l'option « ${o.nom} »`, o.detail, COURT.detail]),
    ...p.suite.map((e): [string, string, number] => [`l'étape « ${e.titre} »`, e.texte, COURT.suite]),
  ];
  return l.filter(([, t, max]) => t.length > max).map(([ou, t, max]) => `${ou} (${t.length} signes, vise ${max})`);
}

/** Ce que l'éditeur signale sans bloquer. `planchers` : plancher HT par créateur (id) et par formule. */
export function avertissements(p: PageVente, o: { minimum: number; planchers?: Record<string, Record<string, number>> }): string[] {
  const out: string[] = [];
  for (const c of p.createurs) {
    for (const f of p.formules) {
      const v = c.prix[f.id] ?? 0;
      if (!v) continue;
      const pl = o.planchers?.[c.id]?.[f.id] ?? 0;
      const reel = avecGeste(v, p.geste);
      if (pl && reel < pl) out.push(`${c.nom}, ${f.nom} : ${euros(reel)} est sous le plancher (${euros(pl)})`);
      else if (reel < o.minimum) out.push(`${c.nom}, ${f.nom} : ${euros(reel)} est sous le minimum d'un deal (${euros(o.minimum)})`);
    }
    if (c.nom && !c.photo) out.push(`${c.nom} n'a pas de photo`);
    if (c.nom && !c.chiffres.length) out.push(`${c.nom} n'a aucun chiffre récent et prouvé`);
    if (c.nom && !c.atouts.some(Boolean)) out.push(`${c.nom} n'a pas encore ses atouts`);
    if (c.nom && p.createurs.length > 1 && !c.choisir) out.push(`Dis quand choisir ${c.nom} plutôt que les autres`);
  }
  const fr = resteFrancais(p);
  if (fr.length) out.push(`Encore en français : « ${couper(fr[0], 60)} »${fr.length > 1 ? `, et ${fr.length - 1} autre${fr.length > 2 ? "s" : ""} texte${fr.length > 2 ? "s" : ""}` : ""}`);
  if (!p.compris) out.push("« Ce qu'on a compris de vous » est vide : c'est ce qui prouve que la page est faite pour elle");
  if (p.createurs.length > 1 && !p.ensemble.ordre.length) out.push("« Pourquoi ensemble » ne dit pas dans quel ordre ils publient");
  if (p.geste) out.push(`Geste commercial de ${p.geste} % en plus des remises : au-delà des 25 % habituels`);
  const longs = tropLongs(p);
  if (longs.length) out.push(`Trop long pour convaincre : ${longs.join(", ")}`);
  return out;
}

// ── Modifier champ par champ (Alfred) ────────────────────────────────────────

export type Modification = { chemin: string; valeur: unknown };
const plier = (s: unknown) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const INTERDITS = new Set(["__proto__", "constructor", "prototype"]);

/** La place d'un élément dans une liste : « 1 » (le premier), son id, son nom ou son titre (le début suffit) ; « + » : à la fin. */
function place(l: unknown[], mot: string): number {
  if (mot === "+") return l.length;
  if (/^\d{1,2}$/.test(mot)) return Number(mot) - 1;
  const m = plier(mot);
  const exact = l.findIndex((x) => [obj(x).id, obj(x).nom, obj(x).titre].some((y) => y && plier(y) === m));
  return exact >= 0 ? exact : l.findIndex((x) => [obj(x).nom, obj(x).titre].some((y) => y && plier(y).startsWith(m)));
}

/**
 * Applique des modifications à une page ou à un dossier de créateur. `lire` ramène le résultat à sa
 * forme : ce qui n'y survit pas (champ inconnu, adresse d'image refusée, liste pleine) est une
 * erreur, et rien n'est appliqué.
 */
export function modifier<T>(actuel: T, modifs: readonly Modification[], lire: (v: unknown) => T): { contenu: T } | { erreur: string } {
  let v = structuredClone(actuel) as unknown;
  for (const m of modifs) {
    const pas = String(m?.chemin ?? "").split(".").map((x) => x.trim()).filter(Boolean);
    if (!pas.length || pas.length > 8 || pas.some((x) => INTERDITS.has(x))) return { erreur: `chemin illisible « ${m?.chemin ?? ""} »` };
    const reels: (string | number)[] = [];
    const copie = structuredClone(v);
    let cible = copie as Json | unknown[];
    for (let i = 0; i < pas.length; i++) {
      const fin = i === pas.length - 1;
      let cle: string | number = pas[i];
      if (Array.isArray(cible)) {
        cle = place(cible, pas[i]);
        if (cle < 0 || cle > cible.length || (cle === cible.length && !fin && pas[i] !== "+")) return { erreur: `« ${pas[i]} » introuvable (${m.chemin})` };
      }
      reels.push(cle);
      const t = cible as Record<string | number, unknown>;
      if (fin) {
        if (m.valeur === null || m.valeur === undefined) {
          if (Array.isArray(cible)) cible.splice(cle as number, 1);
          else delete t[cle];
        } else t[cle] = m.valeur;
      } else {
        if (t[cle] === null || typeof t[cle] !== "object") t[cle] = {};
        cible = t[cle] as Json | unknown[];
      }
    }
    const lu = lire(copie);
    const perdu = m.valeur === null || m.valeur === undefined ? null : perte(m.valeur, reels.reduce<unknown>((c, k) => (c && typeof c === "object" ? (c as Json)[k] : undefined), lu));
    if (perdu !== null) {
      return { erreur: `« ${[m.chemin, perdu].filter(Boolean).join(".")} » refusé : champ inconnu, valeur illisible, liste pleine, ou image qui ne vient pas du stockage de l'app (.mp4 pour une vidéo)` };
    }
    v = lu;
  }
  return { contenu: lire(v) };
}

/** Le chemin du premier morceau de `voulu` que la lecture n'a pas gardé ; null : tout y est. */
function perte(voulu: unknown, garde: unknown): string | null {
  if (voulu === null || voulu === undefined || voulu === "" || voulu === 0) return null;
  if (typeof voulu !== "object") return garde === undefined || garde === null || garde === "" || garde === 0 || typeof garde === "object" ? "" : null;
  if (!garde || typeof garde !== "object") return "";
  for (const [k, x] of Object.entries(voulu)) {
    const p = perte(x, (garde as Json)[k]);
    if (p !== null) return [k, p].filter(Boolean).join(".");
  }
  return null;
}

// ── Préparer une page ────────────────────────────────────────────────────────

const propre = (s: unknown) => txt(s, 60);

export type LigneCreateur = { id: string; name: string; handle?: string | null; niche?: string | null; ville?: string | null; photo_url?: string | null; mediakit?: unknown; /** La relève quotidienne (creators.ig). */ ig?: unknown };
/** Ce que la grille de prix donne pour un créateur : formules remisées, à l'unité, et le prix d'un Reel seul. */
export type PrixCreateur = { prix?: Record<string, number>; pleins?: Record<string, number>; reel?: number | null; unites?: Unites | null };
export type Preuves = { jour: string; releves?: readonly ReleveLu[] | null; langue?: LanguePage; cible?: Donnees["cible"] };

/** Ses points forts d'aujourd'hui, six au plus, chacun avec sa source et sa date. */
export const chiffresDuJour = (c: LigneCreateur, sansAbonnes: boolean, reel: number | null, o: Preuves): ChiffrePage[] =>
  pointsDuCreateur({ jour: o.jour, ig: c.ig, releves: o.releves, prixReel: reel, sansAbonnes, cible: o.cible, langue: o.langue, mediakit: c.mediakit }).montres.map((x) => ({ nom: x.texte, valeur: x.chiffre, source: x.source, date: x.date }));

const nomPropre = (s: string) => s.trim().toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

/** Le bloc d'un créateur : son dossier de vente, ses chiffres prouvés et la grille. Jamais un chiffre du media kit. */
export function blocCreateur(c: LigneCreateur, ficheBrute: unknown, grille: PrixCreateur, preuves: Preuves): CreateurPage {
  const f = lireFiche(ficheBrute), photos = obj(obj(c.mediakit).photos);
  return {
    id: c.id,
    nom: nomPropre(c.name),
    compte: f.compte || [propre(c.handle) && `@${propre(c.handle).replace(/^@/, "")}`, propre(c.niche).toLowerCase()].filter(Boolean).join(", "),
    role: f.role,
    accroche: f.accroche,
    atouts: [...f.atouts], choisir: "", limites: f.limites, collabs: f.collabs.map((x) => ({ ...x })),
    photo: f.photo || media(photos.hero) || media(photos.contact) || media(c.photo_url),
    idees: [],
    chiffres: chiffresDuJour(c, f.sansAbonnes, grille.reel ?? null, preuves),
    prix: { ...grille.prix, ...Object.fromEntries(Object.entries(f.prix).filter(([, n]) => n > 0)) },
    pleins: { ...grille.pleins },
    unites: grille.unites ?? null,
  };
}

/** Les formules de départ, et leurs contenus pour la grille de prix (_shared/prixGrille.ts). */
export const COMPOS: Record<string, { reel: number; carrousel?: number; stories: number }> = { trois: { reel: 3, stories: 9 }, deux: { reel: 2, stories: 6 }, lancement: { reel: 1, carrousel: 1, stories: 3 }, un: { reel: 1, stories: 3 } };
/** Le prix d'un contenu seul, tel que la grille le donne. */
export const unitesGrille = (g: { prix: { reel: number; carrousel: number; post: number; stories: number; ugc: number } }): Unites => ({ reel: g.prix.reel, carrousel: g.prix.carrousel, post: g.prix.post, lots: g.prix.stories, ugc: g.prix.ugc });
/** Quatre formules, plus la campagne sur mesure (Gianni, 1er janvier 2027 au soir : « plusieurs possibilités »). */
/** Ce qu'une formule contient, seulement si son texte dit encore la même chose (Marc peut l'avoir changé à la main). */
const contenuDe = (f: Formule): Omit<Unites, "ugc"> | null => {
  const c = COMPOS[f.id];
  if (!c) return null;
  const dits = (f.contenu.match(/\d+/g) ?? []).map(Number), attendus = [c.reel, ...(c.carrousel ? [c.carrousel] : []), c.stories];
  return attendus.every((n, i) => dits[i] === n) ? { reel: c.reel, carrousel: c.carrousel ?? 0, post: 0, lots: c.stories / 3 } : null;
};
const FORMULES = (mois: string[]): Formule[] => [
  { id: "trois", nom: "Trois mois", phrase: "Notre conseil. Une vidéo par mois, pour qu'on se souvienne de vous.", contenu: "3 Reels et 9 stories par créateur, à republier chez vous pendant 3 mois.", mois: mois.slice(0, 3), parMois: "1 Reel, 3 stories", comparer: { avec: "un", fois: 3 } },
  { id: "deux", nom: "Deux vidéos", phrase: "Deux idées différentes, pour voir laquelle plaît le plus.", contenu: "2 Reels et 6 stories par créateur.", mois: mois.slice(0, 2), parMois: "1 Reel, 3 stories", comparer: { avec: "un", fois: 2 } },
  { id: "lancement", nom: "Lancement", phrase: "Une vidéo qui donne envie, un carrousel qui explique.", contenu: "1 Reel, 1 carrousel et 3 stories par créateur.", mois: mois.slice(0, 1), parMois: "1 Reel, 1 carrousel, 3 stories", comparer: null },
  { id: "un", nom: "Une vidéo", phrase: "Pour un premier essai.", contenu: "1 Reel et 3 stories par créateur.", mois: mois.slice(0, 1), parMois: "1 Reel, 3 stories", comparer: null },
];

/** Relit les chiffres de chaque créateur d'une page : un chiffre passé sous son seuil ou sans preuve s'en va. Les prix déjà
 *  écrits ne bougent jamais ; ceux qui manquent (formule ajoutée, prix à l'unité) viennent de la grille. */
export const rafraichir = (p: PageVente, lus: readonly ({ ligne: LigneCreateur; fiche?: unknown; releves?: readonly ReleveLu[] | null } & PrixCreateur)[], jour: string): PageVente => ({
  ...p,
  createurs: p.createurs.map((c) => {
    const l = lus.find((x) => x.ligne.id === c.id);
    return l ? { ...c, prix: completer(c.prix, l.prix), pleins: completer(c.pleins, l.pleins), unites: c.unites ? { ...c.unites, ugc: c.unites.ugc ?? l.unites?.ugc ?? null } : l.unites ?? null, chiffres: chiffresDuJour(l.ligne, lireFiche(l.fiche).sansAbonnes, l.reel ?? null, { jour, releves: l.releves, langue: p.langue }) } : c;
  }),
});

const completer = (a: Record<string, number>, b: Record<string, number> = {}) => ({ ...b, ...Object.fromEntries(Object.entries(a).filter(([, n]) => n > 0)) });
const plusJours = (jour: string, n: number) => new Date(Date.parse(`${jour}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const nomMois = (jour: string, n: number) => {
  const d = new Date(Date.UTC(Number(jour.slice(0, 4)), Number(jour.slice(5, 7)) - 1 + n, 1));
  const m = d.toLocaleDateString("fr-FR", { month: "long", timeZone: "UTC" });
  return m[0].toUpperCase() + m.slice(1);
};
export const jourFr = (iso: string) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "");

export type Barreme = { rightsPct?: number; paidPct?: number; paidFree?: number; exclRestrictedPct?: number };

/** Une page neuve, prête à relire : les dossiers des créateurs, les formules et le barème de l'agence. */
export function nouvellePage(o: {
  marque: string;
  jour: string;
  createurs: ({ ligne: LigneCreateur; fiche?: unknown; releves?: readonly ReleveLu[] | null } & PrixCreateur)[];
  cible?: Donnees["cible"];
  bareme?: Barreme;
  langue?: LanguePage;
}): PageVente {
  const premiere = o.createurs[0] ? lireFiche(o.createurs[0].fiche) : lireFiche({});
  const blocs = o.createurs.slice(0, MAX.createurs).map((c) => blocCreateur(c.ligne, c.fiche, c, { jour: o.jour, releves: c.releves, langue: o.langue, cible: o.cible }));
  const b = o.bareme ?? {};
  return changerLanguePage(lirePage({
    marque: o.marque,
    ouverture: {
      fin: premiere.idee.fin || "Une idée", gras: premiere.idee.gras || `pour ${o.marque}`,
      phrase: premiere.ouverture.phrase || `Une vidéo pensée pour ${o.marque}${blocs.length ? `, avec ${blocs.map((b) => b.nom.split(" ")[0]).join(" et ")}` : ""}.`,
      legende: blocs[0]?.nom ?? "", image: premiere.ouverture.image || blocs[0]?.photo || "", video: premiere.ouverture.video,
    },
    idee: premiere.idee,
    createurs: blocs,
    titres: { ...TITRES, idees: blocs.length > 1 ? { fin: "Des idées", gras: "pour chacun" } : TITRES.idees },
    source: blocs.length ? "Chaque chiffre porte sa date et vient du compte du créateur. Aucune vue n'est garantie." : "",
    formules: FORMULES([1, 2, 3].map((n) => nomMois(o.jour, n))),
    options: [
      { id: "pub", nom: "Diffusion en publicité", detail: "Sur Instagram et Facebook", pct: b.paidPct ?? 0, pas: 1, max: 3, offerts: b.paidFree ?? 0, incluse: [] },
      { id: "exc", nom: "Exclusivité dans votre secteur", detail: "Aucun concurrent direct pendant ce temps", pct: b.exclRestrictedPct ?? 0, pas: 1, max: 3, offerts: 0, incluse: [] },
      { id: "dro", nom: "Republication sur vos comptes", detail: "Vous publiez aussi les vidéos chez vous", pct: b.rightsPct ?? 0, pas: 3, max: 4, offerts: 0, incluse: ["trois"] },
    ],
    suite: SUITE,
    conditions: CONDITIONS,
    validite: plusJours(o.jour, 21),
    note: "",
    geste: 0,
  }), o.langue ?? "fr");
}

/** La page dans l'autre langue : ce qui n'a pas été réécrit suit, le reste est à traduire à la main (ou par Alfred). */
export const changerLanguePage = (p: PageVente, langue: LanguePage): PageVente =>
  p.langue === langue ? p : lirePage({ ...enLangue({ ...p, createurs: [] }, langue), createurs: p.createurs.map((c) => ({ ...enLangue(c, langue), nom: c.nom })), langue });
/** Les textes encore en français d'une page anglaise (ou l'inverse) : ce que `changerLanguePage` n'a pas su traduire. */
const ACCENTS = /[éèêàùçœôîû]|\b(?:une|des|les|pour|avec|vous|est|dans)\b/i;
export function resteFrancais(p: PageVente): string[] {
  if (p.langue !== "en") return [];
  const pub = pagePublique(p);
  return textes({ ...pub, marque: "", createurs: pub.createurs.map((c) => ({ ...c, nom: "", photo: "", cle: "", chiffres: [] })) }).filter(([, t]) => !/^https:/.test(t) && ACCENTS.test(t)).map(([, t]) => t);
}

/** Le dossier de vente tiré d'une page (« Garder pour ses prochaines pages ») : son bloc, et l'idée s'il est en tête. */
export function ficheDepuisPage(p: PageVente, i: number, ancienne: unknown): FicheVente {
  const c = p.createurs[i], a = lireFiche(ancienne);
  if (!c) return a;
  return {
    ...a, compte: c.compte, role: c.role, accroche: c.accroche, atouts: c.atouts.filter(Boolean), limites: c.limites, collabs: c.collabs, photo: c.photo, prix: c.prix,
    ...(i === 0 ? { idee: p.idee, ouverture: { image: p.ouverture.image, video: p.ouverture.video, phrase: "" } } : {}),
  };
}

// ── Ce que la page envoie ────────────────────────────────────────────────────

/** La page ne demande rien à la marque (Gianni, 1er janvier 2027 : « ça fait trop formulaire ») : ni choix à
 *  envoyer, ni question, ni accord à cliquer. Elle répond au mail de Marc. Il ne reste que la visite d'un lien venu d'un mail, et son refus. */
export type Envoi = { type: "ouverture" | "retrait"; /** Le code du contact (docs/suivi-liens.md). */ suivi: string };

/** Le corps d'un POST de la page. */
export function lireEnvoi(v: unknown): { e: Envoi; jeton: string } | { erreur: string } {
  const o = obj(v), jeton = String(o.p ?? ""), suivi = String(o.c ?? "");
  if (!lireLien(jeton)) return { erreur: "lien" };
  if (o.type !== "ouverture" && o.type !== "retrait") return { erreur: "type" };
  return /^[0-9a-f]{12}$/.test(suivi) ? { e: { type: o.type, suivi }, jeton } : { erreur: "suivi" };
}

/** Ouvertures gardées au plus, par page et par jour. */
export const PLAFOND_OUVERTURES = 40;
/** Deux ouvertures à moins de 30 minutes n'en font qu'une. */
export const cleOuverture = (ms: number) => `o:${Math.floor(ms / 1_800_000)}`;

// ── Le suivi, pour l'app et Alfred ───────────────────────────────────────────

export type LigneSuivi = { type: string; created_at: string };
export type Suivi = { ouvertures: number; derniere: string | null };
export function resumeSuivi(lignes: readonly LigneSuivi[]): Suivi {
  const o = lignes.filter((l) => l.type === "ouverture").map((l) => l.created_at).sort();
  return { ouvertures: o.length, derniere: o[o.length - 1] ?? null };
}

/** Une négociation ouverte du pipeline : la marque a montré un vrai intérêt. */
export type DealOuvert = { id: string; brand: string | null; creator?: string | null };
export type PageSuivie = LignePage & { marque: string; prospect_id?: string | null; derniere?: string | null };

/**
 * Ce qui demande un geste sur les pages de vente, et rien d'autre (guide de vente de Gianni, janvier
 * 2027) : une marque intéressée sans page, un brouillon prêt, un brouillon à finir, un lien ouvert sans
 * suite depuis trois jours, un lien qui expire dans la semaine. Vide : rien à en dire.
 */
export function pagesASuivre(pages: readonly PageSuivie[], deals: readonly DealOuvert[], jour: string): string[] {
  const nom = (d: DealOuvert) => `${d.brand}${d.creator ? ` (${d.creator})` : ""}`;
  const sans = deals.filter((d) => plier(d.brand) && !pages.some((p) => p.prospect_id === d.id || plier(p.marque) === plier(d.brand)));
  const neuves = pages.filter((p) => etatPage(p, jour) === "brouillon").map((p) => ({ marque: p.marque, manque: problemes(lirePage(p.brouillon), jour).length }));
  const ici = pages.filter((p) => etatPage(p, jour) === "en_ligne");
  const calmes = ici.filter((p) => p.derniere && p.derniere.slice(0, 10) <= plusJours(jour, -3));
  const fin = (p: PageSuivie) => lirePage(p.publie).validite;
  const expirent = ici.filter((p) => fin(p) <= plusJours(jour, 7));
  const ligne = (titre: string, l: string[], suite = "") => (l.length ? [`- ${titre} : ${l.slice(0, 8).join(", ")}${l.length > 8 ? ` et ${l.length - 8} autres` : ""}.${suite}`] : []);
  return [
    ...ligne("Marques intéressées sans page", sans.map(nom), " À préparer, sauf si le devis est déjà parti."),
    ...ligne("Pages prêtes, il manque le oui de Marc", neuves.filter((x) => !x.manque).map((x) => x.marque)),
    ...ligne("Pages à finir", neuves.filter((x) => x.manque).map((x) => `${x.marque} (${x.manque} point${x.manque > 1 ? "s" : ""})`)),
    ...ligne("Ouvertes sans suite depuis trois jours ou plus", calmes.map((p) => `${p.marque} (le ${jourFr(p.derniere!.slice(0, 10))})`), " Vérifie d'abord qu'elle n'a pas répondu. Jamais un mot à la marque sur son ouverture."),
    ...ligne("Expirent dans la semaine", expirent.map((p) => `${p.marque} (le ${jourFr(fin(p))})`)),
  ];
}

/** L'alerte de Marc (Telegram). */
export const alerteOuverture = (marque: string, fois: number): string =>
  fois > 1 ? `${marque} a rouvert sa page de vente (${fois} fois en tout). C'est un bon moment pour lui écrire, sans dire que tu l'as vu.` : `${marque} vient d'ouvrir sa page de vente.`;
