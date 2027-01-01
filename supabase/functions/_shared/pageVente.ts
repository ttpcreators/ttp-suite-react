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
import { nombre } from "./mediakitChiffres.ts";
import { enLangue, languePage, type LanguePage } from "./pageVenteLangue.ts";
import { couper } from "./texteSur.ts";

type Json = Record<string, unknown>;

export type Titre = { fin: string; gras: string };
export type Temps = { titre: string; texte: string; secondes: number; image: string; video: string };
export type Idee = Titre & { temps: Temps[] };
export type Ouverture = Titre & { phrase: string; legende: string; image: string; video: string };
export type ChiffrePage = { nom: string; valeur: string };
export type CreateurPage = {
  /** creators.id : interne, ne sort jamais. */
  id: string;
  nom: string; compte: string; accroche: string; photo: string;
  vues: string; vuesNom: string; chiffres: ChiffrePage[];
  /** Prix HT par formule (id de la formule). */
  prix: Record<string, number>;
};
export type Formule = { id: string; nom: string; phrase: string; contenu: string; mois: string[]; parMois: string; comparer: { avec: string; fois: number } | null };
export type OptionPage = { id: string; nom: string; detail: string; pct: number; incluse: string[] };
export type Etape = { titre: string; texte: string };
export type PageVente = {
  /** La langue de la page : les textes de départ et tout ce que la page ajoute (boutons, dates, montants). */
  langue: LanguePage;
  marque: string;
  ouverture: Ouverture;
  idee: Idee;
  titres: { createurs: Titre; formules: Titre; suite: Titre; question: Titre };
  createurs: CreateurPage[];
  source: string;
  formules: Formule[];
  options: OptionPage[];
  suite: Etape[];
  conditions: string[];
  /** AAAA-MM-JJ, dernier jour compris (heure de Paris). */
  validite: string;
  /** Note pour l'équipe : ne sort jamais. */
  note: string;
};

/** Le dossier de vente d'un créateur, repris dans chaque nouvelle page (table fiches_vente). */
export type FicheVente = {
  compte: string; accroche: string; photo: string; vues: string; vuesNom: string; chiffres: ChiffrePage[];
  ouverture: { image: string; video: string; phrase: string };
  idee: Idee;
  prix: Record<string, number>;
};

export const MAX = { createurs: 3, formules: 4, options: 5, temps: 5, mois: 12, chiffres: 6, conditions: 10, suite: 6 } as const;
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
const chiffres = (v: unknown): ChiffrePage[] => liste(v, MAX.chiffres).map((x) => ({ nom: txt(obj(x).nom, 50), valeur: txt(obj(x).valeur, 30) }));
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
  createurs: { fin: "Devant", gras: "la caméra" },
  formules: { fin: "Choisissez", gras: "votre formule" },
  suite: { fin: "Rien à payer", gras: "aujourd'hui" },
  question: { fin: "Une question ?", gras: "" },
};
export const SUITE: Etape[] = [
  { titre: "Vous choisissez", texte: "Ici, sans engagement." },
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
    titres: { createurs: titre(ti.createurs, T.createurs), formules: titre(ti.formules, T.formules), suite: titre(ti.suite, T.suite), question: titre(ti.question, T.question) },
    createurs: liste(o.createurs, MAX.createurs).map((x): CreateurPage => {
      const c = obj(x);
      return { id: /^[0-9a-f-]{36}$/i.test(String(c.id ?? "")) ? String(c.id) : "", nom: txt(c.nom, 60), compte: txt(c.compte, 100), accroche: txt(c.accroche, 320), photo: media(c.photo), vues: txt(c.vues, 12), vuesNom: txt(c.vuesNom, 60), chiffres: chiffres(c.chiffres), prix: prix(c.prix) };
    }),
    source: txt(o.source, 260),
    formules,
    options: avecIds(liste(o.options, MAX.options).map((x): OptionPage => {
      const p = obj(x);
      return { id: txt(p.id, 24), nom: txt(p.nom, 60), detail: txt(p.detail, 160), pct: entier(p.pct, 300), incluse: liste(p.incluse, MAX.formules).map(String).filter((k) => ID.test(k)) };
    }), "o"),
    suite: ("suite" in o ? liste(o.suite, MAX.suite) : enLangue(SUITE, langue)).map((x) => ({ titre: txt(obj(x).titre, 50), texte: txt(obj(x).texte, 220) })),
    conditions: ("conditions" in o ? liste(o.conditions, MAX.conditions) : enLangue(CONDITIONS, langue)).map((x) => txt(x, 220)),
    validite: /^\d{4}-\d{2}-\d{2}$/.test(String(o.validite ?? "")) ? String(o.validite) : "",
    note: txt(o.note, 1000),
  };
}

