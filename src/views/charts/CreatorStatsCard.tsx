import { useMemo, useState } from "react";
import { Courbe } from "@/components/ui/carte-courbe";
import { HelpTip } from "@/components/ui/help-tip";
import { cn } from "@/lib/utils";
import { fmtCompact } from "@/lib/timeSeries";
import { EMPTY, fmtDayAny } from "@/lib/dates";
import { localeOf, useLang, useT, type Lang } from "@/lib/i18n";

/**
 * « Mes statistiques » : quatre chiffres (le dernier total), et la courbe de celui qu'on touche.
 * Mesures de l'agence, tous réseaux confondus.
 */

type Entry = { date: string; platform?: string; followers?: string; er?: string; vals?: Record<string, string> };
type MetricKey = "vues" | "abonnes" | "engagement" | "interactions";

const METRICS: { key: MetricKey; label: string; pct?: boolean }[] = [
  { key: "vues", label: "Vues (30 j)" },
  { key: "abonnes", label: "Abonnés" },
  { key: "engagement", label: "Engagement", pct: true },
  { key: "interactions", label: "Interactions" },
];

const num = (v?: string) => {
  const n = Number(String(v ?? "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const parseEr = (s?: string) => {
  const n = parseFloat(String(s ?? "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const frTime = (s: string) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec((s ?? "").trim());
  if (!m) return 0;
  const y = m[3].length === 2 ? "20" + m[3] : m[3];
  return new Date(Number(y), Number(m[2]) - 1, Number(m[1])).getTime();
};
const interactionsOf = (e: Entry) =>
  Object.entries(e.vals ?? {})
    .filter(([k]) => !["views", "reach", "posts"].includes(k))
    .reduce((a, [, v]) => a + num(v), 0);

const fmtVal = (v: number, pct: boolean | undefined, lang: Lang) =>
  pct ? (lang === "en" ? `${v.toFixed(1)}%` : `${v.toFixed(1).replace(".", ",")} %`) : fmtCompact(v);

export default function CreatorStatsCard({ entries }: { entries: Entry[] }) {
  const t = useT();
  const lang = useLang();
  const [active, setActive] = useState<MetricKey>("vues");
  const [doigt, setDoigt] = useState<number | null>(null);

  // Agrégation par date, tous réseaux confondus. Vues (30 j) = base du calculateur
  // d'engagement : `vals.views` (repli `reach`). Engagement = moyenne, interactions = somme.
  // 1) Dédoublonnage : une seule mesure par (date, réseau), la dernière saisie l'emporte.
  // 2) Abonnés = somme, par réseau, du DERNIER relevé connu à cette date (report), pour ne
  //    pas « chuter » quand les réseaux sont mesurés à des jours différents.
  // 3) Vues / engagement / interactions = mesures du jour seulement, une par réseau.
  const points = useMemo(() => {
    const byDate = new Map<number, { label: string; byPlat: Map<string, Entry> }>();
    for (const e of entries) {
      const ts = frTime(e.date);
      if (!ts) continue;
      const rec = byDate.get(ts) ?? { label: fmtDayAny(e.date, localeOf(lang)) || (e.date || "").slice(0, 5), byPlat: new Map<string, Entry>() };
      if (!rec.byPlat.has(e.platform ?? "")) rec.byPlat.set(e.platform ?? "", e); // la liste arrive la plus récente en tête
      byDate.set(ts, rec);
    }
    const lastFoll = new Map<string, number>(); // dernier nombre d'abonnés connu par réseau
    return [...byDate.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, r]) => {
        let vue = 0, erSum = 0, erN = 0, inter = 0;
        for (const [plat, e] of r.byPlat) {
          vue += num(e.vals?.views) || num(e.vals?.reach);
          const f = num(e.followers);
          if (f > 0) lastFoll.set(plat, f);
          const er = parseEr(e.er);
          if (er > 0) { erSum += er; erN += 1; }
          inter += interactionsOf(e);
        }
        const foll = [...lastFoll.values()].reduce((a, v) => a + v, 0);
        return { label: r.label, vues: vue, abonnes: foll, engagement: erN ? Math.round((erSum / erN) * 100) / 100 : 0, interactions: inter };
      });
  }, [entries, lang]);

  // Le dernier relevé qui a ce chiffre : une mesure automatique n'a souvent que les abonnés.
  const dernier = (k: MetricKey) => [...points].reverse().find((p) => p[k] > 0)?.[k] ?? 0;
  const totals: Record<MetricKey, number> = { vues: dernier("vues"), abonnes: dernier("abonnes"), engagement: dernier("engagement"), interactions: dernier("interactions") };
  const meta = METRICS.find((m) => m.key === active) ?? METRICS[0];
  // Un relevé sans ce chiffre n'est pas un zéro : il ne fait pas plonger la courbe.
  const courbe = points.map((p) => ({ label: p.label, value: p[active] })).filter((p) => p.value > 0);

  return (
    <section aria-label={t("Mes statistiques")} className="min-w-0 rounded-[24px] bg-surface pb-4 pt-[18px]">
      <h3 className="flex items-center gap-2 px-5 text-[15px] font-normal text-muted-foreground">
        {t("Mes statistiques")}
        <HelpTip title={t("Mes statistiques")}>{t("D'après les mesures de ton agence")}</HelpTip>
      </h3>
      <div role="tablist" aria-label={t("Mes statistiques")} className="mt-2 grid grid-cols-2 gap-1.5 px-3 sm:grid-cols-4">
        {METRICS.map((m) => (
          <button
            key={m.key}
            type="button"
            role="tab"
            aria-selected={active === m.key}
            data-haptic="nav"
            onClick={() => {
              setActive(m.key);
              setDoigt(null);
            }}
            className={cn("min-w-0 rounded-2xl px-3 py-2.5 text-left transition-colors", active === m.key ? "bg-field" : "hover:bg-rowhover")}
          >
            <span className={cn("block truncate text-[13px]", active === m.key ? "text-foreground" : "text-muted-foreground")}>{t(m.label)}</span>
            <span className="mt-0.5 block text-[22px] font-medium leading-tight tracking-[-0.03em] tabular-nums text-foreground">{totals[m.key] > 0 ? fmtVal(totals[m.key], m.pct, lang) : EMPTY}</span>
          </button>
        ))}
      </div>
      <div className="mt-6 px-3">
        {courbe.length < 2 ? (
          <p className="grid h-24 place-items-center px-6 text-center text-[14px] text-muted-foreground">
            {courbe.length ? t("La courbe apparaît au deuxième relevé.") : points.length === 0 ? t("Pas encore de mesures. Elles apparaîtront ici dès que ton agence en enregistre.") : t("Pas encore de données pour cet indicateur.")}
          </p>
        ) : (
          <Courbe
            points={courbe}
            couleur={courbe[courbe.length - 1].value < courbe[0].value ? "var(--danger)" : undefined}
            hauteur={160}
            actif={doigt}
            onActif={setDoigt}
            bulle={(i) => `${courbe[i].label} · ${fmtVal(courbe[i].value, meta.pct, lang)}`}
            label={`${t(meta.label)} : ${fmtVal(totals[active], meta.pct, lang)}`}
          />
        )}
      </div>
    </section>
  );
}
