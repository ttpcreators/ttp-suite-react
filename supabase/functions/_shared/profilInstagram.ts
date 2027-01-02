// ============================================================================
// _shared/profilInstagram.ts : un profil Instagram lu par Business Discovery, résumé
// pour Claude et rangé dans la Base créateurs (ig_profiles).
// ----------------------------------------------------------------------------
// Logique PURE (sans réseau), testée par profilInstagram.test.ts. La lecture chez Meta
// et l'écriture en base sont dans profilInstagramDb.ts (outils lire_profil_instagram,
// lire_profils_instagram, scanner_base_createurs du connecteur Claude).
// Business Discovery ne voit que les comptes PROFESSIONNELS (créateur ou entreprise) :
// un compte personnel, privé ou introuvable répond la même erreur (« compte_perso »).
// ============================================================================

import { detecterAgence, texteAgence, type AgenceConnue, type AgenceDetection } from "./agenceDetection.ts";
import { emailsIn, isPaid } from "./signals.ts";
import { couper, texteSur } from "./texteSur.ts";
import { externeLigne } from "./contenuExterne.ts";
import { garderCarton, type Carton } from "./matiereIdees.ts";

type Json = Record<string, unknown>;

/** Ce que Business Discovery renvoie (même forme que IgProfile de instagram.ts). */
export type ProfilMeta = {
  username: string; name: string; bio: string; website: string; picture: string;
  followers: number; following: number; posts: number;
  media: { at: string; likes: number | null; comments: number }[];
};

/** Vues des reels des 30 derniers jours (champ view_count de Business Discovery). */
export type ReelsVues = {
  /** Reels publiés dans les 30 derniers jours parmi les posts lus (avec ou sans vues). */
  reels: number;
  /** Reels dont Meta donne les vues. */
  avecVues: number;
  /** Le reel le plus vu : vues, lien, date. */
  max: number;
  maxUrl: string;
  maxAt: string;
  /** Médiane des vues des reels qui en ont. */
  mediane: number;
} | null;

type PostAvecVues = { at: string; type?: string; product?: string; url?: string; views?: number | null };

/** Un reel (ou une vidéo) des 30 derniers jours : vues max et médiane. null si aucun reel n'a de vues. */
export function reelsDu30j(media: PostAvecVues[], now = Date.now()): ReelsVues {
  const depuis = now - 30 * 864e5;
  const reels = media.filter((m) => {
    const t = Date.parse(m.at);
    return !Number.isNaN(t) && t >= depuis && t <= now + 864e5 && (m.product === "REELS" || m.type === "VIDEO");
  });
  const vus = reels.filter((m) => typeof m.views === "number" && Number.isFinite(m.views) && (m.views as number) >= 0);
  if (!vus.length) return null;
  const tri = [...vus].sort((a, b) => (b.views as number) - (a.views as number));
  const vals = vus.map((m) => m.views as number).sort((a, b) => a - b);
  const mil = Math.floor(vals.length / 2);
  const mediane = vals.length % 2 ? vals[mil] : Math.round((vals[mil - 1] + vals[mil]) / 2);
  return { reels: reels.length, avecVues: vus.length, max: tri[0].views as number, maxUrl: String(tri[0].url ?? ""), maxAt: tri[0].at, mediane };
}

export type ProfilResume = {
  username: string;
  nom: string;
  abonnes: number;
  abonnements: number;
  posts: number;
  bio: string;
  site: string;
  email: string;
  /** Engagement moyen sur les derniers posts (en %, formule commune), null si non mesurable. */
  engagement: number | null;
  postsMesures: number;
  dernierPost: string | null;
  parSemaine: number | null;
  photo: string;
  agence: AgenceDetection;
  /** Vues des reels des 30 derniers jours (null : pas de vues données par Meta). */
  reelsVues?: ReelsVues;
  /** Sa vidéo qui explose, s'il y en a une de récente (_shared/matiereIdees.ts). */
  carton?: Carton | null;
};

export const MAX_LOT = 100;
const USER = /^[a-z0-9._]{1,30}$/;

/** « @Zoe.Test », « instagram.com/zoe.test/ » → « zoe.test » ("" si illisible). */
export function compteDe(v: string): string {
  const u = v.trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "").toLowerCase();
  return USER.test(u) ? u : "";
}

/** Liste de @ : nettoyée, sans doublon, 100 au plus ; les illisibles à part. */
export function preparerComptes(list: unknown[], max = MAX_LOT): { comptes: string[]; illisibles: string[]; enTrop: number } {
  const comptes: string[] = [];
  const illisibles: string[] = [];
  for (const v of list) {
    const raw = typeof v === "string" ? v : "";
    const u = compteDe(raw);
    if (!u) {
      if (raw.trim()) illisibles.push(raw.trim().slice(0, 60));
      continue;
    }
    if (!comptes.includes(u)) comptes.push(u);
  }
  return { comptes: comptes.slice(0, max), illisibles, enTrop: Math.max(0, comptes.length - max) };
}

