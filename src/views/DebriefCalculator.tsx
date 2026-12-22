import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Spin } from "@/components/ui/loader";
import { Picker } from "@/components/ui/form";
import { Plus, Trash2, Camera, Calculator, ArrowUp, Rows3, Layers } from "@/components/icons";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { postKind, type IgCollab, type IgCreator, type IgPostLite } from "@/lib/instagram";
import type { TtCollab, TtCreator, TtVideoLite } from "@/lib/tiktok";
import type { YtCollab, YtCreator, YtVideoLite } from "@/lib/youtube";
import { supabase } from "@/lib/supabase";
import { toast } from "@/components/ui/toast";
import { downscaleImage } from "@/components/ui/image-field";
import { cn } from "@/lib/utils";
import { Tabs } from "@/components/ui/animated-tabs";
import {
  totalsOf,
  parseNum,
  fmtCompact,
  fmtPct,
  emptyStat,
  erVerdict,
  allHaveReach,
  singlePlatform,
  GOOD_ER_REACH,
  type PostStat,
  type EngTotals,
} from "@/lib/engagement";
import { FEATURES } from "@/lib/features";
import { metricAmbigu } from "@/lib/collabPosts";

export type Shot = { path: string; name: string };
export type ErBasis = "reach" | "followers";
export type CalcMode = "global" | "detail";

/* ─────────────────────────── Captures d'écran ───────────────────────────
 * Bucket `documents` (PRIVÉ), pas `avatars` (public) : les insights d'une créatrice
 * sont de la donnée d'affaires interne. On stocke le CHEMIN dans le debrief, jamais
 * l'URL — une URL signée expire, un chemin non. On resigne à l'affichage.
 */
const SIGN_TTL = 60 * 60 * 24 * 7; // 7 j : couvre l'aperçu, le PDF et l'email envoyé.
const signCache = new Map<string, { url: string; exp: number }>();

export async function signShot(path: string): Promise<string | null> {
  const hit = signCache.get(path);
  if (hit && hit.exp > Date.now() + 60_000) return hit.url;
  const { data, error } = await supabase.storage.from("documents").createSignedUrl(path, SIGN_TTL);
  if (error || !data?.signedUrl) return null;
  signCache.set(path, { url: data.signedUrl, exp: Date.now() + SIGN_TTL * 1000 });
  return data.signedUrl;
}

/** Résout les URL signées d'une liste de captures (map chemin → URL). */
export async function resolveShots(shots: Shot[] | undefined): Promise<Record<string, string>> {
  const pairs = await Promise.all((shots ?? []).map(async (s) => [s.path, await signShot(s.path)] as const));
  const out: Record<string, string> = {};
  for (const [p, u] of pairs) if (u) out[p] = u;
  return out;
}

