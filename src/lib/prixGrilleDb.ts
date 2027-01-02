/*
 * Données de la grille de prix (page Tarifs, onglet « Grille ») : roster et scouting, lus
 * tels quels. Rien n'est écrit. Le calcul vit dans src/lib/prixGrille.ts (pur, testé).
 *
 *   - Roster : table `creators`, chiffres Instagram du jour (`ig` : abonnés, derniers posts,
 *     vues des reels si le compte est connecté) + reels seuls signés (`collabs`).
 *   - Scouting : tables `creator_pool` et `athlete_pool`, chiffres relevés par la page
 *     Scouting dans le blob agence (`poolTracking`, `athleteTracking` : relevés d'abonnés,
 *     engagement moyen Instagram).
 */
import { fetchAllRows } from "./fetchAllRows";
import { supabase } from "./supabase";
import { getAppStateKey } from "./appState";
import { lireCachet } from "../../supabase/functions/_shared/cachet.ts";
import { grillePrix, nomCle, reelsSignes, type CollabPrix, type Grille, type PostIg } from "./prixGrille";

export type Origine = "roster" | "scouting" | "sportifs";

/** Un profil à chiffrer, quelle que soit son origine. */
export type ProfilPrix = {
  /** Clé unique dans la page (« roster:<id> », « scouting:<id> »). */
  cle: string;
  /** Identifiant dans sa table (`creators`, `creator_pool`, `athlete_pool`). */
  id: string;
  origine: Origine;
  nom: string;
  handle: string | null;
  /** Compte Instagram relevé (celui dont viennent les abonnés), s'il est connu : roster seulement. */
  compteIg?: string | null;
  photo: string | null;
  abonnes: number | null;
  posts: PostIg[] | null;
  erMoyen: number | null;
  /** Vues moyennes des derniers reels (compte connecté seulement). */
  vues: number | null;
  /** Reels seuls signés depuis 12 mois (prix HT). */
  deals: number[];
  /** Statut de scouting (« ecarte » exclu à la lecture). */
  statut: string | null;
};

type IgRow = { followers?: unknown; feed?: unknown; recents?: unknown; link?: unknown; username?: unknown; insights?: { reelViews?: unknown } | null } | null;
type CreatorRow = { id: string; name: string | null; handle: string | null; photo_url: string | null; status: string | null; ig: IgRow };
type PoolRow = { id: string; name: string | null; handle: string | null };
type Track = { status?: string; snaps?: { date?: string; value?: unknown }[]; igEr?: unknown; igPhoto?: unknown; photo?: unknown };

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * Derniers posts relus : les 25 de `creators.ig.recents` (relève quotidienne ig-sync), sinon
 * les 12 du feed (relève plus ancienne). null si le compte n'a jamais été relu.
 */
function postsOf(ig: IgRow): PostIg[] | null {
  if (!ig) return null;
  const liste = Array.isArray(ig.recents) && ig.recents.length ? ig.recents : Array.isArray(ig.feed) ? ig.feed : [];
  return (liste as Record<string, unknown>[]).map((p) => ({
    at: typeof p?.at === "string" ? p.at : null,
    likes: num(p?.likes),
    comments: num(p?.comments),
  }));
}

/** Dernier relevé d'abonnés d'une fiche de scouting. */
function dernierReleve(t: Track | undefined): number | null {
  const snaps = (t?.snaps ?? []).filter((s) => typeof s?.date === "string" && num(s.value) !== null && (s.value as number) > 0);
  if (!snaps.length) return null;
  snaps.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return snaps[snaps.length - 1].value as number;
}

