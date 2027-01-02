import { IosSwitch } from "@/components/mobile/ios-shell";
import { useEdgeSwipeBack } from "@/lib/useEdgeSwipeBack";
import { CREATOR_THEMES, mkCreatorTheme } from "@/lib/mediakitThemes";
import { useIsPhone } from "@/lib/iosUi";
import { glisser } from "@/lib/glisser";
import { RetourFiche } from "@/components/mobile/retour-fiche";
import { FicheMediakit, TitrePartie, type PartieKit } from "@/components/mediakit-fiche";
import { askConfirm } from "@/components/ui/action-menu";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { lienInterne, siteSlugify, siteSlugFor, type MkRow } from "@/lib/mediakitSlug";
import { keyboardProps } from "@/lib/inputKeyboard";
import { Plus, Trash2, Save, ExternalLink, ChevronLeft, Wand2, Image as ImageIcon, Check, Clapperboard, Euro, UserRound, Users, BarChart3, Share2, ListChecks, Store, Languages, type LucideIcon } from "@/components/icons";
import { supabase } from "@/lib/supabase";
import { ImageField } from "@/components/ui/image-field";
import { dbUpdate } from "@/lib/db";
import { useCreators } from "@/lib/useCreators";
import { getAppState, invalidateAppState, type AppState } from "@/lib/appState";
import { toast } from "@/components/ui/toast";
import { titleCase, cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { MediakitThemePicker } from "@/components/ui/mediakit-theme-picker";
import { knownBioEn } from "@/lib/mediakitBiosEn";
import { creatorAudience, type AudienceRow } from "@/lib/creatorAudience";
import { mergeRates, ratesFromPricing, type RatesMerge } from "@/lib/mediakitRates";
import { grilleDuCreateur } from "@/lib/prixGrilleDb";
import { lignesKit } from "@/lib/prixGrille";
import type { RateOverrides } from "@/lib/pricing";
import { KitRatesDialog } from "@/components/kit-rates-dialog";
import { PublishSiteButton } from "@/components/publish-site-button";
import { holdUpdate } from "@/lib/appUpdate";
import { BioCheckAlert, controlerBiosKit, KitCheckAlert, useMesures } from "@/components/kit-check";
import { MediakitRoster } from "@/components/mediakit-roster";
import { appliquerCorrections, controlerKit } from "../../supabase/functions/_shared/mediakitControle.ts";
import { corrigerBio, type BioPerimee } from "../../supabase/functions/_shared/mediakitBio.ts";
import { LoadingRows } from "@/components/ui/loading";
import { TitreChamp } from "@/components/ui/titre-champ";

/**
 * Éditeur du MEDIA KIT EN LIGNE (par créatrice). Tout est écrit dans la colonne
 * JSONB `creators.mediakit` ; la vue anon `public_mediakit` l'expose au site
 * (ttpcreators.pro/mediakit/<slug>) qui la lit en direct → remplir ici met le
 * site à jour. NE contient que du contenu public (aucune donnée sensible).
 */

type PctRow = { label: string; pct: string };
type CountryRow = { name: string; pct: string };
type PlatformBlock = {
  key: string;
  followers?: string;
  er?: string;
  ageBracket?: string;
  impressions30j?: string;
  nonFollowersPct?: string;
  bestFormatPct?: string;
  likesTotal?: string;
  views30j?: string;
  newViewers30j?: string;
  watchHours?: string;
  reach?: string;
  avgViews?: string;
  avgStoryViews?: string;
  avgLikes?: string;
};
/** Une prestation tarifée (ex. « Story Instagram » — 1500 € HT). */
type RateRow = { label: string; price: string; detail?: string };
type BrandRow = { name: string; logo?: string | null };
type MediaKit = {
  slug?: string;
  bio?: string;
  /** Bio anglaise (page /en/ pour les marques étrangères). Vide = pas de bio en anglais. */
  bioEn?: string;
  tags?: string[];
  audience?: {
    age?: PctRow[];
    gender?: { femmes?: string; hommes?: string };
    pays?: CountryRow[];
    villes?: CountryRow[];
    formats?: PctRow[];
  };
  platforms?: PlatformBlock[];
  brands?: BrandRow[];
  photos?: Record<string, string | null>; // hero, contact, + une capture par plateforme (clé = instagram/tiktok/…)
  /** Captures d'insights affichées sur le media kit public (6 max). URLs publiques. */
  statsShots?: string[];
  /** Grille tarifaire (€ HT) affichée sur le media kit et dans le deck agence. */
  rates?: RateRow[];
  /** Mention sous la grille (packages, dispositifs…). */
  ratesNote?: string;
  /** Mention sous la grille, en anglais (vide = mention anglaise par défaut). */
  ratesNoteEn?: string;
  /** Masque les tarifs sur le media kit public (ils restent saisis ici). */
  hideRates?: boolean;
  /** Thème de couleurs du media kit public (ids : lib/mediakitThemes). Absent = « minuit ». */
  theme?: string;
  /** Profil casting (tableau comparatif du deck agence) : clé critère → "oui" ou une précision. Absent = non. */
  casting?: Record<string, string>;
  /** Media kit UGC — format à part (personnalité, quotidien, matériel, portfolio),
   *  page publique séparée `/mediakit/<slug>/ugc/`. Ne remplace PAS le kit chiffré. */
  ugc?: UgcKit;
};

/** Contenu du media kit UGC (orienté personne, pas audience). */
type UgcKit = {
  enabled?: boolean;
  intro?: string; // qui il est, personnalité, univers
  region?: string; // ex « Sud de la France »
  home?: string; // ex « Maison », « Appartement »
  pets?: string; // ex « Chien », « Chat », « Chien + chat »
  sports?: string; // sports / activités régulières
  gear?: string[]; // matériel : DJI, appareil photo, iPhone, ringlight…
  collabs?: string[]; // anciennes collaborations UGC
  portfolio?: string[]; // URLs d'images d'anciens contenus UGC
  handle?: string; // @ (indicatif)
  followers?: string; // abonnés (indicatif)
};

/** Longueur de bio conseillée : au-delà, elle déborde de la couverture du media kit. */
const BIO_MAX = 320;
/** Nombre max de captures de stats sur un media kit. */
const MAX_STATS_SHOTS = 6;
/** Nombre max de visuels dans le portfolio UGC. */
const MAX_UGC_PORTFOLIO = 12;

// Champs SUPPLÉMENTAIRES par plateforme (en plus de followers / ER / tranche d'âge).
const PLATFORM_FIELDS: Record<string, { key: keyof PlatformBlock; label: string }[]> = {
  // Alignés sur l'export de l'app Edits (ce que les créatrices envoient réellement).
  instagram: [
    { key: "impressions30j", label: "Comptes touchés / spectateurs (30 j)" },
    { key: "views30j", label: "Vues de reels (30 j)" },
    { key: "avgViews", label: "Moyenne vues par réel" },
    { key: "avgStoryViews", label: "Moyenne vues par story" },
  ],
  tiktok: [
    { key: "likesTotal", label: "J'aime cumulés" },
    { key: "views30j", label: "Vues (30 j)" },
    { key: "newViewers30j", label: "Nouveaux spectateurs (30 j)" },
    { key: "avgViews", label: "Moyenne vues par vidéo" },
    { key: "avgLikes", label: "Moyenne likes par vidéo" },
  ],
  youtube: [
    { key: "views30j", label: "Vues (30 j)" },
    { key: "avgViews", label: "Moyenne vues par vidéo" },
    { key: "watchHours", label: "Heures de visionnage" },
    { key: "newViewers30j", label: "Abonnés gagnés (30 j)" },
  ],
  snapchat: [
    { key: "views30j", label: "Vues de story (30 j)" },
    { key: "reach", label: "Portée" },
    { key: "newViewers30j", label: "Abonnés gagnés (30 j)" },
  ],
  x: [{ key: "impressions30j", label: "Impressions (30 j)" }],
};
const PLATFORM_OPTIONS = [
  { key: "instagram", label: "Instagram" },
  { key: "tiktok", label: "TikTok" },
  { key: "youtube", label: "YouTube" },
  { key: "snapchat", label: "Snapchat" },
  { key: "x", label: "X" },
];
const platLabel = (k: string) => PLATFORM_OPTIONS.find((p) => p.key === k)?.label ?? titleCase(k);

const IN = "champ-page w-full rounded-lg border border-border bg-surface px-3 py-2 text-[13px] outline-none placeholder:text-faint focus:border-primary focus:ring-2 focus:ring-primary/15";
const LBL = "mb-1 block text-[12px] font-medium text-muted-foreground";
const CARD = "rounded-[24px] bg-surface p-5";
// Listes éditables : UN cadre, lignes séparées par des filets, champs sans bordure.
const LIST = "overflow-hidden rounded-xl border border-border divide-y divide-border";
const BARE = "min-w-0 flex-1 bg-transparent px-3 py-2 text-[13px] text-foreground outline-none transition-colors placeholder:text-faint hover:bg-rowhover/50 focus:bg-rowhover/70";
const DEL = "grid h-8 w-8 shrink-0 place-items-center rounded-md text-faint transition-colors hover:bg-rowhover hover:text-destructive";
const ADD = "mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground";

/** Titre de section façon Aperçu : icône grise + intitulé, aide et action optionnelles. */
function SectionHead({ icon: Icon, title, hint, right }: { icon: LucideIcon; title: ReactNode; hint?: ReactNode; right?: ReactNode }) {
  // Téléphone : la page porte déjà le titre et son « ? » (`TitrePartie`).
  if (useIsPhone() && typeof title === "string" && title !== "Media kit UGC") return right ? <div className="mb-3 flex">{right}</div> : null;
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="flex items-center gap-2 text-[14px] font-semibold text-foreground">
          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" /> {title}
        </h3>
        {hint && <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-muted-foreground">{hint}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

/** L'explication d'une partie, sous le champ. Sur téléphone, elle est derrière le « ? » du titre. */
function Note({ className, children }: { className?: string; children: ReactNode }) {
  if (useIsPhone()) return null;
  return <p className={cn("text-[12px] leading-relaxed text-muted-foreground", className)}>{children}</p>;
}

/** Cellule « nombre + % » d'une ligne de liste. */
function PctCell({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="flex shrink-0 items-center border-l border-border">
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} inputMode="decimal" className="w-14 bg-transparent py-2 pl-2 text-right text-[13px] tabular-nums outline-none transition-colors placeholder:text-faint hover:bg-rowhover/50 focus:bg-rowhover/70" />
      <span className="pl-1 pr-3 text-[12px] text-muted-foreground">%</span>
    </div>
  );
}

function slugify(s: string): string {
  return (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
/** "04/07/2026" → timestamp (pour la dernière mesure par plateforme). */
function frTime(s: string): number {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec((s ?? "").trim());
  if (!m) return 0;
  const y = m[3].length === 2 ? "20" + m[3] : m[3];
  return new Date(Number(y), Number(m[2]) - 1, Number(m[1])).getTime();
}

type HistLike = { creator?: string; platform?: string; date?: string; followers?: string; er?: string };

/**
 * Éditeur du media kit d'une créatrice. `mode` choisit les sections affichées :
 *  - "standard" (défaut) : profil, audience, photos, captures, plateformes, marques ;
 *  - "ugc" : uniquement le kit UGC (personnalité, quotidien, matériel, portfolio).
 * Les DEUX modes partagent le même chargement/sauvegarde du blob `creators.mediakit`
 * (mêmes garde-fous) → un onglet « UGC » réutilise ce composant sans rien dupliquer.
 */
export function MediakitEditor({ mode = "standard" }: { mode?: "standard" | "ugc" }) {
  const creators = useCreators();
  const [selId, setSelId] = useState("");
  const selected = creators.find((c) => c.id === selId) ?? null;
  const [mk, setMk] = useState<MediaKit>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  // ID de la créatrice dont le blob a été LU AVEC SUCCÈS. Le save n'est autorisé
  // que si loadedId === selId : sinon un échec de lecture (réseau/RLS/quota)
  // afficherait un kit vide qui, une fois « enregistré », écraserait le vrai
  // media kit en base. Garde-fou anti perte de données silencieuse.
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  // Chiffres réels du créateur (relevés automatiques), pour vérifier ceux du kit.
  const [reel, setReel] = useState<{ ig?: unknown; tt?: unknown; yt?: unknown }>({});
  const mesures = useMesures();
  // Instantané (JSON) du kit tel que chargé / dernièrement enregistré : sert à
  // détecter les modifications non enregistrées.
  const [savedSnap, setSavedSnap] = useState<string | null>(null);
  const dirty = useMemo(
    () => !!selId && loadedId === selId && savedSnap !== null && JSON.stringify(mk) !== savedSnap,
    [mk, savedSnap, selId, loadedId],
  );
  // Créatrice courante, lue par les callbacks d'upload asynchrones : si elle a
  // changé pendant l'upload, le résultat est ignoré (sinon il atterrirait dans
  // le kit d'une autre créatrice).
  const selIdRef = useRef(selId);
  useEffect(() => {
    selIdRef.current = selId;
  }, [selId]);
  const forSel = <A extends unknown[]>(fn: (...args: A) => void) => {
    const at = selId;
    return (...args: A) => {
      if (selIdRef.current !== at) {
        toast("Image ignorée : le créateur a changé pendant l'envoi");
        return;
      }
      fn(...args);
    };
  };

  // Garde-fou onglet : prévient avant de quitter la page avec des modifs en cours.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    // Modifs non enregistrées : pas de mise à jour automatique de l'app.
    const release = holdUpdate();
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      release();
    };
  }, [dirty]);

  const changeCreator = async (id: string) => {
    if (id === selId) return;
    if (dirty && !(await askConfirm({ title: "Modifications non enregistrées", message: "Changer de créateur fera perdre ce qui n'est pas enregistré.", confirmLabel: "Perdre les modifications", danger: true }))) return;
    setSelId(id);
  };

  // Charge le blob mediakit de la créatrice choisie.
  useEffect(() => {
    if (!selId) {
      setMk({});
      setLoadedId(null);
      setSavedSnap(null);
      setLoadError(false);
      return;
    }
    let alive = true;
    setLoading(true);
    setLoadError(false);
    setLoadedId(null);
    setSavedSnap(null);
    setReel({});
    supabase
      .from("creators")
      .select("mediakit, ig, tt, yt")
      .eq("id", selId)
      .limit(1)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) {
          // Lecture échouée : NE PAS vider mk, NE PAS marquer chargé → save bloqué.
          setLoadError(true);
          setLoading(false);
          return;
        }
        const blob = (data?.[0]?.mediakit as MediaKit | null) ?? {};
        // slug par défaut = prénom de la créatrice
        if (!blob.slug && selected) blob.slug = slugify((selected.name || "").split(/\s+/)[0]);
        // Bio anglaise vide : on reprend la traduction déjà préparée (le site l'affiche
        // aussi en repli), sans la compter comme une modification non enregistrée.
        if (!blob.bioEn?.trim()) {
          const known = knownBioEn(blob.bio);
          if (known) blob.bioEn = known;
        }
        const row = data?.[0] as { ig?: unknown; tt?: unknown; yt?: unknown } | undefined;
        setReel({ ig: row?.ig, tt: row?.tt, yt: row?.yt });
        setMk(blob);
        setSavedSnap(JSON.stringify(blob));
        setLoadedId(selId);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selId, reloadKey]);

  // ---- helpers d'édition immuables ----
  const patch = (p: Partial<MediaKit>) => setMk((m) => ({ ...m, ...p }));
  const patchAudience = (p: Partial<NonNullable<MediaKit["audience"]>>) =>
    setMk((m) => ({ ...m, audience: { ...m.audience, ...p } }));
  const setPhoto = (key: string, url: string | null) =>
    setMk((m) => ({ ...m, photos: { ...(m.photos ?? {}), [key]: url } }));

  const save = async () => {
    if (!selId || saving) return;
    // Garde-fou : ne jamais écrire tant que le blob courant n'a pas été LU avec
    // succès, sinon on remplacerait le vrai media kit par un objet vide.
    if (loadedId !== selId) return toast("Media kit pas encore chargé, patiente ou recharge");
    setSaving(true);
    try {
      const desired = (mk.slug || "").trim() || slugify((selected?.name || "").split(/\s+/)[0]) || "createur";
      // Slug UNIQUE entre créatrices : le générateur du site déduplique les
      // collisions (-2/-3). On garantit l'unicité ici pour que le lien « Voir le
      // media kit » et l'URL publique pointent bien sur la page de CETTE créatrice.
      let slug = desired;
      try {
        // Même liste et même ordre que le site (public_mediakit : roster hors inactifs).
        const { data: all, error: allErr } = await supabase.from("creators").select("name, mediakit, status, sort_order").order("sort_order");
        const rows = ((all ?? []) as (MkRow & { status?: string | null })[]).filter((c) => (c.status ?? "actif") !== "inactif");
        if (!allErr && selected) slug = siteSlugFor(rows, selected.name, desired) ?? desired;
      } catch {
        /* si la vérif d'unicité échoue, on garde le slug désiré (le site dédupliquera au pire) */
      }
      // Retire les lignes vides laissées dans les listes (étiquette vide, marque
      // sans nom, prestation sans intitulé ni prix, plateforme sans clé).
      const mkAtSave = mk;
      const clean: MediaKit = {
        ...mk,
        slug,
        ...(mk.tags ? { tags: mk.tags.map((t) => t.trim()).filter(Boolean) } : {}),
        ...(mk.brands ? { brands: mk.brands.filter((b) => (b.name ?? "").trim()) } : {}),
        ...(mk.rates ? { rates: mk.rates.filter((r) => (r.label ?? "").trim() || (r.price ?? "").trim()) } : {}),
        ...(mk.platforms ? { platforms: mk.platforms.filter((p) => (p.key ?? "").trim()) } : {}),
      };
      const ok = await dbUpdate("creators", selId, { mediakit: clean });
      if (!ok) return toast("Enregistrement échoué, réessaie");
      // Si rien n'a bougé pendant l'enregistrement → on affiche la version nettoyée ;
      // sinon on garde les nouvelles saisies (elles restent « non enregistrées »).
      if (selIdRef.current !== selId) return;
      setMk((m) => (m === mkAtSave ? clean : { ...m, slug }));
      setSavedSnap(JSON.stringify(clean));
      toast("Media kit enregistré ✓");
    } finally {
      setSaving(false);
    }
  };

  // Importe followers + ER (dernière mesure par plateforme) depuis le calculateur.
  const importFromCalculator = async () => {
    if (!selected) return;
    invalidateAppState();
    let st: AppState;
    try {
      st = (await getAppState()) as AppState;
    } catch {
      return toast("Import impossible, réessaie");
    }
    const hist = ((st["engagementHistory"] as HistLike[]) ?? []).filter(
      (h) => (h.creator || "").toLowerCase() === (selected.name || "").toLowerCase(),
    );
    if (hist.length === 0) return toast("Aucune mesure dans le calculateur pour ce créateur");
    const latest = new Map<string, HistLike>();
    for (const h of hist) {
      if (!h.platform) continue;
      const cur = latest.get(h.platform);
      if (!cur || frTime(h.date ?? "") > frTime(cur.date ?? "")) latest.set(h.platform, h);
    }
    setMk((m) => {
      const platforms = [...(m.platforms ?? [])];
      for (const [key, h] of latest) {
        let i = platforms.findIndex((p) => p.key === key);
        if (i === -1) {
          platforms.push({ key });
          i = platforms.length - 1;
        }
        platforms[i] = {
          ...platforms[i],
          // La dernière mesure du calculateur REMPLACE l'existant (sinon on garde la valeur actuelle).
          followers: h.followers || platforms[i].followers,
          er: (h.er ?? "").replace(/\s/g, "") || platforms[i].er,
        };
      }
      return { ...m, platforms };
    });
    toast(`Followers + ER importés (${latest.size} plateforme${latest.size > 1 ? "s" : ""}) ✓`);
  };

  // Chiffres du kit (saisie en cours comprise) comparés aux chiffres réels.
  const controle = useMemo(
    () => (selected && loadedId === selId ? controlerKit({ name: selected.name, mediakit: mk, ...reel }, mesures) : null),
    [selected, loadedId, selId, mk, reel, mesures],
  );
  // « Mettre à jour » : les chiffres réels dans le formulaire (à enregistrer ensuite, comme l'import).
  const putRealNumbers = () => {
    if (!controle) return;
    const r = appliquerCorrections(mk, controle);
    if ("error" in r) return toast(r.error);
    if (!r.changements.length) return toast("Rien à changer");
    setMk(r.mediakit as MediaKit);
    toast("Chiffres réels mis dans le kit : clique sur Enregistrer");
  };

  // Nombre d'abonnés écrit dans la bio (saisie en cours comprise) comparé aux chiffres du kit.
  const controleBio = useMemo(() => (selId && loadedId === selId ? controlerBiosKit(mk) : null), [selId, loadedId, mk]);
  // « Corriger » : le nouveau nombre dans le champ, à relire puis à enregistrer.
  const fixBio = (b: BioPerimee) => {
    const champ = b.langue === "fr" ? "bio" : "bioEn";
    const bio = corrigerBio(mk[champ] ?? "", b);
    if (bio == null) return toast("La bio a changé, relis la");
    patch({ [champ]: bio });
    toast("Nombre corrigé dans la bio : clique sur Enregistrer");
  };

  // ---- petites listes éditables ----
  const setTags = (tags: string[]) => patch({ tags });
  const setBrands = (brands: BrandRow[]) => patch({ brands });
  const ugc = mk.ugc ?? {};
  const patchUgc = (p: Partial<UgcKit>) => setMk((m) => ({ ...m, ugc: { ...(m.ugc ?? {}), ...p } }));
  // Liste texte (matériel, collabs) éditée en une ligne par entrée.
  const ugcLines = (v: string[] | undefined) => (v ?? []).join("\n");
  const setUgcLines = (key: "gear" | "collabs", raw: string) =>
    patchUgc({ [key]: raw.split("\n").map((s) => s.trim()).filter(Boolean) } as Partial<UgcKit>);
  const setPlatforms = (platforms: PlatformBlock[]) => patch({ platforms });
  const setRates = (rates: RateRow[]) => patch({ rates });

  // « Calculer » : grille de tarifs depuis le barème de l'agence (page Tarifs) et les vraies
  // stats du créateur ; aperçu puis application dans le formulaire (à enregistrer ensuite).
  const [ratesPlan, setRatesPlan] = useState<{ merge: RatesMerge; missing: string[] } | null>(null);
  const [ratesBusy, setRatesBusy] = useState(false);
  const computeRates = async () => {
    if (!selId || ratesBusy) return;
    setRatesBusy(true);
    try {
      const { data, error } = await supabase.from("creators").select("*").eq("id", selId).maybeSingle();
      if (error || !data) return toast("Fiche illisible, réessaie");
      invalidateAppState();
      const st = (await getAppState()) as AppState;
      const calc = ratesFromPricing(creatorAudience(data as AudienceRow), (st["pricingRates"] as RateOverrides | undefined) ?? {});
      // Instagram : la grille de prix de Tarifs (même calcul que l'onglet Grille) ; les autres
      // plateformes gardent le calcul du barème tant qu'elles n'ont pas de grille à elles.
      const ig = await grilleDuCreateur(selId, Date.now());
      const rows = [...(ig ? lignesKit(ig) : []), ...calc.rows.filter((r) => !/instagram/i.test(r.label))];
      const missing = ig ? calc.missing.filter((m) => m !== "Instagram") : calc.missing;
      if (!rows.length) return toast(missing.length ? `Il manque les abonnés ${missing.join(", ")}` : "Aucune audience sur sa fiche");
      const merge = mergeRates(mk.rates ?? [], rows);
      if (!merge.added.length && !merge.replaced.length) return toast("La grille est déjà à jour");
      setRatesPlan({ merge, missing });
    } catch {
      toast("Calcul impossible, réessaie");
    } finally {
      setRatesBusy(false);
    }
  };
  const setCasting = (casting: Record<string, string>) => patch({ casting });

  // Adresse publique : même calcul que le build du site (« Lien » sinon prénom, doublons
  // -2, -3 dans l'ordre du roster). Sans « Lien », le kit existe quand même sous le prénom.
  const [siteRows, setSiteRows] = useState<MkRow[] | null>(null);
  useEffect(() => {
    let alive = true;
    supabase.from("public_mediakit").select("name, mediakit, sort_order").order("sort_order")
      .then(({ data, error }) => { if (alive && !error && data) setSiteRows(data as MkRow[]); });
    return () => { alive = false; };
  }, [selId]);
  // Toujours l'adresse que le site donnera à CE créateur (doublons -2, -3 compris) ; hors
  // de la liste publiée (créateur inactif), on montre seulement le lien saisi.
  const siteSlug = selected && siteRows ? (siteSlugFor(siteRows, selected.name, mk.slug) ?? (mk.slug?.trim() ? siteSlugify(mk.slug) : undefined)) : mk.slug?.trim() ? siteSlugify(mk.slug) : undefined;
  const publicUrl = siteSlug ? `https://ttpcreators.pro/mediakit/${siteSlug}/` : null;

  // ── Téléphone : la fiche du kit, puis une page par partie (`partie`). ──
  const phone = useIsPhone() && mode === "standard";
  const [partie, setPartie] = useState<PartieKit | null>(null);
  const haut = useRef<HTMLDivElement>(null);
  useEffect(() => setPartie(null), [selId]);
  const ouvrirPartie = (p: PartieKit) => glisser("avant", () => setPartie(p));
  const fermer = partie ? () => setPartie(null) : () => void changeCreator("");
  useEdgeSwipeBack(haut, phone && selId ? fermer : null, phone);
  /** La partie est-elle à l'écran ? Sur ordinateur, tout l'est. */
  const vu = (p: PartieKit) => !phone || partie === p;
  const pret = !!selId && !loading && !loadError && loadedId === selId;
  const compte = (n: number | undefined, rien = "Aucun") => ({ valeur: n ? String(n) : rien });
  const aCorriger = (controle?.aCorriger.length ?? 0) + (controleBio?.perimes.length ?? 0);
  const enregistrer = dirty && (
    <button type="button" onClick={() => void save()} disabled={saving} className="h-11 whitespace-nowrap px-4 text-[17px] font-medium text-primary disabled:opacity-50">
      {saving ? "Envoi…" : "Enregistrer"}
    </button>
  );
  const retourTelephone = phone && !!selId && (
    <RetourFiche label={partie ? titleCase(selected?.name ?? "Media kit") : "Media kit"} onClick={() => fermer()} actions={enregistrer || undefined}>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <button type="button" onClick={() => glisser("arriere", fermer)} className="flex items-center gap-1 text-[15px] font-medium text-primary">
          <ChevronLeft className="h-4 w-4" /> {partie ? titleCase(selected?.name ?? "Media kit") : "Créateurs"}
        </button>
        {enregistrer}
      </div>
    </RetourFiche>
  );

  return (
    <div ref={haut} className="space-y-4">
      {retourTelephone}
      {phone && pret && partie && <TitrePartie partie={partie} />}
      {/* En-tête : créatrice + voir + enregistrer */}
      {/* Kit standard sans créateur choisi : la liste du roster tient lieu de menu. */}
      {!phone && (selId || mode !== "standard") && (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
        {mode === "standard" && (
          <RetourFiche label="Créateurs" onClick={() => void changeCreator("")}>
          <button
            type="button"
            onClick={() => changeCreator("")}
            className="flex items-center gap-1 rounded-full px-2 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Tous les créateurs
          </button>
          </RetourFiche>
        )}
        <Select value={selId} onValueChange={changeCreator}>
          <SelectTrigger className="h-9 w-auto min-w-[220px] rounded-lg bg-surface" placeholder="Choisir un créateur" />
          <SelectContent>
            {creators.map((c, i) => (
              <SelectItem key={c.id} index={i} value={c.id}>
                {titleCase(c.name)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        </div>

        {selId && (
          <div className="flex flex-wrap items-center gap-2">
            {publicUrl && (
              <a
                href={lienInterne(publicUrl)}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-2 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover"
              >
                <ExternalLink className="h-3.5 w-3.5" /> <span>Voir le media kit</span>
              </a>
            )}
            {publicUrl && (
              <a
                href={lienInterne(`${publicUrl}en/`)}
                target="_blank"
                rel="noreferrer"
                title="Version anglaise, pour les marques étrangères"
                className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-2 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover"
              >
                <Languages className="h-3.5 w-3.5" /> <span>En anglais</span>
              </a>
            )}
            {publicUrl && mk.ugc?.enabled && (
              <a
                href={lienInterne(`${publicUrl}ugc/`)}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-2 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover"
              >
                <Clapperboard className="h-3.5 w-3.5" /> <span>Voir le kit UGC</span>
              </a>
            )}
            {publicUrl && (
              <PublishSiteButton
                disabled={saving}
                className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-2 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover disabled:opacity-50"
              />
            )}
            <button
              type="button"
              onClick={save}
              disabled={saving || loading || loadError || loadedId !== selId}
              className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" /> {saving ? "Enregistrement…" : "Enregistrer"}
            </button>
          </div>
        )}
      </div>
      )}

      {controle && mode === "standard" && (vu("chiffres") || (partie === "plateformes" && !controle.aCorriger.length)) && <KitCheckAlert controle={controle} onUpdate={putRealNumbers} verifier />}
      {controleBio && mode === "standard" && (vu("chiffres") || (partie === "profil" && !controleBio.perimes.length)) && <BioCheckAlert controle={controleBio} onFix={fixBio} />}

      {!selId && mode === "standard" ? (
        <MediakitRoster creators={creators} siteRows={siteRows} mesures={mesures} onOpen={(id) => glisser("avant", () => void changeCreator(id))} />
      ) : !selId ? (
        <div className="rounded-[24px] bg-surface p-10 text-center">
          <ImageIcon className="mx-auto h-8 w-8 text-faint" />
          <div className="mt-3 text-sm font-medium text-foreground">Choisis un créateur</div>
          <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
            Remplis son media kit : il se met à jour en ligne sur ttpcreators.pro/mediakit/&lt;lien&gt;.
          </p>
        </div>
      ) : loading ? (
        <LoadingRows label="Chargement" />
      ) : loadError ? (
        <div className={`${CARD} text-sm`}>
          <div className="font-medium text-foreground">Impossible de charger ce media kit.</div>
          <p className="mt-1 text-muted-foreground">
            Vérifie ta connexion. L'enregistrement est <strong>bloqué</strong> pour ne pas risquer d'écraser les
            données déjà en ligne.
          </p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="mt-3 rounded-full bg-primary px-4 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            Réessayer
          </button>
        </div>
      ) : phone && !partie ? (
        <FicheMediakit
          nom={selected?.name ?? ""}
          metier={(mk.tags ?? []).slice(0, 2).join(" · ")}
          photo={mk.photos?.hero ?? selected?.photo_url}
          theme={mk.theme}
          publicUrl={publicUrl}
          ugc={!!mk.ugc?.enabled}
          onOpen={ouvrirPartie}
          valeurs={{
            ...(aCorriger ? { chiffres: { valeur: String(aCorriger), alerte: true } } : {}),
            profil: { valeur: !mk.bio?.trim() ? "À écrire" : !mk.bioEn?.trim() ? "Sans anglais" : "" },
            photos: compte(["hero", "contact"].filter((k) => mk.photos?.[k]).length, "Aucune"),
            plateformes: compte(mk.platforms?.length),
            audience: { valeur: mk.audience?.age?.length || mk.audience?.pays?.length ? "" : "À remplir" },
            captures: compte(mk.statsShots?.length, "Aucune"),
            marques: compte(mk.brands?.length, "Aucune"),
            couleurs: { valeur: CREATOR_THEMES.find((x) => x.id === mkCreatorTheme(mk.theme))?.label },
            tarifs: compte(mk.rates?.length),
            casting: compte(Object.values(mk.casting ?? {}).filter(Boolean).length),
          }}
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
          {mode === "standard" && (
          <>
          {/* Couleurs du media kit (web + PDF, aussi la page UGC) */}
          {vu("couleurs") && (<section className={`${CARD} xl:col-span-2`}>
            <MediakitThemePicker value={mk.theme} onChange={(theme) => patch({ theme })} previewBase={publicUrl} />
          </section>)}

          {/* Colonne gauche : profil + photos (colonnes équilibrées, plus de vide sous « Profil ») */}
          <div className="flex min-w-0 flex-col gap-4 empty:hidden">
          {/* ---------------- PROFIL ---------------- */}
          {vu("profil") && (<section className={CARD}>
            <SectionHead icon={UserRound} title="Profil" />
            <div className="space-y-4">
              <div>
                <label className={LBL}>Adresse de la page</label>
                {/* Préfixe accolé au champ (un seul bloc bordé) */}
                <div className="flex overflow-hidden rounded-lg border border-border bg-surface text-[13px] focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                  <span className="flex shrink-0 items-center border-r border-border bg-muted px-3 text-muted-foreground">ttpcreators.pro/mediakit/</span>
                  <input
                    value={mk.slug ?? ""}
                    onChange={(e) => patch({ slug: slugify(e.target.value) })}
                    placeholder="candice"
                    className={BARE}
                  />
                </div>
              </div>
              <div>
                <label className={cn(LBL, "flex items-baseline justify-between gap-2")}>
                  <span>Bio</span>
                  <span className={cn("tabular-nums", (mk.bio ?? "").length > BIO_MAX ? "text-dangertext" : "text-faint")}>
                    {(mk.bio ?? "").length} / {BIO_MAX}
                  </span>
                </label>
                <textarea
                  value={mk.bio ?? ""}
                  onChange={(e) => patch({ bio: e.target.value })}
                  rows={6}
                  placeholder="Lucas est un créateur lifestyle & blogging basé à Paris…"
                  className={`${IN} min-h-[140px] resize-y leading-relaxed`}
                />
              </div>
              <div>
                <label className={cn(LBL, "flex items-baseline justify-between gap-2")}>
                  <span>Bio en anglais</span>
                  <span className={cn("tabular-nums", (mk.bioEn ?? "").length > BIO_MAX ? "text-dangertext" : "text-faint")}>
                    {(mk.bioEn ?? "").length} / {BIO_MAX}
                  </span>
                </label>
                <textarea
                  value={mk.bioEn ?? ""}
                  onChange={(e) => patch({ bioEn: e.target.value })}
                  rows={6}
                  lang="en"
                  placeholder="Candice is a Paris-based lifestyle & blogging creator…"
                  className={`${IN} min-h-[140px] resize-y leading-relaxed`}
                />
                <Note className="mt-1.5">
                  Les chiffres, l'audience, les étiquettes et les tarifs sont traduits automatiquement. Sans bio anglaise, la
                  page anglaise s'affiche sans bio (jamais en français).
                </Note>
              </div>
              <TagEditor tags={mk.tags ?? []} onChange={setTags} />
            </div>
          </section>)}

          {/* ---------------- PHOTOS ---------------- */}
          {vu("photos") && (<section className={CARD}>
            <SectionHead icon={ImageIcon} title="Photos" />
            <div className="flex flex-wrap gap-6">
              <ImageField
                label="Couverture"
                slug={mk.slug ?? ""}
                field="hero"
                url={mk.photos?.hero}
                onChange={forSel((u: string | null) => setPhoto("hero", u))}
                boxClass="h-44 w-36"
              />
              <ImageField
                label="Pages suivantes"
                slug={mk.slug ?? ""}
                field="contact"
                url={mk.photos?.contact}
                onChange={forSel((u: string | null) => setPhoto("contact", u))}
                boxClass="h-44 w-36"
              />
            </div>
            <Note className="mt-3">
              Portraits verticaux conseillés : le principal occupe toute la hauteur de la couverture, le secondaire sert
              aux pages plateformes et contact (sans lui, le principal est repris). Les images sont optimisées
              automatiquement. Après un upload, clique « Enregistrer » en haut.
            </Note>
          </section>)}

          </div>

          {/* Colonne droite : audience + captures de stats */}
          <div className="flex min-w-0 flex-col gap-4 empty:hidden">
          {/* ---------------- AUDIENCE ---------------- */}
          {vu("audience") && (<section className={CARD}>
            <SectionHead icon={Users} title="Audience" />
            <div className="space-y-5">
              <PctList
                title="Tranches d'âge"
                rows={mk.audience?.age ?? []}
                onChange={(age) => patchAudience({ age })}
                placeholderLabel="18–24 ans"
              />
              <div>
                <label className={LBL}>Genre</label>
                {/* Même cadre que les autres listes : libellé fixe + % aligné */}
                <div className={LIST}>
                  {(["femmes", "hommes"] as const).map((g) => (
                    <div key={g} className="flex items-center pr-1">
                      <span className="flex-1 px-3 py-2 text-[13px] text-muted-foreground">{g === "femmes" ? "Femmes" : "Hommes"}</span>
                      <PctCell
                        value={mk.audience?.gender?.[g] ?? ""}
                        onChange={(v) => patchAudience({ gender: { ...mk.audience?.gender, [g]: v } })}
                        placeholder={g === "femmes" ? "29" : "71"}
                      />
                      <span className="w-8 shrink-0" />
                    </div>
                  ))}
                </div>
              </div>
              <CountryList
                title="Pays principaux"
                placeholder="France"
                rows={mk.audience?.pays ?? []}
                onChange={(pays) => patchAudience({ pays })}
              />
              <CountryList
                title="Villes principales"
                placeholder="Paris"
                rows={mk.audience?.villes ?? []}
                onChange={(villes) => patchAudience({ villes })}
              />
              <PctList
                title="Formats"
                rows={mk.audience?.formats ?? []}
                onChange={(formats) => patchAudience({ formats })}
                placeholderLabel="Réels"
              />
            </div>
          </section>)}

          {/* ---------------- CAPTURES DE STATS ---------------- */}
          {vu("captures") && (<section className={CARD}>
            <SectionHead
              icon={BarChart3}
              title="Captures de stats"
              right={<span className="text-[12px] tabular-nums text-muted-foreground">{(mk.statsShots ?? []).length}/{MAX_STATS_SHOTS}</span>}
            />
            <div className="flex flex-wrap gap-4">
              {(mk.statsShots ?? []).map((u, i) => (
                <ImageField
                  key={`${i}-${u}`}
                  label=""
                  slug={mk.slug ?? ""}
                  field={`stat-${i}`}
                  url={u}
                  // La corbeille de l'ImageField renvoie null → on retire la capture de la liste.
                  onChange={forSel((nu: string | null) =>
                    setMk((m) => {
                      const next = [...(m.statsShots ?? [])];
                      if (nu) next[i] = nu;
                      else next.splice(i, 1);
                      return { ...m, statsShots: next };
                    }),
                  )}
                  boxClass="h-40 w-[104px]"
                />
              ))}
              {(mk.statsShots ?? []).length < MAX_STATS_SHOTS && (
                <ImageField
                  label=""
                  slug={mk.slug ?? ""}
                  field={`stat-${(mk.statsShots ?? []).length}`}
                  url={null}
                  onChange={forSel((nu: string | null) => {
                    if (nu) setMk((m) => ({ ...m, statsShots: [...(m.statsShots ?? []), nu].slice(0, MAX_STATS_SHOTS) }));
                  })}
                  boxClass="h-40 w-[104px]"
                />
              )}
            </div>
            <Note className="mt-3">
              Jusqu'à {MAX_STATS_SHOTS} captures d'insights (portée, audience, vues…). Elles s'affichent sur la page
              « En capture » du media kit (web et PDF), après les captures de profil. Après un upload, clique
              « Enregistrer » en haut.
            </Note>
          </section>)}

          </div>

          {/* ---------------- PLATEFORMES ---------------- */}
          {vu("plateformes") && (<section className={`${CARD} xl:col-span-2`}>
            <SectionHead
              icon={Share2}
              title="Plateformes"
              right={
                <button
                  type="button"
                  onClick={importFromCalculator}
                  className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover"
                >
                  <Wand2 className="h-3.5 w-3.5" /> {phone ? "Importer les chiffres" : "Importer followers + ER (calculateur)"}
                </button>
              }
            />
            <div className="space-y-3">
              {(mk.platforms ?? []).map((p, i) => (
                <PlatformEditor
                  key={i}
                  block={p}
                  slug={mk.slug ?? ""}
                  photo={mk.photos?.[p.key]}
                  onPhotoChange={forSel((u: string | null) => setPhoto(p.key, u))}
                  onChange={(next) => setPlatforms((mk.platforms ?? []).map((x, j) => (j === i ? next : x)))}
                  onRemove={() => setPlatforms((mk.platforms ?? []).filter((_, j) => j !== i))}
                />
              ))}
              <button
                type="button"
                onClick={() => setPlatforms([...(mk.platforms ?? []), { key: "instagram" }])}
                className={ADD}
              >
                <Plus className="h-3.5 w-3.5" /> Ajouter une plateforme
              </button>
            </div>
          </section>)}

          {/* ---------------- TARIFS ---------------- */}
          {vu("tarifs") && (<section className={`${CARD} xl:col-span-2`}>
            <SectionHead
              icon={Euro}
              title="Tarifs"
              hint={
                <>
                  Prix HT par prestation, pour l'agence seulement : ils ne sont jamais publiés sur le media kit (web, PDF,
                  deck agence).
                </>
              }
            />
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void computeRates()}
                disabled={ratesBusy || !selId}
                title="Remplit la grille avec le barème de l'agence (page Tarifs) et les vraies stats du créateur"
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-field px-4 text-[13px] font-semibold text-foreground transition-colors hover:bg-rowhover disabled:opacity-40"
              >
                <Wand2 className="h-4 w-4" /> {ratesBusy ? "Calcul…" : "Calculer"}
              </button>
              <span className="text-[12px] text-muted-foreground max-md:hidden">Prix d'un contenu, selon le barème de Tarifs.</span>
            </div>
            <RatesEditor rates={mk.rates ?? []} onChange={setRates} />
            {ratesPlan && (
              <KitRatesDialog
                title="Tarifs calculés"
                merge={ratesPlan.merge}
                hideRates={!!mk.hideRates}
                missing={ratesPlan.missing}
                confirmLabel="Remplir la grille"
                onConfirm={() => {
                  setRates(ratesPlan.merge.rates);
                  setRatesPlan(null);
                  toast("Grille remplie. Pense à enregistrer.");
                }}
                onClose={() => setRatesPlan(null)}
              />
            )}
            <div className="mt-3">
              <label className={LBL}><TitreChamp>Mention sous la grille</TitreChamp></label>
              <input
                value={mk.ratesNote ?? ""}
                onChange={(e) => patch({ ratesNote: e.target.value })}
                placeholder={DEFAULT_RATES_NOTE}
                className={IN}
              />
            </div>
            <div className="mt-3">
              <label className={LBL}><TitreChamp>Mention en anglais</TitreChamp></label>
              <input
                value={mk.ratesNoteEn ?? ""}
                onChange={(e) => patch({ ratesNoteEn: e.target.value })}
                lang="en"
                placeholder="Indicative rates, excluding VAT. Custom packages are available depending on the campaign."
                className={IN}
              />
            </div>
          </section>)}

          {/* ---------------- PROFIL CASTING ---------------- */}
          {vu("casting") && (<section className={`${CARD} xl:col-span-2`}>
            <SectionHead
              icon={ListChecks}
              title="Profil casting"
              hint="Alimente le tableau comparatif du deck agence (« qui fait quoi »). Coche ce que le créateur traite, et précise si utile (ex : Quotidien, Peau sèche, 1 chien)."
            />
            <CastingEditor value={mk.casting ?? {}} onChange={setCasting} />
          </section>)}

          {/* ---------------- MARQUES ---------------- */}
          {vu("marques") && (<section className={`${CARD} xl:col-span-2`}>
            <SectionHead
              icon={Store}
              title="Marques"
              right={<span className="text-[12px] tabular-nums text-muted-foreground">{(mk.brands ?? []).length} collaboration{(mk.brands ?? []).length > 1 ? "s" : ""}</span>}
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {(mk.brands ?? []).map((b, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    value={b.name}
                    onChange={(e) => setBrands((mk.brands ?? []).map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                    placeholder="Nom de la marque"
                    className={IN}
                  />
                  <button
                    type="button"
                    onClick={() => setBrands((mk.brands ?? []).filter((_, j) => j !== i))}
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setBrands([...(mk.brands ?? []), { name: "" }])}
              className={ADD}
            >
              <Plus className="h-3.5 w-3.5" /> Ajouter une marque
            </button>
            <Note className="mt-3">
              Les noms s'affichent comme des crédits de magazine sur la page « Marques et tarifs » : écris-les avec leur
              orthographe officielle (majuscules comprises, ex. « Sol de Janeiro », « air up »).
            </Note>
          </section>)}
          </>
          )}

          {/* ---------------- MEDIA KIT UGC (format à part) ---------------- */}
          {mode === "ugc" && (
          <section className={`${CARD} xl:col-span-2`}>
            <SectionHead
              icon={Clapperboard}
              title="Media kit UGC"
              hint={
                <>
                  Un format à part, orienté <span className="text-foreground">personne</span> (personnalité, quotidien, matériel, portfolio) plutôt
                  que chiffres. Page publique séparée : /mediakit/{mk.slug || "…"}/ugc/.
                </>
              }
              right={
              <button
                type="button"
                onClick={() => patchUgc({ enabled: !ugc.enabled })}
                className={cn(
                  "flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-[12px] font-medium transition-colors",
                  ugc.enabled ? "border border-border bg-muted text-foreground" : "border border-border text-muted-foreground hover:bg-rowhover",
                )}
              >
                <span className={cn("grid h-4 w-4 shrink-0 place-items-center rounded", ugc.enabled ? "bg-primary text-primary-foreground" : "border border-border")}>
                  {ugc.enabled && <Check className="h-3 w-3" />}
                </span>
                {ugc.enabled ? "Activé" : "Activer pour ce créateur"}
              </button>
              }
            />

            {ugc.enabled && (
              <div className="flex flex-col gap-4">
                <div>
                  <label className={LBL}><TitreChamp>Présentation (qui il est, sa personnalité, son univers)</TitreChamp></label>
                  <textarea
                    value={ugc.intro ?? ""}
                    onChange={(e) => patchUgc({ intro: e.target.value })}
                    rows={4}
                    placeholder="Ex : Créateur lifestyle basé dans le sud, passionné de rando et de café de spécialité…"
                    className={IN + " resize-y leading-relaxed"}
                  />
                </div>

                {/* Cadre de vie */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className={LBL}><TitreChamp>Région</TitreChamp></label>
                    <input value={ugc.region ?? ""} onChange={(e) => patchUgc({ region: e.target.value })} placeholder="Sud de la France" className={IN} />
                  </div>
                  <div>
                    <label className={LBL}><TitreChamp>Logement</TitreChamp></label>
                    <input value={ugc.home ?? ""} onChange={(e) => patchUgc({ home: e.target.value })} placeholder="Maison / Appartement" className={IN} />
                  </div>
                  <div>
                    <label className={LBL}><TitreChamp>Animaux</TitreChamp></label>
                    <input value={ugc.pets ?? ""} onChange={(e) => patchUgc({ pets: e.target.value })} placeholder="Chien, chat…" className={IN} />
                  </div>
                  <div>
                    <label className={LBL}><TitreChamp>Sports / activités</TitreChamp></label>
                    <input value={ugc.sports ?? ""} onChange={(e) => patchUgc({ sports: e.target.value })} placeholder="Yoga, surf, running…" className={IN} />
                  </div>
                </div>

                {/* Matériel + anciennes collabs */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <label className={LBL}><TitreChamp>Matériel (un par ligne)</TitreChamp></label>
                    <textarea
                      value={ugcLines(ugc.gear)}
                      onChange={(e) => setUgcLines("gear", e.target.value)}
                      rows={4}
                      placeholder={"DJI Osmo Pocket 3\nAppareil photo Sony\niPhone 15 Pro\nRinglight"}
                      className={IN + " resize-y leading-relaxed"}
                    />
                  </div>
                  <div>
                    <label className={LBL}><TitreChamp>Anciennes collaborations UGC (une par ligne)</TitreChamp></label>
                    <textarea
                      value={ugcLines(ugc.collabs)}
                      onChange={(e) => setUgcLines("collabs", e.target.value)}
                      rows={4}
                      placeholder={"Sephora\nRespire\nGymshark"}
                      className={IN + " resize-y leading-relaxed"}
                    />
                  </div>
                </div>

                {/* @ + abonnés (indicatif) */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={LBL}><TitreChamp>@ (indicatif)</TitreChamp></label>
                    <input value={ugc.handle ?? ""} onChange={(e) => patchUgc({ handle: e.target.value.replace(/^@/, "") })} placeholder="pseudo" {...keyboardProps("handle")} className={IN} />
                  </div>
                  <div>
                    <label className={LBL}><TitreChamp>Abonnés (indicatif)</TitreChamp></label>
                    <input value={ugc.followers ?? ""} onChange={(e) => patchUgc({ followers: e.target.value })} placeholder="Ex : 25 K" className={IN} />
                  </div>
                </div>

                {/* Portfolio visuel */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label className={LBL + " mb-0"}>Portfolio : anciens contenus UGC</label>
                    <span className="text-[11px] font-medium text-faint">{(ugc.portfolio ?? []).length}/{MAX_UGC_PORTFOLIO}</span>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {(ugc.portfolio ?? []).map((u, i) => (
                      <ImageField
                        key={`${i}-${u}`}
                        label=""
                        slug={mk.slug ?? ""}
                        field={`ugc-${i}`}
                        url={u}
                        onChange={forSel((nu: string | null) =>
                          setMk((m) => {
                            const next = [...(m.ugc?.portfolio ?? [])];
                            if (nu) next[i] = nu;
                            else next.splice(i, 1);
                            return { ...m, ugc: { ...(m.ugc ?? {}), portfolio: next } };
                          }),
                        )}
                        boxClass="h-40 w-[104px]"
                      />
                    ))}
                    {(ugc.portfolio ?? []).length < MAX_UGC_PORTFOLIO && (
                      <ImageField
                        label=""
                        slug={mk.slug ?? ""}
                        field={`ugc-${(ugc.portfolio ?? []).length}`}
                        url={null}
                        onChange={forSel((nu: string | null) => {
                          if (nu)
                            setMk((m) => ({
                              ...m,
                              ugc: { ...(m.ugc ?? {}), portfolio: [...(m.ugc?.portfolio ?? []), nu].slice(0, MAX_UGC_PORTFOLIO) },
                            }));
                        })}
                        boxClass="h-40 w-[104px]"
                      />
                    )}
                  </div>
                  <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
                    Jusqu'à {MAX_UGC_PORTFOLIO} visuels d'anciens contenus. Après un upload, clique « Enregistrer » en haut.
                  </p>
                </div>
              </div>
            )}
          </section>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- sous-éditeurs

/** Critères du tableau comparatif — MÊME liste (clés + ordre) que CASTING dans mediakit-agence.js (site). */
const CASTING_CRITERIA: { key: string; label: string; hint: string }[] = [
  { key: "sport", label: "Sport", hint: "Quotidien, running, Hyrox…" },
  { key: "mode", label: "Mode", hint: "Streetwear, chic…" },
  { key: "beaute", label: "Beauté / skincare", hint: "Peau sèche, experte…" },
  { key: "food", label: "Food", hint: "Healthy, recettes…" },
  { key: "wellness", label: "Bien-être", hint: "Yoga, santé mentale…" },
  { key: "voyage", label: "Voyage", hint: "Europe, long-courrier…" },
  { key: "deco", label: "Déco / maison", hint: "Appartement, maison…" },
  { key: "famille", label: "Famille", hint: "Maman, en couple…" },
  { key: "animaux", label: "Animaux", hint: "1 chien, 2 chats…" },
  { key: "pedago", label: "Contenu pédagogique", hint: "Tutos, conseils…" },
];

function CastingEditor({ value, onChange }: { value: Record<string, string>; onChange: (v: Record<string, string>) => void }) {
  const setKey = (k: string, v: string | null) => {
    const next = { ...value };
    if (v === null) delete next[k];
    else next[k] = v;
    onChange(next);
  };
  const phone = useIsPhone();
  return (
    <div className="overflow-hidden rounded-xl border border-border divide-y divide-border">
      {CASTING_CRITERIA.map((c) => {
        const v = value[c.key] ?? "";
        const on = v !== "";
        return (
          // Téléphone : la précision passe sous le nom, sur toute la largeur, quand c'est « Oui ».
          <div key={c.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-2 sm:grid-cols-[minmax(0,9rem)_auto_minmax(0,1fr)]">
            <span className="truncate text-[13px] font-medium text-foreground">{c.label}</span>
            {phone ? <IosSwitch checked={on} onChange={() => setKey(c.key, on ? null : "oui")} label={c.label} /> : <button
              type="button"
              onClick={() => setKey(c.key, on ? null : "oui")}
              aria-pressed={on}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors",
                on ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground hover:bg-rowhover",
              )}
            >
              <Check className={cn("h-3 w-3", !on && "opacity-30")} /> {on ? "Oui" : "Non"}
            </button>}
            <input
              value={v === "oui" ? "" : v}
              onChange={(e) => setKey(c.key, e.target.value.trim() ? e.target.value : on ? "oui" : null)}
              placeholder={`Précision : ${c.hint}`}
              className={cn(IN, "max-sm:col-span-2", !on && "max-sm:hidden")}
            />
          </div>
        );
      })}
    </div>
  );
}

const DEFAULT_RATES_NOTE = "Tarifs indicatifs HT. Des packages sont proposés selon le dispositif.";
const RATE_PRESETS = ["Story Instagram", "Post Instagram", "Réel Instagram", "Vidéo TikTok", "Contenu UGC", "Pack sur mesure"];

function RatesEditor({ rates, onChange }: { rates: RateRow[]; onChange: (r: RateRow[]) => void }) {
  const set = (i: number, p: Partial<RateRow>) => onChange(rates.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const used = new Set(rates.map((r) => r.label.trim().toLowerCase()));
  const presets = RATE_PRESETS.filter((p) => !used.has(p.toLowerCase()));
  const chip = "inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground";
  return (
    <div>
      {rates.length > 0 && (
        // Téléphone : une carte par prestation, le nom à côté du prix, la précision dessous (Marc, 30 déc.
        // 2026 : le prix prenait toute la ligne, le nom était coupé à deux lettres). Ordinateur : une ligne.
        <div className={cn(LIST, "max-sm:flex max-sm:flex-col max-sm:gap-2.5 max-sm:divide-y-0 max-sm:overflow-visible max-sm:rounded-none max-sm:border-0")}>
          {rates.map((r, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_4.75rem_2.75rem] items-stretch max-sm:overflow-hidden max-sm:rounded-xl max-sm:border max-sm:border-border sm:grid-cols-[minmax(0,1.1fr)_150px_minmax(0,1.3fr)_auto] sm:items-center">
              <input value={r.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="Réel Instagram" aria-label="Prestation" className={cn(BARE, "max-sm:font-medium")} />
              <div className="flex items-center max-sm:col-span-2 sm:border-l sm:border-border">
                <input
                  value={r.price}
                  onChange={(e) => set(i, { price: e.target.value })}
                  placeholder="1500"
                  inputMode="numeric"
                  aria-label="Prix HT"
                  className="w-full min-w-0 bg-transparent py-2 pl-3 text-right text-[13px] tabular-nums outline-none placeholder:text-faint focus:bg-rowhover/60 max-sm:pl-1"
                />
                <span className="shrink-0 pl-1 pr-3 text-[12px] text-muted-foreground">€ HT</span>
              </div>
              <input
                value={r.detail ?? ""}
                onChange={(e) => set(i, { detail: e.target.value })}
                placeholder="Précision, ex : + 2 repartages"
                aria-label="Précision"
                className={cn(BARE, "border-border max-sm:col-span-2 max-sm:border-t sm:border-l")}
              />
              <div className="grid place-items-center border-border max-sm:border-t">
                <button type="button" onClick={() => onChange(rates.filter((_, j) => j !== i))} className={cn(DEL, "sm:mr-1")} aria-label="Supprimer la prestation">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {presets.map((p) => (
          <button key={p} type="button" onClick={() => onChange([...rates, { label: p, price: "" }])} className={chip}>
            <Plus className="h-3 w-3" /> {p}
          </button>
        ))}
        <button type="button" onClick={() => onChange([...rates, { label: "", price: "" }])} className={chip}>
          <Euro className="h-3 w-3" /> Autre prestation
        </button>
      </div>
    </div>
  );
}

function TagEditor({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  return (
    <div>
      <label className={LBL}>Étiquettes (niche, ville, cible…)</label>
      {tags.length > 0 && (
        <div className={LIST}>
          {tags.map((t, i) => (
            <div key={i} className="flex items-center pr-1">
              <input
                value={t}
                onChange={(e) => onChange(tags.map((x, j) => (j === i ? e.target.value : x)))}
                placeholder="Lifestyle & Blogging"
                className={BARE}
              />
              <button type="button" onClick={() => onChange(tags.filter((_, j) => j !== i))} className={DEL} aria-label="Supprimer l'étiquette">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
      <button type="button" onClick={() => onChange([...tags, ""])} className={ADD}>
        <Plus className="h-3.5 w-3.5" /> Ajouter une étiquette
      </button>
    </div>
  );
}

function PctList({
  title,
  rows,
  onChange,
  placeholderLabel,
}: {
  title: string;
  rows: PctRow[];
  onChange: (r: PctRow[]) => void;
  placeholderLabel: string;
}) {
  return (
    <div>
      <label className={LBL}>{title}</label>
      {rows.length > 0 && (
        <div className={LIST}>
          {rows.map((r, i) => (
            <div key={i} className="flex items-center pr-1">
              <input
                value={r.label}
                onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                placeholder={placeholderLabel}
                className={BARE}
              />
              <PctCell value={r.pct} onChange={(v) => onChange(rows.map((x, j) => (j === i ? { ...x, pct: v } : x)))} placeholder="49" />
              <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} className={DEL} aria-label="Supprimer la ligne">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
      <button type="button" onClick={() => onChange([...rows, { label: "", pct: "" }])} className={ADD}>
        <Plus className="h-3.5 w-3.5" /> Ajouter une ligne
      </button>
    </div>
  );
}

function CountryList({ rows, onChange, title = "Localisation (pays)", placeholder = "France" }: { rows: CountryRow[]; onChange: (r: CountryRow[]) => void; title?: string; placeholder?: string }) {
  return (
    <div>
      <label className={LBL}>{title}</label>
      {rows.length > 0 && (
        <div className={LIST}>
          {rows.map((r, i) => (
            <div key={i} className="flex items-center pr-1">
              <input
                value={r.name}
                onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                placeholder={placeholder}
                className={BARE}
              />
              <PctCell value={r.pct} onChange={(v) => onChange(rows.map((x, j) => (j === i ? { ...x, pct: v } : x)))} placeholder="77" />
              <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} className={DEL} aria-label="Supprimer la ligne">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
      <button type="button" onClick={() => onChange([...rows, { name: "", pct: "" }])} className={ADD}>
        <Plus className="h-3.5 w-3.5" /> Ajouter une ligne
      </button>
    </div>
  );
}

function PlatformEditor({
  block,
  slug,
  photo,
  onPhotoChange,
  onChange,
  onRemove,
}: {
  block: PlatformBlock;
  slug: string;
  photo?: string | null;
  onPhotoChange: (url: string | null) => void;
  onChange: (b: PlatformBlock) => void;
  onRemove: () => void;
}) {
  const extras = PLATFORM_FIELDS[block.key] ?? [];
  const set = (k: keyof PlatformBlock, v: string) => onChange({ ...block, [k]: v });
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="mb-3 flex items-center gap-2">
        <span className="text-foreground">
          <PlatformIcon platform={block.key} className="h-4 w-4" />
        </span>
        <Select value={block.key} onValueChange={(v) => onChange({ ...block, key: v })}>
          <SelectTrigger className="h-9 w-auto min-w-[150px] rounded-lg bg-surface" placeholder="Plateforme" />
          <SelectContent>
            {PLATFORM_OPTIONS.map((p, i) => (
              <SelectItem key={p.key} index={i} value={p.key}>
                {p.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex-1" />
        <button
          type="button"
          onClick={onRemove}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-destructive"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className={LBL}><TitreChamp>Followers</TitreChamp></label>
          <input value={block.followers ?? ""} onChange={(e) => set("followers", e.target.value)} placeholder="10,3K" className={IN} />
        </div>
        <div>
          <label className={LBL}><TitreChamp>Taux d'engagement</TitreChamp></label>
          <input value={block.er ?? ""} onChange={(e) => set("er", e.target.value)} placeholder="0,89%" className={IN} />
        </div>
        <div>
          <label className={LBL}><TitreChamp>Tranche d'âge principale</TitreChamp></label>
          <input value={block.ageBracket ?? ""} onChange={(e) => set("ageBracket", e.target.value)} placeholder="18–24" className={IN} />
        </div>
        {extras.map((f) => (
          <div key={String(f.key)}>
            <label className={LBL}><TitreChamp>{f.label}</TitreChamp></label>
            <input
              value={(block[f.key] as string) ?? ""}
              onChange={(e) => set(f.key, e.target.value)}
              placeholder="—"
              className={IN}
            />
          </div>
        ))}
      </div>
      <div className="mt-3">
        <ImageField label="Capture du profil" slug={slug} field={block.key} url={photo} onChange={onPhotoChange} boxClass="h-40 w-24" />
      </div>
      <p className="mt-3 text-[12px] text-muted-foreground">
        Chiffres affichés sur la page « Plateformes » du media kit ({platLabel(block.key)}) ; la capture du profil s'affiche
        sur la page « En capture ». Les champs vides ne s'affichent pas.
      </p>
    </div>
  );
}

