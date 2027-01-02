import { useStickyState } from "@/lib/useStickyState";
import { TONE_PILL } from "@/lib/statusTone";
import { fmtCompact } from "@/lib/timeSeries";
import { useMemo, useState } from "react";
import { Activity, ChevronLeft, TrendingUp, TrendingDown, Users } from "@/components/icons";

import CarteCourbe, { Courbe } from "@/components/ui/carte-courbe";
import { CarteTotal } from "@/components/ui/carte-total";
import { FilterPanel } from "@/components/ui/filter-panel";
import { GroupeChiffres, LigneChiffre } from "@/components/ui/lignes-chiffres";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { useCreators } from "@/lib/useCreators";
import { RetourFiche } from "@/components/mobile/retour-fiche";
import { glisser } from "@/lib/glisser";
import { useIsPhone } from "@/lib/iosUi";
import { useAppState, type AppState } from "@/lib/appState";
import { SelectField } from "@/components/ui/form";
import { Select, SelectTrigger, SelectContent, SelectItem } from "@/components/ui/select";
import { cn, titleCase } from "@/lib/utils";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { Tabs } from "@/components/ui/animated-tabs";
import { localeOf, useLang, useT } from "@/lib/i18n";
import { fmtDayAny } from "@/lib/dates";
import { EmptyState } from "@/components/ui/empty-state";
import { TitreFeuille } from "@/components/ui/titre-feuille";
import { LoadingRows } from "@/components/ui/loading";
import { TitreChamp } from "@/components/ui/titre-champ";

/**
 * Suivi engagement — page dédiée à l'ÉVOLUTION des mesures enregistrées dans
 * Créateurs → Engagement (blob `engagementHistory`) : taux d'engagement, abonnés
 * et volume d'interactions dans le temps, par créateur et par plateforme.
 * Lecture seule : les mesures s'ajoutent/s'éditent depuis le calculateur.
 */

export type SuiviEntry = {
  id: string;
  date: string; // jj/mm/aaaa
  creator: string;
  creatorId?: string;
  platform: string;
  platformLabel: string;
  er: string; // "3,98 %"
  verdict: string;
  detail: string;
  vals: Record<string, string>;
  followers: string;
};
type HistEntry = SuiviEntry;