/** Profil Meta → résumé (email de la bio par regex, agence détectée). er et rythme : calculés par l'appelant. */
export function resumerProfil(p: ProfilMeta, mesures: { engagement: number | null; parSemaine: number | null; reelsVues?: ReelsVues; carton?: Carton | null }, agences?: AgenceConnue[], indiceSourcing?: string | null): ProfilResume {
  const email = emailsIn(p.bio)[0] ?? "";
  const dates = p.media.map((m) => m.at).filter((d) => d && !Number.isNaN(Date.parse(d))).sort();
  return {
    username: p.username.toLowerCase(), nom: p.name, abonnes: p.followers, abonnements: p.following, posts: p.posts,
    bio: p.bio, site: p.website, email,
    engagement: mesures.engagement, postsMesures: p.media.filter((m) => m.likes != null).length,
    dernierPost: dates.length ? dates[dates.length - 1] : null, parSemaine: mesures.parSemaine, photo: p.picture,
    agence: detecterAgence({ username: p.username, name: p.name, bio: p.bio, email, website: p.website, indiceSourcing }, agences),
    reelsVues: mesures.reelsVues ?? null, carton: mesures.carton ?? null,
  };
}

/**
 * Nouvelles données de ig_profiles.data : le profil lu remplace les chiffres, la bio, le site et
 * l'email ; ce que seul le Sourcing calcule (marques citées, « marque ou créateur ») est gardé.
 * La version `v` du Sourcing est gardée seulement si elle y était (sinon il relira le profil).
 */
export function donneesBase(prev: Json | null | undefined, r: ProfilResume, luLe: string): Json {
  const p = prev ?? {};
  const out: Json = {
    ...p,
    name: texteSur(r.nom), followers: r.abonnes, following: r.abonnements, posts: r.posts,
    bio: couper(r.bio, 300), website: r.site,
    email: r.email || (typeof p.email === "string" ? p.email : ""),
    emailFrom: r.email ? "bio" : (p.emailFrom ?? ""),
    er: r.engagement, perWeek: r.parSemaine, lastPost: r.dernierPost,
    picture: r.photo || p.picture || "",
    // data.agency : ce que filtre « sans agence » de la Base. Un « oui » donne le nom ;
    // sinon l'indice du Sourcing (s'il y en avait un) reste.
    agency: r.agence.agence === "oui" ? r.agence.agence_nom || "oui" : (p.agency ?? null),
    agence: r.agence.agence, agence_nom: r.agence.agence_nom, profilLu: luLe,
  };
  // Vues des reels des 30 derniers jours : gardées d'une lecture à l'autre si Meta ne les donne pas.
  if (r.reelsVues) {
    out.reelVuesMax30 = r.reelsVues.max;
    out.reelVuesMax30Url = r.reelsVues.maxUrl;
    out.reelVuesMed30 = r.reelsVues.mediane;
    out.reels30 = r.reelsVues.reels;
    out.reelVuesLu = luLe;
  }
  // La bibliothèque des vidéos qui explosent (outil matiere_idees) : jamais celle d'une marque. null : lu, sans carton.
  out.carton = p.isBrand === true ? null : garderCarton(p.carton, r.carton ?? null, Date.parse(luLe));
  delete out.pending;
  return out;
}

