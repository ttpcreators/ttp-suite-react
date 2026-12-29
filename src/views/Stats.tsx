import { useRosterAudience } from "@/lib/rosterAudience";
import { useStickyState } from "@/lib/useStickyState";
import { lazyImport } from "@/lib/appUpdate";
import { useEffect, useRef, useState, lazy, Suspense } from "react";
import { Users, TrendingUp, TrendingDown, Receipt, Wallet, Clock, FileText, Contact as ContactIcon, Activity } from "@/components/icons";

const GlassStatChart = lazy(lazyImport(() => import("@/components/ui/glass-stat-chart")));
import { supabase } from "@/lib/supabase";
import { parseAmount, formatEuro, useAppState, mergeAppStateKey, getAppState, invalidateAppState, type AppState } from "@/lib/appState";
import { titleCase, cn } from "@/lib/utils";
import { invMonthKey, monthsBetween, momDelta, monthLabel, fmtCompact } from "@/lib/timeSeries";
import { useLiveKey } from "@/lib/useLive";
import { getCache, setCache } from "@/lib/viewCache";
import { useIsFounder } from "@/lib/useFounder";
import { invoiceHT, type InvoiceDetailLike } from "@/lib/invoice";
import { parisDay } from "@/lib/compta";
import { StatCard } from "@/components/ui/stat-card";
import { Tabs } from "@/components/ui/animated-tabs";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  LabelList,
} from "recharts";
import { LoadingFigures, LoadingRows } from "@/components/ui/loading";

/** Format compact à la française pour axes, étiquettes et KPI : 950 · 4,5 k · 1,2 M. */
function fmtK(n: number): string {
  return fmtCompact(Number(n) || 0);
}

type CreatorRow = { name: string; followers: string | null; er: string | null; reach: string | null; ca: string | null; status: string | null };
type InvRow = { id?: string; amount: string; status: string; creator: string | null; date: string | null; paid_at?: string | null };
type CountRow = { id: string };

/** Instantané mensuel des indicateurs « état du moment » (blob `statsSnapshots`). */
/** `v` : version du calcul. Avant la v2, les abonnés ne comptaient qu'un réseau par créateur :
 *  comparer à ces anciens mois donnait une fausse croissance (audit du 2 nov., n° 54). */
type Snap = { activeCreators: number; totalFollowers: number; avgEr: number; briefs: number; v?: number };
const SNAP_VERSION = 2;

type StatsData = {
  creators: CreatorRow[];
  invoices: InvRow[];
  briefs: number;
  contacts: number;
  todos: number;
  ideas: number;
};

const COLORS = {
  primary: "var(--primary)",
  green: "var(--chart-3)",
  amber: "var(--chart-4)",
  rose: "var(--chart-7)",
  indigo: "var(--chart-5)",
  cyan: "var(--chart-2)",
  slate: "var(--chart-6)",
};

function parseCompact(s: string | null): number {
  if (!s) return 0;
  const t = String(s).trim().replace(/\s/g, "").replace(",", ".").toUpperCase();
  const m = /^([0-9.]+)([KM]?)/.exec(t);
  if (!m) return 0;
  let n = parseFloat(m[1]) || 0;
  if (m[2] === "K") n *= 1e3;
  else if (m[2] === "M") n *= 1e6;
  return n;
}
function parsePct(s: string | null): number {
  if (!s) return 0;
  return parseFloat(s.replace(",", ".").replace(/[^0-9.]/g, "")) || 0;
}

function ChartCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[20px] bg-surface p-5">
      <div className="mb-1 text-sm font-medium text-foreground">{title}</div>
      {subtitle && <div className="mb-3 text-[12px] text-faint">{subtitle}</div>}
      {children}
    </div>
  );
}

type RevenuePoint = { label: string; ca: number; paid: number };

/** Graphique vedette du chiffre d'affaires : aire + dégradé, sélecteur de période,
 *  total sur la fenêtre choisie + badge de variation mensuelle. */