export function lireFiche(v: unknown): FicheVente {
  const o = obj(v), ou = obj(o.ouverture);
  return {
    compte: txt(o.compte, 100), accroche: txt(o.accroche, 320), photo: media(o.photo), vues: txt(o.vues, 12), vuesNom: txt(o.vuesNom, 60), chiffres: chiffres(o.chiffres),
    ouverture: { image: estVideo(media(ou.image)) ? "" : media(ou.image), video: estVideo(media(ou.video)) ? media(ou.video) : "", phrase: txt(ou.phrase, 280) },
    idee: idee(o.idee), prix: prix(o.prix),
  };
}

// ── Ce que la marque voit ────────────────────────────────────────────────────

export type PagePublique = Omit<PageVente, "createurs" | "note"> & { createurs: (Omit<CreateurPage, "id"> & { cle: string })[] };

/** Ce qui sort vers la marque, champ par champ. Les lignes vides ne s'affichent pas. */
export function pagePublique(p: PageVente): PagePublique {
  const formules = p.formules.filter((f) => f.nom);
  const ids = new Set(formules.map((f) => f.id));
  return {
    langue: p.langue,
    marque: p.marque,
    ouverture: { fin: p.ouverture.fin, gras: p.ouverture.gras, phrase: p.ouverture.phrase, legende: p.ouverture.legende, image: p.ouverture.image, video: p.ouverture.video },
    idee: { fin: p.idee.fin, gras: p.idee.gras, temps: p.idee.temps.filter((t) => t.titre || t.texte).map((t) => ({ titre: t.titre, texte: t.texte, secondes: t.secondes, image: t.image, video: t.video })) },
    titres: p.titres,
    createurs: p.createurs.map((c, i) => ({ c, cle: `c${i + 1}` })).filter(({ c }) => c.nom).map(({ c, cle }) => ({
      cle, nom: c.nom, compte: c.compte, accroche: c.accroche, photo: c.photo, vues: c.vues, vuesNom: c.vuesNom,
      chiffres: c.chiffres.filter((x) => x.nom && x.valeur).map((x) => ({ nom: x.nom, valeur: x.valeur })),
      prix: Object.fromEntries(Object.entries(c.prix).filter(([k]) => ids.has(k))),
    })),
    source: p.source,
    formules: formules.map((f) => ({ id: f.id, nom: f.nom, phrase: f.phrase, contenu: f.contenu, mois: f.mois.filter(Boolean), parMois: f.parMois, comparer: f.comparer && ids.has(f.comparer.avec) ? f.comparer : null })),
    options: p.options.filter((o) => o.nom && o.pct > 0).map((o) => ({ id: o.id, nom: o.nom, detail: o.detail, pct: o.pct, incluse: o.incluse.filter((k) => ids.has(k)) })),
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

export type Montant = { base: number; options: { nom: string; montant: number }[]; total: number };
/** Le montant HT d'une formule avec un créateur et des options ; null si l'un d'eux n'existe pas ou n'a pas de prix. */
export function montant(p: PagePublique, cle: string, formule: string, options: readonly string[] = []): Montant | null {
  const c = p.createurs.find((x) => x.cle === cle);
  const base = c && p.formules.some((f) => f.id === formule) ? c.prix[formule] ?? 0 : 0;
  if (!base) return null;
  const prises = p.options.filter((o) => options.includes(o.id) && !o.incluse.includes(formule)).map((o) => ({ nom: o.nom, montant: Math.round((base * o.pct) / 100) }));
  return { base, options: prises, total: base + prises.reduce((s, o) => s + o.montant, 0) };
}

export const euros = (n: number) => `${Math.round(n).toLocaleString("fr-FR").replace(/\s/g, "\u00a0")}\u00a0€`;

// ── Avant de mettre en ligne ─────────────────────────────────────────────────

/** Mots qui ne doivent jamais arriver chez une marque (argent interne de l'agence). */
const INTERNE = /(^|[^\p{L}])(commissions?|plancher|reversements?|revers[ée]e?s?|marge|part agence|net cr[ée]at\p{L}*|taux agence|en interne|note interne|agency (?:fee|cut)|floor price|margin|payout|internal note)(?=$|[^\p{L}])/iu;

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
    const sans = pub.formules.filter((f) => !c.prix[f.id]).map((f) => f.nom);
    if (sans.length) out.push(`Prix manquant pour ${c.nom} : ${sans.join(", ")}`);
  }
  if (!p.validite) out.push("La date de fin manque");
  else if (p.validite < jour) out.push("La date de fin est passée");
  for (const [ou, t] of textes(pub)) {
    const m = INTERNE.exec(t);
    if (m) out.push(`« ${m[2]} » est un mot interne (${ou})`);
  }
  return [...new Set(out)];
}

