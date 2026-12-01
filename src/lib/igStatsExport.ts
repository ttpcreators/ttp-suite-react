/**
 * « Exporter les stats » (fiche créateur, carte « Instagram du jour ») : le document de
 * preuve des statistiques Instagram PRIVÉES d'un créateur, à envoyer à une marque.
 * Logique PURE (testée par igStatsExport.test.ts) : préparation des données, puis HTML
 * aux couleurs des documents de l'app (briques de pdfDoc.ts). Le fichier PDF est fabriqué
 * par htmlPdf.ts (repli : printHtml), dans IgStatsExportButton.
 *
 * Règle : rien n'est inventé. Un chiffre absent s'affiche « — » ; une liste vide fait
 * disparaître sa section. Aucun montant d'argent.
 */
import { esc, docFoot, docHead, docMast, docTitle, pdfFileTitle } from "./pdfDoc";
import { engagement28, rankFeed, readFeed, type FeedPost } from "./igFeed";
import type { IgCreator, IgSplit } from "./instagram";

const DASH = "—";
const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** Entier lisible à la française : 12 345 (espace insécable, présent dans les polices du PDF). */
export function fmtInt(n: number | null | undefined): string {
  if (!isNum(n)) return DASH;
  const s = String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return (n < 0 ? "-" : "") + s;
}
/** 34,5 % */
export function fmtPct(n: number | null | undefined): string {
  if (!isNum(n)) return DASH;
  return `${String(Math.round(n * 10) / 10).replace(".", ",")} %`;
}
/** « 1 décembre 2026 » (date longue des documents). */
export function fmtLongDate(iso: string | null | undefined): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return DASH;
  return new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

/** Le créateur a-t-il des statistiques privées (compte connecté, Meta les a données) ? */
export function hasPrivateStats(ig: IgCreator | null | undefined): boolean {
  const ins = ig?.insights;
  if (!ins) return false;
  const nums = [ins.reach, ins.views, ins.interactions, ins.engaged, ins.reelViews, ins.reelReach];
  if (nums.some((n) => isNum(n) && n > 0)) return true;
  return [ins.age, ins.gender, ins.city, ins.country].some((s) => (s ?? []).some((x) => isNum(x?.pct) && x.pct > 0));
}

export type IgStatsKpi = { label: string; value: string; note?: string };
export type IgStatsBar = { label: string; pct: number; width: number };
export type IgStatsAudience = { title: string; rows: IgStatsBar[] };
export type IgStatsPost = {
  id: string;
  url: string;
  date: string;
  kind: string;
  /** Chemin de l'image dans le bucket `avatars` (null : pas d'image). */
  thumb: string | null;
  metrics: { label: string; value: string }[];
};
export type IgStatsDoc = {
  name: string;
  username: string | null;
  /** Date des statistiques (relevé de Meta), date longue. */
  extractedAt: string;
  /** Date de fabrication du document, date longue. */
  generatedAt: string;
  period: string;
  postsPeriod: string | null;
  kpis: IgStatsKpi[];
  audience: IgStatsAudience[];
  posts: IgStatsPost[];
  /** Nom de fichier proposé (sans .pdf). */
  fileTitle: string;
};

const GENDER: Record<string, string> = { F: "Femmes", M: "Hommes", U: "Non précisé" };

function bars(split: IgSplit | undefined, label: (s: string) => string, n = 5): IgStatsBar[] {
  const rows = (split ?? []).filter((x) => x && typeof x.label === "string" && isNum(x.pct) && x.pct > 0);
  const top = [...rows].sort((a, b) => b.pct - a.pct).slice(0, n);
  const max = Math.max(...top.map((r) => r.pct), 0);
  return top.map((r) => ({ label: label(r.label), pct: r.pct, width: max > 0 ? Math.round((r.pct / max) * 1000) / 10 : 0 }));
}

