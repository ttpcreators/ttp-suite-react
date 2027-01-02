// ============================================================================
// ttp-mcp/grille.ts : ce que la grille de prix lit pour un créateur du roster, et la commande
// (contenus, options) reçue par un outil. Partagé par `grille_prix` (tools.ts) et `ouvrir_deal`
// (deal.ts) : le prix d'un devis préparé tout seul est exactement celui de la page Tarifs › Grille.
// Calcul : _shared/prixGrille.ts.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { lireCachet } from "../_shared/cachet.ts";
import { titleCase } from "../_shared/controle.ts";
import { nomCle, reelsSignes, type CollabPrix, type Composition, type EntreeGrille, type Options, type PostIg } from "../_shared/prixGrille.ts";

type Json = Record<string, unknown>;
export type LectureGrille = { nom: string; entree: EntreeGrille; source: string; kit: { label?: unknown; price?: unknown }[] };

const positif = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

/** Les chiffres d'un créateur (nom exact du roster) pour `grillePrix`, ou la raison de l'échec. */
export async function grilleDuRoster(sb: SupabaseClient, nomExact: string, maintenant: number): Promise<LectureGrille | { erreur: string }> {
  const [{ data, error }, co] = await Promise.all([
    sb.from("creators").select("name, handle, ig, mediakit").eq("name", nomExact).limit(1),
    sb.from("collabs").select("creator,deliverables,cachet,created_at,status").gte("created_at", new Date(maintenant - 366 * 86_400_000).toISOString()),
  ]);
  if (error) return { erreur: `Lecture impossible : ${error.message}` };
  const c = (data as Json[] | null)?.[0];
  if (!c) return { erreur: `Aucun créateur du roster ne correspond à « ${nomExact} ».` };
  const ig = (c.ig && typeof c.ig === "object" ? c.ig : {}) as Json;
  const brut = Array.isArray(ig.recents) && ig.recents.length ? ig.recents : Array.isArray(ig.feed) ? ig.feed : null;
  const posts: PostIg[] | null = brut ? (brut as Json[]).map((p) => ({ at: typeof p?.at === "string" ? p.at : null, likes: typeof p?.likes === "number" ? p.likes : null, comments: typeof p?.comments === "number" ? p.comments : null })) : null;
  const insights = (ig.insights && typeof ig.insights === "object" ? ig.insights : {}) as Json;
  const deals = co.error ? [] : (reelsSignes((co.data as CollabPrix[]) ?? [], maintenant, lireCachet).get(nomCle(String(c.name))) ?? []);
  const mk = (c.mediakit && typeof c.mediakit === "object" ? c.mediakit : {}) as Json;
  return {
    nom: titleCase(String(c.name)),
    entree: { abonnes: positif(ig.followers), posts, vues: ig.link ? positif(insights.reelViews) : null, deals, maintenant },
    source: `roster, chiffres Instagram relevés le ${typeof ig.ok === "string" ? ig.ok.slice(0, 10) : "?"}${co.error ? " (collabs illisibles : garde-fou des deals non appliqué)" : ""}`,
    kit: Array.isArray(mk.rates) ? (mk.rates as Json[]) : [],
  };
}

/** Les contenus demandés (mêmes noms que les paramètres de `grille_prix`). */
export const compositionDe = (a: Json): Composition =>
  ({ reel: Number(a.reel ?? 0), post: Number(a.post ?? 0), carrousel: Number(a.carrousel ?? 0), stories: Number(a.stories ?? 0), ugc: Number(a.ugc ?? 0) });

/** Droits, publicité, exclusivité, urgence, lien (mêmes noms que les paramètres de `grille_prix`). */
export const optionsDe = (a: Json): Options => ({
  droitsTranches: Math.ceil(Number(a.droits_mois ?? 0) / 3),
  paidMois: Number(a.paid_mois ?? 0),
  exclusivite: (["restreinte", "large"].includes(String(a.exclusivite)) ? a.exclusivite : "aucune") as Options["exclusivite"],
  exclusiviteMois: Number(a.exclusivite_mois ?? 0),
  urgence: a.urgence === true,
  lienCode: a.lien_code === true,
  ...(nombre(a.remise_pct) === null ? {} : { remisePct: nombre(a.remise_pct)! }),
  propre: Object.fromEntries(([["paidPct", a.paid_pct], ["paidFree", a.paid_offerts], ["rightsPct", a.droits_pct], ["exclRestrictedPct", a.exclusivite_pct], ["exclWidePct", a.exclusivite_pct]] as const).flatMap(([k, v]) => (nombre(v) === null ? [] : [[k, nombre(v)!]]))),
});
const nombre = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Number(v));
/** Les pourcentages d'un seul devis, décidés par Marc ou Gianni (paramètres de `grille_prix` et d'`ouvrir_deal`). */
const PCT = { type: "number", minimum: 0, maximum: 100 };
export const PROPRES = {
  paid_pct: { ...PCT, description: "Ce devis seulement : % par mois de publicité, à la place du barème. Seulement un chiffre donné par Marc ou Gianni, comme les quatre suivants" },
  paid_offerts: { type: "integer", minimum: 0, maximum: 24, description: "Ce devis seulement : mois de publicité offerts" },
  droits_pct: { ...PCT, description: "Ce devis seulement : % des droits organiques par 3 mois" },
  exclusivite_pct: { ...PCT, description: "Ce devis seulement : % d'exclusivité par mois" },
  remise_pct: { ...PCT, description: "Ce devis seulement : remise totale en %, à la place de la remise de volume" },
};