/** Longueur visée, en signes : au-delà, une marque décroche sur son téléphone (Marc, 29 décembre 2026). */
export const COURT = { ouverture: 110, temps: 90, accroche: 90, phrase: 80, contenu: 90, detail: 60, suite: 70 } as const;
function tropLongs(p: PageVente): string[] {
  const l: [string, string, number][] = [
    ["la phrase d'ouverture", p.ouverture.phrase, COURT.ouverture],
    ...p.idee.temps.map((t): [string, string, number] => [`l'idée « ${t.titre} »`, t.texte, COURT.temps]),
    ...p.createurs.map((c): [string, string, number] => [`l'accroche de ${c.nom}`, c.accroche, COURT.accroche]),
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
      if (pl && v < pl) out.push(`${c.nom}, ${f.nom} : ${euros(v)} est sous le plancher (${euros(pl)})`);
      else if (v < o.minimum) out.push(`${c.nom}, ${f.nom} : ${euros(v)} est sous le minimum d'un deal (${euros(o.minimum)})`);
    }
    if (c.nom && !c.photo) out.push(`${c.nom} n'a pas de photo`);
  }
  const fr = resteFrancais(p);
  if (fr.length) out.push(`Encore en français : « ${couper(fr[0], 60)} »${fr.length > 1 ? `, et ${fr.length - 1} autre${fr.length > 2 ? "s" : ""} texte${fr.length > 2 ? "s" : ""}` : ""}`);
  if (!p.idee.temps.some((t) => t.titre)) out.push("L'idée de vidéo est vide : la page est plus faible sans elle");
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

const NOM_RESEAU: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", snapchat: "Snapchat", x: "X", facebook: "Facebook" };
const propre = (s: unknown) => txt(s, 60);
const pct = (v: unknown) => { const s = propre(v).replace(/\s*%$/, "").replace(".", ","); return s ? `${s} %` : ""; };
const compact = (v: unknown): string => {
  const n = nombre(v);
  return n === null ? propre(v) : n.toLocaleString("fr-FR").replace(/\s/g, "\u00a0");
};

export type LigneCreateur = { id: string; name: string; handle?: string | null; niche?: string | null; ville?: string | null; photo_url?: string | null; mediakit?: unknown };