/** Roster : créateurs actifs, avec leurs chiffres Instagram et leurs reels signés. null = lecture en échec. */
export async function chargerRoster(maintenant: number): Promise<ProfilPrix[] | null> {
  const [cr, co] = await Promise.all([
    supabase.from("creators").select("id,name,handle,photo_url,status,ig").order("sort_order"),
    supabase.from("collabs").select("creator,deliverables,cachet,created_at,status").gte("created_at", new Date(maintenant - 366 * 86_400_000).toISOString()),
  ]);
  if (cr.error) return null;
  // Collabs illisibles : la grille reste juste, seulement sans le garde-fou des deals.
  const deals = co.error ? new Map<string, number[]>() : reelsSignes((co.data as CollabPrix[]) ?? [], maintenant, lireCachet);
  return ((cr.data as CreatorRow[]) ?? [])
    // Ni anciens créateurs, ni comptes de test (« ZZZ-… »).
    .filter((c) => !/inactif|archiv/i.test(c.status ?? "") && !/^zzz/i.test((c.name ?? "").trim()))
    .map((c) => {
      const ig = c.ig && typeof c.ig === "object" ? c.ig : null;
      const abonnes = num(ig?.followers);
      const vues = ig?.link ? num(ig.insights?.reelViews) : null;
      // Compte connecté d'abord, sinon celui du dernier relevé.
      const lien = ig?.link && typeof ig.link === "object" ? (ig.link as { username?: unknown }).username : null;
      const compteIg = [lien, ig?.username].find((v): v is string => typeof v === "string" && !!v.trim())?.trim();
      return {
        cle: `roster:${c.id}`, id: c.id, origine: "roster" as const, nom: (c.name ?? "").trim() || "Sans nom", handle: c.handle, compteIg, photo: c.photo_url,
        abonnes: abonnes && abonnes > 0 ? abonnes : null, posts: postsOf(ig), erMoyen: null, vues: vues && vues > 0 ? vues : null,
        deals: deals.get(nomCle(c.name)) ?? [], statut: c.status,
      };
    });
}

/** Scouting (créateurs et sportifs) : derniers relevés d'abonnés et engagement moyen. null = lecture en échec. */
export async function chargerScouting(): Promise<ProfilPrix[] | null> {
  // Suivi du Scouting : clé à part (sa ligne seule), celui des sportifs dans le bloc commun.
  const suivi = (k: string) => getAppStateKey(k).then((v) => ({ v }), () => null);
  const [cp, ap, poolT, athT] = await Promise.all([
    fetchAllRows<PoolRow>((de, a) => supabase.from("creator_pool").select("id,name,handle").order("sort_order").order("id").range(de, a)),
    supabase.from("athlete_pool").select("id,name,handle").order("sort_order"),
    suivi("poolTracking"),
    suivi("athleteTracking"),
  ]);
  if (cp.error || !poolT || !athT) return null;
  const lot = (rows: PoolRow[], origine: Origine, tracking: Record<string, Track>): ProfilPrix[] =>
    rows
      .filter((r) => tracking[r.id]?.status !== "ecarte")
      .map((r) => {
        const t = tracking[r.id];
        const photo = typeof t?.photo === "string" ? t.photo : typeof t?.igPhoto === "string" ? t.igPhoto : null;
        const er = num(t?.igEr);
        return {
          cle: `${origine}:${r.id}`, id: r.id, origine, nom: (r.name ?? "").trim() || (r.handle ?? "Sans nom"), handle: r.handle, photo,
          abonnes: dernierReleve(t), posts: null, erMoyen: er !== null && er >= 0 ? er : null, vues: null, deals: [], statut: t?.status ?? "observation",
        };
      });
  const track = (t: { v: unknown }) => (t.v as Record<string, Track> | undefined) ?? {};
  return [
    ...lot((cp.data as PoolRow[]) ?? [], "scouting", track(poolT)),
    // Sportifs : table facultative (lecture ratée = seulement les créateurs).
    ...(ap.error ? [] : lot((ap.data as PoolRow[]) ?? [], "sportifs", track(athT))),
  ];
}

/**
 * Grille Instagram d'UN créateur du roster (éditeur de media kit, « Calculer ») : même calcul
 * que l'onglet Grille de Tarifs. null si ses abonnés Instagram sont inconnus ou la lecture échoue.
 */
export async function grilleDuCreateur(creatorId: string, maintenant: number): Promise<Grille | null> {
  const [cr, co] = await Promise.all([
    supabase.from("creators").select("id,name,ig").eq("id", creatorId).maybeSingle(),
    supabase.from("collabs").select("creator,deliverables,cachet,created_at,status").gte("created_at", new Date(maintenant - 366 * 86_400_000).toISOString()),
  ]);
  if (cr.error || !cr.data) return null;
  const c = cr.data as { id: string; name: string | null; ig: IgRow };
  const ig = c.ig && typeof c.ig === "object" ? c.ig : null;
  const deals = co.error ? [] : (reelsSignes((co.data as CollabPrix[]) ?? [], maintenant, lireCachet).get(nomCle(c.name)) ?? []);
  const vues = ig?.link ? num(ig.insights?.reelViews) : null;
  return grillePrix({ abonnes: num(ig?.followers), posts: postsOf(ig), vues, deals, maintenant });
}
