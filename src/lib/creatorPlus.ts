/**
 * Espace créateur, lot 6 de la feuille de route (2026-12-01). Logique PURE, testée :
 *   - `partSponso` : part de posts sponsorisés dans ses derniers posts (mentions légales,
 *     hashtags pub, code promo) ; au-delà de 30 %, l'engagement baisse en général ;
 *   - `objectifs` du créateur (colonne `creators.objectifs`, SQL du 2026-12-01) : objectif de
 *     revenus par mois et avis du trimestre sur l'agence ;
 *   - `trimestre` et `avisAFaire` : l'avis se demande une fois par trimestre.
 */
import type { FeedPost } from "./igFeed";

const SPONSO = /(#ad\b|#pub\b|#publicit[eé]|#sponsoris[eé]|#partenariat|#collab\b|collaboration commerciale|partenariat r[eé]mun[eé]r[eé]|en partenariat avec|sponsoris[eé] par|code promo|\bcode\s+[A-Z0-9]{3,}\b|-\d{1,2}\s?%\s+avec)/i;

export const SPONSO_MAX = 30;

export function estSponso(caption: string | null | undefined): boolean {
  return SPONSO.test(String(caption ?? ""));
}

export function partSponso(feed: FeedPost[]): { sponso: number; total: number; pct: number } | null {
  const posts = feed.filter((p) => typeof p.caption === "string");
  if (posts.length < 4) return null;
  const sponso = posts.filter((p) => estSponso(p.caption)).length;
  return { sponso, total: posts.length, pct: Math.round((sponso / posts.length) * 100) };
}

export type Avis = { note: number; commentaire?: string; at: string };
export type Objectifs = { revenuMensuel?: number; avis?: Record<string, Avis> };

export function lireObjectifs(v: unknown): Objectifs {
  if (!v || typeof v !== "object") return {};
  const o = v as Record<string, unknown>;
  const revenu = Number(o.revenuMensuel);
  const avis = o.avis && typeof o.avis === "object" ? (o.avis as Record<string, Avis>) : undefined;
  return { ...(Number.isFinite(revenu) && revenu > 0 ? { revenuMensuel: Math.round(revenu) } : {}), ...(avis ? { avis } : {}) };
}

/** « 2026-T4 » pour un jour « AAAA-MM-JJ ». */
export function trimestre(day: string): string {
  const m = Number(day.slice(5, 7));
  return `${day.slice(0, 4)}-T${Math.ceil(m / 3)}`;
}

/** L'avis du trimestre est à demander : pas encore donné, et au moins le 15e jour du trimestre. */
export function avisAFaire(o: Objectifs, day: string): boolean {
  const t = trimestre(day);
  if (o.avis?.[t]) return false;
  const m = Number(day.slice(5, 7));
  const debut = (Math.ceil(m / 3) - 1) * 3 + 1;
  return !(m === debut && Number(day.slice(8, 10)) < 15);
}