const nomPropre = (s: string) => s.trim().toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

/** Le bloc d'un créateur : son dossier de vente d'abord, sinon son media kit (déjà public). */
export function blocCreateur(c: LigneCreateur, ficheBrute: unknown, prixGrille: Record<string, number> = {}): CreateurPage {
  const f = lireFiche(ficheBrute), mk = obj(c.mediakit), photos = obj(mk.photos), audience = obj(mk.audience);
  const plats = liste(mk.platforms, 6).map(obj).filter((p) => propre(p.followers));
  const p0 = plats.find((p) => p.key === "instagram") ?? plats[0];
  const reseau = NOM_RESEAU[String(p0?.key ?? "")] ?? "";
  const auto: ChiffrePage[] = [];
  if (p0) {
    auto.push({ nom: `Abonnés ${reseau}`.trim(), valeur: compact(p0.followers) });
    if (propre(p0.er)) auto.push({ nom: "Engagement", valeur: pct(p0.er) });
  }
  const autre = plats.find((p) => p !== p0);
  if (autre) auto.push({ nom: `Abonnés ${NOM_RESEAU[String(autre.key)] ?? ""}`.trim(), valeur: compact(autre.followers) });
  const plusFort = (v: unknown, k: string) => liste(v, 12).map(obj).filter((x) => propre(x[k]) && propre(x.pct)).sort((a, b) => parseFloat(String(b.pct).replace(",", ".")) - parseFloat(String(a.pct).replace(",", ".")))[0];
  const age = plusFort(audience.age, "label"), pays = plusFort(audience.pays, "name");
  if (age) auto.push({ nom: `${propre(age.label)} ans`.replace(/ans ans$/, "ans"), valeur: pct(age.pct) });
  if (pays) auto.push({ nom: `Public en ${propre(pays.name)}`, valeur: pct(pays.pct) });
  const vuesKit = p0 && propre(p0.avgViews) ? compact(p0.avgViews) : "";
  return {
    id: c.id,
    nom: nomPropre(c.name),
    compte: f.compte || [propre(c.handle) && `@${propre(c.handle).replace(/^@/, "")}`, propre(c.niche).toLowerCase()].filter(Boolean).join(", "),
    accroche: f.accroche,
    photo: f.photo || media(photos.hero) || media(photos.contact) || media(c.photo_url),
    vues: f.vues || vuesKit,
    vuesNom: f.vues ? f.vuesNom : vuesKit ? `vues en moyenne par vidéo${reseau ? ` ${reseau}` : ""}` : f.vuesNom,
    chiffres: f.chiffres.length ? f.chiffres : auto.slice(0, MAX.chiffres),
    prix: { ...prixGrille, ...Object.fromEntries(Object.entries(f.prix).filter(([, n]) => n > 0)) },
  };
}

/** Les trois formules de départ, et leurs contenus pour la grille de prix (_shared/prixGrille.ts). */
export const COMPOS: Record<string, { reel: number; stories: number }> = { trois: { reel: 3, stories: 9 }, deux: { reel: 2, stories: 6 }, un: { reel: 1, stories: 3 } };
const FORMULES = (mois: string[]): Formule[] => [
  { id: "trois", nom: "Trois mois", phrase: "Notre conseil. Une vidéo par mois, pour qu'on se souvienne de vous.", contenu: "3 Reels et 9 stories, à republier chez vous pendant 3 mois.", mois: mois.slice(0, 3), parMois: "1 Reel, 3 stories", comparer: { avec: "un", fois: 3 } },
  { id: "deux", nom: "Deux vidéos", phrase: "Pour un lancement qui se voit.", contenu: "2 Reels et 6 stories.", mois: [`Début ${mois[0].toLowerCase()}`, `Fin ${mois[0].toLowerCase()}`], parMois: "1 Reel, 3 stories", comparer: null },
  { id: "un", nom: "Une vidéo", phrase: "Pour un premier essai.", contenu: "1 Reel et 3 stories.", mois: mois.slice(0, 1), parMois: "1 Reel, 3 stories", comparer: null },
];

