import { askConfirm } from "@/components/ui/action-menu";
import { useStickyState } from "@/lib/useStickyState";
import { useEffect, useRef, useState } from "react";
import { Activity, Check, Save, Pencil, X, Calculator, Gauge, History } from "@/components/icons";
import { TickMeter } from "@/components/ui/dash";
import { supabase } from "@/lib/supabase";

import CarteCourbe from "@/components/ui/carte-courbe";
import { useCreators, invalidateCreators } from "@/lib/useCreators";
import { dbUpdate } from "@/lib/db";
import { useAppState, listAppStateKey, getAppState, invalidateAppState } from "@/lib/appState";
import { toast } from "@/components/ui/toast";
import { SelectField } from "@/components/ui/form";
import { ConfirmDialog } from "@/components/ui/action-menu";
import { isMainPlatform, type PlatformKey } from "@/lib/platform";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { Tabs } from "@/components/ui/animated-tabs";
import { cn, titleCase } from "@/lib/utils";
import { fmtDayAny } from "@/lib/dates";
import { Overlay } from "@/components/mobile/ios-sheet";
import { TitreChamp } from "@/components/ui/titre-champ";

/**
 * Calculateur de taux d'engagement — la formule ET les métriques DIFFÈRENT selon
 * la plateforme (Instagram = par reach, TikTok/YouTube = par vues, X = par
 * impressions ; métriques et seuils propres à chacune).
 *
 * Connecté au profil : quand un créateur est sélectionné, le résultat peut être
 * enregistré sur sa fiche (`creators.er` + `creators.stats`) → visible partout
 * (roster, media kit, portail).
 */

type Field = { key: string; label: string };
type Platform = {
  key: PlatformKey;
  label: string;
  metrics: Field[]; // numérateur (interactions) — seulement ce qui est visible sans le reach
  formula: string;
  bon: number; // seuil "Bon" (%)
  excellent: number; // seuil "Excellent" (%)
};

// Taux d'engagement 30 jours : interactions 30 j ÷ VUES 30 j × 100.
// Les Insights (tableau de bord pro Instagram/TikTok) donnent les vues sur 30 j →
// c'est le standard actuel, précis quelle que soit la taille du compte.
// Les abonnés ne rentrent PAS dans le calcul (simple donnée de suivi).
const PLATFORMS: Platform[] = [
  {
    key: "instagram",
    label: "Instagram",
    metrics: [
      { key: "likes", label: "Likes" },
      { key: "comments", label: "Commentaires" },
      { key: "saves", label: "Enregistrements" },
      { key: "shares", label: "Partages" },
    ],
    formula: "(likes + commentaires + enreg. + partages) sur 30 j ÷ vues × 100",
    bon: 3,
    excellent: 6,
  },
  {
    key: "tiktok",
    label: "TikTok",
    metrics: [
      { key: "likes", label: "Likes" },
      { key: "comments", label: "Commentaires" },
      { key: "shares", label: "Partages" },
    ],
    formula: "(likes + commentaires + partages) sur 30 j ÷ vues × 100",
    bon: 4.5,
    excellent: 9,
  },
  {
    key: "youtube",
    label: "YouTube",
    metrics: [
      { key: "likes", label: "Likes" },
      { key: "comments", label: "Commentaires" },
    ],
    formula: "(likes + commentaires) sur 30 j ÷ vues × 100",
    bon: 2,
    excellent: 5,
  },
  {
    key: "x",
    label: "X",
    metrics: [
      { key: "likes", label: "Likes" },
      { key: "reposts", label: "Reposts" },
      { key: "replies", label: "Réponses" },
    ],
    formula: "(likes + reposts + réponses) sur 30 j ÷ vues × 100",
    bon: 0.5,
    excellent: 1.5,
  },
  {
    key: "snapchat",
    label: "Snapchat",
    metrics: [
      { key: "shares", label: "Partages" },
      { key: "replies", label: "Réponses" },
      { key: "screenshots", label: "Captures d'écran" },
    ],
    formula: "(partages + réponses + captures) sur 30 j ÷ vues de story × 100",
    bon: 1.5,
    excellent: 4,
  },
];

