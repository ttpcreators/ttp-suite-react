import { EmptyState } from "@/components/ui/empty-state";
import { telechargerFichier } from "@/lib/fichierNavigateur";
import { useStickyState } from "@/lib/useStickyState";
import { useEffect, useRef, useState } from "react";
import { RetourFiche } from "@/components/mobile/retour-fiche";
import { SwipeRow } from "@/components/mobile/swipe-row";
import { ActionsFiche } from "@/components/ui/actions-fiche";
import { CarteTotal } from "@/components/ui/carte-total";
import { GroupeChiffres, LigneChiffre } from "@/components/ui/lignes-chiffres";
import { LogoMarque } from "@/components/ui/logo-marque";
import { glisser } from "@/lib/glisser";
import { useIsPhone } from "@/lib/iosUi";
import { useEdgeSwipeBack } from "@/lib/useEdgeSwipeBack";
import { copierLienEnvoi, envoisPrets, noterEnvois, preparerEnvoi } from "@/lib/envoisDb";
import type { Envoi } from "@/lib/envois";
import { lienEnvoi } from "../../supabase/functions/_shared/envoi.ts";
import { Copy, CheckCircle2, ChevronLeft, Pencil, Share2, Download, LayoutGrid, List, Table2, Trash2, Send, Eye, X, FileText, Activity } from "@/components/icons";
import {
  useAppState,
  updateAppStateKey,
  getAppState,
  formatEuro,
  type AppState,
} from "@/lib/appState";
import { parseAmount, parseAmountStrict } from "@/lib/money";
import { invoiceHT, type InvoiceDetailLike } from "@/lib/invoice";
import { supabase } from "@/lib/supabase";
import { AnimatedBadge } from "@/components/ui/be-ui-animated-badge";
import { toast } from "@/components/ui/toast";
import { notifyCreator } from "@/lib/push";
import { AddButton, InlineForm, TextField, TextAreaField } from "@/components/ui/form";
import { ActionMenu } from "@/components/ui/action-menu";
import { StatsBento } from "@/components/ui/stats-bento";
import { useCreators } from "@/lib/useCreators";
import { cn, titleCase } from "@/lib/utils";
import { DebriefCalculator, ShotStrip, useShotUrls, resolveShots, type CalcState } from "@/views/DebriefCalculator";
import { aideImpression, printHtml } from "@/lib/printPdf";
import { bilanPdf, type BilanAPresenter } from "@/lib/bilanPdf";
import { PHOTO_BRIEF } from "@/lib/briefCreateurPdf";
import { photoDocument } from "@/lib/photoDocument";
import { totalsOf as engTotals, parseNum as engParse, fmtCompact, fmtPct, allHaveReach, singlePlatform } from "@/lib/engagement";
import { campaignCosts } from "@/lib/pricing";
import { PageHeaderRow } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/animated-tabs";
import { Overlay } from "@/components/mobile/ios-sheet";
import { useIntent } from "@/lib/openIntent";
import { buildRecap, collabStats, publicationDate, readyForRecap, type CollabForRecap, type StepRow } from "@/lib/campaignRecap";
import { buildQueue, figuresOf, igWithoutViews, liveUrls, mergeStats, missingOf, refreshKpis, isUgc, type Missing } from "@/lib/debriefLive";
import type { CollabPost } from "@/lib/collabPosts";
import { loadCollabPosts } from "@/lib/collabPostsDb";
import { dbUpdate } from "@/lib/db";
import { EMPTY, fmtDay, todayISO } from "@/lib/dates";
import { keyboardProps } from "@/lib/inputKeyboard";
import { CreatorPickerField } from "@/components/ui/creator-picker";
import { LoadingBar, LoadingRows } from "@/components/ui/loading";
import { TitreChamp } from "@/components/ui/titre-champ";
import { TexteRepliable } from "@/components/ui/texte-repliable";

/** Une petite statistique de campagne (label / valeur). */
type Kpi = { l: string; v: string };
/** Nombre de contenus derrière les chiffres du calculateur (0 = inconnu, bilan saisi à la main). */
function contentCount(calc: CalcState | undefined): number {
  if (!calc) return 0;
  return calc.mode === "global" ? Math.max(calc.stats.length ? 1 : 0, Math.round(engParse(calc.postsCount))) : calc.stats.length;
}
/** Libellé affiché d'un indicateur : « Reach » (gardé tel quel dans les données) s'affiche
 *  « Couverture », ou « Couverture cumulée » quand elle additionne plusieurs contenus
 *  (une même personne y compte plusieurs fois). */
const kpiLabel = (l: string, d?: { calc?: CalcState }) => (l === "Reach" ? (contentCount(d?.calc) > 1 ? "Couverture cumulée" : "Couverture") : l);
/** « CA généré / budget » (ex-« ROI ») : c'est un ratio CA ÷ budget (ROAS), pas un retour
 *  sur investissement. Champ `roi` gardé dans les données, seul le libellé change. */
const roasText = (roi: string) => (roi && roi !== "—" ? `${roi} le budget` : "—");
/** Montant d'un bilan pour les totaux : ambigu ou illisible → 0 (ignoré), jamais un nombre faux. */
const amountOf = (s: string) => parseAmountStrict(s) ?? 0;

/** État vierge du calculateur d'engagement. */
const CALC_EMPTY: CalcState = { mode: "global", stats: [], followers: "", postsCount: "", basis: "reach", shots: [] };

/** Un blob legacy/partiel ne contient pas `calc` → forme garantie ici. */
function normCalc(c: Partial<CalcState> | undefined): CalcState {
  return {
    mode: c?.mode === "detail" ? "detail" : "global",
    stats: Array.isArray(c?.stats) ? c.stats : [],
    followers: c?.followers ?? "",
    postsCount: c?.postsCount ?? "",
    basis: c?.basis === "followers" ? "followers" : "reach",
    shots: Array.isArray(c?.shots) ? c.shots : [],
  };
}

/** Un debrief de campagne : bilan marque × créateur avec CA généré / budget et points forts. */
type Debrief = {
  brand: string;
  creator: string;
  period: string;
  deliverables: string;
  budget: string;
  revenue: string;
  roi: string;
  tone: string;
  summary: string;
  kpis: Kpi[];
  highlights: string[];
  /** Saisie du calculateur d'engagement + captures jointes (optionnel : blobs legacy). */
  calc?: CalcState;
  /** Proposition de renouvellement adressée à la marque (fin du bilan). */
  renewal?: string;
  /** Collab d'origine (bilan préparé automatiquement à J+7). */
  collabId?: string;
  /** Dernier relevé des synchros repris dans ce bilan (ISO). */
  liveAt?: string;
};

/** Un montant vraiment saisi : « — » ne part jamais à la marque. */
const connu = (x: string | undefined) => !!x?.trim() && x.trim() !== "—";

/** Formate un debrief en texte lisible (partage / téléchargement). */
function debriefToText(d: Debrief): string {
  const lines: string[] = [];
  lines.push(`${d.brand} × ${titleCase(d.creator)}`);
  if (d.period && d.period !== "—") lines.push(d.period);
  lines.push("");
  const argent = [connu(d.budget) ? `Budget HT : ${d.budget}` : "", connu(d.revenue) ? `CA généré : ${d.revenue}` : ""].filter(Boolean).join("  →  ");
  if (argent) lines.push(`${argent}${d.roi && d.roi !== "—" ? `   (CA généré / budget : ${roasText(d.roi)})` : ""}`);
  if (d.summary && d.summary !== "—") {
    lines.push("");
    lines.push(d.summary);
  }
  if (d.highlights.length > 0) {
    lines.push("");
    lines.push("Points forts :");
    d.highlights.forEach((h) => lines.push(`  ✓ ${h}`));
  }
  if (d.kpis.length > 0) {
    lines.push("");
    lines.push("Indicateurs :");
    d.kpis.forEach((k) => lines.push(`  • ${kpiLabel(k.l, d)} : ${k.v}`));
  }
  if (d.renewal?.trim()) {
    lines.push("");
    lines.push("Et ensuite ?");
    lines.push(d.renewal.trim());
  }
  lines.push("");
  lines.push("TTP Suite · Trust the Process");
  return lines.join("\n");
}

function safeName(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "debrief";
}

function escHtml(s: string): string {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}

/** Signature stable d'un debrief (pour fusionner sans index, le tableau étant partagé). */
function debriefSig(d: Debrief): string {
  return JSON.stringify([d.brand, d.creator, d.period, d.budget, d.revenue, d.summary, d.deliverables, d.kpis, d.highlights]);
}

/**
 * Bilan de campagne en HTML « pro » (aperçu, email, impression PDF).
 * `shotUrls` = URL signées déjà résolues (chemin → URL) ; sans elles, l'annexe captures
 * est simplement omise plutôt que d'afficher des images cassées.
 */