function num(v: string | undefined): number {
  const n = Number(String(v ?? "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}
function parseEr(s: string): number {
  const n = parseFloat(String(s ?? "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}
/** "04/07/2026" → timestamp (tri chronologique). */
function frTime(s: string): number {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec((s ?? "").trim());
  if (!m) return 0;
  const y = m[3].length === 2 ? "20" + m[3] : m[3];
  return new Date(Number(y), Number(m[2]) - 1, Number(m[1])).getTime();
}
/** "jj/mm/aaaa" → "aaaa-mm" (regroupement par mois). */
function ymOf(s: string): string {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec((s ?? "").trim());
  if (!m) return "";
  const y = m[3].length === 2 ? "20" + m[3] : m[3];
  return `${y}-${m[2].padStart(2, "0")}`;
}
function ymLabel(ym: string): string {
  const [y, mo] = ym.split("-").map(Number);
  if (!y || !mo) return ym;
  const s = new Date(y, mo - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
/** Somme des interactions d'une entrée (tout sauf les clés de base). */
function interactionsOf(h: HistEntry): number {
  return Object.entries(h.vals ?? {})
    .filter(([k]) => !["views", "reach", "posts"].includes(k))
    .reduce((a, [, v]) => a + num(v), 0);
}

const PLATFORM_LABELS: Record<string, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
  x: "X",
  snapchat: "Snapchat",
};

/** Petit bouton vers la page Engagement (où l'on enregistre les mesures). */
function OpenEngagementButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "engagement" }))}
      className="mt-3 inline-flex items-center rounded-full border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover"
    >
      Ouvrir Engagement
    </button>
  );
}

/**
 * Panneau réutilisable : côté AGENCE (sélecteur de créateur) et côté ESPACE
 * CRÉATEUR (`lockedCreator` = verrouillé sur soi, entries déjà filtrées par la
 * fonction serveur — un créateur ne voit jamais les mesures des autres).
 */
export function SuiviPanel({ entries, lockedCreator, initialCreator, sansTitre }: { entries: SuiviEntry[]; lockedCreator?: string; initialCreator?: string; /** La page porte déjà le nom du créateur. */ sansTitre?: boolean }) {
  const t = useT();
  const lang = useLang();
  const telephone = useIsPhone();
  // Taux « 3,98 % » en français, « 3.98% » en anglais.
  const pctFmt = (v: unknown) => (lang === "en" ? `${String(v ?? "")}%` : `${String(v ?? "").replace(".", ",")} %`);
  // Sélecteur créateur (ceux qui ont au moins une mesure)
  const creatorNames = useMemo(() => [...new Set(entries.map((h) => h.creator))], [entries]);
  const [selCreator, setSelCreator] = useState(initialCreator ?? "");
  const creator = lockedCreator || selCreator || creatorNames[0] || "";
  const sameCreator = (h: HistEntry) => h.creator.trim().toLowerCase() === creator.trim().toLowerCase();

  // Plateformes disponibles pour ce créateur
  const platforms = useMemo(
    () => [...new Set(entries.filter(sameCreator).map((h) => h.platform))],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, creator],
  );
  const [selPlatform, setSelPlatform] = useState("");
  const platform = platforms.includes(selPlatform) ? selPlatform : platforms[0] || "";

  // Série chronologique du créateur × plateforme.
  // `entries` est dans l'ordre du blob (récent en tête). À date ÉGALE, on veut
  // que la mesure la plus récente (index le plus faible) soit le DERNIER point →
  // tri par date croissante puis par index décroissant.
  const points = useMemo(() => {
    return entries
      .filter((h) => sameCreator(h) && h.platform === platform)
      .map((h, i) => ({
        label: h.date.slice(0, 5),
        full: h.date,
        t: frTime(h.date),
        i,
        er: parseEr(h.er),
        followers: num(h.followers),
        interactions: interactionsOf(h),
        verdict: h.verdict,
      }))
      .sort((a, b) => a.t - b.t || b.i - a.i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, creator, platform]);

  const jour = (d: string) => fmtDayAny(d, localeOf(lang)) || d;
  const record = Math.max(0, ...points.map((x) => x.er));

  // Créateur, sur téléphone, un seul réseau : « Mes statistiques », juste au-dessus, montre déjà ces courbes.
  const seulesMesures = telephone && !!lockedCreator && !sansTitre && platforms.length <= 1;

  if (entries.length === 0)
    return (
      <div className="rounded-[24px] bg-surface p-8 text-center">
        <Activity className="mx-auto h-8 w-8 text-faint" />
        <div className="mt-3 text-sm font-medium text-foreground">{t("Pas encore de mesures")}</div>
        <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
          {lockedCreator
            ? t("Ton évolution apparaîtra ici dès que l'agence aura enregistré tes premières mesures d'engagement.")
            : t("Aucune mesure pour l'instant. Enregistre-en une depuis la page Engagement.")}
        </p>
        {!lockedCreator && <OpenEngagementButton />}
      </div>
    );

  return (
    <div className="space-y-4">
      {/* Sélecteurs (le créateur connecté est verrouillé sur lui-même) */}
      <div className="flex flex-wrap items-end justify-between gap-3 empty:hidden">
        {!lockedCreator ? (
          <div className="w-full sm:max-w-xs">
            <SelectField
              label="Créateur"
              value={creator}
              onChange={(v) => {
                setSelCreator(v);
                setSelPlatform("");
              }}
              options={creatorNames.map((n) => ({ value: n, label: titleCase(n) }))}
            />
          </div>
        ) : sansTitre || seulesMesures ? null : (
          <div className="text-sm font-semibold text-foreground">{t("Ton évolution")}</div>
        )}
        {platforms.length > 1 && (
          <Tabs
            label={t("Plateforme")}
            value={platform}
            onValueChange={setSelPlatform}
            items={platforms.map((pk) => ({ value: pk, label: PLATFORM_LABELS[pk] ?? pk, icon: <PlatformIcon platform={pk} className="h-4 w-4" /> }))}
          />
        )}
      </div>

      {!seulesMesures && (<>
      {/* Le taux d'abord : c'est lui que les marques regardent. Puis l'audience et ce qu'elle fait. */}
      <CarteCourbe
        titre={t("Taux d'engagement")}
        droite={record > (points[points.length - 1]?.er ?? 0) ? <span className="font-normal text-muted-foreground">{t("Record : {taux}", { taux: pctFmt(record) })}</span> : undefined}
        points={points.map((x) => ({ label: jour(x.full), t: x.t, value: x.er }))}
        format={(n) => pctFmt(n)}
        ecartFormat={(n) => `${lang === "en" ? n.toFixed(2) : n.toFixed(2).replace(".", ",")} pt`}
        hauteur={170}
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <CarteCourbe titre={t("Abonnés")} points={points.filter((x) => x.followers > 0).map((x) => ({ label: jour(x.full), t: x.t, value: x.followers }))} format={fmtCompact} />
        <CarteCourbe titre={t("Interactions sur 30 jours")} points={points.filter((x) => x.interactions > 0).map((x) => ({ label: jour(x.full), t: x.t, value: x.interactions }))} format={fmtCompact} />
      </div>
      </>)}

      {/* Détail des mesures */}
      <div className="rounded-[24px] bg-surface p-5">
        <div className="mb-3 text-[14px] font-semibold">{t("Mesures enregistrées")}</div>
        {/* Liste à filets ; sur téléphone, le détail passe sous la date (plus de colonne écrasée). */}
        <div className="divide-y divide-border border-t border-border">
          {points
            .slice()
            .reverse()
            .map((x, i) => (
              <div key={`${x.full}-${i}`} className="flex items-center gap-3 py-2.5">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-3">
                  <span className="shrink-0 text-[12px] font-medium tabular-nums text-foreground sm:w-24">{fmtDayAny(x.full, localeOf(lang)) || x.full}</span>
                  {/* Interactions ou abonnés absents de la mesure : rien plutôt qu'un « 0 » trompeur. */}
                  <span className="min-w-0 truncate text-[12px] text-muted-foreground">
                    {[
                      x.interactions > 0 ? t("{n} interactions", { n: fmtCompact(x.interactions) }) : "",
                      x.followers > 0 ? t("{n} abonnés", { n: fmtCompact(x.followers) }) : "",
                    ].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="shrink-0 text-[14px] font-semibold tabular-nums">{pctFmt(x.er)}</span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                    x.verdict === "Moyen" ? TONE_PILL.closed : TONE_PILL.ok,
                  )}
                >
                  {t(x.verdict)}
                </span>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Vue « TOUS les créateurs » : une ligne par créateur mesuré (sur sa mesure la
 * plus récente, toutes plateformes confondues) — dernier taux + tendance,
 * abonnés, nombre de mesures, meilleur taux. Triable ; clic → ouvre le détail.
 */
type Row = { creator: string; platform: string; lastEr: number; dEr: number | null; followers: number; measures: number; bestEr: number; verdict: string };
type SortKey = "lastEr" | "followers" | "measures" | "bestEr";
const TRIS: { value: SortKey; label: string }[] = [
  { value: "lastEr", label: "Taux" },
  { value: "followers", label: "Abonnés" },
  { value: "measures", label: "Mesures" },
  { value: "bestEr", label: "Record" },
];
const taux = (n: number) => `${String(n).replace(".", ",")} %`;

/** Téléphone : le taux moyen mois par mois, sans répéter le grand chiffre du haut. */
function CourbeRoster({ points }: { points: { label: string; value: number }[] }) {
  const [actif, setActif] = useState<number | null>(null);
  const baisse = points[points.length - 1].value < points[0].value;
  return (
    <section className="rounded-[20px] border border-border bg-surface p-4">
      <h2 className="text-[15px] text-muted-foreground">Mois par mois</h2>
      <Courbe
        points={points}
        couleur={baisse ? "var(--danger)" : undefined}
        actif={actif}
        onActif={setActif}
        bulle={(i) => `${points[i].label} : ${taux(points[i].value)}`}
        label="Taux d'engagement moyen, mois par mois"
      />
    </section>
  );
}

function AllCreatorsPanel({ entries, onOpen, period, setPeriod, visible }: { entries: SuiviEntry[]; onOpen: (creator: string) => void; period: string; setPeriod: (p: string) => void; visible: boolean }) {
  const telephone = useIsPhone();
  const creators = useCreators();
  const [sort, setSort] = useState<SortKey>("lastEr");
  // `period` ("" = toutes périodes ; sinon "aaaa-mm") vit dans le parent : conservé au retour de la vue « Un créateur ».
  // Périodes disponibles (mois présents dans les mesures), récent d'abord.
  const periods = useMemo(() => [...new Set(entries.map((h) => ymOf(h.date)).filter(Boolean))].sort((a, b) => b.localeCompare(a)), [entries]);
  const rows = useMemo<Row[]>(() => {
    const names = [...new Set(entries.map((h) => h.creator))];
    return names.map((name) => {
      const allMine = entries.filter((h) => h.creator.trim().toLowerCase() === name.trim().toLowerCase());
      const mine = allMine.filter((h) => !period || ymOf(h.date) === period);
      if (mine.length === 0) return null; // aucun relevé sur la période → exclu
      // Plus récente = date la plus grande, puis index le plus faible (blob = récent en tête).
      const ordered = mine.map((h, i) => ({ h, i, t: frTime(h.date) })).sort((a, b) => b.t - a.t || a.i - b.i);
      const latest = ordered[0].h;
      // Δ vs mesure précédente SUR LA MÊME plateforme que la dernière.
      const samePlat = ordered.filter((x) => x.h.platform === latest.platform);
      // Mois choisi : la mesure précédente peut être d'un mois antérieur → on la cherche dans
      // TOUS les relevés du créateur (même plateforme), à une date strictement antérieure.
      const latestT = frTime(latest.date);
      const prev = period
        ? allMine
            .map((h, i) => ({ h, i, t: frTime(h.date) }))
            .filter((x) => x.h.platform === latest.platform && x.t < latestT)
            .sort((a, b) => b.t - a.t || a.i - b.i)[0]?.h
        : samePlat[1]?.h;
      const dEr = prev ? Math.round((parseEr(latest.er) - parseEr(prev.er)) * 100) / 100 : null;
      // Abonnés CUMULÉS = somme du dernier relevé de CHAQUE plateforme du créateur.
      const seenPlat = new Set<string>();
      let cumFollowers = 0;
      for (const { h } of ordered) {
        if (seenPlat.has(h.platform)) continue;
        seenPlat.add(h.platform);
        cumFollowers += num(h.followers);
      }
      return {
        creator: name,
        platform: latest.platform,
        lastEr: parseEr(latest.er),
        dEr,
        followers: cumFollowers,
        measures: mine.length,
        bestEr: Math.max(...mine.map((h) => parseEr(h.er))),
        verdict: latest.verdict,
      };
    }).filter((r): r is Row => r !== null).sort((a, b) => b[sort] - a[sort]);
  }, [entries, sort, period]);

  const avgEr = rows.length ? Math.round((rows.reduce((a, r) => a + r.lastEr, 0) / rows.length) * 100) / 100 : 0;
  const bestGlobal = rows.length ? Math.max(...rows.map((r) => r.bestEr)) : 0;

  // Tendance : taux d'engagement moyen du ROSTER par mois (toutes plateformes/créateurs).
  const erTrend = useMemo(() => {
    const byMonth = new Map<string, { sum: number; n: number }>();
    for (const e of entries) {
      const key = ymOf(e.date);
      if (!key) continue;
      const er = parseEr(e.er);
      if (!(er > 0)) continue;
      const rec = byMonth.get(key) ?? { sum: 0, n: 0 };
      rec.sum += er;
      rec.n += 1;
      byMonth.set(key, rec);
    }
    return [...byMonth.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      // Mois choisi dans « Période » → la courbe s'arrête à ce mois (gros chiffre + évolution = ce mois).
      .filter(([key]) => !period || key <= period)
      .map(([key, r]) => {
        const [y, mo] = key.split("-").map(Number);
        const label = new Date(y, mo - 1, 1).toLocaleDateString("fr-FR", { month: "short", year: "numeric" });
        return { label, value: Math.round((r.sum / r.n) * 100) / 100 };
      });
  }, [entries, period]);
  const th = (k: SortKey, label: string, align = "text-right") => (
    <th className={cn("px-4 pb-1", align)}>
      <button type="button" onClick={() => setSort(k)} className={cn("inline-flex items-center gap-1 transition-colors hover:text-foreground", sort === k ? "text-foreground" : "")}>
        {label}{sort === k && <TrendingDown className="h-3 w-3" />}
      </button>
    </th>
  );

  if (telephone)
    return (
      <div className="flex flex-col gap-5">
        {/* Page gardée ouverte derrière un autre onglet du roster : elle ne pose rien dans la barre du titre. */}
        {visible && entries.length > 0 && (
          <FilterPanel
            groups={[
              { id: "periode", label: "Période", value: period, onChange: setPeriod, options: [{ value: "", label: "Dernière mesure" }, ...periods.map((p) => ({ value: p, label: ymLabel(p) }))] },
              { id: "tri", label: "Trier par", value: sort, onChange: (v) => setSort(v as SortKey), options: TRIS },
            ]}
            activeCount={(period ? 1 : 0) + (sort === "lastEr" ? 0 : 1)}
            onClear={() => { setPeriod(""); setSort("lastEr"); }}
          />
        )}
        {rows.length === 0 ? (
          <EmptyState icon={Activity} title={period ? "Aucune mesure ce mois-là" : "Aucune mesure"} action={{ label: "Ouvrir Engagement", onClick: () => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "engagement" })) }} />
        ) : (
          <>
            <CarteTotal
              label="Engagement moyen"
              valeur={taux(avgEr)}
              note={period ? ymLabel(period) : undefined}
              blocs={[{ label: "Créateurs suivis", valeur: String(rows.length) }, { label: "Meilleur taux", valeur: taux(bestGlobal) }]}
            />
            {erTrend.length > 1 && <CourbeRoster points={erTrend} />}
            <GroupeChiffres titre="Par créateur" retrait="68px">
              {rows.map((r) => (
                <LigneChiffre
                  key={r.creator}
                  avant={<CreatorAvatar name={r.creator} photoUrl={creators.find((c) => c.name.trim().toLowerCase() === r.creator.trim().toLowerCase())?.photo_url} className="h-10 w-10 shrink-0 rounded-[12px] text-[13px]" />}
                  titre={titleCase(r.creator)}
                  detail={[PLATFORM_LABELS[r.platform] ?? r.platform, sort === "measures" ? `${r.measures} mesure${r.measures > 1 ? "s" : ""}` : sort === "bestEr" ? `record ${taux(r.bestEr)}` : r.followers > 0 ? `${fmtCompact(r.followers)} abonnés` : ""].filter(Boolean).join(" · ")}
                  valeur={taux(r.lastEr)}
                  sous={r.dEr ? `${r.dEr > 0 ? "+" : ""}${String(r.dEr).replace(".", ",")} pt` : undefined}
                  onClick={() => onOpen(r.creator)}
                />
              ))}
            </GroupeChiffres>
          </>
        )}
      </div>
    );

  return (
    <div className="space-y-4">
      {/* Filtre par période (mois/année) */}
      <div className="flex items-center gap-2">
        <span className="text-[12px] font-medium text-muted-foreground"><TitreChamp>Période</TitreChamp></span>
        <Select value={period || "__all__"} onValueChange={(v) => setPeriod(v === "__all__" ? "" : v)}>
          <SelectTrigger className="h-10 w-auto min-w-[240px] rounded-lg bg-surface text-[12px]" placeholder="Toutes périodes (dernière mesure)" />
          <SelectContent>
            <SelectItem index={0} value="__all__">
              Toutes périodes (dernière mesure)
            </SelectItem>
            {periods.map((p, i) => (
              <SelectItem key={p} index={i + 1} value={p}>
                {ymLabel(p)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="tuiles grid grid-cols-2 gap-x-4 gap-y-5 rounded-[24px] bg-surface p-5 sm:p-6 sm:grid-cols-3">
        {[
          { l: "Créateurs suivis", v: String(rows.length), icon: Users },
          { l: "Moyenne des dernières mesures", v: `${String(avgEr).replace(".", ",")} %`, icon: Activity },
          { l: "Meilleur taux", v: rows.length ? `${String(bestGlobal).replace(".", ",")} %` : "—", icon: TrendingUp },
        ].map((c) => (
          <div key={c.l} className="flex min-w-0 flex-col px-1 py-1 last:col-span-2 sm:last:col-span-1">
            <div className="flex items-start gap-1.5 text-[12px] text-muted-foreground sm:text-[13px]"><c.icon className="mt-px h-3.5 w-3.5 shrink-0" /> <span className="min-w-0 break-words leading-snug sm:line-clamp-2">{c.l}</span></div>
            <div className="mt-auto whitespace-nowrap pt-2 text-[26px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-foreground sm:text-[36px]">{c.v}</div>
          </div>
        ))}
      </div>

      {/* Le taux moyen du roster, mois par mois */}
      {erTrend.length >= 1 && (
        <CarteCourbe
          titre="Taux d'engagement du roster"
          aide={period ? `La moyenne de toutes les mesures du mois, jusqu'à ${ymLabel(period).toLowerCase()}.` : "La moyenne de toutes les mesures du mois."}
          points={erTrend}
          format={(n) => `${n.toFixed(2).replace(".", ",")} %`}
          ecartFormat={(n) => `${n.toFixed(2).replace(".", ",")} pt`}
        />
      )}

      {rows.length === 0 ? (
        <div className="rounded-[20px] bg-surface px-6 py-10 text-center">
          <p className="text-[15px] font-medium text-foreground">{period ? "Aucune mesure sur cette période" : "Aucune mesure"}</p>
          <div><OpenEngagementButton /></div>
        </div>
      ) : (<>
      {/* Desktop : tableau */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] border-separate [border-spacing:0_10px] text-left">
          <thead>
            <tr className="text-[12px] font-medium text-muted-foreground">
              <th className="px-4 pb-1">Créateur</th>
              <th className="px-4 pb-1">Plateforme</th>
              {th("lastEr", "Dernier taux")}
              {th("followers", "Abonnés")}
              {th("measures", "Mesures")}
              {th("bestEr", "Meilleur")}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.creator} onClick={() => onOpen(r.creator)} className="cursor-pointer bg-surface shadow-sm transition-colors hover:bg-rowhover [&>td]:border-y [&>td]:border-border [&>td:first-child]:rounded-l-2xl [&>td:first-child]:border-l [&>td:last-child]:rounded-r-2xl [&>td:last-child]:border-r">
                <td className="px-4 py-3 text-[13px] font-semibold text-foreground">{titleCase(r.creator)}</td>
                <td className="px-4 py-3">
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
                    <PlatformIcon platform={r.platform} className="h-3.5 w-3.5" /> {PLATFORM_LABELS[r.platform] ?? r.platform}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex flex-col items-end">
                    <span className="text-sm font-semibold tabular-nums text-foreground">{String(r.lastEr).replace(".", ",")} %</span>
                    {r.dEr !== null && r.dEr !== 0 && (
                      <span className={cn("flex items-center gap-0.5 text-[10px] font-semibold", r.dEr > 0 ? "text-signaltext" : "text-dangertext")}>
                        {r.dEr > 0 ? <TrendingUp className="h-2.5 w-2.5" /> : <TrendingDown className="h-2.5 w-2.5" />}{r.dEr > 0 ? "+" : ""}{String(r.dEr).replace(".", ",")}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 text-right text-[13px] tabular-nums text-muted-foreground">{r.followers > 0 ? fmtCompact(r.followers) : "—"}</td>
                <td className="px-4 py-3 text-right text-[13px] tabular-nums text-muted-foreground">{r.measures}</td>
                <td className="px-4 py-3 text-right text-[13px] font-semibold tabular-nums text-foreground">{String(r.bestEr).replace(".", ",")} %</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-1 text-[11px] text-faint">Clique une ligne pour voir l'évolution détaillée du créateur.</p>
      </>)}
    </div>
  );
}

/** Page agence : tout l'historique (blob agence) — vue « Tous » ou détail d'un créateur. */
export function EngagementSuivi({ visible = true }: { visible?: boolean }) {
  const telephone = useIsPhone();
  const { data: hist, loading } = useAppState<HistEntry[]>(
    (s: AppState) => ((s["engagementHistory"] as HistEntry[]) ?? []),
  );
  const entries = useMemo(() => (hist ?? []).filter((h) => h.creator && h.creator !== "Calcul libre"), [hist]);
  const [view, setView] = useStickyState("evolution:vue", ["all", "one"] as const, "all");
  const [focus, setFocus] = useState<string | undefined>(undefined);
  // Filtre « Période » remonté ici : survit à l'aller-retour vers la vue « Un créateur ».
  const [period, setPeriod] = useState("");

  if (loading)
    return (
      <LoadingRows label="Chargement du suivi" />
    );

  // Téléphone : la liste, puis la page d'un créateur, avec le retour dans la barre du titre.
  if (telephone)
    return focus ? (
      <div className="flex flex-col gap-4">
        <RetourFiche label="Tous les créateurs" ouvert={visible} onClick={() => setFocus(undefined)}>
          <button type="button" onClick={() => glisser("arriere", () => setFocus(undefined))} className="-ml-1 flex min-h-11 items-center gap-0.5 self-start pr-3 text-[15px] font-medium text-primary"><ChevronLeft className="h-5 w-5" /> Tous les créateurs</button>
        </RetourFiche>
        <TitreFeuille>{titleCase(focus)}</TitreFeuille>
        <SuiviPanel key={focus} entries={entries} lockedCreator={focus} sansTitre />
      </div>
    ) : (
      <AllCreatorsPanel entries={entries} period={period} setPeriod={setPeriod} visible={visible} onOpen={(c) => glisser("avant", () => setFocus(c))} />
    );

  return (
    <div className="space-y-4">
      {/* Bascule Tous / Un créateur */}
      <Tabs
        label="Vue du suivi"
        value={view}
        onValueChange={(v) => setView(v as "all" | "one")}
        items={[
          { value: "all", label: "Tous les créateurs", icon: <Users className="h-4 w-4" /> },
          { value: "one", label: "Un créateur", icon: <Activity className="h-4 w-4" /> },
        ]}
      />

      {view === "all" ? (
        <AllCreatorsPanel entries={entries} period={period} setPeriod={setPeriod} visible={visible} onOpen={(c) => { setFocus(c); setView("one"); }} />
      ) : (
        // key = focus → re-monte avec le créateur cliqué pré-sélectionné
        <SuiviPanel key={focus ?? "one"} entries={entries} initialCreator={focus} />
      )}
    </div>
  );
}
