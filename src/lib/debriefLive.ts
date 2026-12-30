/**
 * Bilans à jour tout seuls (page Debrief). Logique PURE, testée (debriefLive.test.ts).
 *
 * Un bilan enregistré est une photo de ses chiffres le jour où il a été fait. Ici, chaque
 * bilan relié à une collab reprend les derniers chiffres relevés par les synchros
 * (Instagram, TikTok, YouTube dans collabs.ig/tt/yt) et ceux envoyés par le créateur
 * (collab_posts), sans perdre ce qui a été saisi à la main ou noté par Alfred depuis les
 * captures (noter_stats_bilan) : pour un même post, on garde le plus grand chiffre.
 *
 * Et quand un chiffre manque vraiment, on dit lequel et pourquoi (`missingOf`), au lieu
 * d'écrire « à saisir » partout.
 */
import type { CollabForRecap } from "./campaignRecap";
import { linkKey } from "./collabPosts";
import { allHaveReach, fmtCompact, fmtPct, totalsOf, type PostStat } from "./engagement";
import { parseAmountStrict } from "./money";
import { campaignCosts } from "./pricing";

/** Ligne du calculateur telle qu'enregistrée (Alfred y ajoute parfois le lien du post). */
export type StoredStat = PostStat & { url?: string };
type Kpi = { l: string; v: string };

const METRICS = ["reach", "likes", "comments", "saves", "shares", "views"] as const;
const pos = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** Liens des posts relevés par les synchros, par identifiant de ligne (ig-…, tt-…, yt-…). */
export function liveUrls(c: CollabForRecap): Map<string, string> {
  const m = new Map<string, string>();
  for (const p of c.ig?.posts ?? []) if (p.url) m.set(`ig-${p.id}`, p.url);
  for (const p of c.tt?.posts ?? []) if (p.url) m.set(`tt-${p.id}`, p.url);
  for (const p of c.yt?.posts ?? []) if (p.url) m.set(`yt-${p.id}`, p.url);
  for (const p of c.manual ?? []) if (p.url) m.set(`m-${p.id}`, p.url);
  return m;
}

/**
 * Lignes enregistrées + lignes relevées : un même post (même identifiant ou même lien)
 * garde UNE ligne, avec le plus grand de chaque chiffre ; un post nouveau s'ajoute ; une
 * ligne saisie à la main qui ne correspond à rien est gardée telle quelle.
 */
export function mergeStats(stored: StoredStat[], live: PostStat[], urls: Map<string, string>): StoredStat[] {
  const out: StoredStat[] = stored.map((s) => ({ ...s }));
  const byId = new Map(out.map((s) => [s.id, s]));
  const byLink = new Map(out.filter((s) => linkKey(s.url)).map((s) => [linkKey(s.url), s]));
  for (const l of live) {
    const key = linkKey(urls.get(l.id));
    const same = byId.get(l.id) ?? (key ? byLink.get(key) : undefined);
    if (same) {
      for (const k of METRICS) same[k] = Math.max(pos(same[k]), pos(l[k]));
      continue;
    }
    const row: StoredStat = { ...l, ...(urls.get(l.id) ? { url: urls.get(l.id) } : {}) };
    out.push(row);
    byId.set(row.id, row);
    if (key) byLink.set(key, row);
  }
  return out;
}

/** Les chiffres qu'on montre d'un coup d'œil sur une carte de bilan. */
export type Figures = {
  posts: number;
  views: number;
  reach: number;
  interactions: number;
  /** Taux d'engagement sur la couverture, seulement si CHAQUE contenu a sa couverture. */
  er: number | null;
  /** Une barre par contenu (interactions), dans l'ordre des lignes. */
  perPost: { id: string; kind: string; value: number }[];
};

export function figuresOf(stats: PostStat[]): Figures {
  const t = totalsOf(stats);
  return {
    posts: stats.length,
    views: t.views,
    reach: t.reach,
    interactions: t.interactions,
    er: allHaveReach(stats) && t.interactions > 0 ? t.erReach : null,
    perPost: stats.map((s) => ({ id: s.id, kind: s.kind, value: pos(s.likes) + pos(s.comments) + pos(s.saves) + pos(s.shares) })),
  };
}

const COSTS = ["Coût pour 1000 vues (CPM)", "Coût pour 1000 personnes touchées", "Coût pour 1000 de couverture cumulée", "Coût par interaction"];
const eur2 = (n: number) => `${n.toFixed(2).replace(".", ",")} €`;

/**
 * Indicateurs recalculés depuis les lignes, comme le bouton Enregistrer : couverture,
 * engagement (sur la couverture, si chaque contenu a la sienne) et coûts. Ce qui a été
 * saisi à la main (clics, ventes, un engagement sur les abonnés) est gardé.
 */