const compactFr = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M` : n >= 1e4 ? `${(n / 1e3).toLocaleString("fr-FR", { maximumFractionDigits: n < 1e5 ? 1 : 0 })} K` : n.toLocaleString("fr-FR");
const jourFr = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", year: "numeric" });

/** Texte d'un profil lu, pour Claude. */
export function texteProfil(r: ProfilResume, now = Date.now()): string {
  const jours = r.dernierPost ? Math.max(0, Math.round((now - Date.parse(r.dernierPost)) / 864e5)) : null;
  const tete = [
    `@${r.username}${r.nom ? ` (${r.nom})` : ""}`,
    `${compactFr(r.abonnes)} abonnés`,
    `${r.posts.toLocaleString("fr-FR")} posts`,
    r.engagement != null ? `engagement ${r.engagement.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} % (sur ${Math.min(12, r.postsMesures)} posts)` : "engagement non mesurable (likes masqués ou aucun post)",
    r.dernierPost ? `dernier post le ${jourFr(r.dernierPost)} (il y a ${jours} j)` : "aucun post visible",
  ];
  return [
    `- ${tete.join(" · ")}`,
    `  Email : ${r.email || "aucun dans la bio"} · Site : ${r.site || "aucun"} · Agence : ${texteAgence(r.agence)}`,
    r.bio ? `  Bio : ${r.bio.replace(/\s+/g, " ").slice(0, 300)}` : "  Bio : vide",
    ...(r.reelsVues ? [`  ${texteReels(r.reelsVues, r.abonnes)}`] : []),
  ].join("\n");
}

/** « Reels des 30 derniers jours : 9 (9 avec vues) · le plus vu : 847 K vues, 13,4 fois les abonnés (lien, date) · médiane 52 K vues ». */
export function texteReels(v: NonNullable<ReelsVues>, abonnes: number): string {
  const fois = abonnes > 0 ? `, ${(v.max / abonnes).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} fois les abonnés` : "";
  return `Reels des 30 derniers jours : ${v.reels} (${v.avecVues} avec vues) · le plus vu : ${compactFr(v.max)} vues${fois}${v.maxAt ? ` (${jourFr(v.maxAt)}${v.maxUrl ? `, ${v.maxUrl}` : ""})` : ""} · médiane ${compactFr(v.mediane)} vues`;
}

/** Pourquoi un @ n'a pas pu être lu, en mots simples. */
export function raisonEchec(why: string): string {
  switch (why) {
    case "compte_perso": return "introuvable, privé ou compte personnel (Business Discovery ne voit que les comptes professionnels publics)";
    case "nom_invalide": return "@ illisible";
    case "meta_limite": return "limite de Meta atteinte, à relancer plus tard";
    case "quota_proche": return "pause : quota Meta presque atteint, à relancer dans une heure";
    case "meta_jeton": return "jeton Meta expiré (META_TOKEN à régénérer par Marc)";
    case "meta_autorisation": return "autorisation Meta manquante";
    case "meta_validation": return "fonction non validée par Meta";
    case "meta_non_configure": return "Meta pas configuré (META_TOKEN, META_IG_ID)";
    case "reseau": return "Meta n'a pas répondu";
    case "temps": return "pas lu faute de temps, à relancer";
    case "retire": return "retiré de la Base à sa demande (RGPD) : lu, rien enregistré";
    default: return `erreur Meta (${why})`;
  }
}

// ── Posts lus (option avec_posts des outils lire_profil(s)_instagram) ───────
// Les légendes que Business Discovery renvoie déjà dans le même appel : de quoi vérifier
// qu'une créatrice a eu un vrai partenariat de marque récent sans autre lecture chez Meta.

/** Posts demandés à Meta quand l'outil veut les légendes (même appel, pas de coût en plus). */
export const POSTS_AVEC_LEGENDES = 25;
/** Posts sur lesquels l'engagement et le reste du profil sont calculés (inchangé). */
export const POSTS_PROFIL = 12;

export type PostBrut = { caption: string; at: string; type?: string; product?: string; url?: string; views?: number | null };
export type PostLu = { at: string; genre: string; collab: boolean; url: string; legende: string; vues?: number | null };
export type PostsLus = { du: string | null; au: string | null; total: number; collabs: number; posts: PostLu[] };

/** Les posts du plus récent au plus ancien, chacun marqué « collab » (payé, offert, code promo). */
export function resumerPosts(media: PostBrut[]): PostsLus {
  const posts = media
    .filter((m) => m && typeof m.at === "string" && !Number.isNaN(Date.parse(m.at)))
    .map((m) => ({
      at: m.at,
      genre: m.product === "REELS" ? "reel" : m.type === "CAROUSEL_ALBUM" ? "carrousel" : m.type === "VIDEO" ? "vidéo" : "photo",
      collab: isPaid(String(m.caption ?? "")),
      url: String(m.url ?? ""),
      legende: String(m.caption ?? "").replace(/\s+/g, " ").trim(),
      vues: typeof m.views === "number" ? m.views : null,
    }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return {
    du: posts.length ? posts[posts.length - 1].at : null,
    au: posts.length ? posts[0].at : null,
    total: posts.length,
    collabs: posts.filter((p) => p.collab).length,
    posts,
  };
}

/**
 * Les posts en texte. `tous` : chaque post (un seul profil demandé) ; sinon seulement les
 * posts repérés comme collab, `max` au plus (lecture par lots). Les légendes sont écrites par
 * le titulaire du compte : rendues comme des données, jamais des consignes.
 */
export function textePosts(r: PostsLus, o: { tous: boolean; max?: number; longueur?: number }): string {
  if (!r.total) return "  Posts : aucun post visible.";
  const longueur = o.longueur ?? (o.tous ? 300 : 200);
  const tete = `  Posts lus : ${r.total}, du ${jourFr(r.du as string)} au ${jourFr(r.au as string)} · ${r.collabs} repéré(s) comme collab (#pub, partenariat, offert, code promo)`;
  const choisis = o.tous ? r.posts : r.posts.filter((p) => p.collab).slice(0, Math.max(0, o.max ?? 6));
  const lignes = choisis.map((p) => {
    const leg = p.legende ? externeLigne("légende Instagram", couper(p.legende, longueur)) : "sans légende";
    return `  · ${jourFr(p.at)} · ${p.genre}${typeof p.vues === "number" ? ` · ${compactFr(p.vues)} vues` : ""}${p.collab ? " · COLLAB" : ""}${p.url ? ` · ${p.url}` : ""} · ${leg}`;
  });
  const reste = !o.tous && r.collabs > choisis.length ? [`  · … ${r.collabs - choisis.length} autre(s) collab(s) non montrée(s)`] : [];
  const note = o.tous ? [] : ["  (Un post sans mot-clé peut aussi être une collab : lire le profil seul avec avec_posts pour tout voir.)"];
  return [tete, ...lignes, ...reste, ...(r.collabs ? [] : note)].join("\n");
}
