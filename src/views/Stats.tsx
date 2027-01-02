import { useRosterAudience } from "@/lib/rosterAudience";
import { useStickyState } from "@/lib/useStickyState";
import { useEffect, useRef, useState } from "react";
import { Users, TrendingUp, TrendingDown, FileText, Contact as ContactIcon, Activity } from "@/components/icons";

import CarteCourbe, { Courbe } from "@/components/ui/carte-courbe";
import { CarteParts, CarteRangs } from "@/components/ui/carte-rangs";
import { supabase } from "@/lib/supabase";
import { parseAmount, formatEuro, useAppState, mergeAppStateKey, getAppState, invalidateAppState, type AppState } from "@/lib/appState";
import { titleCase, cn } from "@/lib/utils";
import { invMonthKey, monthsBetween, monthLabel, fmtCompact } from "@/lib/timeSeries";
import { useLiveKey } from "@/lib/useLive";
import { getCache, setCache } from "@/lib/viewCache";
import { useIsFounder } from "@/lib/useFounder";
import { invoiceHT, type InvoiceDetailLike } from "@/lib/invoice";
import { parisDay } from "@/lib/compta";
import { StatCard } from "@/components/ui/stat-card";
import { Tabs } from "@/components/ui/animated-tabs";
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

const aller = (vue: string) => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: vue }));