function num(v: string | undefined): number {
  const n = Number(String(v ?? "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}
function fmtInt(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

const uid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());

/** Base (dénominateur) d'une entrée d'historique — avec repli pour les entrées
 *  legacy enregistrées avant le passage aux vues (clés reach/abonnés). */
function baseOf(h: { vals?: Record<string, string>; followers?: string }): number {
  return num(h.vals?.["views"]) || num(h.vals?.["reach"]) || num(h.followers ?? "");
}

type HistEntry = {
  id: string;
  date: string;
  creator: string;
  creatorId?: string;
  platform: PlatformKey;
  platformLabel: string;
  er: string;
  verdict: string;
  detail: string;
  vals: Record<string, string>;
  followers: string;
};

function verdict(er: number, p: Platform): { label: string; hint: string; tone: "signal" | "amber" } {
  if (er >= p.excellent)
    return { label: "Excellent", hint: "Communauté très engagée, un argument fort en négociation.", tone: "signal" };
  if (er >= p.bon)
    return { label: "Bon", hint: "Engagement solide, dans les standards de la plateforme.", tone: "signal" };
  return { label: "Moyen", hint: "Sous la moyenne de la plateforme : à valoriser autrement (niche, régularité).", tone: "amber" };
}

export function Engagement() {
  const creators = useCreators();

  const [platformKey, setPlatformKey] = useStickyState<PlatformKey>("engagement:reseau", ["instagram", "tiktok", "youtube", "x", "snapchat"], "instagram");
  const [creatorId, setCreatorId] = useState<string>("");
  const [vals, setVals] = useState<Record<string, string>>({});
  const [followers, setFollowers] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewEntry, setViewEntry] = useState<HistEntry | null>(null);
  // Vidéos TikTok de la créatrice (si elle a connecté son TikTok) : vraies stats 30 j.
  const [ttVideos, setTtVideos] = useState<{ at: string; views: number | null; likes: number | null; comments: number | null; shares: number | null }[]>([]);
  // YouTube connecté : stats YouTube Studio des 30 derniers jours (toute la chaîne).
  const [ytA30, setYtA30] = useState<{ views?: number | null; likes?: number | null; comments?: number | null; from?: string; to?: string } | null>(null);

  const { data: histData } = useAppState<HistEntry[]>(
    (s) => ((s as Record<string, unknown>).engagementHistory as HistEntry[]) ?? [],
  );
  const [history, setHistory] = useState<HistEntry[]>([]);
  const [pendingDel, setPendingDel] = useState<null | { message: string; run: () => void }>(null);
  useEffect(() => {
    if (histData) setHistory(histData);
  }, [histData]);

  const p = PLATFORMS.find((x) => x.key === platformKey) ?? PLATFORMS[0];
  const set = (k: string, v: string) => {
    setVals((s) => ({ ...s, [k]: v }));
    setSavedOk(false);
  };

  // Quand on choisit un créateur, on pré-remplit ses abonnés (suivi).
  // JAMAIS pendant l'édition d'une mesure (les abonnés historiques seraient
  // écrasés par la valeur actuelle de la fiche) ni par-dessus une saisie manuelle.
  const editingIdRef = useRef(editingId);
  editingIdRef.current = editingId;
  useEffect(() => {
    if (!creatorId) return;
    if (editingIdRef.current) return;
    let alive = true;
    supabase
      .from("creators")
      .select("*") // (« * » : la colonne yt peut manquer tant que son SQL n'est pas lancé)
      .eq("id", creatorId)
      .limit(1)
      .then(({ data }) => {
        if (!alive) return;
        const tt = data?.[0]?.tt as { link?: unknown; recent?: typeof ttVideos } | null | undefined;
        setTtVideos(tt?.link && Array.isArray(tt.recent) ? tt.recent : []);
        const yt = data?.[0]?.yt as { link?: unknown; a30?: typeof ytA30 } | null | undefined;
        setYtA30(yt?.link && yt.a30?.views ? yt.a30 : null);
        if (editingIdRef.current) return;
        // Au CHANGEMENT de créateur, on charge SES abonnés (écrase la valeur du
        // créateur précédent — sinon la fiche du nouveau se retrouve corrompue).
        const f = data?.[0]?.followers as string | undefined;
        setFollowers(f && /\d/.test(f) && !/[a-zA-Z]/.test(f) ? String(f).replace(/[^\d]/g, "") : "");
      });
    return () => {
      alive = false;
    };
  }, [creatorId]);

  // Interactions 30 j ÷ vues 30 j (les abonnés ne comptent pas dans le taux).
  const interactions = p.metrics.reduce((a, m) => a + num(vals[m.key]), 0);
  const baseN = num(vals["views"]);
  const hasInputs = baseN > 0 && interactions > 0;
  const er = hasInputs ? Math.round((interactions / baseN) * 100 * 100) / 100 : 0;
  const erLabel = er.toFixed(2).replace(".", ",") + " %";
  const v = verdict(er, p);
  const detail = `(${p.metrics.map((m) => fmtInt(num(vals[m.key]))).join(" + ")}) sur 30 j ÷ ${fmtInt(baseN)} vues × 100`;

  const selectedCreator = creators.find((c) => c.id === creatorId) ?? null;

  /** Reconstruit l'objet `stats` de la fiche créateur à partir d'une entrée d'historique. */
  const statsFromEntry = (h: HistEntry) => {
    const pl = PLATFORMS.find((x) => x.key === h.platform) ?? PLATFORMS[0];
    return {
      er: h.er,
      base: baseOf(h),
      baseLabel: "Vues (30 j)",
      platform: pl.key,
      platformLabel: pl.label,
      formula: pl.formula,
      detail: h.detail,
      metrics: pl.metrics.map((m) => ({ label: m.label, value: num(h.vals?.[m.key] ?? "") })),
      verdict: h.verdict,
      savedAt: h.date,
    };
  };

  // Le calcul en cours met-il à jour la fiche (plateforme principale) ou seulement l'historique ?
  const updatesFiche = !creatorId || isMainPlatform(selectedCreator?.platform, p.key);

  /** Une entrée est-elle sur la plateforme PRINCIPALE de son créateur ? */
  const entryIsMain = (cid: string | undefined, pkey: PlatformKey) => {
    if (!cid) return false;
    return isMainPlatform(creators.find((c) => c.id === cid)?.platform, pkey);
  };

  /**
   * Réconcilie la fiche d'un créateur avec l'historique : applique la mesure la
   * plus récente de sa plateforme principale, sinon efface er/stats. Utilisé par
   * l'édition ET la suppression pour garantir le même invariant.
   */
  const reconcileFiche = async (cid: string, hist: HistEntry[]): Promise<boolean> => {
    const plat = creators.find((c) => c.id === cid)?.platform;
    const latest = hist.find((h) => h.creatorId === cid && isMainPlatform(plat, h.platform));
    let ok: boolean;
    if (latest) {
      const patch: Record<string, unknown> = { er: latest.er, stats: statsFromEntry(latest) };
      if (num(latest.followers) > 0) patch.followers = fmtInt(num(latest.followers));
      ok = await dbUpdate("creators", cid, patch);
    } else {
      ok = await dbUpdate("creators", cid, { er: null, stats: null });
    }
    invalidateCreators();
    return ok;
  };

  const save = async () => {
    if (!hasInputs || saving) return;
    setSaving(true);
    // 1) Historique d'abord (source de vérité). RELECTURE FRAÎCHE du blob avant
    //    fusion : sinon, sur un état local périmé (chargement échoué, autre poste),
    //    on écraserait/tronquerait tout l'historique. On fusionne sur `freshHist`.
    invalidateAppState();
    let freshHist: HistEntry[];
    try {
      const raw = (await getAppState())["engagementHistory"];
      freshHist = Array.isArray(raw) ? (raw as HistEntry[]) : [];
    } catch {
      setSaving(false);
      toast("Lecture impossible : rien n'a été enregistré, réessaie");
      return;
    }
    const orig = editingId ? freshHist.find((h) => h.id === editingId) : undefined;
    const entry: HistEntry = {
      // Toujours un nouvel id (même en modification) : l'entrée remonte en tête en UNE
      // écriture partielle (ancien id retiré + nouvelle entrée ajoutée en tête), comme avant.
      id: uid(),
      // Modification d'un relevé existant : on garde sa date d'origine.
      date: orig?.date ?? new Date().toLocaleDateString("fr-FR"),
      creator: selectedCreator ? titleCase(selectedCreator.name) : "Calcul libre",
      creatorId: creatorId || undefined,
      platform: p.key,
      platformLabel: p.label,
      er: erLabel,
      verdict: v.label,
      detail,
      vals: { ...vals },
      followers,
    };
    // Même nombre d'abonnés que la dernière mesure d'un AUTRE réseau du créateur : souvent le
    // chiffre Instagram recopié dans TikTok (ou l'inverse). On demande de vérifier.
    const twin = num(followers) >= 1000 && entry.creator !== "Calcul libre"
      ? freshHist.find((h) => h.id !== editingId && h.creator === entry.creator && h.platform !== p.key && num(h.followers) === num(followers))
      : undefined;
    if (twin && !(await askConfirm({ title: "Même chiffre qu'une autre plateforme", message: `${fmtInt(num(followers))} abonnés : c'est exactement le chiffre de la mesure ${twin.platformLabel ?? twin.platform} du ${twin.date}. Enregistrer quand même pour ${p.label} ?`, confirmLabel: "Enregistrer quand même" }))) {
      setSaving(false);
      return;
    }
    const rest = freshHist.filter((h) => h.id !== editingId);
    // Plafond 400 mesures (comme les relevés automatiques, supabase/functions/_shared/autoStats.ts).
    const nextHist = [entry, ...rest].slice(0, 400);
    // N'envoie QUE la mesure (et les ids retirés : l'ancienne version, le dépassement du plafond de 400).
    const removed = [...(editingId ? [editingId] : []), ...rest.slice(399).map((h) => h.id)];
    const okBlob = await listAppStateKey("engagementHistory", [entry], removed, true);
    if (!okBlob) {
      setSaving(false);
      toast("Erreur d'enregistrement, réessaie");
      return;
    }
    setHistory(nextHist);
    // 2) Fiche(s) : réconciliées depuis l'historique — uniquement les créateurs
    //    dont la fiche a pu être affectée (plateforme principale), y compris
    //    l'ancien créateur si l'entrée éditée a changé de créateur/plateforme.
    const affected = new Set<string>();
    if (creatorId && updatesFiche) affected.add(creatorId);
    if (orig && entryIsMain(orig.creatorId, orig.platform)) affected.add(orig.creatorId!);
    let ficheOk = true;
    for (const cid of affected) if (!(await reconcileFiche(cid, nextHist))) ficheOk = false;
    setSaving(false);
    setSavedOk(true);
    setEditingId(null);
    if (!ficheOk) return toast("Mesure enregistrée, mais la fiche du créateur n'a pas pu être mise à jour : réessaie");
    toast(
      editingId
        ? "Mesure mise à jour ✓"
        : creatorId
          ? updatesFiche
            ? "Enregistré (fiche + historique) ✓"
            : "Mesure enregistrée ✓"
          : "Ajouté à l'historique ✓",
    );
  };

  const delHist = async (id: string) => {
    // Relecture fraîche : ne pas supprimer depuis une liste périmée (perte d'une
    // mesure ajoutée depuis un autre poste entre-temps).
    invalidateAppState();
    const freshHist = ((await getAppState())["engagementHistory"] as HistEntry[]) ?? [];
    const target = freshHist.find((h) => h.id === id);
    const next = freshHist.filter((h) => h.id !== id);
    const okBlob = await listAppStateKey("engagementHistory", [], [id]);
    if (!okBlob) {
      toast("Erreur, réessaie");
      return;
    }
    setHistory(next);
    if (editingId === id) setEditingId(null);
    // Réconcilie la fiche UNIQUEMENT si l'entrée supprimée avait pu y contribuer
    // (plateforme principale) — sinon on effacerait un er saisi à la main alors
    // que la mesure supprimée n'avait jamais touché la fiche.
    if (target?.creatorId && entryIsMain(target.creatorId, target.platform)) {
      await reconcileFiche(target.creatorId, next);
    }
    toast("Mesure supprimée");
  };
  const loadHist = (h: HistEntry) => {
    setPlatformKey(h.platform);
    setVals(h.vals ?? {});
    setFollowers(h.followers ?? "");
    setCreatorId(h.creatorId ?? "");
    setEditingId(h.id);
    setSavedOk(false);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const cancelEdit = () => {
    setEditingId(null);
    setVals({});
    setFollowers("");
    setSavedOk(false);
  };

  // Tendance du taux d'engagement moyen par mois (moyenne des calculs enregistrés).
  const erTrend = (() => {
    const byMonth = new Map<string, { sum: number; n: number }>();
    for (const h of history) {
      const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(h.date || "");
      if (!m) continue;
      const key = `${m[3]}-${m[2]}`;
      const er = parseFloat(String(h.er ?? "").replace(/\s/g, "").replace("%", "").replace(",", "."));
      if (!Number.isFinite(er) || er <= 0) continue;
      const rec = byMonth.get(key) ?? { sum: 0, n: 0 };
      rec.sum += er;
      rec.n += 1;
      byMonth.set(key, rec);
    }
    return [...byMonth.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([key, r]) => {
        const [y, mo] = key.split("-").map(Number);
        const label = new Date(y, mo - 1, 1).toLocaleDateString("fr-FR", { month: "short", year: "numeric" });
        return { label, value: Math.round((r.sum / r.n) * 100) / 100 };
      });
  })();

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Saisie (panneau façon Aperçu) */}
      <section className="rounded-[24px] bg-surface p-5 xl:col-span-7">
      <div className="mb-4 flex items-center gap-2 text-[14px] font-semibold text-foreground">
        <Calculator className="h-4 w-4 text-muted-foreground" /> Calculer un taux
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          size="sm"
          label="Plateforme"
          value={platformKey}
          onValueChange={(v) => {
            setPlatformKey(v as PlatformKey);
            setSavedOk(false);
          }}
          items={PLATFORMS.map((pl) => ({ value: pl.key, label: pl.label, icon: <PlatformIcon platform={pl.key} className="h-3.5 w-3.5" /> }))}
        />
        <span className="rounded-lg bg-muted px-3 py-1.5 text-[11px] text-muted-foreground">{p.formula}</span>
      </div>

      {/* Créateur + champs */}
      <div className="mt-4 border-t border-border pt-4">
        <div className="md:max-w-xs">
          <SelectField
            label="Créateur (optionnel)"
            value={creatorId}
            onChange={(v) => {
              setCreatorId(v);
              setSavedOk(false);
            }}
            options={[
              { value: "", label: "Aucune (simple calcul)" },
              ...creators.map((c) => ({ value: c.id, label: titleCase(c.name) })),
            ]}
          />
        </div>

        {/* TikTok connecté : les vraies stats des 30 derniers jours, sans capture */}
        {platformKey === "tiktok" && ttVideos.length > 0 && (
          <button
            type="button"
            onClick={() => {
              const since = Date.now() - 30 * 86400000;
              const last = ttVideos.filter((v) => Date.parse(v.at) >= since);
              if (!last.length) return toast("Aucune vidéo TikTok publiée ces 30 derniers jours");
              const sum = (k: "views" | "likes" | "comments" | "shares") => String(last.reduce((a, v) => a + (v[k] ?? 0), 0));
              setVals((cur) => ({ ...cur, likes: sum("likes"), comments: sum("comments"), shares: sum("shares"), views: sum("views") }));
              setSavedOk(false);
              toast(`${last.length} vidéo${last.length > 1 ? "s" : ""} des 30 derniers jours reprise${last.length > 1 ? "s" : ""} de TikTok ✓`);
            }}
            className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-surface py-2 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover"
            title="Additionne les vues, j'aime, commentaires et partages de ses vidéos des 30 derniers jours (TikTok connecté)"
          >
            <PlatformIcon platform="tiktok" className="h-3.5 w-3.5" /> Remplir avec ses vraies stats TikTok (30 j)
          </button>
        )}

        {/* YouTube connecté : vues, j'aime et commentaires des 30 derniers jours (YouTube Studio) */}
        {platformKey === "youtube" && ytA30 && (
          <button
            type="button"
            onClick={() => {
              setVals((cur) => ({ ...cur, likes: String(ytA30.likes ?? 0), comments: String(ytA30.comments ?? 0), views: String(ytA30.views ?? 0) }));
              setSavedOk(false);
              toast("Stats YouTube Studio des 30 derniers jours reprises ✓");
            }}
            className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-surface py-2 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover"
            title="Vues, j'aime et commentaires de toute sa chaîne sur 30 jours, donnés par YouTube (chaîne connectée)"
          >
            <PlatformIcon platform="youtube" className="h-3.5 w-3.5" /> Remplir avec ses vraies stats YouTube (30 j)
          </button>
        )}

        {/* Interactions (visibles sans le reach) */}
        <div className="mt-4 flex flex-wrap gap-3">
          {p.metrics.map((m) => (
            <NumField key={m.key} label={m.label} value={vals[m.key] ?? ""} onChange={(x) => set(m.key, x)} className="min-w-[130px] flex-1" />
          ))}
        </div>

        {/* Base du calcul : vues 30 j — abonnés = simple suivi (hors calcul) */}
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <NumField
            label="Vues (30 j)"
            value={vals["views"] ?? ""}
            onChange={(x) => set("views", x)}
            className="min-w-[130px] flex-1"
          />
          <NumField
            label="Abonnés (suivi)"
            value={followers}
            onChange={(x) => {
              setFollowers(x);
              setSavedOk(false);
            }}
            className="min-w-[130px] flex-1"
          />
          <p className="flex-[2] pb-2.5 text-[11px] leading-snug text-faint">
            Chiffres des 30 derniers jours. Les abonnés ne comptent pas dans le taux.
          </p>
        </div>
      </div>
      </section>

      {/* Résultat (panneau façon Aperçu) */}
      <section className="flex flex-col rounded-[24px] bg-surface p-5 xl:col-span-5">
        <div className="mb-4 flex items-center gap-2 text-[14px] font-semibold text-foreground">
          <Gauge className="h-4 w-4 text-muted-foreground" /> Résultat
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-[13px] text-muted-foreground">Taux d'engagement · {p.label} · 30 jours</div>
            {hasInputs ? (
              <>
                <div className="mt-2 text-[44px] font-semibold leading-none tracking-tight tabular-nums text-foreground">{erLabel}</div>
                <div className="mt-3 text-[12px] text-muted-foreground">{detail}</div>
              </>
            ) : (
              <div className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                <Activity className="size-4 text-faint" />
                Renseigne les interactions et les vues (30 j) pour calculer le taux.
              </div>
            )}
          </div>

          {hasInputs && (
            <div className="flex flex-col items-start gap-2 md:items-end">
              <span
                className={cn(
                  "rounded-full px-3 py-1 text-[12px] font-medium",
                  v.tone === "signal" ? "bg-signalsoft text-signaltext" : "bg-muted text-muted-foreground",
                )}
              >
                {v.label}
              </span>
              <p className="max-w-[240px] text-[11px] leading-snug text-muted-foreground md:text-right">{v.hint}</p>
            </div>
          )}
        </div>

        {/* Jauge : où se situe le taux sur le barème de la plateforme */}
        <div className="mt-5 border-t border-border pt-4">
          <TickMeter pct={hasInputs ? er / (p.excellent * 1.5) : 0} bars={48} label={`Taux ${erLabel} sur le barème ${p.label}`} />
        </div>
        {/* Barème propre à la plateforme */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          {[
            { k: "Moyen", r: `< ${p.bon} %`, tone: "amber" as const },
            { k: "Bon", r: `${p.bon} – ${p.excellent} %`, tone: "signal" as const },
            { k: "Excellent", r: `> ${p.excellent} %`, tone: "signal" as const },
          ].map((b) => (
            <div key={b.k} className="text-center">
              <div className={cn("text-[12px] font-medium", b.tone === "signal" ? "text-signaltext" : "text-muted-foreground")}>{b.k}</div>
              <div className="text-[11px] tabular-nums text-faint">{b.r}</div>
            </div>
          ))}
        </div>

        {/* Enregistrer — bouton TOUJOURS visible (désactivé tant que le calcul n'est pas complet). */}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div className="text-[12px] leading-snug text-muted-foreground">
            {editingId ? (
              <><span className="font-semibold text-primary">Modification en cours</span> : ajuste les valeurs puis « Mettre à jour ». </>
            ) : !hasInputs ? (
              <>Renseigne les interactions <span className="font-medium text-foreground">et</span> les vues (30 j) pour pouvoir enregistrer.</>
            ) : creatorId ? (
              updatesFiche ? (
                <>Met à jour la fiche de <span className="font-semibold text-foreground">{titleCase(selectedCreator?.name ?? "")}</span> (roster · media kit · portail) + l'historique.</>
              ) : (
                <>Plateforme secondaire : enregistré dans l'historique + portail de <span className="font-semibold text-foreground">{titleCase(selectedCreator?.name ?? "")}</span>. Sa fiche garde ses stats <span className="font-medium text-foreground">{selectedCreator?.platform}</span>.</>
              )
            ) : (
              <>Astuce : sélectionne un <span className="font-medium text-foreground">créateur</span> ci-dessus pour l'enregistrer sur sa fiche. Sinon, ajouté à l'historique seul.</>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {editingId && (
              <button
                type="button"
                onClick={cancelEdit}
                className="rounded-full border border-border px-3 py-2.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
              >
                Annuler
              </button>
            )}
            <button
              type="button"
              onClick={save}
              disabled={saving || !hasInputs}
              className="flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {savedOk ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
              {savedOk ? "Enregistré" : saving ? "Enregistrement…" : editingId ? "Mettre à jour" : "Enregistrer"}
            </button>
          </div>
        </div>
      </section>
      </div>

      {/* Le taux moyen des mesures, mois par mois */}
      {erTrend.length >= 2 && (
        <CarteCourbe titre="Taux d'engagement moyen" aide="La moyenne de toutes tes mesures du mois." points={erTrend} format={(n) => `${n.toFixed(2).replace(".", ",")} %`} ecartFormat={(n) => `${n.toFixed(2).replace(".", ",")} pt`} />
      )}

      {/* Historique des mesures */}
      {history.length > 0 && (
        <div className="rounded-[24px] bg-surface p-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-foreground">
              <History className="h-4 w-4 text-muted-foreground" />
              Historique des mesures
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[12px] text-muted-foreground">{history.length} mesure{history.length > 1 ? "s" : ""}</span>
              {/* → page Suivi engagement (courbes d'évolution taux / abonnés / interactions) */}
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "suivi" }))}
                className="text-[12px] font-medium text-primary transition-opacity hover:opacity-80"
              >
                Voir l'évolution →
              </button>
            </div>
          </div>
          <div className="divide-y divide-border">
            {history.map((h) => (
              <div key={h.id} className="flex items-center gap-2 py-2.5">
                <button
                  type="button"
                  onClick={() => setViewEntry(h)}
                  title="Voir le détail de la mesure"
                  className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg text-left transition-colors hover:opacity-80"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-semibold text-foreground">{h.creator}</span>
                      <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground max-sm:hidden">{h.platformLabel}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-[10px] text-faint">
                      <span className="sm:hidden">
                        {h.platformLabel} · {fmtDayAny(h.date)}
                      </span>
                      <span className="max-sm:hidden">
                        <span className="font-semibold text-muted-foreground">Mesure du {fmtDayAny(h.date)}</span> · {h.detail}
                      </span>
                    </span>
                  </span>
                  {/* Téléphone : le taux au-dessus de l'avis, pour que le nom du créateur tienne en entier. */}
                  <span className="flex shrink-0 items-center gap-2.5 max-sm:flex-col max-sm:items-end max-sm:gap-0.5">
                    <span className="text-[13px] font-semibold tabular-nums text-foreground">{h.er}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-[9px] font-semibold", h.verdict === "Moyen" ? "bg-muted text-muted-foreground" : "bg-signalsoft text-signaltext")}>
                      {h.verdict}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => loadHist(h)}
                  title="Modifier cette mesure"
                  className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors hover:bg-rowhover", editingId === h.id ? "text-primary" : "text-faint hover:text-foreground")}
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDel({ message: "Supprimer cette mesure de l'historique ? Cette action est irréversible.", run: () => delHist(h.id) })}
                  title="Supprimer"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-destructive"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      {viewEntry && (
        <DetailModal
          entry={viewEntry}
          onClose={() => setViewEntry(null)}
          onEdit={() => {
            loadHist(viewEntry);
            setViewEntry(null);
          }}
          onDelete={() => {
            const id = viewEntry.id;
            setViewEntry(null);
            setPendingDel({ message: "Supprimer cette mesure de l'historique ? Cette action est irréversible.", run: () => delHist(id) });
          }}
        />
      )}
      {pendingDel && (
        <ConfirmDialog
          title="Supprimer la mesure"
          message={pendingDel.message}
          confirmLabel="Supprimer"
          danger
          onCancel={() => setPendingDel(null)}
          onConfirm={() => {
            pendingDel.run();
            setPendingDel(null);
          }}
        />
      )}
    </div>
  );
}

/** Détail complet d'une mesure enregistrée (lecture) + accès à la modification / suppression. */
function DetailModal({
  entry,
  onClose,
  onEdit,
  onDelete,
}: {
  entry: HistEntry;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const pl = PLATFORMS.find((x) => x.key === entry.platform) ?? PLATFORMS[0];
  const cells = [
    ...pl.metrics.map((m) => ({ label: m.label, value: fmtInt(num(entry.vals?.[m.key] ?? "")) })),
    { label: "Vues (30 j)", value: fmtInt(baseOf(entry)) },
    { label: "Abonnés (suivi)", value: fmtInt(num(entry.followers ?? "")) },
  ];
  const isMoyen = entry.verdict === "Moyen";
  return (
    <Overlay className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClose={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-[24px] bg-surface p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-sm font-semibold text-foreground">{entry.creator}</span>
              <span className="shrink-0 rounded-full bg-rowhover px-1.5 py-0.5 text-[9px] font-semibold uppercase text-muted-foreground">{entry.platformLabel}</span>
            </div>
            <div className="mt-0.5 text-[10px] text-faint">Mesure du {entry.date}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="text-4xl font-semibold tracking-tight text-foreground">{entry.er}</div>
          <span className={cn("mb-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold", isMoyen ? "bg-amber/15 text-amber" : "bg-signalsoft text-signaltext")}>
            {entry.verdict}
          </span>
        </div>
        <div className="mt-1 text-[11px] text-muted-foreground">{entry.detail}</div>
        <div className="mt-3 rounded-lg bg-panel px-3 py-2 text-[10px] text-muted-foreground">{pl.formula}</div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          {cells.map((c) => (
            <div key={c.label} className="rounded-lg border border-border bg-card px-3 py-2">
              <div className="text-[11px] font-medium text-muted-foreground">{c.label}</div>
              <div className="text-sm font-semibold text-foreground">{c.value}</div>
            </div>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-between gap-2 border-t border-border pt-4">
          <button
            type="button"
            onClick={onDelete}
            className="flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-[12px] font-medium text-destructive transition-colors hover:bg-rowhover"
          >
            <X className="h-3.5 w-3.5" /> Supprimer
          </button>
          <button
            type="button"
            onClick={onEdit}
            className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            <Pencil className="h-3.5 w-3.5" /> Modifier
          </button>
        </div>
      </div>
    </Overlay>
  );
}

function NumField({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-[11px] font-medium text-muted-foreground"><TitreChamp>{label}</TitreChamp></span>
      <input
        type="number"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="0"
        className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-sm font-semibold text-foreground outline-none transition-shadow focus:border-primary focus:ring-2 focus:ring-primary/15"
      />
    </label>
  );
}
