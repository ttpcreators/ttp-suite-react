// ============================================================================
// _shared/statsBilan.ts : chiffres d'un post relevés sur les captures d'un créateur
// (48 h ou 7 jours après la publication), rangés dans la page Bilan (blob agence,
// clé `debriefData`). Logique PURE, testée par statsBilan.test.ts.
//
// Même forme que l'app (src/views/Debrief.tsx, src/views/DebriefCalculator.tsx) :
//   - un bilan = { brand, creator, period, …, kpis: [{ l, v }], calc: { mode, stats, … } } ;
//   - une ligne du calculateur = une publication (PostStat de src/lib/engagement.ts) ;
//   - indicateurs « Reach » (affiché « Couverture »), « Engagement », « Clics » et les coûts,
//     recalculés comme le bouton Enregistrer de la page.
// Un même post relevé à 48 h puis à 7 jours garde UNE ligne : le relevé à 7 jours remplace
// celui à 48 h, jamais l'inverse.
// ============================================================================

import { parseAmountStrict } from "./controle.ts";

type J = Record<string, unknown>;

export type Releve = "48h" | "7j";

/** Ce qu'Alfred a lu sur les captures d'UN post. null = chiffre absent de la capture. */
export type ReleveStats = {
  /** Lien du post, ou à défaut un nom court (« Reel du 3 déc. »). */
  post: string;
  /** Jour du relevé, AAAA-MM-JJ. */
  date: string;
  releve: Releve;
  /** Reel, Post, Story, Carrousel, TikTok, Short, YouTube. */
  type: string;
  vues: number | null;
  couverture: number | null;
  likes: number | null;
  commentaires: number | null;
  partages: number | null;
  enregistrements: number | null;
  clics: number | null;
};

/** Une ligne du calculateur (PostStat de l'app) + ce que l'outil y ajoute. */
export type StatLigne = {
  id: string;
  kind: string;
  reach: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  views: number;
  clicks?: number;
  url?: string;
  label?: string;
  releve?: Releve;
  date?: string;
  source?: string;
};

export type ResultatReleve =
  | { ok: true; liste: J[]; bilan: J; cree: boolean; remplace: boolean; garde48h: false }
  | { ok: true; liste: J[]; bilan: J; cree: false; remplace: false; garde48h: true }
  | { ok: false; raison: string };