const ouvrirCreateur = (nom: string) => () => aller(`creator:${nom}`);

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
    // Téléphone : une ligne par chiffre. Sur trois colonnes, « 10 650 € » passait à la ligne avant son « € ».
    <div className="rounded-[16px] border border-border bg-surface p-4 iphone:grid iphone:grid-cols-[minmax(0,1fr)_auto] iphone:items-baseline iphone:gap-x-3 iphone:rounded-none iphone:border-0 iphone:bg-transparent iphone:px-0 iphone:py-2.5">
      <div className="flex items-center justify-between gap-2 iphone:justify-start">
        <div className="text-[12px] font-medium text-muted-foreground iphone:text-[15px] iphone:font-normal iphone:text-foreground">{label}</div>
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
      <div className="mt-2 whitespace-nowrap text-2xl font-medium tracking-tight tabular-nums text-foreground iphone:mt-0 iphone:text-right iphone:text-[17px]">{current}</div>
      {/* Les dates sont écrites une fois, au-dessus des trois cartes. */}
      <div className="mt-1 text-[12px] text-faint iphone:col-span-2 iphone:mt-0.5 iphone:text-right iphone:text-[13px]">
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
  const [cmpDoigt, setCmpDoigt] = useState<number | null>(null);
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
        supabase.from("todos").select("id", { count: "exact", head: true }).not("done", "is", true),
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
        todos: td.count ?? 0,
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
  const moisAnnee = (k: string) => `${monthLabel(k)} ${k.slice(0, 4)}`;
  const revenuePoints = fullMonths.map((m) => ({ label: moisAnnee(m), value: monthAgg.get(m)?.tot ?? 0, second: monthAgg.get(m)?.paid ?? 0 }));
  const hasRevenue = revenuePoints.length >= 2 && revenuePoints.some((p) => p.value > 0);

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
    label: moisAnnee(k),
    value: monthAgg.get(k)?.tot ?? 0,
    second: monthAgg.get(compWindow[i])?.tot ?? 0,
  }));
  const myLabel = (k: string) => `${monthLabel(k)} ${k.slice(2, 4)}`;
  const rangeLabel = (w: string[]) => (w.length === 1 ? myLabel(w[0]) : w.length ? `${myLabel(w[0])} → ${myLabel(w[w.length - 1])}` : "");
  const curRange = rangeLabel(curWindow);
  const compRange = rangeLabel(compWindow);

  const parts = [
    { cle: "payee", nom: "Payé", valeur: byStatus.payee, couleur: "var(--pill-ok)" },
    { cle: "attente", nom: "En attente", valeur: byStatus.attente, couleur: "var(--pill-wait)" },
    { cle: "retard", nom: "En retard", valeur: byStatus.retard, couleur: "var(--pill-late)" },
    // Brouillons exclus : pas encore facturés, comme le total du CA (la légende fait le total).
  ].filter((d) => d.valeur > 0)
    .map((d) => ({ ...d, texte: formatEuro(d.valeur), onOpen: () => aller("facturation") }));

  // CA par créateur — « facturé » = hors brouillons, comme le KPI et la courbe.
  const caByCreator = new Map<string, number>();
  for (const iv of data.invoices) {
    if (iv.status === "brouillon" || iv.status === "annulee") continue;
    const key = iv.creator || "—";
    caByCreator.set(key, (caByCreator.get(key) ?? 0) + htOf(iv));
  }
  const topCreators = [...caByCreator.entries()]
    .map(([name, ca]) => ({ cle: name, nom: name === "—" ? "Sans créateur" : titleCase(name), valeur: ca, texte: formatEuro(ca), onOpen: name === "—" ? undefined : ouvrirCreateur(name) }))
    .filter((c) => c.valeur > 0)
    .sort((a, b) => b.valeur - a.valeur);

  // Abonnés par créateur (tous réseaux, comme le Roster)
  const followersData = data.creators
    .map((c) => ({ cle: c.name, nom: titleCase(c.name), valeur: followersOf(c), texte: fmtK(followersOf(c)), onOpen: ouvrirCreateur(c.name) }))
    .filter((d) => d.valeur > 0)
    .sort((a, b) => b.valeur - a.valeur);

  // Factures réellement émises (hors brouillons), pour l'indication de la carte CA.
  const issuedCount = data.invoices.filter((iv) => iv.status !== "brouillon" && iv.status !== "annulee").length;

  const deltaAbonnes = snapDelta(totalFollowers, "totalFollowers");

  return (
    <div className="space-y-4">
      {/* L'argent d'abord : combien, est-il rentré, et de qui il vient. Chaque ligne ouvre sa page. */}
      {money && (
        <div className={cn("grid grid-cols-1 gap-4", hasRevenue && "lg:grid-cols-2")}>
          {hasRevenue && (
            <CarteCourbe
              titre="Chiffre d'affaires HT"
              aide="Total facturé, sans les brouillons. Glisse le doigt sur la courbe pour lire chaque mois."
              mode="somme"
              points={revenuePoints}
              noms={["Facturé", "Encaissé"]}
              format={(n) => formatEuro(n)}
              hauteur={170}
            />
          )}
          <CarteParts titre="Où en est l'argent" aide="Toutes les factures émises, hors taxes et hors brouillons." valeur={formatEuro(totalCA)} detail={`${issuedCount} facture${issuedCount > 1 ? "s" : ""} émise${issuedCount > 1 ? "s" : ""}`} parts={parts} />
        </div>
      )}

      {/* Comparaison de période */}
      {money && (
      <div className="rounded-[24px] bg-surface p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <h3 className="text-[15px] font-normal text-muted-foreground">Comparaison</h3>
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

        <div className="mt-3 grid grid-cols-1 gap-3 iphone:grid-cols-1 iphone:gap-0 iphone:divide-y iphone:divide-border sm:grid-cols-3">
          <CompareCard label="Facturé HT" current={formatEuro(cmpCur.tot)} previous={formatEuro(cmpPrev.tot)} delta={pctDelta(cmpCur.tot, cmpPrev.tot)} prevLbl={cmpAgainst === "year" ? "L'an dernier" : "Avant"} />
          <CompareCard label="Encaissé HT" current={formatEuro(cmpCur.paid)} previous={formatEuro(cmpPrev.paid)} delta={pctDelta(cmpCur.paid, cmpPrev.paid)} prevLbl={cmpAgainst === "year" ? "L'an dernier" : "Avant"} />
          <CompareCard label="Factures" current={String(cmpCur.count)} previous={String(cmpPrev.count)} delta={pctDelta(cmpCur.count, cmpPrev.count)} prevLbl={cmpAgainst === "year" ? "L'an dernier" : "Avant"} />
        </div>

        {cmpMonths > 1 && cmpCur.tot === 0 && cmpPrev.tot === 0 && (
          <p className="mt-5 text-[13px] text-muted-foreground">Pas encore de facture sur ces périodes : la courbe apparaîtra avec la première.</p>
        )}
        {cmpMonths > 1 && (cmpCur.tot > 0 || cmpPrev.tot > 0) && (
          <>
            <div className="-mx-2 mt-6">
              <Courbe
                points={cmpChart}
                mode="somme"
                noms={["Facturé", cmpAgainst === "year" ? "L'an dernier" : "Avant"]}
                actif={cmpDoigt}
                onActif={setCmpDoigt}
                bulle={(n) => `${cmpChart[n].label} · ${formatEuro(cmpChart[n].value)}`}
                label={`Facturé : ${formatEuro(cmpCur.tot)}, comparé à ${formatEuro(cmpPrev.tot)}`}
              />
            </div>
          </>
        )}
      </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {money && (
          <CarteRangs
            titre="Chiffre d'affaires par créateur"
            aide="La part du créateur qui rapporte le plus. Au-dessus de 50 %, c'est risqué."
            valeur={topCreators.length ? `${Math.round((topCreators[0].valeur / (totalCA || 1)) * 100)} %` : "—"}
            detail={topCreators.length ? `vient de ${topCreators[0].nom}` : undefined}
            lignes={topCreators}
          />
        )}
        <CarteRangs
          titre="Abonnés"
          aide="Tous les réseaux de chaque créateur, comme dans le Roster."
          valeur={fmtK(totalFollowers)}
          detail={deltaAbonnes != null && prevLbl ? `${deltaAbonnes >= 0 ? "+" : "−"}${Math.abs(deltaAbonnes).toFixed(1).replace(".", ",")} % vs ${prevLbl}` : "tous créateurs"}
          lignes={followersData}
        />
      </div>

      <div className="tuiles grid grid-cols-2 gap-x-4 gap-y-5 rounded-[20px] bg-surface p-5 sm:p-6 lg:grid-cols-4">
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
    </div>
  );
}
