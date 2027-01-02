// ============================================================================
// _shared/matiereIdees.ts : de quoi trouver une bonne idée de vidéo (demande de Marc, 2 janvier 2027).
// ----------------------------------------------------------------------------
// « Grâce au doc Instagram et TikTok, je veux aussi que ça permette de donner de meilleures idées pour les
// créateurs. » Alfred partait des 12 derniers posts, comparés aux « j'aime » : il passait à côté des plus gros
// succès d'un créateur (jusqu'à 124 fois ses vues habituelles), et ne voyait rien de ce qui explose chez les
// autres, alors que le radar lit des centaines de comptes par jour. Ici, la preuve d'abord :
//   - un CARTON est un Reel qui fait plusieurs fois les vues habituelles de son compte (la médiane) ;
//   - ceux du créateur sur trois mois, et ce qui tombe à plat chez lui (`bilanReels`) ;
//   - ceux des autres, un par compte, gardés par le radar dans ig_profiles.data.carton (`cartonDe`), puis
//     choisis pour lui : ses voisins (les mots de son univers) et ailleurs (`choisirExemples`).
// Jamais une vidéo de marque comme preuve : ses vues peuvent être achetées (même règle que vuesReels.ts).
// Logique pure, testée par matiereIdees.test.ts. L'outil : ttp-mcp/matiereIdees.ts.
// ============================================================================

import { externeLigne } from "./contenuExterne.ts";
import { raisonPasRecrutable } from "./recrutement.ts";
import { couper } from "./texteSur.ts";
import { AGE_MAX_JOURS, AGE_MIN_JOURS, mediane, videoDeMarque, type ReelLu } from "./vuesReels.ts";

const JOUR = 86_400_000;
/** Un carton plus vieux ne dit plus ce qui marche maintenant. */
export const CARTON_JOURS = 60;
/** En dessous, c'est une bonne vidéo, pas un carton à montrer à d'autres. */
export const FOIS_MIN = 4;
export const VUES_MIN = 20_000;
/** Vidéos à côté, au moins, pour parler d'une habitude. */
const AUTRES_MIN = 5;
/** Sous ces vues habituelles, le rapport ne veut rien dire. */
const HABITUEL_MIN = 300;
/** Ses cartons à lui servent plus longtemps : sa recette se prouve sur plusieurs vidéos. */
const SIENS_JOURS = 180;
/** La légende d'un de ses cartons, assez longue pour raconter : c'est souvent là que se lit l'histoire. */
const LEGENDE = 320;
/** La suite d'un carton se tourne tant que les gens s'en souviennent. */
export const SUITE_JOURS = 14;