function debriefHTML(d: Debrief, shotUrls: Record<string, string> = {}, lien = ""): string {
  const burgundy = "#3d0000";
  const kpis = d.kpis.filter((k) => k.v && k.v !== "—");
  const cell = (k: Kpi) =>
    `<td width="50%" style="padding:6px;vertical-align:top"><div style="border:1px solid #ececec;border-radius:12px;padding:12px 14px">` +
    `<div style="font-size:10px;letter-spacing:.5px;text-transform:uppercase;color:#8a8a8a">${escHtml(kpiLabel(k.l, d))}</div>` +
    `<div style="font-size:20px;font-weight:800;color:#111;margin-top:2px">${escHtml(k.v)}</div></div></td>`;
  let kpiRows = "";
  for (let i = 0; i < kpis.length; i += 2) {
    kpiRows += `<tr>${cell(kpis[i])}${kpis[i + 1] ? cell(kpis[i + 1]) : '<td width="50%"></td>'}</tr>`;
  }
  const highlights = d.highlights
    .filter(Boolean)
    .map((h) => `<div style="margin:5px 0;font-size:14px;color:#222"><span style="color:#16a34a;font-weight:700">✓</span>&nbsp; ${escHtml(h)}</div>`)
    .join("");
  const shots = (d.calc?.shots ?? []).map((s) => shotUrls[s.path]).filter(Boolean);
  const shotsBlock = shots.length
    ? `<div style="margin-top:20px;border-top:1px solid #ececec;padding-top:14px">` +
      `<div style="font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#8a8a8a;margin-bottom:8px">Annexe : captures des statistiques</div>` +
      `<table style="border-collapse:collapse"><tr>` +
      shots
        .map((u) => `<td style="padding:4px;vertical-align:top"><img src="${escHtml(u)}" alt="" style="width:120px;border:1px solid #ececec;border-radius:8px;display:block"></td>`)
        .join("") +
      `</tr></table></div>`
    : "";
  return (
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>` +
    `<body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#111">` +
    `<div style="max-width:640px;margin:0 auto;padding:24px">` +
    `<div style="background:#fff;border-radius:18px;overflow:hidden;border:1px solid #ececec">` +
    `<div style="background:${burgundy};color:#fff;padding:22px 26px">` +
    `<div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;opacity:.85">TTP Creators · Bilan de campagne</div>` +
    `<div style="font-size:24px;font-weight:800;margin-top:6px">${escHtml(d.brand)}${d.creator ? ` × ${escHtml(titleCase(d.creator))}` : ""}</div>` +
    (d.period && d.period !== "—" ? `<div style="opacity:.85;margin-top:2px">${escHtml(d.period)}</div>` : "") +
    `</div><div style="padding:24px 26px">` +
    `<table style="width:100%"><tr>` +
    `<td style="font-size:15px;color:#333">${[connu(d.budget) ? `Budget HT <b>${escHtml(d.budget)}</b>` : "", connu(d.revenue) ? `CA généré <b style="color:#16a34a">${escHtml(d.revenue)}</b>` : ""].filter(Boolean).join(" &nbsp;→&nbsp; ")}</td>` +
    (d.roi && d.roi !== "—" ? `<td align="right"><span style="background:#dcfce7;color:#15803d;font-weight:800;border-radius:999px;padding:6px 14px;font-size:14px">CA généré : ${escHtml(roasText(d.roi))}</span></td>` : "") +
    `</tr></table>` +
    (d.deliverables && d.deliverables !== "—" ? `<div style="margin-top:10px;font-size:13px;color:#666">Livrables : ${escHtml(d.deliverables)}</div>` : "") +
    (d.summary && d.summary !== "—" ? `<p style="margin:16px 0;font-size:14px;line-height:1.6;color:#222">${escHtml(d.summary)}</p>` : "") +
    (kpis.length ? `<table style="width:100%;border-collapse:collapse;margin:8px 0">${kpiRows}</table>` : "") +
    (highlights ? `<div style="margin-top:16px"><div style="font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#8a8a8a;margin-bottom:6px">Points forts</div>${highlights}</div>` : "") +
    (d.renewal?.trim() ? `<div style="margin-top:18px;border-radius:12px;background:#f7f3ee;padding:14px 16px"><div style="font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:${burgundy};margin-bottom:6px;font-weight:700">Et ensuite ?</div><div style="font-size:14px;line-height:1.6;color:#222">${escHtml(d.renewal.trim())}</div></div>` : "") +
    (lien ? `<div style="margin-top:22px;text-align:center"><a href="${escHtml(lien)}" style="display:inline-block;background:${burgundy};color:#fff;text-decoration:none;font-weight:700;font-size:14px;border-radius:999px;padding:12px 24px">Ouvrir le bilan en PDF</a></div>` : "") +
    shotsBlock +
    `</div>` +
    `<div style="border-top:1px solid #ececec;padding:16px 26px;font-size:12px;color:#8a8a8a">TTP Creators · Trust the Process · partnerships@ttpcreators.pro · ttpcreators.pro</div>` +
    `</div></div></body></html>`
  );
}

/** Le bilan prêt pour son PDF (`src/lib/bilanPdf.ts`). SÉPARÉ de `debriefHTML`, le corps du mail : ne pas fusionner les deux. */
function bilanAPresenter(d: Debrief): BilanAPresenter {
  const stats = d.calc?.stats ?? [];
  const tot = engTotals(d.calc?.mode === "global" ? stats.slice(0, 1) : stats);
  return {
    ...d,
    creator: d.creator ? titleCase(d.creator) : "",
    contenus: d.calc?.mode === "detail" ? stats : [],
    vues: tot.views,
    interactions: tot.interactions,
    nombre: contentCount(d.calc),
  };
}

type DebriefView = "cards" | "list" | "table";

/** Garantit que kpis/highlights/calc ont la bonne forme (blob partiel/legacy toléré). */
function normDebrief(d: Debrief): Debrief {
  return {
    ...d,
    kpis: Array.isArray(d.kpis) ? d.kpis : [],
    highlights: Array.isArray(d.highlights) ? d.highlights : [],
    calc: d.calc ? normCalc(d.calc) : undefined,
  };
}