/** Version hook de `resolveShots`, pour l'affichage. */
export function useShotUrls(shots: Shot[] | undefined): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = (shots ?? []).map((s) => s.path).join("|");
  useEffect(() => {
    let alive = true;
    if (!key) return;
    void resolveShots(key.split("|").map((path) => ({ path, name: "" }))).then((next) => {
      if (alive) setUrls(next);
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return urls;
}

/** Bandeau de vignettes en lecture seule (carte de debrief). */
export function ShotStrip({ shots }: { shots: Shot[] | undefined }) {
  const urls = useShotUrls(shots);
  if (!shots || shots.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {shots.map((s) => {
        const url = urls[s.path];
        return url ? (
          <a
            key={s.path}
            href={url}
            target="_blank"
            rel="noreferrer"
            title={`Ouvrir ${s.name}`}
            className="h-14 w-11 shrink-0 overflow-hidden rounded-md border border-border transition-opacity hover:opacity-80"
          >
            <img src={url} alt={s.name} className="h-full w-full object-cover" />
          </a>
        ) : (
          <div key={s.path} className="h-14 w-11 shrink-0 animate-pulse rounded-md border border-border bg-panel" />
        );
      })}
    </div>
  );
}

function Thumb({ shot, url, onRemove }: { shot: Shot; url?: string; onRemove: () => void }) {
  return (
    <div className="group relative h-24 w-20 shrink-0 overflow-hidden rounded-lg border border-border bg-panel">
      {url ? (
        <a href={url} target="_blank" rel="noreferrer" title={`Ouvrir ${shot.name}`}>
          <img src={url} alt={shot.name} className="h-full w-full object-cover" />
        </a>
      ) : (
        <div className="grid h-full w-full place-items-center text-faint">
          <Spin size={16} />
        </div>
      )}
      <button
        type="button"
        onClick={onRemove}
        title="Retirer la capture"
        className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-black/55 text-white opacity-0 transition-opacity hover:bg-destructive group-hover:opacity-100 focus-visible:opacity-100 max-md:h-9 max-md:w-9 max-md:opacity-100"
      >
        <Trash2 className="h-3 w-3 max-md:h-4 max-md:w-4" />
      </button>
    </div>
  );
}

/* ─────────────────────────── Petit champ nombre ─────────────────────────── */
function NumField({
  label,
  value,
  onChange,
  placeholder,
  wide,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  wide?: boolean;
}) {
  // Clavier texte : le pavé décimal de l'iPhone n'a ni K ni M (« 120 K » impossible).
  // « 12,5 » sans K/M est signalé : 12,5 vues, ou 12,5 K ?
  const raw = value.trim();
  const ambigu = metricAmbigu(raw);
  return (
    <label className={cn("flex min-w-0 flex-col gap-1", wide && "col-span-2")}>
      <span className="truncate text-[10px] font-medium text-muted-foreground">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        inputMode="text"
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={ambigu || undefined}
        className={cn(
          "w-full rounded-md border border-border bg-surface px-2 py-1.5 text-[13px] tabular-nums outline-none transition-shadow focus:border-primary focus:ring-2 focus:ring-primary/15",
          ambigu && "border-danger focus:border-danger focus:ring-danger/15",
        )}
      />
      {ambigu && (
        <span role="alert" className="text-[10.5px] leading-snug text-dangertext">
          {raw} {label.toLowerCase()} ? Tape {raw}K si c'est des milliers
        </span>
      )}
    </label>
  );
}

/** Une ligne = une publication (mode détaillé). Les valeurs restent en TEXTE tant que
 *  l'utilisateur tape (« 12,3 K » doit pouvoir s'écrire), la conversion est faite au calcul. */
type Row = { id: string; kind: string; reach: string; likes: string; comments: string; saves: string; shares: string; views: string };

const KINDS = ["Reel", "Post", "Carrousel", "Story", "TikTok", "Short", "YouTube"];

const rowToStat = (r: Row): PostStat => ({
  ...emptyStat(r.id, r.kind),
  reach: parseNum(r.reach),
  likes: parseNum(r.likes),
  comments: parseNum(r.comments),
  saves: parseNum(r.saves),
  shares: parseNum(r.shares),
  views: parseNum(r.views),
});

const statToRow = (s: PostStat): Row => ({
  id: s.id,
  kind: s.kind,
  reach: s.reach ? String(s.reach) : "",
  likes: s.likes ? String(s.likes) : "",
  comments: s.comments ? String(s.comments) : "",
  saves: s.saves ? String(s.saves) : "",
  shares: s.shares ? String(s.shares) : "",
  views: s.views ? String(s.views) : "",
});

let _rid = 0;
const rid = () => `p${Date.now().toString(36)}${(_rid += 1)}`;
const blankRow = (kind = "Reel"): Row => ({ id: rid(), kind, reach: "", likes: "", comments: "", saves: "", shares: "", views: "" });

export type CalcState = {
  mode: CalcMode;
  stats: PostStat[];
  followers: string;
  postsCount: string;
  basis: ErBasis;
  shots: Shot[];
};

export function DebriefCalculator({
  slug,
  state,
  onChange,
  onApply,
  igFor,
}: {
  slug: string;
  state: CalcState;
  onChange: (s: CalcState) => void;
  /** Marque + créatrice du debrief : pour reprendre les posts repérés sur Instagram (Collabs). */
  igFor?: { brand: string; creator: string };
  /** Renvoie couverture + taux formatés vers les indicateurs du debrief. */
  onApply: (v: { reach: string; engagement: string }) => void;
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    state.stats.length ? state.stats.map(statToRow) : [blankRow()],
  );
  const [busy, setBusy] = useState(false);
  const [igBusy, setIgBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const shotUrls = useShotUrls(state.shots);
  // Dernier état connu : l'upload est long, on ne repart pas d'une fermeture périmée
  // (sinon la saisie faite pendant l'envoi serait écrasée).
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const { mode, followers, postsCount, basis, shots } = state;
  const set = (patch: Partial<CalcState>) => onChange({ ...state, ...patch });

  // Les lignes sont l'état de saisie ; on remonte les stats normalisées au parent à
  // chaque frappe pour qu'un enregistrement du debrief capture bien la dernière valeur.
  const pushRows = (next: Row[]) => {
    setRows(next);
    onChange({ ...state, stats: next.map(rowToStat) });
  };
  const patchRow = (id: string, patch: Partial<Row>) => pushRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  // En mode « global », seule la 1re ligne (les totaux) est affichée et compte : les
  // lignes détaillées éventuelles (issues d'un passage en mode détaillé) sont ignorées
  // du calcul, sinon elles gonfleraient en douce couverture/interactions/taux.
  const stats = (mode === "global" ? rows.slice(0, 1) : rows).map(rowToStat);
  const override = mode === "global" ? parseNum(postsCount) : undefined;
  const t: EngTotals = totalsOf(stats, parseNum(followers), override);
  // Taux seulement sur une base homogène : couverture sur CHAQUE publication ; abonnés
  // d'UN seul réseau (des abonnés Instagram ne valent pas pour une vidéo TikTok).
  const reachOk = allHaveReach(stats);
  const oneNetwork = !!singlePlatform(stats);
  const erReach = reachOk ? t.erReach : null;
  const erFollowers = oneNetwork ? t.erFollowers : null;
  const er = basis === "reach" ? erReach : erFollowers;
  const verdict = erVerdict(erReach);
  const hasData = t.reach > 0 || t.interactions > 0;

  const apply = () => {
    if (!hasData) return toast("Renseigne au moins la couverture ou les interactions");
    if (er === null) {
      if (basis === "followers") toast(oneNetwork ? "Indique le nombre d'abonnés" : "Publications sur plusieurs réseaux : pas de taux global sur les abonnés");
      else toast(t.reach > 0 && !reachOk ? "Couverture manquante sur au moins une publication : pas de taux sur la couverture" : "Indique la couverture");
      return;
    }
    onApply({ reach: t.reach > 0 ? fmtCompact(t.reach) : "", engagement: fmtPct(er) });
    toast("Couverture et engagement remplis ✓");
  };

  // Reprend les publications repérées sur Instagram pour la collab (marque + créatrice) :
  // une ligne par post (likes, commentaires ; + couverture, enregistrements, partages et
  // vues si la créatrice a connecté son compte) et ses abonnés du jour.
  const fillFromInstagram = async () => {
    const brand = igFor?.brand.trim() ?? "";
    const creator = igFor?.creator.trim() ?? "";
    if (!brand || !creator) return toast("Renseigne d'abord la marque et le créateur");
    setIgBusy(true);
    const [cols, cr] = await Promise.all([
      supabase.from("collabs").select("ig").ilike("brand", brand).ilike("creator", creator),
      supabase.from("creators").select("ig").ilike("name", creator).limit(1),
    ]);
    setIgBusy(false);
    if (cols.error) return toast("Pas encore disponible (Instagram pas encore activé)");
    const byId = new Map<string, IgPostLite>();
    for (const c of (cols.data as { ig: IgCollab | null }[] | null) ?? []) for (const p of c.ig?.posts ?? []) byId.set(p.id, p);
    const posts = [...byId.values()].sort((a, b) => a.at.localeCompare(b.at));
    if (!posts.length) return toast("Aucune publication repérée pour cette collab (Collabs → Vérifier)");
    const n = (v?: number | null) => (v ? String(v) : "");
    const next: Row[] = posts.map((p) => ({
      id: rid(),
      kind: postKind(p) === "Vidéo" ? "Reel" : postKind(p),
      reach: n(p.reach), likes: n(p.likes), comments: n(p.comments), saves: n(p.saves), shares: n(p.shares), views: n(p.views),
    }));
    const live = ((cr.data as { ig: IgCreator | null }[] | null) ?? [])[0]?.ig?.followers;
    setRows(next);
    onChange({
      ...state,
      mode: "detail",
      stats: next.map(rowToStat),
      followers: live ? String(live) : state.followers,
      // Couverture manquante sur un post (compte non connecté) : seul le taux sur les abonnés est juste.
      basis: next.every((r) => r.reach) ? state.basis : "followers",
    });
    toast(`${posts.length} publication${posts.length > 1 ? "s" : ""} reprise${posts.length > 1 ? "s" : ""} d'Instagram ✓`);
  };

  // Pareil avec TikTok : vidéos de la créatrice qui citent la marque (si son TikTok est
  // connecté) : vues, j'aime, commentaires, partages. TikTok ne donne pas la couverture :
  // le taux est alors calculé sur les abonnés, et le coût pour 1000 vues sur les vraies vues.
  const fillFromTikTok = async () => {
    const brand = igFor?.brand.trim() ?? "";
    const creator = igFor?.creator.trim() ?? "";
    if (!brand || !creator) return toast("Renseigne d'abord la marque et le créateur");
    setIgBusy(true);
    const [cols, cr] = await Promise.all([
      supabase.from("collabs").select("tt").ilike("brand", brand).ilike("creator", creator),
      supabase.from("creators").select("tt").ilike("name", creator).limit(1),
    ]);
    setIgBusy(false);
    if (cols.error) return toast("Pas encore disponible (TikTok pas encore activé)");
    const byId = new Map<string, TtVideoLite>();
    for (const c of (cols.data as { tt: TtCollab | null }[] | null) ?? []) for (const p of c.tt?.posts ?? []) byId.set(p.id, p);
    const posts = [...byId.values()].sort((a, b) => a.at.localeCompare(b.at));
    if (!posts.length) return toast("Aucune vidéo TikTok repérée pour cette collab (le créateur doit avoir connecté son TikTok)");
    const n = (v?: number | null) => (v ? String(v) : "");
    const next: Row[] = posts.map((p) => ({ id: rid(), kind: "TikTok", reach: "", likes: n(p.likes), comments: n(p.comments), saves: "", shares: n(p.shares), views: n(p.views) }));
    const live = ((cr.data as { tt: TtCreator | null }[] | null) ?? [])[0]?.tt?.followers;
    setRows(next);
    onChange({ ...state, mode: "detail", stats: next.map(rowToStat), followers: live ? String(live) : state.followers, basis: "followers" });
    toast(`${posts.length} vidéo${posts.length > 1 ? "s" : ""} TikTok reprise${posts.length > 1 ? "s" : ""} ✓`);
  };

  // Pareil avec YouTube (chaîne connectée) : vidéos qui citent la marque, avec vues,
  // j'aime et commentaires (pas de couverture → taux sur les abonnés).
  const fillFromYouTube = async () => {
    const brand = igFor?.brand.trim() ?? "";
    const creator = igFor?.creator.trim() ?? "";
    if (!brand || !creator) return toast("Renseigne d'abord la marque et le créateur");
    setIgBusy(true);
    const [cols, cr] = await Promise.all([
      supabase.from("collabs").select("yt").ilike("brand", brand).ilike("creator", creator),
      supabase.from("creators").select("*").ilike("name", creator).limit(1),
    ]);
    setIgBusy(false);
    if (cols.error) return toast("Pas encore disponible (YouTube pas encore activé)");
    const byId = new Map<string, YtVideoLite>();
    for (const c of (cols.data as { yt: YtCollab | null }[] | null) ?? []) for (const p of c.yt?.posts ?? []) byId.set(p.id, p);
    const posts = [...byId.values()].sort((a, b) => a.at.localeCompare(b.at));
    if (!posts.length) return toast("Aucune vidéo YouTube repérée pour cette collab (le créateur doit avoir connecté sa chaîne)");
    const n = (v?: number | null) => (v ? String(v) : "");
    const next: Row[] = posts.map((p) => ({ id: rid(), kind: p.short ? "Short" : "YouTube", reach: "", likes: n(p.likes), comments: n(p.comments), saves: "", shares: "", views: n(p.views) }));
    const live = ((cr.data as { yt?: YtCreator | null }[] | null) ?? [])[0]?.yt?.subscribers;
    setRows(next);
    onChange({ ...state, mode: "detail", stats: next.map(rowToStat), followers: live ? String(live) : state.followers, basis: "followers" });
    toast(`${posts.length} vidéo${posts.length > 1 ? "s" : ""} YouTube reprise${posts.length > 1 ? "s" : ""} ✓`);
  };

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    setBusy(true);
    const added: Shot[] = [];
    for (const file of files) {
      if (!file.type.startsWith("image/") && !/\.(heic|heif)$/i.test(file.name)) continue;
      if (file.size > 12 * 1024 * 1024) {
        toast(`« ${file.name} » trop lourde (max 12 Mo)`);
        continue;
      }
      // Une capture d'insights est un écran de téléphone : 1600 px de côté long
      // gardent les chiffres parfaitement lisibles pour ~10× moins de poids.
      let blob: Blob = file;
      try {
        blob = await downscaleImage(file, 1600, "image/jpeg", 0.9);
      } catch {
        blob = file; // repli : l'original tel quel
      }
      const s = (slug || "debrief").replace(/[^a-z0-9-]/g, "") || "debrief";
      const path = `debrief/${s}/${Date.now()}-${added.length}.jpg`;
      const { error } = await supabase.storage.from("documents").upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (error) {
        toast(`Échec de l'envoi de « ${file.name} »`);
        continue;
      }
      added.push({ path, name: file.name });
    }
    setBusy(false);
    if (added.length) {
      const cur = stateRef.current;
      onChange({ ...cur, shots: [...cur.shots, ...added] });
      toast(`${added.length} capture${added.length > 1 ? "s" : ""} jointe${added.length > 1 ? "s" : ""}, pense à enregistrer`);
    }
  };

  const removeShot = (path: string) => {
    // On retire seulement la capture de la liste EN COURS d'édition. On NE supprime PAS
    // le fichier du storage ici : tant que le debrief n'est pas ré-enregistré, la version
    // persistée le référence encore — le supprimer casserait durablement la vignette
    // (et le PDF/email). Le fichier orphelin en storage est inoffensif (bucket privé).
    set({ shots: shots.filter((s) => s.path !== path) });
    signCache.delete(path);
  };

  return (
    <div className="min-w-full rounded-xl border border-border bg-panel p-3.5">
      {/* En-tête */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
          <Calculator className="h-3.5 w-3.5" /> Chiffres de la campagne
        </div>
        <Tabs
          size="sm"
          fullWidth
          label="Mode de calcul"
          value={mode}
          onValueChange={(v) => set({ mode: v as CalcMode })}
          items={[
            { value: "global", label: "Global", icon: <Layers className="h-3.5 w-3.5" /> },
            { value: "detail", label: "Par publication", icon: <Rows3 className="h-3.5 w-3.5" /> },
          ]}
        />
      </div>

      {igFor && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">Remplir depuis :</span>
          <button
            type="button"
            onClick={() => void fillFromInstagram()}
            disabled={igBusy}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover disabled:opacity-50"
            title="Reprend les posts de la marque repérés sur Instagram (page Collabs)"
          >
            {igBusy ? <Spin size={14} /> : <PlatformIcon platform="instagram" className="h-3.5 w-3.5" />} Instagram
          </button>
          {FEATURES.connect.tiktok && (
            <button
              type="button"
              onClick={() => void fillFromTikTok()}
              disabled={igBusy}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover disabled:opacity-50"
              title="Reprend les vidéos TikTok du créateur qui citent la marque (s'il a connecté son TikTok)"
            >
              {igBusy ? <Spin size={14} /> : <PlatformIcon platform="tiktok" className="h-3.5 w-3.5" />} TikTok
            </button>
          )}
          {FEATURES.connect.youtube && (
            <button
              type="button"
              onClick={() => void fillFromYouTube()}
              disabled={igBusy}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover disabled:opacity-50"
              title="Reprend les vidéos YouTube du créateur qui citent la marque (s'il a connecté sa chaîne)"
            >
              {igBusy ? <Spin size={14} /> : <PlatformIcon platform="youtube" className="h-3.5 w-3.5" />} YouTube
            </button>
          )}
        </div>
      )}

      {/* Base de compte */}
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <NumField label="Abonnés du compte" value={followers} onChange={(v) => set({ followers: v })} placeholder="45 000" />
        {mode === "global" && (
          <NumField label="Nb de publications" value={postsCount} onChange={(v) => set({ postsCount: v })} placeholder="4" />
        )}
      </div>

      {/* Saisie */}
      <div className="flex flex-col gap-2">
        {(mode === "global" ? rows.slice(0, 1) : rows).map((r, i) => (
          <div key={r.id} className="rounded-lg border border-border bg-surface p-2.5">
            <div className="mb-2 flex items-center gap-2">
              {mode === "detail" ? (
                <>
                  <Picker size="xs" ariaLabel="Type de publication" className="min-w-[120px]" value={r.kind} onChange={(v) => patchRow(r.id, { kind: v })}
                    options={KINDS.map((k) => ({ value: k, label: k }))} />
                  <span className="text-[10px] text-faint">Publication {i + 1}</span>
                  <div className="flex-1" />
                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => pushRows(rows.filter((x) => x.id !== r.id))}
                      title="Retirer cette publication"
                      className="grid h-7 w-7 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </>
              ) : (
                <span className="text-[12px] font-medium text-muted-foreground">
                  Totaux de la campagne : additionne les captures
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              <NumField label="Couverture" value={r.reach} onChange={(v) => patchRow(r.id, { reach: v })} placeholder="120 K" />
              <NumField label="J'aime" value={r.likes} onChange={(v) => patchRow(r.id, { likes: v })} placeholder="8 400" />
              <NumField label="Commentaires" value={r.comments} onChange={(v) => patchRow(r.id, { comments: v })} placeholder="210" />
              <NumField label="Enregistrements" value={r.saves} onChange={(v) => patchRow(r.id, { saves: v })} placeholder="640" />
              <NumField label="Partages" value={r.shares} onChange={(v) => patchRow(r.id, { shares: v })} placeholder="180" />
              <NumField label="Vues" value={r.views} onChange={(v) => patchRow(r.id, { views: v })} placeholder="210 K" />
            </div>
          </div>
        ))}
      </div>

      {mode === "detail" && (
        <button
          type="button"
          onClick={() => pushRows([...rows, blankRow()])}
          className="mt-2 flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-primary transition-colors hover:bg-rowhover"
        >
          <Plus className="h-3.5 w-3.5" /> Publication
        </button>
      )}

      {/* Résultat */}
      <div className="mt-3 rounded-lg border border-border bg-surface p-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ["Publications", String(t.posts)],
            [t.posts > 1 ? "Couverture cumulée" : "Couverture", fmtCompact(t.reach)],
            ["Interactions", fmtCompact(t.interactions)],
            ["Vues", fmtCompact(t.views)],
          ].map(([l, v]) => (
            <div key={l} className="rounded-lg bg-panel px-2.5 py-2">
              <div className="text-[10px] font-medium text-muted-foreground">{l}</div>
              <div className="mt-0.5 text-[15px] font-semibold leading-none tabular-nums text-foreground">{v}</div>
            </div>
          ))}
        </div>

        {/* Les deux taux, côte à côte : celui sélectionné part dans le debrief. */}
        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(
            [
              ["reach", "Sur la couverture", erReach, "interactions ÷ comptes touchés : le taux que regarde la marque (seulement si chaque publication a sa couverture)"],
              ["followers", "Sur les abonnés", erFollowers, "interactions par publication ÷ abonnés : le taux « media kit » (seulement pour des publications d'un même réseau)"],
            ] as [ErBasis, string, number | null, string][]
          ).map(([b, label, val, hint]) => (
            <button
              key={b}
              type="button"
              onClick={() => set({ basis: b })}
              title={hint}
              className={cn(
                "rounded-lg border px-3 py-2.5 text-left transition-colors",
                basis === b ? "border-primary bg-primary/5" : "border-border hover:bg-rowhover",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
                {basis === b && <span className="text-[10px] font-medium text-primary">Retenu</span>}
              </div>
              <div className="mt-0.5 text-xl font-semibold tabular-nums leading-none tabular-nums text-foreground">{fmtPct(val)}</div>
            </button>
          ))}
        </div>

        {verdict && erReach !== null && (
          <div className="mt-2 text-[10px] text-faint">
            Repère : {verdict.label.toLowerCase()}. Sur la couverture, le secteur situe un bon taux au-dessus de {GOOD_ER_REACH} %.
          </div>
        )}
        {mode === "detail" && (!oneNetwork || (t.reach > 0 && !reachOk)) && (
          <div className="mt-2 text-[10px] text-faint">
            {!oneNetwork ? "Publications sur plusieurs réseaux : pas de taux global sur les abonnés. " : ""}
            {t.reach > 0 && !reachOk ? "Couverture manquante sur au moins une publication : pas de taux sur la couverture." : ""}
          </div>
        )}

        <button
          type="button"
          onClick={apply}
          disabled={!hasData}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-full bg-primary py-2.5 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ArrowUp className="h-3.5 w-3.5" /> Remplir Couverture et Engagement
        </button>
      </div>

      {/* Captures */}
      <div className="mt-3">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">
            Captures des stats {shots.length > 0 && <span className="text-muted-foreground">· {shots.length}</span>}
          </span>
          <button
            type="button"
            onClick={() => !busy && fileRef.current?.click()}
            className="flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-primary transition-colors hover:bg-rowhover disabled:opacity-50"
            disabled={busy}
          >
            {busy ? <Spin size={14} /> : <Camera className="h-3.5 w-3.5" />} Joindre
          </button>
        </div>
        {shots.length === 0 ? (
          <div className="text-[11px] text-faint">
            Ajoute les captures de statistiques envoyées par le créateur. Elles sont jointes au bilan envoyé à la marque (e-mail et PDF).
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {shots.map((s) => (
              <Thumb key={s.path} shot={s} url={shotUrls[s.path]} onRemove={() => removeShot(s.path)} />
            ))}
          </div>
        )}
        <input ref={fileRef} type="file" accept="image/*" multiple onChange={onFiles} className="hidden" />
      </div>
    </div>
  );
}