export function refreshKpis(kpis: Kpi[], stats: PostStat[], budget: string): Kpi[] {
  if (!stats.length) return kpis;
  const t = totalsOf(stats);
  const v = new Map(kpis.map((k) => [k.l, k.v]));
  if (t.reach > 0) v.set("Reach", fmtCompact(t.reach));
  if (allHaveReach(stats) && t.interactions > 0) v.set("Engagement", fmtPct(t.erReach));
  const c = campaignCosts(parseAmountStrict(budget), t, stats);
  for (const l of COSTS) v.delete(l);
  if (c.cpm != null) v.set(COSTS[0], eur2(c.cpm));
  if (c.cpmReach != null) v.set(stats.length > 1 ? COSTS[2] : COSTS[1], eur2(c.cpmReach));
  if (c.cpe != null) v.set(COSTS[3], eur2(c.cpe));
  const order = ["Reach", "Engagement", "Clics", "Ventes attribuées", ...COSTS];
  const out: Kpi[] = [];
  for (const l of order) if (v.get(l)?.trim()) out.push({ l, v: v.get(l)!.trim() });
  for (const [l, val] of v) if (!order.includes(l) && val?.trim()) out.push({ l, v: val.trim() });
  return out;
}

/** UGC : vidéos remises à la marque, pas publiées par le créateur (donc pas de chiffres publics). */
export const isUgc = (deliverables: string | null | undefined) => /\bugc\b/i.test(deliverables ?? "");

export type Missing = { key: "posts" | "views" | "budget"; label: string; hint: string };

/**
 * Ce qui manque VRAIMENT à un bilan, avec la raison. Le CA de la marque n'y est pas :
 * il est facultatif (la marque ne le partage pas toujours).
 */
export function missingOf(x: {
  stats: PostStat[];
  budget: string;
  deliverables?: string | null;
  creator?: string | null;
  /** Posts relevés par la synchro Instagram sans leurs vues (Meta ne les donne que pour un compte relié). */
  igWithoutViews?: number;
}): Missing[] {
  const out: Missing[] = [];
  const who = (x.creator ?? "").trim() || "le créateur";
  if (!x.stats.length) {
    if (!isUgc(x.deliverables)) out.push({ key: "posts", label: "Lien du post", hint: "Aucun post retrouvé sur Instagram ou TikTok : ajoute son lien, ou demande les captures" });
  } else if (!x.stats.some((s) => pos(s.views) > 0 || pos(s.reach) > 0)) {
    out.push({
      key: "views",
      label: "Vues",
      hint: x.igWithoutViews ? `Instagram ne donne pas les vues : demande les captures à 7 jours à ${who}` : `Demande les captures à 7 jours à ${who}`,
    });
  }
  const b = parseAmountStrict(x.budget);
  if (!b || b <= 0) out.push({ key: "budget", label: "Budget HT", hint: "Ni facture payée ni cachet lisible pour cette collab" });
  return out;
}

/** Nombre de posts Instagram relevés sans vues (synchro publique : likes et commentaires seulement). */
export function igWithoutViews(c: CollabForRecap | null | undefined): number {
  return (c?.ig?.posts ?? []).filter((p) => !pos(p.views) && !pos(p.reach)).length;
}

/** Une ligne de la file « À débriefer » : collab prête et/ou brief terminé, jamais deux fois. */
export type QueueItem<C, B> = { key: string; brand: string; creator: string | null; collab: C | null; brief: B | null };

/**
 * File unique : les collabs publiées depuis 7 jours et les briefs terminés sans bilan se
 * recoupent (même collab). Un brief relié à une collab de la file, ou du même duo
 * marque × créateur, n'ajoute pas de ligne.
 */
export function buildQueue<C extends { id: string; brand: string; creator: string | null }, B extends { id: string; brand: string; creator: string | null; collab_id?: string | null }>(
  collabs: C[],
  briefs: B[],
  pairKey: (brand: string | null, creator: string | null) => string,
): QueueItem<C, B>[] {
  const items: QueueItem<C, B>[] = collabs.map((c) => ({ key: c.id, brand: c.brand, creator: c.creator, collab: c, brief: null }));
  const byCollab = new Map(items.map((i) => [i.key, i]));
  const byPair = new Map(items.map((i) => [pairKey(i.brand, i.creator), i]));
  for (const b of briefs) {
    const hit = (b.collab_id && byCollab.get(b.collab_id)) || byPair.get(pairKey(b.brand, b.creator));
    if (hit) {
      hit.brief ??= b;
      continue;
    }
    const item = { key: `brief-${b.id}`, brand: b.brand, creator: b.creator, collab: null, brief: b };
    items.push(item);
    byPair.set(pairKey(b.brand, b.creator), item);
  }
  return items;
}