export function Debrief() {
  const { data, loading, error } = useAppState<Debrief[]>(
    // Normalise kpis/highlights en tableaux : un blob partiel/legacy sans l'un des
    // deux ferait planter le rendu (.length/.map). Garde-fou de forme à la source.
    // On garde la sémantique « null = pas encore chargé » (cf. `data === null` plus bas).
    (s: AppState) => {
      const raw = s["debriefData"] as Debrief[] | undefined;
      return (raw ? raw.map(normDebrief) : null) as Debrief[];
    }
  );
  const creators = useCreators();

  // Copie locale (après une écriture) ; remise à zéro dès que les données live changent.
  const [local, setLocal] = useState<Debrief[] | null>(null);
  useEffect(() => {
    setLocal(null);
  }, [data]);
  // Blob vide : état vide (plus de debrief de démo affiché ni compté comme réel).
  const list: Debrief[] = local ?? data ?? [];

  // Rappel : briefs (campagnes) TERMINÉS ou échus, pas encore débriefés → à débriefer.
  const [briefRows, setBriefRows] = useState<{ id: string; brand: string; creator: string | null; status: string; due: string | null; collab_id: string | null }[]>([]);
  useEffect(() => {
    supabase.from("briefs").select("id, brand, creator, status, due, collab_id").then(({ data: b }) => setBriefRows((b as typeof briefRows) ?? []));
  }, []);
  // Marque seule : « Kosbiotic × Léna » → « kosbiotic ». Le « x » ne coupe que s'il est entouré
  // d'espaces (sinon « Luxe » ou « Fixit » étaient tronqués). Casse et accents ignorés.
  const fold = (s: string | null) => (s || "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").trim();
  const brandKey = (s: string | null) => fold((s || "").split(/\s[×x·]\s|×|·/)[0]);
  const duePast = (due: string | null) => {
    const t = (due || "").trim();
    let iso = "";
    if (/^\d{4}-\d{2}-\d{2}/.test(t)) iso = t.slice(0, 10);
    else { const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(t); if (m) iso = `${m[3]}-${m[2]}-${m[1]}`; }
    return iso ? iso < todayISO() : false; // date LOCALE (pas d'UTC : décalage en soirée)
  };
  const briefDone = (b: { status: string; due: string | null }) =>
    (b.status || "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").includes("termin") || duePast(b.due);
  // Un bilan couvre une campagne marque × créateur : le bilan Kosbiotic × Léna ne doit pas
  // cacher la campagne Kosbiotic × Ana. Bilan ou brief sans créateur : la marque seule suffit.
  const debriefedPairs = new Set(list.filter((d) => d.creator).map((d) => `${brandKey(d.brand)}|${fold(d.creator)}`));
  const debriefedBrands = new Set(list.filter((d) => !d.creator).map((d) => brandKey(d.brand)).filter(Boolean));
  const isDebriefed = (b: { brand: string; creator: string | null }) => {
    const k = brandKey(b.brand);
    if (debriefedBrands.has(k)) return true;
    if (!b.creator) return list.some((d) => brandKey(d.brand) === k);
    return debriefedPairs.has(`${k}|${fold(b.creator)}`);
  };
  const needsDebrief = briefRows.filter((b) => b.brand && briefDone(b) && !isDebriefed(b));


  const telephone = useIsPhone();
  const [view, setView] = useStickyState<DebriefView>("debrief:vue", ["cards", "list", "table"], "cards");
  const [viewD, setViewD] = useState<Debrief | null>(null); // fiche détail (clic sur une ligne)
  const [formOpen, setFormOpen] = useState(false);
  // Bilan en cours d'édition, mémorisé tel qu'ouvert (pas son index : la liste peut se
  // recharger pendant l'édition). Retrouvé par signature dans la liste fraîche à l'enregistrement.
  const [editing, setEditing] = useState<Debrief | null>(null);
  const [brand, setBrand] = useState("");
  const [creator, setCreator] = useState("");
  const [period, setPeriod] = useState("");
  const [budget, setBudget] = useState("");
  const [revenue, setRevenue] = useState("");
  const [summary, setSummary] = useState("");
  const [deliverables, setDeliverables] = useState("");
  const [reach, setReach] = useState("");
  const [engagement, setEngagement] = useState("");
  const [clics, setClics] = useState("");
  const [ventes, setVentes] = useState("");
  const [highlightsText, setHighlightsText] = useState("");
  const [calc, setCalc] = useState<CalcState>(CALC_EMPTY);
  const [renewal, setRenewal] = useState("");
  const [fromCollab, setFromCollab] = useState<string | null>(null); // bilan préparé depuis une collab

  // Bilans automatiques : collabs publiées depuis 7 jours, pas encore débriefées.
  const [recapCollabs, setRecapCollabs] = useState<(CollabForRecap & { pub: string | null })[]>([]);
  useEffect(() => {
    void (async () => {
      const { data: cols } = await supabase.from("collabs").select("id, brand, creator, deliverables, cachet, step, status, created_at, ig, tt, yt")
        .in("step", [6, 7]).neq("status", "archivee").limit(200);
      const list = (cols as (CollabForRecap & { status: string })[] | null) ?? [];
      if (!list.length) return setRecapCollabs([]);
      const { data: st } = await supabase.from("collab_steps").select("collab_id, step, reached_at").in("collab_id", list.map((c) => c.id)).gte("step", 6);
      const steps = (st as StepRow[] | null) ?? [];
      setRecapCollabs(list.map((c) => ({ ...c, pub: publicationDate(c, steps) })).filter((c) => readyForRecap(c.pub)));
    })();
  }, []);
  // « Préparer le bilan » depuis la fiche collab (étape 11) : bilan prérempli, même s'il
  // n'est pas encore dans la liste des bilans prêts (publication de moins de 7 jours…).
  useIntent("collab:recap", (id) => {
    if (!id) return;
    void (async () => {
      const { data: c } = await supabase.from("collabs").select("id, brand, creator, deliverables, cachet, step, created_at, ig, tt, yt").eq("id", id).maybeSingle();
      if (!c) return toast("Collab introuvable");
      const { data: st } = await supabase.from("collab_steps").select("collab_id, step, reached_at").eq("collab_id", id).gte("step", 6);
      const col = c as CollabForRecap;
      void prepareFromCollab({ ...col, pub: publicationDate(col, (st as StepRow[] | null) ?? []) });
    })();
  });
  // Partage à la marque (email)
  const [shareD, setShareD] = useState<Debrief | null>(null);
  const [shareTo, setShareTo] = useState("");
  const [shareSubject, setShareSubject] = useState("");
  const [shareVia, setShareVia] = useState<"gmail" | "resend">("gmail");
  const [shareLien, setShareLien] = useState<Envoi | null>(null);
  const partage = useRef(0);
  const [shareSending, setShareSending] = useState(false);
  // Captures du debrief en cours de partage : résolues ici pour que l'aperçu ET l'email
  // partent avec les mêmes URL signées (7 j de validité côté marque).
  const shareShotUrls = useShotUrls(shareD?.calc?.shots);
  const lienBilan = shareLien ? lienEnvoi(shareLien, shareLien.jeton) : "";


  // ── Chiffres à jour tout seuls ──────────────────────────────────────────────
  // Chaque bilan relié à une collab (ou dont la marque et le créateur désignent une seule
  // collab) reprend les derniers chiffres des synchros Instagram / TikTok / YouTube et ceux
  // envoyés par le créateur, et son budget HT vient des factures payées de la collab.
  type LiveCollab = CollabForRecap & { syncedAt?: string };
  const [liveCollabs, setLiveCollabs] = useState<Record<string, LiveCollab>>({});
  const [paidHT, setPaidHT] = useState<Record<string, number>>({});
  const [autoLink, setAutoLink] = useState<Record<string, string>>({});
  const listKey = list.map((d) => `${d.collabId ?? ""}|${brandKey(d.brand)}|${fold(d.creator)}`).join(";");
  useEffect(() => {
    if (!list.length) return;
    let alive = true;
    void (async () => {
      // Bilans sans collab : la collab du même duo marque × créateur, si elle est seule.
      const links: Record<string, string> = {};
      const unlinked = list.filter((d) => !d.collabId && d.brand && d.creator);
      if (unlinked.length) {
        const { data: all } = await supabase.from("collabs").select("id, brand, creator").neq("status", "archivee").limit(1000);
        const rows = (all as { id: string; brand: string; creator: string | null }[] | null) ?? [];
        for (const d of unlinked) {
          const hits = rows.filter((c) => brandKey(c.brand) === brandKey(d.brand) && fold(c.creator) === fold(d.creator));
          if (hits.length === 1) links[debriefSig(d)] = hits[0].id;
        }
      }
      const ids = [...new Set([...list.map((d) => d.collabId).filter((x): x is string => !!x), ...Object.values(links)])];
      if (!ids.length) return alive && setAutoLink(links);
      const [cols, posts, inv, st] = await Promise.all([
        supabase.from("collabs").select("id, brand, creator, deliverables, cachet, step, created_at, ig, tt, yt").in("id", ids),
        supabase.from("collab_posts").select("id, collab_id, url, platform, created_at, views, likes, comments, shares, saves").in("collab_id", ids),
        supabase.from("invoices").select("id, amount, collab_id").in("collab_id", ids).eq("status", "payee"),
        getAppState().catch(() => ({}) as AppState),
      ]);
      if (!alive) return;
      // Table collab_posts absente (avant son SQL) : erreur ignorée, on fait sans.
      const manual = ((posts.error ? [] : posts.data) as (CollabPost & { collab_id: string })[] | null) ?? [];
      const byId: Record<string, LiveCollab> = {};
      for (const c of (cols.data as LiveCollab[] | null) ?? []) {
        // Relevé réussi seulement (une synchro en échec garde sa raison dans `why`).
        const okAt = (b: unknown) => {
          const x = b as { at?: string; ok?: string; why?: string | null } | null;
          return x ? x.ok ?? (x.why ? undefined : x.at) : undefined;
        };
        const at = [okAt(c.ig), okAt(c.tt), okAt(c.yt)].filter((x): x is string => !!x).sort().pop();
        byId[c.id] = { ...c, manual: manual.filter((p) => p.collab_id === c.id), syncedAt: at };
      }
      const det = (st.invoiceDetails as Record<string, InvoiceDetailLike>) ?? {};
      const paid: Record<string, number> = {};
      for (const iv of (inv.data as { id: string; amount: string; collab_id: string }[] | null) ?? []) paid[iv.collab_id] = (paid[iv.collab_id] ?? 0) + invoiceHT(parseAmount(iv.amount), det[iv.id]);
      setAutoLink(links);
      setLiveCollabs(byId);
      setPaidHT(paid);
    })().catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey]);

  /** Le bilan avec les derniers chiffres de sa collab (le même objet s'il n'a pas de collab). */
  function refreshed(d: Debrief): Debrief {
    const cid = d.collabId ?? autoLink[debriefSig(d)];
    const c = cid ? liveCollabs[cid] : undefined;
    if (!cid || !c) return d;
    const calc0 = normCalc(d.calc);
    // Saisie « globale » (un total pour tous les posts) : on n'y mélange pas les posts un par un.
    const canMerge = calc0.mode === "detail" || calc0.stats.length === 0;
    const stats = canMerge ? mergeStats(calc0.stats, collabStats(c).stats, liveUrls(c)) : calc0.stats;
    const budN = parseAmountStrict(d.budget);
    const budget = budN && budN > 0 ? d.budget : paidHT[cid] > 0 ? formatEuro(paidHT[cid]) : (parseAmountStrict(c.cachet) ?? 0) > 0 ? formatEuro(parseAmountStrict(c.cachet)!) : d.budget;
    const b2 = parseAmountStrict(budget);
    const revN = parseAmountStrict(d.revenue);
    const roi = b2 && b2 > 0 && revN && revN > 0 ? (revN / b2).toFixed(1).replace(".", ",") + "×" : d.roi;
    return {
      ...d,
      collabId: cid,
      budget,
      roi,
      calc: canMerge ? { ...calc0, mode: stats.length ? "detail" : calc0.mode, stats } : calc0,
      kpis: canMerge ? refreshKpis(d.kpis, stats, budget) : d.kpis,
      liveAt: c.syncedAt ?? d.liveAt,
    };
  }
  const liveKey = (d: Debrief) => JSON.stringify([d.collabId, d.budget, d.roi, d.kpis, d.calc?.stats]);
  const shownPairs = list.map((d) => [refreshed(d), d] as const);
  const shown = shownPairs.map(([n]) => n);
  /** Bilan enregistré derrière un bilan affiché (pour modifier ou supprimer le bon). */
  const origOf = new Map<Debrief, Debrief>(shownPairs.map(([n, o]) => [n, o]));
  // Les nouveaux chiffres sont enregistrés (une fois) : Alfred, le PDF et l'envoi à la marque
  // partent des mêmes chiffres que l'écran.
  const changed = shownPairs.filter(([n, o]) => liveKey(n) !== liveKey(o));
  const changedKey = changed.map(([n]) => liveKey(n)).join("|");
  useEffect(() => {
    // Pas pendant une saisie : le bilan ouvert doit rester retrouvable à l'enregistrement.
    if (!changed.length || formOpen) return;
    const bySig = new Map(changed.map(([n, o]) => [debriefSig(o), n]));
    void updateAppStateKey<Debrief[]>("debriefData", (cur) => {
      const fresh = ((cur as Debrief[] | undefined) ?? []).map(normDebrief);
      let hit = false;
      const next = fresh.map((d) => {
        const n = bySig.get(debriefSig(d));
        if (n) hit = true;
        return n ?? d;
      });
      return hit ? next : undefined;
    })
      .then((r) => r.etat === "ok" && setLocal(r.valeur))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changedKey, formOpen]);

  function resetForm() {
    setBrand("");
    setCreator("");
    setPeriod("");
    setBudget("");
    setRevenue("");
    setSummary("");
    setDeliverables("");
    setReach("");
    setEngagement("");
    setClics("");
    setVentes("");
    setHighlightsText("");
    setCalc(CALC_EMPTY);
    setRenewal("");
    setFromCollab(null);
    setEditing(null);
  }
  const kpiVal = (d: Debrief, label: string) => d.kpis.find((k) => k.l.toLowerCase().startsWith(label.toLowerCase().slice(0, 5)))?.v ?? "";

  function openCreate() {
    resetForm();
    setFormOpen(true);
  }

  // La collab la plus récente pour cette marque × ce créateur (bilan prérempli avec ses
  // posts Instagram, son budget payé et ses livrables). null si aucune.
  async function findCollab(b: string, cr: string): Promise<(CollabForRecap & { pub: string | null }) | null> {
    const esc = (x: string) => x.trim().replace(/[\\%_]/g, (m) => `\\${m}`);
    if (b.trim().length < 2 || !cr.trim()) return null;
    const { data } = await supabase.from("collabs").select("id, brand, creator, deliverables, cachet, step, created_at, ig, tt, yt")
      .ilike("brand", esc(b)).ilike("creator", esc(cr)).neq("status", "archivee").order("created_at", { ascending: false }).limit(1);
    const col = ((data as CollabForRecap[] | null) ?? [])[0];
    if (!col) return null;
    const { data: st } = await supabase.from("collab_steps").select("collab_id, step, reached_at").eq("collab_id", col.id).gte("step", 6);
    return { ...col, pub: publicationDate(col, (st as StepRow[] | null) ?? []) };
  }

  // Crée un débrief à partir d'un brief (marque + créateur) : prérempli avec la collab
  // correspondante quand elle existe (audit du 22/11/2026 : « préremplir au maximum »).
  async function createFromBrief(b: { brand: string; creator: string | null }) {
    resetForm();
    setBrand(b.brand || "");
    setCreator(b.creator || "");
    setFormOpen(true);
    const col = await findCollab(b.brand || "", b.creator || "").catch(() => null);
    if (col) void prepareFromCollab(col);
  }

  // Nouveau bilan tapé à la main : dès que la marque et le créateur correspondent à une
  // collab, on propose de tout remplir avec elle (posts Instagram, budget, livrables).
  const [collabMatch, setCollabMatch] = useState<(CollabForRecap & { pub: string | null }) | null>(null);
  useEffect(() => {
    if (!formOpen || editing || fromCollab) return setCollabMatch(null);
    let alive = true;
    const t = window.setTimeout(() => {
      void findCollab(brand, creator).then((c) => alive && setCollabMatch(c)).catch(() => {});
    }, 500);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formOpen, editing, fromCollab, brand, creator]);

  function startEdit(d: Debrief) {
    // Formulaire rempli avec les chiffres à jour ; l'enregistrement retrouve le bilan d'origine.
    setEditing(origOf.get(d) ?? d);
    setBrand(d.brand === "—" ? "" : d.brand);
    setCreator(d.creator);
    setPeriod(d.period === "—" ? "" : d.period);
    setBudget(d.budget === "—" ? "" : d.budget);
    setRevenue(d.revenue === "—" ? "" : d.revenue);
    setSummary(d.summary === "—" ? "" : d.summary);
    setDeliverables(d.deliverables === "—" ? "" : d.deliverables);
    setReach(kpiVal(d, "Reach"));
    setEngagement(kpiVal(d, "Engagement"));
    setClics(kpiVal(d, "Clics"));
    setVentes(kpiVal(d, "Ventes"));
    setHighlightsText(d.highlights.join("\n"));
    setCalc(normCalc(d.calc));
    setRenewal(d.renewal ?? "");
    setFromCollab(d.collabId ?? null);
    setFormOpen(true);
  }

  // Bilan pré-rempli à partir des chiffres d'une collab publiée depuis 7 jours.
  async function prepareFromCollab(c: CollabForRecap & { pub: string | null }) {
    resetForm();
    const cr = creators.find((x) => x.name.toLowerCase() === (c.creator ?? "").toLowerCase());
    // Abonnés PAR réseau : un taux sur les abonnés n'a de sens qu'avec ceux du réseau des
    // contenus (les abonnés Instagram ne valent pas pour une vidéo TikTok).
    const followersBy: { instagram?: number; tiktok?: number; youtube?: number } = {};
    if (cr) {
      const { data } = await supabase.from("creators").select("ig, tt, yt").eq("id", cr.id).maybeSingle();
      const row = data as { ig?: { followers?: number | null } | null; tt?: { followers?: number | null } | null; yt?: { subscribers?: number | null } | null } | null;
      followersBy.instagram = row?.ig?.followers || 0;
      followersBy.tiktok = row?.tt?.followers || 0;
      followersBy.youtube = row?.yt?.subscribers || 0;
    }
    // Chiffres envoyés par le créateur depuis son espace (table collab_posts ; vide avant le SQL).
    const manual = c.manual ?? (await loadCollabPosts({ collabId: c.id }).catch(() => null))?.posts ?? [];
    const r = buildRecap({ ...c, manual }, c.pub, followersBy);
    setBrand(c.brand);
    setCreator(cr?.name ?? c.creator ?? "");
    setPeriod(r.period);
    // Budget = ce que la marque a payé (factures payées de la collab, HT), sinon le cachet
    // (audit du 2 nov., n° 43). Montant des factures en euros, même calcul que Facturation.
    const paid = await supabase.from("invoices").select("id, amount").eq("collab_id", c.id).eq("status", "payee");
    const st = await getAppState().catch(() => ({}) as AppState);
    const det = (st.invoiceDetails as Record<string, InvoiceDetailLike>) ?? {};
    const paidHT = ((paid.data as { id: string; amount: string }[] | null) ?? []).reduce((a, iv) => a + invoiceHT(parseAmount(iv.amount), det[iv.id]), 0);
    setBudget(paidHT > 0 ? formatEuro(paidHT) : r.budget);
    setDeliverables(r.deliverables);
    setSummary(r.summary);
    setReach(r.reach);
    setEngagement(r.engagement);
    setHighlightsText(r.highlights.join("\n"));
    setRenewal(r.renewal);
    setCalc({ ...CALC_EMPTY, mode: "detail", stats: r.stats, followers: r.followers ? String(r.followers) : "", basis: r.basis });
    setFromCollab(c.id);
    setFormOpen(true);
    toast("Bilan prêt : relis, ajoute le CA, enregistre");
  }

  async function save() {
    const b = brand.trim();
    if (!b) {
      toast("Indique la marque / campagne");
      return;
    }
    // Montant ambigu (« 800 € x 2 ») : gardé tel que saisi, mais AUCUN calcul (ratio, coûts).
    const budN = parseAmountStrict(budget);
    const revN = parseAmountStrict(revenue);
    if ((budget.trim() && budN === null) || (revenue.trim() && revN === null)) {
      toast("Écris un seul montant pour avoir le calcul");
    }
    // CA généré par la marque inconnu ou nul : pas de ratio (« 0,0× le budget » laissait croire à un échec).
    const roi = budN && budN > 0 && revN !== null && revN > 0 ? (revN / budN).toFixed(1).replace(".", ",") + "×" : "—";
    // Coûts réels de la campagne (budget ÷ chiffres du calculateur) : ce que la marque compare.
    const calcStats = calc.mode === "global" ? calc.stats.slice(0, 1) : calc.stats;
    const tot = engTotals(calcStats, engParse(calc.followers), calc.mode === "global" ? engParse(calc.postsCount) : undefined);
    // Coût pour 1000 vues / personnes touchées seulement si CHAQUE contenu a ses vues / sa couverture.
    const costs = campaignCosts(budN, tot, calcStats);
    const eur = (n: number | null, dec = false) => (n == null ? "" : dec ? `${n.toFixed(2).replace(".", ",")} €` : formatEuro(Math.round(n)));
    const kpis: Kpi[] = [
      { l: "Reach", v: reach.trim() },
      { l: "Engagement", v: engagement.trim() },
      { l: "Clics", v: clics.trim() },
      { l: "Ventes attribuées", v: ventes.trim() },
      { l: "Coût pour 1000 vues (CPM)", v: eur(costs.cpm, true) },
      // Couverture de plusieurs contenus additionnée : une personne peut compter plusieurs fois.
      { l: tot.posts > 1 ? "Coût pour 1000 de couverture cumulée" : "Coût pour 1000 personnes touchées", v: eur(costs.cpmReach, true) },
      { l: "Coût par interaction", v: eur(costs.cpe, true) },
    ].filter((k) => k.v);
    const highlights = highlightsText.split("\n").map((h) => h.trim()).filter(Boolean);
    const deliv = deliverables.trim() || "—";
    const original = editing;
    const wasEdit = !!original;
    const built: Debrief = {
      ...(original ?? { tone: "cyan" }),
      brand: b,
      creator: creator.trim(),
      period: period.trim() || "—",
      deliverables: deliv,
      budget: budN ? formatEuro(budN) : budN === null && budget.trim() ? budget.trim() : "—",
      revenue: revN ? formatEuro(revN) : revN === null && revenue.trim() ? revenue.trim() : "—",
      roi,
      tone: original?.tone ?? "cyan",
      summary: summary.trim() || "—",
      kpis,
      highlights,
      calc,
      renewal: renewal.trim() || undefined,
      collabId: fromCollab ?? original?.collabId,
    };
    // Relecture FRAÎCHE + fusion par signature (le tableau est partagé entre postes).
    // Le formulaire ne se ferme qu'une fois l'écriture réussie (sinon la saisie reste).
    try {
      // Appliqué sur l'état FRAIS, et réappliqué si un autre poste a écrit entre-temps.
      const r = await updateAppStateKey<Debrief[]>("debriefData", (cur) => {
        // Normalisé comme `list` : sinon la signature d'une entrée legacy ne correspond jamais.
        const fresh = ((cur as Debrief[] | undefined) ?? []).map(normDebrief);
        if (!original) return [built, ...fresh];
        const os = debriefSig(original);
        const idx = fresh.findIndex((d) => debriefSig(d) === os);
        // Disparu (supprimé ou modifié sur un autre poste) : on n'écrase rien (undefined).
        return idx < 0 ? undefined : fresh.map((d, i) => (i === idx ? built : d));
      });
      if (r.etat === "annule") {
        toast("Ce bilan a été modifié ou supprimé ailleurs : ferme et rouvre-le pour reprendre");
        return;
      }
      if (r.etat !== "ok") {
        if (r.etat === "erreur") toast("Erreur, réessaie");
        return;
      }
      const next = r.valeur;
      setLocal(next);
      // Bilan d'une collab : elle passe à l'étape « Statistiques à sept jours » si elle n'y est pas encore.
      if (fromCollab) {
        const c = recapCollabs.find((x) => x.id === fromCollab);
        if (c && c.step < 7) void dbUpdate("collabs", c.id, { step: 7 });
        setRecapCollabs((xs) => xs.filter((x) => x.id !== fromCollab));
      }
      resetForm();
      setFormOpen(false);
      if (!wasEdit && built.creator) notifyCreator("debrief", built.creator, built.brand); // push au créateur à la création
      // Bilan J+7 d'une collab (stratégie : « envoyé sans attendre qu'on le demande, avec
      // une proposition de suite ») : la fenêtre d'envoi s'ouvre, adresse de la marque comprise.
      if (!wasEdit && built.collabId) {
        openShare(built);
        toast("Bilan créé ✓ Vérifie l'adresse et envoie-le à la marque");
      } else toast(wasEdit ? "Debrief modifié ✓" : "Debrief créé ✓");
    } catch {
      toast("Erreur, réessaie");
    }
  }

  async function remove(shownD: Debrief) {
    const d = origOf.get(shownD) ?? shownD;
    try {
      const s = debriefSig(d);
      const r = await updateAppStateKey<Debrief[]>("debriefData", (cur) =>
        ((cur as Debrief[] | undefined) ?? []).map(normDebrief).filter((x) => debriefSig(x) !== s),
      );
      if (r.etat !== "ok") return r.etat === "erreur" ? toast("Erreur, réessaie") : undefined;
      setLocal(r.valeur);
      toast("Supprimé");
    } catch {
      toast("Erreur, réessaie");
    }
  }

  async function shareDebrief(d: Debrief) {
    const text = debriefToText(d);
    const title = `Debrief · ${d.brand} × ${titleCase(d.creator)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title, text });
        return;
      } catch {
        /* annulé → presse-papiers */
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast("Debrief copié ✓");
    } catch {
      window.prompt("Copie le debrief :", text);
    }
  }

  function downloadDebrief(d: Debrief) {
    telechargerFichier(new File([debriefToText(d)], `debrief-${safeName(d.brand)}.txt`, { type: "text/plain;charset=utf-8" }));
    toast("Debrief téléchargé ✓");
  }

  // Adresse de la marque pour l'envoi du bilan : contact de la collab s'il a une adresse,
  // sinon le contact du carnet de cette marque (le plus récemment contacté ; fiches de
  // l'agence seulement, jamais un contact ajouté par un créateur). "" sinon.
  async function brandEmail(brand: string, collabId?: string): Promise<string> {
    const isMail = (v: unknown) => /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(String(v ?? "").trim());
    if (collabId) {
      const { data } = await supabase.from("collabs").select("contact").eq("id", collabId).maybeSingle();
      const m = String((data as { contact?: string } | null)?.contact ?? "").match(/[^\s<>,;]+@[^\s<>,;]+\.[^\s<>,;]+/)?.[0];
      if (m && isMail(m)) return m.toLowerCase();
    }
    const b = brand.trim().replace(/[\\%_]/g, (m) => `\\${m}`);
    if (!b) return "";
    const { data } = await supabase.from("contacts").select("email, last_contacted").ilike("brand", b).is("creator", null).not("email", "is", null).order("last_contacted", { ascending: false, nullsFirst: false }).limit(5);
    return String(((data as { email: string }[] | null) ?? []).find((c) => isMail(c.email))?.email ?? "").trim().toLowerCase();
  }

  function openShare(d: Debrief) {
    setShareD(d);
    setShareTo("");
    setShareSubject(`Bilan de campagne · ${d.brand}${d.creator ? ` × ${titleCase(d.creator)}` : ""}`);
    setShareVia("gmail");
    setShareLien(null);
    const tour = ++partage.current;
    void lierBilan(d).then((e) => tour === partage.current && setShareLien(e)).catch(() => {});
    // Destinataire prérempli avec l'adresse de la marque (modifiable avant l'envoi).
    void brandEmail(d.brand, d.collabId).then((to) => to && setShareTo((cur) => cur || to)).catch(() => {});
  }
  // `printHtml` = iframe caché même origine → pas de pop-up à autoriser (et cohérent
  // avec Contrats / Briefs). L'await sur les captures ne pose donc plus de problème
  // de « geste utilisateur perdu » comme avec window.open.
  async function htmlBilan(d: Debrief): Promise<string> {
    const photo = creators.find((c) => c.name.toLowerCase() === d.creator.toLowerCase())?.photo_url;
    const [image, urls] = await Promise.all([photoDocument(photo, ...PHOTO_BRIEF), resolveShots(d.calc?.shots)]);
    const captures = (d.calc?.shots ?? []).map((s) => urls[s.path]).filter(Boolean);
    return bilanPdf(bilanAPresenter(d), { photo: image, captures });
  }
  async function printDebrief(d: Debrief) {
    printHtml(await htmlBilan(d));
    aideImpression();
  }
  /** Le lien du bilan en PDF, qui dit si la marque l'a bien reçu (page « Envois »). Prêt un instant après l'ouverture. */
  async function lierBilan(d: Debrief): Promise<Envoi | null> {
    if (!(await envoisPrets())) return null;
    const createur = titleCase(d.creator ?? "");
    const piece = await (await import("@/lib/htmlPdf")).htmlToPdfAttachment(await htmlBilan(d));
    return preparerEnvoi({ type: "bilan", titre: `Bilan ${d.brand}${createur ? ` × ${createur}` : ""}`, marque: d.brand || null, createur: createur || null, objet_id: (d.collabId ?? `${d.brand}|${d.creator}|${d.period}`).slice(0, 80) }, piece);
  }
  async function sendDebriefEmail() {
    if (!shareD || shareSending) return;
    const to = shareTo.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
      toast("Mail du destinataire invalide");
      return;
    }
    const subject = shareSubject.trim() || `Bilan de campagne · ${shareD.brand}`;
    setShareSending(true);
    try {
      const html = debriefHTML(shareD, shareShotUrls, lienBilan);
      const jsonOf = async (error: unknown, data: unknown) => {
        if (error && (error as { context?: { json?: () => Promise<unknown> } }).context?.json)
          return await (error as { context: { json: () => Promise<unknown> } }).context.json().catch(() => null);
        return data;
      };
      const fn = shareVia === "gmail" ? "gmail-send" : "send-email";
      const { data, error } = await supabase.functions.invoke(fn, { body: { to, subject, html, source: "debrief" } });
      const res = (await jsonOf(error, data)) as { ok?: boolean; error?: string; detail?: string } | null;
      if (!res?.ok) {
        if (res?.error === "google_non_connecte" || res?.error === "gmail_scope_manquant") toast("Reconnecte Google (droits Gmail).");
        else toast(res?.detail ? `Échec : ${res.detail}` : "Envoi échoué, réessaie");
        return;
      }
      void noterEnvois(html, to).catch(() => undefined);
      toast("Debrief envoyé à la marque ✓");
      setShareD(null);
    } finally {
      setShareSending(false);
    }
  }

  // File « À débriefer » : collabs publiées depuis 7 jours sans bilan + briefs terminés, sans doublon.
  const [queueAll, setQueueAll] = useState(false);
  const pairKey = (b: string | null, c: string | null) => `${brandKey(b)}|${fold(c)}`;
  const doneKeys = new Set(shown.flatMap((d) => (d.collabId ? [d.collabId, pairKey(d.brand, d.creator)] : [pairKey(d.brand, d.creator)])));
  const readyCollabs = recapCollabs.filter((c) => !doneKeys.has(c.id) && !doneKeys.has(pairKey(c.brand, c.creator)));
  const queue = buildQueue(readyCollabs, needsDebrief, pairKey);

  const actions = (d: Debrief) => (
    <ActionMenu
      items={[
        { key: "view", label: "Voir la fiche", icon: Eye, onClick: () => setViewD(d) },
        { key: "edit", label: "Modifier", icon: Pencil, onClick: () => startEdit(d) },
        { key: "sharebrand", label: "Partager à la marque", icon: Send, onClick: () => openShare(d) },
        { key: "preview", label: "Aperçu / PDF", icon: Eye, onClick: () => printDebrief(d) },
        { key: "copy", label: "Copier le texte", icon: Share2, onClick: () => shareDebrief(d) },
        { key: "download", label: "Télécharger (.txt)", icon: Download, onClick: () => downloadDebrief(d) },
        { key: "delete", label: "Supprimer définitivement", icon: Trash2, danger: true, onClick: () => remove(d), confirm: { title: "Supprimer définitivement", message: `Supprimer le debrief « ${d.brand} » ? Cette action est irréversible.`, confirmLabel: "Supprimer définitivement" } },
      ]}
    />
  );

  if (telephone && viewD)
    return (
      <PageBilan
        d={viewD}
        onRetour={() => setViewD(null)}
        onEdit={() => { const d = viewD; setViewD(null); startEdit(d); }}
        onShare={() => { const d = viewD; setViewD(null); openShare(d); }}
        onPdf={() => printDebrief(viewD)}
        onCopy={() => shareDebrief(viewD)}
        onDelete={() => { const d = viewD; setViewD(null); remove(d); }}
      />
    );

  return (
    <div className="space-y-4">
      {/* En-tête : résumé + action */}
      <PageHeaderRow>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground iphone:hidden">
          {loading ? (
            <LoadingBar className="w-24" />
          ) : (
            <>
              <span className="font-semibold text-foreground">{list.length}</span>
              <span>{list.length > 1 ? "bilans de campagne" : "bilan de campagne"}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          {list.length > 0 && !telephone && (
            <Tabs
              label="Affichage des bilans"
              value={view}
              onValueChange={(v) => setView(v as DebriefView)}
              items={[
                { value: "cards", label: "Cartes", icon: <LayoutGrid className="h-4 w-4" />, hideLabel: "mobile" },
                { value: "list", label: "Liste", icon: <List className="h-4 w-4" />, hideLabel: "mobile" },
                { value: "table", label: "Tableau", icon: <Table2 className="h-4 w-4" />, hideLabel: "mobile" },
              ]}
            />
          )}
          <AddButton label="Debrief" onClick={openCreate} />
        </div>
      </PageHeaderRow>

      {/* Synthèse : quatre chiffres qui ont toujours une valeur (jamais « — ») */}
      {(list.length > 0 || queue.length > 0) && (() => {
        const sumBudget = shown.reduce((acc, d) => acc + amountOf(d.budget), 0);
        const sumRevenue = shown.reduce((acc, d) => acc + amountOf(d.revenue), 0);
        const figs = shown.map((d) => figuresOf(normCalc(d.calc).stats));
        const inter = figs.reduce((acc, f) => acc + f.interactions, 0);
        const views = figs.reduce((acc, f) => acc + f.views, 0);
        const posts = figs.reduce((acc, f) => acc + f.posts, 0);
        const ready = queue.filter((q) => q.collab).length;
        return (
          <StatsBento
            phoneStrip
            primary={{
              eyebrow: "Budget HT des bilans",
              value: formatEuro(sumBudget),
              caption: `${shown.length} bilan${shown.length > 1 ? "s" : ""}${sumRevenue > 0 ? ` · ${formatEuro(sumRevenue)} de ventes pour les marques` : ""}`,
            }}
            bars={{ label: "Interactions relevées", value: fmtCompact(inter), caption: views > 0 ? `${fmtCompact(views)} vues` : posts ? "vues pas encore relevées" : "aucun post relié aux bilans" }}
            small={{ value: String(posts), label: "Contenus suivis", caption: "relevés chaque jour" }}
            accent={{ value: String(queue.length), label: "À débriefer", caption: ready ? `dont ${ready} prêt${ready > 1 ? "s" : ""} à préparer` : undefined }}
          />
        );
      })()}

      <InlineForm
        open={formOpen}
        title={editing ? "Modifier le debrief" : "Nouveau debrief"}
        onClose={() => {
          setFormOpen(false);
          resetForm();
        }}
        onSubmit={save}
        submitLabel={editing ? "Enregistrer" : "Créer le debrief"}
      >
        <TextField
          label="Marque / campagne"
          value={brand}
          onChange={setBrand}
          placeholder="Ex : Sézane, collection été"
          className="sm:min-w-[200px] flex-[2]"
        />
        <CreatorPickerField
          label="Créateur"
          value={creator}
          onChange={setCreator}
          creators={creators}
          className="sm:min-w-[170px] flex-1"
        />
        {collabMatch && !fromCollab && (
          <div className="flex min-w-full flex-wrap items-center justify-between gap-2 rounded-xl bg-field px-3 py-2 text-[13px]">
            <span className="text-foreground">
              Collab trouvée : {collabMatch.brand} × {collabMatch.creator}. Ses posts Instagram, son budget et ses livrables peuvent remplir le bilan.
            </span>
            <button type="button" onClick={() => void prepareFromCollab(collabMatch)} className="h-8 rounded-full bg-primary px-3 text-[12px] font-semibold text-primary-foreground hover:opacity-90">
              Tout remplir
            </button>
          </div>
        )}
        <TextField
          label="Période"
          value={period}
          onChange={setPeriod}
          placeholder="Mars 2026"
          className="sm:min-w-[130px] flex-1"
        />
        <TextField
          label="Budget HT"
          value={budget}
          onChange={setBudget}
          placeholder="3 000 €"
          className="sm:min-w-[120px] flex-1"
        />
        <TextField
          label="CA généré (facultatif)"
          value={revenue}
          onChange={setRevenue}
          placeholder="12 000 €"
          className="sm:min-w-[120px] flex-1"
        />
        <TextField
          label="Synthèse (optionnel)"
          value={summary}
          onChange={setSummary}
          placeholder="Bilan de la campagne…"
          className="min-w-full flex-[3]"
        />
        <TextField label="Livrables" value={deliverables} onChange={setDeliverables} placeholder="3 Reels · 5 Stories…" className="min-w-full flex-[2]" />
        <DebriefCalculator
          // Remonte le composant quand on change de debrief édité SANS fermer le
          // formulaire (ex : « Modifier » sur une autre ligne). Sinon la copie locale
          // des lignes (`rows`, initialisée une seule fois) reste celle du précédent.
          key={editing ? debriefSig(editing) : "new"}
          slug={safeName(creator || brand)}
          state={calc}
          onChange={setCalc}
          igFor={{ brand, creator }}
          onApply={({ reach: r, engagement: e }) => {
            if (r) setReach(r);
            setEngagement(e);
          }}
        />
        <TextField label={contentCount(calc) > 1 ? "Couverture cumulée" : "Couverture"} value={reach} onChange={setReach} placeholder="480 K" className="sm:min-w-[110px] flex-1" />
        <TextField label="Engagement" value={engagement} onChange={setEngagement} placeholder="6,4 %" className="sm:min-w-[110px] flex-1" />
        <TextField label="Clics" value={clics} onChange={setClics} placeholder="9 200" className="sm:min-w-[110px] flex-1" />
        <TextField label="Ventes attribuées" value={ventes} onChange={setVentes} placeholder="310" className="sm:min-w-[130px] flex-1" />
        <TextAreaField label="Points forts (un par ligne)" value={highlightsText} onChange={setHighlightsText} rows={3} className="min-w-full"
          placeholder={"Reel « routine matinale » : 210 K vues\nCode promo utilisé 310 fois en 10 jours"} />
        <TextAreaField label="Et ensuite ? Proposition de renouvellement (fin du bilan, facultatif)" value={renewal} onChange={setRenewal} rows={3} className="min-w-full"
          placeholder="Nous vous proposons de prolonger le partenariat sur trois mois…" />
      </InlineForm>

      {/* À débriefer : UNE file (collabs publiées depuis 7 jours + briefs terminés, sans doublon) */}
      {queue.length > 0 && (
        <section className="rounded-[24px] bg-surface p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[15px] font-medium text-foreground">À débriefer <span className="ml-1 tabular-nums text-muted-foreground">{queue.length}</span></h2>
            <span className="hidden text-[12px] text-muted-foreground sm:inline">Le bilan se remplit avec les chiffres des posts, il reste à l'envoyer à la marque</span>
          </div>
          <ul className="mt-3 divide-y divide-border">
            {(queueAll ? queue : queue.slice(0, 6)).map((q) => {
              const c = q.collab;
              const f = c ? figuresOf(collabStats(c).stats) : null;
              const ugc = isUgc(c?.deliverables ?? null);
              const kinds = c ? [...new Set(collabStats(c).stats.map((x) => x.kind))] : [];
              const meta = c
                ? `Publiée le ${fmtDay(c.pub) || EMPTY}`
                : q.brief && (q.brief.status || "").toLowerCase().includes("termin") ? "Brief terminé" : "Échéance du brief passée";
              const strong = !!f && f.posts > 0;
              return (
                <li key={q.key} className="flex items-center gap-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium text-foreground">
                      {q.brand} <span className="text-muted-foreground">× {titleCase(q.creator ?? "")}</span>
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-[12px] text-muted-foreground sm:truncate">
                      {meta}
                      {" · "}
                      {strong
                        ? `${f!.posts} ${kinds.length === 1 ? kinds[0] + (f!.posts > 1 ? "s" : "") : f!.posts > 1 ? "contenus" : "contenu"} · ${fmtCompact(f!.interactions)} interactions${f!.views ? ` · ${fmtCompact(f!.views)} vues` : ""}`
                        : ugc
                          ? "Contenus UGC remis à la marque, sans chiffres publics"
                          : c
                            ? "Aucun post retrouvé, ajoute son lien dans le bilan"
                            : "Pas de collab reliée"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void (c ? prepareFromCollab(c) : createFromBrief(q.brief!))}
                    className={
                      strong
                        ? "shrink-0 rounded-full bg-foreground px-3.5 py-1.5 text-[12.5px] font-medium text-background transition-opacity hover:opacity-85"
                        : "shrink-0 rounded-full border border-border px-3.5 py-1.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-rowhover"
                    }
                  >
                    <span className="sm:hidden">Préparer</span>
                    <span className="hidden sm:inline">Préparer le bilan</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {queue.length > 6 && (
            <button type="button" onClick={() => setQueueAll((v) => !v)} className="mt-2 text-[12.5px] font-medium text-muted-foreground transition-colors hover:text-foreground">
              {queueAll ? "Voir moins" : `Voir les ${queue.length - 6} autres`}
            </button>
          )}
        </section>
      )}

      {/* Contenu */}
      {loading ? (
        <LoadingRows label="Chargement" />
      ) : error ? (
        <div className="rounded-[24px] bg-surface p-5">
          <AnimatedBadge status="danger" size="sm">
            Erreur de chargement
          </AnimatedBadge>
        </div>
      ) : shown.length === 0 ? (
        <EmptyState icon={FileText} title="Aucun debrief" text="Touche « + » pour créer le premier bilan." />
      ) : telephone ? (
        <GroupeChiffres titre="Bilans" retrait="68px">
          {shown.map((d) => {
            const vues = figuresOf(normCalc(d.calc).stats).views;
            return (
              <SwipeRow key={debriefSig(d)} actions={[{ key: "share", label: "Partager", icon: Send, tone: "blue", onClick: () => openShare(d) }]}>
                <LigneChiffre
                  avant={<LogoMarque marque={d.brand} className="h-10 w-10 shrink-0 rounded-[12px]" />}
                  titre={d.brand}
                  detail={[titleCase(d.creator), d.period !== "—" && d.period].filter(Boolean).join(" · ")}
                  valeur={vues > 0 ? fmtCompact(vues) : undefined}
                  sous={vues > 0 ? "vues" : undefined}
                  onClick={() => glisser("avant", () => setViewD(d))}
                />
              </SwipeRow>
            );
          })}
        </GroupeChiffres>
      ) : view === "cards" ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {shown.map((d, index) => (
            <DebriefCard
              key={`${d.brand}-${index}`}
              d={d}
              missing={missingOf({
                stats: normCalc(d.calc).stats,
                budget: d.budget,
                deliverables: d.collabId ? liveCollabs[d.collabId]?.deliverables ?? d.deliverables : d.deliverables,
                creator: titleCase(d.creator).split(" ")[0],
                igWithoutViews: igWithoutViews(d.collabId ? liveCollabs[d.collabId] : null),
              })}
              actions={actions(d)}
              onComplete={() => startEdit(d)}
            />
          ))}
        </div>
      ) : view === "list" ? (
        <div className="overflow-hidden rounded-[24px] bg-surface">
          {shown.map((d, index) => (
            <div
              key={`${d.brand}-${index}`}
              onClick={() => setViewD(d)}
              className="flex cursor-pointer items-center gap-3 border-b border-border px-4 py-3.5 last:border-b-0 hover:bg-rowhover"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold text-foreground">
                  {d.brand} <span className="text-faint">×</span> {titleCase(d.creator)}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-faint">
                  {d.period && d.period !== "—" && <span>{d.period}</span>}
                  <span className="text-muted-foreground">
                    Budget HT {d.budget} <span className="text-faint">→</span>{" "}
                    <span className="font-semibold text-signaltext">{d.revenue}</span>
                  </span>
                </div>
              </div>
              {d.roi && d.roi !== "—" && (
                <span className="hidden shrink-0 whitespace-nowrap rounded-full bg-signalsoft px-2.5 py-1 text-[12px] font-medium text-signaltext sm:inline">
                  CA : {roasText(d.roi)}
                </span>
              )}
              <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>{actions(d)}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[24px] bg-surface">
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="border-b border-border bg-panel text-[12px] font-medium text-muted-foreground">
                <th className="px-4 py-3">Campagne</th>
                <th className="px-4 py-3">Créateur</th>
                <th className="px-4 py-3">Période</th>
                <th className="px-4 py-3 text-right">Budget HT</th>
                <th className="px-4 py-3 text-right">CA</th>
                <th className="px-4 py-3 text-center">CA / budget</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((d, index) => (
                <tr
                  key={`${d.brand}-${index}`}
                  onClick={() => setViewD(d)}
                  className="cursor-pointer border-b border-border last:border-b-0 hover:bg-rowhover"
                >
                  <td className="px-4 py-3 text-[13px] font-semibold text-foreground">{d.brand}</td>
                  <td className="px-4 py-3 text-[13px] text-muted-foreground">{titleCase(d.creator)}</td>
                  <td className="px-4 py-3 text-[12px] text-faint">{d.period}</td>
                  <td className="px-4 py-3 text-right text-[13px] text-muted-foreground">{d.budget}</td>
                  <td className="px-4 py-3 text-right text-[13px] font-semibold text-signaltext">{d.revenue}</td>
                  <td className="px-4 py-3 text-center">
                    <span className="whitespace-nowrap rounded-full bg-signalsoft px-2 py-0.5 text-[10px] font-semibold text-signaltext">
                      {d.roi}
                    </span>
                  </td>
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-1">{actions(d)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Partager le debrief à la marque */}
      {shareD && (
        <Overlay className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 p-4" onClose={() => !shareSending && setShareD(null)}>
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">Partager le debrief à la marque</div>
                <div className="truncate text-[11px] text-faint">{shareD.brand}{shareD.creator ? ` × ${titleCase(shareD.creator)}` : ""}</div>
              </div>
              <button type="button" onClick={() => setShareD(null)} className="grid h-8 w-8 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium text-muted-foreground"><TitreChamp>Mail de la marque</TitreChamp></span>
                  <input value={shareTo} onChange={(e) => setShareTo(e.target.value)} {...keyboardProps("email")} placeholder="contact@marque.com" className="rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium text-muted-foreground"><TitreChamp>Objet</TitreChamp></span>
                  <input value={shareSubject} onChange={(e) => setShareSubject(e.target.value)} className="rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" />
                </label>
              </div>
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-muted-foreground">Aperçu (ce que reçoit la marque)</div>
                <iframe title="Aperçu debrief" srcDoc={debriefHTML(shareD, shareShotUrls, lienBilan)} sandbox="" className="h-[44vh] w-full rounded-lg border border-border bg-white" />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3.5">
              <Tabs
                size="sm"
                label="Envoyer via"
                value={shareVia}
                onValueChange={(v) => setShareVia(v as "gmail" | "resend")}
                items={[{ value: "gmail", label: "Depuis ma boîte Gmail" }, { value: "resend", label: "Envoi automatique" }]}
              />
              <div className="flex gap-2">
                <button type="button" onClick={() => printDebrief(shareD)} className="flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover">
                  <FileText className="h-3.5 w-3.5" /> PDF
                </button>
                {shareLien && (
                  <button type="button" onClick={() => void copierLienEnvoi(shareLien).then((ok) => toast(ok ? "Lien copié ✓" : "Copie impossible, réessaie"))} className="flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover">
                    <Copy className="h-3.5 w-3.5" /> Copier le lien
                  </button>
                )}
                <button type="button" onClick={sendDebriefEmail} disabled={shareSending} className="flex items-center gap-1.5 rounded-full bg-primary px-5 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50">
                  <Send className="h-3.5 w-3.5" /> {shareSending ? "Envoi…" : "Envoyer"}
                </button>
              </div>
            </div>
          </div>
        </Overlay>
      )}

      {/* Fiche détail (clic sur une ligne / « Voir la fiche ») */}
      {viewD && (
        <DebriefDetail
          d={viewD}
          onClose={() => setViewD(null)}
          onEdit={() => {
            const d = viewD;
            setViewD(null);
            startEdit(d);
          }}
          onShare={() => {
            const d = viewD;
            setViewD(null);
            openShare(d);
          }}
          onPdf={() => printDebrief(viewD)}
        />
      )}
    </div>
  );
}

/** Téléphone : un bilan sur sa page. Les vues en grand, les gestes, puis des lignes courtes. */
function PageBilan({ d, onRetour, onEdit, onShare, onPdf, onCopy, onDelete }: { d: Debrief; onRetour: () => void; onEdit: () => void; onShare: () => void; onPdf: () => void; onCopy: () => void; onDelete: () => void }) {
  const haut = useRef<HTMLDivElement>(null);
  useEdgeSwipeBack(haut, onRetour, true);
  const f = figuresOf(normCalc(d.calc).stats);
  const ok = (v?: string) => (v && v !== "—" ? v : "");
  const kpi = (l: string) => ok(d.kpis.find((k) => k.l === l)?.v);
  const er = f.er != null ? fmtPct(f.er) : kpi("Engagement");
  const chiffres = [
    f.reach > 0 && { label: f.posts > 1 ? "Couverture" : "Personnes", valeur: fmtCompact(f.reach) },
    f.interactions > 0 && { label: "Interactions", valeur: fmtCompact(f.interactions) },
    er && { label: "Engagement", valeur: er },
  ].filter(Boolean) as { label: string; valeur: string }[];
  const max = Math.max(1, ...f.perPost.map((p) => p.value));
  const couts = d.kpis.filter((k) => ok(k.v) && (k.l.startsWith("Coût") || k.l === "Clics" || k.l === "Ventes attribuées"));
  const COURT: Record<string, string> = { "Coût pour 1000 vues (CPM)": "Pour 1 000 vues", "Coût pour 1000 de couverture cumulée": "Pour 1 000 personnes", "Coût pour 1000 de couverture": "Pour 1 000 personnes", "Coût par interaction": "Par interaction" };
  return (
    <div ref={haut} className="flex flex-col gap-3">
      <RetourFiche label="Debrief" onClick={onRetour}>
        <button type="button" onClick={() => glisser("arriere", onRetour)} className="flex items-center gap-1 text-[15px] font-medium text-primary"><ChevronLeft className="h-4 w-4" /> Debrief</button>
      </RetourFiche>
      <div className="flex items-center gap-3">
        <LogoMarque marque={d.brand} className="h-14 w-14 shrink-0 rounded-[17px] text-[16px]" />
        <div className="min-w-0">
          <h1 className="truncate text-[24px] font-semibold leading-tight tracking-[-0.02em] text-foreground">{d.brand}</h1>
          <p className="truncate text-[15px] text-muted-foreground">{[titleCase(d.creator), ok(d.period)].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      <CarteTotal label={f.views > 0 ? "Vues" : "Budget HT"} valeur={f.views > 0 ? fmtCompact(f.views) : ok(d.budget) || "—"} note={f.posts > 0 ? `${f.posts} contenu${f.posts > 1 ? "s" : ""}` : ok(d.deliverables) || undefined} blocs={chiffres} />
      <ActionsFiche
        actions={[
          { mot: "Partager", nom: "Partager à la marque", icone: Send, onClick: onShare },
          { mot: "PDF", nom: "Voir en PDF", icone: FileText, onClick: onPdf },
          { mot: "Modifier", icone: Pencil, onClick: onEdit },
        ]}
        plus={[
          { key: "copy", label: "Copier le texte", icon: Share2, onClick: onCopy },
          { key: "delete", label: "Supprimer", icon: Trash2, danger: true, onClick: onDelete, confirm: { title: "Supprimer ce bilan ?", message: "C'est définitif.", confirmLabel: "Supprimer" } },
        ]}
      />
      {f.perPost.length > 1 && (
        <GroupeChiffres titre="Contenu par contenu">
          {f.perPost.map((p, i) => <LigneChiffre key={p.id} titre={f.perPost.filter((x) => x.kind === p.kind).length > 1 ? `${p.kind} ${f.perPost.slice(0, i + 1).filter((x) => x.kind === p.kind).length}` : p.kind} valeur={fmtCompact(p.value)} sous="interactions" compare part={Math.max(2, Math.round((p.value / max) * 100))} />)}
        </GroupeChiffres>
      )}
      <GroupeChiffres titre="Budget">
        <LigneChiffre titre="Budget HT" valeur={ok(d.budget) || <span className="text-muted-foreground">À indiquer</span>} />
        {ok(d.revenue) && <LigneChiffre titre="Ventes de la marque" valeur={d.revenue} detail={ok(d.roi) ? roasText(d.roi) : undefined} />}
        {couts.map((k) => <LigneChiffre key={k.l} titre={COURT[k.l] ?? k.l} valeur={k.v} />)}
      </GroupeChiffres>
      {(ok(d.summary) || d.highlights.length > 0) && (
        <GroupeChiffres titre="À retenir">
          {ok(d.summary) && <div className="px-4 py-3"><TexteRepliable lignes={3} className="text-[15px] leading-relaxed text-foreground">{d.summary}</TexteRepliable></div>}
          {d.highlights.map((h) => (
            <div key={h} className="flex items-center gap-3 px-4 py-3 text-[15px] leading-snug text-foreground">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-ok" />
              <span className="min-w-0 flex-1">{h}</span>
            </div>
          ))}
        </GroupeChiffres>
      )}
      <ShotStrip shots={d.calc?.shots} />
    </div>
  );
}

/** Fiche détaillée d'un debrief : tout ce qui est saisi, en lecture, dans une modale. */
function DebriefDetail({
  d,
  onClose,
  onEdit,
  onShare,
  onPdf,
}: {
  d: Debrief;
  onClose: () => void;
  onEdit: () => void;
  onShare: () => void;
  onPdf: () => void;
}) {
  const kpis = d.kpis.filter((k) => k.v && k.v !== "—");
  // Résumé d'engagement recalculé depuis la saisie du calculateur (si présente).
  const calc = d.calc;
  const hasCalc = !!calc && (calc.stats.length > 0 || !!calc.followers);
  const override = calc?.mode === "global" ? engParse(calc.postsCount) : undefined;
  // Même règle que le calculateur : en mode global, seule la 1re ligne (totaux) compte.
  const calcStats = calc ? (calc.mode === "global" ? calc.stats.slice(0, 1) : calc.stats) : [];
  const t = hasCalc ? engTotals(calcStats, engParse(calc!.followers), override) : null;
  // Même règle que le calculateur : pas de taux sur une base mélangée.
  const er = t ? (calc!.basis === "followers" ? (singlePlatform(calcStats) ? t.erFollowers : null) : allHaveReach(calcStats) ? t.erReach : null) : null;

  return (
    <Overlay className="fixed inset-0 z-[110] flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-6" onClose={onClose}>
      <div className="my-2 w-full max-w-2xl rounded-2xl border border-border bg-surface shadow-xl" onClick={(e) => e.stopPropagation()}>
        {/* En-tête */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <div className="truncate text-base font-semibold text-foreground">
              {d.brand} {d.creator && <span className="text-faint">× {titleCase(d.creator)}</span>}
            </div>
            {d.period && d.period !== "—" && <div className="mt-0.5 text-[12px] text-faint">{d.period}</div>}
          </div>
          <div className="flex items-center gap-2">
            {d.roi && d.roi !== "—" && (
              <span className="shrink-0 whitespace-nowrap rounded-full bg-signalsoft px-2.5 py-1 text-[12px] font-medium text-signaltext">
                CA : {roasText(d.roi)}
              </span>
            )}
            <button type="button" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="max-h-[70vh] space-y-5 overflow-y-auto px-5 py-4">
          {/* Budget → CA */}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Budget HT <b className="text-foreground">{d.budget}</b></span>
            <span className="text-faint">→</span>
            <span className="text-muted-foreground">CA généré <b className="text-signaltext">{d.revenue}</b></span>
            {d.deliverables && d.deliverables !== "—" && <span className="text-[12px] text-faint">· {d.deliverables}</span>}
          </div>

          {d.summary && d.summary !== "—" && (
            <p className="text-[13px] leading-relaxed text-muted-foreground">{d.summary}</p>
          )}

          {/* Taux d'engagement calculé */}
          {t && (
            <div className="rounded-xl border border-border bg-panel p-3.5">
              <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <Activity className="h-3.5 w-3.5" /> Engagement calculé
                <span className="ml-auto text-faint">{t.posts} publication{t.posts > 1 ? "s" : ""}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ["Taux retenu", fmtPct(er)],
                  [t.posts > 1 ? "Couverture cumulée" : "Couverture", fmtCompact(t.reach)],
                  ["Interactions", fmtCompact(t.interactions)],
                  ["Vues", fmtCompact(t.views)],
                ].map(([l, v]) => (
                  <div key={l} className="rounded-lg bg-surface px-2.5 py-2">
                    <div className="text-[10px] font-medium text-muted-foreground">{l}</div>
                    <div className="mt-0.5 text-[15px] font-semibold leading-none tabular-nums text-foreground">{v}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* KPIs saisis */}
          {kpis.length > 0 && (
            <div>
              <div className="mb-2 text-[11px] font-medium text-muted-foreground">Indicateurs</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {kpis.map((k, i) => (
                  <div key={i} className="rounded-xl bg-panel px-3 py-2.5">
                    <div className="text-[10px] font-medium text-muted-foreground">{kpiLabel(k.l, d)}</div>
                    <div className="mt-1 text-lg font-semibold leading-none tracking-tight text-foreground">{k.v}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Points forts */}
          {d.highlights.length > 0 && (
            <div>
              <div className="mb-2 text-[11px] font-medium text-muted-foreground">Points forts</div>
              <ul className="space-y-1.5">
                {d.highlights.map((h, i) => (
                  <li key={i} className="flex items-start gap-2 text-[13px] text-foreground">
                    <span className="mt-0.5 shrink-0 font-semibold text-signaltext">✓</span>
                    <span className="flex-1">{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Captures */}
          {d.calc?.shots && d.calc.shots.length > 0 && (
            <div>
              <div className="mb-1 text-[11px] font-medium text-muted-foreground">Captures des stats</div>
              <ShotStrip shots={d.calc.shots} />
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="pied-fiche flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3.5">
          <button type="button" onClick={onEdit} className="flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
            <Pencil className="h-3.5 w-3.5" /> Modifier
          </button>
          <button type="button" onClick={onPdf} className="flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
            <FileText className="h-3.5 w-3.5" /> Aperçu / PDF
          </button>
          <button type="button" onClick={onShare} className="flex items-center gap-1.5 rounded-full bg-primary px-5 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90">
            <Send className="h-3.5 w-3.5" /> Partager à la marque
          </button>
        </div>
      </div>
    </Overlay>
  );
}

/** Carte d'un bilan : les chiffres d'abord, en grand ; puis l'argent ; puis ce qui manque. */
function DebriefCard({ d, missing, actions, onComplete }: { d: Debrief; missing: Missing[]; actions: React.ReactNode; onComplete: () => void }) {
  const f = figuresOf(normCalc(d.calc).stats);
  const kpi = (l: string) => d.kpis.find((k) => k.l === l)?.v ?? "";
  // Engagement : calculé sur la couverture, sinon celui saisi (sur les abonnés, par exemple).
  const er = f.er != null ? fmtPct(f.er) : kpi("Engagement");
  const cells = [
    f.views > 0 && { l: "Vues", v: fmtCompact(f.views) },
    f.reach > 0 && { l: f.posts > 1 ? "Couverture cumulée" : "Couverture", v: fmtCompact(f.reach) },
    f.interactions > 0 && { l: "Interactions", v: fmtCompact(f.interactions) },
    er && { l: "Engagement", v: er },
    { l: f.posts > 1 ? "Contenus" : "Contenu", v: String(f.posts || contentCount(d.calc)) },
  ].filter(Boolean).slice(0, 4) as { l: string; v: string }[];
  const max = Math.max(1, ...f.perPost.map((p) => p.value));
  const best = f.perPost.reduce((bi, p, i, arr) => (p.value > arr[bi].value ? i : bi), 0);
  const costs = d.kpis.filter((k) => k.l.startsWith("Coût") || k.l === "Clics" || k.l === "Ventes attribuées");
  const hasRevenue = !!d.revenue && d.revenue !== "—";
  const period = d.period && d.period !== "—" ? d.period : "";
  return (
    <article className="flex flex-col rounded-[24px] bg-surface p-5 sm:p-6">
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[17px] font-medium leading-tight text-foreground">
            {d.brand} <span className="text-muted-foreground">× {titleCase(d.creator)}</span>
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[12px] text-muted-foreground">
            {period && <span>{period}</span>}
            {d.liveAt && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden />
                Relevé le {fmtDay(d.liveAt)}
              </span>
            )}
          </div>
        </div>
        <div className="shrink-0">{actions}</div>
      </header>

      {/* Les chiffres de la campagne */}
      {(f.posts > 0 || contentCount(d.calc) > 0) && (
      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
        {cells.map((c) => (
          <div key={c.l} className="min-w-0">
            <dt className="truncate text-[12px] text-muted-foreground">{c.l}</dt>
            <dd className="mt-1 truncate text-[30px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-foreground">{c.v}</dd>
          </div>
        ))}
      </dl>
      )}

      {/* Une barre par contenu : le meilleur en bordeaux */}
      {f.perPost.length > 1 && (
        <div className="mt-5">
          <div className="flex h-10 items-end gap-1" aria-label="Interactions par contenu">
            {f.perPost.map((p, i) => (
              <div key={p.id} title={`${p.kind} · ${p.value.toLocaleString("fr-FR")} interactions`} className={cn("w-full max-w-[28px] flex-1 rounded-t-[3px]", i === best ? "bg-brand" : "bg-foreground/12")} style={{ height: `${Math.max(6, (p.value / max) * 100)}%` }} />
            ))}
          </div>
          <div className="mt-1.5 text-[11.5px] text-muted-foreground">Interactions par contenu</div>
        </div>
      )}

      {/* L'argent */}
      <div className={cn("flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[13px]", f.posts > 0 || contentCount(d.calc) > 0 ? "mt-5 border-t border-border pt-4" : "mt-4")}>
        <span className="text-muted-foreground">
          Budget HT <span className="font-medium tabular-nums text-foreground">{d.budget && d.budget !== "—" ? d.budget : "à indiquer"}</span>
        </span>
        {hasRevenue && (
          <span className="text-muted-foreground">
            Ventes de la marque <span className="font-medium tabular-nums text-foreground">{d.revenue}</span>
            {d.roi && d.roi !== "—" && <span className="ml-1.5 tabular-nums">({roasText(d.roi)})</span>}
          </span>
        )}
        {costs.map((k) => (
          <span key={k.l} className="text-muted-foreground">
            {k.l.replace("Coût pour 1000 vues (CPM)", "CPM")} <span className="font-medium tabular-nums text-foreground">{k.v}</span>
          </span>
        ))}
      </div>

      {d.summary && d.summary !== "—" && <TexteRepliable lignes={3} className="mt-4 text-[13px] leading-relaxed text-muted-foreground">{d.summary}</TexteRepliable>}

      {d.highlights.length > 0 && (
        <ul className="mt-3 space-y-1">
          {d.highlights.slice(0, 3).map((h, i) => (
            <li key={i} className="flex gap-2 text-[13px] text-foreground">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-foreground/40" aria-hidden />
              <span className="flex-1">{h}</span>
            </li>
          ))}
        </ul>
      )}

      <ShotStrip shots={d.calc?.shots} />

      {/* Ce qui manque vraiment, et pourquoi */}
      {missing.length > 0 && (
        <div className="mt-5 flex items-start gap-3 rounded-[20px] bg-panel px-4 py-3">
          <div className="min-w-0 flex-1 text-[12.5px] leading-snug">
            <div className="font-medium text-foreground">Il manque : {missing.map((m) => m.label.toLowerCase()).join(", ")}</div>
            <div className="mt-0.5 text-muted-foreground">{missing[0].hint}</div>
          </div>
          <button type="button" onClick={onComplete} className="shrink-0 rounded-full border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover">
            Compléter
          </button>
        </div>
      )}
    </article>
  );
}
