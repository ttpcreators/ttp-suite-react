import { glisser } from "@/lib/glisser";
import { contexte, programmer } from "@/lib/programmer";
import { RetourFiche } from "@/components/mobile/retour-fiche";
import { estMiseEnPageIphone } from "@/lib/appNative";
import { SwipeRow } from "@/components/mobile/swipe-row";
import { useStickyState } from "@/lib/useStickyState";
import { TtpPlanning, TtpClock, TtpContacts, TtpGains, TtpNote, TtpPackage, TtpTrophy } from "@/components/icons/ttp-icons";
import { supabase } from "@/lib/supabase";
import { insecable } from "@/lib/typo";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { Spin } from "@/components/ui/loader";
import { useSearch, matchQuery } from "@/lib/search";
import { cn, titleCase } from "@/lib/utils";
import { Pencil, Trash2, X, UserRound, XCircle, Archive, CircleDot, Check, ListChecks, ChevronDown, ChevronLeft, RotateCcw, LayoutGrid, List as ListIcon, PanelsTopLeft, RefreshCw, Heart, MessageCircle, ExternalLink, Columns3, Search } from "@/components/icons";
import { Tabs } from "@/components/ui/animated-tabs";
import { FilterPanel, type FilterGroup } from "@/components/ui/filter-panel";
import { AnimatedBadge } from "@/components/ui/be-ui-animated-badge";
import { MailAvatar } from "@/components/mail-avatar";
import { brandDomainFrom, brandInitials, siteDomain } from "@/lib/mailAvatar";
import { getAppState, mergeAppStateKey, useAppState, type AppState } from "@/lib/appState";
import { ListeAccueil, PhraseAccueil } from "@/components/creator-accueil";
import { CarteAction, EtapesCollab, FenetreBrief, FenetreConcept, FenetreRelance, LigneCollabAction } from "@/components/collab-action";
import { actionCollab, CHEZ_LABEL, contenusDeLaCollab, depuis, factureDeLaCollab, mailContenu, phraseCollabs, rangerCollabs, type ActionCollab, type RelanceMotif } from "@/lib/collabAction";
import { cocherTacheEtape, liensDuContenu, useFaitsCollabs, type BriefCollab, type FactureCollab } from "@/lib/collabActionDb";
import { briefForCollab } from "@/lib/briefConcept";
import { reachConceptStep, validateConcept } from "@/lib/briefConceptDb";
import { notifyCreator } from "@/lib/push";
import { emailValide, ouvrirRelanceFacture } from "@/lib/factureRelance";
import { relanceEmail, type Reminders } from "@/lib/relance";
import { findBrandContact, type BrandContact } from "@/lib/contractRegistry";
import { foreignAmountLabel, totalsOf, type InvoiceDetailLike } from "@/lib/invoice";
import { useRestrictedViews } from "@/lib/restrictedViews";
import type { MailPrefill } from "@/components/mail-tools";
import { CollabTakeCard } from "@/components/collab-take";
import { billingFor, cashModeFor, commissionInvoiceLabel, mandatesFrom, readSettings } from "@/lib/compta";
import { collabRateFor, commissionMap, contractRatesFrom, dealOriginOf } from "@/lib/commission";
import { lazy, Suspense, useEffect, useRef, useState, type ReactElement } from "react";
import { dbInsert, dbUpdate, nextOrder } from "@/lib/db";
import { dbTrash } from "@/lib/trash";
import { toast } from "@/components/ui/toast";
import { toastTrashed } from "@/lib/trashUndo";
import { InlineForm, TextField, AutoGrowTextField, Picker, Field } from "@/components/ui/form";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { Groupe } from "@/components/ui/feuille-contexte";
import { ActionMenu, ConfirmDialog } from "@/components/ui/action-menu";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { useCreators } from "@/lib/useCreators";
import { useLiveKey } from "@/lib/useLive";
import { fmtDay, fmtDayAny, todayISO } from "@/lib/dates";
import { getCache, setCache } from "@/lib/viewCache";
import { STEPS, STEP_COUNT, PHASES, PAYOUT_STEP, ETAPES_REFONTE, etapeRefonte, stepDef, phaseOf, isDone, isInProgress, payoutNotedSince, type EtapeRefonte, type PhaseKey } from "@/lib/collabs";
import { ETAPE_BG } from "@/components/accueil-blocs";
import { EnTeteSurPlace, PageHeaderRow } from "@/components/ui/page-header";
import { COLLAB_TABS, normalizeCollabTab, type CollabTab } from "@/lib/collabTabs";
import { Gifting } from "@/views/Gifting";
import { Prospection } from "@/views/Prospection";
import { AlfredSurCollab } from "@/components/alfred-app";
import { requestIntent, useIntent } from "@/lib/openIntent";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { fmtCompact } from "@/lib/timeSeries";
import { igRefresh, igWhyText, postKind, useIgColumn, type IgCollab } from "@/lib/instagram";
import type { TtCollab } from "@/lib/tiktok";
import type { YtCollab } from "@/lib/youtube";
import { CreatorPickerField } from "@/components/ui/creator-picker";
import { DateInput } from "@/components/ui/date-range-picker";
import { lireAvecPublication, publicationAttendue } from "../../supabase/functions/_shared/publication.ts";
import { nomDuRoster } from "../../supabase/functions/_shared/nomRoster.ts";
import { useBlockedCreators } from "@/lib/useExclusivites";
import { CollabLinkedPanel, useCollabAutoTasks } from "@/components/collab-links";
import { CollabExcluPanel } from "@/components/exclu-alert";
import { CollabCreatorPanel } from "@/components/collab-creator";
import { CollabContenus } from "@/components/collab-contenus";
import { noterContenusTransmis } from "@/lib/contenusRecusDb";
import type { DocDepot } from "@/lib/contenusRecus";
import { FilDossier } from "@/components/fil-dossier";
import { CachetField } from "@/components/cachet-field";
import { CollabConformite } from "@/components/collab-conformite";
import { prochaineAction, QUI_LABEL } from "@/lib/collabQui";
import { CollabApporteur } from "@/components/collab-apporteur";
import { FilCommentaires } from "@/components/comment-thread";
import { cibleCollab } from "../../supabase/functions/_shared/commentaires.ts";
import { createStepTask } from "@/lib/collabLinksDb";
import { autoCollabSignee } from "@/lib/collabAutoDb";
import { lireCollabPrefill } from "@/lib/quotes";
import { gagneeHorsBilan } from "@/lib/collabAuto";
import { autoTaskFor, cachetAmount, cachetCurrency, cachetText, stepTaskTexts } from "@/lib/collabLinks";
import { dealKind } from "@/lib/dealKind";
import { DealBadge } from "@/components/ui/deal-badge";
import { putInvoicePrefill } from "@/lib/invoicePrefill";
import { useIsPhone, useIsWide } from "@/lib/iosUi";
import { haptic } from "@/lib/haptics";
import { LoadingBar, LoadingBoard, LoadingPhrase, LoadingRows, LoadingToolbar } from "@/components/ui/loading";
import { EmptyState } from "@/components/ui/empty-state";
import { TexteRepliable } from "@/components/ui/texte-repliable";

/** Chargée au premier mail : la page reste légère. */
const NewMailDialog = lazy(() => import("@/components/mail-tools").then((m) => ({ default: m.NewMailDialog })));

type Row = {
  id: string;
  brand: string;
  creator: string | null;
  contact: string | null;
  title: string | null;
  deliverables: string | null;
  cachet: string | null;
  step: number;
  status: string;
  note: string | null;
  sort_order: number;
  updated_at?: string | null;
  /** Jour de publication (SQL 2026-12-30) ; absent tant que la colonne manque. */
  publication_le?: string | null;
};
type StepRow = { collab_id: string; step: number; reached_at: string };

const STATUS_OPTS = [
  { value: "active", label: "En cours", dot: "bg-progress" },
  { value: "gagnee", label: "Gagnée", dot: "bg-ok" },
  { value: "perdue", label: "Perdue", dot: "bg-closed" },
  { value: "archivee", label: "Archivée", dot: "bg-closed" },
];
/** Une collab stagne si elle est restée trop longtemps sur l'étape courante. */
const STALE_DAYS = 7;

/** Couleur de pastille de la phase (mêmes tokens que le reste de l'app). */
const PHASE_DOT: Record<PhaseKey, string> = {
  // Style B : du gris clair au noir à mesure que la collab avance (une seule couleur dans l'app : l'orange des retards).
  negociation: "bg-border",
  production: "bg-faint",
  mesure: "bg-muted-foreground",
  facturation: "bg-foreground/70",
  cloture: "bg-foreground",
};

/** Ce que la tâche et la cloche d'une mention disent de la collab : « Marque × Créateur ». */
function titreCollab(row: Pick<Row, "brand" | "creator">): string {
  return `${row.brand ?? ""}${row.creator ? ` × ${titleCase(row.creator)}` : ""}`.trim() || "Une collab";
}

/** Nombre de publications attendues d'après les livrables (« 3 posts · 1 reel » → 4 ; stories exclues). */
function expectedPosts(d?: string | null): number {
  let n = 0;
  for (const m of (d ?? "").matchAll(/(\d+)\s*(posts?|reels?|carrousels?|carousels?|publications?|vid[ée]os?)/gi)) n += Number(m[1]);
  return n;
}

function daysSince(iso?: string | null): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.floor((Date.now() - t) / 86400000);
}

/** Une ligne de « La collab » : une pastille grise sur le site ; dans l'app iPhone, une ligne de liste avec son filet. */
const LIGNE_FAIT = "rounded-[14px] bg-panel px-3 py-2 iphone:min-h-[46px] iphone:rounded-none iphone:border-b iphone:border-border iphone:bg-transparent iphone:px-0 iphone:last:border-b-0";

