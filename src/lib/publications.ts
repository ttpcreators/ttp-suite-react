/*
 * « Ce qui marche » sur l'accueil de l'agence (Marc, 30/12/2026) : les publications récentes des
 * créateurs qui font mieux que d'habitude, tous réseaux réunis. Logique PURE, testée par
 * publications.test.ts. La mesure est celle d'Alfred (`noterPosts`) : chaque publication est
 * comparée aux autres du même compte, donc un petit compte qui explose passe devant un gros
 * compte qui fait comme d'habitude.
 */
import { noterPosts, type PostCourt } from "../../supabase/functions/_shared/alfredSuivi.ts";

export type Reseau = "instagram" | "tiktok" | "youtube";
type PostBrut = PostCourt & { thumb?: string; cover?: string };
export type CompteCreateur = { id: string; nom: string; photo?: string | null; posts: Partial<Record<Reseau, readonly unknown[] | null>> };
export type Publication = {
  cle: string;
  createurId: string;
  nom: string;
  photo: string | null;
  reseau: Reseau;
  url: string;
  at: string;
  texte: string;
  score: number;
  mesure: "vues" | "interactions";
  /** 2,4 : deux fois et demie l'habituel de ce compte. */
  ratio: number;
  /** Image copiée dans le stockage de l'app (Instagram). */
  image?: string;
  /** Image chez le réseau (TikTok, YouTube) : son adresse peut expirer. */
  couverture?: string;
};

const JOUR = 86_400_000;
/** En dessous, c'est une publication ordinaire. */
const SEUIL = 1.3;

function lire(c: CompteCreateur, reseau: Reseau): Publication[] {
  const brut = c.posts[reseau];
  if (!Array.isArray(brut)) return [];
  const posts = (brut as PostBrut[]).filter((p) => p && typeof p === "object" && typeof p.url === "string" && /^https:\/\//.test(p.url) && !!p.at);
  // Moins de 4 publications : pas d'habitude à comparer.
  if (posts.length < 4) return [];
  return noterPosts(posts).map((p) => {
    const b = p as typeof p & PostBrut;
    return {
      cle: `${reseau}:${p.id ?? p.url}`, createurId: c.id, nom: c.nom, photo: c.photo ?? null, reseau, url: p.url!, at: p.at!, texte: String(p.caption ?? p.title ?? "").replace(/\s+/g, " ").trim(),
      score: p.score, mesure: p.mesure, ratio: p.ratio, ...(b.thumb ? { image: b.thumb } : {}), ...(b.cover ? { couverture: b.cover } : {}),
    };
  });
}

/** Les meilleures d'abord. Deux semaines ; un mois quand il y en a trop peu. Deux par créateur au plus. */
export function publicationsQuiMarchent(comptes: readonly CompteCreateur[], maintenant: Date, max = 10): Publication[] {
  const toutes = comptes
    .flatMap((c) => (["instagram", "tiktok", "youtube"] as const).flatMap((r) => lire(c, r)))
    .filter((p) => p.ratio >= SEUIL && p.score > 0)
    .sort((a, b) => b.ratio - a.ratio);
  const depuis = (jours: number) => {
    const limite = maintenant.getTime() - jours * JOUR;
    const parCreateur = new Map<string, number>();
    return toutes
      .filter((p) => Date.parse(p.at) >= limite)
      .filter((p) => {
        const n = (parCreateur.get(p.createurId) ?? 0) + 1;
        parCreateur.set(p.createurId, n);
        return n <= 2;
      })
      .slice(0, max);
  };
  const court = depuis(14);
  return court.length >= 4 ? court : depuis(30);
}

/** Ce que veut dire l'écart, en mots (Marc, 30/12/2026 : « ×4,2 » ne se comprenait pas). Arrondi en dessous : on n'exagère jamais. */
export const phraseHabitude = (ratio: number): string => (ratio < 2 ? "Mieux que d'habitude" : `${Math.floor(ratio)} fois plus que d'habitude`);