const plusJours = (jour: string, n: number) => new Date(Date.parse(`${jour}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const nomMois = (jour: string, n: number) => {
  const d = new Date(Date.UTC(Number(jour.slice(0, 4)), Number(jour.slice(5, 7)) - 1 + n, 1));
  const m = d.toLocaleDateString("fr-FR", { month: "long", timeZone: "UTC" });
  return m[0].toUpperCase() + m.slice(1);
};
export const jourFr = (iso: string) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "");

export type Barreme = { rightsPct?: number; paidPct?: number; exclRestrictedPct?: number };

/** Une page neuve, prête à relire : les dossiers des créateurs, les trois formules et le barème de l'agence. */
export function nouvellePage(o: {
  marque: string;
  jour: string;
  createurs: { ligne: LigneCreateur; fiche?: unknown; prix?: Record<string, number> }[];
  bareme?: Barreme;
  langue?: LanguePage;
}): PageVente {
  const premiere = o.createurs[0] ? lireFiche(o.createurs[0].fiche) : lireFiche({});
  const blocs = o.createurs.slice(0, MAX.createurs).map((c) => blocCreateur(c.ligne, c.fiche, c.prix));
  const b = o.bareme ?? {};
  return changerLanguePage(lirePage({
    marque: o.marque,
    ouverture: {
      fin: premiere.idee.fin || "Une idée", gras: premiere.idee.gras || `pour ${o.marque}`,
      phrase: premiere.ouverture.phrase || `Une vidéo pensée pour ${o.marque}${blocs.length ? `, avec ${blocs.map((b) => b.nom.split(" ")[0]).join(" ou ")}` : ""}.`,
      legende: blocs[0]?.nom ?? "", image: premiere.ouverture.image || blocs[0]?.photo || "", video: premiere.ouverture.video,
    },
    idee: premiere.idee,
    createurs: blocs,
    source: blocs.length ? "Chiffres des media kits, relevés par l'agence." : "",
    formules: FORMULES([1, 2, 3].map((n) => nomMois(o.jour, n))),
    options: [
      { id: "pub", nom: "Diffusion en publicité", detail: "1 mois, sur Instagram et Facebook", pct: b.paidPct ?? 0, incluse: [] },
      { id: "exc", nom: "Exclusivité dans votre secteur", detail: "Aucun concurrent direct pendant 1 mois", pct: b.exclRestrictedPct ?? 0, incluse: [] },
      { id: "dro", nom: "Republication sur vos comptes", detail: "Pendant 3 mois", pct: b.rightsPct ?? 0, incluse: ["trois"] },
    ],
    suite: SUITE,
    conditions: CONDITIONS,
    validite: plusJours(o.jour, 21),
    note: "",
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
  return textes({ ...pub, marque: "", createurs: pub.createurs.map((c) => ({ ...c, nom: "", photo: "", cle: "" })) }).filter(([, t]) => !/^https:/.test(t) && ACCENTS.test(t)).map(([, t]) => t);
}

/** Le dossier de vente tiré d'une page (« Garder pour ses prochaines pages ») : son bloc, et l'idée s'il est en tête. */
export function ficheDepuisPage(p: PageVente, i: number, ancienne: unknown): FicheVente {
  const c = p.createurs[i], a = lireFiche(ancienne);
  if (!c) return a;
  return {
    ...a, compte: c.compte, accroche: c.accroche, photo: c.photo, vues: c.vues, vuesNom: c.vuesNom, chiffres: c.chiffres, prix: c.prix,
    ...(i === 0 ? { idee: p.idee, ouverture: { image: p.ouverture.image, video: p.ouverture.video, phrase: "" } } : {}),
  };
}

// ── Ce que la page envoie ────────────────────────────────────────────────────

export type Envoi =
  /** `suivi` : le code du contact, si le lien venait d'un mail (docs/suivi-liens.md). */
  | { type: "ouverture"; suivi?: string }
  | { type: "retrait"; suivi?: string }
  | { type: "choix"; envoi: string; createur: string; formule: string; options: string[]; total: number; nom: string }
  | { type: "question"; envoi: string; message: string; nom: string };

/** Le corps d'un POST de la page. « robot » : le champ piège est rempli (la page dit oui, rien n'est gardé). */
export function lireEnvoi(v: unknown): { e: Envoi; jeton: string } | { robot: true } | { erreur: string } {
  const o = obj(v);
  if (txt(o.site, 200)) return { robot: true };
  const jeton = String(o.p ?? "");
  if (!lireLien(jeton)) return { erreur: "lien" };
  if (o.type === "ouverture" || o.type === "retrait") return { e: { type: o.type, ...(/^[0-9a-f]{12}$/.test(String(o.c ?? "")) ? { suivi: String(o.c) } : {}) }, jeton };
  const envoi = String(o.envoi ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(envoi)) return { erreur: "envoi" };
  // Un nom ou un message : du texte, sans caractère de contrôle.
  // deno-lint-ignore no-control-regex
  const libre = (x: unknown, max: number) => (typeof x === "string" ? couper(x.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim(), max) : "");
  if (o.type === "question") {
    const message = libre(o.message, 1000);
    return message ? { e: { type: "question", envoi, message, nom: libre(o.nom, 80) }, jeton } : { erreur: "message" };
  }
  if (o.type === "choix") {
    const nom = libre(o.nom, 80);
    if (!nom) return { erreur: "nom" };
    return { e: { type: "choix", envoi, createur: String(o.createur ?? "").slice(0, 4), formule: String(o.formule ?? "").slice(0, 24), options: liste(o.options, MAX.options).map((x) => String(x).slice(0, 24)), total: entier(o.total, PRIX_MAX * 10), nom }, jeton };
  }
  return { erreur: "type" };
}

/** Au plus, par page et par jour : au-delà, la page dit d'écrire un mail. */
export const PLAFONDS = { ouverture: 40, choix: 8, question: 8 } as const;
/** Deux ouvertures à moins de 30 minutes n'en font qu'une. */
export const cleOuverture = (ms: number) => `o:${Math.floor(ms / 1_800_000)}`;

// ── Le suivi, pour l'app et Alfred ───────────────────────────────────────────

export type LigneSuivi = { type: string; created_at: string; createur?: string | null; formule?: string | null; montant?: number | null; nom?: string | null; message?: string | null; detail?: unknown };
export type Suivi = { ouvertures: number; derniere: string | null; choix: LigneSuivi | null; questions: LigneSuivi[] };
export function resumeSuivi(lignes: readonly LigneSuivi[]): Suivi {
  const tri = [...lignes].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const o = tri.filter((l) => l.type === "ouverture");
  return { ouvertures: o.length, derniere: o[0]?.created_at ?? null, choix: tri.find((l) => l.type === "choix") ?? null, questions: tri.filter((l) => l.type === "question") };
}

/** L'alerte de Marc (Telegram) : nos mots et le nom de la marque, jamais le texte du visiteur. */
export function alerte(e: Envoi["type"], marque: string, d: { fois?: number; createur?: string; formule?: string; total?: number; options?: string[] } = {}): string {
  if (e === "ouverture") return d.fois && d.fois > 1 ? `${marque} a rouvert sa page de vente (${d.fois} fois en tout). C'est un bon moment pour l'appeler.` : `${marque} vient d'ouvrir sa page de vente.`;
  if (e === "choix") return `${marque} a choisi « ${d.formule} » avec ${d.createur} : ${euros(d.total ?? 0)} HT${d.options?.length ? `, avec ${d.options.join(", ").toLowerCase()}` : ""}. Le devis est à préparer, rien n'est signé.`;
  return `${marque} pose une question sur sa page de vente.`;
}