export function Collabs() {
  const iosPhone = useIosPhone();
  const [rows, setRows] = useState<Row[] | null>(() => getCache<Row[]>("collabs"));
  // Relire la liste tout de suite : une collab créée ailleurs (un cadeau, un prospect) n'y est pas encore.
  const [relire, setRelire] = useState(0);
  const [steps, setSteps] = useState<Record<string, StepRow[]>>({});
  const [missing, setMissing] = useState(false); // table pas encore créée (migration à lancer)
  // Publications de la marque repérées sur Instagram (ig-sync, chaque nuit dès l'étape 4).
  const [igCollabs, putIgCollab] = useIgColumn<IgCollab>("collabs", "id");
  const [igBusy, setIgBusy] = useState<string | null>(null);
  const [ttCollabs, setTtCollabs] = useState<Record<string, TtCollab>>({});
  const [ytCollabs, setYtCollabs] = useState<Record<string, YtCollab>>({});
  // Adresses des contacts (marque → e-mail) : sert à trouver le logo de chaque marque.
  const [brandContacts, setBrandContacts] = useState<BrandContact[]>([]);
  useEffect(() => {
    let alive = true;
    void fetchAllRows<BrandContact>((from, to) => supabase.from("contacts").select("brand, email, person, first_name, creator").order("id").range(from, to)).then(({ data, error }) => {
      if (alive && !error) setBrandContacts((data as BrandContact[] | null) ?? []);
    });
    return () => {
      alive = false;
    };
  }, []);
  const [error, setError] = useState(false);
  const { query } = useSearch();
  const creators = useCreators();
  const live = useLiveKey();
  // Vidéos TikTok repérées (tt-sync) ; colonne absente avant le SQL TikTok : rien.
  useEffect(() => {
    let alive = true;
    void supabase.from("collabs").select("id, tt").not("tt", "is", null).then(({ data, error }) => {
      if (!alive || error) return;
      const m: Record<string, TtCollab> = {};
      for (const r of (data as { id: string; tt: TtCollab | null }[] | null) ?? []) if (r.tt) m[r.id] = r.tt;
      setTtCollabs(m);
    });
    // Pareil pour YouTube (yt-sync) ; requête à part : colonne absente avant son SQL.
    void supabase.from("collabs").select("id, yt").not("yt", "is", null).then(({ data, error }) => {
      if (!alive || error) return;
      const m: Record<string, YtCollab> = {};
      for (const r of (data as { id: string; yt: YtCollab | null }[] | null) ?? []) if (r.yt?.posts?.length) m[r.id] = r.yt;
      setYtCollabs(m);
    });
    return () => {
      alive = false;
    };
  }, [live]);

  const [phaseFilter, setPhaseFilter] = useState<string>("__all__");
  const [statusFilter, setStatusFilter] = useStickyState<string>("collabs:statut", ["__all__", ...STATUS_OPTS.map((o) => o.value)], "active");
  const [creatorFilter, setCreatorFilter] = useState<string>("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  // Affichage : par étape (tableau en 5 colonnes sur ordinateur, liste par étape sur
  // téléphone, par défaut depuis la refonte du 21/12/2026), détail (liste + fiche à droite),
  // cartes ou liste. Retenu sur l'appareil (nouvelle clé : chacun retrouve une première fois « Par étape »).
  const [layout, setLayout] = useStickyState("collabs:vue-refonte", ["board", "detail", "cards", "list"] as const, "board");
  // Classeur : Payées (les collabs) · Gifting · Négociations (src/lib/collabTabs.ts).
  const [onglet, setOnglet] = useStickyState<CollabTab>("collabs:onglet", COLLAB_TABS, "payees");
  // « gifting@<id> » : l'onglet, puis la fiche de ce cadeau (ou de cette négociation).
  useIntent("collabs:tab", (t) => {
    const [nom, id] = (t ?? "").split("@");
    const choisi = normalizeCollabTab(nom);
    setOnglet(choisi);
    if (id && choisi !== "payees") requestIntent(choisi === "gifting" ? "gift:voir" : "prospect:voir", id);
  });
  // Collab ouverte dans l'affichage détail (retenue sur l'appareil) ; sur petit écran,
  // la fiche s'ouvre à la place de la liste.
  const [selId, setSelId] = useState<string | null>(() => {
    try {
      return localStorage.getItem("ttp:ui:collabs:ouverte");
    } catch {
      return null;
    }
  });
  const [phoneDetail, setPhoneDetail] = useState(false);
  // Une fiche est ouverte dans Gifting ou Négociations (téléphone).
  const [ficheOnglet, setFicheOnglet] = useState(false);
  const wide = useIsWide();
  const phone = useIsPhone();
  // Téléphone : le « + » monte dans la barre de titre (comme sur l'Accueil).
  const telephone = useIsPhone();
  // Le mois en cours, sous le titre (« 12 collabs actives · décembre »).
  const [mois] = useState(() => new Date().toLocaleDateString("fr-FR", { month: "long" }));
  // Changer d'affichage referme la fiche ouverte (sinon « Par étape » s'ouvrirait sur elle).
  const changeLayout = (v: typeof layout) => {
    setPhoneDetail(false);
    setLayout(v);
  };
  const pick = (id: string) => {
    glisser("avant", () => {
      setSelId(id);
      setPhoneDetail(true);
    });
    try {
      localStorage.setItem("ttp:ui:collabs:ouverte", id);
    } catch {
      /* stockage indisponible */
    }
  };

  // formulaire de création
  const [formOpen, setFormOpen] = useState(false);
  // « Ouvrir » d'une collab bloquée (Aujourd'hui) : affichage détail, filtres levés, fiche ouverte.
  useIntent("collab:open", (id) => {
    if (!id) return;
    setOnglet("payees");
    // « Par étape » garde son affichage : la fiche s'ouvre à la place du tableau.
    if (layout !== "board") changeLayout("detail");
    if (statusFilter !== "__all__" && statusFilter !== "active") setStatusFilter("active");
    setPhaseFilter("__all__");
    setCreatorFilter("");
    if (!rows?.some((r) => r.id === id)) setRelire((n) => n + 1);
    pick(id);
  });
  const [brand, setBrand] = useState("");
  const [creator, setCreator] = useState("");
  const [contact, setContact] = useState("");
  const [title, setTitle] = useState("");
  const [deliverables, setDeliverables] = useState("");
  const [cachet, setCachet] = useState("");
  // Montant tapé illisible dans le champ Cachet : enregistrement bloqué (cachet jamais vidé).
  const [cachetBad, setCachetBad] = useState<string | null>(null);
  const [note, setNote] = useState("");
  // Date de publication : le champ n'apparaît qu'une fois la colonne créée (SQL 2026-12-30).
  const [avecDate, setAvecDate] = useState(false);
  const [publi, setPubli] = useState("");
  // « Nouvelle collab » de la palette ⌘K : ouvre le formulaire de création. « Créer la collab »
  // d'un devis accepté (Facturation › Devis) le préremplit : marque, créateur, livrables, cachet.
  useIntent("collab:new", (data) => {
    setOnglet("payees");
    setFormOpen(true);
    const p = lireCollabPrefill(data);
    if (!p) return;
    setBrand(p.brand);
    // Le créateur du devis est du texte libre : on ne garde que le nom du roster (lot 1 de
    // docs/DONNEES-ET-ALFRED.md, la collab « … × À » venait de là).
    const r = creators.length ? nomDuRoster(p.creator, creators.map((c) => c.name)) : null;
    setCreator(r ? ("nom" in r ? r.nom : "") : p.creator);
    if (r && "erreur" in r) toast(`Créateur à choisir : ${r.erreur}`);
    setDeliverables(p.deliverables);
    setCachet(p.cachet);
    setCachetBad(null);
  });

  // édition
  const [editId, setEditId] = useState<string | null>(null);
  const [eBrand, setEBrand] = useState("");
  // Créateurs en exclusivité avec un concurrent de la marque saisie : signalés, jamais en tête.
  const blockedNew = useBlockedCreators(brand);
  const blockedEdit = useBlockedCreators(eBrand);
  const [eContact, setEContact] = useState("");
  const [eTitle, setETitle] = useState("");
  const [eDeliverables, setEDeliverables] = useState("");
  const [eCachet, setECachet] = useState("");
  const [eCachetBad, setECachetBad] = useState<string | null>(null);
  const [eCreator, setECreator] = useState("");
  const [eNote, setENote] = useState("");
  const [ePubli, setEPubli] = useState("");
  const [eSite, setESite] = useState("");
  // Sites des marques saisis par l'agence (blob partagé `brandSites` : clé = nom de marque
  // en minuscules → domaine). Sert à afficher le logo quand aucun contact ne le donne.
  const { data: brandSites } = useAppState<Record<string, string>>((st) => (st["brandSites"] as Record<string, string>) ?? {});
  const siteOf = (brand: string) => brandSites?.[brand.trim().toLowerCase()] ?? "";

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await lireAvecPublication("id,brand,creator,contact,title,deliverables,cachet,step,status,note,sort_order,updated_at", (cols) =>
        supabase.from("collabs").select(cols).order("sort_order"));
      if (!active) return;
      if (res.error) {
        // 42P01 = table inexistante → la migration n'a pas encore été appliquée.
        if (res.error.code === "42P01" || /does not exist/i.test(res.error.message)) setMissing(true);
        else setError(true);
        // Rafraîchissement raté : on garde les collabs déjà affichées (l'erreur ne
        // s'affiche que s'il n'y a rien à montrer).
        setRows((prev) => prev ?? []);
        return;
      }
      const list = (res.data as unknown as Row[]) ?? [];
      setAvecDate(res.avecDate);
      setError(false);
      setCache("collabs", list);
      setRows(list);
      // historique daté des étapes (best-effort ; sert aux dates + à la détection de stagnation)
      const st = await supabase.from("collab_steps").select("collab_id, step, reached_at").order("reached_at");
      if (!active) return;
      if (!st.error && st.data) {
        const map: Record<string, StepRow[]> = {};
        for (const s of st.data as StepRow[]) (map[s.collab_id] ??= []).push(s);
        setSteps(map);
      }
    })();
    return () => {
      active = false;
    };
  }, [live, relire]);

  const checkIg = async (row: Row) => {
    setIgBusy(row.id);
    const r = await igRefresh<IgCollab>("collab", row.id);
    setIgBusy(null);
    if (!r.ig) return toast(r.error === "meta_non_configure" ? "Instagram n'est pas encore relié à Meta" : "Vérification impossible, réessaie");
    putIgCollab(row.id, r.ig);
    const n = r.ig.posts?.length ?? 0;
    toast(r.ig.why ? `Instagram : ${igWhyText(r.ig.why)}` : n ? `${n} publication${n > 1 ? "s" : ""} repérée${n > 1 ? "s" : ""} ✓` : "Rien de publié qui cite la marque pour l'instant");
  };
  /** Bloc « Publications repérées » (dès l'étape Tournage). */
  const igBlockFor = (row: Row) => {
    if (row.step < 4) return null;
    const ig = igCollabs[row.id];
    const posts = ig?.posts ?? [];
    // Vidéos TikTok de la créatrice qui citent la marque (tt-sync, si elle a connecté son TikTok).
    const ttPosts = ttCollabs[row.id]?.posts ?? [];
    const ytPosts = ytCollabs[row.id]?.posts ?? [];
    const total = posts.length + ttPosts.length + ytPosts.length;
    const expected = expectedPosts(row.deliverables);
    return (
      <div className="mt-2 rounded-xl bg-panel px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            <PlatformIcon platform="instagram" className="h-3.5 w-3.5" /> Publications repérées
            {(expected > 0 || total > 0) && (
              <span className={cn("font-semibold", expected > 0 && total >= expected ? "text-signaltext" : "text-foreground")}>
                · {total}{expected > 0 ? ` / ${expected}` : ""}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void checkIg(row)}
            disabled={igBusy === row.id}
            title="Chercher maintenant les posts qui citent la marque"
            className="flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground disabled:opacity-50"
          >
            {igBusy === row.id ? <Spin size={12} /> : <RefreshCw className="h-3 w-3" />} Vérifier
          </button>
        </div>
        {total > 0 ? (
          <div className="mt-1.5 flex flex-col gap-1">
            {posts.map((p) => (
              <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg bg-surface px-2 py-1.5 text-[11px] transition-colors hover:bg-rowhover">
                <span className="shrink-0 font-semibold text-foreground">{postKind(p)}</span>
                <span className="shrink-0 text-faint">{fmtDayAny(p.at)}</span>
                <span className="ml-auto flex shrink-0 items-center gap-2 tabular-nums text-muted-foreground">
                  {p.likes != null && <span className="flex items-center gap-0.5"><Heart className="h-3 w-3" />{fmtCompact(p.likes)}</span>}
                  <span className="flex items-center gap-0.5"><MessageCircle className="h-3 w-3" />{fmtCompact(p.comments)}</span>
                  {p.reach != null && <span title="Comptes touchés">{fmtCompact(p.reach)} touchés</span>}
                  <ExternalLink className="h-3 w-3 text-faint" />
                </span>
              </a>
            ))}
            {ttPosts.map((p) => (
              <a key={`tt${p.id}`} href={p.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg bg-surface px-2 py-1.5 text-[11px] transition-colors hover:bg-rowhover">
                <span className="flex shrink-0 items-center gap-1 font-semibold text-foreground"><PlatformIcon platform="tiktok" className="h-3.5 w-3.5" />TikTok</span>
                <span className="shrink-0 text-faint">{fmtDayAny(p.at)}</span>
                <span className="ml-auto flex shrink-0 items-center gap-2 tabular-nums text-muted-foreground">
                  {p.views != null && <span title="Vues">{fmtCompact(p.views)} vues</span>}
                  {p.likes != null && <span className="flex items-center gap-0.5"><Heart className="h-3 w-3" />{fmtCompact(p.likes)}</span>}
                  {p.comments != null && <span className="flex items-center gap-0.5"><MessageCircle className="h-3 w-3" />{fmtCompact(p.comments)}</span>}
                  <ExternalLink className="h-3 w-3 text-faint" />
                </span>
              </a>
            ))}
            {ytPosts.map((p) => (
              <a key={`yt${p.id}`} href={p.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg bg-surface px-2 py-1.5 text-[11px] transition-colors hover:bg-rowhover">
                <span className="flex shrink-0 items-center gap-1 font-semibold text-foreground"><PlatformIcon platform="youtube" className="h-3.5 w-3.5" />{p.short ? "Short" : "YouTube"}</span>
                <span className="shrink-0 text-faint">{fmtDayAny(p.at)}</span>
                <span className="ml-auto flex shrink-0 items-center gap-2 tabular-nums text-muted-foreground">
                  {p.views != null && <span title="Vues">{fmtCompact(p.views)} vues</span>}
                  {p.likes != null && <span className="flex items-center gap-0.5"><Heart className="h-3 w-3" />{fmtCompact(p.likes)}</span>}
                  {p.comments != null && <span className="flex items-center gap-0.5"><MessageCircle className="h-3 w-3" />{fmtCompact(p.comments)}</span>}
                  <ExternalLink className="h-3 w-3 text-faint" />
                </span>
              </a>
            ))}
            {row.step < 6 && <div className="mt-0.5 text-[10px] font-medium text-signaltext">C'est en ligne : tu peux passer à l'étape « Publication ».</div>}
          </div>
        ) : (
          <div className="mt-1 text-[11px] text-faint">
            {ig?.why ? igWhyText(ig.why) : ig?.at ? "Rien de publié qui cite la marque pour l'instant." : "Vérifié chaque nuit, sauf les stories."}
          </div>
        )}
      </div>
    );
  };

  /**
   * Repère visuel d'une collab : le logo de la marque (trouvé comme dans Contacts et
   * Mails, sinon sa lettre teintée de la phase), avec la photo du créateur en médaillon.
   */
  const brandMark = (row: Row, size: "sm" | "lg", onAccent = false) => {
    const key = row.brand.trim().toLowerCase();
    const email = brandContacts.find((c) => (c.brand ?? "").trim().toLowerCase() === key && c.email)?.email ?? null;
    return (
      <span className="relative shrink-0">
        <MailAvatar
          name={row.brand}
          email={email}
          brand={row.brand}
          brandDomain={siteOf(row.brand) || brandDomainFrom(brandContacts, row.brand)}
          className={size === "lg" ? "h-14 w-14 rounded-[20px]" : "h-9 w-9 rounded-[11px]"}
          // Pas de logo trouvé : monogramme gris clair (plus de carré noir plein) (« PI », « OA »).
          fallback={brandInitials(row.brand)}
          fallbackClassName={cn(
            "font-medium tracking-[-0.02em]",
            size === "lg" ? "text-[20px]" : "text-[12.5px]",
            onAccent ? "bg-primary-foreground text-primary" : size === "lg" ? "text-foreground ring-1 ring-inset ring-border iphone:ring-0" : "bg-field text-foreground",
          )}
        />
        {row.creator && (
          <CreatorAvatar
            name={row.creator}
            photoUrl={photoOf(row.creator)}
            className={cn(
              "absolute rounded-full ring-2",
              size === "lg" ? "-bottom-1 -right-1 h-6 w-6 text-[10px]" : "-bottom-1.5 -right-1.5 h-[18px] w-[18px] text-[8px]",
              onAccent ? "ring-primary" : "ring-surface",
            )}
          />
        )}
      </span>
    );
  };

  const photoOf = (name?: string | null) =>
    name ? creators.find((c) => c.name.toLowerCase() === name.toLowerCase())?.photo_url ?? null : null;

  /** Date à laquelle l'étape courante d'une collab a été atteinte (pour « depuis X j »). */
  const reachedAt = (row: Row): string | null => {
    const list = steps[row.id];
    if (list && list.length) {
      const hit = [...list].reverse().find((s) => s.step === row.step);
      if (hit) return hit.reached_at;
    }
    return row.updated_at ?? null;
  };
  const staleDays = (row: Row): number | null => {
    // En cours ou déjà gagnée mais pas bouclée : il reste des étapes, elle peut stagner.
    if (!isInProgress(row.status, row.step)) return null;
    const d = daysSince(reachedAt(row));
    return d !== null && d >= STALE_DAYS ? d : null;
  };

  const resetForm = () => {
    setBrand(""); setCreator(""); setContact(""); setTitle(""); setDeliverables(""); setCachet(""); setCachetBad(null); setNote(""); setPubli("");
  };

  // Créateur hors roster (texte provisoire, nom mal écrit) : refusé, il serait invisible pour le
  // créateur et ses chiffres ne se rattacheraient à personne. Vide : permis (pas encore choisi).
  const creatorRefuse = (nom: string): string | null => {
    if (!creators.length) return null; // roster pas encore lu : on ne bloque pas
    const r = nomDuRoster(nom, creators.map((c) => c.name));
    return r && "erreur" in r ? r.erreur : null;
  };

  const submit = async () => {
    if (!brand.trim()) return toast("Renseigne la marque");
    if (cachetBad) return toast(cachetBad);
    const refus = creatorRefuse(creator);
    if (refus) return toast(refus);
    const row = {
      brand: brand.trim(), creator: creator || null, contact: contact.trim() || null,
      title: title.trim() || null, deliverables: deliverables.trim() || null,
      cachet: cachet.trim() || null, note: note.trim() || null,
      step: 1, status: "active", sort_order: nextOrder(rows ?? []),
      ...(avecDate ? { publication_le: publi || null } : {}),
    };
    const created = await dbInsert("collabs", row);
    if (!created) return toast("Erreur, réessaie");
    setRows([created as unknown as Row, ...(rows ?? [])]);
    // Qui encaisse : le réglage de la page Compta (défaut : le créateur), écrit sur la collab
    // pour que les collabs déjà créées ne changent pas si le réglage change.
    const st = await getAppState().catch(() => ({}) as AppState);
    void mergeAppStateKey("collabCashMode", { [(created as unknown as Row).id]: readSettings(st.comptaSettings).encaissement });
    toast("Collab créée ✓");
    // Prospect ouvert de la marque : passe « Signé », relié à la collab (jamais bloquant).
    void autoCollabSignee((created as unknown as Row).id).then((msgs) => msgs.forEach((m) => toast(m)));
    setFormOpen(false);
    resetForm();
  };

  const startEdit = (row: Row) => {
    setEditId(row.id);
    setEBrand(row.brand);
    setEContact(row.contact ?? "");
    setETitle(row.title ?? "");
    setEDeliverables(row.deliverables ?? "");
    setECachet(row.cachet ?? "");
    setECachetBad(null);
    setECreator(row.creator ?? "");
    setENote(row.note ?? "");
    setEPubli(row.publication_le ?? "");
    setESite(siteOf(row.brand));
  };
  const saveEdit = async (id: string) => {
    if (!eBrand.trim()) return toast("Renseigne la marque");
    if (eCachetBad) return toast(eCachetBad);
    const avant = (rows ?? []).find((r) => r.id === id)?.creator ?? "";
    const refus = eCreator !== avant ? creatorRefuse(eCreator) : null;
    if (refus) return toast(refus);
    const patch = {
      brand: eBrand.trim(), contact: eContact.trim() || null, title: eTitle.trim() || null,
      deliverables: eDeliverables.trim() || null, cachet: eCachet.trim() || null,
      creator: eCreator || null, note: eNote.trim() || null,
      ...(avecDate ? { publication_le: ePubli || null } : {}),
    };
    if (!(await dbUpdate("collabs", id, patch))) return toast("Erreur, réessaie");
    setRows((rows ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r)));
    // Site de la marque (pour son logo) : partagé avec toute l'équipe, rangé par nom de marque.
    const key = patch.brand.toLowerCase();
    const domain = siteDomain(eSite);
    if (eSite.trim() && !domain) toast("Site de la marque non reconnu, ex. selia.fr");
    else if (domain !== siteOf(patch.brand)) {
      const ok = domain ? await mergeAppStateKey("brandSites", { [key]: domain }) : await mergeAppStateKey("brandSites", {}, [key]);
      if (!ok) toast("Site de la marque non enregistré, réessaie");
    }
    toast("Collab mise à jour ✓");
    setEditId(null);
  };

  // La date de publication se choisit aussi depuis la fiche, sans passer par « Modifier ».
  const setPublication = async (row: Row, le: string) => {
    const avant = row.publication_le ?? null;
    const poser = (v: string | null) => setRows((rs) => (rs ?? []).map((r) => (r.id === row.id ? { ...r, publication_le: v } : r)));
    poser(le || null);
    if (await dbUpdate("collabs", row.id, { publication_le: le || null })) return toast(le ? `Publication le ${fmtDay(le)} ✓` : "Date retirée ✓");
    poser(avant);
    toast("Erreur, réessaie");
  };

  // Tâche créée à chaque étape franchie (réglage d'équipe, activé par défaut).
  const [autoTasks] = useCollabAutoTasks();
  // « Créer la facture » : Facturation s'ouvre sur un brouillon prérempli. Selon qui encaisse
  // (bloc « Ce que je prends », src/lib/compta.ts) : la facture à la marque (cachet), ou la
  // facture de la commission de l'agence au créateur quand la marque paie le créateur.
  const createInvoice = async (row: Row) => {
    const amount = cachetAmount(row.cachet);
    const st = await getAppState().catch(() => ({}) as AppState);
    const mode = cashModeFor(row.id, row.creator, (st.collabCashMode as Record<string, string>) ?? {}, mandatesFrom(st.contractHistory));
    let ok: boolean;
    // Taux du contrat selon l'origine du deal (fiche collab), sinon celui de la fiche du créateur.
    const rate = collabRateFor(row.creator, dealOriginOf(row.id, st.collabDealOrigin), contractRatesFrom(st.contractHistory), commissionMap(creators), (st.creatorCommission as Record<string, number>) ?? {});
    if (mode === "createur") {
      const commission = totalsOf([{ id: "c", label: "", qty: 1, unit: amount }], true, 0, rate).commission;
      ok = putInvoicePrefill({
        creator: "",
        brand: titleCase(row.creator ?? "") || "Créateur",
        lines: [{ label: commissionInvoiceLabel(row.brand, rate), unit: commission }],
        collabId: row.id,
        kind: "commission",
        franchise: readSettings(st.comptaSettings).vatRegime !== "assujetti",
      });
    } else {
      ok = putInvoicePrefill({
        creator: row.creator ?? "",
        brand: row.brand,
        lines: [{ label: row.deliverables?.trim() || row.title?.trim() || `Collab ${row.brand}`, unit: amount }],
        collabId: row.id,
        currency: cachetCurrency(row.cachet),
        commissionRate: rate,
        // Au nom de l'agence, ou du créateur (mandat) : choix de la collab, sinon le réglage de la page Compta.
        onBehalf: billingFor(row.id, (st.collabCashMode as Record<string, string>) ?? {}, readSettings(st.comptaSettings)) === "mandat",
      });
    }
    if (!ok) return toast("Impossible de préparer la facture");
    window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "facturation" }));
  };

  // « Préparer le bilan » (étape 11) : la page Bilan s'ouvre sur le bilan prérempli de la collab.
  const prepareRecap = (row: Row) => {
    requestIntent("collab:recap", row.id);
    window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "debrief" }));
  };

  // Faire avancer / positionner l'étape (le trigger côté base date le changement).
  const stepBusy = useRef(new Set<string>());
  // `faite` : le gros bouton vient de faire la tâche que l'étape crée, elle est cochée.
  const setStep = async (row: Row, next: number, opts: { faite?: boolean } = {}): Promise<boolean> => {
    const clamped = Math.min(STEP_COUNT, Math.max(1, next));
    if (clamped === row.step) return true;
    // Un changement d'étape à la fois par collab : un double clic sautait deux étapes.
    if (stepBusy.current.has(row.id)) return false;
    if (clamped > row.step) haptic("succes");
    stepBusy.current.add(row.id);
    const prev = row.step;
    const prevStatus = row.status;
    // Dernière étape atteinte : une collab en cours passe « gagnée » d'elle-même.
    const status = clamped === STEP_COUNT && row.status === "active" ? "gagnee" : row.status;
    setRows((rs) => (rs ?? []).map((r) => (r.id === row.id ? { ...r, step: clamped, status } : r)));
    const saved = await dbUpdate("collabs", row.id, status !== prevStatus ? { step: clamped, status } : { step: clamped });
    stepBusy.current.delete(row.id);
    if (!saved) {
      setRows((rs) => (rs ?? []).map((r) => (r.id === row.id ? { ...r, step: prev, status: prevStatus } : r)));
      toast("Erreur, réessaie");
      return false;
    }
    // Reflète le changement dans l'historique local (pour les dates, sans re-fetch).
    setSteps((m) => ({ ...m, [row.id]: [...(m[row.id] ?? []), { collab_id: row.id, step: clamped, reached_at: new Date().toISOString() }] }));
    if (clamped > prev) {
      toast(`Étape ${clamped} · ${stepDef(clamped).short} ✓`);
      if (opts.faite) void cocherTacheEtape(row, clamped);
      else if (autoTasks && autoTaskFor(clamped, row)) {
        void createStepTask({ id: row.id, brand: row.brand, creator: row.creator, step: clamped, status: row.status }, clamped).then((r) => {
          if (r === "created") toast(`Tâche ajoutée : ${autoTaskFor(clamped, row)?.text ?? ""}`);
          // Après le SQL du 27/11, la base crée elle-même la tâche de l'étape : on la retrouve ici.
          else if (r === "exists") toast(`Tâche de l'étape : ${autoTaskFor(clamped, row)?.text ?? ""}`);
          else if (r === "verifier") toast(`Tâche de l'étape : ${stepTaskTexts(clamped, row).at(-1) ?? ""}`);
          else if (r === "error") toast("Tâche de l'étape non créée");
        });
      }
      if (clamped >= PAYOUT_STEP && prev < PAYOUT_STEP) void checkPayout(row);
    }
    return true;
  };

  // « Créateur payé » sans versement noté dans Reversements (blob `creatorPayouts`) depuis
  // la facture de la collab : on le signale, sans bloquer l'étape.
  const [payoutAsk, setPayoutAsk] = useState<string | null>(null);
  const checkPayout = async (row: Row) => {
    if (!row.creator) return;
    const [st, inv] = await Promise.all([
      getAppState().catch(() => null),
      supabase.from("invoices").select("date, created_at").eq("collab_id", row.id),
    ]);
    if (!st || inv.error) return;
    // La marque paie le créateur (mode « créateur ») : rien à lui verser.
    if (cashModeFor(row.id, row.creator, (st.collabCashMode as Record<string, string>) ?? {}, {}) === "createur") return;
    const dates = ((inv.data as { date: string | null; created_at: string | null }[] | null) ?? [])
      .map((i) => String(i.date || i.created_at || "").slice(0, 10)).filter(Boolean).sort();
    if (!payoutNotedSince(st.creatorPayouts, row.creator, dates[0] ?? null)) setPayoutAsk(titleCase(row.creator));
  };

  // ── La vraie action de chaque collab (src/lib/collabAction.ts) ──
  const fondateur = !useRestrictedViews().includes("facturation");
  const faits = useFaitsCollabs(fondateur);
  const { data: cashModes } = useAppState<Record<string, string>>((st) => (st["collabCashMode"] as Record<string, string>) ?? {});
  const briefDe = (row: Row): BriefCollab | null | undefined => (faits?.briefs ? briefForCollab(row, faits.briefs) : undefined);
  const factureDe = (row: Row): FactureCollab | null | undefined => (faits?.factures ? factureDeLaCollab(faits.factures.filter((x) => x.collab_id === row.id)) : undefined);
  const contenusDe = (row: Row) => contenusDeLaCollab(faits?.depots ?? [], row);
  const actionDe = (row: Row): ActionCollab | null =>
    actionCollab(row, {
      brief: briefDe(row),
      contenu: contenusDe(row).length > 0,
      facture: factureDe(row),
      fondateur,
      gifting: dealKind(row.cachet) === "gifting",
      payeeAuCreateur: cashModeFor(row.id, row.creator, cashModes ?? {}, {}) === "createur",
    });
  const [fenetre, setFenetre] = useState<{ genre: "brief" | "concept"; id: string; brief: BriefCollab } | { genre: "relance"; id: string; motif: RelanceMotif | "reponse" } | null>(null);
  // `contenus` : dépôts du mail « Envoyer à la marque » (Contenus reçus), notés transmis une fois le mail parti.
  const [mail, setMail] = useState<{ id: string; prefill: MailPrefill; contenus?: string[] } | null>(null);
  const [mailCharge, setMailCharge] = useState(false);
  const [occupee, setOccupee] = useState<string | null>(null);
  const aller = (vue: string) => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: vue }));

  const envoyerBrief = async (row: Row): Promise<boolean> => {
    if (row.step < 2 && !(await setStep(row, 2))) return false;
    if (row.creator) notifyCreator("brief", row.creator, row.brand, row.id);
    return true;
  };
  const validerConcept = async (row: Row, brief: BriefCollab): Promise<boolean> => {
    if (!(await validateConcept(brief.id))) {
      toast("Erreur, réessaie");
      return false;
    }
    if (row.creator) notifyCreator("brief-update", row.creator, `Concept validé · ${row.brand}`, brief.id);
    if (await reachConceptStep(row.id)) etapeAtteinte(row, 3);
    toast("Concept validé ✓");
    return true;
  };
  /** L'étape a avancé en base sans passer par `setStep` : reflétée à l'écran. */
  const etapeAtteinte = (row: Row, n: number) => {
    setRows((rs) => (rs ?? []).map((r) => (r.id === row.id && r.step < n ? { ...r, step: n } : r)));
    setSteps((m) => ({ ...m, [row.id]: [...(m[row.id] ?? []), { collab_id: row.id, step: n, reached_at: new Date().toISOString() }] }));
  };
  // Contenu reçu : le mail pour la marque s'ouvre, à relire. La collab avance une fois le mail parti.
  const preparerMailContenu = async (row: Row, depots?: DocDepot[]) => {
    setOccupee(row.id);
    const choisis = depots ?? contenusDe(row);
    const r = await liensDuContenu(choisis).catch(() => null);
    setOccupee(null);
    if (!r) return toast("Contenu indisponible, réessaie");
    const contact = findBrandContact(brandContacts, row.brand);
    const to = emailValide(row.contact) ? String(row.contact).trim() : contact?.email?.trim() ?? "";
    if (r.parMail) toast("Contenu reçu par mail : joins-le avant d'envoyer");
    setMailCharge(true);
    setMail({ id: row.id, contenus: choisis.map((d) => d.id), prefill: { key: `collab-contenu:${row.id}`, to, ...mailContenu(row, r.liens, contact?.first_name) } });
  };
  const relancerPaiement = async (iv: FactureCollab) => {
    const st = await getAppState().catch(() => ({}) as AppState);
    const label = foreignAmountLabel(((st.invoiceDetails ?? {}) as Record<string, InvoiceDetailLike>)[iv.id]);
    const facture = label ? { ...iv, amountLabel: label } : iv;
    const { subject, body } = relanceEmail(facture, ((st.invoiceReminders ?? {}) as Reminders)[iv.id]?.count ?? 0);
    ouvrirRelanceFacture({ invoice: facture, genre: "relance", subject, body });
  };
  /** Le gros bouton : prépare l'action de l'étape. Rien ne part ni n'est émis ici. */
  const agir = (row: Row, a: ActionCollab | null) => {
    const g = a?.geste;
    if (!g) return;
    if (typeof g === "object") return setFenetre({ genre: "relance", id: row.id, motif: g.relancer });
    const brief = briefDe(row);
    const iv = factureDe(row);
    switch (g) {
      case "choisir-createur":
        pick(row.id);
        return startEdit(row);
      case "creer-brief":
        requestIntent("brief:new", JSON.stringify({ collabId: row.id, brand: row.brand, creator: row.creator ?? "" }));
        return aller("briefs");
      case "ouvrir-briefs":
        return aller("briefs");
      case "completer-brief":
        return brief ? modifierBrief(brief.id) : undefined;
      case "envoyer-brief":
        return brief ? setFenetre({ genre: "brief", id: row.id, brief }) : undefined;
      case "valider-concept":
        return brief ? setFenetre({ genre: "concept", id: row.id, brief }) : undefined;
      case "envoyer-contenu":
        return void preparerMailContenu(row);
      case "creer-facture":
        return void createInvoice(row);
      case "ouvrir-facture":
        if (!iv) return;
        requestIntent("facture:open", iv.id);
        return aller("facturation");
      case "relancer-paiement":
        return iv ? void relancerPaiement(iv) : undefined;
      case "verser":
        return aller("reversements");
      case "bilan":
        return prepareRecap(row);
      case "passer":
        // Produits offerts : pas de tâche « Relancer pour le paiement » ni « Reverser » à laisser traîner.
        return void setStep(row, row.step + 1, { faite: row.step < 9 && dealKind(row.cachet) === "gifting" });
    }
  };
  /** Toute l'histoire de la marque (components/fiche-marque.tsx). */
  const voirMarque = (brand: string) => {
    requestIntent("contacts:marque", brand);
    aller("contacts");
  };
  const modifierBrief = (id: string) => {
    setFenetre(null);
    requestIntent("brief:open", id);
    aller("briefs");
  };

  const setStatus = async (row: Row, status: string) => {
    if (status === "archivee") haptic("retrait");
    const prev = row.status;
    setRows((rs) => (rs ?? []).map((r) => (r.id === row.id ? { ...r, status } : r)));
    if (!(await dbUpdate("collabs", row.id, { status }))) {
      setRows((rs) => (rs ?? []).map((r) => (r.id === row.id ? { ...r, status: prev } : r)));
      toast("Erreur, réessaie");
    } else if (gagneeHorsBilan(prev, status, row.step)) {
      // Gagnée à la main avant le bilan : le prospect de la marque passe « Signé ». Pas après
      // l'étape 11 (bilan, renouvellement) : ce n'est plus la signature.
      void autoCollabSignee(row.id).then((msgs) => msgs.forEach((m) => toast(m)));
    }
  };

  const del = async (row: Row) => {
    if (await dbTrash("collabs", row.id, row.brand, row.creator || undefined)) {
      setRows((rows ?? []).filter((r) => r.id !== row.id));
      toastTrashed("collabs", row.id, () => setRows((prev) => [row, ...(prev ?? []).filter((x) => x.id !== row.id)]), "Déplacée dans la corbeille");
    } else toast("Erreur, réessaie");
  };

  const toggleExpand = (id: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });


  const ALL = "__all__";
  // Tous les filtres, sauf éventuellement une facette (pour compter ses pastilles sur les autres filtres).
  const matchesExcept = (row: Row, skip: "phase" | "statut" | null): boolean => {
    if (!matchQuery(query, row.brand, row.creator ?? "", row.title ?? "", row.contact ?? "")) return false;
    // « En cours » : aussi une collab gagnée qui a encore des étapes (elle attend toujours quelqu'un).
    if (skip !== "statut" && statusFilter !== ALL && row.status !== statusFilter && !(statusFilter === "active" && isInProgress(row.status, row.step))) return false;
    if (skip !== "phase" && phaseFilter !== ALL && phaseOf(row.step) !== phaseFilter) return false;
    if (creatorFilter !== "" && (row.creator ?? "").toLowerCase() !== creatorFilter.toLowerCase()) return false;
    return true;
  };
  const filtered = (rows ?? []).filter((row) => matchesExcept(row, null));

  // ── éléments partagés par la carte et la ligne ──
  const statusMetaFor = (row: Row) =>
    row.status === "gagnee" ? { variant: "success" as const, label: "Gagnée" }
    : row.status === "perdue" ? { variant: "danger" as const, label: "Perdue" }
    : row.status === "archivee" ? { variant: "neutral" as const, label: "Archivée" }
    : isDone(row.step) ? { variant: "success" as const, label: "Bouclée" }
    : { variant: "info" as const, label: "En cours" };

  const menuFor = (row: Row, taille?: string) => (
    <ActionMenu
      buttonClassName={taille}
      items={[
        { key: "edit", label: "Modifier", icon: Pencil, onClick: () => startEdit(row) },
        { key: "rdv", label: "Planifier", icon: TtpPlanning, onClick: () => programmer({
          title: `Point ${row.brand}`,
          who: row.creator ?? undefined,
          collabId: row.id,
          description: contexte(["Collab", [row.brand, row.title].filter(Boolean).join(", ")], ["Livrables", row.deliverables], ["Étape", `${row.step} sur ${STEP_COUNT}`], ["Contact marque", row.contact], ["Note", row.note]),
        }) },
        { key: "marque", label: "Voir la marque", icon: TtpContacts, onClick: () => voirMarque(row.brand) },
        ...(row.status !== "active" ? [{ key: "reopen", label: "Remettre en cours", icon: RotateCcw, onClick: () => setStatus(row, "active") }] : []),
        { key: "won", label: "Marquer gagnée", icon: TtpTrophy, onClick: () => setStatus(row, "gagnee"),
          // Avant la dernière étape, « gagnée » se confirme (la dernière étape le fait d'elle-même).
          ...(!isDone(row.step) && row.status !== "gagnee" ? { confirm: { title: "Marquer gagnée", message: `La collab « ${row.brand} » est à l'étape ${row.step} sur ${STEP_COUNT}. La marquer gagnée maintenant ?`, confirmLabel: "Marquer gagnée" } } : {}) },
        { key: "lost", label: "Marquer perdue", icon: XCircle, onClick: () => setStatus(row, "perdue") },
        { key: "archive", label: "Archiver", icon: Archive, onClick: () => setStatus(row, "archivee") },
        { key: "delete", label: "Mettre à la corbeille", icon: Trash2, danger: true, onClick: () => del(row) },
      ]}
    />
  );

  /** Progression segmentée (11 segments, remplis jusqu'à l'étape courante) ; clic = aller à l'étape. */
  const progressFor = (row: Row) => (
    <div className="flex gap-1">
      {STEPS.map((s) => (
        <button
          key={s.n}
          type="button"
          title={`${s.n}. ${s.label}`}
          onClick={() => setStep(row, s.n)}
          className={cn(
            "h-1.5 flex-1 rounded-full transition-colors",
            s.n <= row.step ? PHASE_DOT[s.phase] : "bg-border hover:bg-muted-foreground/40",
          )}
        />
      ))}
    </div>
  );

  /** Historique détaillé des 11 étapes (dates), affiché en dépliant. */
  const stepsListFor = (row: Row) => {
    const stepHits = steps[row.id] ?? [];
    const dateForStep = (n: number): string | null => {
      const hit = [...stepHits].reverse().find((s) => s.step === n);
      return hit ? hit.reached_at : null;
    };
    return (
      <ol className="mt-3 flex flex-col gap-0.5 border-t border-border pt-3">
        {STEPS.map((s) => {
          const reachedStep = s.n < row.step;
          const current = s.n === row.step;
          const d = dateForStep(s.n);
          return (
            <li key={s.n}>
              <button
                type="button"
                onClick={() => setStep(row, s.n)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[11px] transition-colors hover:bg-rowhover",
                  current ? "font-semibold text-foreground" : reachedStep ? "text-muted-foreground" : "text-faint",
                )}
              >
                {reachedStep ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-signal" />
                ) : current ? (
                  <CircleDot className="h-3.5 w-3.5 shrink-0 text-primary" />
                ) : (
                  <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-border" />
                )}
                <span className="flex-1 truncate">{s.n}. {s.label}</span>
                {d && <span className="shrink-0 tabular-nums text-faint">{fmtDayAny(d)}</span>}
              </button>
            </li>
          );
        })}
      </ol>
    );
  };

  /** Bouton « étape suivante » (ou « Collab bouclée ») + bouton de dépliage des étapes. */
  const actionsFor = (row: Row, compact = false) => {
    const isOpen = expanded.has(row.id);
    const h = compact ? "h-8" : "h-[38px]";
    const a = actionDe(row);
    return (
      <>
        {isDone(row.step) ? (
          <div className={cn("flex items-center justify-center gap-1.5 rounded-lg border border-signal/30 bg-signal/[0.08] px-3 text-[11px] font-semibold text-signal", h, compact ? "max-md:flex-1" : "flex-1")}>
            <Check className="h-3.5 w-3.5" /> Collab bouclée
          </div>
        ) : (
          <>
            {a?.bouton ? (
              <button
                type="button"
                onClick={() => agir(row, a)}
                disabled={!faits || occupee === row.id}
                className={cn("flex items-center justify-center whitespace-nowrap rounded-full px-3 text-[12px] font-medium transition-opacity hover:opacity-90 disabled:opacity-50", a.chez === "toi" ? "bg-primary text-primary-foreground" : "bg-field text-foreground", h, compact ? "max-md:flex-1" : "flex-1")}
              >
                {compact ? a.court : a.bouton}
              </button>
            ) : (
              <span className={cn("flex min-w-0 items-center truncate text-[12px] text-muted-foreground md:max-w-[8rem]", h, compact ? "max-md:flex-1" : "flex-1")}>{a?.ligne ?? a?.titre ?? ""}</span>
            )}
            {a && a.geste !== "passer" && (
              <button type="button" onClick={() => void setStep(row, row.step + 1)} title={`C'est déjà fait : passer à « ${stepDef(row.step + 1).short} »`} aria-label="C'est déjà fait" className={cn("grid w-9 shrink-0 place-items-center rounded-full bg-field text-muted-foreground transition-colors hover:text-foreground", h)}>
                <Check className="h-3.5 w-3.5" />
              </button>
            )}
          </>
        )}
        <button
          type="button"
          onClick={() => toggleExpand(row.id)}
          className={cn("flex shrink-0 items-center gap-1 rounded-full border border-border px-3 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground", h)}
          title="Voir toutes les étapes"
          aria-expanded={isOpen}
        >
          <ListChecks className="h-3.5 w-3.5" />
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", isOpen && "rotate-180")} />
        </button>
      </>
    );
  };

  // ── carte d'une collab ──
  const renderCard = (row: Row): ReactElement => {
    if (editId === row.id) {
      const champs = (
        <>
          <Groupe>
            <TextField label="Marque" value={eBrand} onChange={setEBrand} placeholder="Nom" />
            <CreatorPickerField label="Créateur" value={eCreator} onChange={setECreator} creators={creators} blocked={blockedEdit} />
            <TextField label="Campagne" value={eTitle} onChange={setETitle} placeholder="Été 2027" />
            <TextField label="Contact" value={eContact} onChange={setEContact} placeholder="Prénom Nom" />
          </Groupe>
          <Groupe>
            <TextField label="Livrables" value={eDeliverables} onChange={setEDeliverables} placeholder="3 posts, 1 reel" />
            <CachetField value={eCachet} onChange={setECachet} onInvalid={setECachetBad} />
            {avecDate && <TextField label="Publication" type="date" value={ePubli} onChange={setEPubli} />}
          </Groupe>
          <Groupe note="Il sert à trouver son logo.">
            <TextField label="Site de la marque" value={eSite} onChange={setESite} placeholder="marque.fr" keyboard="url" />
          </Groupe>
          <AutoGrowTextField label="Note" value={eNote} onChange={setENote} placeholder="Contexte, angle, points d'attention…" mentions={creators} />
        </>
      );
      if (iosPhone) return <InlineForm key={row.id} open title="Modifier la collab" submitLabel="Enregistrer" onClose={() => setEditId(null)} onSubmit={() => saveEdit(row.id)}>{champs}</InlineForm>;
      return (
        <div key={row.id} className="flex flex-col rounded-[24px] bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-sm font-semibold">Modifier</div>
            <button type="button" onClick={() => setEditId(null)} className="text-faint hover:text-foreground" title="Annuler">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-col gap-3">
            {champs}
            <button
              type="button"
              onClick={() => saveEdit(row.id)}
              className="h-[42px] shrink-0 rounded-full bg-primary px-5 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              Enregistrer
            </button>
          </div>
        </div>
      );
    }

    const def = stepDef(row.step);
    const stale = staleDays(row);
    const reached = reachedAt(row);
    const isOpen = expanded.has(row.id);
    const statusMeta = statusMetaFor(row);

    return (
      <SwipeRow key={row.id} className="rounded-2xl" actions={[{ key: "archive", label: "Archiver", icon: Archive, tone: "gray", onClick: () => void setStatus(row, "archivee") }, { key: "delete", label: "Supprimer", icon: Trash2, tone: "red", onClick: () => void del(row) }]}>
        <div className="flex flex-col rounded-[24px] bg-card p-4 transition-colors hover:bg-rowhover">
          {/* En-tête : logo + marque + menu */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              {brandMark(row, "sm")}
              <div className="min-w-0">
              <h2 className="truncate text-[14px] font-semibold tracking-tight text-foreground">{row.brand}</h2>
              {(row.title || dealKind(row.cachet)) && (
                <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                  {row.title && <span className="truncate">{row.title}</span>}
                  <DealBadge kind={dealKind(row.cachet)} />
                </p>
              )}
            </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <AnimatedBadge status={statusMeta.variant} size="sm">{statusMeta.label}</AnimatedBadge>
              {menuFor(row)}
            </div>
          </div>

          {/* Créatrice + contact */}
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
            {row.creator ? (
              <span className="flex items-center gap-1.5">
                <CreatorAvatar name={row.creator} photoUrl={photoOf(row.creator)} className="h-5 w-5 rounded-full text-[9px]" />
                {titleCase(row.creator)}
              </span>
            ) : (
              <span className="flex items-center gap-1.5"><UserRound className="h-3.5 w-3.5 text-faint" /> Aucun créateur</span>
            )}
            {row.contact && <span className="truncate">Contact · {row.contact}</span>}
          </div>

          {/* Étape courante */}
          <div className="mt-3 rounded-xl bg-panel px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
                <span className={cn("size-2 rounded-full", PHASE_DOT[def.phase])} />
                Étape {row.step} / {STEP_COUNT}
              </div>
              {stale !== null && (
                <span className="flex items-center gap-1 rounded-full bg-amber/15 px-2 py-0.5 text-[9px] font-semibold text-amber">
                  <TtpClock className="h-3 w-3" /> {stale} j à cette étape
                </span>
              )}
            </div>
            <div className="mt-1 text-[13px] font-semibold text-foreground">{def.label}</div>
            {/* progression segmentée (11 segments, remplis jusqu'à l'étape courante) */}
            <div className="mt-2">{progressFor(row)}</div>
            {reached && (
              <div className="mt-1.5 text-[10px] text-faint">Depuis le {fmtDayAny(reached)}</div>
            )}
            {/* Lot 7 : la prochaine étape, qui doit agir, et si l'attente est normale. */}
            {isInProgress(row.status, row.step) && (() => {
              const next = prochaineAction(row.step, daysSince(reached));
              if (!next) return null;
              return (
                <div className={cn("mt-1.5 text-[11px]", next.enRetard ? "font-semibold text-dangertext" : "text-muted-foreground")}>
                  Prochaine : {stepDef(next.step).short} · à faire par {QUI_LABEL[next.qui]}
                  {next.enRetard ? ` (normalement sous ${next.delai} j)` : ""}
                </div>
              );
            })()}
          </div>

          {/* Note de création */}
          {row.note && (
            <div className="mt-2 flex items-start gap-1.5 text-[11px] text-muted-foreground">
              <TtpNote className="mt-0.5 h-3 w-3 shrink-0 text-faint" />
              <span className="line-clamp-2 whitespace-pre-line">{row.note}</span>
            </div>
          )}

          {/* Livrables + cachet */}
          {(row.deliverables || row.cachet) && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-panel px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                  <TtpPackage className="h-3 w-3" /> Livrables
                </div>
                <div className="mt-1 truncate text-[12px] font-medium text-foreground">{row.deliverables || "—"}</div>
              </div>
              <div className="rounded-xl bg-panel px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                  <TtpGains className="h-3 w-3" /> Cachet
                </div>
                <div className="mt-1 truncate text-[12px] font-medium text-foreground">{cachetText(row.cachet) || "—"}</div>
              </div>
            </div>
          )}

          {igBlockFor(row)}

          {/* Action : faire avancer d'une étape */}
          <div className="mt-3 flex items-center gap-2">{actionsFor(row)}</div>

          {/* Historique détaillé des 11 étapes (dates) */}
          {isOpen && stepsListFor(row)}
          {isOpen && <CollabApporteur collabId={row.id} />}
          {isOpen && <CollabConformite collabId={row.id} montantHt={cachetAmount(row.cachet)} />}
          {isOpen && <FilCommentaires cible={cibleCollab(row.id)} titre={titreCollab(row)} className="mt-3" />}
        </div>
      </SwipeRow>
    );
  };

  // ── ligne d'une collab (affichage Liste) ──
  const renderRow = (row: Row): ReactElement => {
    // Modification : même formulaire que la carte, sur toute la largeur.
    if (editId === row.id) return <div key={row.id} className="p-3">{renderCard(row)}</div>;
    const def = stepDef(row.step);
    const stale = staleDays(row);
    const reached = reachedAt(row);
    const statusMeta = statusMetaFor(row);
    return (
      <SwipeRow key={row.id} actions={[{ key: "archive", label: "Archiver", icon: Archive, tone: "gray", onClick: () => void setStatus(row, "archivee") }, { key: "delete", label: "Supprimer", icon: Trash2, tone: "red", onClick: () => void del(row) }]}>
        <div className="px-4 py-3.5 transition-colors hover:bg-rowhover/60">
          <div className="grid grid-cols-1 items-center gap-x-5 gap-y-3 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,1.3fr)_23rem]">
            {/* Marque + libellé, avec statut et menu sur mobile */}
            <div className="flex min-w-0 items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                {brandMark(row, "sm")}
                <div className="min-w-0">
                <h2 className="truncate text-[14px] font-semibold tracking-tight text-foreground">{row.brand}</h2>
                <p className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span className="truncate">{[row.title, cachetText(row.cachet)].filter(Boolean).join(" · ") || "Collab"}</span>
                  <DealBadge kind={dealKind(row.cachet)} />
                </p>
              </div>
              </div>
              <div className="flex shrink-0 items-center gap-1 md:hidden">
                <AnimatedBadge status={statusMeta.variant} size="sm">{statusMeta.label}</AnimatedBadge>
                {menuFor(row)}
              </div>
            </div>

            {/* Créatrice + contact */}
            <div className="min-w-0 text-[12px] text-muted-foreground">
              {row.creator ? (
                <span className="flex min-w-0 items-center gap-1.5 text-foreground">
                  <CreatorAvatar name={row.creator} photoUrl={photoOf(row.creator)} className="h-5 w-5 shrink-0 rounded-full text-[9px]" />
                  <span className="truncate">{titleCase(row.creator)}</span>
                </span>
              ) : (
                <span className="flex items-center gap-1.5"><UserRound className="h-3.5 w-3.5 text-faint" /> Aucun créateur</span>
              )}
              {row.contact && <span className="mt-0.5 block truncate text-[11px]">Contact · {row.contact}</span>}
            </div>

            {/* Étape courante + progression */}
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-2 text-[12px]">
                <span className={cn("size-2 shrink-0 rounded-full", PHASE_DOT[def.phase])} />
                <span className="shrink-0 font-medium text-muted-foreground">{row.step} / {STEP_COUNT}</span>
                <span className="min-w-0 truncate font-semibold text-foreground">{def.label}</span>
                {stale !== null && (
                  <span className="flex shrink-0 items-center gap-1 rounded-full bg-amber/15 px-2 py-0.5 text-[9px] font-semibold text-amber">
                    <TtpClock className="h-3 w-3" /> {stale} j
                  </span>
                )}
              </div>
              <div className="mt-1.5">{progressFor(row)}</div>
              {reached && <div className="mt-1 text-[10px] text-faint">Depuis le {fmtDayAny(reached)}</div>}
              {(igCollabs[row.id]?.posts?.length ?? 0) > 0 && (
                <div className="mt-1 flex items-center gap-1 text-[10px] font-medium text-signaltext">
                  <PlatformIcon platform="instagram" className="h-3.5 w-3.5" /> {igCollabs[row.id]?.posts?.length} publication{(igCollabs[row.id]?.posts?.length ?? 0) > 1 ? "s" : ""} repérée{(igCollabs[row.id]?.posts?.length ?? 0) > 1 ? "s" : ""}
                </div>
              )}
              {(ttCollabs[row.id]?.posts?.length ?? 0) > 0 && (
                <div className="mt-1 flex items-center gap-1 text-[10px] font-medium text-signaltext">
                  <PlatformIcon platform="tiktok" className="h-3.5 w-3.5" /> {ttCollabs[row.id]?.posts?.length} vidéo{(ttCollabs[row.id]?.posts?.length ?? 0) > 1 ? "s" : ""} TikTok repérée{(ttCollabs[row.id]?.posts?.length ?? 0) > 1 ? "s" : ""}
                </div>
              )}
              {(ytCollabs[row.id]?.posts?.length ?? 0) > 0 && (
                <div className="mt-1 flex items-center gap-1 text-[10px] font-medium text-signaltext">
                  <PlatformIcon platform="youtube" className="h-3.5 w-3.5" /> {ytCollabs[row.id]?.posts?.length} vidéo{(ytCollabs[row.id]?.posts?.length ?? 0) > 1 ? "s" : ""} YouTube repérée{(ytCollabs[row.id]?.posts?.length ?? 0) > 1 ? "s" : ""}
                </div>
              )}
            </div>

            {/* Statut + actions */}
            <div className="flex min-w-0 items-center gap-2 md:justify-end">
              <span className="max-md:hidden"><AnimatedBadge status={statusMeta.variant} size="sm">{statusMeta.label}</AnimatedBadge></span>
              <div className="flex flex-1 items-center gap-2 md:flex-none">{actionsFor(row, true)}</div>
              <span className="max-md:hidden">{menuFor(row)}</span>
            </div>
          </div>
          {expanded.has(row.id) && stepsListFor(row)}
          {expanded.has(row.id) && <CollabApporteur collabId={row.id} />}
          {expanded.has(row.id) && <CollabConformite collabId={row.id} montantHt={cachetAmount(row.cachet)} />}
          {expanded.has(row.id) && <FilCommentaires cible={cibleCollab(row.id)} titre={titreCollab(row)} className="mt-3" />}
        </div>
      </SwipeRow>
    );
  };

  // ── affichage détail : liste par phase (gauche) + fiche de la collab (droite) ──
  const firstName = (name?: string | null) => (name ? titleCase(name).split(" ")[0] : "");
  // La liste, rangée par « chez qui » est la collab ; les terminées (autres filtres) à la fin.
  const renderMaster = (list: Row[], selected: Row | undefined): ReactElement => {
    const groupes = rangerCollabs(list, actionDe, (r) => daysSince(reachedAt(r)));
    const finies = list.filter((r) => !isInProgress(r.status, r.step));
    const ligne = (r: Row, texte: string, late: boolean, a: ActionCollab | null, fort: boolean) => (
      <SwipeRow key={r.id} actions={[{ key: "archive", label: "Archiver", icon: Archive, tone: "gray", onClick: () => void setStatus(r, "archivee") }, { key: "delete", label: "Supprimer", icon: Trash2, tone: "red", onClick: () => void del(r) }]}>
        <LigneCollabAction
          marque={brandMark(r, "sm")}
          titre={`${r.brand}${r.creator ? ` × ${firstName(r.creator)}` : ""}`}
          texte={texte}
          late={late}
          // Sans détail à côté (téléphone, tablette), aucune ligne n'est « active ».
          on={wide && selected?.id === r.id}
          verbe={a?.court}
          fort={fort}
          pret={!!faits && occupee !== r.id}
          onOpen={() => pick(r.id)}
          onAction={() => agir(r, a)}
        />
      </SwipeRow>
    );
    return (
      <div className="flex flex-col gap-6 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto">
        {groupes.map((g) => (
          <ListeAccueil key={g.chez} titre={CHEZ_LABEL[g.chez]} note={String(g.lignes.length)}>
            {/* Un seul bouton bleu à l'écran : la première ligne à faire, ou la fiche ouverte à côté. */}
            {g.lignes.map((l, i) => ligne(l.row, l.texte, l.retard, l.action, !wide && g.chez === "toi" && i === 0))}
          </ListeAccueil>
        ))}
        {finies.length > 0 && (
          <ListeAccueil titre="Terminées" note={String(finies.length)}>
            {finies.map((r) => ligne(r, statusMetaFor(r).label, false, null, false))}
          </ListeAccueil>
        )}
      </div>
    );
  };

  // ── affichage « Par étape » (refonte du 21/12/2026) : les 5 grandes étapes, dans l'ordre
  // du travail de l'agence. Ordinateur : un tableau en colonnes ; téléphone : une liste par
  // étape. Une carte ouvre la fiche, où l'on règle l'étape précise (les 11 étapes).
  /** Tuile de la marque : son logo s'il est trouvé, sinon ses initiales sur fond encre. */
  const brandTile = (row: Row, className: string, fallbackClassName: string) => {
    const key = row.brand.trim().toLowerCase();
    const email = brandContacts.find((c) => (c.brand ?? "").trim().toLowerCase() === key && c.email)?.email ?? null;
    return (
      <MailAvatar
        name={row.brand}
        email={email}
        brand={row.brand}
        brandDomain={siteOf(row.brand) || brandDomainFrom(brandContacts, row.brand)}
        className={cn("shrink-0", className)}
        fallback={brandInitials(row.brand)}
        fallbackClassName={cn("bg-foreground font-medium text-background iphone:bg-field iphone:text-muted-foreground", fallbackClassName)}
      />
    );
  };
  /** Piste des 5 grandes étapes, colorée jusqu'à l'étape de la collab. */
  const trackFor = (row: Row) => {
    const e = etapeRefonte(row.step);
    const at = ETAPES_REFONTE.findIndex((x) => x.key === e);
    const lbl = `Étape ${row.step} sur ${STEP_COUNT} : ${stepDef(row.step).label}`;
    return (
      <span role="img" aria-label={lbl} title={lbl} className="flex min-w-0 flex-1 gap-0.5">
        {ETAPES_REFONTE.map((x, i) => (
          <span key={x.key} className={cn("h-[3px] flex-1 rounded-[2px] iphone:h-[5px] iphone:rounded-[3px]", i <= at ? cn(ETAPE_BG[e], "iphone:bg-[var(--progres)]") : "bg-input iphone:bg-[var(--progres-vide)]")} />
        ))}
      </span>
    );
  };
  /** Pastille douce de l'étape précise (téléphone). */
  const ETAPE_DOUX: Record<EtapeRefonte, string> = {
    contrat: "bg-stage-contrat/15",
    brief: "bg-stage-brief/15",
    contenu: "bg-stage-contenu/15",
    publication: "bg-stage-publication/20",
    facture: "bg-stage-facture/10",
  };
  const renderBoard = (list: Row[]): ReactElement => {
    // Ce que dit chaque collab (mêmes textes que la liste du détail) et si elle est en retard.
    const infos = new Map<string, { texte: string; court: string; retard: boolean }>();
    for (const g of rangerCollabs(list, actionDe, (r) => daysSince(reachedAt(r))))
      for (const l of g.lignes) infos.set(l.row.id, { texte: l.texte, court: (l.action.ligne ?? depuis(l.jours)).replace("À payer avant le ", estMiseEnPageIphone() ? "Échéance " : "À payer avant le "), retard: l.retard });
    const infoOf = (r: Row) => {
      const hit = infos.get(r.id);
      if (hit) return hit;
      const t = isInProgress(r.status, r.step) ? stepDef(r.step).short : statusMetaFor(r).label;
      return { texte: t, court: isInProgress(r.status, r.step) ? "" : t, retard: false };
    };
    const colonnes = ETAPES_REFONTE.map((e) => ({
      ...e,
      // Les retards d'abord, puis l'ordre de la liste.
      rows: list.filter((r) => etapeRefonte(r.step) === e.key).sort((a, b) => Number(infoOf(b).retard) - Number(infoOf(a).retard)),
    }));
    const quoi = (r: Row) => [r.title, r.deliverables].filter(Boolean).join(", ");
    const carre = (e: EtapeRefonte) => <span className={cn("h-2 w-2 shrink-0 rounded-[2px]", ETAPE_BG[e])} aria-hidden />;

    if (phone) {
      const pleines = colonnes.filter((c) => c.rows.length > 0);
      return (
        <div className="flex flex-col gap-3">
          {/* App iPhone : pas de barre de couleurs, les titres disent déjà l'étape et le nombre. */}
          <section aria-label="Collabs par étape" className="flex flex-col gap-2.5 iphone:hidden rounded-[20px] border border-border bg-surface p-4 shadow-card">
            <span className="flex h-2.5 gap-0.5 overflow-hidden rounded-[3px]" aria-hidden>
              {pleines.map((c) => (
                <span key={c.key} className={ETAPE_BG[c.key]} style={{ flex: c.rows.length }} />
              ))}
            </span>
            <span className="flex flex-wrap gap-x-3.5 gap-y-1.5">
              {colonnes.map((c) => (
                <span key={c.key} className="flex items-center gap-1.5 text-[13px] text-foreground/80">
                  {carre(c.key)}
                  {c.label} <span className="tabular-nums">{c.rows.length}</span>
                </span>
              ))}
            </span>
          </section>
          {pleines.map((c) => (
            <section key={c.key} aria-label={c.label} className="lignes overflow-hidden rounded-[20px] border border-border bg-surface shadow-card iphone:[--retrait:65px]">
              <div data-titre className="flex items-center gap-2 px-4 pb-2.5 pt-3.5">
                <span className="contents iphone:hidden">{carre(c.key)}</span>
                <h2 className="flex-1 text-[17px] font-medium leading-tight text-foreground">{c.label}</h2>
                <span className="text-[14px] tabular-nums text-muted-foreground">{c.rows.length}</span>
              </div>
              {c.rows.map((r) => {
                const info = infoOf(r);
                return (
                  <SwipeRow key={r.id} actions={[{ key: "archive", label: "Archiver", icon: Archive, tone: "gray", onClick: () => void setStatus(r, "archivee") }, { key: "delete", label: "Supprimer", icon: Trash2, tone: "red", onClick: () => void del(r) }]}>
                    <button type="button" onClick={() => pick(r.id)} className="flex min-h-16 w-full items-center gap-3 border-t border-border bg-surface px-4 py-3 text-left">
                      {brandTile(r, "h-9 w-9 rounded-[9px]", "text-[12px]")}
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="flex min-w-0 items-baseline justify-between gap-2">
                          <span className="min-w-0 truncate text-[15px] text-foreground">{r.brand}</span>
                          {info.court && <span className={cn("max-w-[55%] shrink-0 truncate text-[13px]", info.retard ? "text-late" : "text-muted-foreground")}>{info.court}</span>}
                        </span>
                        {(r.creator || quoi(r)) && (
                          <span className="truncate text-[13px] text-muted-foreground">{[r.creator ? firstName(r.creator) : "", quoi(r)].filter(Boolean).join(" · ")}</span>
                        )}
                        <span className="flex min-w-0 items-center gap-2">
                          <span className={cn("inline-flex h-[22px] shrink-0 items-center rounded-[6px] px-2 text-[12px] text-foreground iphone:h-auto iphone:bg-transparent iphone:px-0", ETAPE_DOUX[c.key])}>{stepDef(r.step).short}</span>
                          {trackFor(r)}
                        </span>
                      </span>
                    </button>
                  </SwipeRow>
                );
              })}
            </section>
          ))}
        </div>
      );
    }

    return (
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <div className="grid grid-cols-[repeat(5,minmax(200px,1fr))] items-start gap-3">
          {colonnes.map((c) => (
            <section key={c.key} aria-label={c.label} className="flex min-w-0 flex-col gap-2 rounded-[20px] bg-border p-2">
              <div className="flex items-center gap-2 px-1.5 pb-0.5 pt-1.5">
                {carre(c.key)}
                <h2 className="flex-1 text-[14px] font-medium text-foreground">{c.label}</h2>
                <span className="text-[13px] tabular-nums text-muted-foreground">{c.rows.length}</span>
              </div>
              {c.rows.map((r) => {
                const info = infoOf(r);
                const q = quoi(r);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => pick(r.id)}
                    className="flex w-full min-w-0 flex-col gap-2.5 rounded-[14px] border border-input bg-surface p-3 text-left transition-colors hover:border-muted-foreground/40"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {brandTile(r, "h-6 w-6 rounded-[6px]", "text-[10px]")}
                      <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-foreground">{r.brand}</span>
                    </span>
                    {q && <span className="line-clamp-2 text-[13px] leading-[1.4] text-foreground/80">{q}</span>}
                    {/* Ligne à part : sur une colonne de 200 px, le statut à côté du créateur coupait les deux. */}
                    <span className={cn("line-clamp-2 text-[12px] leading-[1.35]", info.retard ? "text-late" : "text-muted-foreground")}>{info.texte}</span>
                    <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
                      {r.creator ? (
                        <>
                          <CreatorAvatar name={r.creator} photoUrl={photoOf(r.creator)} className="h-5 w-5 shrink-0 rounded-full text-[10px]" />
                          <span className="min-w-0 truncate">{firstName(r.creator)}</span>
                        </>
                      ) : (
                        <span className="min-w-0 truncate">Aucun créateur</span>
                      )}
                      <DealBadge kind={dealKind(r.cachet)} className="ml-auto shrink-0 font-medium" />
                    </span>
                    <span className="flex">{trackFor(r)}</span>
                  </button>
                );
              })}
              {/* Une collab naît à l'étape Signature : « Ajouter » n'est que dans Contrat. */}
              {c.key === "contrat" && (
                <button type="button" onClick={() => setFormOpen(true)} className="h-8 rounded-[12px] px-2 text-left text-[13px] text-muted-foreground transition-colors hover:bg-surface/70 hover:text-foreground">
                  + Ajouter
                </button>
              )}
            </section>
          ))}
        </div>
      </div>
    );
  };

  const renderDetail = (row: Row): ReactElement => {
    if (editId === row.id) return renderCard(row);
    const statusMeta = statusMetaFor(row);
    const action = actionDe(row);
    const facts = [
      { icon: TtpPackage, label: "Livrables", value: row.deliverables },
      { icon: TtpGains, label: "Cachet", value: cachetText(row.cachet) },
      { icon: TtpContacts, label: "Contact marque", value: row.contact },
    ].filter((f) => f.value);
    return (
      // Chaque bloc est une carte blanche posée sur le fond (plus de carte grise dans une carte blanche).
      <div className="flex min-w-0 flex-col gap-4">
        {/* En-tête : marque × créateur, actions */}
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
          {brandMark(row, "lg")}
          <div className="min-w-[12rem] flex-1">
            <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-foreground">
              <button
                type="button"
                onClick={() => voirMarque(row.brand)}
                title={`Voir ${row.brand}`}
                className="py-0 text-left underline-offset-4 hover:underline"
              >
                {row.brand}
              </button>
              {row.creator ? ` × ${titleCase(row.creator)}` : ""}
            </h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-muted-foreground">
              <DealBadge kind={dealKind(row.cachet)} />
              <span>{[row.title, row.deliverables, cachetText(row.cachet)].filter(Boolean).join(" · ") || "Collab"}</span>
            </p>
          </div>
          {/* App iPhone : « Modifier » et le reste sont dans « … », en haut à droite. */}
          <div className="flex flex-wrap items-center gap-2 empty:hidden">
            {row.status !== "active" && <AnimatedBadge status={statusMeta.variant} size="sm">{statusMeta.label}</AnimatedBadge>}
            <button
              type="button"
              onClick={() => startEdit(row)}
              className="flex h-9 iphone:hidden items-center gap-1.5 rounded-full bg-field px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover"
            >
              <Pencil className="h-3.5 w-3.5" /> Modifier
            </button>
            <span className="contents iphone:hidden">{menuFor(row)}</span>
            {isDone(row.step) && (
              <span className="flex h-9 items-center gap-1.5 rounded-full bg-ok-soft px-4 text-[13px] font-semibold text-ok">
                <Check className="h-4 w-4" /> Collab bouclée
              </span>
            )}
          </div>
        </div>

        {action && <CarteAction action={action} pret={!!faits} busy={occupee === row.id} onAction={() => agir(row, action)} onFait={() => void setStep(row, row.step + 1)} />}
        <EtapesCollab step={row.step} ouvert={expanded.has(row.id)} onToggle={() => toggleExpand(row.id)}>{stepsListFor(row)}</EtapesCollab>

        {(facts.length > 0 || row.note || row.step >= 4 || avecDate) && (
          <div className="flex flex-col gap-1.5 rounded-[20px] bg-surface p-4 iphone:gap-0">
            <h3 className="mb-1.5 text-[17px] font-medium text-foreground">La collab</h3>
            {facts.map((f) => (
              <div key={f.label} className={cn("flex items-center gap-2.5", LIGNE_FAIT)}>
                <f.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="text-[13px] text-muted-foreground">{f.label}</span>
                <span className="ml-auto truncate text-[13px] font-medium text-foreground">{f.value}</span>
              </div>
            ))}
            {avecDate && (
              <div className={cn("flex items-center gap-2.5", LIGNE_FAIT)}>
                <TtpPlanning className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="text-[13px] text-muted-foreground">Publication</span>
                <DateInput
                  value={row.publication_le ?? ""}
                  onChange={(v) => void setPublication(row, v)}
                  placeholder="Choisir"
                  ariaLabel="Date de publication"
                  className={cn(
                    "relative ml-auto text-[13px] font-medium before:absolute before:-inset-2.5 [&>svg]:hidden",
                    !row.publication_le ? "[&>span]:text-primary" : publicationAttendue(row) && publicationAttendue(row) < todayISO() ? "text-wait" : "text-foreground",
                  )}
                />
              </div>
            )}
            {row.note && (
              <div className={cn("flex items-start gap-2.5 text-[13px] text-foreground/80", LIGNE_FAIT)}>
                <TtpNote className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <TexteRepliable lignes={3}>{row.note}</TexteRepliable>
              </div>
            )}
            {igBlockFor(row)}
          </div>
        )}

        <CollabTakeCard collab={{ id: row.id, brand: row.brand, creator: row.creator, cachet: row.cachet }} />
        {/* Contenus reçus : vidéos, stats et documents du créateur, transmis ou pas à la marque. */}
        <CollabContenus
          collab={{ id: row.id, brand: row.brand, creator: row.creator, step: row.step }}
          etape5At={(steps[row.id] ?? []).find((s) => s.step === 5)?.reached_at ?? null}
          occupe={occupee === row.id}
          onEnvoyer={(docs) => void preparerMailContenu(row, docs)}
        />
        {/* Côté créateur : brief lu, concept à valider (étape 3), posts et stats à 7 jours. */}
        <CollabCreatorPanel
          collab={{ id: row.id, brand: row.brand, creator: row.creator }}
          onStepReached={(n) => etapeAtteinte(row, n)}
        />

        <CollabLinkedPanel
          collab={{ id: row.id, brand: row.brand, creator: row.creator, step: row.step, status: row.status, cachet: row.cachet }}
          onCreateInvoice={() => void createInvoice(row)}
          onPrepareRecap={() => prepareRecap(row)}
        />
        {/* Exclusivité signée avec cette marque (points clés) ou exclusivité qui la bloque. */}
        <CollabExcluPanel creator={row.creator} brand={row.brand} />
        {/* Alfred sur ce dossier : sa demande et l'historique complet (demande de Marc, 17/11/2026). */}
        <AlfredSurCollab collab={{ id: row.id, brand: row.brand, creator: row.creator }} />
        {/* Le fil du dossier : mails, WhatsApp, appels, tâches, contenus, étapes et Alfred (nouveauté 3). */}
        {row.brand && <FilDossier marque={row.brand} collabId={row.id} />}
      </div>
    );
  };

  // ── contenu ──
  // « Par étape » : la collab ouverte (fiche seule à l'écran, retour au tableau).
  const boardSel = layout === "board" ? filtered.find((r) => r.id === selId) : undefined;
  let content: ReactElement;
  if (rows === null) {
    content = (
      layout === "board" ? <LoadingBoard label="Chargement des collabs" /> : <LoadingRows label="Chargement des collabs" />
    );
  } else if (missing) {
    content = (
      <EmptyState icon={TtpPackage} title="Collabs indisponibles" text="Va dans Réglages › Diagnostic." />
    );
  } else if (error && rows.length === 0) {
    content = <div className="rounded-[24px] bg-card px-4 py-3 text-sm text-muted-foreground">Erreur de chargement.</div>;
  } else if (rows.length === 0) {
    content = <EmptyState icon={TtpPackage} title="Aucune collab pour l'instant" text="Ajoute une collab dès qu'une marque signe." action={{ label: "Nouvelle collab", onClick: () => setFormOpen(true) }} />;
  } else if (filtered.length === 0) {
    content = <EmptyState icon={Search} title={query.trim() ? `Aucun résultat pour « ${query} »` : "Aucune collab pour ces filtres"} />;
  } else {
    // Rien d'ouvert : la première de la liste (la plus pressée), pas la première enregistrée.
    const selected = filtered.find((r) => r.id === selId) ?? rangerCollabs(filtered, actionDe, (r) => daysSince(reachedAt(r)))[0]?.lignes[0]?.row ?? filtered[0];
    content = layout === "board" ? (
      boardSel && phoneDetail ? (
        <div className="min-w-0">
          <RetourFiche label="Collabs" onClick={() => setPhoneDetail(false)} ouvert={phoneDetail} actions={menuFor(boardSel, "h-11 w-11")}><button type="button" onClick={() => setPhoneDetail(false)} className="mb-2 flex min-h-11 items-center gap-1 text-[14px] font-medium text-primary md:min-h-0">
            <ChevronLeft className="h-4 w-4" /> Collabs
          </button></RetourFiche>
          {renderDetail(boardSel)}
        </div>
      ) : (
        renderBoard(filtered)
      )
    ) : layout === "detail" ? (
      <div className="grid items-start gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
        <div className={cn(phoneDetail && "max-lg:hidden")}>{renderMaster(filtered, selected)}</div>
        {selected && (
          <div className={cn("min-w-0", !phoneDetail && "max-lg:hidden")}>
            <RetourFiche label="Collabs" onClick={() => setPhoneDetail(false)} ouvert={phoneDetail} actions={menuFor(selected, "h-11 w-11")}><button type="button" onClick={() => setPhoneDetail(false)} className="mb-2 flex items-center gap-1 text-[14px] font-medium text-primary lg:hidden">
              <ChevronLeft className="h-4 w-4" /> Collabs
            </button></RetourFiche>
            {renderDetail(selected)}
          </div>
        )}
      </div>
    ) : layout === "list" ? (
      <div className="divide-y divide-border overflow-hidden rounded-[24px] bg-card">{filtered.map((r) => renderRow(r))}</div>
    ) : (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{filtered.map((r) => renderCard(r))}</div>
    );
  }

  // Téléphone et tablette : une fiche ouverte est seule à l'écran, sans la phrase ni les filtres.
  // « Par étape » : la fiche ouverte est seule, sur tous les écrans.
  const ficheSeule = onglet !== "payees" ? (ficheOnglet ? "max-lg:hidden" : undefined) : layout === "detail" && phoneDetail && filtered.length > 0 ? "max-lg:hidden" : layout === "board" && phoneDetail && boardSel ? "hidden" : undefined;
  // Toutes les collabs en cours, sans les filtres : le nombre sous le titre et la phrase disent la même chose.
  const enCours = (rows ?? []).filter((r) => isInProgress(r.status, r.step));
  const actives = enCours.length;

  return (
    <div>
      {/* En-tête : celui de l'onglet ouvert (Gifting et Négociations ont le leur). Sur téléphone il est sous le
          titre : il reste celui des collabs, et le compte des deux autres onglets passe sous la barre. */}
      {(onglet === "payees" || phone) && (
        <PageHeaderRow>
          <div className="flex min-w-0 items-center gap-3">
            <span className="text-[13px] text-muted-foreground iphone:hidden">
              {rows === null ? <LoadingBar className="inline-block h-3 w-36 align-middle" /> : `${actives} collab${actives > 1 ? "s" : ""} active${actives > 1 ? "s" : ""} · ${mois}`}
            </span>
            {/* Téléphone : « Collab » est dans le « + » de la barre du bas. */}
            {!telephone && (
              <button
                type="button"
                onClick={() => setFormOpen(true)}
                className="flex h-10 shrink-0 items-center rounded-[14px] bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                Nouvelle collab
              </button>
            )}
          </div>
        </PageHeaderRow>
      )}
      {/* La phrase, juste sous « 9 collabs actives » dont elle donne le détail (Marc, 30 déc. 2026). La même sur
          les trois onglets : la barre ne bouge pas quand on en change. */}
      {rows === null || (!faits && actives > 0) ? (
        <LoadingPhrase lines={2} desk={1} className={cn("mb-5", ficheSeule)} />
      ) : actives > 0 && (() => {
        const groupes = rangerCollabs(enCours, actionDe, () => null);
        const n = (chez: string) => groupes.find((g) => g.chez === chez)?.lignes.length ?? 0;
        const p = phraseCollabs(n("toi"), n("fondateur") + n("createur") + n("marque"));
        return <div className={cn("mb-5", ficheSeule)}><PhraseAccueil className="text-wrap"><b>{insecable(p.fort)}</b>{insecable(p.suite)}</PhraseAccueil></div>;
      })()}
      {/* Payées · Gifting · Négociations, en filtre segmenté (refonte du 21/12/2026). */}
      <div className={cn("mb-5", ficheSeule)}>
        <Tabs
          label="Collabs, gifting et négociations"
          value={onglet}
          onValueChange={(v) => setOnglet(normalizeCollabTab(v))}
          fullWidth={phone}
          items={[
            { value: "payees", label: "Payées" },
            { value: "gifting", label: "Gifting" },
            { value: "negociations", label: "Négociations" },
          ]}
        />
      </div>
      {onglet === "gifting" ? (
        <EnTeteSurPlace actif={phone}><Gifting embedded onFiche={setFicheOnglet} /></EnTeteSurPlace>
      ) : onglet === "negociations" ? (
        <EnTeteSurPlace actif={phone}><Prospection embedded onFiche={setFicheOnglet} /></EnTeteSurPlace>
      ) : (
      <>

      {/* Pendant le chargement : la rangée de filtres à sa place (rien ne saute). */}
      {rows === null && <LoadingToolbar className={cn("mb-4", ficheSeule)} />}

      {/* Filtres */}
      {rows !== null && rows.length > 0 && (() => {
        const activeCount = (phaseFilter !== ALL ? 1 : 0) + (statusFilter !== "active" ? 1 : 0) + (creatorFilter !== "" ? 1 : 0);
        // Compteurs à facettes : chaque groupe compte selon les AUTRES filtres (recherche, créatrice…).
        const phaseBase = (rows ?? []).filter((r) => matchesExcept(r, "phase"));
        const statusBase = (rows ?? []).filter((r) => matchesExcept(r, "statut"));
        const groups: FilterGroup[] = [
          {
            id: "phase",
            label: "Phase",
            value: phaseFilter,
            onChange: setPhaseFilter,
            options: [
              { value: ALL, label: "Toutes", count: phaseBase.length },
              ...PHASES.map((p) => ({ value: p.key, label: p.label, count: phaseBase.filter((r) => phaseOf(r.step) === p.key).length })),
            ],
          },
          {
            id: "statut",
            label: "Statut",
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: ALL, label: "Tous", count: statusBase.length },
              ...STATUS_OPTS.map((s) => ({ value: s.value, label: s.label, count: statusBase.filter((r) => r.status === s.value || (s.value === "active" && isInProgress(r.status, r.step))).length })),
            ],
          },
        ];
        return (
          <FilterPanel
            className={cn("mb-4", ficheSeule)}
            activeCount={activeCount}
            groups={groups}
            onClear={() => { setPhaseFilter(ALL); setStatusFilter("active"); setCreatorFilter(""); }}
            right={
              <Tabs
                size="sm"
                label="Affichage des collabs"
                value={layout}
                onValueChange={(v) => changeLayout(v as typeof layout)}
                items={[
                  { value: "board", label: "Par étape", icon: <Columns3 className="h-3.5 w-3.5" />, hideLabel: "mobile" },
                  { value: "detail", label: "Détail", icon: <PanelsTopLeft className="h-3.5 w-3.5" />, hideLabel: "mobile" },
                  { value: "cards", label: "Cartes", icon: <LayoutGrid className="h-3.5 w-3.5" />, hideLabel: "mobile" },
                  { value: "list", label: "Liste", icon: <ListIcon className="h-3.5 w-3.5" />, hideLabel: "mobile" },
                ]}
              />
            }
            extra={creators.length > 0 ? (
              <Field label="Créateur" forme="ligne">
                <Picker size="sm" ariaLabel="Filtrer par créateur" className="min-w-[200px]" value={creatorFilter} onChange={setCreatorFilter}
                  options={[{ value: "", label: "Tous" }, ...creators.map((c) => ({ value: c.name, label: titleCase(c.name), img: c.photo_url }))]} />
              </Field>
            ) : undefined}
          />
        );
      })()}

      <InlineForm open={formOpen} title="Nouvelle collab" onClose={() => setFormOpen(false)} onSubmit={submit}>
        <Groupe>
          <TextField label="Marque" value={brand} onChange={setBrand} placeholder="Nom" />
          <CreatorPickerField label="Créateur" value={creator} onChange={setCreator} creators={creators} blocked={blockedNew} />
          <TextField label="Campagne" value={title} onChange={setTitle} placeholder="Été 2027" />
          <TextField label="Contact" value={contact} onChange={setContact} placeholder="Prénom Nom" />
        </Groupe>
        <Groupe>
          <TextField label="Livrables" value={deliverables} onChange={setDeliverables} placeholder="3 posts, 1 reel" />
          <CachetField value={cachet} onChange={setCachet} onInvalid={setCachetBad} />
          {avecDate && <TextField label="Publication" type="date" value={publi} onChange={setPubli} />}
        </Groupe>
        <AutoGrowTextField label="Note" value={note} onChange={setNote} placeholder="Contexte, angle, points d'attention…" className="min-w-full" mentions={creators} />
      </InlineForm>

      {content}
      </>
      )}
      {fenetre && (() => {
        const row = (rows ?? []).find((r) => r.id === fenetre.id);
        if (!row) return null;
        const fermer = () => setFenetre(null);
        if (fenetre.genre === "relance") return <FenetreRelance key={`${row.id}:${fenetre.motif}`} collab={row} motif={fenetre.motif} onClose={fermer} />;
        if (fenetre.genre === "brief") return <FenetreBrief collab={row} brief={fenetre.brief} onEnvoyer={() => envoyerBrief(row)} onModifier={() => modifierBrief(fenetre.brief.id)} onClose={fermer} />;
        return <FenetreConcept collab={row} brief={fenetre.brief} onValider={() => validerConcept(row, fenetre.brief)} onRepondre={() => setFenetre({ genre: "relance", id: row.id, motif: "reponse" })} onClose={fermer} />;
      })()}
      {mailCharge && (
        <Suspense fallback={null}>
          <NewMailDialog
            open={!!mail}
            floating
            defaultBox="partnerships"
            prefill={mail?.prefill ?? null}
            onClose={() => setMail(null)}
            onSent={mail ? () => {
              const row = (rows ?? []).find((r) => r.id === mail.id);
              if (row && row.step < 5) void setStep(row, 5, { faite: true });
              if (mail.contenus?.length) void noterContenusTransmis(mail.contenus).then((ok) => ok || toast("Mail parti, mais « Transmis à la marque » n'est pas noté"));
            } : undefined}
          />
        </Suspense>
      )}
      {payoutAsk && (
        <ConfirmDialog
          title="Créateur payé"
          message={`Aucun versement noté pour ${payoutAsk}. Le noter dans Reversements ?`}
          confirmLabel="Ouvrir Reversements"
          cancelLabel="Plus tard"
          onCancel={() => setPayoutAsk(null)}
          onConfirm={() => {
            setPayoutAsk(null);
            window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "reversements" }));
          }}
        />
      )}
    </div>
  );
}