/** Nom d'un pays (« FR » → « France ») ; le code tel quel si le navigateur ne sait pas. */
export function countryNameFr(code: string): string {
  try {
    return new Intl.DisplayNames(["fr"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function postKindFr(p: FeedPost): string {
  if (p.product === "REELS") return "Reel";
  if (p.type === "CAROUSEL_ALBUM") return "Carrousel";
  if (p.type === "VIDEO") return "Vidéo";
  return "Post";
}

const shortDate = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : DASH;
};

/**
 * Données du document, à partir de la colonne `creators.ig` (écrite par ig-sync).
 * null si le créateur n'a pas de statistiques privées : pas de document de preuve.
 */
export function buildIgStatsDoc(o: {
  name: string;
  ig: IgCreator | null | undefined;
  now?: Date;
  /** Nombre de posts montrés (3 à 6). */
  maxPosts?: number;
  countryName?: (code: string) => string;
}): IgStatsDoc | null {
  const ig = o.ig;
  if (!ig || !hasPrivateStats(ig)) return null;
  const ins = ig.insights!;
  const now = o.now ?? new Date();
  const username = (ig.link?.username || ig.username || "").replace(/^@/, "").trim() || null;
  const extractedIso = ins.at || ig.ok || null;

  const kpis: IgStatsKpi[] = [
    { label: "Abonnés", value: ig.followers ? fmtInt(ig.followers) : DASH },
    { label: "Couverture 28 j", value: fmtInt(ins.reach), note: "comptes uniques touchés" },
    { label: "Vues 28 j", value: fmtInt(ins.views) },
    { label: "Interactions 28 j", value: fmtInt(ins.interactions) },
  ];
  if (isNum(ins.engaged)) kpis.push({ label: "Comptes engagés 28 j", value: fmtInt(ins.engaged) });
  const er = engagement28(ins);
  if (er != null) kpis.push({ label: "Engagement 28 j", value: fmtPct(er), note: "interactions ÷ vues" });
  if (isNum(ins.reelViews) && ins.reelViews > 0) kpis.push({ label: "Vues moyennes par reel", value: fmtInt(ins.reelViews) });
  if (isNum(ins.reelReach) && ins.reelReach > 0) kpis.push({ label: "Couverture moyenne par reel", value: fmtInt(ins.reelReach) });

  const country = o.countryName ?? countryNameFr;
  const audience: IgStatsAudience[] = [
    { title: "Âge", rows: bars(ins.age, (l) => `${l} ans`) },
    { title: "Genre", rows: bars(ins.gender, (l) => GENDER[l] ?? l, 3) },
    { title: "Villes", rows: bars(ins.city, (l) => l.split(",")[0].trim() || l) },
    { title: "Pays", rows: bars(ins.country, (l) => country(l)) },
  ].filter((a) => a.rows.length > 0);

  const feed = readFeed(ig.feed);
  const n = Math.min(6, Math.max(3, o.maxPosts ?? 6));
  const ranked = rankFeed(feed, n, now);
  const posts: IgStatsPost[] = ranked.top.map(({ post: p }) => ({
    id: p.id,
    url: p.url,
    date: shortDate(p.at),
    kind: postKindFr(p),
    thumb: p.thumb || null,
    metrics: [
      { label: "Vues", value: fmtInt(p.views) },
      { label: "Couverture", value: fmtInt(p.reach) },
      { label: "J'aime", value: fmtInt(p.likes) },
      { label: "Commentaires", value: fmtInt(p.comments) },
      { label: "Enregistrements", value: fmtInt(p.saves) },
      { label: "Partages", value: fmtInt(p.shares) },
    ],
  }));
  const dates = feed.map((p) => Date.parse(p.at)).filter(Number.isFinite);
  const postsPeriod = dates.length
    ? `${feed.length} derniers posts, du ${shortDate(new Date(Math.min(...dates)).toISOString())} au ${shortDate(new Date(Math.max(...dates)).toISOString())}`
    : null;

  const extractedAt = fmtLongDate(extractedIso);
  const isoDay = extractedIso && Number.isFinite(Date.parse(extractedIso)) ? new Date(extractedIso).toISOString().slice(0, 10) : null;
  return {
    name: o.name.trim(),
    username,
    extractedAt,
    generatedAt: fmtLongDate(now.toISOString()),
    period: extractedAt === DASH ? "28 derniers jours" : `28 jours jusqu'au ${extractedAt}`,
    postsPeriod,
    kpis,
    audience,
    posts,
    fileTitle: pdfFileTitle("Statistiques Instagram", o.name, isoDay),
  };
}

/** Feuille propre à ce document (mêmes jetons que pdfDoc). Pas de pseudo-élément : htmlPdf ne les rend pas. */
const STATS_CSS = `
.wrap{padding:10mm 11mm}
.kicker{margin:4.5mm 0 1.8mm}
h1{font-size:26pt}
.sub{font-size:11pt;margin-top:1.5mm}
.meta{margin-top:3mm}
.meta .row{padding:.7mm 0}
.meta dd{font-size:10.5pt}
.sec{margin-top:4mm;padding-top:2.6mm}
.kpis{gap:3mm 0}
.kpi .n{font-size:17pt}
.kpi .c{margin-top:1.2mm;font-size:7.2pt}
.kpi .c small{display:block;color:var(--faint);font-size:6.6pt}
.aud{display:grid;grid-template-columns:repeat(4,1fr);gap:0 5mm}
.aud h3{margin:0 0 2mm;font-size:7.6pt;font-weight:600;color:var(--ink)}
.bar{margin:0 0 1.5mm;break-inside:avoid}
.bar .l{display:flex;justify-content:space-between;gap:2mm;font-size:7.6pt;line-height:1.3}
.bar .l span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar .l span:last-child{color:var(--grey);white-space:nowrap}
.bar .t{margin-top:.8mm;height:1.6mm;border-radius:.8mm;background:#efefeb;overflow:hidden}
.bar .f{height:100%;border-radius:.8mm;background:var(--accent)}
.posts{display:grid;grid-template-columns:repeat(6,1fr);gap:3mm}
.post{break-inside:avoid;min-width:0}
.post .ph{height:21mm;border-radius:1.2mm;overflow:hidden;background:#f3f3ef;border:.5pt solid var(--soft);
  display:flex;align-items:center;justify-content:center;font-size:7pt;color:var(--faint)}
.post .ph img{width:100%;height:100%;object-fit:cover;display:block}
.post .hd{margin-top:1.4mm;font-size:7pt;color:var(--grey);line-height:1.3}
.post dl{margin:1mm 0 0;padding:0}
.post dl div{display:flex;justify-content:space-between;gap:1.5mm;font-size:6.8pt;line-height:1.35}
.post dt{margin:0;color:var(--grey)}
.post dd{margin:0;font-variant-numeric:tabular-nums;color:var(--ink)}
.legal{margin-top:3.5mm;font-size:7.6pt;line-height:1.5;color:var(--grey)}
.foot{margin-top:2.5mm;padding-top:2.5mm}
`;

/**
 * HTML du document (pour htmlToPdfAttachment ou printHtml). `thumbSrc` donne l'image de
 * chaque post (de préférence une data URL déjà chargée) ; sans image, la case reste vide
 * avec le format du post, et l'impression ne casse pas.
 */
export function igStatsHtml(doc: IgStatsDoc, thumbSrc: (post: IgStatsPost) => string | null = () => null): string {
  const handle = doc.username ? `@${doc.username}` : "";
  const meta =
    `<dl class="meta">` +
    ([
      ["Période couverte", doc.period],
      doc.postsPeriod ? ["Posts analysés", doc.postsPeriod] : null,
      ["Statistiques extraites le", doc.extractedAt],
    ].filter(Boolean) as [string, string][])
      .map(([l, v]) => `<div class="row"><dt>${esc(l)}</dt><span class="lead"></span><dd>${esc(v)}</dd></div>`)
      .join("") +
    `</dl>`;

  const kpis =
    `<section class="sec"><h2>Chiffres clés</h2><div class="kpis">` +
    doc.kpis
      .map((k) => `<div class="kpi"><span class="n">${esc(k.value)}</span><span class="c">${esc(k.label)}${k.note ? `<small>${esc(k.note)}</small>` : ""}</span></div>`)
      .join("") +
    `</div></section>`;

  const audience = doc.audience.length
    ? `<section class="sec"><h2>Audience des abonnés</h2><div class="aud">` +
      doc.audience
        .map(
          (a) =>
            `<div><h3>${esc(a.title)}</h3>` +
            a.rows
              .map(
                (r) =>
                  `<div class="bar"><div class="l"><span>${esc(r.label)}</span><span>${esc(fmtPct(r.pct))}</span></div>` +
                  `<div class="t"><div class="f" style="width:${r.width}%"></div></div></div>`,
              )
              .join("") +
            `</div>`,
        )
        .join("") +
      `</div></section>`
    : "";

  const posts = doc.posts.length
    ? `<section class="sec"><h2>Meilleurs posts récents</h2><div class="posts">` +
      doc.posts
        .map((p) => {
          const src = thumbSrc(p);
          return (
            `<div class="post"><div class="ph">${src ? `<img src="${esc(src)}" alt="">` : esc(p.kind)}</div>` +
            `<div class="hd">${esc(p.kind)} · ${esc(p.date)}</div><dl>` +
            p.metrics.map((m) => `<div><dt>${esc(m.label)}</dt><dd>${esc(m.value)}</dd></div>`).join("") +
            `</dl></div>`
          );
        })
        .join("") +
      `</div></section>`
    : "";

  return (
    docHead(doc.fileTitle, STATS_CSS) +
    `<body><div class="wrap">` +
    docMast(["<b>Statistiques Instagram</b>", esc(doc.generatedAt)]) +
    `<p class="kicker">Statistiques Instagram</p>` +
    `<h1>${docTitle(doc.name, handle || undefined)}</h1>` +
    `<p class="sub">Statistiques privées du compte, données par Meta</p>` +
    meta +
    kpis +
    audience +
    posts +
    `<p class="legal">Données Instagram obtenues via l'API officielle de Meta avec l'accord du créateur, extraites le ${esc(doc.extractedAt)}.</p>` +
    docFoot() +
    `</div></body></html>`
  );
}