/** Minuscules, sans accents ni espaces en trop : pour comparer marque et créateur. */
export function plier(s: unknown): string {
  return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Clé d'un post : identifiant du contenu pour un lien Instagram, TikTok ou YouTube
 * (même idée que linkKey de src/lib/collabPosts.ts), sinon le texte plié.
 */
export function clePost(post: string): string {
  const s = String(post ?? "").trim();
  if (!s) return "";
  if (/^(https?:\/\/)?([a-z0-9-]+\.)*(instagram\.com|instagr\.am|tiktok\.com|youtube\.com|youtu\.be)\//i.test(s)) {
    try {
      const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
      const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
      const parts = u.pathname.split("/").filter(Boolean);
      if (host === "youtu.be" && parts[0]) return `youtube:${parts[0]}`;
      if (host.endsWith("youtube.com")) {
        const v = u.searchParams.get("v");
        if (v) return `youtube:${v}`;
        if (["shorts", "live", "embed"].includes(parts[0]) && parts[1]) return `youtube:${parts[1]}`;
      }
      if (host.endsWith("tiktok.com")) {
        const i = parts.indexOf("video");
        if (i >= 0 && parts[i + 1]) return `tiktok:${parts[i + 1]}`;
      }
      if (host === "instagram.com" || host === "instagr.am") {
        const i = parts.findIndex((x) => ["p", "reel", "reels", "tv"].includes(x));
        if (i >= 0 && parts[i + 1]) return `instagram:${parts[i + 1]}`;
      }
      return `${host}${u.pathname.replace(/\/+$/, "")}`;
    } catch {
      /* texte libre plus bas */
    }
  }
  return `texte:${plier(s)}`;
}

/** Type de contenu tiré du lien quand Alfred ne le donne pas. */
export function typeDuPost(post: string, type?: string): string {
  const t = String(type ?? "").trim();
  if (t) return t.slice(0, 20);
  if (/tiktok\.com/i.test(post)) return "TikTok";
  if (/youtube\.com\/shorts\//i.test(post)) return "Short";
  if (/youtu\.?be/i.test(post)) return "YouTube";
  return "Reel";
}

/** Copie de fmtCompact (src/lib/timeSeries.ts) : 48 200 → « 48,2K ». */
export function compactBilan(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const unit = (x: number) => String(x >= 100 ? Math.round(x) : Math.round(x * 10) / 10).replace(".", ",");
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  const units: [number, string][] = [[1e9, "Md"], [1e6, "M"], [1e3, "K"]];
  for (let i = 0; i < units.length; i++) {
    const [div, u] = units[i];
    if (a < div && Math.round(a) < div) continue;
    const x = a / div;
    const r = x >= 100 ? Math.round(x) : Math.round(x * 10) / 10;
    if (r >= 1000 && i > 0) return sign + unit(a / units[i - 1][0]) + units[i - 1][1];
    return sign + unit(x) + u;
  }
  return sign + String(Math.round(a));
}

/** Copie de fmtPct (src/lib/engagement.ts) : 4.25 → « 4,3 % ». */
export function pctBilan(n: number): string {
  return n.toFixed(1).replace(/\.?0+$/, "").replace(".", ",") + " %";
}

/** Nombre entier lisible : 1240 → « 1 240 ». */
function entier(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

const euros = (n: number) => `${n.toFixed(2).replace(".", ",")} €`;
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0);

/** Libellés des coûts écrits par la page (Debrief.tsx, save()). */
const COUT_CPM = "Coût pour 1000 vues (CPM)";
const COUT_REACH = "Coût pour 1000 personnes touchées";
const COUT_REACH_CUMUL = "Coût pour 1000 de couverture cumulée";
const COUT_CPE = "Coût par interaction";
const ORDRE = ["Reach", "Engagement", "Clics", "Ventes attribuées", COUT_CPM, COUT_REACH_CUMUL, COUT_REACH, COUT_CPE];

/**
 * Indicateurs du bilan recalculés à partir des lignes du calculateur, comme le bouton
 * Enregistrer de la page : couverture, engagement sur la couverture (seulement si CHAQUE
 * publication a sa couverture), clics, et coûts si le budget est un montant lisible.
 * Les autres indicateurs (ventes, saisies à la main) sont gardés.
 */
export function indicateurs(stats: StatLigne[], kpis: { l: string; v: string }[], budget: unknown): { l: string; v: string }[] {
  const t = { reach: 0, views: 0, inter: 0, clicks: 0, avecClics: false };
  for (const s of stats) {
    t.reach += num(s.reach);
    t.views += num(s.views);
    t.inter += num(s.likes) + num(s.comments) + num(s.saves) + num(s.shares);
    if (typeof s.clicks === "number" && s.clicks >= 0) {
      t.clicks += s.clicks;
      t.avecClics = true;
    }
  }
  const touteCouv = stats.length > 0 && stats.every((s) => num(s.reach) > 0);
  const touteVues = stats.length > 0 && stats.every((s) => num(s.views) > 0);
  const v = new Map(kpis.filter((k) => k && typeof k.l === "string").map((k) => [k.l, String(k.v ?? "")]));
  if (t.reach > 0) v.set("Reach", compactBilan(t.reach));
  if (touteCouv && t.inter > 0) v.set("Engagement", pctBilan((t.inter / t.reach) * 100));
  if (t.avecClics) v.set("Clics", entier(t.clicks));
  // Coûts : ceux d'avant ne valent plus (chiffres changés), recalculés ou retirés.
  for (const l of [COUT_CPM, COUT_REACH, COUT_REACH_CUMUL, COUT_CPE]) v.delete(l);
  const b = parseAmountStrict(budget);
  if (b && b > 0) {
    if (t.views > 0 && touteVues) v.set(COUT_CPM, euros((b / t.views) * 1000));
    if (t.reach > 0 && touteCouv) v.set(stats.length > 1 ? COUT_REACH_CUMUL : COUT_REACH, euros((b / t.reach) * 1000));
    if (t.inter > 0) v.set(COUT_CPE, euros(b / t.inter));
  }
  const out: { l: string; v: string }[] = [];
  for (const l of ORDRE) if (v.get(l)?.trim()) out.push({ l, v: v.get(l)!.trim() });
  for (const [l, val] of v) if (!ORDRE.includes(l) && val.trim()) out.push({ l, v: val.trim() });
  return out;
}

/** Mois du relevé pour un bilan créé ici : « déc. 2026 ». */
export function moisDe(date: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(date);
  if (!m) return "—";
  const mois = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."][Number(m[2]) - 1];
  return mois ? `${mois} ${m[1]}` : "—";
}

/**
 * Range le relevé d'un post dans la liste des bilans (copie, rien n'est modifié en place).
 * Bilan visé : celui de la collab (`collabId`) s'il existe, sinon le plus récent de la même
 * marque et du même créateur, sinon un bilan neuf en tête de liste (comme la page).
 */
export function appliquerReleve(
  liste: J[],
  cible: { marque: string; createur: string; collabId?: string },
  r: ReleveStats,
): ResultatReleve {
  const cle = clePost(r.post);
  if (!cle || cle === "texte:") return { ok: false, raison: "Indique le lien du post ou un nom court (« Reel du 3 déc. »)." };
  const m = plier(cible.marque);
  const c = plier(cible.createur);
  if (!m || !c) return { ok: false, raison: "Indique la marque et le créateur." };

  let idx = cible.collabId ? liste.findIndex((d) => String(d.collabId ?? "") === cible.collabId) : -1;
  if (idx < 0) idx = liste.findIndex((d) => plier(d.brand) === m && plier(d.creator) === c);
  const cree = idx < 0;
  const avant: J = cree
    ? {
      brand: cible.marque.trim(), creator: cible.createur.trim(), period: moisDe(r.date), deliverables: "—",
      budget: "—", revenue: "—", roi: "—", tone: "cyan", summary: "—", kpis: [], highlights: [],
      ...(cible.collabId ? { collabId: cible.collabId } : {}),
    }
    : liste[idx];

  const calc0 = (avant.calc && typeof avant.calc === "object" ? avant.calc : {}) as J;
  const stats0 = (Array.isArray(calc0.stats) ? calc0.stats : []) as StatLigne[];
  // Saisie globale (une ligne = les totaux de tous les posts) : ajouter une publication
  // fausserait les totaux. Seule une saisie globale vide peut passer en détail.
  const remplie = (s: StatLigne) => num(s.reach) + num(s.likes) + num(s.comments) + num(s.saves) + num(s.shares) + num(s.views) > 0;
  if (calc0.mode !== "detail" && stats0.some(remplie)) {
    return { ok: false, raison: "Ce bilan est rempli en saisie globale (totaux de tous les posts) : je ne peux pas y ajouter un post sans fausser les totaux. Donne les chiffres à Marc pour qu'il les reporte dans la page Bilan." };
  }
  const stats = calc0.mode === "detail" ? [...stats0] : [];

  const id = `post:${cle}`;
  const i = stats.findIndex((s) => s.id === id);
  const ancien = i >= 0 ? stats[i] : undefined;
  if (ancien?.releve === "7j" && r.releve === "48h") {
    return { ok: true, liste, bilan: avant, cree: false, remplace: false, garde48h: true };
  }
  // Un chiffre absent de la capture garde celui du relevé précédent du même post.
  const val = (n: number | null, old: number | undefined) => (n != null && Number.isFinite(n) && n >= 0 ? Math.round(n) : Math.max(0, old ?? 0));
  const ligne: StatLigne = {
    id,
    kind: typeDuPost(r.post, r.type || ancien?.kind),
    reach: val(r.couverture, ancien?.reach),
    likes: val(r.likes, ancien?.likes),
    comments: val(r.commentaires, ancien?.comments),
    saves: val(r.enregistrements, ancien?.saves),
    shares: val(r.partages, ancien?.shares),
    views: val(r.vues, ancien?.views),
    ...(r.clics != null && r.clics >= 0 ? { clicks: Math.round(r.clics) } : ancien?.clicks != null ? { clicks: ancien.clicks } : {}),
    ...(/^https?:\/\//i.test(r.post.trim()) ? { url: r.post.trim().slice(0, 500) } : { label: r.post.trim().slice(0, 80) }),
    releve: r.releve,
    date: r.date,
    source: "alfred",
  };
  if (i >= 0) stats[i] = ligne;
  else stats.push(ligne);

  const kpis0 = (Array.isArray(avant.kpis) ? avant.kpis : []) as { l: string; v: string }[];
  const bilan: J = {
    ...avant,
    kpis: indicateurs(stats, kpis0, avant.budget),
    calc: {
      mode: "detail",
      stats,
      followers: typeof calc0.followers === "string" ? calc0.followers : "",
      postsCount: typeof calc0.postsCount === "string" ? calc0.postsCount : "",
      basis: "reach",
      shots: Array.isArray(calc0.shots) ? calc0.shots : [],
    },
  };
  const next = cree ? [bilan, ...liste] : liste.map((d, k) => (k === idx ? bilan : d));
  return { ok: true, liste: next, bilan, cree, remplace: i >= 0, garde48h: false };
}

/** Lecture d'un indicateur d'un bilan (« Reach », « Engagement »…), vide si absent. */
export function kpiDe(d: J, l: string): string {
  const k = (Array.isArray(d.kpis) ? d.kpis : []) as { l?: string; v?: string }[];
  const v = k.find((x) => x && x.l === l)?.v;
  return typeof v === "string" && v.trim() && v.trim() !== "—" ? v.trim() : "";
}

/** Vues cumulées des lignes du calculateur, « » si aucune. */
export function vuesDe(d: J): string {
  const calc = (d.calc && typeof d.calc === "object" ? d.calc : {}) as J;
  const stats = (Array.isArray(calc.stats) ? calc.stats : []) as StatLigne[];
  const lignes = calc.mode === "detail" ? stats : stats.slice(0, 1);
  const n = lignes.reduce((t, s) => t + num(s?.views), 0);
  return n > 0 ? compactBilan(n) : "";
}