function RevenueChart({ points }: { points: RevenuePoint[] }) {
  const [period, setPeriod] = useState<number>(points.length > 12 ? 12 : 0); // 0 = tout
  const view = period === 0 ? points : points.slice(-period);
  const total = view.reduce((s, p) => s + p.ca, 0);
  const paidTotal = view.reduce((s, p) => s + p.paid, 0);
  // Badge = dernier mois vs mois précédent (≠ total de la fenêtre affiché à côté).
  const delta = momDelta(view.map((p) => p.ca));
  const periods: { k: number; label: string }[] = [
    { k: 6, label: "6 mois" },
    { k: 12, label: "12 mois" },
    { k: 0, label: "Tout" },
  ];
  return (
    <div className="rounded-[20px] bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-sm font-medium text-foreground">Chiffre d'affaires HT</div>
          <div className="mt-0.5 text-[12px] text-faint">Par mois d'émission de la facture (hors brouillons) · facturé vs encaissé</div>
        </div>
        <Tabs
          size="sm"
          label="Période du graphique"
          items={periods.map((p) => ({ value: String(p.k), label: p.label }))}
          value={String(period)}
          onValueChange={(v) => setPeriod(Number(v))}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <div className="text-3xl font-medium tracking-tight tabular-nums text-foreground">{formatEuro(total)}</div>
        {delta != null && (
          <span
            className={cn(
              "flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium",
              delta >= 0 ? "bg-signal/12 text-signaltext" : "bg-danger/12 text-dangertext",
            )}
          >
            {delta >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            {Math.abs(delta).toFixed(1).replace(".", ",")} %
            <span className="font-normal opacity-80">dernier mois vs préc.</span>
          </span>
        )}
        <span className="text-[12px] text-faint">dont {formatEuro(paidTotal)} encaissé</span>
      </div>

      <ChartContainer config={{}} className="mt-4 h-[280px]">
        <AreaChart data={view} margin={{ top: 16, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="caGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={COLORS.primary} stopOpacity={0.22} />
              <stop offset="100%" stopColor={COLORS.primary} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="4 10" stroke="var(--color-border)" strokeOpacity={0.7} vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--faint)" }} tickMargin={10} interval="preserveStartEnd" minTickGap={16} />
          <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--faint)" }} tickFormatter={(v) => fmtK(Number(v))} width={52} />
          <Tooltip content={<ChartTooltip unit=" €" />} cursor={{ stroke: COLORS.primary, strokeWidth: 1, strokeOpacity: 0.4 }} />
          <Area
            type="monotone"
            dataKey="ca"
            name="Facturé"
            stroke={COLORS.primary}
            strokeWidth={2.5}
            fill="url(#caGradient)"
            dot={false}
            activeDot={{ r: 5, fill: COLORS.primary, stroke: "var(--color-surface)", strokeWidth: 2 }}
          />
          <Area
            type="monotone"
            dataKey="paid"
            name="Encaissé"
            stroke={COLORS.green}
            strokeWidth={2}
            strokeDasharray="5 4"
            fill="transparent"
            dot={false}
            activeDot={{ r: 4, fill: COLORS.green, stroke: "var(--color-surface)", strokeWidth: 2 }}
          />
        </AreaChart>
      </ChartContainer>
    </div>
  );
}

/** N clés de mois "YYYY-MM" se terminant à `endKey` inclus (plus ancien d'abord). */
function monthsEndingAt(endKey: string, n: number): string[] {
  const [y, m] = endKey.split("-").map(Number);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

/** Carte de comparaison : valeur courante + variation vs période de référence (tuile grise : posée dans la carte blanche de la Comparaison). */
function CompareCard({ label, current, previous, delta, prevLbl }: { label: string; current: string; previous: string; delta: number | null; prevLbl: string }) {
  return (
    <div className="rounded-[16px] border border-border bg-surface p-4 iphone:rounded-[14px] iphone:border-0 iphone:bg-field iphone:p-3">
      <div className="flex items-center justify-between gap-2 iphone:flex-wrap">
        <div className="text-[12px] font-medium text-muted-foreground">{label}</div>
        {delta != null && (
          <span
            className={
              "flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium " +
              (delta >= 0 ? "bg-signal/12 text-signaltext" : "bg-danger/12 text-dangertext")
            }
          >
            {delta >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            {delta >= 0 ? "+" : ""}
            {delta.toFixed(0)} %
          </span>
        )}
      </div>
      <div className="mt-2 text-2xl font-medium tracking-tight tabular-nums text-foreground iphone:text-[18px]">{current}</div>
      {/* Les dates sont écrites une fois, au-dessus des trois cartes. */}
      <div className="mt-1 text-[12px] text-faint">
        {prevLbl} : <span className="font-medium text-muted-foreground">{previous}</span>
      </div>
    </div>
  );
}

/** Mois courant « aaaa-mm » à l'heure de l'ordinateur (pas en UTC : entre 0 h et 2 h le 1er, c'était le mois d'avant). */
const localMonthKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export function Stats() {
  const [data, setData] = useState<StatsData | null>(() => getCache<StatsData>("statsData"));
  const [error, setError] = useState(false);
  const cumFollowers = useRosterAudience();
  // Chiffre d'affaires et factures : fondateurs seulement (comme Facturation). Un membre
  // garde l'audience, l'engagement et l'activité.
  const money = useIsFounder() === true;
  const [cmpMonths, setCmpMonths] = useStickyState<1 | 3 | 6 | 12>("stats:duree", [1, 3, 6, 12], 3);
  const [cmpAgainst, setCmpAgainst] = useStickyState("stats:comparer", ["prev", "year"] as const, "prev");
  const live = useLiveKey();
  // Instantanés mensuels (blob agence) → variation MoM des cartes « état du moment ».
  const { data: snaps } = useAppState<Record<string, Snap>>((s: AppState) => (s["statsSnapshots"] as Record<string, Snap>) ?? {});
  // Détails de facture (blob) : seule source de la DATE D'ÉMISSION (`invoices.date` = échéance), comme Aperçu.
  // Et des lignes : le chiffre d'affaires s'affiche en HORS TAXES (choix de Marc, 2026-10-25).
  const { data: invDetails } = useAppState<Record<string, InvoiceDetailLike & { issueDate?: string }>>(
    (s: AppState) => (s["invoiceDetails"] as Record<string, InvoiceDetailLike & { issueDate?: string }>) ?? {},
  );
  const snapWrote = useRef(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [cr, inv, br, co, td, id] = await Promise.all([
        supabase.from("creators").select("name,followers,er,reach,ca,status"),
        supabase.from("invoices").select("id,amount,status,creator,date,paid_at"),
        supabase.from("briefs").select("id"),
        supabase.from("contacts").select("id", { count: "exact", head: true }),
        supabase.from("todos").select("id"),
        supabase.from("ideas").select("id"),
      ]);
      if (!alive) return;
      if (cr.error || inv.error) {
        setError(true);
        return;
      }
      if (br.error || co.error || td.error || id.error)
        console.error("Stats — compteurs partiels:", { br: br.error, co: co.error, td: td.error, id: id.error });
      const next: StatsData = {
        creators: (cr.data as CreatorRow[]) ?? [],
        invoices: (inv.data as InvRow[]) ?? [],
        briefs: ((br.data as CountRow[]) ?? []).length,
        contacts: co.count ?? 0,
        todos: ((td.data as CountRow[]) ?? []).length,
        ideas: ((id.data as CountRow[]) ?? []).length,
      };
      setCache("statsData", next);
      setData(next);
    })();
    return () => {
      alive = false;
    };
  }, [live]);

  // Enregistre (1×/montage) l'instantané du mois courant → permet la variation MoM
  // des cartes « état du moment » dès qu'un mois précédent existe. Fusion atomique.
  useEffect(() => {
    if (!data || snapWrote.current) return;
    snapWrote.current = true;
    const ym = localMonthKey(); // "aaaa-mm"
    const cur: Snap = {
      activeCreators: data.creators.filter((c) => (c.status ?? "actif").toLowerCase() !== "inactif").length,
      totalFollowers: data.creators.filter((c) => (c.status ?? "actif").toLowerCase() !== "inactif").reduce((s, c) => s + (cumFollowers[c.name.trim().toLowerCase()] || parseCompact(c.followers)), 0),
      avgEr: (() => { const v = data.creators.filter((c) => (c.status ?? "actif").toLowerCase() !== "inactif").map((c) => parsePct(c.er)).filter((x) => x > 0); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0; })(),
      briefs: data.briefs,
      v: SNAP_VERSION,
    };
    (async () => {
      invalidateAppState();
      const fresh = ((await getAppState())["statsSnapshots"] as Record<string, Snap>) ?? {};
      if (JSON.stringify(fresh[ym]) === JSON.stringify(cur)) return; // déjà à jour ce mois
      // Ce mois seulement : les autres mois, écrits par un autre poste, restent.
      await mergeAppStateKey("statsSnapshots", { [ym]: cur });
    })();
  }, [data, cumFollowers]);

  if (error) {
    return <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">Impossible de charger les statistiques.</div>;
  }
  if (!data) {
    return (
      <div className="flex flex-col gap-4"><LoadingFigures /><LoadingRows label="Chargement des chiffres" /></div>
    );
  }

  // ── Agrégations ──
  const activeCreators = data.creators.filter((c) => (c.status ?? "actif").toLowerCase() !== "inactif").length;
  // Abonnés tous réseaux, créateurs actifs : même calcul et même total que le Roster.
  const followersOf = (c: { name: string; followers: string | null }) => cumFollowers[c.name.trim().toLowerCase()] || parseCompact(c.followers);
  const totalFollowers = data.creators.filter((c) => (c.status ?? "actif").toLowerCase() !== "inactif").reduce((s, c) => s + followersOf(c), 0);
  // Engagement moyen des créateurs ACTIFS, comme les abonnés et l'outil `stats` d'Alfred.
  const erVals = data.creators.filter((c) => (c.status ?? "actif").toLowerCase() !== "inactif").map((c) => parsePct(c.er)).filter((v) => v > 0);
  const avgEr = erVals.length ? erVals.reduce((s, v) => s + v, 0) / erVals.length : 0;

  // Variation MoM depuis l'instantané du mois PRÉCÉDENT (le plus récent < mois courant).
  const curYM = localMonthKey();
  // Seuls les mois calculés avec la méthode actuelle servent de comparaison.
  const prevKey = Object.keys(snaps ?? {}).filter((k) => k < curYM && ((snaps as Record<string, Snap>)[k]?.v ?? 1) >= SNAP_VERSION).sort().pop();
  const prevSnap = prevKey ? (snaps as Record<string, Snap>)[prevKey] : undefined;
  const prevLbl = prevKey ? monthLabel(prevKey) : "";
  const snapDelta = (curVal: number, key: Exclude<keyof Snap, "v">) => {
    const prev = prevSnap?.[key] ?? 0;
    return prev > 0 ? ((curVal - prev) / prev) * 100 : null;
  };

  // Montant HT d'une facture (ses lignes si détaillée, sinon le montant enregistré).
  const htOf = (iv: InvRow) => invoiceHT(parseAmount(iv.amount), iv.id ? invDetails?.[iv.id] : null);
  const byStatus = { payee: 0, attente: 0, retard: 0, brouillon: 0 };
  for (const iv of data.invoices) {
    const a = htOf(iv);
    if (iv.status in byStatus) byStatus[iv.status as keyof typeof byStatus] += a;
  }
  // « CA facturé » = factures RÉELLEMENT émises (payées + en attente + en retard).
  // Les brouillons ne sont pas encore facturés → exclus (ils restent visibles à part
  // dans le donut de répartition par statut).
  const totalCA = byStatus.payee + byStatus.attente + byStatus.retard;

  // Mois d'une facture = mois d'ÉMISSION (invoiceDetails), repli sur l'échéance si inconnue.
  const invMonth = (iv: InvRow) => invMonthKey((iv.id && invDetails?.[iv.id]?.issueDate) || iv.date);
  // Série mensuelle RÉELLE du CA (par mois d'émission) → graphiques + comparaison de période.
  const monthAgg = new Map<string, { tot: number; paid: number }>();
  for (const iv of data.invoices) {
    const k = invMonth(iv);
    if (!k) continue;
    const a = htOf(iv);
    const cur = monthAgg.get(k) ?? { tot: 0, paid: 0 };
    if (iv.status !== "brouillon" && iv.status !== "annulee") cur.tot += a; // « facturé » = hors brouillons
    monthAgg.set(k, cur);
  }
  // « Encaissé » = mois du PAIEMENT (paid_at, heure de Paris), comme Facturation et Compta
  // (audit 22 nov. 2026) ; ancienne facture sans paid_at : son mois d'émission.
  for (const iv of data.invoices) {
    if (iv.status !== "payee") continue;
    const k = (iv.paid_at ? invMonthKey(parisDay(iv.paid_at) ?? "") : null) || invMonth(iv);
    if (!k) continue;
    const cur = monthAgg.get(k) ?? { tot: 0, paid: 0 };
    cur.paid += htOf(iv);
    monthAgg.set(k, cur);
  }
  const monthKeys = [...monthAgg.keys()].sort();
  const fullMonths = monthKeys.length >= 2 ? monthsBetween(monthKeys[0], monthKeys[monthKeys.length - 1]) : monthKeys;
  // Pas de variation MoM sur les cartes « CA facturé » / « Encaissé » : elles affichent un
  // total TOUTES PÉRIODES, le comparer à « dernier mois vs préc. » était incohérent.
  // Les variations mensuelles restent dans la Comparaison et les graphiques ci-dessous.

  // Série complète (toutes les factures datées) pour le graphique vedette avec sélecteur de période.
  const revenuePoints = fullMonths.map((m) => ({
    label: monthLabel(m),
    ca: monthAgg.get(m)?.tot ?? 0,
    paid: monthAgg.get(m)?.paid ?? 0,
  }));
  const hasRevenue = revenuePoints.length >= 2 && revenuePoints.some((p) => p.ca > 0);

  // ── Comparaison de période (fenêtre glissante vs période précédente ou N-1) ──
  const monthCount = new Map<string, number>();
  for (const iv of data.invoices) {
    if (iv.status === "brouillon" || iv.status === "annulee") continue; // brouillons non émis → exclus, comme le CA
    const k = invMonth(iv);
    if (k) monthCount.set(k, (monthCount.get(k) ?? 0) + 1);
  }
  const now = new Date();
  const keyOf = (dt: Date) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
  const curWindow = monthsEndingAt(keyOf(now), cmpMonths);
  const compEndDate =
    cmpAgainst === "prev"
      ? new Date(now.getFullYear(), now.getMonth() - cmpMonths, 1)
      : new Date(now.getFullYear() - 1, now.getMonth(), 1);
  const compWindow = monthsEndingAt(keyOf(compEndDate), cmpMonths);
  const sumWindow = (keys: string[]) =>
    keys.reduce(
      (acc, k) => ({
        tot: acc.tot + (monthAgg.get(k)?.tot ?? 0),
        paid: acc.paid + (monthAgg.get(k)?.paid ?? 0),
        count: acc.count + (monthCount.get(k) ?? 0),
      }),
      { tot: 0, paid: 0, count: 0 },
    );
  const cmpCur = sumWindow(curWindow);
  const cmpPrev = sumWindow(compWindow);
  const pctDelta = (a: number, b: number): number | null => (b > 0 ? ((a - b) / b) * 100 : null);
  const cmpChart = curWindow.map((k, i) => ({
    label: monthLabel(k),
    actuel: monthAgg.get(k)?.tot ?? 0,
    compare: monthAgg.get(compWindow[i])?.tot ?? 0,
  }));
  const myLabel = (k: string) => `${monthLabel(k)} ${k.slice(2, 4)}`;
  const rangeLabel = (w: string[]) => (w.length === 1 ? myLabel(w[0]) : w.length ? `${myLabel(w[0])} → ${myLabel(w[w.length - 1])}` : "");
  const curRange = rangeLabel(curWindow);
  const compRange = rangeLabel(compWindow);

  const statusData = [
    { name: "Payé", value: byStatus.payee, color: COLORS.green },
    { name: "En attente", value: byStatus.attente, color: COLORS.amber },
    { name: "En retard", value: byStatus.retard, color: COLORS.rose },
    // Brouillons exclus : pas encore facturés, comme le total du CA (la légende fait le total).
  ].filter((d) => d.value > 0);

  // CA par créateur — « facturé » = hors brouillons, comme le KPI et la courbe.
  const caByCreator = new Map<string, number>();
  for (const iv of data.invoices) {
    if (iv.status === "brouillon" || iv.status === "annulee") continue;
    const key = iv.creator || "—";
    caByCreator.set(key, (caByCreator.get(key) ?? 0) + htOf(iv));
  }
  const topCreators = [...caByCreator.entries()]
    .map(([name, ca]) => ({ name: titleCase(name), ca }))
    .sort((a, b) => b.ca - a.ca)
    .slice(0, 8);

  // Abonnés par créateur (tous réseaux, comme le Roster)
  const followersData = data.creators
    .map((c) => ({ name: titleCase(c.name), followers: followersOf(c) }))
    .filter((d) => d.followers > 0)
    .sort((a, b) => b.followers - a.followers)
    .slice(0, 8);

  // Factures réellement émises (hors brouillons), pour l'indication de la carte CA.
  const issuedCount = data.invoices.filter((iv) => iv.status !== "brouillon" && iv.status !== "annulee").length;

  return (
    <div className="space-y-4">
      {/* KPIs */}
      <div className="tuiles grid grid-cols-2 gap-x-4 gap-y-5 rounded-[20px] bg-surface p-5 sm:p-6 lg:grid-cols-4">
        {money && (
          <>
            <StatCard
              icon={Receipt}
              label="Facturé HT"
              value={formatEuro(totalCA)}
              hint={`${issuedCount} facture${issuedCount > 1 ? "s" : ""} émise${issuedCount > 1 ? "s" : ""}, toutes périodes`}
            />
            <StatCard
              icon={Wallet}
              label="Encaissé HT"
              value={formatEuro(byStatus.payee)}
              hint="payé, toutes périodes"
            />
            <StatCard icon={Clock} label="En attente HT" value={formatEuro(byStatus.attente + byStatus.retard)} hint="à suivre" />
          </>
        )}
        <StatCard
          icon={Users}
          label="Créateurs actifs"
          value={`${activeCreators}`}
          delta={snapDelta(activeCreators, "activeCreators")}
          lastValue={prevSnap ? String(prevSnap.activeCreators) : undefined}
          compareLabel={prevLbl ? `vs ${prevLbl}` : undefined}
          hint={`${data.creators.length} au total`}
        />
        <StatCard
          icon={TrendingUp}
          label="Abonnés cumulés"
          value={fmtK(totalFollowers)}
          delta={snapDelta(totalFollowers, "totalFollowers")}
          lastValue={prevSnap ? fmtK(prevSnap.totalFollowers) : undefined}
          compareLabel={prevLbl ? `vs ${prevLbl}` : undefined}
          hint="tous créateurs"
        />
        <StatCard
          icon={Activity}
          label="Engagement moyen"
          value={`${avgEr.toFixed(1).replace(".", ",")} %`}
          delta={snapDelta(avgEr, "avgEr")}
          lastValue={prevSnap ? `${prevSnap.avgEr.toFixed(1).replace(".", ",")} %` : undefined}
          compareLabel={prevLbl ? `vs ${prevLbl}` : undefined}
          hint={`${erVals.length} mesuré${erVals.length > 1 ? "s" : ""}`}
        />
        <StatCard
          icon={FileText}
          label="Briefs"
          value={`${data.briefs}`}
          delta={snapDelta(data.briefs, "briefs")}
          lastValue={prevSnap ? String(prevSnap.briefs) : undefined}
          compareLabel={prevLbl ? `vs ${prevLbl}` : undefined}
          hint={`${data.ideas} idées · ${data.todos} à faire`}
        />
        <StatCard icon={ContactIcon} label="Contacts" value={`${data.contacts}`} hint="réseau agence" />
      </div>

      {/* Comparaison de période */}
      {money && (
      <div className="rounded-[20px] bg-surface p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="text-sm font-medium text-foreground">Comparaison</div>
          <div className="flex flex-wrap items-center gap-2">
            <Tabs
              size="sm"
              label="Durée de comparaison"
              items={([1, 3, 6, 12] as const).map((n) => ({ value: String(n), label: n === 1 ? "1 mois" : `${n} mois` }))}
              value={String(cmpMonths)}
              onValueChange={(v) => setCmpMonths(Number(v) as 1 | 3 | 6 | 12)}
            />
            <Tabs
              size="sm"
              label="Comparer avec"
              items={[
                { value: "prev", label: "Avant" },
                { value: "year", label: "L'an dernier" },
              ]}
              value={cmpAgainst}
              onValueChange={(v) => setCmpAgainst(v as "prev" | "year")}
            />
          </div>
        </div>

        <div className="mt-2 text-[12px] text-faint">
          <span className="font-medium text-muted-foreground">{curRange}</span>, comparé à <span className="font-medium text-muted-foreground">{compRange}</span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 iphone:grid-cols-3 iphone:gap-1.5 sm:grid-cols-3">
          <CompareCard label="Facturé HT" current={formatEuro(cmpCur.tot)} previous={formatEuro(cmpPrev.tot)} delta={pctDelta(cmpCur.tot, cmpPrev.tot)} prevLbl={cmpAgainst === "year" ? "L'an dernier" : "Avant"} />
          <CompareCard label="Encaissé HT" current={formatEuro(cmpCur.paid)} previous={formatEuro(cmpPrev.paid)} delta={pctDelta(cmpCur.paid, cmpPrev.paid)} prevLbl={cmpAgainst === "year" ? "L'an dernier" : "Avant"} />
          <CompareCard label="Factures" current={String(cmpCur.count)} previous={String(cmpPrev.count)} delta={pctDelta(cmpCur.count, cmpPrev.count)} prevLbl={cmpAgainst === "year" ? "L'an dernier" : "Avant"} />
        </div>

        {cmpMonths > 1 && cmpCur.tot === 0 && cmpPrev.tot === 0 && (
          <p className="mt-5 text-[13px] text-muted-foreground">Pas encore de facture sur ces périodes : la courbe apparaîtra avec la première.</p>
        )}
        {cmpMonths > 1 && (cmpCur.tot > 0 || cmpPrev.tot > 0) && (
          <>
            <div className="mb-2 mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-4 rounded-full" style={{ background: COLORS.primary }} /> Période actuelle
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-4 rounded-full" style={{ background: COLORS.slate }} /> Comparaison
              </span>
              <span className="text-faint">· Facturé</span>
            </div>
            <ChartContainer config={{}} className="h-[240px]">
              <AreaChart data={cmpChart} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="cmpGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={COLORS.primary} stopOpacity={0.2} />
                    <stop offset="100%" stopColor={COLORS.primary} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="4 10" stroke="var(--color-border)" strokeOpacity={0.6} vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--faint)" }} tickMargin={10} interval="preserveStartEnd" minTickGap={16} />
                <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--faint)" }} tickFormatter={(v) => fmtK(Number(v))} width={52} />
                <Tooltip content={<ChartTooltip unit=" €" />} cursor={{ stroke: COLORS.primary, strokeWidth: 1, strokeOpacity: 0.4 }} />
                <Area type="monotone" dataKey="compare" name="Comparaison" stroke={COLORS.slate} strokeWidth={2} strokeDasharray="5 4" fill="transparent" dot={false} />
                <Area type="monotone" dataKey="actuel" name="Période actuelle" stroke={COLORS.primary} strokeWidth={2.5} fill="url(#cmpGrad)" dot={false} activeDot={{ r: 4, fill: COLORS.primary, stroke: "var(--color-surface)", strokeWidth: 2 }} />
              </AreaChart>
            </ChartContainer>
          </>
        )}
      </div>
      )}

      {/* Vedette « glass » : CA facturé par mois (gros chiffre + tendance) */}
      {money && hasRevenue && (
        <Suspense fallback={<div className="h-[320px] animate-pulse rounded-2xl bg-panel/50" />}>
          <GlassStatChart
            title="Chiffre d'affaires facturé HT"
            subtitle="Par mois d'émission, vue d'ensemble"
            points={revenuePoints.map((p) => ({ label: p.label, value: p.ca }))}
            format={(n) => formatEuro(n)}
            height={200}
            compareLabel="vs mois préc."
          />
        </Suspense>
      )}

      {/* Graphique détaillé : facturé vs encaissé + sélecteur de période */}
      {money && hasRevenue && <RevenueChart points={revenuePoints} />}

      {/* Graphiques */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* CA par statut */}
        {money && (
        <ChartCard title="Répartition du CA HT" subtitle="Par statut de facture">
          {statusData.length === 0 ? (
            <div className="grid h-[240px] place-items-center text-sm text-faint">Aucune facture</div>
          ) : (
            <>
              <div className="relative">
                <ChartContainer config={{}} className="h-[240px]">
                  <PieChart>
                    <Tooltip content={<ChartTooltip unit=" €" />} />
                    <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={62} outerRadius={92} paddingAngle={3} cornerRadius={6} strokeWidth={0}>
                      {statusData.map((d) => (
                        <Cell key={d.name} fill={d.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ChartContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <div className="text-[12px] font-medium text-muted-foreground">Total</div>
                  <div className="text-lg font-medium tracking-tight text-foreground">{formatEuro(totalCA)}</div>
                </div>
              </div>
              <div className="mt-1 flex flex-wrap justify-center gap-x-4 gap-y-1.5">
                {statusData.map((d) => (
                  <span key={d.name} className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: d.color }} /> {d.name} · {formatEuro(d.value)}
                  </span>
                ))}
              </div>
            </>
          )}
        </ChartCard>
        )}

        {/* Top créateurs par CA */}
        {money && (
        <ChartCard title="Top créateurs · CA facturé HT" subtitle="8 premiers par montant facturé">
          {topCreators.length === 0 ? (
            <div className="grid h-[260px] place-items-center text-sm text-faint">Aucune donnée</div>
          ) : (
            <ChartContainer config={{}} className="h-[260px]">
              <BarChart data={topCreators} layout="vertical" margin={{ top: 4, right: 44, left: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id="topGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor={COLORS.primary} stopOpacity={0.55} />
                    <stop offset="100%" stopColor={COLORS.primary} stopOpacity={1} />
                  </linearGradient>
                </defs>
                <CartesianGrid horizontal={false} stroke="var(--color-border)" strokeDasharray="4 8" strokeOpacity={0.6} />
                <XAxis type="number" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--faint)" }} tickFormatter={(v) => fmtK(Number(v))} />
                <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--faint)" }} tickFormatter={(v) => String(v).split(" ")[0]} width={70} />
                <Tooltip content={<ChartTooltip unit=" €" />} cursor={{ fill: "rgba(148,163,184,0.1)" }} />
                <Bar dataKey="ca" fill="url(#topGrad)" radius={[0, 7, 7, 0]} maxBarSize={26}>
                  <LabelList dataKey="ca" position="right" formatter={(v) => fmtK(Number(v))} style={{ fontSize: 12, fontWeight: 600, fill: "var(--faint)" }} />
                </Bar>
              </BarChart>
            </ChartContainer>
          )}
        </ChartCard>
        )}

        {/* Abonnés par créatrice */}
        <ChartCard title="Abonnés par créateur" subtitle="8 plus grosses audiences">
          {followersData.length === 0 ? (
            <div className="grid h-[260px] place-items-center text-sm text-faint">Aucune donnée</div>
          ) : (
            <ChartContainer config={{}} className="h-[260px]">
              <BarChart data={followersData} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="folGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={COLORS.indigo} stopOpacity={0.95} />
                    <stop offset="100%" stopColor={COLORS.indigo} stopOpacity={0.45} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="4 8" strokeOpacity={0.6} />
                <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--faint)" }} tickFormatter={(v) => String(v).split(" ")[0]} interval={0} angle={-35} textAnchor="end" height={52} />
                <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--faint)" }} tickFormatter={(v) => fmtK(Number(v))} width={52} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(148,163,184,0.1)" }} />
                <Bar dataKey="followers" name="Abonnés" fill="url(#folGrad)" radius={[7, 7, 0, 0]} maxBarSize={56} />
              </BarChart>
            </ChartContainer>
          )}
        </ChartCard>
      </div>
    </div>
  );
}