/** Un texte sans accents, majuscules ni ponctuation. */
const plat = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const jourDe = (t: number) => new Date(t).toISOString().slice(0, 10);
const arrondi = (x: number) => (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10);
const debutDe = (legende: unknown, max: number) => couper(String(legende ?? "").replace(/\s+/g, " ").trim(), max).trim();
/** Les mots d'une légende qui disent quelque chose : quatre lettres au moins, hors # et @. */
const motsPleins = (legende: unknown): Set<string> => new Set(plat(String(legende ?? "").slice(0, 400).replace(/[#@]\S+/g, " ")).split(" ").filter((m) => m.length >= 4));

type Vu = { p: ReelLu; v: number; t: number; marque: boolean; debut: string; mots: Set<string> };

/**
 * La même vidéo publiée deux fois (un Reel d'essai, puis la vraie) : la même légende en dix jours, ou en trois
 * jours une légende retouchée (quatre mots sur cinq en commun, hors # et @). Une légende courte ne prouve rien.
 */
function memeVideo(x: Vu, y: Vu): boolean {
  const ecart = Math.abs(y.t - x.t);
  if (x.debut.length >= 30 && y.debut === x.debut) return ecart <= 10 * JOUR;
  const petit = Math.min(x.mots.size, y.mots.size);
  return ecart <= 3 * JOUR && petit >= 10 && [...x.mots].filter((m) => y.mots.has(m)).length >= 0.8 * petit;
}

/** Les Reels dont Meta donne les vues, chacun une seule fois. */
function reelsVus(posts: readonly ReelLu[], maintenant: number): Vu[] {
  const vus = posts.flatMap((p): Vu[] => {
    const t = Date.parse(p.at);
    if (!(p.product === "REELS" || p.type === "VIDEO") || Number.isNaN(t) || t > maintenant + JOUR) return [];
    if (typeof p.views !== "number" || !Number.isFinite(p.views) || p.views <= 0) return [];
    return [{ p, v: p.views, t, marque: videoDeMarque(p.caption), debut: plat(p.caption ?? "").slice(0, 80), mots: motsPleins(p.caption) }];
  }).sort((a, b) => b.v - a.v);
  // Publiée deux fois, la plus vue compte : l'autre ferait croire que le sujet tombe à plat.
  return vus.filter((x, i) => !vus.slice(0, i).some((y) => memeVideo(x, y)));
}

/** Les vues habituelles : la médiane des vidéos hors marque, publiées depuis 7 jours au moins (sinon de toutes). */
function habituel(vus: readonly Vu[], maintenant: number, sauf?: Vu): number | null {
  const autres = vus.filter((x) => x !== sauf && !x.marque);
  const mures = autres.filter((x) => maintenant - x.t >= AGE_MIN_JOURS * JOUR);
  const base = mures.length >= AUTRES_MIN ? mures : autres;
  return base.length >= AUTRES_MIN ? mediane(base.map((x) => x.v)) : null;
}

// ── Le carton d'un compte, gardé par le radar ───────────────────────────────

/** Vues, vues habituelles du compte, jour, lien, début de la légende. */
export type Carton = { v: number; m: number; le: string; u: string; t: string };
export const foisDe = (c: { v: number; m: number }): number => arrondi(c.v / c.m);

/** Le plus gros carton récent d'un compte d'après les posts lus, ou null. */
export function cartonDe(posts: readonly ReelLu[], maintenant: number): Carton | null {
  const vus = reelsVus(posts, maintenant);
  const top = vus.find((x) => !x.marque && maintenant - x.t <= CARTON_JOURS * JOUR);
  const m = top ? habituel(vus, maintenant, top) : null;
  if (!top || !m || m < HABITUEL_MIN || top.v < VUES_MIN || top.v < FOIS_MIN * m) return null;
  return { v: top.v, m, le: jourDe(top.t), u: String(top.p.url ?? ""), t: debutDe(top.p.caption, 160) };
}

/** Un carton relu en base : null s'il est illisible ou trop vieux. */
export function lireCarton(v: unknown, maintenant: number): Carton | null {
  if (!v || typeof v !== "object") return null;
  const c = v as Record<string, unknown>;
  const age = (maintenant - Date.parse(String(c.le ?? ""))) / JOUR;
  if (!(Number(c.v) > 0) || !(Number(c.m) > 0) || !(age >= -1 && age <= CARTON_JOURS)) return null;
  return { v: Number(c.v), m: Number(c.m), le: String(c.le), u: String(c.u ?? ""), t: String(c.t ?? "") };
}

/**
 * D'une lecture à l'autre : un compte qui publie beaucoup pousse son carton hors des 25 posts lus. Le plus
 * fort des deux reste tant qu'il est récent ; la même vidéo prend ses nouvelles vues.
 */
export function garderCarton(avant: unknown, neuf: Carton | null, maintenant: number): Carton | null {
  const a = lireCarton(avant, maintenant);
  if (!a || !neuf) return neuf ?? a;
  return a.u === neuf.u || neuf.v / neuf.m >= a.v / a.m ? neuf : a;
}

// ── Les cartons des autres, choisis pour un créateur ────────────────────────

/** Une ligne de la Base créateurs, seulement les colonnes utiles. `mx`, `md`… : un relevé d'avant la bibliothèque. */
export type LigneBase = { username: string; f?: unknown; nom?: unknown; bio?: unknown; carton?: unknown; mx?: unknown; md?: unknown; n?: unknown; lu?: unknown };
/** `carton` null : un carton connu sans sa légende, le compte est à relire. */
export type Exemple = { compte: string; abonnes: number; mots: number; fois: number; carton: Carton | null };

/** Les mots de son univers, prêts à chercher (12 au plus). */
export const motsUtiles = (mots: readonly unknown[]): string[] => [...new Set(mots.map((m) => plat(String(m ?? ""))).filter((m) => m.length >= 2))].slice(0, 12);

/** Combien de ces mots le texte cite. « gateau » trouve « gâteaux » ; un mot de trois lettres (« art ») doit être entier. */
export function motsTrouves(texte: string, mots: readonly string[]): number {
  const t = ` ${plat(texte)} `;
  return mots.filter((m) => t.includes(m.length <= 3 ? ` ${m} ` : ` ${m}`)).length;
}

/**
 * Avant la bibliothèque (janvier 2027), la Base gardait la vidéo la plus vue d'un compte sans sa légende ni sa
 * date : ce compte est relu une fois, à la demande. Trop vieux ou trop faible : 0. À retirer en mars 2027, quand
 * plus aucun de ces relevés ne sera récent.
 */
function foisAvant(l: LigneBase, maintenant: number): number {
  const [mx, md, n, lu] = [Number(l.mx), Number(l.md), Number(l.n), Date.parse(String(l.lu ?? ""))];
  return n > AUTRES_MIN && md >= HABITUEL_MIN && mx >= VUES_MIN && mx >= FOIS_MIN * md && maintenant - lu <= 31 * JOUR ? arrondi(mx / md) : 0;
}

/** Un nombre stable entre 0 et 1 : les exemples « ailleurs » changent d'un créateur à l'autre et d'une semaine à l'autre. */
function tirage(s: string): number {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 997) / 997;
}

/** Un compte qui vend du contenu pour adultes : jamais un exemple pour un créateur. */
const ADULTE = /\b(?:OF|MYM)\b|only\s?fans|🔞|\b18\s?\+|\+\s?18\b/;

/**
 * Les cartons à lui montrer : ses voisins (les mots de son univers dans le nom, la bio ou la légende) et
 * ailleurs (un autre monde : un format à transposer). Un seul par compte, jamais une marque, un média ni un
 * artiste en tournée, jamais un compte de `exclus` (nos créateurs, et ceux qui ont demandé à sortir de la Base).
 */
export function choisirExemples(lignes: readonly LigneBase[], o: { mots: readonly string[]; abonnes: number; exclus: ReadonlySet<string>; maintenant: number; voisins: number; ailleurs: number; graine?: string }): { voisins: Exemple[]; ailleurs: Exemple[] } {
  const notes = lignes.flatMap((l) => {
    const compte = l.username.toLowerCase(), abonnes = Number(l.f) || 0;
    const carton = lireCarton(l.carton, o.maintenant), fois = carton ? foisDe(carton) : foisAvant(l, o.maintenant);
    if (!fois || o.exclus.has(compte)) return [];
    const mots = motsTrouves(`${l.nom ?? ""} ${compte} ${l.bio ?? ""} ${carton?.t ?? ""}`, o.mots);
    const proche = o.abonnes > 0 && abonnes >= o.abonnes / 5 && abonnes <= o.abonnes * 10 ? 1 : 0;
    const frais = carton && o.maintenant - Date.parse(carton.le) <= 21 * JOUR ? 1 : 0;
    // « Abonne toi », « Oups » : une légende qui ne dit rien n'aide que si on regarde la vidéo. Après les autres.
    const muette = carton && motsPleins(carton.t).size < 3 ? 2 : 0;
    const note = Math.min(mots, 3) * 2 + Math.log2(Math.min(fois, 64)) + proche + frais - muette + (mots ? 0 : 2 * tirage(`${o.graine ?? ""} ${compte}`));
    return [{ l, ex: { compte, abonnes, mots, fois, carton }, note }];
  }).sort((a, b) => b.note - a.note);
  const out: { voisins: Exemple[]; ailleurs: Exemple[] } = { voisins: [], ailleurs: [] };
  for (const { l, ex } of notes) {
    const [liste, max] = ex.mots ? [out.voisins, o.voisins] : [out.ailleurs, o.ailleurs];
    if (liste.length >= max) continue;
    const non = raisonPasRecrutable(ex.compte, { name: String(l.nom ?? ""), bio: String(l.bio ?? ""), followers: ex.abonnes });
    if ((!non || !/^(ressemble|artiste|plus de 2)/.test(non)) && !ADULTE.test(`${l.nom ?? ""} ${l.bio ?? ""}`)) liste.push(ex);
    if (out.voisins.length >= o.voisins && out.ailleurs.length >= o.ailleurs) break;
  }
  return out;
}

// ── Ses vidéos à lui, sur trois mois ────────────────────────────────────────

/** Une vidéo face à son habitude : `fois` = 21 → vingt et une fois ses vues habituelles. */
export type Note = { le: string; jours: number; v: number; fois: number; marque: boolean; url: string; texte: string };
export type BilanReels = {
  reels: number; du: string; habituel: number; parSemaine: number;
  /** Médiane des 30 derniers jours face aux deux mois d'avant ; null : pas assez de vidéos. */
  recent: number | null; avant: number | null;
  cartons: Note[]; aPlat: Note[];
};

/**
 * Ce qui décolle (six mois, parmi les posts lus) et ce qui tombe à plat chez lui (trois mois), face à ses vues
 * habituelles d'aujourd'hui. null : moins de six Reels avec des vues sur trois mois.
 */
export function bilanReels(posts: readonly ReelLu[], maintenant: number, max = { cartons: 8, aPlat: 4 }): BilanReels | null {
  const tous = reelsVus(posts, maintenant), vus = tous.filter((x) => maintenant - x.t <= AGE_MAX_JOURS * JOUR);
  const h = habituel(vus, maintenant);
  if (!h || vus.length <= AUTRES_MIN) return null;
  const age = (x: Vu) => Math.max(0, Math.floor((maintenant - x.t) / JOUR));
  const note = (max: number) => (x: Vu): Note => ({ le: jourDe(x.t), jours: age(x), v: x.v, fois: arrondi(x.v / h), marque: x.marque, url: String(x.p.url ?? ""), texte: debutDe(x.p.caption, max) });
  const med = (l: Vu[]) => (l.length >= 4 ? mediane(l.map((x) => x.v)) : null);
  const mures = vus.filter((x) => !x.marque && age(x) >= 3);
  const premier = Math.min(...vus.map((x) => x.t));
  return {
    reels: vus.length, du: jourDe(premier), habituel: h,
    parSemaine: arrondi(vus.length / Math.max(1, (maintenant - premier) / (7 * JOUR))),
    recent: med(mures.filter((x) => age(x) <= 30)), avant: med(mures.filter((x) => age(x) > 30)),
    cartons: tous.filter((x) => x.v >= 2 * h && maintenant - x.t <= SIENS_JOURS * JOUR).slice(0, max.cartons).map(note(LEGENDE)),
    // Sous un vingtième de son habitude (6 vues, 130 vues) : un essai, un doublon ou une vidéo retirée, pas un raté.
    aPlat: vus.filter((x) => age(x) >= AGE_MIN_JOURS && x.v <= h / 2 && x.v >= h / 20).slice(-max.aPlat).reverse().map(note(LEGENDE / 2)),
  };
}

/**
 * Meta ne répond pas : le relevé que l'app refait chaque jour (creators.ig). Les vues de tous ses Reels y sont,
 * la légende et le lien des 12 derniers posts seulement.
 */
export function postsDuReleve(ig: { reels?: unknown; feed?: unknown } | null | undefined): ReelLu[] {
  const liste = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  const feed = new Map(liste(ig?.feed).map((p) => [String(p.id ?? ""), p]));
  return liste(ig?.reels).map((r) => {
    const p = feed.get(String(r.i ?? ""));
    return { id: String(r.i ?? ""), at: String(r.d ?? ""), product: "REELS", views: Number(r.v) || null, url: String(p?.url ?? ""), caption: String(p?.caption ?? "") || (r.m ? "collaboration commerciale" : "") };
  });
}

// ── Ce que les idées ont donné ──────────────────────────────────────────────

const codes = (texte: unknown) => [...String(texte ?? "").matchAll(/instagram\.com\/(?:[\w.]+\/)?(?:reels?|p|tv)\/([\w-]+)/gi)].map((m) => m[1]);

/**
 * Une idée publiée et sa vidéo (le lien noté avec l'idée) : ce qu'elle a fait face à son habitude. null : pas de
 * lien, ou vidéo de plus de trois mois. Une idée cite souvent, comme preuve, la vidéo dont elle est la suite :
 * seule une vidéo publiée APRÈS l'idée (`creee`) peut être son résultat.
 */
export function resultatIdee(texte: string, creee: string, posts: readonly ReelLu[], maintenant: number): { fois: number; v: number; jours: number } | null {
  const liens = new Set(codes(texte)), h = habituel(reelsVus(posts, maintenant).filter((x) => maintenant - x.t <= AGE_MAX_JOURS * JOUR), maintenant);
  const p = liens.size ? posts.filter((x) => codes(x.url).some((c) => liens.has(c)) && Date.parse(x.at) >= Date.parse(creee)).sort((a, b) => b.at.localeCompare(a.at))[0] : undefined;
  if (!p || !h || typeof p.views !== "number") return null;
  return { fois: arrondi(p.views / h), v: p.views, jours: Math.max(0, Math.floor((maintenant - Date.parse(p.at)) / JOUR)) };
}

// ── En texte, pour Alfred ───────────────────────────────────────────────────

const fr = (n: number) => Math.round(n).toLocaleString("fr-FR");
export const dit = (fois: number) => `×${String(fois).replace(".", ",")}`;
const jm = (le: string) => new Date(`${le}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });
const legende = (t: string, max: number) => (t ? externeLigne("légende", couper(t, max)) : "sans légende");

export const ligneNote = (n: Note): string =>
  [`- ${dit(n.fois)}`, `${fr(n.v)} vues`, jm(n.le), n.marque ? "vidéo de marque" : "", n.fois >= 3 && n.jours <= SUITE_JOURS && !n.marque ? "SUITE À TOURNER MAINTENANT" : "", n.url, legende(n.texte, LEGENDE)].filter(Boolean).join(" · ");

export const ligneExemple = (e: Exemple): string =>
  e.carton ? `- @${e.compte} (${fr(e.abonnes)} abonnés) · ${dit(foisDe(e.carton))} · ${fr(e.carton.v)} vues · ${jm(e.carton.le)} · ${e.carton.u} · ${legende(e.carton.t, 150)}` : "";

/** `quoi` : « Reels » ou « vidéos » (TikTok). */
export function texteBilan(b: BilanReels, quoi = "Reels"): string {
  const ecart = b.recent && b.avant ? Math.round((b.recent / b.avant - 1) * 100) : null;
  const tendance = ecart == null ? "" : ` · 30 derniers jours : ${fr(b.recent as number)} (${Math.abs(ecart) < 15 ? "stable" : `${ecart > 0 ? "+" : ""}${ecart} % face aux deux mois d'avant`})`;
  return [
    `${fr(b.reels)} ${quoi} depuis le ${jm(b.du)} · ses vues habituelles : ${fr(b.habituel)} (médiane, hors marque) · ${String(b.parSemaine).replace(".", ",")} par semaine${tendance}`,
    `### Ses cartons${quoi === "Reels" ? " (six derniers mois)" : ""}`, ...(b.cartons.length ? b.cartons.map(ligneNote) : ["Aucune vidéo à deux fois son habitude."]),
    "### Ce qui tombe à plat chez lui", ...(b.aPlat.length ? b.aPlat.map(ligneNote) : ["Rien sous la moitié de son habitude."]),
  ].join("\n");
}
