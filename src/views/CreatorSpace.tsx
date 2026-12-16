import { SwipeRow } from "@/components/mobile/swipe-row";
import { useStickyState } from "@/lib/useStickyState";
import { lazyImport } from "@/lib/appUpdate";
import { TtpMail, TtpMore, TtpStar, TtpContacts, TtpEvolution, TtpFiles, TtpGains, TtpGuide, TtpHome, TtpIdea, TtpMediakit, TtpMission, TtpPlanning, TtpRoad, TtpTodo, TtpLinked, TtpSettings } from "@/components/icons/ttp-icons";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, lazy, Suspense, type ReactNode } from "react";

import { motion, AnimatePresence } from "motion/react";
import NumberFlow from "@number-flow/react";
import { fmtCompact } from "@/lib/timeSeries";
import { cumulativeFollowers, type LiveOther } from "@/lib/rosterAudience";
import { LayoutDashboard, ListChecks, SquareCheckBig, ChevronRight, Camera, PenLine, CircleCheck, FileText, MessageSquare, Sparkles, Globe2, CalendarDays, Files, Image as ImageIcon, Receipt, Upload, Mail, ShieldCheck, Package, LogOut, Moon, Sun, Pencil, Check, Trash2, TrendingUp, ExternalLink, BarChart3, Contact, X, Copy, List, Columns3, PanelLeftOpen, Share, Share2, Plus, Eye, ArrowLeft, WifiOff } from "@/components/icons";
import { supabase, SUPABASE_URL } from "@/lib/supabase";
import { endpointResumable, envoyerParMorceaux, estDoublon, estDoublonErreur, metadonneesTus, peutRelancerSeul, RELANCE_PAUSE_MS, typeFichier, utiliserResumable } from "@/lib/envoiResumable";
import { envoyerSigneXhr, transportXhr } from "@/lib/envoiResumableXhr";
import { BATTEMENT_MS, decisionReprise, garderEnvoi, lireGarde, oublierEnvoi, placerReprise, type EnvoiInterrompu } from "@/lib/envoiInterrompu";
import { extensionDepot } from "@/lib/fichierSur";
import { DOCUMENTS_MAX_MO, DOCUMENTS_MAX_OCTETS, messageEchecDepot, messageTropLourd, raisonEchecEnvoi, raisonEchecStockage, tropLourds, type EchecStockage, type FichierDepot } from "@/lib/depotFichier";
import { envNavigateur, partagerLien, peutPartager } from "@/lib/partage";
import { haptic } from "@/lib/haptics";
import { titleCase, cn, initials } from "@/lib/utils";
import { useEdgeSwipeBack } from "@/lib/useEdgeSwipeBack";
import { UndoBar, undoable } from "@/components/creator-undo";
import { HelpTip } from "@/components/ui/help-tip";
import { fmtDay, frDate, todayISO, toISODate } from "@/lib/dates";
import { keyboardProps, type KeyboardKind } from "@/lib/inputKeyboard";
import { notifyAgency, notifyAgencyChange, notifyCreator, usePush } from "@/lib/push";
import { PushCard } from "@/components/ui/push-card";
import { RappelsMatin } from "@/components/rappels-matin";
import { CarteVendredi } from "@/components/carte-vendredi";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { dbInsert, dbUpdate, dbDelete, nextOrder } from "@/lib/db";
import { writeTodoStatus } from "@/lib/todoStatus";
import { namePattern, sameName } from "@/lib/nameMatch";
import { toast } from "@/components/ui/toast";
import { openExternal, openLater } from "@/lib/openLater";
import { consumeIgReturn, etatConnexion, igConnect, igDisconnect, MESSAGES_RAISON, useIgConnexions, type IgCreator, type Raison } from "@/lib/instagram";
import { IgConnexionBanner, IgIncitationCarte } from "@/components/ig-connexion-banner";
import { AIDE_PAGE_FB, CLE_PLUS_TARD_IG, finPlusTard, lirePlusTard, montrerIncitationIg, TITRE_AIDE_PAGE_FB } from "@/lib/igIncitation";
import { NotifIncitationCarte } from "@/components/notif-incitation";
import { CLE_NOTIF_COUPEES, CLE_PLUS_TARD_NOTIF, etapeNotif, finPlusTardNotif, lirePlusTardNotif } from "@/lib/notifIncitation";
import { IgFeedStats } from "@/components/ig-feed-stats";
import { consumeTtReturn, ttConnect, ttDisconnect, type TtCreator } from "@/lib/tiktok";
import { consumeYtReturn, ytConnect, ytDisconnect, type YtCreator } from "@/lib/youtube";
import { AddButton, InlineForm, TextField, SelectField, AutoGrowTextField } from "@/components/ui/form";
import { CreatorPicker } from "@/components/ui/creator-picker";
import { Tabs } from "@/components/ui/animated-tabs";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { CreatorNetworks } from "@/components/creator-networks";
import { ActionMenu, ConfirmDialog } from "@/components/ui/action-menu";
import { StatusSelect, type StatusOption } from "@/components/ui/status-select";
import { AnimatedBadge } from "@/components/ui/be-ui-animated-badge";
import { SidebarBrand, SidebarLogo, SidebarNav, SidebarUser, sbRailCls, sbRailShellCls } from "@/components/ui/dashboard-sidebar";
import { EventCalendar, type Ev as CalEv } from "@/components/ui/event-calendar";
import { parseAmount, formatEuro } from "@/lib/appState";
import { useLiveKey } from "@/lib/useLive";
import { AvatarUpload } from "@/components/ui/avatar-upload";
import { SuiviPanel, type SuiviEntry } from "@/views/EngagementSuivi";
import { CreatorRoadmap } from "@/views/CreatorTracking";
import { CreatorGuide } from "@/views/CreatorGuide";
import { MonthlyReport } from "@/components/MonthlyReport";
import { lienInterne, siteSlugs, type MkRow } from "@/lib/mediakitSlug";
import { LangProvider, langOf, loadLang, localeOf, rememberLang, translate, useLangReady, useLocale, type Lang, type Vars } from "@/lib/i18n";
import { ScaledPreview } from "@/components/ui/scaled-preview";
import { WelcomeModal } from "@/components/ui/welcome-modal";
import { FileCard, fileFormatOf } from "@/components/ui/file-card-collections";
import { SubtaskChecklist } from "@/components/ui/subtask-checklist";
import { StatsBento } from "@/components/ui/stats-bento";
import { GIFT_COLS, GIFT_STATUS, DEFAULT_MENTIONS, type Gift as GiftRow } from "@/lib/gifting";
import { PageFrame, PageHeaderRow } from "@/components/ui/page-header";
import { useIsPhone } from "@/lib/iosUi";
import { NavActionSlotContext } from "@/lib/navAction";
import { IosBackButton, IosGroup, IosNavBar, IosRow, IosTabBar } from "@/components/mobile/ios-shell";
import { StatusPill } from "@/components/ui/status-pill";
import { IconTile } from "@/components/ui/icon-tile";
import { TONE_TEXT, type StatusTone } from "@/lib/statusTone";
import { useTheme } from "@/lib/theme";
import type { ThemeChoice } from "@/lib/accent";
import { CS_BAR_TABS, CS_FAVORABLE, csFavoritesShown, isMainTab, normalizeCsTab, ownerTab, parseCsFavorites, toggleCsFavorite, type CsTab } from "@/lib/creatorTabs";
import { discussionStage, normalizeMissionTab, sortDiscussions, type CreatorDiscussion, type MissionTab } from "@/lib/collabTabs";
import { StaticFolderTabs } from "@/components/ui/folder-tabs";
import { hasResume, parseResume, type BriefResume } from "@/lib/briefResume";
import { briefPdfDoc, type BriefPdfLink } from "@/lib/briefPdf";
import { brandInitial, briefKey, buildMissions, CREATOR_STAGES, creatorStage, missionAction, missionState, type Mission, type MissionCollab } from "@/lib/creatorMissions";
import { BriefBlocks, MissionCard, MissionStages } from "@/components/creator-missions";
import { SkeletonCard, SkeletonFigure, SkeletonList } from "@/components/creator-skeleton";
import { creatorSteps, invoiceDepositDue, monthlyStatsSent, whenLabel, type NextStep } from "@/lib/creatorNextStep";
import { insertCreatorDoc } from "@/lib/creatorDocsDb";
import { mailBadgeCount } from "@/lib/creatorMailBadge";
import { collabIdMissing } from "@/lib/collabLinks";
import { CreatorToday } from "@/components/CreatorToday";
import { deposerContenuEnvoye } from "@/lib/contenuEnvoyeDb";
import { sharedWithText } from "@/lib/todoCreators";
import { selectTodosFor } from "@/lib/todoCreatorsDb";
import { evenementInterne, pourCreateurColumnMissing, pourToi, visibiliteColumnMissing, visibleDansSonEspace } from "@/lib/todoVisibility";
import { ctDroits, ctPeutRetirer } from "@/lib/creatorTodos";
import { infosPatch } from "@/lib/creatorInfos";
import { countsByPage, keepOpen, sameOpenObjects, throttlePush, unreadKeys, type OpenObjects } from "@/lib/activityEvents";
import { agencyAwaits, progressColumnMissing } from "@/lib/todoProgress";
import { CreatorTodos } from "@/components/CreatorTodos";
import { derniereFacture, encaissePourToi, invoiceTone, netGains, netShare, partyBrand, payoutStatus, realGains, type RealPayout, type ReportDetail } from "@/lib/creatorGains";
import { OWED_LABEL, owedByCollab, owedForCollab, owedPhrase, type OwedInvoice } from "@/lib/creatorOwed";
import { cleanConcept, CONCEPT_MAX, conceptState, type BriefConcept } from "@/lib/briefConcept";
import { loadBriefConcepts, markBriefRead, proposeConcept } from "@/lib/briefConceptDb";
import { hasStats, isSocialPostLink, metricAmbigu, normalizeLink, parseMetric, platformLabel, POST_METRICS, postStepTarget, statsDueDay, type CollabPost, type PostMetric } from "@/lib/collabPosts";
import { addCollabPost, loadCollabPosts, saveCollabPostStats } from "@/lib/collabPostsDb";
import { DEFAULT_COMMISSION, parseCommissionPct } from "@/lib/commission";
import { daysBetween as daysBetweenIso, type AujDeadline } from "@/lib/aujourdhui";
import { birthdayEcheances, contractEcheances, excluEcheances } from "@/lib/planningEcheances";
import { PullToRefresh } from "@/components/mobile/pull-to-refresh";
import { OfflineBanner } from "@/components/mobile/offline-banner";
import { Delta, DashPanel, DashSectionTitle, DashWideLink } from "@/components/ui/dash";
import { Overlay } from "@/components/mobile/ios-sheet";
import { PasswordSettings } from "@/components/password-form";
import { NetworkConnectCard } from "@/components/network-connect-card";
import { LangSwitch } from "@/components/lang-switch";
import { ceMois } from "@/lib/creatorMois";
import { avisAFaire, lireObjectifs, partSponso, SPONSO_MAX, trimestre, type Objectifs } from "@/lib/creatorPlus";
import { readFeed } from "@/lib/igFeed";
import { engagementsEnCours, type DroitRow, type ExcluRow } from "@/lib/creatorEngagements";
import { IgStatsExportButton } from "@/components/IgStatsExportButton";
import { hasPrivateStats } from "@/lib/igStatsExport";
import { DoubleAuthSettings } from "@/components/double-auth";
import { FEATURES } from "@/lib/features";
import { onDeepLink, setCurrentPlace, takeDeepLink } from "@/lib/deepLink";
import { requestIntent } from "@/lib/openIntent";
import { markActivityRead, useActivityEvents } from "@/lib/useActivityEvents";
import { NewDot } from "@/components/ui/new-dot";
import { useAppBadge, useCloseMailNotifications } from "@/lib/appBadge";


type Creator = {
  id: string;
  name: string;
  handle: string | null;
  niche: string | null;
  followers: string | null;
  er: string | null;
  ca: string | null;
  reach: string | null;
  photo_url: string | null;
  status: string | null;
  ville: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  siren: string | null;
  birth: string | null;
  commission: string | null;
  instagram: string | null;
  tiktok: string | null;
  email_pro: string | null;
  mediakit: { slug?: string; ugc?: { enabled?: boolean } } | null; // blob media kit (slug + activation UGC)
  stats_month?: string | null; // « 2026-10 » : stats du mois à jour (agence ou synchro automatique)
  lang?: string | null; // langue de l'espace : « fr » (défaut) ou « en » (sql/2026-10-21-langue-createur)
  ig?: IgCreator | null; // chiffres Instagram (ig-sync) + lien « Instagram connecté »
  tt?: TtCreator | null; // chiffres TikTok (tt-sync) + lien « TikTok connecté »
  yt?: YtCreator | null; // chiffres YouTube (yt-sync) + lien « YouTube connecté »
  objectifs?: unknown; // objectif de revenus et avis du trimestre (sql/2026-12-01-objectifs-createur) : absent avant le SQL
};
type Subtask = { id: string; text: string; done: boolean };
type Attachment = { name: string; size: string; path: string };
// pour_createur : tâche de l'agence demandée au créateur (SQL 2026-11-27 ; undefined tant que la colonne manque).
type Todo = { id: string; text: string; descr: string | null; due: string | null; priority: string | null; done: boolean; status?: string | null; sort_order?: number; subtasks?: Subtask[] | null; attachments?: Attachment[] | null; creator?: string | null; creators?: string[] | null; created_at?: string | null; source?: string | null; progress?: string | null; pour_createur?: boolean | null; done_at?: string | null };

let _stid = 0;
const stid = () => `st${Date.now().toString(36)}${(_stid += 1)}`;
type Idea = { id: string; text: string; status: string | null; sort_order?: number; subtasks?: Subtask[] | null };
type Brief = { id: string; brand: string | null; deliverables: string | null; due: string | null; status: string | null; consignes: string | null; resume?: BriefResume | null; pdf?: BriefPdfLink };
type Ev = { id: string; date: string | null; day: number | null; time: string | null; title: string | null; type: string | null; who?: string | null; description?: string | null };
// collab_id : collab du dépôt fait depuis une mission (SQL 2026-11-27 ; absente avant).
type Doc = { id: string; name: string; type: string | null; size: string | null; path: string | null; created_at: string | null; collab_id?: string | null };
// « Envoyer mon contenu » en cours ou en pause : les fichiers, leur chemin fixé au départ (une
// reprise vise le même chemin), le fichier en cours, l'adresse de son envoi par morceaux à
// reprendre, et les fiches créées pas encore annoncées à l'agence.
type EnvoiContenu = {
  /** Mission du dépôt : marque affichée et collab (rien d'autre n'est utile à l'envoi). */
  m: CibleEnvoi;
  /** Compte qui envoie (dossier `creator-uploads/<uid>/`). */
  uid: string;
  files: File[];
  paths: string[];
  i: number;
  sent: number;
  total: number;
  added: Doc[];
  tusUrl: string | null;
  /** Octets du fichier en cours confirmés par le serveur (barre juste pendant la pause). */
  confirme: number;
  repris: boolean;
  enCours: boolean;
  /** Nouvel essai automatique depuis la pause : la carte reste « en pause » (Annuler, Reprendre)
   *  tant que rien de nouveau n'arrive. */
  discret: boolean;
  /** Ce qui est gardé sur l'appareil pour le fichier en cours (envoi par morceaux), pour le
   *  reprendre après une fermeture de l'app (src/lib/envoiInterrompu.ts) ; null sinon. */
  garde: EnvoiInterrompu | null;
};
type CibleEnvoi = { brand: string; collabId: string | null };
type EtatEnvoi = "envoi" | "reprise" | "pause";
// collab_id : collab de la facture (relue sans la colonne si elle manque).
type Invoice = { ref: string | null; party: string | null; amount: string | null; date: string | null; status: string | null; collab_id?: string | null };
type Contact = { id: string; brand: string; person: string | null; role: string | null; email: string | null; phone: string | null; sort_order?: number };

type Tab = CsTab;

/**
 * Nav de l'espace créateur — SOURCE UNIQUE, groupée comme la sidebar agence.
 * Alimente à la fois le menu desktop (SidebarNav, sections repliables), le rail
 * replié, la barre d'onglets du téléphone et la liste « Toutes les rubriques » de
 * Profil → ils ne peuvent plus diverger.
 * Premier groupe = l'essentiel (Accueil, Collabs, Gains, Mes informations, Mail, Menu) ;
 * toutes les autres rubriques suivent, rien n'est retiré. La barre du bas du téléphone,
 * elle, vient de CS_BAR_TABS (src/lib/creatorTabs.ts) : Accueil, Collabs, To-do, Mail, Plus.
 * Les ids de groupe sont préfixés `cs-` pour ne pas partager l'état d'ouverture
 * (localStorage) avec les groupes de l'espace agence.
 */
const CREATOR_GROUPS: {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  items: { id: Tab; label: string; icon: typeof LayoutDashboard }[];
}[] = [
  // Refonte du rangement (demande de Marc, 2026-12-01) : chaque famille par usage, et le compte
  // (réseaux connectés, paramètres, guide) toujours en bas, au lieu d'être noyé dans le Menu.
  {
    id: "cs-espace",
    label: "Mon espace",
    icon: LayoutDashboard,
    items: [
      { id: "accueil", label: "Accueil", icon: TtpHome },
      { id: "missions", label: "Collabs", icon: TtpMission },
      { id: "gains", label: "Gains", icon: TtpGains },
      // Messages (boîte mail) : section activée par l'agence (sinon un message l'explique).
      { id: "mails", label: "Mail", icon: TtpMail },
    ],
  },
  {
    id: "cs-travail",
    label: "Mon travail",
    icon: ListChecks,
    items: [
      { id: "todo", label: "To-do", icon: TtpTodo },
      { id: "ideas", label: "Idées", icon: TtpIdea },
      { id: "planning", label: "Planning", icon: TtpPlanning },
    ],
  },
  {
    id: "cs-suivi",
    label: "Mes chiffres",
    icon: TrendingUp,
    items: [
      // Mon rapport et Bilans : onglets de Mes stats (STATS_TABS).
      { id: "evolution", label: "Mes stats", icon: TtpEvolution },
      { id: "roadmap", label: "Ma feuille de route", icon: TtpRoad },
    ],
  },
  {
    id: "cs-ressources",
    label: "Mon dossier",
    icon: Files,
    items: [
      { id: "infos", label: "Mes informations", icon: Contact },
      { id: "mediakit", label: "Media kit", icon: TtpMediakit },
      { id: "documents", label: "Documents", icon: TtpFiles },
      { id: "contacts", label: "Contacts", icon: TtpContacts },
    ],
  },
  {
    id: "cs-compte",
    label: "Mon compte",
    icon: TtpSettings,
    items: [
      { id: "reseaux", label: "Réseaux connectés", icon: TtpLinked },
      { id: "parametres", label: "Paramètres", icon: TtpSettings },
      { id: "guide", label: "Guide", icon: TtpGuide },
    ],
  },
];
// Le Menu (« Plus » du téléphone, avatar) n'est plus dans le menu de l'ordinateur : il n'y servait
// qu'à doubler les rubriques. Il garde son titre pour la barre du téléphone.
const TABS: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  ...CREATOR_GROUPS.flatMap((g) => g.items),
  { id: "profil", label: "Menu", icon: TtpMore },
];

/** Mes stats (refonte du menu) : ses chiffres de réseaux, le rapport du mois et les bilans de campagne. */
const STATS_TABS: { value: Tab; label: string }[] = [
  { value: "evolution", label: "Réseaux" },
  { value: "rapport", label: "Rapport du mois" },
  { value: "debrief", label: "Bilans" },
];
const isStatsTab = (id: Tab) => STATS_TABS.some((x) => x.value === id);

/**
 * Plus (Menu, téléphone) : le reste de l'espace rangé par usage, en lignes. Pas les onglets de
 * la barre du bas (Accueil, Collabs, To-do, Mail), ni Mes informations (carte du haut).
 */
const MENU_GROUPS: { id: string; title: string; items: Tab[] }[] = [
  // Gains : en tête, sous la carte du profil (plus de section d'une seule ligne).
  { id: "travail", title: "Mon travail", items: ["ideas", "planning"] },
  { id: "chiffres", title: "Mes chiffres", items: ["evolution", "roadmap"] },
  { id: "documents", title: "Mon dossier", items: ["mediakit", "documents", "contacts"] },
  { id: "compte", title: "Mon compte", items: ["reseaux", "parametres", "guide"] },
];

/** Carte animée (identique à l'Aperçu agence : entrée douce + délai décalé). */
function Card({ children, className = "", index = 0, onClick }: { children: ReactNode; className?: string; index?: number; onClick?: () => void }) {
  return (
    <motion.div
      initial={{ y: 14 }}
      animate={{ y: 0 }}
      transition={{ delay: index * 0.04, duration: 0.4, ease: "easeOut" }}
      onClick={onClick}
      className={"rounded-[22px] bg-surface p-5 " + (onClick ? "cursor-pointer transition-colors hover:bg-rowhover " : "") + className}
    >
      {children}
    </motion.div>
  );
}


/** Parse un champ texte ("10 600", "0,89 %", "10,6K", "1,2M") en nombre, ou null. */
function toNum(s?: string | null): number | null {
  if (s == null) return null;
  const t = String(s).trim();
  if (!t || t === "—") return null;
  const km = /^([\d\s.,]+)\s*([kKmM])\b/.exec(t);
  const core = (km ? km[1] : t).replace(/\s/g, "").replace(",", ".").replace(/[^\d.]/g, "");
  let n = parseFloat(core);
  if (!Number.isFinite(n)) return null;
  if (km) n *= km[2].toLowerCase() === "m" ? 1e6 : 1e3;
  return n;
}

/** Tuile de statistique avec chiffre animé (NumberFlow) — « — » si donnée absente. */
function StatTile({ label, value, kind }: { label: string; value: number | null; kind: "int" | "pct" | "eur" }) {
  const locale = useLocale();
  return (
    <div className="rounded-xl bg-panel p-4">
      <div className="flex items-baseline text-[22px] font-semibold tracking-tight tabular-nums text-foreground">
        {value == null ? (
          <span>—</span>
        ) : (
          <>
            <NumberFlow
              value={value}
              locales={locale}
              format={kind === "eur" ? { style: "currency", currency: "EUR", maximumFractionDigits: 0 } : { maximumFractionDigits: kind === "pct" ? 2 : 0 }}
            />
            {kind === "pct" && <span className="ml-0.5 text-base">%</span>}
          </>
        )}
      </div>
      <div className="mt-1 text-[10px] font-medium text-faint">{label}</div>
    </div>
  );
}

/** "jj/mm/aaaa" → timestamp (tri chronologique des mesures). */
function frTime(s: string): number {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec((s ?? "").trim());
  if (!m) return 0;
  const y = m[3].length === 2 ? "20" + m[3] : m[3];
  return new Date(Number(y), Number(m[2]) - 1, Number(m[1])).getTime();
}

// Graphique recharts lazy-chargé : sort la lib (~101 Ko gzip) du premier écran créateur.
const GlassStatChart = lazy(lazyImport(() => import("@/components/ui/glass-stat-chart")));
// Libellé + couleur de marque par plateforme (glass abonnés par réseau).
const FOLLOWER_PLAT: Record<string, { label: string; color: string }> = {
  instagram: { label: "Instagram", color: "var(--brand-instagram)" },
  tiktok: { label: "TikTok", color: "var(--brand-tiktok)" },
  youtube: { label: "YouTube", color: "var(--brand-youtube)" },
  x: { label: "X", color: "var(--brand-x)" },
  snapchat: { label: "Snapchat", color: "var(--brand-snapchat)" },
};
const CreatorStatsCard = lazy(lazyImport(() => import("./charts/CreatorStatsCard")));
const GlobeStickers = lazy(lazyImport(() => import("@/components/ui/cobe-globe-stickers")));
const CreatorMailbox = lazy(lazyImport(() => import("./CreatorMails").then((m) => ({ default: m.CreatorMailbox }))));
const DashArea = lazy(lazyImport(() => import("./charts/DashArea")));

/** Salutation selon l'heure (comme l'Aperçu agence). */
function greetingWord(): string {
  const h = new Date().getHours();
  if (h < 5) return "Bonne nuit";
  if (h < 12) return "Bonjour";
  if (h < 18) return "Bon après-midi";
  return "Bonsoir";
}

/** À quoi sert chaque onglet, en une phrase (comme les pages agence, viewHints.ts). */
const TAB_HINTS: Partial<Record<Tab, string>> = {
  infos: "Tes coordonnées et tes chiffres. Tu peux les modifier ici.",
  evolution: "Ton Instagram en un coup d'œil (derniers posts, ce qui marche, vues et audience), puis tes chiffres sur tous tes réseaux.",
  rapport: "Ton mois en un coup d'œil : tes gains, tes collabs, tes chiffres et ce que l'agence t'a apporté.",
  debrief: "Les bilans de tes campagnes envoyés aux marques : chiffres et points forts.",
  roadmap: "Ta stratégie définie avec ton agence, et ce que tu publies chaque mois.",
  missions: "Tes collabs et tes briefs : où en est chaque mission, ce qu'il faut livrer et pour quand.",
  mails: "Les mails des marques qui t'écrivent, suivis avec ton agence.",
  gains: "Ce que tu as gagné, ce qui arrive, et ta facture si l'agence ne l'a pas encore saisie.",
  profil: "Toutes tes rubriques, tes réseaux et tes paramètres.",
  reseaux: "Relie ton Instagram et ton TikTok : tes stats arrivent toutes seules, sans capture d'écran.",
  parametres: "Langue, apparence, notifications et sécurité de ton espace.",
  aujourdhui: "Tout ce qui t'attend, rangé par moment : contenus à rendre, rendez-vous, tâches, stats et factures. « Demain » repousse une action d'un jour, « C'est fait » la range.",
  todo: "Ce que tu as à faire, et tout ce dont tu as besoin de la part de l'agence.",
  ideas: "Tes idées de contenus et de collabs : l'agence les voit et peut rebondir.",
  gifting: "Les produits que les marques t'ont offerts, et ce qu'ils attendent en retour.",
  planning: "Tes rendez-vous, tournages, briefs et échéances au même endroit.",
  mediakit: "Ta page publique à partager aux marques, toujours à jour.",
  documents: "Tes fichiers : contrats, briefs, factures et media kits.",
  contacts: "Les marques et agences avec qui tu travailles.",
};

/** Titre de page des onglets (hors accueil) : même en-tête que côté agence. */
function TabFrame({ title, hint, hideHead, children }: { title: string | null; hint?: string; hideHead?: boolean; children: ReactNode }) {
  // `hideHead` garde le même arbre (pas de remontage de la page) et cache seulement le titre.
  return title ? <PageFrame title={title} hint={hint} hideHead={hideHead}>{children}</PageFrame> : <>{children}</>;
}

/** Debrief (lecture seule côté créateur). */
type DebriefLite = {
  brand: string; creator: string; period: string; deliverables?: string;
  budget: string; revenue: string; roi: string; summary: string;
  kpis: { l: string; v: string }[]; highlights: string[];
};

// localStorage protégé : il lève une exception quand le stockage est bloqué.
function lsGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function lsSet(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* stockage indisponible */
  }
}

const BRIEF_STATUS: StatusOption[] = [
  { value: "attente", label: "En attente", dot: "bg-wait" },
  { value: "valider", label: "À valider", dot: "bg-info" },
  { value: "cours", label: "En cours", dot: "bg-progress" },
  { value: "terminé", label: "Terminé", dot: "bg-ok" },
];
// Statuts d'idée — identiques à l'espace agence (page Idées).
const IDEA_STATUS: StatusOption[] = [
  { value: "À explorer", label: "À explorer", dot: "bg-info" },
  { value: "À faire", label: "À faire", dot: "bg-wait" },
  { value: "En cours", label: "En cours", dot: "bg-progress" },
  { value: "Publiée", label: "Publiée", dot: "bg-ok" },
];

const PRIORITY_OPTIONS = [
  { value: "haute", label: "Haute" },
  { value: "moyenne", label: "Moyenne" },
  { value: "basse", label: "Basse" },
];
const prioBadge = (p: string | null) => (p === "haute" ? "danger" : p === "basse" ? "neutral" : "warning");

const TODO_STATUS_OPTS: StatusOption[] = [
  { value: "À faire", label: "À faire", dot: "bg-wait" },
  { value: "En cours", label: "En cours", dot: "bg-progress" },
  { value: "Fait", label: "Fait", dot: "bg-ok" },
];

export function CreatorSpace({
  name,
  dark,
  onToggleTheme,
  onLogout,
  preview,
}: {
  name: string;
  dark: boolean;
  onToggleTheme: () => void;
  onLogout: () => void;
  /**
   * Mode « visualisation agence » : quand l'agence ouvre le portail d'un créateur,
   * on rend le VRAI espace créateur (mêmes onglets/données, via RLS agence) avec une
   * bannière de sortie + un sélecteur de créateur. Absent = espace créateur normal.
   */
  preview?: { onExit: () => void; onPick: (n: string) => void; creators: { id: string; name: string; photo_url?: string | null }[] };
}) {
  // En preview, les boutons « déconnexion » du menu deviennent « revenir à l'agence ».
  const exitAction = preview ? preview.onExit : onLogout;
  const [creator, setCreator] = useState<Creator | null>(null);
  const [creatorReady, setCreatorReady] = useState(false); // première lecture de la fiche terminée
  // Langue de l'espace (fiche créateur) : tout l'espace passe par t(), les composants
  // enfants par useT() grâce au LangProvider posé autour du rendu. Les textes anglais se
  // téléchargent à la demande : français affiché tant qu'ils ne sont pas arrivés.
  const savedLang = langOf(creator?.lang);
  const lang: Lang = useLangReady(savedLang) ? savedLang : "fr";
  const t = useCallback((fr: string, vars?: Vars) => translate(lang, fr, vars), [lang]);
  // Retenue sur l'appareil pour charger les bons textes dès la prochaine ouverture.
  useEffect(() => {
    if (creatorReady && !preview) rememberLang(savedLang);
  }, [creatorReady, preview, savedLang]);
  const setSpaceLang = async (next: Lang) => {
    if (!creator || next === savedLang) return;
    const [ok] = await Promise.all([dbUpdate("creators", creator.id, { lang: next }), loadLang(next)]);
    if (!ok) {
      toast(next === "en" ? "Erreur, réessaie" : "Error, try again");
      return;
    }
    setCreator({ ...creator, lang: next });
    toast(next === "en" ? "Your space is now in English ✓" : "Ton espace est en français ✓");
  };
  const locale = localeOf(lang);
  // Singulier ou pluriel : en français 0 et 1 sont au singulier, en anglais seulement 1.
  const isOne = (n: number) => (lang === "en" ? n === 1 : n <= 1);
  const plural = (n: number, one: string, many: string) => t(isOne(n) ? one : many, { n });
  // Phrase traduite contenant des morceaux mis en forme : « {a} » est remplacé par un nœud React.
  const rich = (str: string, nodes: Record<string, ReactNode>): ReactNode =>
    str.split(/(\{\w+\})/g).map((part, i) => {
      const m = /^\{(\w+)\}$/.exec(part);
      return <Fragment key={i}>{m && m[1] in nodes ? nodes[m[1]] : part}</Fragment>;
    });
  // Libellés des listes de statuts traduits à l'affichage (les valeurs stockées ne changent pas).
  const opts = useMemo(() => {
    const tr = <O extends { label: string }>(list: O[]) => list.map((o) => ({ ...o, label: t(o.label) }));
    return {
      brief: tr(BRIEF_STATUS),
      idea: tr(IDEA_STATUS),
      todo: tr(TODO_STATUS_OPTS),
      prio: tr(PRIORITY_OPTIONS),
      gift: tr(GIFT_STATUS),
    };
  }, [t]);
  // En visualisation agence, ce libellé est lu par l'agence : il reste en français.
  const exitTitle = preview ? "Revenir à l'espace agence" : t("Se déconnecter");
  // Onglet mémorisé (comme la dernière page côté agence) : un rechargement ne
  // renvoie plus systématiquement le créateur sur l'accueil. Les anciennes valeurs
  // (« briefs », « facturation », écran « Plus ») sont ramenées vers leur nouvel onglet.
  // Gifting vit dans Missions (onglet du classeur) : un ancien « gifting » ouvre Missions › Gifting.
  const [tab, setTabState] = useState<Tab>(() => {
    const n = normalizeCsTab(lsGet("ttp:cs-tab"));
    return n === "gifting" ? "missions" : n;
  });
  const [missionTab, setMissionTabState] = useState<MissionTab>(() =>
    lsGet("ttp:cs-tab") === "gifting" ? "gifting" : normalizeMissionTab(lsGet("ttp:cs-missions-tab")),
  );
  const setMissionTab = (v: MissionTab) => {
    setMissionTabState(v);
    lsSet("ttp:cs-missions-tab", v);
  };
  // Favoris : les rubriques préférées du créateur, en tête du menu et sur l'Accueil (propres à cet appareil).
  const [favs, setFavs] = useState<CsTab[]>(() => parseCsFavorites(lsGet("ttp:cs-favoris")));
  const toggleFav = (id: CsTab) =>
    setFavs((cur) => {
      const next = toggleCsFavorite(cur, id);
      lsSet("ttp:cs-favoris", JSON.stringify(next));
      return next;
    });
  const isFavorable = (id: string) => (CS_FAVORABLE as readonly string[]).includes(id);
  const [favEdit, setFavEdit] = useState(false); // Plus : étoiles visibles seulement en modification
  // Affichés : Accueil, À faire, Idées et Mail d'office (pour tous les créateurs), puis ceux choisis.
  const shownFavs = useMemo(() => csFavoritesShown(favs), [favs]);
  // Mission ouverte (fiche) dans l'onglet Missions ; null = la liste.
  const [missionId, setMissionId] = useState<string | null>(null);
  // Rendez-vous à ouvrir dans le Planning (touché dans l'Accueil ou Aujourd'hui) ; vidé une fois ouvert.
  const [planningFocus, setPlanningFocus] = useState<string | null>(null);
  const setTab = (next: Tab | string) => {
    let n = normalizeCsTab(next);
    if (n === "gifting") {
      setMissionTab("gifting");
      n = "missions";
    }
    setTabState(n);
    setMissionId(null);
    lsSet("ttp:cs-tab", n);
  };
  const [confirmDoneTodo, setConfirmDoneTodo] = useState<Todo | null>(null); // anti-missclick « fait »
  const [taskView, setTaskView] = useState<Todo | null>(null); // fiche tâche (texte complet)
  const [progressOn, setProgressOn] = useState(false); // colonne todos.progress présente (SQL 2026-10-22)
  const pourCreateurOn = useRef(false); // colonne todos.pour_createur présente (SQL 2026-11-27)
  const pourCreateurAbsent = useRef(false); // colonne vue absente : plus redemandée pendant la visite
  const [subInput, setSubInput] = useState(""); // saisie nouvelle sous-tâche
  const attFileRef = useRef<HTMLInputElement>(null);
  const [attUploading, setAttUploading] = useState(false);
  const live = useLiveKey();
  // Repères « nouveau » : ce que l'agence a écrit (tâches, idées, briefs, mails), avec
  // un compteur par onglet. Pas dans la vue agence de l'espace (preview).
  // Seuls comptent les objets encore ouverts (tâche pas faite, brief pas terminé, idée qui
  // existe) : sinon une pastille annonce ce que la liste ne montre pas. Les listes sont lues
  // plus bas, `openObjects` les suit (voir « Pastilles » près de openTodos).
  const activityAll = useActivityEvents("creator", !preview);
  const [openObjects, setOpenObjects] = useState<OpenObjects | null>(null);
  const activity = useMemo(() => {
    const events = keepOpen(activityAll.events, openObjects);
    return { events, keys: unreadKeys(events), counts: countsByPage(events, "creator") };
  }, [activityAll, openObjects]);
  // Section « Mails » : affichée seulement si l'agence l'a activée et liée à un alias/libellé.
  const [mailsOn, setMailsOn] = useState(false);
  const [mailAlias, setMailAlias] = useState<string | null>(null);
  const [mailAliases, setMailAliases] = useState<string[] | null>(null); // ses adresses en plus
  const mailsReadFor = useRef<string | null>(null); // créateur dont le réglage a été lu
  useEffect(() => {
    let alive = true;
    // « * » : marche avant et après l'ajout de la colonne `aliases` (adresses en plus).
    supabase.from("creator_mail_settings").select("*").eq("creator", name).maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return;
        // Erreur réseau passagère : on garde l'état connu du même créateur (l'onglet ne disparaît pas).
        if (error && mailsReadFor.current === name) return;
        mailsReadFor.current = error ? null : name;
        const d = error ? null : (data as { enabled: boolean; alias: string | null; aliases?: string[] | null; label_id: string | null } | null);
        const extra = Array.isArray(d?.aliases) ? d.aliases : [];
        setMailsOn(!!d?.enabled && !!(d.alias || d.label_id || extra.length));
        setMailAlias(d?.alias ?? null);
        setMailAliases(extra);
      });
    return () => {
      alive = false;
    };
  }, [name, live]);
  // Pastille de l'onglet Mails : échanges qui ont bougé (message, remarque ou statut de
  // l'agence) depuis que le créateur les a ouverts. Calculée sur l'appareil ; le module
  // est chargé à la demande pour ne pas alourdir l'espace créateur.
  const mailBadgeOn = mailsOn && !preview;
  const [mailUnseen, setMailUnseen] = useState<string[]>([]);
  useEffect(() => {
    if (!mailBadgeOn) {
      setMailUnseen([]);
      return;
    }
    let alive = true;
    let unsub = () => {};
    void import("@/lib/creatorMail").then((m) => {
      if (!alive) return;
      const update = () => {
        const next = m.unseenMailIds(name);
        setMailUnseen((cur) => (cur.length === next.length && cur.every((id, i) => id === next[i]) ? cur : next));
      };
      unsub = m.subscribeSeen(update);
      update();
    });
    return () => {
      alive = false;
      unsub();
    };
  }, [name, mailBadgeOn]);
  // Chiffre de la pastille Mail (menu, rail, barre du bas, « On t'attend ») : échanges non vus
  // sur l'appareil OU avec un repère « nouveau » de l'agence, chacun compté une fois, et
  // seulement quand la section Mail est active (avant : les deux s'additionnaient).
  const mailBadge = mailBadgeOn ? mailBadgeCount(mailUnseen, activity.events) : 0;
  // Hors de l'onglet Mails : remarques et statuts de l'agence relus en base (léger, au plus
  // toutes les 2 min). Dans l'onglet, la boîte s'en charge (et relit aussi la liste Gmail).
  useEffect(() => {
    if (!mailBadgeOn || tab === "mails") return;
    void import("@/lib/creatorMail").then((m) => m.refreshAgencyActivity(name));
  }, [name, mailBadgeOn, tab, live]);
  // Pastille de l'icône de l'app = échanges non vus ; l'onglet Mail ouvert retire les
  // notifications de mails ; le service worker sait qu'on y est (pas de doublon à l'écran).
  // Jamais en visualisation agence (c'est alors l'app agence qui tient tout ça).
  useAppBadge(mailUnseen.length, !preview);
  useCloseMailNotifications(!preview && tab === "mails");
  useEffect(() => {
    if (!preview) setCurrentPlace(`cs-${tab}`);
  }, [preview, tab]);
  // Notification d'un nouveau mail (src/lib/deepLink.ts) : onglet Mail, sur ce fil.
  // La boîte est remontée (`mailOpen.n`) pour ouvrir le fil même si elle était déjà affichée.
  const [mailOpen, setMailOpen] = useState<{ n: number; thread?: string }>({ n: 0 });
  useEffect(() => {
    if (preview) return;
    const run = () => {
      const l = takeDeepLink((x) => x.open === "cs-mails" || x.open === "cs-tab");
      if (!l) return;
      // Du nouveau sur une tâche, une idée, un brief… : l'onglet, sur l'objet si possible.
      if (l.open === "cs-tab") {
        let next = normalizeCsTab(l.tab);
        if (next === "gifting") {
          setMissionTab("gifting");
          next = "missions";
        }
        setTabState(next);
        setMissionId(null);
        lsSet("ttp:cs-tab", next);
        if (next === "todo" && l.item) requestIntent("cs-todo:open", l.item);
        return;
      }
      if (l.open !== "cs-mails") return;
      setTabState("mails");
      setMissionId(null);
      lsSet("ttp:cs-tab", "mails");
      setMailOpen((cur) => ({ n: cur.n + 1, thread: l.thread }));
    };
    run();
    return onDeepLink(run);
  }, [preview]);
  // Mail reste toujours visible (5 onglets fixes) : sans boîte activée, la page
  // l'explique. La pastille compte les échanges qui ont bougé.
  const navGroups = useMemo(() => {
    const base = CREATOR_GROUPS.map((g) => ({
      ...g,
      label: t(g.label),
      // Pastille : objets avec du nouveau de l'agence ; Mail : son propre chiffre (mailBadge).
      items: g.items.map((i) => {
        const n = i.id === "mails" ? mailBadge : (activity.counts[i.id] ?? 0);
        return { ...i, label: t(i.label), ...(n ? { badge: n } : {}) };
      }),
    }));
    const all = base.flatMap((g) => g.items);
    const favItems = shownFavs.map((id) => all.find((i) => i.id === id)).filter((i): i is (typeof all)[number] => !!i);
    if (!favItems.length) return base;
    // Une rubrique en favori quitte sa famille (pas de doublon dans le menu) ; famille vidée = retirée.
    const moved = new Set(favItems.map((i) => i.id));
    const rest = base.map((g) => ({ ...g, items: g.items.filter((i) => !moved.has(i.id)) })).filter((g) => g.items.length > 0);
    return [{ id: "favoris", label: t("Favoris"), icon: TtpStar, fixed: true, items: favItems }, ...rest];
  }, [mailBadge, t, shownFavs, activity.counts]);
  const navTabs = useMemo(() => navGroups.flatMap((g) => g.items), [navGroups]);

  // ── Affichage iPhone (téléphone) : barre du bas Accueil, Collabs, To-do, Mail et Plus (CS_BAR_TABS), Menu aussi sous l'avatar ──
  const iosPhone = useIsPhone();
  const [mailThreadOpen, setMailThreadOpen] = useState(false); // Mail : un échange est ouvert
  const [navSlot, setNavSlot] = useState<HTMLElement | null>(null); // « + » de l'onglet dans la barre de titre
  const mainRef = useRef<HTMLElement>(null);
  // Chaque onglet (et chaque fiche mission) garde sa position de défilement (comme une app iOS).
  const screenKey = missionId ? `${tab}:${missionId}` : tab;
  const scrollMem = useRef(new Map<string, number>());
  const lastScroll = useRef(0);
  // Retour par glissement depuis le bord gauche : fiche mission → Missions, rubrique du Menu → Menu.
  useEdgeSwipeBack(
    mainRef,
    missionId ? () => setMissionId(null) : !isMainTab(tab) && tab !== "profil" ? () => setTab("profil") : null,
    iosPhone,
  );
  const prevScreen = useRef(screenKey);
  useLayoutEffect(() => {
    const el = mainRef.current;
    if (!iosPhone || !el || prevScreen.current === screenKey) return;
    scrollMem.current.set(prevScreen.current, lastScroll.current);
    prevScreen.current = screenKey;
    const y = scrollMem.current.get(screenKey) ?? 0;
    el.scrollTop = y;
    lastScroll.current = y;
    if (!y) return;
    const t = window.setTimeout(() => { el.scrollTop = y; }, 250);
    return () => window.clearTimeout(t);
  }, [screenKey, iosPhone]);
  // Historique d'engagement du créateur — via la fonction serveur creator-history
  // (le blob agence est inaccessible aux créateurs ; le serveur filtre sur SON nom).
  const [suivi, setSuivi] = useState<SuiviEntry[] | null>(null);
  const [suiviErr, setSuiviErr] = useState(false);
  const [suiviRetry, setSuiviRetry] = useState(0); // « Réessayer » relance le chargement
  useEffect(() => {
    // Chargé pour l'Évolution ET l'accueil ; rafraîchi à chaque `live` (nouvelle
    // mesure d'engagement de l'agence) sans vider l'affichage (pas de flash).
    if (tab !== "evolution" && tab !== "accueil") return;
    let alive = true;
    supabase.functions
      .invoke("creator-history")
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) {
          setSuiviErr(true);
          return;
        }
        setSuiviErr(false);
        setSuivi(((data as { entries?: SuiviEntry[] } | null)?.entries ?? []) as SuiviEntry[]);
      })
      .catch(() => {
        if (alive) setSuiviErr(true);
      });
    return () => {
      alive = false;
    };
  }, [tab, live, name, suiviRetry]);

  // Debriefs du créateur — via la fonction serveur debrief-history (blob agence filtré).
  const [debriefs, setDebriefs] = useState<DebriefLite[] | null>(null);
  const [debriefErr, setDebriefErr] = useState(false);
  useEffect(() => {
    if (tab !== "debrief" || debriefs !== null || debriefErr) return;
    let alive = true;
    supabase.functions
      .invoke("debrief-history")
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) {
          setDebriefErr(true);
          return;
        }
        setDebriefs(((data as { debriefs?: DebriefLite[] } | null)?.debriefs ?? []) as DebriefLite[]);
      })
      .catch(() => {
        if (alive) setDebriefErr(true);
      });
    return () => {
      alive = false;
    };
  }, [tab, debriefs, debriefErr]);
  // Preview agence : changer de créateur vide les caches (rechargés au bon nom).
  useEffect(() => {
    setDebriefs(null);
    setDebriefErr(false);
    setSuivi(null);
    setSuiviErr(false);
  }, [name]);
  // Côté agence, les fonctions serveur renvoient TOUS les créateurs : on garde
  // uniquement ceux du créateur affiché (sans effet pour un vrai créateur, déjà filtré).
  const nameKey = name.trim().toLowerCase();
  const mySuivi = useMemo(
    () => (suivi === null ? null : suivi.filter((e) => String(e.creator ?? "").trim().toLowerCase() === nameKey)),
    [suivi, nameKey],
  );
  const myDebriefs = useMemo(
    () => (debriefs === null ? null : debriefs.filter((d) => String(d.creator ?? "").trim().toLowerCase() === nameKey)),
    [debriefs, nameKey],
  );
  const [todos, setTodos] = useState<Todo[]>([]);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [ideaSubsOpen, setIdeaSubsOpen] = useState<Set<string>>(() => new Set());
  const [briefs, setBriefs] = useState<Brief[]>([]);
  const [gifts, setGifts] = useState<GiftRow[]>([]);
  // Futures collabs qui la concernent (fonction SQL creator_discussions : marque, livrables,
  // étape, date ; jamais les montants, le contact ni les notes). Avant le SQL : liste vide.
  const [discussions, setDiscussions] = useState<CreatorDiscussion[] | null>(null);
  const [events, setEvents] = useState<Ev[]>([]);
  // Ses fins de contrat et ses exclusivités confirmées (fonction creator_echeances : le blob
  // agence n'est pas lisible par le créateur). Fonction absente ou erreur : rien.
  const [myEcheances, setMyEcheances] = useState<{ contrats: AujDeadline[]; exclusivites: (ExcluRow & { creator: string; brand: string })[]; droits: DroitRow[] }>({ contrats: [], exclusivites: [], droits: [] });
  const [docs, setDocs] = useState<Doc[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  // Vrais versements et net exact : fonction serveur `creator-report` (filtrée sur la créatrice).
  // Absente ou en erreur : la page Gains garde l'estimation faite à partir des factures.
  const [money, setMoney] = useState<{ invoices: OwedInvoice[]; details: Record<string, ReportDetail>; payouts: RealPayout[]; noPayout?: string[] } | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  // Collabs du créateur (lecture seule : RLS `collabs_scoped`, écriture réservée à l'agence).
  const [collabs, setCollabs] = useState<MissionCollab[]>([]);
  // Premier chargement terminé (squelettes en attendant, jamais d'écran vide trompeur).
  // `docs` : ses dépôts décident des cartes « stats du mois » et « facture » de l'Accueil.
  const [ready, setReady] = useState({ collabs: false, briefs: false, invoices: false, docs: false });
  const markReady = (k: keyof typeof ready) => setReady((r) => (r[k] ? r : { ...r, [k]: true }));


  // "Mes infos" edit state
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Partial<Creator>>({});
  const [infoTab, setInfoTab] = useStickyState("espace:infos2", ["stats", "coord"] as const, "coord"); // carte Mes infos : onglet actif
  // Sidebar desktop repliable en rail (mémorisé).
  const [sbCollapsed, setSbCollapsed] = useState(() => lsGet("ttp:cs-sidebar-collapsed") === "1");
  useEffect(() => { lsSet("ttp:cs-sidebar-collapsed", sbCollapsed ? "1" : "0"); }, [sbCollapsed]);

  // add-forms
  const [tdOpen, setTdOpen] = useState(false);
  const [tdText, setTdText] = useState("");
  const [tdDesc, setTdDesc] = useState("");
  const [tdDue, setTdDue] = useState("");
  const [tdPrio, setTdPrio] = useState("moyenne");
  const [idOpen, setIdOpen] = useState(false);
  const [idText, setIdText] = useState("");
  // édition inline d'une idée
  // Vue des idées : liste simple ou colonnes par statut (kanban). Mémorisée.
  const [ideaView, setIdeaView] = useState<"liste" | "colonnes">(
    () => (lsGet("ttp:cs-idea-view") === "colonnes" ? "colonnes" : "liste"),
  );
  useEffect(() => {
    lsSet("ttp:cs-idea-view", ideaView);
  }, [ideaView]);
  const [ideaEditId, setIdeaEditId] = useState<string | null>(null);
  const [ideaEditText, setIdeaEditText] = useState("");
  // add-contact form
  const [ctOpen, setCtOpen] = useState(false);
  const [ctBrand, setCtBrand] = useState("");
  const [ctPerson, setCtPerson] = useState("");
  const [ctRole, setCtRole] = useState("");
  const [ctEmail, setCtEmail] = useState("");
  const [ctPhone, setCtPhone] = useState("");
  const [contactView, setContactView] = useState<Contact | null>(null); // fiche contact (voir/copier)
  // edit-contact (inline)
  const [ctEditId, setCtEditId] = useState<string | null>(null);
  const [ceBrand, setCeBrand] = useState("");
  const [cePerson, setCePerson] = useState("");
  const [ceRole, setCeRole] = useState("");
  const [ceEmail, setCeEmail] = useState("");
  const [cePhone, setCePhone] = useState("");

  // todo inline edit
  const [tdEditId, setTdEditId] = useState<string | null>(null);
  const [teText, setTeText] = useState("");
  const [teDesc, setTeDesc] = useState("");
  const [tePrio, setTePrio] = useState("moyenne");

  // Preview agence : changer de créateur ferme toute édition en cours
  // (sinon les infos de A pourraient être enregistrées sur la fiche de B).
  useEffect(() => {
    setEditing(false);
    setForm({});
    setTaskView(null);
    setTdEditId(null);
    setBriefScriptId(null);
    setCtEditId(null);
    setIdeaEditId(null);
    setContactView(null);
    setMissionId(null);
  }, [name]);

  // Créateur dont les listes sont affichées. Sur un simple rafraîchissement, une
  // requête ratée ne vide pas l'écran (on garde l'affichage). Au changement de
  // créateur (aperçu agence), on écrit quand même : jamais les données d'un autre.
  const shownFor = useRef(name);
  useEffect(() => {
    let alive = true;
    const refresh = shownFor.current === name;
    shownFor.current = name;
    const apply = (error: unknown) => alive && !(error && refresh);
    // Vrais versements : jamais ceux du créateur affiché avant (aperçu agence), même si la lecture échoue.
    if (!refresh) setMoney(null);
    supabase
      .from("creators")
      .select("*")
      .eq("name", name)
      .limit(1)
      .then(({ data, error }) => {
        if (error) console.error("Espace créateur — chargement de la fiche échoué:", error);
        if (apply(error)) setCreator((data?.[0] as Creator) ?? null);
        if (alive) setCreatorReady(true);
      });
    // Ses tâches + celles partagées avec lui (todos.creators) ; repli sur `creator` sans le SQL.
    // Points d'avancement (`progress`, SQL 2026-10-22) : sans la colonne, on recharge sans elle.
    // Tâches internes de l'agence (pas cochées « Visible par le créateur ») : jamais ici,
    // même dans l'aperçu agence (lib/todoVisibility). Sans la colonne : toutes cachées.
    // Tâche de l'agence faite depuis plus de 7 jours : plus ici non plus (SQL 2026-11-29).
    // « Pour toi » ou « Ton agence s'en occupe » (`pour_createur`, SQL 2026-11-27) : sans la
    // colonne, on relit sans elle et tout reste « Pour toi ». Vue absente une fois, elle n'est
    // plus demandée pendant la visite (sinon une lecture refusée à chaque rafraîchissement).
    const TODO_COLS = "id,text,descr,due,priority,done,done_at,status,sort_order,subtasks,attachments,created_at,source";
    const loadTodos = async (cols: string) => {
      const avecPour = !pourCreateurAbsent.current;
      let r = await selectTodosFor<Todo>(name, `${cols},visible_createur${avecPour ? ",pour_createur" : ""}`);
      if (avecPour && r.error && pourCreateurColumnMissing(r.error)) {
        pourCreateurAbsent.current = true;
        r = await selectTodosFor<Todo>(name, `${cols},visible_createur`);
      } else if (avecPour && !r.error) pourCreateurOn.current = true;
      if (r.error && visibiliteColumnMissing(r.error)) r = await selectTodosFor<Todo>(name, cols);
      return { data: r.data ? r.data.filter(visibleDansSonEspace) : r.data, error: r.error };
    };
    void loadTodos(`${TODO_COLS},progress`).then(async ({ data, error }) => {
      if (error && progressColumnMissing(error)) {
        if (alive) setProgressOn(false);
        const r = await loadTodos(TODO_COLS);
        if (apply(r.error)) setTodos(r.data ?? []);
        return;
      }
      if (alive && !error) setProgressOn(true);
      if (apply(error)) setTodos(data ?? []);
    });
    supabase.from("ideas").select("id,text,status,sort_order,subtasks").eq("creator", name).order("sort_order").then(({ data, error }) => apply(error) && setIdeas((data as Idea[]) ?? []));
    // Colonne `resume` absente (SQL pas encore lancé) : on recharge sans elle.
    const briefsQ = (cols: string) => supabase.from("briefs").select(cols).eq("creator", name).order("created_at", { ascending: false });
    void briefsQ("id,brand,deliverables,due,status,consignes,resume,pdf")
      .then((r) => (r.error && /resume/i.test(r.error.message) ? briefsQ("id,brand,deliverables,due,status,consignes,pdf") : r))
      .then(({ data, error }) => {
        if (alive) markReady("briefs");
        if (apply(error)) setBriefs(((data as unknown as Brief[]) ?? []).map((x) => ({ ...x, resume: parseResume(x.resume) })));
      });
    supabase.from("gifting").select(GIFT_COLS).eq("creator", name).order("sort_order", { ascending: false }).then(({ data, error }) => apply(error) && setGifts((data as GiftRow[]) ?? []));
    void supabase.rpc("creator_echeances", { p_creator: name }).then(({ data, error }) => {
      if (!alive || error || !data) return;
      const d = data as { contrats?: AujDeadline[]; exclusivites?: (ExcluRow & { creator: string; brand: string })[]; droits?: DroitRow[] };
      // `droits` : seulement après le SQL du 2026-12-01 (avant, la liste manque : rien ne s'affiche).
      setMyEcheances({ contrats: Array.isArray(d.contrats) ? d.contrats : [], exclusivites: Array.isArray(d.exclusivites) ? d.exclusivites : [], droits: Array.isArray(d.droits) ? d.droits : [] });
    });
    void supabase.rpc("creator_discussions", { p_creator: name }).then(({ data, error }) => {
      if (!alive) return;
      setDiscussions(error ? [] : sortDiscussions((data as CreatorDiscussion[]) ?? []));
    });
    // Rendez-vous internes (case `interne`, ou recopiés d'une tâche « Tâche : … ») : cachés.
    const EV_COLS = "id,date,day,time,title,type,who,description";
    const eventsQ = (cols: string) => supabase.from("events").select(cols).or("deleted.is.null,deleted.eq.false");
    void eventsQ(`${EV_COLS},interne`).then((r) => (r.error && visibiliteColumnMissing(r.error) ? eventsQ(EV_COLS) : r)).then(({ data, error }) => {
      if (!apply(error)) return;
      const rows = (data as unknown as (Ev & { interne?: boolean | null })[]) ?? [];
      setEvents(rows.filter((e) => (e.who ?? "").split(", ").includes(name) && !evenementInterne(e)));
    });
    // `collab_id` : dépôt fait depuis une mission (SQL 2026-11-27) ; colonne absente : relu sans.
    const DOC_COLS = "id,name,type,size,path,created_at";
    const docsQ = (cols: string) => supabase.from("documents").select(cols).eq("creator", name).order("created_at", { ascending: false });
    void docsQ(`${DOC_COLS},collab_id`)
      .then((r) => (r.error && collabIdMissing(r.error) ? docsQ(DOC_COLS) : r))
      .then(({ data, error }) => {
        if (alive) markReady("docs");
        if (apply(error)) setDocs((data as unknown as Doc[]) ?? []);
      });
    // Plus récente d'abord (« Dernière facture » = invoices[0]) ; `date` est un texte, on trie sur created_at.
    // Nom sans tenir compte des majuscules ni des accents (« CRÉATRICE A » = « Créatrice A »).
    // `collab_id` : la facture d'une collab se reconnaît d'abord par son lien (« Ta facture … n'apparaît pas »).
    const INV_COLS = "ref,party,amount,date,status,creator";
    const invoicesQ = (cols: string) => supabase.from("invoices").select(cols).ilike("creator", namePattern(name)).order("created_at", { ascending: false });
    void invoicesQ(`${INV_COLS},collab_id`)
      .then((r) => (r.error && collabIdMissing(r.error) ? invoicesQ(INV_COLS) : r))
      .then(({ data, error }) => {
        if (alive) markReady("invoices");
        if (apply(error)) setInvoices(((data as unknown as (Invoice & { creator: string | null })[]) ?? []).filter((i) => sameName(i.creator, name)));
      });
    supabase.functions
      .invoke("creator-report", { body: { creator: name } })
      .then(({ data, error }) => {
        // `paid_at` des factures : renvoyé depuis la version 2 (écho `version`), sinon l'échéance sert d'ordre.
        const d = data as { money?: boolean; invoices?: OwedInvoice[]; details?: Record<string, ReportDetail>; payouts?: RealPayout[]; noPayout?: string[] } | null;
        if (!alive || error || !d?.money || !Array.isArray(d.invoices)) return;
        setMoney({ invoices: d.invoices, details: d.details ?? {}, payouts: Array.isArray(d.payouts) ? d.payouts : [], noPayout: Array.isArray(d.noPayout) ? d.noPayout : [] });
      })
      .catch(() => undefined);
    // Contacts propres au créateur (RLS : il ne voit QUE ses lignes, jamais celles de l'agence).
    supabase.from("contacts").select("id,brand,person,role,email,phone,sort_order").eq("creator", name).order("sort_order").then(({ data, error }) => apply(error) && setContacts((data as Contact[]) ?? []));
    // Missions : étape de chaque collab (sans le cachet ni la note interne de l'agence).
    supabase.from("collabs").select("id,brand,title,deliverables,step,status,brief_id,created_at").eq("creator", name).order("created_at", { ascending: false }).then(({ data, error }) => {
      if (alive) markReady("collabs");
      if (apply(error)) setCollabs((data as MissionCollab[]) ?? []);
    });
    return () => {
      alive = false;
    };
  }, [name, live]);

  const firstName = titleCase(name).split(" ")[0];
  // Media kit public du créateur : adresse calculée EXACTEMENT comme le build du site
  // (champ « Lien », sinon le prénom ; doublons -2, -3 dans l'ordre du roster), à partir
  // de la vue publique public_mediakit. On n'affiche le lien que si la page répond
  // réellement (HEAD 200) : un kit pas encore généré par le build horaire n'affiche
  // pas de lien mort.
  const [mkSlug, setMkSlug] = useState<string | null | undefined>(undefined); // undefined = calcul en cours
  useEffect(() => {
    let alive = true;
    supabase.from("public_mediakit").select("name, mediakit, sort_order").order("sort_order")
      .then(({ data, error }) => {
        if (!alive) return;
        if (error || !data) return setMkSlug(null);
        const rows = data as MkRow[];
        const me = rows.find((r) => (r.name ?? "").trim().toLowerCase() === name.trim().toLowerCase());
        setMkSlug(me ? siteSlugs(rows).get(me.name ?? "") ?? null : null);
      });
    return () => { alive = false; };
  }, [name, live]);
  const mkUrl = mkSlug ? `https://ttpcreators.pro/mediakit/${mkSlug}/` : null;
  // Calcul fini mais créateur absent des media kits : pas encore publié.
  const mkUnpublished = mkSlug === null;
  const [mkLive, setMkLive] = useState<boolean | null>(null); // null = vérification en cours
  useEffect(() => {
    if (!mkUrl) { setMkLive(false); return; }
    let alive = true;
    setMkLive(null);
    fetch(mkUrl, { method: "HEAD" })
      .then((r) => { if (alive) setMkLive(r.ok); })
      .catch(() => { if (alive) setMkLive(false); });
    return () => { alive = false; };
  }, [mkUrl]);
  // « Partager » : le menu de partage du téléphone (WhatsApp, Instagram, Mail, AirDrop) avec le
  // lien prêt, sinon la copie du lien (src/lib/partage.ts). Sans menu de partage (ordinateur),
  // le bouton n'apparaît pas : « Copier le lien » est juste à côté. Appelé dans le clic (iPhone).
  const canShare = useMemo(() => peutPartager(), []);
  const shareMediakit = (url: string) => {
    void partagerLien({ title: t("Media kit de {name}", { name: titleCase(name) }), url }, envNavigateur()).then((r) => {
      if (r === "copie") toast(t("Lien copié ✓"));
      else if (r === "echec") window.prompt(t("Copie ce lien :"), url);
    });
  };

  // Le créateur peut faire évoluer le statut de ses briefs (synchro agence via la table).
  const setBriefStatus = async (id: string, status: string) => {
    const prev = briefs.find((b) => b.id === id)?.status ?? null;
    setBriefs((list) => list.map((b) => (b.id === id ? { ...b, status } : b)));
    if (!(await dbUpdate("briefs", id, { status }))) {
      // Échec : on remet l'ancien statut.
      setBriefs((list) => list.map((b) => (b.id === id ? { ...b, status: prev } : b)));
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
    }
  };

  // Notif agence : jamais en preview (c'est l'agence elle-même qui agit). `item` : id du
  // document déposé (contenu, facture, captures du mois) : le push ouvre alors Documents, où
  // le fichier est marqué « nouveau » (daily-digest, constat W5).
  const pingAgency = (kind: Parameters<typeof notifyAgency>[0], text: string, item?: string) => {
    if (!preview) notifyAgency(kind, name, text, item);
  };
  // Source des lignes créées : « agency » quand l'agence agit depuis la preview.
  const src = preview ? "agency" : "creator";

  // ── Script du brief rempli PAR LE CRÉATEUR (colonne `consignes`, la même que
  // l'agence lit et exporte en PDF). RLS `briefs_scoped` autorise déjà l'écriture
  // sur ses propres briefs — aucun SQL supplémentaire.
  const [briefScriptId, setBriefScriptId] = useState<string | null>(null);
  const [briefScriptText, setBriefScriptText] = useState("");
  const saveBriefScript = async (id: string) => {
    const txt = briefScriptText.trim();
    const prev = briefs.find((b) => b.id === id)?.consignes ?? null;
    setBriefs((list) => list.map((b) => (b.id === id ? { ...b, consignes: txt || null } : b)));
    setBriefScriptId(null);
    if (!(await dbUpdate("briefs", id, { consignes: txt || null }))) {
      setBriefs((list) => list.map((b) => (b.id === id ? { ...b, consignes: prev } : b)));
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
      return;
    }
    pingAgency("idee", `Script · ${briefs.find((b) => b.id === id)?.brand ?? ""}`);
    toast(t("Script enregistré ✓ Ton agence le voit"));
  };

  // ── Brief lu et concept (colonnes SQL 2026-11-23) : null = colonnes absentes, boutons cachés.
  // ── Posts publiés et stats à 7 jours (table collab_posts, même SQL) : null = table absente.
  const [concepts, setConcepts] = useState<Record<string, BriefConcept> | null>(null);
  const [posts, setPosts] = useState<CollabPost[] | null>(null);
  const extrasFor = useRef<string | null>(null);
  useEffect(() => {
    let alive = true;
    // Aperçu agence : jamais les données du créateur affiché avant.
    if (extrasFor.current !== name) {
      setConcepts(null);
      setPosts(null);
      extrasFor.current = name;
    }
    void loadBriefConcepts({ creator: name }).then((r) => {
      if (!alive || r.error) return; // erreur passagère : on garde l'affichage
      setConcepts(r.missing ? null : Object.fromEntries(r.rows.map((c) => [c.id, c])));
    });
    void loadCollabPosts({ creator: name }).then((r) => {
      if (!alive || r.error) return;
      setPosts(r.missing ? null : r.posts);
    });
    return () => {
      alive = false;
    };
  }, [name, live]);
  const putConcept = (c: BriefConcept) => setConcepts((m) => (m ? { ...m, [c.id]: c } : m));
  const readBrief = async (b: Brief) => {
    const r = await markBriefRead(b.id);
    if (!r) return toast(t("Ça n'a pas marché. Réessaie dans un instant."));
    putConcept(r);
    if (!preview) notifyAgency("brief-maj", name, `Brief lu · ${b.brand ?? ""}`, b.id);
    toast(t("C'est noté ✓ Ton agence le voit"));
  };
  const [conceptFor, setConceptFor] = useState<string | null>(null);
  const [conceptText, setConceptText] = useState("");
  const [conceptLink, setConceptLink] = useState("");
  const openConcept = (b: Brief) => {
    const c = concepts?.[b.id];
    setConceptFor(b.id);
    setConceptText(c?.concept ?? "");
    setConceptLink(c?.concept_link ?? "");
  };
  const sendConcept = async (b: Brief) => {
    const c = cleanConcept(conceptText, conceptLink);
    if ("error" in c) {
      toast(c.error === "vide" ? t("Écris ton concept") : c.error === "long" ? t("Concept trop long : {n} caractères au plus", { n: CONCEPT_MAX }) : t("Lien illisible"));
      return;
    }
    const r = await proposeConcept(b.id, c.concept, c.link);
    if (!r) return toast(t("Ça n'a pas marché. Réessaie dans un instant."));
    putConcept(r);
    setConceptFor(null);
    if (!preview) notifyAgency("brief-maj", name, `Concept proposé · ${b.brand ?? ""}`, b.id);
    toast(t("Concept envoyé ✓ Ton agence le valide"));
  };
  // Étape atteinte côté base (lien → 6, stats → 7, à partir du tournage) : reflétée tout de suite.
  const bumpCollab = (collabId: string, withStats: boolean) =>
    setCollabs((list) =>
      list.map((c) => {
        const next = c.id === collabId ? postStepTarget(c.step, withStats, c.status) : null;
        return next ? { ...c, step: next } : c;
      }),
    );
  const [postUrl, setPostUrl] = useState("");
  const [postBusy, setPostBusy] = useState(false);
  const sendPostLink = async (m: Mission) => {
    if (!m.collab) return;
    const url = normalizeLink(postUrl);
    if (!url) return toast(t("Lien illisible"));
    if (!isSocialPostLink(url)) return toast(t("Colle un lien Instagram, TikTok ou YouTube"));
    setPostBusy(true);
    const r = await addCollabPost(m.collab.id, name, url);
    setPostBusy(false);
    if (!r.ok) return toast(r.reason === "duplicate" ? t("Ce lien est déjà envoyé") : t("Ça n'a pas marché. Réessaie dans un instant."));
    setPosts((list) => [...(list ?? []), r.post]);
    setPostUrl("");
    bumpCollab(m.collab.id, false);
    if (!preview) notifyAgency("contenu", name, `Post publié · ${m.brand}`);
    toast(t("Lien envoyé ✓ Ton agence le voit"));
  };
  const EMPTY_STATS: Record<PostMetric, string> = { views: "", likes: "", comments: "", shares: "", saves: "" };
  const [statsFor, setStatsFor] = useState<string | null>(null);
  const [statsForm, setStatsForm] = useState<Record<PostMetric, string>>(EMPTY_STATS);
  const [statsCapture, setStatsCapture] = useState<File | null>(null);
  const openPostStats = (p: CollabPost) => {
    setStatsFor(p.id);
    setStatsCapture(null);
    setStatsForm(Object.fromEntries(POST_METRICS.map(({ key }) => [key, p[key] == null ? "" : String(p[key])])) as Record<PostMetric, string>);
  };
  // Envoi refusé par le stockage : le vrai motif (trop gros, type refusé, autre refus) avec une
  // solution, et « Vérifie ta connexion » seulement sans réponse du serveur (src/lib/depotFichier.ts).
  const toastEchecDepot = (raison: EchecStockage, file: FichierDepot) => {
    const msg = messageEchecDepot(raison, file, DOCUMENTS_MAX_OCTETS, locale);
    toast(t(msg.key, msg.vars), { variant: "error", duration: raison === "trop-gros" ? 8000 : undefined });
  };
  /** Capture des stats : rangée dans SON dossier, comme « Envoyer mes stats », reliée à sa collab. */
  const uploadCapture = async (file: File, brand: string, collabId: string | null): Promise<string | null> => {
    if (file.size > 15 * 1024 * 1024) {
      toast(t("Fichier trop lourd (max 15 Mo)"));
      return null;
    }
    const { data: u } = await supabase.auth.getUser();
    const uid = u?.user?.id;
    if (!uid) {
      toast(t("Session expirée. Reconnecte-toi."));
      return null;
    }
    const ext = extensionDepot(file);
    if (!ext) {
      toast(t("«\u00A0{file}\u00A0» : type de fichier non accepté (PDF, photo, vidéo, son, Office, texte, CSV ou zip)", { file: file.name }));
      return null;
    }
    const path = `creator-uploads/${uid}/stats-${Date.now()}.${ext}`;
    const up = await supabase.storage.from("documents").upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (up.error) {
      toastEchecDepot(raisonEchecStockage(up.error), file);
      return null;
    }
    const created = await insertCreatorDoc({
      creator: name,
      name: `Stats ${brand} · ${titleCase(name)} · ${fmtDay(new Date())}`,
      type: "stats",
      size: `${Math.max(1, Math.round(file.size / 1024))} Ko`,
      path,
      sort_order: 0,
    }, collabId);
    if (!created) {
      await supabase.storage.from("documents").remove([path]).catch(() => {});
      toast(t("Envoi interrompu. Réessaie dans un instant."));
      return null;
    }
    setDocs((prev) => [created as unknown as Doc, ...prev]);
    return path;
  };
  const savePostStats = async (p: CollabPost, m: Mission) => {
    const vals = {} as Record<PostMetric, number | null>;
    for (const { key, label } of POST_METRICS) {
      // « 12,5 » sans K/M : on n'enregistre pas 13 en douce, le créateur précise d'abord.
      if (metricAmbigu(statsForm[key])) return toast(t("Précise {field} : ajoute K pour des milliers (ex. 12,5K)", { field: t(label).toLowerCase() }));
      const v = parseMetric(statsForm[key]);
      if (v !== null && Number.isNaN(v)) return toast(t("Chiffre illisible : {field}", { field: t(label) }));
      vals[key] = v;
    }
    if (!hasStats(vals)) return toast(t("Indique au moins un chiffre"));
    setPostBusy(true);
    try {
      let capture: string | undefined;
      if (statsCapture) {
        const path = await uploadCapture(statsCapture, m.brand, m.collab?.id ?? p.collab_id ?? null);
        if (!path) return;
        capture = path;
      }
      const r = await saveCollabPostStats(p.id, vals, capture);
      if (!r.ok) return toast(t("Ça n'a pas marché. Réessaie dans un instant."));
      setPosts((list) => (list ?? []).map((x) => (x.id === p.id ? r.post : x)));
      setStatsFor(null);
      bumpCollab(p.collab_id, true);
      if (!preview) notifyAgency("stats", name, `Stats à 7 jours · ${m.brand}`);
      toast(t("Stats envoyées ✓ Ton agence s'en sert pour le bilan"));
    } finally {
      setPostBusy(false);
    }
  };
  useEffect(() => {
    setConceptFor(null);
    setStatsFor(null);
    setPostUrl("");
  }, [missionId]);

  // ── Gifting côté créateur : voir ses cadeaux, marquer publié, signaler un cadeau reçu.
  const setGiftStatus = async (id: string, status: string) => {
    const prev = gifts.find((g) => g.id === id)?.status ?? null;
    setGifts((list) => list.map((g) => (g.id === id ? { ...g, status } : g)));
    if (!(await dbUpdate("gifting", id, { status }))) {
      // Échec : on remet l'ancien statut, sinon l'UI ment jusqu'au prochain refetch.
      setGifts((list) => list.map((g) => (g.id === id ? { ...g, status: prev } : g)));
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
    }
  };
  const [giOpen, setGiOpen] = useState(false);
  const [giBrand, setGiBrand] = useState("");
  const [giProduct, setGiProduct] = useState("");
  const [giValue, setGiValue] = useState("");
  const [giContactName, setGiContactName] = useState("");
  const [giContactEmail, setGiContactEmail] = useState("");
  const [giReceivedOn, setGiReceivedOn] = useState("");
  const addGift = async () => {
    const b = giBrand.trim();
    const p = giProduct.trim();
    if (!b && !p) {
      toast(t("Indique la marque ou le produit"));
      return;
    }
    const email = giContactEmail.trim().toLowerCase();
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      toast(t("Email de l'interlocuteur invalide"));
      return;
    }
    // RLS : le créateur ne peut insérer QUE pour lui-même (creator = name).
    const row = {
      creator: name,
      brand: b || null,
      product: p || null,
      value: giValue.trim() || null,
      contact_name: giContactName.trim() || null,
      contact_email: email || null,
      received_on: giReceivedOn || null,
      status: "recu",
      mentions: DEFAULT_MENTIONS,
      source: src,
      sort_order: nextOrder(gifts),
    };
    const created = await dbInsert("gifting", row);
    if (!created) {
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
      return;
    }
    setGifts([created as unknown as GiftRow, ...gifts]);
    if (preview) notifyCreator("gift", name, b || p);
    else notifyAgency("gift", name, b || p); // push immédiat côté agence
    toast(t("Cadeau signalé ✓"));
    resetGiftForm();
  };
  // ── Dépôt d'une facture par le créateur (« si jamais l'agence oublie »).
  // Le créateur n'écrit JAMAIS dans `invoices` (le CA resterait falsifiable) : il dépose
  // un FICHIER que l'agence valide. Le chemin DOIT être `creator-uploads/<auth.uid()>/…`
  // — c'est cette contrainte (côté RLS) qui empêche de forger une ligne pointant vers le
  // fichier d'une autre créatrice.
  const invFileRef = useRef<HTMLInputElement>(null);
  const [invUploading, setInvUploading] = useState(false);
  // Collab de la facture : posée au clic depuis une mission ou la carte « Ta facture … n'apparaît
  // pas » (le dépôt garde alors le lien et le nom de la marque), null depuis Gains.
  const invoiceFor = useRef<{ id: string; brand: string } | null>(null);
  const pickInvoice = (collab: { id: string; brand: string } | null) => {
    invoiceFor.current = collab;
    invFileRef.current?.click(); // dans le clic (sinon le téléphone bloque le sélecteur)
  };
  const sendInvoiceFile = async (file: File) => {
    const target = invoiceFor.current;
    invoiceFor.current = null;
    const brand = target?.brand.trim() ?? "";
    if (file.size > 15 * 1024 * 1024) {
      toast(t("Fichier trop lourd (max 15 Mo)"));
      return;
    }
    setInvUploading(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const uid = u?.user?.id;
      if (!uid) {
        toast(t("Session expirée. Reconnecte-toi."));
        return;
      }
      const ext = extensionDepot(file);
      if (!ext) {
        toast(t("«\u00A0{file}\u00A0» : type de fichier non accepté (PDF, photo, vidéo, son, Office, texte, CSV ou zip)", { file: file.name }));
        return;
      }
      const path = `creator-uploads/${uid}/facture-${Date.now()}.${ext}`;
      const up = await supabase.storage.from("documents").upload(path, file, {
        contentType: file.type || undefined,
        upsert: false,
      });
      if (up.error) {
        toastEchecDepot(raisonEchecStockage(up.error), file);
        return;
      }
      const created = await insertCreatorDoc({
        creator: name,
        name: brand ? `Facture ${brand} · ${titleCase(name)} · ${fmtDay(new Date())}` : `Facture · ${titleCase(name)} · ${fmtDay(new Date())}`,
        type: "facture",
        size: `${Math.max(1, Math.round(file.size / 1024))} Ko`,
        path,
        sort_order: 0,
      }, target?.id);
      if (!created) {
        // Ligne refusée → on ne laisse pas un fichier orphelin dans le bucket.
        await supabase.storage.from("documents").remove([path]).catch(() => {});
        toast(t("Envoi interrompu. Réessaie dans un instant."), { variant: "error" });
        return;
      }
      setDocs((prev) => [created as unknown as Doc, ...prev]);
      pingAgency("facture", brand ? `Facture ${brand} déposée · ${titleCase(name)}` : `Facture déposée · ${titleCase(name)}`, created.id);
      toast(t("Facture envoyée à ton agence ✓"));
    } finally {
      setInvUploading(false);
    }
  };

  // ── « Envoyer mon contenu » : photos et vidéos depuis la pellicule, rangées dans SON dossier
  // du bucket `documents` (même stockage et mêmes droits que le dépôt de facture), avec une
  // barre de progression. Jusqu'à 6 Mo : URL d'envoi signée + XHR (la librairie ne donne pas
  // l'avancement). Au-delà : envoi par morceaux de 6 Mo (protocole TUS de Supabase,
  // src/lib/envoiResumable.ts) qui reprend là où il s'est arrêté quand le réseau coupe. Après
  // les nouveaux essais automatiques, l'envoi passe en pause : « Reprendre », ou tout seul (retour
  // du réseau, retour dans l'app, ou nouvel essai toutes les 25 s). La limite reste celle du
  // bucket (25 Mo, src/lib/depotFichier.ts). Un seul envoi à la fois : un second lot
  // remplacerait le premier, dont le fichier arriverait sans fiche ni message à l'agence.
  const contentFileRef = useRef<HTMLInputElement>(null);
  const contentFor = useRef<CibleEnvoi | null>(null);
  // Envoi interrompu par la fermeture de l'app (src/lib/envoiInterrompu.ts) : carte « Envoi
  // interrompu », et la reprise choisie (le fichier se choisit à nouveau).
  const ongletEnvoi = useRef(`o${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
  const [interrompu, setInterrompu] = useState<EnvoiInterrompu | null>(null);
  const repriseDe = useRef<EnvoiInterrompu | null>(null);
  const [contentUp, setContentUp] = useState<{ brand: string; pct: number; done: boolean; etat?: EtatEnvoi } | null>(null);
  const contentJob = useRef<EnvoiContenu | null>(null);
  /** Un envoi est déjà en cours ou en pause : on le dit, et rien d'autre ne part. */
  const envoiOccupe = () => {
    const job = contentJob.current;
    if (!job) return false;
    haptic("erreur");
    toast(job.enCours && !job.discret ? t("Un envoi est déjà en cours. Attends qu'il finisse.") : t("Un envoi est en pause. Reprends-le ou annule-le d'abord."), { variant: "error" });
    return true;
  };
  const pickContent = (m: Mission) => {
    if (envoiOccupe()) return;
    contentFor.current = { brand: m.brand, collabId: m.collab?.id ?? null };
    repriseDe.current = null;
    contentFileRef.current?.click(); // dans le clic (sinon le téléphone bloque le sélecteur)
  };
  const jetonSession = async () => (await supabase.auth.getSession()).data.session?.access_token ?? null;
  /** Un fichier : par morceaux au-delà de 6 Mo, sinon en une fois. Rend le motif d'un échec. */
  const envoyerUnContenu = async (job: EnvoiContenu, file: File, path: string, onOctets: (n: number) => void, onReessai: () => void): Promise<{ ok: true } | { ok: false; raison: EchecStockage }> => {
    const contentType = typeFichier(file);
    if (utiliserResumable(file.size)) {
      const endpoint = endpointResumable(SUPABASE_URL);
      const urlAvant = job.tusUrl;
      // Gardé sur l'appareil dès que l'envoi existe sur le serveur, avec un signe de vie toutes
      // les 5 s (un autre onglet ouvert ne le croit pas interrompu). Jamais après une annulation.
      let battu = 0;
      const actif = () => contentJob.current === job;
      const r = await envoyerParMorceaux({
        taille: file.size,
        metadonnees: metadonneesTus({ bucketName: "documents", objectName: path, contentType, cacheControl: "3600" }),
        endpoint,
        transport: transportXhr({ endpoint, fichier: file, jeton: jetonSession }),
        url: job.tusUrl,
        onAvance: (n) => {
          onOctets(n);
          const now = Date.now();
          if (job.garde && actif() && now - battu >= BATTEMENT_MS) {
            battu = now;
            job.garde = { ...job.garde, vu: now };
            garderEnvoi(job.garde);
          }
        },
        onReessai,
        onUrl: (url) => {
          if (!actif()) return;
          const now = Date.now();
          job.garde = {
            v: 1, uid: job.uid, marque: job.m.brand, collab: job.m.collabId,
            nom: file.name, taille: file.size, modifie: file.lastModified,
            chemin: path, url, debut: now, vu: now, onglet: ongletEnvoi.current,
          };
          garderEnvoi(job.garde);
        },
      });
      if (r.ok) return { ok: true };
      job.tusUrl = r.url;
      // Même envoi qu'avant : ce qui était confirmé le reste, même si le serveur n'a pas répondu cette fois.
      job.confirme = r.url && r.url === urlAvant ? Math.max(job.confirme, r.envoye) : r.envoye;
      const raison = raisonEchecEnvoi(r.status, r.corps);
      // Envoi par morceaux refusé avant d'avoir commencé (version du stockage, réglage) : filet,
      // l'envoi en une fois comme avant. Jamais pour un fichier trop gros ou d'un type refusé.
      const filet = r.creation && raison !== "trop-gros" && raison !== "type" && navigator.onLine !== false;
      if (!filet) return { ok: false, raison };
    }
    const signed = await supabase.storage.from("documents").createSignedUploadUrl(path);
    if (!signed.data?.signedUrl) {
      // Reprise d'un fichier déjà tenté : « déjà présent » veut dire que le premier envoi avait fini.
      if (job.repris && estDoublonErreur(signed.error)) return { ok: true };
      return { ok: false, raison: raisonEchecStockage(signed.error) };
    }
    const res = await envoyerSigneXhr(signed.data.signedUrl, file, contentType, (f) => onOctets(f * file.size));
    if (res.ok || (job.repris && estDoublon(res.status, res.body))) return { ok: true };
    job.confirme = 0; // l'envoi en une fois repart du début
    return { ok: false, raison: raisonEchecEnvoi(res.status, res.body) };
  };
  /** `auto` : nouvel essai lancé tout seul depuis la pause (minuteur, réseau ou retour dans l'app). */
  const runContentJob = async (job: EnvoiContenu, auto = false) => {
    if (job.enCours) return;
    job.enCours = true;
    job.discret = auto;
    const { m } = job;
    const depart = { i: job.i, octets: job.confirme };
    // Rien n'est affiché pour un envoi annulé (un morceau encore en route finit sans bruit).
    // Essai automatique : la carte reste en pause jusqu'aux premiers octets nouveaux.
    const montrer = (octets: number, etat: EtatEnvoi = "envoi") => {
      if (job.discret && etat === "envoi") {
        if (job.i === depart.i && octets <= depart.octets) etat = "pause";
        else job.discret = false;
      }
      if (contentJob.current === job) setContentUp({ brand: m.brand, pct: Math.min(1, (job.sent + octets) / job.total), done: false, etat });
    };
    // Les fiches déjà créées : montrées, et l'agence prévenue (une notification pour le lot).
    const annoncer = () => {
      if (!job.added.length) return;
      const added = job.added;
      job.added = [];
      setDocs((prev) => [...added, ...prev]);
      pingAgency("contenu", `${t("Contenu envoyé")} · ${m.brand}`, added[0]?.id);
    };
    const arreter = () => {
      contentJob.current = null;
      setContentUp(null);
      oublierGarde(job);
    };
    try {
      montrer(job.confirme); // reprise : la barre repart de ce qui est déjà arrivé
      for (; job.i < job.files.length; job.i++) {
        const file = job.files[job.i];
        const path = job.paths[job.i];
        // Nouvel essai automatique : même barre, le titre dit « nouvel essai » (sauf pendant un
        // essai discret depuis la pause : la carte reste en pause).
        const reprise = () => {
          if (job.discret) return;
          setContentUp((c) => (contentJob.current === job && c && !c.done ? { ...c, etat: "reprise" } : c));
        };
        const res = await envoyerUnContenu(job, file, path, (n) => montrer(n), reprise);
        if (contentJob.current !== job) {
          // Annulé pendant l'envoi : rien ne se perd en silence. Les fiches déjà créées sont
          // montrées et annoncées à l'agence ; le fichier arrivé sans fiche est retiré.
          if (res.ok) await supabase.storage.from("documents").remove([path]).catch(() => {});
          annoncer();
          return;
        }
        if (!res.ok) {
          annoncer();
          if (res.raison === "reseau") {
            // Réseau coupé après les nouveaux essais : pause, on reprendra ce fichier où il en est.
            // Une seule vibration par coupure (pas à chaque essai automatique raté).
            if (!job.repris) haptic("erreur");
            job.repris = true;
            job.discret = false;
            montrer(job.confirme, "pause");
            return;
          }
          arreter();
          toastEchecDepot(res.raison, file);
          return;
        }
        job.tusUrl = null;
        job.confirme = 0;
        job.repris = false;
        oublierGarde(job); // ce fichier est arrivé : plus rien à reprendre
        job.sent += file.size;
        const created = await insertCreatorDoc({
          creator: name,
          name: `${t("Contenu")} ${m.brand} · ${fmtDay(new Date(), locale)}${job.files.length > 1 ? ` (${job.i + 1})` : ""}`,
          type: "contenu",
          size: `${Math.max(1, Math.round(file.size / 1024))} Ko`,
          path,
          sort_order: 0,
        }, m.collabId ?? undefined);
        if (!created) {
          await supabase.storage.from("documents").remove([path]).catch(() => {});
          annoncer();
          arreter();
          toast(t("Envoi interrompu. Réessaie dans un instant."), { variant: "error" });
          return;
        }
        job.added.push(created as unknown as Doc);
        montrer(0);
      }
      contentJob.current = null;
      annoncer();
      haptic("succes");
      setContentUp({ brand: m.brand, pct: 1, done: true });
      window.setTimeout(() => setContentUp((c) => (c?.done ? null : c)), 2200);
    } finally {
      job.enCours = false;
    }
  };
  const resumeContent = () => {
    const job = contentJob.current;
    if (!job) return;
    if (!job.enCours) {
      void runContentJob(job);
      return;
    }
    // Un essai automatique tourne déjà en silence : on l'affiche, sans en lancer un second.
    if (job.discret) {
      job.discret = false;
      setContentUp((c) => (c && !c.done ? { ...c, etat: "envoi" } : c));
    }
  };
  const cancelContent = () => {
    const job = contentJob.current;
    contentJob.current = null;
    setContentUp(null);
    if (job) oublierGarde(job);
  };
  /** Plus rien à reprendre pour cet envoi (réussi, annulé ou refusé) : effacé de l'appareil. */
  function oublierGarde(job: EnvoiContenu) {
    if (!job.garde) return;
    job.garde = null;
    // Seulement si c'est encore le nôtre (un autre onglet a pu en garder un depuis).
    if (lireGarde()?.onglet === ongletEnvoi.current) oublierEnvoi();
  }
  // App rouverte : un envoi interrompu par la fermeture de l'app ? (src/lib/envoiInterrompu.ts)
  // Revu au retour dans l'app ; un envoi encore vivant dans un autre onglet est attendu.
  useEffect(() => {
    if (preview) return;
    let alive = true;
    let minuteur: number | undefined;
    const verifier = async () => {
      window.clearTimeout(minuteur);
      const { data } = await supabase.auth.getSession();
      if (!alive) return;
      const rec = lireGarde();
      const d = decisionReprise(rec, { uid: data.session?.user.id, maintenant: Date.now(), onglet: ongletEnvoi.current, endpoint: endpointResumable(SUPABASE_URL) });
      if (d.action === "effacer") oublierEnvoi();
      if (d.action === "attendre") minuteur = window.setTimeout(() => void verifier(), d.ms);
      setInterrompu(d.action === "montrer" ? rec : null);
    };
    void verifier();
    const auPremierPlan = () => {
      if (document.visibilityState === "visible") void verifier();
    };
    document.addEventListener("visibilitychange", auPremierPlan);
    return () => {
      alive = false;
      window.clearTimeout(minuteur);
      document.removeEventListener("visibilitychange", auPremierPlan);
    };
  }, [preview]);
  /** « Reprendre » : le navigateur a oublié le fichier, le créateur le choisit à nouveau. */
  const reprendreInterrompu = () => {
    const rec = interrompu;
    if (!rec || envoiOccupe()) return;
    repriseDe.current = rec;
    contentFor.current = { brand: rec.marque, collabId: rec.collab };
    contentFileRef.current?.click(); // dans le clic (sinon le téléphone bloque le sélecteur)
  };
  const abandonnerInterrompu = () => {
    repriseDe.current = null;
    setInterrompu(null);
    oublierEnvoi();
  };
  // En pause, l'envoi reprend tout seul : retour du réseau (« online »), retour dans l'app, et
  // nouvel essai toutes les 25 s, car sur iPhone le navigateur se croit presque toujours en
  // ligne et « online » ne vient jamais (src/lib/envoiResumable.ts, RELANCE_PAUSE_MS).
  const enPause = contentUp?.etat === "pause";
  useEffect(() => {
    if (!enPause) return;
    const reprendre = () => {
      const job = contentJob.current;
      if (job && peutRelancerSeul({ enCours: job.enCours, enLigne: navigator.onLine })) void runContentJob(job, true);
    };
    const auPremierPlan = () => {
      if (document.visibilityState === "visible") reprendre();
    };
    const minuteur = window.setInterval(reprendre, RELANCE_PAUSE_MS);
    window.addEventListener("online", reprendre);
    window.addEventListener("focus", reprendre);
    document.addEventListener("visibilitychange", auPremierPlan);
    return () => {
      window.clearInterval(minuteur);
      window.removeEventListener("online", reprendre);
      window.removeEventListener("focus", reprendre);
      document.removeEventListener("visibilitychange", auPremierPlan);
    };
    // runContentJob lit l'envoi dans contentJob (ref) : pas besoin de le suivre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enPause]);
  const sendContentFiles = async (list: FileList | null) => {
    const m = contentFor.current;
    const files = [...(list ?? [])];
    if (!m || !files.length) return;
    // Limite du bucket documents (25 Mo par fichier) : refusé AVANT l'envoi, avec la taille et une solution.
    const lourds = tropLourds(files, DOCUMENTS_MAX_OCTETS);
    if (lourds) {
      const msg = messageTropLourd(lourds.plusLourd, DOCUMENTS_MAX_OCTETS, locale, lourds.nombre);
      toast(t(msg.key, msg.vars), { variant: "error", duration: 8000 });
      return;
    }
    const refuse = files.find((f) => !extensionDepot(f));
    if (refuse) {
      toast(t("«\u00A0{file}\u00A0» : type de fichier non accepté (PDF, photo, vidéo, son, Office, texte, CSV ou zip)", { file: refuse.name }), { variant: "error" });
      return;
    }
    const { data: u } = await supabase.auth.getUser();
    const uid = u?.user?.id;
    if (!uid) {
      toast(t("Session expirée. Reconnecte-toi."), { variant: "error" });
      return;
    }
    // Un autre lot parti entre-temps : on ne le remplace jamais (son fichier serait perdu).
    if (envoiOccupe()) return;
    // Reprise d'un envoi interrompu : le même fichier (nom, taille, date) repart de là où il
    // s'était arrêté (son adresse et son chemin) ; sinon tout part du début.
    const rec = repriseDe.current;
    repriseDe.current = null;
    let ordre = files;
    let reprise: EnvoiInterrompu | null = null;
    if (rec) {
      const p = placerReprise(files, rec);
      if (p.repris && rec.uid === uid) {
        ordre = p.files;
        reprise = rec;
      } else {
        oublierEnvoi();
        toast(t("Ce n'est pas le même fichier : l'envoi repart du début."));
      }
      setInterrompu(null);
    }
    const stamp = Date.now();
    const job: EnvoiContenu = {
      m,
      uid,
      files: ordre,
      paths: ordre.map((f, i) => (i === 0 && reprise ? reprise.chemin : `creator-uploads/${uid}/contenu-${stamp}-${i}.${extensionDepot(f) ?? "bin"}`)),
      i: 0,
      sent: 0,
      total: ordre.reduce((n, f) => n + f.size, 0) || 1,
      added: [],
      tusUrl: reprise?.url ?? null,
      confirme: 0,
      // « Déjà présent » veut alors dire que l'envoi d'avant avait fini.
      repris: !!reprise,
      enCours: false,
      discret: false,
      garde: reprise ? { ...reprise, onglet: ongletEnvoi.current, vu: Date.now() } : null,
    };
    if (job.garde) garderEnvoi(job.garde);
    contentJob.current = job;
    await runContentJob(job);
  };

  // ── Envoi des CAPTURES DE STATS par le créateur (pour son media kit).
  // Même mécanisme cloisonné que le dépôt de facture : upload dans
  // `creator-uploads/<auth.uid()>/…` → ligne `documents` (type « stats ») + notif agence.
  const statsFileRef = useRef<HTMLInputElement>(null);
  const [statsUploading, setStatsUploading] = useState(false);
  const [statsModalOpen, setStatsModalOpen] = useState(false);
  // Connexion Instagram : ses stats arrivent toutes seules (plus de captures pour Instagram).
  const [igBusy, setIgBusy] = useState(false);
  // Les messages sont lus au montage, puis affichés une fois la fiche chargée (pour
  // être dans la langue de l'espace).
  const returnMsgs = useRef<string[]>([]);
  // Échec au retour d'Instagram (raison lue dans l'adresse) : bandeau « Réessayer » en haut.
  const [igRetour, setIgRetour] = useState<Raison | null>(null);
  const [igBandeauFerme, setIgBandeauFerme] = useState(false);
  useEffect(() => {
    const msgs = returnMsgs.current;
    const back = consumeIgReturn();
    if (back?.statut === "connected") msgs.push("Instagram connecté ✓ Tes stats arrivent toutes seules");
    else if (back?.statut === "error") setIgRetour(back.raison);
    const tBack = consumeTtReturn();
    if (tBack === "connected") msgs.push("TikTok connecté ✓ Tes stats arrivent toutes seules");
    else if (tBack === "error") msgs.push("Connexion TikTok annulée");
    const yBack = consumeYtReturn();
    if (yBack) msgs.push(yBack);
  }, []);
  useEffect(() => {
    if (!creatorReady || returnMsgs.current.length === 0) return;
    const msgs = returnMsgs.current;
    returnMsgs.current = [];
    for (const m of msgs) toast(t(m));
  }, [creatorReady, t]);
  // Connexion TikTok : abonnés, j'aime et vues de chaque vidéo, tout seuls.
  const [ttBusy, setTtBusy] = useState(false);
  const connectTt = async () => {
    setTtBusy(true);
    const err = await ttConnect();
    setTtBusy(false);
    if (err) toast(t(err));
  };
  const disconnectTt = async () => {
    setTtBusy(true);
    const ok = await ttDisconnect();
    setTtBusy(false);
    if (ok) setCreator((c) => (c ? { ...c, tt: { ...(c.tt ?? {}), link: null } } : c));
    toast(ok ? t("TikTok déconnecté") : t("Erreur, réessaie"));
  };
  // Connexion YouTube : stats YouTube Studio (vues, heures, audience), toutes seules.
  const [ytBusy, setYtBusy] = useState(false);
  const connectYt = async () => {
    setYtBusy(true);
    const err = await ytConnect();
    setYtBusy(false);
    if (err) toast(t(err));
  };
  const disconnectYt = async () => {
    setYtBusy(true);
    const ok = await ytDisconnect();
    setYtBusy(false);
    if (ok) setCreator((c) => (c ? { ...c, yt: null } : c)); // ses données YouTube sont effacées côté serveur
    toast(ok ? t("YouTube déconnecté, tes données YouTube sont effacées") : t("Erreur, réessaie"));
  };
  const connectIg = async () => {
    setIgBusy(true);
    const err = await igConnect();
    setIgBusy(false);
    if (err) toast(t(err));
  };
  const disconnectIg = async () => {
    setIgBusy(true);
    const ok = await igDisconnect();
    setIgBusy(false);
    if (ok) setCreator((c) => (c ? { ...c, ig: { ...(c.ig ?? {}), link: null, insights: null } } : c));
    toast(ok ? t("Instagram déconnecté") : t("Erreur, réessaie"));
  };
  // État de sa connexion Instagram, lu dans la base (table ig_connexions) : juste même
  // si elle est revenue d'Instagram sur un autre navigateur que celui de départ.
  const igEssais = useIgConnexions(preview ? null : creator?.id);
  const igDernier = igEssais?.[0] ?? null;
  const igEtat = etatConnexion({ link: creator?.ig?.link ?? null, jetonInvalide: creator?.ig?.insightsWhy === "jeton", dernier: igDernier });
  // Dernier échec à montrer : celui du retour, sinon un échec de moins de 3 jours (pas l'agence qui règle).
  const igEchecRecent: Raison | null =
    igRetour ?? (igEtat.etat === "echec" && igDernier && Date.now() - Date.parse(igDernier.at) < 3 * 86400000 ? (MESSAGES_RAISON[igDernier.raison as Raison] ? (igDernier.raison as Raison) : "agence") : null);
  // Carte « Connecte ton Instagram » (haut de l'Accueil) : jamais connecté, bandeau des échecs
  // prioritaire, « Plus tard » = 7 jours sur cet appareil (règles dans src/lib/igIncitation.ts).
  const [igPlusTard, setIgPlusTard] = useState<number | null>(() => lirePlusTard(lsGet(CLE_PLUS_TARD_IG)));
  const igIncitation = montrerIncitationIg({
    active: FEATURES.connect.instagram,
    apercu: !!preview,
    ficheChargee: creatorReady && !!creator,
    link: creator?.ig?.link ?? null,
    essais: igEssais,
    echecRecent: igEchecRecent != null,
    plusTardJusqua: igPlusTard,
  });
  const igPlusTardClic = () => {
    const fin = finPlusTard();
    lsSet(CLE_PLUS_TARD_IG, String(fin));
    setIgPlusTard(fin);
  };
  // Carte « Installe l'app » puis « Active les notifications » (haut de l'Accueil), tant que
  // les notifications ne sont pas actives sur CET appareil (règles dans src/lib/notifIncitation.ts).
  // « Plus tard » = 3 jours sur cet appareil. Une seule carte à la fois en haut de l'Accueil :
  // elle passe avant la carte Instagram (règle des 3 questions visibles sans défiler).
  const push = usePush();
  // Relu à chaque retour sur l'Accueil : activées (ou coupées) entre-temps dans Paramètres.
  const refreshPush = push.refresh;
  useEffect(() => {
    if (tab === "accueil" && !preview) void refreshPush();
  }, [tab, preview, refreshPush]);
  const [notifPlusTard, setNotifPlusTard] = useState<number | null>(() => lirePlusTardNotif(lsGet(CLE_PLUS_TARD_NOTIF)));
  const notifEtape = etapeNotif({ etat: push.ready ? push.state : null, apercu: !!preview, plusTardJusqua: notifPlusTard, coupeesExpres: lsGet(CLE_NOTIF_COUPEES) === "1" });
  const notifPlusTardClic = () => {
    const fin = finPlusTardNotif();
    lsSet(CLE_PLUS_TARD_NOTIF, String(fin));
    setNotifPlusTard(fin);
  };
  const activerNotifs = async () => {
    haptic("succes"); // dans le geste (iPhone), avant le premier await
    const ok = await push.enable();
    if (ok) {
      toast(t("Notifications activées ✓"));
      return;
    }
    const perm = typeof Notification !== "undefined" ? Notification.permission : "default";
    if (perm === "denied") toast(t("Notifications bloquées. Autorise-les dans les réglages de ton téléphone."));
    else if (perm === "granted") toast(t("Activation échouée, réessaie"));
  };
  const sendStatsFiles = async (files: FileList | null) => {
    const list = Array.from(files ?? []).slice(0, 6); // 6 captures max
    if (list.length === 0) return;
    setStatsUploading(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const uid = u?.user?.id;
      if (!uid) {
        toast(t("Session expirée. Reconnecte-toi."));
        return;
      }
      let ok = 0;
      let premier: string | undefined; // id du premier document : le push y mène (Documents)
      for (const file of list) {
        if (file.size > 15 * 1024 * 1024) {
          toast(t("«\u00A0{file}\u00A0» trop lourd (max 15 Mo)", { file: file.name }));
          continue;
        }
        const ext = extensionDepot(file);
        if (!ext) {
          toast(t("«\u00A0{file}\u00A0» : type de fichier non accepté (PDF, photo, vidéo, son, Office, texte, CSV ou zip)", { file: file.name }));
          continue;
        }
        const path = `creator-uploads/${uid}/stats-${Date.now()}-${ok}.${ext}`;
        const up = await supabase.storage.from("documents").upload(path, file, { contentType: file.type || undefined, upsert: false });
        if (up.error) {
          toastEchecDepot(raisonEchecStockage(up.error), file);
          continue;
        }
        const created = await dbInsert("documents", {
          creator: name,
          name: `Stats · ${titleCase(name)} · ${fmtDay(new Date())}`,
          type: "stats",
          size: `${Math.max(1, Math.round(file.size / 1024))} Ko`,
          path,
          sort_order: 0,
        });
        if (!created) {
          await supabase.storage.from("documents").remove([path]).catch(() => {});
          continue;
        }
        setDocs((prev) => [created as unknown as Doc, ...prev]);
        premier ??= created.id;
        ok += 1;
      }
      if (ok > 0) {
        pingAgency("stats", `${ok} capture${ok > 1 ? "s" : ""} de stats · ${titleCase(name)}`, premier);
        toast(plural(ok, "{n} capture envoyée à ton agence ✓", "{n} captures envoyées à ton agence ✓"));
        setStatsModalOpen(false);
      }
    } finally {
      setStatsUploading(false);
      if (statsFileRef.current) statsFileRef.current.value = "";
    }
  };

  /** Ouvre un document : lien externe (Drive/Canva…) tel quel, sinon URL signée du bucket. */
  const openDocFile = async (doc: Doc) => {
    const path = doc.path;
    if (!path) return;
    if (/^https?:\/\//i.test(path)) {
      openExternal(path);
      return;
    }
    // Onglet ouvert dans le clic, avant l'await (sinon bloqué sur iPhone).
    const ok = await openLater(async () => {
      const { data, error } = await supabase.storage.from("documents").createSignedUrl(path, 3600);
      return error || !data?.signedUrl ? null : data.signedUrl;
    });
    if (!ok) toast(t("Lien indisponible, réessaie"));
  };
  const resetGiftForm = () => {
    setGiOpen(false);
    setGiBrand("");
    setGiProduct("");
    setGiValue("");
    setGiContactName("");
    setGiContactEmail("");
    setGiReceivedOn("");
  };

  const addTodo = async () => {
    if (!tdText.trim()) {
      toast(t("Écris ta tâche"));
      return;
    }
    const row = {
      text: tdText.trim(),
      descr: tdDesc.trim(),
      tag: "PERSO",
      due: tdDue.trim() || "—",
      creator: name,
      priority: tdPrio,
      source: src,
      // Ajoutée par l'agence DEPUIS l'espace du créateur : c'est pour lui, donc visible et
      // demandée (« Pour toi ») ; `pour_createur` n'est envoyé que si la colonne existe.
      ...(preview ? { visible_createur: true, ...(pourCreateurOn.current ? { pour_createur: true } : {}) } : {}),
      done: false,
      sort_order: nextOrder(todos),
    };
    const created = await dbInsert("todos", row);
    if (!created) {
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
      return;
    }
    setTodos([created as unknown as Todo, ...todos]);
    if (preview) notifyCreator("task", name, row.text);
    else notifyAgency("tache", name, row.text); // push immédiat côté agence
    toast(t("Tâche ajoutée ✓"));
    setTdOpen(false);
    setTdText("");
    setTdDesc("");
    setTdDue("");
    setTdPrio("moyenne");
  };

  const addIdea = async () => {
    if (!idText.trim()) {
      toast(t("Écris ton idée"));
      return;
    }
    const row = { text: idText.trim(), creator: name, status: "À faire", source: src, sort_order: nextOrder(ideas) };
    const created = await dbInsert("ideas", row);
    if (!created) {
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
      return;
    }
    setIdeas([created as unknown as Idea, ...ideas]);
    if (preview) notifyCreator("idea", name, row.text);
    else notifyAgency("idee", name, row.text); // push immédiat côté agence
    toast(t("Idée ajoutée ✓"));
    setIdOpen(false);
    setIdText("");
  };

  const setIdeaStatus = async (x: Idea, status: string) => {
    const prev = x.status;
    setIdeas((list) => list.map((y) => (y.id === x.id ? { ...y, status } : y)));
    if (!(await dbUpdate("ideas", x.id, { status }))) {
      setIdeas((list) => list.map((y) => (y.id === x.id ? { ...y, status: prev } : y)));
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
    }
  };

  const saveIdeaSubtasks = async (id: string, subtasks: Subtask[]) => {
    const prev = ideas.find((y) => y.id === id)?.subtasks ?? null;
    setIdeas((list) => list.map((y) => (y.id === id ? { ...y, subtasks } : y)));
    if (!(await dbUpdate("ideas", id, { subtasks }))) {
      // Retour arrière seulement si rien n'a changé depuis (pas d'écrasement d'un clic plus récent).
      setIdeas((list) => list.map((y) => (y.id === id && y.subtasks === subtasks ? { ...y, subtasks: prev } : y)));
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
    } else if (!preview && subtasks.length > (prev?.length ?? 0)) {
      // Une sous-tâche ajoutée (pas une coche) : l'agence est prévenue.
      notifyAgencyChange("idea", name, "subtask", ideas.find((y) => y.id === id)?.text ?? "", id);
    }
  };

  const saveIdeaEdit = async (id: string) => {
    const txt = ideaEditText.trim();
    if (!txt) {
      toast(t("L'idée ne peut pas être vide"));
      return;
    }
    const prev = ideas.find((x) => x.id === id)?.text ?? txt;
    setIdeas((list) => list.map((x) => (x.id === id ? { ...x, text: txt } : x)));
    setIdeaEditId(null);
    if (!(await dbUpdate("ideas", id, { text: txt }))) {
      setIdeas((list) => list.map((x) => (x.id === id ? { ...x, text: prev } : x)));
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
    } else {
      toast(t("Idée modifiée ✓"));
      if (!preview && txt !== prev) notifyAgencyChange("idea", name, "text", txt, id);
    }
  };

  /** Carte d'une idée (mode lecture ou édition) — partagée par les vues Liste et Colonnes. */
  const ideaCard = (x: Idea) =>
    ideaEditId === x.id ? (
      <div key={x.id} className="flex flex-col gap-2 rounded-[22px] bg-surface p-4">
        <span className="text-[11px] font-medium text-muted-foreground">{t("Modifier l'idée")}</span>
        <textarea
          value={ideaEditText}
          onChange={(e) => setIdeaEditText(e.target.value)}
          rows={3}
          autoFocus
          placeholder={t("Ton idée de contenu…")}
          className="w-full resize-y rounded-md border border-border bg-panel px-3 py-2 text-sm leading-relaxed outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
        />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => saveIdeaEdit(x.id)}
            className="flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            <Check className="h-3.5 w-3.5" /> {t("Enregistrer")}
          </button>
          <button
            type="button"
            onClick={() => setIdeaEditId(null)}
            className="grid h-8 w-8 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
            title={t("Annuler")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    ) : (
      <SwipeRow key={x.id} className="rounded-[22px]" actions={[{ key: "delete", label: t("Supprimer"), icon: Trash2, tone: "red", onClick: () => removeUndoable(setIdeas, ideas, x, "ideas", t("Idée supprimée")) }]}>
        <div
          // Un toucher sur l'idée efface son repère « nouveau ».
          onClickCapture={() => activity.keys.has(`idea:${x.id}`) && void markActivityRead("idea", x.id)}
          className="relative overflow-hidden rounded-[22px] bg-surface p-4 pl-5"
        >
          <div className="min-w-0 flex-1 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground">
            {activity.keys.has(`idea:${x.id}`) && <NewDot label={t("Du nouveau de ton agence")} className="mr-1.5 align-middle" />}
            {x.text}
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="w-[150px] max-w-[60%]">
              <StatusSelect value={x.status ?? "À faire"} options={opts.idea} onChange={(s) => setIdeaStatus(x, s)} />
            </div>
            <ActionMenu
              items={[
                ...(!(x.subtasks ?? []).length && !ideaSubsOpen.has(x.id)
                  ? [{ key: "subs", label: t("Découper"), icon: ListChecks, onClick: () => setIdeaSubsOpen((s) => new Set(s).add(x.id)) }]
                  : []),
                {
                  key: "edit",
                  label: t("Modifier"),
                  icon: Pencil,
                  onClick: () => {
                    setIdeaEditId(x.id);
                    setIdeaEditText(x.text);
                  },
                },
                {
                  key: "delete",
                  label: t("Supprimer"),
                  icon: Trash2,
                  danger: true,
                  onClick: () => removeUndoable(setIdeas, ideas, x, "ideas", t("Idée supprimée")),
                },
              ]}
            />
          </div>
          {/* Sous-tâches : seulement si l'idée en a, ou si on vient de choisir « Découper » */}
          {((x.subtasks ?? []).length > 0 || ideaSubsOpen.has(x.id)) && (
            <SubtaskChecklist className="mt-3" value={x.subtasks ?? []} onChange={(next) => saveIdeaSubtasks(x.id, next)} />
          )}
        </div>
      </SwipeRow>
    );

  const addContact = async () => {
    if (!ctBrand.trim() && !ctPerson.trim()) {
      toast(t("Renseigne au moins la marque ou le nom"));
      return;
    }
    const row = {
      brand: ctBrand.trim() || ctPerson.trim(),
      person: ctPerson.trim() || "—",
      role: ctRole.trim() || null,
      email: ctEmail.trim() || null,
      phone: ctPhone.trim() || null,
      tag: "Perso",
      tone: "cyan",
      creator: name, // RLS : le créateur ne peut insérer QUE pour lui-même
      sort_order: nextOrder(contacts),
    };
    const created = await dbInsert("contacts", row);
    if (!created) {
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
      return;
    }
    setContacts([created as unknown as Contact, ...contacts]);
    pingAgency("contact", row.brand); // push immédiat côté agence
    toast(t("Contact ajouté ✓"));
    setCtOpen(false);
    setCtBrand("");
    setCtPerson("");
    setCtRole("");
    setCtEmail("");
    setCtPhone("");
  };

  const startEditContact = (c: Contact) => {
    setCtEditId(c.id);
    setCeBrand(c.brand ?? "");
    setCePerson(c.person && c.person !== "—" ? c.person : "");
    setCeRole(c.role ?? "");
    setCeEmail(c.email ?? "");
    setCePhone(c.phone ?? "");
  };
  const saveContactEdit = async () => {
    if (!ctEditId) return;
    if (!ceBrand.trim() && !cePerson.trim()) {
      toast(t("Renseigne au moins la marque ou le nom"));
      return;
    }
    const patch = {
      brand: ceBrand.trim() || cePerson.trim(),
      person: cePerson.trim() || "—",
      role: ceRole.trim() || null,
      email: ceEmail.trim() || null,
      phone: cePhone.trim() || null,
    };
    const id = ctEditId;
    const prev = contacts.find((x) => x.id === id);
    setContacts((list) => list.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    setCtEditId(null);
    if (!(await dbUpdate("contacts", id, patch))) {
      if (prev) setContacts((list) => list.map((x) => (x.id === id ? prev : x)));
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
    } else toast(t("Contact modifié ✓"));
  };

  const startEdit = () => {
    if (!creator) return;
    setForm({
      ville: creator.ville ?? "",
      phone: creator.phone ?? "",
      email: creator.email ?? "",
      email_pro: creator.email_pro ?? "",
      instagram: creator.instagram ?? "",
      tiktok: creator.tiktok ?? "",
      address: creator.address ?? "",
      siren: creator.siren ?? "",
      birth: toISODate(creator.birth),
      followers: creator.followers ?? "",
      er: creator.er ?? "",
      ca: creator.ca ?? "",
      reach: creator.reach ?? "",
    });
    setEditing(true);
  };

  const saveInfos = async () => {
    if (!creator) return;
    // Seuls les champs vraiment changés partent (lib/creatorInfos) : la base prévient l'agence
    // en citant les champs modifiés (vague 1, SQL 2026-11-27), sans push. Une date de naissance
    // ancienne en texte libre illisible reste telle quelle. ca/commission/status/exclu NON
    // envoyés : colonnes agence (CA calculé depuis les factures), verrouillées aussi côté base
    // par le trigger creators_guard.
    const patch: Partial<Creator> = infosPatch(creator, form);
    if (Object.keys(patch).length > 0 && !(await dbUpdate("creators", creator.id, patch))) {
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
      return;
    }
    setCreator({ ...creator, ...patch });
    setEditing(false);
    toast(t("Infos enregistrées ✓"));
  };

  const setField = (k: keyof Creator, v: string) => setForm((f) => ({ ...f, [k]: v }));

  // « Il te reste N à faire », carte To-do et « Mes tâches » de l'accueil : seulement les
  // tâches « Pour toi » (pas celles dont l'agence s'occupe).
  const openTodos = todos.filter((t) => !t.done && pourToi(t));
  // Pastilles : objets encore ouverts, suivis ici parce que les repères sont calculés plus
  // haut, avant ces listes. Rien ne change (pas de nouveau rendu) tant qu'aucun ne s'ouvre ni
  // ne se ferme.
  useLayoutEffect(() => {
    const next: OpenObjects = {
      todo: new Set(todos.filter((x) => !x.done).map((x) => x.id)),
      brief: new Set(briefs.filter((b) => briefKey(b.status ?? "attente") !== "terminé").map((b) => b.id)),
      idea: new Set(ideas.map((i) => i.id)),
    };
    setOpenObjects((prev) => (sameOpenObjects(prev, next) ? prev : next));
  }, [todos, briefs, ideas]);
  // Son dossier de fichiers (« creator-uploads/<son id>/ ») : sur une tâche demandée par
  // l'agence, il ne retire que ses propres pièces jointes. Aperçu agence : tout dépôt d'un créateur.
  // Vide (aucune à retirer) tant que son id n'est pas lu, jamais les fichiers d'un autre créateur.
  const [mesFichiers, setMesFichiers] = useState(preview ? "creator-uploads/" : "");
  useEffect(() => {
    if (preview) return;
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      const id = data.session?.user.id;
      if (alive && id) setMesFichiers(`creator-uploads/${id}/`);
    });
    return () => {
      alive = false;
    };
  }, [preview]);
  // Dernière mesure d'engagement PAR plateforme → abonnés cumulés + ER par réseau.
  const platformLatest = (() => {
    const m = new Map<string, SuiviEntry>();
    for (const e of mySuivi ?? []) {
      const k = (e.platform || "").toLowerCase();
      const prev = m.get(k);
      if (!prev || frTime(prev.date) < frTime(e.date)) m.set(k, e);
    }
    return [...m.values()].sort((a, b) => (toNum(b.followers) ?? 0) - (toNum(a.followers) ?? 0));
  })();
  // Total abonnés : MÊME calcul que le Roster et les Stats (lib/rosterAudience) : dernière
  // mesure de chaque réseau, le chiffre du jour d'Instagram à la place de la mesure
  // Instagram, TikTok et YouTube du jour quand il n'y a pas de mesure. Avant, l'espace
  // créateur n'additionnait que les mesures de l'agence (630K ici, 637K dans le Roster).
  const totalFollowers = (() => {
    const k = "me";
    const hist = (mySuivi ?? []).map((e) => ({ creator: k, platform: e.platform, followers: e.followers, date: e.date }));
    const ig: Record<string, { followers?: number | null }> = creator?.ig?.followers ? { [k]: { followers: creator.ig.followers } } : {};
    const other: Record<string, LiveOther> = creator?.tt || creator?.yt ? { [k]: { tt: creator?.tt as LiveOther["tt"], yt: creator?.yt as LiveOther["yt"] } } : {};
    return cumulativeFollowers(hist, ig, other)[k] ?? 0;
  })();
  // Évolution des abonnés (mesures agence) — UNE série par PLATEFORME (IG/TikTok/…),
  // pour distinguer les réseaux ; si le créateur n'en a qu'un, ça reste une courbe.
  const followerSeries = (() => {
    const ORDER = ["instagram", "tiktok", "youtube", "x", "snapchat"];
    const byDate = new Map<number, Record<string, number>>();
    const platsSet = new Set<string>();
    for (const e of mySuivi ?? []) {
      const t = frTime(e.date);
      const f = toNum(e.followers) ?? 0;
      const pf = (e.platform || "").toLowerCase();
      if (!t || f <= 0 || !pf) continue;
      platsSet.add(pf);
      const rec = byDate.get(t) ?? {};
      rec[pf] = Math.max(rec[pf] ?? 0, f);
      byDate.set(t, rec);
    }
    const platforms = [...ORDER.filter((p) => platsSet.has(p)), ...[...platsSet].filter((p) => !ORDER.includes(p))];
    const points = [...byDate.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([t, rec]) => ({ label: new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit" }).format(new Date(t)), ...rec }));
    // Total = dernière valeur connue de chaque réseau (report), pas seulement ceux
    // relevés à la dernière date (sinon le total chute quand les dates diffèrent).
    const lastTotal = totalFollowers;
    return { points, platforms, lastTotal };
  })();

  // Un « glass chart » par réseau (IG, TikTok…) — gros chiffre + courbe par plateforme.
  const followerGlassGrid = (
    <div className={cn("grid gap-4", followerSeries.platforms.length > 1 ? "sm:grid-cols-2" : "grid-cols-1")}>
      {followerSeries.platforms.map((p) => {
        const meta = FOLLOWER_PLAT[p] ?? { label: titleCase(p), color: "var(--primary)" };
        const pts = followerSeries.points
          .map((pt) => ({ label: pt.label, value: Number((pt as Record<string, unknown>)[p] ?? 0) }))
          .filter((x) => x.value > 0);
        return (
          <Suspense key={p} fallback={<div className="h-[300px] animate-pulse rounded-2xl bg-panel/50" />}>
            <GlassStatChart title={meta.label} subtitle={t("Abonnés")} points={pts} format={(n) => fmtCompact(n)} color={meta.color} height={170} compareLabel={t("vs relevé préc.")} />
          </Suspense>
        );
      })}
    </div>
  );

  /** Tâche que le créateur vient de terminer : son repère « nouveau » n'a plus lieu d'être, et
   *  l'agence est prévenue quand c'est une tâche qu'elle lui avait demandée (push « tâche
   *  terminée », coupé par le réglage « Aussi quand il écrit sur une tâche »), une fois par
   *  tâche toutes les 10 min au plus (Fait, Rouvrir puis Fait : un seul push).
   *  Les push « tâche terminée » et « tâche supprimée » partent seulement une fois le SQL du
   *  27/11 lancé (colonne pour_createur lue) : daily-digest est redéployé avec lui, et
   *  l'ancienne version les annoncerait comme une nouvelle tâche. */
  const doneSent = useRef<Record<string, number>>({});
  const afterTodoDone = (td: Todo) => {
    if (preview) return;
    void markActivityRead("todo", td.id);
    if (!pourCreateurOn.current || td.source !== "agency" || !pourToi(td)) return;
    const next = throttlePush(doneSent.current, `a:${name}:todo:${td.id}:done`, Date.now());
    if (!next) return;
    doneSent.current = next;
    notifyAgency("tache-faite", name, td.text, td.id);
  };

  const markTodo = async (td: Todo, next: boolean): Promise<boolean> => {
    // Tâche suivie par l'agence : il la lit et y répond, il ne la coche pas (la base refuse aussi).
    if (!ctDroits(td).terminer) {
      toast(t("Ton agence s'en occupe"));
      return false;
    }
    // On écrit done ET status ensemble (comme l'agence) → l'affichage statut/kanban
    // reste cohérent des deux côtés (audit : ne pas laisser status désynchronisé).
    // writeTodoStatus : trace du « Fait » (date, auteur) comme côté agence.
    const status = next ? "Fait" : "À faire";
    if (await writeTodoStatus(td.id, status)) {
      setTodos((prev) => prev.map((x) => (x.id === td.id ? { ...x, done: next, status } : x)));
      toast(next ? t("Fait ✓") : t("À refaire"));
      if (next && !td.done) afterTodoDone(td);
      return true;
    }
    toast(t("Ça n'a pas marché. Réessaie dans un instant."));
    return false;
  };

  // Change le statut d'une tâche depuis la vue colonnes (done dérivé de « Fait »).
  // Supprimer une tâche (menu ⋯, ou glisser la ligne en mode iPhone).
  /** Retire une ligne d'une liste puis la remet à sa place (bandeau « Annuler »).
   *  `onDeleted` : appelé une fois la ligne vraiment supprimée en base (après le délai). */
  function removeUndoable<T extends { id: string }>(
    set: (fn: (prev: T[]) => T[]) => void,
    list: T[],
    row: T,
    table: string,
    label: string,
    onDeleted?: () => void,
  ) {
    const at = Math.max(0, list.findIndex((y) => y.id === row.id));
    undoable(label, {
      apply: () => set((prev) => prev.filter((y) => y.id !== row.id)),
      revert: () =>
        set((prev) => {
          if (prev.some((y) => y.id === row.id)) return prev;
          const next = [...prev];
          next.splice(Math.min(at, next.length), 0, row);
          return next;
        }),
      commit: async () => {
        const ok = await dbDelete(table, row.id);
        if (ok) onDeleted?.();
        return ok;
      },
      failText: t("Suppression impossible. Réessaie dans un instant."),
    });
  }
  const deleteTodo = async (td: Todo) => {
    // Tâche de l'agence (demandée ou suivie) : le créateur ne la supprime plus (vague 1).
    if (!ctDroits(td).supprimer) {
      toast(t("Ton agence s'en occupe"));
      return;
    }
    // Tâche partagée dont il n'est pas le premier créateur : seule l'agence (ou le premier) la retire.
    if (!preview && td.creator && td.creator !== name) {
      toast(t("Tâche partagée : demande à l'agence de la retirer"));
      return;
    }
    // Une fois supprimée pour de bon (après le délai « Annuler »), l'agence est prévenue
    // (après le SQL du 27/11, comme « tâche terminée » : voir afterTodoDone).
    removeUndoable(setTodos, todos, td, "todos", t("Tâche supprimée"), () => {
      if (!preview && pourCreateurOn.current) notifyAgency("tache-supprimee", name, td.text);
    });
  };
  const setTodoStatus = async (td: Todo, status: string) => {
    if (!ctDroits(td).terminer) {
      toast(t("Ton agence s'en occupe"));
      return;
    }
    const done = status === "Fait";
    const prev = { status: td.status ?? null, done: td.done };
    setTodos((list) => list.map((x) => (x.id === td.id ? { ...x, status, done } : x)));
    if (!(await writeTodoStatus(td.id, status))) {
      setTodos((list) => list.map((x) => (x.id === td.id ? { ...x, ...prev } : x)));
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
    } else if (done && !prev.done) afterTodoDone(td);
  };

  const cStatus = (t: Todo): string => t.status ?? (t.done ? "Fait" : "À faire");

  const startEditTodo = (t: Todo) => {
    // Titre, détails et priorité : seulement sur sa tâche, jamais sur une tâche de l'agence.
    if (!ctDroits(t).modifier) return;
    setTdEditId(t.id);
    setTeText(t.text);
    setTeDesc(t.descr ?? "");
    setTePrio(t.priority ?? "moyenne");
  };

  const saveEditTodo = async () => {
    if (!tdEditId) return;
    if (!teText.trim()) {
      toast(t("Écris ta tâche"));
      return;
    }
    const patch = { text: teText.trim(), descr: teDesc.trim(), priority: tePrio };
    if (!(await dbUpdate("todos", tdEditId, patch))) {
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
      return;
    }
    setTodos((prev) => prev.map((x) => (x.id === tdEditId ? { ...x, ...patch } : x)));
    toast(t("Tâche modifiée ✓"));
    setTdEditId(null);
  };

  // Sous-tâches + pièces jointes (même feature que la page « À faire » de l'agence).
  // Persiste un patch → base + liste + fiche ouverte.
  // Optimiste : le patch est calculé depuis la DERNIÈRE version de la tâche (ref à jour
  // sans attendre le rendu) et les écritures d'une même tâche sont sérialisées, donc
  // deux clics rapides ne s'écrasent plus. Échec = retour arrière si rien n'a bougé depuis.
  const todosRef = useRef<Todo[]>(todos);
  useEffect(() => {
    todosRef.current = todos;
  }, [todos]);
  const todoQueue = useRef<Record<string, Promise<boolean>>>({});
  const patchTodo = (id: string, build: (t: Todo) => Partial<Todo>): Promise<boolean> => {
    const cur = todosRef.current.find((x) => x.id === id);
    if (!cur) return Promise.resolve(false);
    const patch = build(cur);
    const next = { ...cur, ...patch };
    const keys = Object.keys(patch) as (keyof Todo)[];
    const back = Object.fromEntries(keys.map((k) => [k, cur[k]])) as Partial<Todo>;
    todosRef.current = todosRef.current.map((x) => (x.id === id ? next : x));
    setTodos((prev) => prev.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    setTaskView((prev) => (prev?.id === id ? { ...prev, ...patch } : prev));
    const run = async () => {
      if (await dbUpdate("todos", id, patch)) return true;
      const untouched = (x: Todo) => keys.every((k) => x[k] === next[k]);
      const revert = (x: Todo) => (x.id === id && untouched(x) ? { ...x, ...back } : x);
      todosRef.current = todosRef.current.map(revert);
      setTodos((prev) => prev.map(revert));
      setTaskView((prev) => (prev ? revert(prev) : prev));
      toast(t("Ça n'a pas marché. Réessaie dans un instant."));
      return false;
    };
    const p = (todoQueue.current[id] ?? Promise.resolve(true)).then(run, run);
    todoQueue.current[id] = p;
    return p;
  };
  const addSubtask = (todo: Todo) => {
    const t = subInput.trim();
    if (!t) return;
    setSubInput("");
    patchTodo(todo.id, (x) => ({ subtasks: [...(x.subtasks ?? []), { id: stid(), text: t, done: false }] }));
  };
  const toggleSubtask = (todo: Todo, sid: string) =>
    patchTodo(todo.id, (x) => ({ subtasks: (x.subtasks ?? []).map((s) => (s.id === sid ? { ...s, done: !s.done } : s)) }));
  const delSubtask = (todo: Todo, sid: string) =>
    patchTodo(todo.id, (x) => ({ subtasks: (x.subtasks ?? []).filter((s) => s.id !== sid) }));
  // Pièces jointes : upload cloisonné `creator-uploads/<uid>/…` (RLS), bucket documents.
  const uploadAttachments = async (todo: Todo, files: FileList | null) => {
    const list = Array.from(files ?? []);
    if (list.length === 0) return;
    setAttUploading(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const uid = u?.user?.id;
      if (!uid) { toast(t("Session expirée. Reconnecte-toi.")); return; }
      const added: Attachment[] = [];
      for (const file of list) {
        if (file.size > 15 * 1024 * 1024) { toast(t("«\u00A0{file}\u00A0» trop lourd (max 15 Mo)", { file: file.name })); continue; }
        const ext = extensionDepot(file);
        if (!ext) { toast(t("«\u00A0{file}\u00A0» : type de fichier non accepté (PDF, photo, vidéo, son, Office, texte, CSV ou zip)", { file: file.name })); continue; }
        const path = `creator-uploads/${uid}/todo-attachments/${todo.id}/${Date.now()}-${added.length}.${ext}`;
        const up = await supabase.storage.from("documents").upload(path, file, { contentType: file.type || undefined, upsert: false });
        if (up.error) { toastEchecDepot(raisonEchecStockage(up.error), file); continue; }
        added.push({ name: file.name, size: `${Math.max(1, Math.round(file.size / 1024))} Ko`, path });
      }
      if (added.length) await patchTodo(todo.id, (x) => ({ attachments: [...(x.attachments ?? []), ...added] }));
    } finally {
      setAttUploading(false);
      if (attFileRef.current) attFileRef.current.value = "";
    }
  };
  const openAttachment = async (att: Attachment) => {
    if (/^https?:\/\//i.test(att.path)) { openExternal(att.path); return; }
    // Onglet ouvert dans le clic, avant l'await (sinon bloqué sur iPhone).
    const ok = await openLater(async () => {
      const { data, error } = await supabase.storage.from("documents").createSignedUrl(att.path, 3600);
      return error || !data?.signedUrl ? null : data.signedUrl;
    });
    if (!ok) toast(t("Lien indisponible, réessaie"));
  };
  // Base d'abord, fichier ensuite : un échec ne laisse pas une pièce jointe pointant vers rien.
  const removeAttachment = async (todo: Todo, path: string) => {
    const ok = await patchTodo(todo.id, (x) => ({ attachments: (x.attachments ?? []).filter((a) => a.path !== path) }));
    if (ok) await supabase.storage.from("documents").remove([path]).catch(() => {});
  };


  // Ligne d'info copiable dans la fiche contact.
  const contactField = (label: string, val: string | null) =>
    val ? (
      <div className="flex items-center justify-between gap-3 rounded-lg bg-panel px-3 py-2.5">
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-muted-foreground">{label}</div>
          <div className="truncate text-sm text-foreground">{val}</div>
        </div>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(val);
            toast(t("{label} copié ✓", { label }));
          }}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
          title={t("Copier {label}", { label: label.toLowerCase() })}
        >
          <Copy className="h-4 w-4" />
        </button>
      </div>
    ) : null;

  // Ligne de coordonnée : label (+ icône réseau) au-dessus, valeur dessous (qui peut
  // passer à la ligne, plus de troncature). Les champs vides sont masqués (plus épuré).
  // Carte « bento » d'une coordonnée : label (+ icône réseau) + valeur + copie.
  // Champs vides masqués. `wide` = carte pleine largeur (email, adresse).
  const coordRow = (label: string, val: string | null, copyable = false, platform?: string, wide = false) => {
    if (!val || !val.trim() || val === "—") return null;
    return (
      <div className={cn("rounded-xl border border-border bg-panel/40 p-3 transition-colors hover:bg-rowhover", wide && "sm:col-span-2")}>
        <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
          {platform ? <PlatformIcon platform={platform} className="h-3.5 w-3.5 text-foreground" /> : null}
          {label}
        </div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 break-words text-[13px] font-medium text-foreground">{val}</div>
          {copyable && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(val);
                toast(t("{label} copié ✓", { label }));
              }}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-border bg-surface text-faint transition-colors hover:bg-rowhover hover:text-foreground"
              title={t("Copier {label}", { label: label.toLowerCase() })}
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  // `kind` : « date », ou le clavier du téléphone pour ce champ (src/lib/inputKeyboard.ts).
  const editInput = (label: string, k: keyof Creator, placeholder?: string, kind?: KeyboardKind | "date") => (
    <label className="flex flex-col gap-1">
      <span className="text-[12px] font-medium text-muted-foreground">{label}</span>
      <input
        type={kind === "date" ? "date" : undefined}
        {...keyboardProps(kind === "date" ? undefined : kind)}
        value={(form[k] as string) ?? ""}
        onChange={(e) => setField(k, e.target.value)}
        placeholder={placeholder}
        className="rounded-md border border-border bg-panel px-3 py-2 text-sm text-foreground outline-none transition-colors focus:border-primary"
      />
    </label>
  );

  // Titre et phrase d'aide de l'onglet, traduits à l'affichage.
  const tabLabel = (id: Tab) => {
    const x = TABS.find((y) => y.id === (isStatsTab(id) ? "evolution" : id));
    return x ? t(x.label) : "";
  };
  const tabHint = TAB_HINTS[tab];
  // Téléphone : un échange ouvert dans Mail prend toute la page (pas de grand titre « Mail »).
  const mailThreadFull = iosPhone && tab === "mails" && mailThreadOpen;

  // Réseaux connectés (Instagram, TikTok, YouTube) : mêmes blocs dans « Envoyer mes
  // stats » et dans Profil.
  const networkBlocks = (
    <div className="flex flex-col gap-3">
      {(FEATURES.connect.instagram || !!creator?.ig?.link) && (
        <NetworkConnectCard
          platform="instagram"
          name="Instagram"
          connected={!!creator?.ig?.link}
          account={creator?.ig?.link?.username ? `@${creator.ig.link.username}` : null}
          since={creator?.ig?.link?.at ?? null}
          gets={t("Tes vues, tes comptes touchés et ton audience arrivent tout seuls chaque jour, sans capture d'écran.")}
          promise={t("Lecture seule : on ne voit jamais tes messages et on ne publie rien.")}
          help={
            !creator?.ig?.link ? (
              <HelpTip title={t(TITRE_AIDE_PAGE_FB)} className="align-[-2px]">
                {t(AIDE_PAGE_FB)}
              </HelpTip>
            ) : null
          }
          notice={
            creator?.ig?.link ? (
              (igEtat.etat === "expire" || igEtat.etat === "bientot_expire") && !preview ? (
                <button type="button" onClick={() => void connectIg()} disabled={igBusy} className="text-left font-semibold underline underline-offset-2 disabled:opacity-50">
                  {igEtat.etat === "expire" ? t("Lien expiré : reconnecter") : t("Expire dans {n} j : reconnecter", { n: igEtat.joursRestants ?? 0 })}
                </button>
              ) : null
            ) : igEchecRecent ? (
              <>
                <span className="font-semibold">{t(MESSAGES_RAISON[igEchecRecent].titre)}</span> · {t(MESSAGES_RAISON[igEchecRecent].texte)}
              </>
            ) : (
              t("Il faut un compte Instagram pro ou créateur, relié à une page Facebook : tu te connectes avec Facebook, tu choisis cette page et tu acceptes.")
            )
          }
          connectLabel={igEchecRecent ? t("Réessayer") : undefined}
          busy={igBusy}
          preview={!!preview}
          disconnectWarning={t("Tes stats Instagram ne seront plus mises à jour, et tes statistiques privées sont effacées. Tu pourras le reconnecter quand tu veux.")}
          onConnect={() => void connectIg()}
          onDisconnect={() => void disconnectIg()}
        />
      )}
      {(FEATURES.connect.tiktok || !!creator?.tt?.link) && (
        <NetworkConnectCard
          platform="tiktok"
          name="TikTok"
          connected={!!creator?.tt?.link}
          account={creator?.tt?.link?.username ? `@${creator.tt.link.username}` : null}
          since={creator?.tt?.link?.at ?? null}
          gets={t("Tes abonnés, tes j'aime et les vues de chacune de tes vidéos (collabs comprises) arrivent tout seuls chaque jour.")}
          promise={t("Lecture seule : on ne publie rien sur ton compte.")}
          busy={ttBusy}
          preview={!!preview}
          disconnectWarning={t("Tes stats TikTok ne seront plus mises à jour. Tu pourras le reconnecter quand tu veux.")}
          onConnect={() => void connectTt()}
          onDisconnect={() => void disconnectTt()}
        />
      )}
      {(FEATURES.connect.youtube || !!creator?.yt?.link) && (
        <NetworkConnectCard
          platform="youtube"
          name="YouTube"
          connected={!!creator?.yt?.link}
          account={creator?.yt?.link?.title ?? null}
          since={creator?.yt?.link?.at ?? null}
          gets={t("Tes vues, tes heures regardées, tes abonnés gagnés et ton audience YouTube Studio arrivent tout seuls.")}
          promise={t("Lecture seule : on ne peut rien publier ni modifier.")}
          busy={ytBusy}
          preview={!!preview}
          disconnectWarning={t("Tes stats YouTube ne seront plus mises à jour, et tes données YouTube sont effacées. Tu pourras la reconnecter quand tu veux.")}
          onConnect={() => void connectYt()}
          onDisconnect={() => void disconnectYt()}
        />
      )}
    </div>
  );


  // ── Données des 5 onglets (calculs purs dans src/lib/creator*.ts) ──
  // « Stats du mois » : même indicateur que le Roster et la notification du matin
  // (creators.stats_month), coché par l'agence ou tout seul par les synchros TikTok /
  // Instagram quand le réseau principal est couvert. Repli : dernière mesure de plus de 35 j.
  // Captures du mois déjà envoyées depuis l'espace : elles attendent l'agence, on ne les
  // redemande pas (seule l'agence coche stats_month, jamais l'espace créateur). Rien tant
  // que ses dépôts ne sont pas lus (sinon la demande s'affiche puis disparaît).
  const nowD = new Date();
  const thisMonth = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, "0")}`;
  const lastMeasure = Math.max(0, ...(mySuivi ?? []).map((e) => frTime(e.date) || 0));
  const statsStale = ready.docs && (creator
    ? (creator.stats_month ?? "") !== thisMonth
    : mySuivi !== null && (!lastMeasure || Date.now() - lastMeasure > 35 * 86400000)) && !monthlyStatsSent(docs, nowD);
  const todayIso = todayISO();
  const missions = useMemo(() => buildMissions(collabs, briefs), [collabs, briefs]);
  // « J'ai lu » déjà touché pour le brief de la mission (colonnes absentes : non).
  const briefRead = (m: Mission) => !!(m.brief && concepts?.[m.brief.id]?.read_at);
  const openMission = missionId ? missions.find((m) => m.id === missionId) ?? null : null;
  // Ouvrir une mission efface le repère « nouveau » de son brief.
  const openBriefId = openMission?.brief?.id;
  useEffect(() => {
    if (!preview && openBriefId) void markActivityRead("brief", openBriefId);
  }, [preview, openBriefId]);
  // concepts : « J'ai lu » et concept (carte « Lire le brief ») ; docs : factures déjà déposées.
  const steps = useMemo(
    () => creatorSteps({ briefs, collabs, todos, events, invoices, statsStale, concepts, docs, now: new Date() }),
    [briefs, collabs, todos, events, invoices, statsStale, concepts, docs],
  );
  // Collabs dont la facture est vraiment attendue (même règle que « Ta prochaine étape ») : le
  // bouton « Déposer ma facture » d'une mission (carte et fiche) n'apparaît que pour elles.
  // Rien tant que factures et dépôts ne sont pas lus (sinon le bouton s'affiche puis disparaît).
  const invoiceDue = useMemo(
    () => new Set(ready.invoices && ready.docs ? invoiceDepositDue({ collabs, invoices, docs, now: new Date() }).map((c) => c.id) : []),
    [ready.invoices, ready.docs, collabs, invoices, docs],
  );
  // Ce qu'elle touche vraiment : brut moins la commission de SA fiche (src/lib/creatorGains.ts).
  const rate = parseCommissionPct(creator?.commission) ?? DEFAULT_COMMISSION;
  const real = useMemo(() => (money ? realGains(money.invoices, money.details, money.payouts, rate, new Date(), new Set(money.noPayout ?? [])) : null), [money, rate]);
  const net = useMemo(() => real ?? netGains(invoices, rate), [real, invoices, rate]);
  // « Encaissé pour toi » (Mes informations › Statistiques) : part nette des factures payées,
  // même calcul que Gains et « Dernière facture » (plus le brut facturé à la marque).
  const encaisse = useMemo(() => encaissePourToi({ invoices, ratePct: rate, money }), [invoices, rate, money]);
  // « Ce qu'on te doit », collab par collab (src/lib/creatorOwed.ts), avec les vrais versements.
  const owed = useMemo(
    () => (money ? owedByCollab({ invoices: money.invoices, details: money.details, payouts: money.payouts, ratePct: rate, collabs, skip: new Set(money.noPayout ?? []) }) : null),
    [money, rate, collabs],
  );
  // Jour de Paris (AAAA-MM-JJ) et « Ce mois-ci » de la page Gains.
  const moisToday = useMemo(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()), []);
  const moisGains = useMemo(() => (owed ? ceMois(owed, moisToday) : null), [owed, moisToday]);
  const engagements = useMemo(() => engagementsEnCours(myEcheances, moisToday), [myEcheances, moisToday]);
  // Lot 6 (2026-12-01) : objectif de revenus, avis du trimestre (colonne `objectifs`, présente après le SQL),
  // part de posts sponsorisés, et recommandation d'un créateur (tâche pour l'agence).
  const objectifsOn = !!creator && Object.hasOwn(creator, "objectifs");
  const objectifs = useMemo(() => lireObjectifs(creator?.objectifs), [creator?.objectifs]);
  const saveObjectifs = async (next: Objectifs) => {
    if (!creator) return false;
    const ok = await dbUpdate("creators", creator.id, { objectifs: next });
    if (ok) setCreator({ ...creator, objectifs: next });
    else toast(t("Ça n'a pas marché. Réessaie dans un instant."));
    return !!ok;
  };
  const [objDraft, setObjDraft] = useState<string | null>(null);
  const [avisNote, setAvisNote] = useState(0);
  const [avisTexte, setAvisTexte] = useState("");
  const sponso = useMemo(() => partSponso(readFeed(creator?.ig?.feed)), [creator?.ig?.feed]);
  const [recoOpen, setRecoOpen] = useState(false);
  const [recoNom, setRecoNom] = useState("");
  const [recoNote, setRecoNote] = useState("");
  const recommander = async () => {
    if (!recoNom.trim()) return toast(t("Écris son nom ou son @"));
    const text = `Recommandation : ${recoNom.trim()}`;
    const created = await dbInsert("todos", { text, descr: recoNote.trim(), tag: "PERSO", due: "—", creator: name, priority: "moyenne", source: "createur", done: false, sort_order: nextOrder(todos) });
    if (!created) return toast(t("Ça n'a pas marché. Réessaie dans un instant."));
    setTodos([created as unknown as Todo, ...todos]);
    notifyAgency("tache", name, text);
    toast(t("Merci ! Ton agence va le contacter ✓"));
    setRecoOpen(false);
    setRecoNom("");
    setRecoNote("");
  };
  const themeCtx = useTheme();
  // Thème clair d'office (demande de Marc, 2026-12-01). Jusqu'ici, une créatrice qui n'avait rien
  // choisi passait en « Auto » (sombre si son téléphone l'est) : une seule fois, ce « Auto » posé
  // par l'app redevient Clair. Ce qu'elle choisit ensuite dans Paramètres est gardé.
  useEffect(() => {
    if (preview) return;
    try {
      if (localStorage.getItem("ttp:theme-clair") == null) {
        if (localStorage.getItem("ttp:theme") === "auto") themeCtx.setTheme("studio");
        localStorage.setItem("ttp:theme-clair", "1");
      }
    } catch {
      /* stockage indisponible : on garde le thème du moment */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Dates courtes dans la langue de l'espace (« jeudi 23 octobre », « 23 oct. »).
  const isoDate = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const longDay = (iso: string) => fmtDay(isoDate(iso), locale);
  const shortDay = (iso: string) => fmtDay(isoDate(iso), locale);
  // Durées courtes, comme partout dans l'espace : « dans 3 j », « 2 j de retard ».
  const whenText = (days: number | null) => {
    const w = whenLabel(days);
    if (!w) return null;
    if (w.key === "Dans {n} jours") return t("dans {n} j", w.vars);
    if (w.key === "Depuis {n} jours") return t("{n} j de retard", w.vars);
    return t(w.key, w.vars);
  };

  /** « Gymshark x Lea » → « Gymshark » : son propre nom est inutile dans son espace. */
  const brandOnly = (party: string | null | undefined) => partyBrand(party, name);
  /** « Dernier versement : 1 200 € · Gymshark », sans le « · » final quand la marque manque. */
  const lastPayoutText = (last: { amount: number; party: string }) => {
    const brand = brandOnly(last.party);
    const amount = formatEuro(last.amount);
    return brand ? t("Dernier versement : {amount} · {brand}", { amount, brand }) : t("Dernier versement : {amount}", { amount });
  };
  /** Ouvre la fiche d'une mission (et, au besoin, l'éditeur de script de son brief). */
  const goMission = (m: Mission, writeScript = false) => {
    setTab("missions");
    setMissionId(m.id);
    if (writeScript && m.brief) {
      setBriefScriptId(m.brief.id);
      setBriefScriptText(m.brief.consignes ?? "");
    }
  };
  /** Un rendez-vous : le Planning, placé sur lui et sa fiche ouverte (src/lib/agendaFocus.ts). */
  const openRdv = (id: string | null) => {
    setPlanningFocus(id);
    setTab("planning");
  };
  /** Action principale d'une étape : là où elle se traite, en un tap. */
  const openStep = (s: NextStep) => {
    const tg = s.target;
    if (tg.tab === "stats") return setStatsModalOpen(true);
    if (tg.tab === "missions") {
      const m = missions.find((x) => (tg.briefId && x.brief?.id === tg.briefId) || (tg.collabId && x.collab?.id === tg.collabId));
      if (m) goMission(m, s.kind === "script");
      else setTab("missions");
      return;
    }
    if (tg.tab === "todo") {
      setTab("todo");
      const td = todos.find((x) => x.id === tg.todoId);
      if (td) setTaskView(td);
      return;
    }
    if (tg.tab === "gains") {
      const c = tg.collabId ? collabs.find((x) => x.id === tg.collabId) : undefined;
      pickInvoice(c ? { id: c.id, brand: c.brand } : null);
      return;
    }
    // Reste : le Planning, ouvert sur le rendez-vous de l'étape.
    openRdv(tg.eventId ?? null);
  };
  const stepVerb = (s: NextStep) =>
    s.kind === "script" ? t("Écrire mon script")
    : s.kind === "stats" ? t("Envoyer mes stats")
    : s.kind === "invoice" ? t("Déposer ma facture")
    : s.kind === "event" ? t("Voir le planning")
    : s.kind === "todo" ? t("Voir la tâche")
    : t("Voir le brief");
  const STEP_ICON: Record<NextStep["kind"], typeof LayoutDashboard> = {
    deliverable: Camera, validate: FileText, script: PenLine, event: CalendarDays, todo: ListChecks, stats: BarChart3, invoice: Receipt,
  };
  // Teinte de la tuile : jamais de rouge (réservé à l'argent en retard).
  const stepTone = (s: NextStep): StatusTone | undefined =>
    s.kind === "deliverable" ? (s.days != null && s.days < 0 ? "wait" : "progress")
    : s.kind === "validate" || s.kind === "script" || s.kind === "stats" ? "info"
    : s.kind === "event" ? "progress"
    : s.kind === "invoice" ? "wait"
    : undefined;
  const stepSub = (s: NextStep) => {
    const when = whenText(s.days) ?? (s.due ? shortDay(s.due) : null);
    return [t(s.detail, s.detailVars), when].filter(Boolean).join(" · ");
  };
  /** Où en est la mission, en étapes de créatrice (« Contenu envoyé »), jamais « étape 4 sur 11 ». */
  const missionLine = (m: Mission) => {
    const st = creatorStage(m);
    return st < 0 ? t("Brief bientôt") : t(CREATOR_STAGES[st]);
  };
  // Contact de la marque : uniquement les contacts du créateur lui-même (RLS).
  const brandContact = (brand: string) => contacts.find((c) => c.brand.trim().toLowerCase() === brand.trim().toLowerCase()) ?? null;

  // Gifting : onglet de Missions (classeur), et aussi rendu seul pour un ancien lien.
  const giftingBlock = (
            <div className="space-y-4">
              {/* Rappel mentions — visible en haut, c'est le point clé pour le créateur */}
              <div className="flex items-center gap-2.5 rounded-2xl bg-surface px-4 py-3 text-[15px] text-foreground">
                <ShieldCheck className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">{rich(t("Tu le montres ? Écris {a}."), { a: <b>{t("« Produit offert »")}</b> })}</span>
                <HelpTip title={t("Pourquoi le dire")} align="end">
                  {rich(t("Un cadeau reçu d'une marque est un partenariat\u00A0: dès que tu le montres, indique-le clairement («\u00A0{a}\u00A0» ou «\u00A0{b}\u00A0»). C'est une obligation légale (loi n°\u00A02023-451)."), {
                    a: <b>{t("Produit offert")}</b>,
                    b: <b>{t("Cadeau")}</b>,
                  })}
                </HelpTip>
              </div>

              <PageHeaderRow>
                <div className="text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">{gifts.length}</span> {isOne(gifts.length) ? t("cadeau") : t("cadeaux")}
                </div>
                <AddButton navBar label={t("Signaler un cadeau")} onClick={() => setGiOpen(true)} />
              </PageHeaderRow>

              <InlineForm
                open={giOpen}
                title={t("Signaler un cadeau reçu")}
                onClose={resetGiftForm}
                onSubmit={addGift}
                submitLabel={t("Signaler")}
              >
                <TextField label={t("Marque")} value={giBrand} onChange={setGiBrand} placeholder={t("ex Sézane")} className="sm:min-w-[160px] flex-1" />
                <TextField label={t("Produit reçu")} value={giProduct} onChange={setGiProduct} placeholder={t("ex Sac + foulard")} className="sm:min-w-[180px] flex-[2]" />
                <TextField label={t("Valeur estimée")} value={giValue} onChange={setGiValue} placeholder="≈ 220 €" className="sm:min-w-[110px] flex-1" />
                <TextField label={t("Interlocuteur")} value={giContactName} onChange={setGiContactName} placeholder={t("ex Julie (RP)")} className="sm:min-w-[140px] flex-1" />
                <TextField label={t("Email interlocuteur")} value={giContactEmail} onChange={setGiContactEmail} type="email" placeholder={t("julie@marque.com")} className="sm:min-w-[170px] flex-1" />
                <TextField label={t("Date de réception")} value={giReceivedOn} onChange={setGiReceivedOn} type="date" className="sm:min-w-[150px] flex-1" />
              </InlineForm>

              {gifts.length === 0 ? (
                <div className="rounded-[22px] bg-surface p-6 text-sm text-muted-foreground">
                  {t("Aucun cadeau pour le moment. Signale un produit reçu pour le tracer.")}
                </div>
              ) : (
                <div className="space-y-3">
                  {gifts.map((g) => (
                    <div key={g.id} className="rounded-[22px] bg-surface p-4">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-foreground">{g.brand || "—"}</div>
                          {g.product && (
                            <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">
                              <Package className="h-3.5 w-3.5 shrink-0 text-faint" /> <span className="truncate">{g.product}</span>
                              {g.value && <span className="shrink-0 text-faint">· {g.value}</span>}
                            </div>
                          )}
                        </div>
                        <div className="w-full sm:w-[168px] sm:shrink-0">
                          <StatusSelect value={g.status ?? "recu"} options={opts.gift} onChange={(v) => setGiftStatus(g.id, v)} />
                        </div>
                      </div>

                      {g.content_expected && (
                        <div className="mt-2.5 rounded-lg bg-foreground/[0.06] px-3 py-2 text-[12px] font-medium text-amber">
                          {g.deliverables ? t("Contenu attendu par la marque : {items}", { items: g.deliverables }) : t("Contenu attendu par la marque")}
                        </div>
                      )}

                      {/* Mention propre à ce cadeau seulement (la règle générale est en haut, derrière « ? ») */}
                      {g.mentions && g.mentions.trim() && g.mentions !== DEFAULT_MENTIONS && (
                        <div className="mt-2.5 flex items-start gap-1.5 rounded-lg bg-field px-3 py-2 text-[13px] leading-snug text-foreground">
                          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          <span>{g.mentions}</span>
                        </div>
                      )}

                      {g.contact_email && (
                        <a href={`mailto:${g.contact_email}`} className="mt-2.5 flex items-center gap-1.5 text-[12px] text-primary hover:underline">
                          <Mail className="h-3.5 w-3.5 shrink-0" />
                          {g.contact_name ? `${g.contact_name} · ` : ""}{g.contact_email}
                        </a>
                      )}
                      {g.received_on && <div className="mt-1.5 text-[13px] text-muted-foreground">{t("Reçu le {date}", { date: fmtDay(g.received_on, locale) })}</div>}
                      {g.note && <p className="mt-2 text-[12px] leading-relaxed text-faint">{g.note}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
  );

  return (
    <LangProvider lang={lang}>
    {/* Retour au toucher (espace créateur) : chaque bouton s'enfonce un instant, 200 ms, ease-out. */}
    <style>{`@media (prefers-reduced-motion: no-preference){.cs-press button{transition:transform .2s ease-out,background-color .2s ease-out,color .2s ease-out,opacity .2s ease-out}.cs-press button:not(:disabled):active{transform:scale(.97)}}`}</style>
    <div className={iosPhone ? "cs-press app-frame flex h-[100dvh] flex-col bg-background" : "cs-press app-frame flex h-[100dvh] flex-col bg-background p-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] md:p-[14px] md:pt-[14px] md:pb-[14px]"}>
      {/* Aperçu par l'agence : barre sobre en haut (ordinateur), pastille flottante au-dessus
          de la barre d'onglets (téléphone) ; choix de la créatrice avec photos, retour à l'agence. */}
      {preview && !iosPhone && (
        <div className="mb-2 flex items-center gap-3 rounded-[16px] bg-surface px-3 py-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
            <Eye className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">Aperçu agence</span>
            <span className="block truncate text-[14px] font-semibold text-foreground">Espace de {firstName}</span>
          </span>
          <CreatorPicker
            value={name}
            onChange={(n) => n && preview.onPick(n)}
            creators={preview.creators}
            ariaLabel="Changer de créateur"
            className="w-[220px] shrink-0"
          />
          <button
            type="button"
            onClick={preview.onExit}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            <ArrowLeft className="h-4 w-4" /> Espace agence
          </button>
        </div>
      )}
      {/* Téléphone : la barre d'aperçu est EN HAUT, dans le flux (avant : pastille flottante en bas,
          qui recouvrait le champ « Écris à ton agence… » d'un échange ouvert). */}
      {preview && iosPhone && (
        <div className="z-[60] flex shrink-0 items-center gap-2 border-b border-border bg-surface px-3 pb-2 pt-[calc(env(safe-area-inset-top)+0.5rem)]">
          <Eye className="h-4 w-4 shrink-0 text-primary" />
          <CreatorPicker
            value={name}
            onChange={(n) => n && preview.onPick(n)}
            creators={preview.creators}
            ariaLabel="Changer de créateur"
            className="min-w-0 flex-1"
          />
          <button
            type="button"
            onClick={preview.onExit}
            className="flex h-10 shrink-0 items-center gap-1 rounded-full bg-primary px-3.5 text-[14px] font-semibold text-primary-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Agence
          </button>
        </div>
      )}
      <div className={cn("flex min-h-0 flex-1 overflow-hidden", !iosPhone && "rounded-[22px]")}>
        {/* Sidebar desktop repliable */}
        {sbCollapsed ? (
          <aside className={cn(sbRailShellCls, "hidden md:flex")}>
            <SidebarLogo className="h-9 w-9 rounded-full" />
            <button
              type="button"
              onClick={() => setSbCollapsed(false)}
              className={cn(sbRailCls(false), "mt-2 h-8 w-8")}
              title={t("Déplier le menu")}
              aria-label={t("Déplier le menu")}
            >
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <nav className="mt-3 flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {navTabs.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => setTab(it.id)}
                  title={it.id === "mails" && mailBadge ? t("{label} · {n} à voir", { label: it.label, n: mailBadge }) : it.label}
                  className={cn(sbRailCls(tab === it.id), "relative")}
                >
                  <it.icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                  {it.id === "mails" && mailBadge > 0 && <span aria-hidden className="absolute right-1.5 top-1.5 size-2 rounded-full bg-foreground ring-2 ring-nav" />}
                </button>
              ))}
            </nav>
            <div className="mt-auto flex w-full flex-col items-center gap-1 pt-2">
              <button
                type="button"
                disabled={!creator}
                onClick={() => void setSpaceLang(lang === "fr" ? "en" : "fr")}
                title={lang === "fr" ? "English" : "Français"}
                className={cn(sbRailCls(false), "text-[12px] font-semibold")}
              >
                {lang === "fr" ? "EN" : "FR"}
              </button>
              <button type="button" onClick={onToggleTheme} title={dark ? t("Mode clair") : t("Mode sombre")} className={sbRailCls(false)}>
                {dark ? <Sun className="h-[18px] w-[18px]" strokeWidth={1.75} /> : <Moon className="h-[18px] w-[18px]" strokeWidth={1.75} />}
              </button>
              <button type="button" onClick={exitAction} title={exitTitle} className={sbRailCls(false)}>
                {preview ? <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.75} /> : <LogOut className="h-[18px] w-[18px]" strokeWidth={1.75} />}
              </button>
            </div>
          </aside>
        ) : (
          /* Menu desktop : MÊME composant que l'espace agence (sections repliables,
             état mémorisé) — les deux espaces restent visuellement cohérents. */
          <div className="hidden h-full md:block">
            <SidebarNav
              groups={navGroups}
              activeId={isStatsTab(tab) ? "evolution" : tab}
              onSelect={(id) => setTab(id as Tab)}
              isPinned={(id) => favs.includes(id as CsTab)}
              onTogglePin={(id) => isFavorable(id) && toggleFav(id as CsTab)}
              header={<SidebarBrand title={t("Espace créateur")} sub="TTP Creators" onCollapse={() => setSbCollapsed(true)} />}
              footer={
                <>
                <div className="flex items-center justify-between gap-2 px-3 pb-2">
                  <span className="text-[12px] text-muted-foreground">{t("Langue")}</span>
                  <LangSwitch compact lang={lang} disabled={!creator} onChange={(l) => void setSpaceLang(l)} />
                </div>
                <SidebarUser
                  avatar={
                    creator?.photo_url ? (
                      <img src={creator.photo_url} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
                    ) : (
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-foreground/[0.08] text-[12px] font-semibold text-foreground">
                        {titleCase(name).charAt(0)}
                      </span>
                    )
                  }
                  name={titleCase(name)}
                  sub={preview ? "Vue agence" : t("Créateur TTP")}
                  actions={[
                    { icon: dark ? Sun : Moon, label: dark ? t("Mode clair") : t("Mode sombre"), onClick: onToggleTheme },
                    { icon: preview ? ArrowLeft : LogOut, label: exitTitle, onClick: exitAction },
                  ]}
                />
                </>
              }
            />
          </div>
        )}

        {/* Panneau principal. Mobile : les enfants ne rétrécissent pas (sinon un bloc
            overflow-hidden, ex. la liste des briefs, est écrasé à la hauteur du panneau
            et coupe son contenu) + espaceur en bas pour dégager la barre flottante. */}
        {/* Cadre arrondi FIXE (comme côté agence) qui contient la zone qui défile : un
            conteneur à la fois arrondi ET défilant laisse Chrome peindre des coins noirs
            quand la page contient des calques animés (badges). */}
        <div className={cn("shell-panel flex min-w-0 flex-1 flex-col overflow-hidden bg-panel", !iosPhone && "rounded-[22px]")}>
        <main
          ref={mainRef}
          onScroll={iosPhone ? (e) => { lastScroll.current = e.currentTarget.scrollTop; } : undefined}
          className={cn("flex min-w-0 flex-1 flex-col overflow-y-auto overflow-x-clip px-4 pb-4 [&>*]:shrink-0 md:px-6 md:pb-8 md:pt-6", iosPhone ? "pt-0" : "pt-4")}
        >
          {iosPhone && (
            <IosNavBar
              className="-mx-4"
              scrollRef={mainRef}
              actionSlotRef={setNavSlot}
              title={openMission ? openMission.brand : tabLabel(tab)}
              left={
                openMission ? (
                  <IosBackButton label={t("Collabs")} onClick={() => setMissionId(null)} />
                ) : !isMainTab(tab) && tab !== "profil" ? (
                  <IosBackButton label={t("Menu")} onClick={() => setTab("profil")} />
                ) : null
              }
              right={
                <div className="flex items-center gap-1">
                <LangSwitch compact lang={lang} disabled={!creator} onChange={(l) => void setSpaceLang(l)} />
                {tab !== "profil" ? (
                  <button
                    type="button"
                    onClick={() => setTab("profil")}
                    aria-label={t("Ouvrir le menu")}
                    className="grid h-11 w-11 place-items-center rounded-full transition-transform duration-200 ease-out active:scale-90"
                  >
                    {creator?.photo_url ? (
                      <img src={creator.photo_url} alt="" className="h-8 w-8 rounded-full object-cover" />
                    ) : (
                      <span className="grid h-8 w-8 place-items-center rounded-full bg-field text-[12px] font-semibold text-foreground">{initials(name)}</span>
                    )}
                  </button>
                ) : null}
                </div>
              }
            />
          )}
          <NavActionSlotContext.Provider value={iosPhone ? navSlot : null}>
          {/* En-tête de l'accueil (maquette « Bonjour {prénom} ») : date du jour, salutation
              selon l'heure + photo. Les autres onglets affichent leur propre titre (TabFrame). */}
          {tab === "accueil" && (
            <div className="mb-5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-muted-foreground first-letter:uppercase">
                  {new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" }).format(new Date())}
                </div>
                <h1 className="page-title mt-0.5 text-[30px] font-semibold leading-tight tracking-[-0.025em] [overflow-wrap:anywhere] md:text-[34px]">{t(greetingWord())} {firstName}</h1>
              </div>
              {/* Téléphone : l'avatar est dans la barre du haut (il ouvre le Menu). */}
              {!iosPhone && (
                <AvatarUpload
                  creatorId={creator?.id}
                  name={name}
                  photoUrl={creator?.photo_url ?? null}
                  size={52}
                  onUploaded={(url) => setCreator((c) => (c ? { ...c, photo_url: url } : c))}
                />
              )}
            </div>
          )}

          {/* Instagram : échec au retour (tous les onglets), ou jeton à reconnecter (accueil). */}
          {!preview && (tab === "accueil" || igRetour) && (
            <IgConnexionBanner
              etat={tab === "accueil" ? igEtat.etat : "jamais"}
              joursRestants={igEtat.joursRestants}
              raison={igRetour ?? (tab === "accueil" && !igBandeauFerme && igEchecRecent && igEchecRecent !== "agence" && igEchecRecent !== "pas_autorise" ? igEchecRecent : null)}
              busy={igBusy}
              onRetry={() => void connectIg()}
              onClose={() => {
                setIgRetour(null);
                setIgBandeauFerme(true);
              }}
            />
          )}
          {/* Notifications pas encore actives sur cet appareil : « Installe l'app » (iPhone dans
              Safari) puis « Active les notifications ». Carte compacte, avant celle d'Instagram. */}
          {tab === "accueil" && notifEtape && (
            <NotifIncitationCarte etape={notifEtape} mails={mailsOn} busy={push.busy} onEnable={() => void activerNotifs()} onLater={notifPlusTardClic} />
          )}
          {/* Instagram jamais connecté : carte d'incitation en haut de l'Accueil (après le bandeau). */}
          {tab === "accueil" && igIncitation && !notifEtape && (
            <IgIncitationCarte busy={igBusy} onConnect={() => void connectIg()} onLater={igPlusTardClic} />
          )}

          {/* (Nav mobile : barre d'onglets flottante fixe en bas, voir plus bas.) */}

          {/* Contenu des onglets — barrière d'erreur : un onglet qui plante
              n'emporte pas la navigation (la sidebar reste cliquable). */}
          <ErrorBoundary variant="inline" label="Cette page" resetKey={tab}>
          <TabFrame
            title={tab === "accueil" || openMission ? null : tabLabel(tab) || null}
            hint={openMission ? undefined : tabHint ? t(tabHint) : undefined}
            hideHead={mailThreadFull}
          >
          {/* Guide — comment utiliser l'app (mobile + ordi) + réflexe À faire */}
          {tab === "guide" && (
            <CreatorGuide firstName={firstName} onGoto={(t) => setTab(t as Tab)} onSendStats={() => setStatsModalOpen(true)} />
          )}

          {/* Aujourd'hui : les actions rangées par moment (src/components/CreatorToday.tsx) */}
          {tab === "aujourdhui" && (
            <CreatorToday
              data={{ briefs, collabs, todos, events, invoices, statsStale, concepts, docs }}
              onOpen={openStep}
              apercu={!!preview}
              onContentSent={async ({ brand, collabId, envoi }) => {
                // Contenu parti hors de l'app : preuve déposée dans son dossier (« Les créateurs attendent » côté agence), puis push.
                const doc = await deposerContenuEnvoye({ creator: name, brand, collabId, envoi, jour: fmtDay(new Date()) });
                if (!doc) return false;
                setDocs((prev) => [{ created_at: new Date().toISOString(), ...doc }, ...prev]);
                pingAgency("contenu", `${envoi.via === "lien" ? "Lien du contenu" : "Contenu envoyé par mail"}${brand ? ` · ${brand}` : ""}`, doc.id);
                return true;
              }}
              onDoneTodo={async (id) => {
                const td = todos.find((x) => x.id === id);
                return td ? markTodo(td, true) : false;
              }}
              isHigh={(id) => todos.some((x) => x.id === id && x.priority === "haute")}
              footer={
                <CreatorNetworks
                  ig={creator?.ig} tt={creator?.tt} yt={creator?.yt}
                  canConnect={{ instagram: FEATURES.connect.instagram, tiktok: FEATURES.connect.tiktok, youtube: FEATURES.connect.youtube }}
                  busy={igBusy ? "instagram" : ttBusy ? "tiktok" : ytBusy ? "youtube" : null}
                  preview={!!preview}
                  onConnect={(n) => void (n === "instagram" ? connectIg() : n === "tiktok" ? connectTt() : connectYt())}
                  onOpenStats={() => setTab("evolution")}
                />
              }
            />
          )}

          {/* Accueil */}
          {tab === "accueil" && (() => {
            // Abonnés CUMULÉS dans le temps : les réseaux ne sont pas relevés le même
            // jour → à chaque date on reprend la DERNIÈRE valeur connue de chaque réseau
            // avant d'additionner (sinon la courbe fait des zigzags, un réseau sur deux).
            const lastSeen = new Map<string, number>();
            const totalPts: { label: string; full: string; value: number }[] = [];
            // La courbe ne démarre qu’une fois CHAQUE réseau relevé au moins une fois
            // (sinon faux « saut » au début quand le 2e réseau apparaît).
            const allPlats = new Set((mySuivi ?? []).filter((e) => (toNum(e.followers) ?? 0) > 0).map((e) => (e.platform || "").toLowerCase()));
            for (const e of [...(mySuivi ?? [])].sort((x, y) => frTime(x.date) - frTime(y.date))) {
              const ts = frTime(e.date);
              const fo = toNum(e.followers) ?? 0;
              if (!ts || fo <= 0 || !e.platform) continue;
              lastSeen.set((e.platform || "").toLowerCase(), fo);
              if (lastSeen.size < allPlats.size) continue;
              const value = [...lastSeen.values()].reduce((a, n) => a + n, 0);
              const d = new Date(ts);
              const label = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(d);
              const full = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).format(d);
              if (totalPts.length && totalPts[totalPts.length - 1].full === full) totalPts[totalPts.length - 1].value = value;
              else totalPts.push({ label, full, value });
            }
            const prevTotal = totalPts.length >= 2 ? totalPts[totalPts.length - 2].value : 0;
            const lastTotal = totalPts.length ? totalPts[totalPts.length - 1].value : 0;
            const followersDelta = totalPts.length >= 2 && prevTotal > 0 ? ((lastTotal - prevTotal) / prevTotal) * 100 : null;
            // statsStale et todayIso : calculés plus haut (partagés avec « Ta prochaine étape »).
            const evIso = (e: Ev) => e.date || (e.day ? `${todayIso.slice(0, 8)}${String(e.day).padStart(2, "0")}` : "9999-12-31");
            const upcoming = events.filter((e) => evIso(e) >= todayIso).sort((a, b) => evIso(a).localeCompare(evIso(b))).slice(0, 3);
            const nextBrief = briefs
              .filter((b) => (toISODate(b.due) || "") >= todayIso)
              .sort((a, b) => (toISODate(a.due) || "").localeCompare(toISODate(b.due) || ""))[0];
            // « Dernière facture » : facture de l'agence à la marque ; on montre la marque seule et la
            // part nette du créateur, comme « Tu vas toucher » (src/lib/creatorGains.ts).
            const lastFact = derniereFacture({ invoices, creatorName: name, ratePct: rate, money });
            const lastInv = lastFact?.inv;
            const topEr = platformLatest[0]?.er ?? creator?.er ?? null;
            // Même total que le Roster (chiffres du jour compris), sinon le dernier point de la
            // courbe, sinon la fiche.
            const followersNow = totalFollowers || lastTotal || toNum(creator?.followers) || 0;
            const hi = (s: string) => <span className="text-foreground">{s}</span>;
            const insight: ReactNode = statsStale ? (
              rich(t("Pense à {a} : ton agence s'en sert pour te proposer aux marques."), { a: hi(t("envoyer tes stats du mois")) })
            ) : openTodos.length > 0 ? (
              rich(t("Il te reste {a} à faire. Commence par la plus ancienne."), { a: hi(plural(openTodos.length, "{n} tâche", "{n} tâches")) })
            ) : nextBrief ? (
              rich(t("Prochain brief\u00A0: {brand} pour le {date}."), { brand: hi(nextBrief.brand?.trim() || "—"), date: hi(frDate(nextBrief.due)) })
            ) : (
              rich(t("Tout est à jour. {a}"), { a: hi(t("Belle journée\u00A0!")) })
            );
            const kpis: { label: string; value: string; foot: ReactNode }[] = [
              { label: t("Abonnés"), value: followersNow ? fmtCompact(followersNow) : "—", foot: <Delta value={followersDelta} suffix={t("vs relevé préc.")} /> },
              { label: t("Engagement"), value: topEr ? String(topEr) : "—", foot: platformLatest[0]?.platformLabel ?? t("Dernière mesure de ton agence") },
              // Même net que « Tu vas toucher » et la page Gains (pas le brut facturé à la marque).
              { label: t("Déjà versé"), value: formatEuro(net.paid), foot: t("Net, commission déduite") },
              { label: t("To-do"), value: String(openTodos.length), foot: `${plural(briefs.length, "{n} brief", "{n} briefs")} · ${plural(ideas.length, "{n} idée", "{n} idées")}` },
            ];
            // Ses dépôts aussi : sinon « Envoyer tes stats du mois » s'affiche un instant puis disparaît.
            if (!(ready.collabs && ready.briefs && ready.invoices && ready.docs)) {
              return (
                <div role="status" aria-label={t("Chargement de ton accueil")} className="flex flex-col gap-4">
                  <SkeletonCard action className="min-h-[200px]" />
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <SkeletonCard />
                    <SkeletonCard />
                  </div>
                </div>
              );
            }
            return (
            <div className="flex flex-col gap-4">
              {/* Règle des 3 questions (Marc, 2026-10-22), visibles sans défiler :
                  1. quoi faire maintenant, 2. combien je vais toucher, 3. quelqu'un m'attend ? */}
              {/* Ta prochaine étape : LA chose à faire maintenant (src/lib/creatorNextStep.ts) */}
              {(() => {
                const s = steps[0];
                if (!s) {
                  return (
                    <section className="flex items-center gap-3.5 rounded-[22px] bg-surface p-5">
                      <IconTile tone="ok" size="lg"><CircleCheck /></IconTile>
                      <div className="min-w-0">
                        <div className="text-[17px] font-semibold leading-snug text-foreground">{t("Tout est à jour")}</div>
                        <div className="mt-0.5 text-[14px] text-muted-foreground">{t("Belle journée !")}</div>
                      </div>
                    </section>
                  );
                }
                const when = whenText(s.days);
                return (
                  <section aria-label={t("Ta prochaine étape")} className="rounded-[22px] bg-foreground p-5 text-background md:p-6">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[13px] font-semibold opacity-85">{t("Ta prochaine étape")}</span>
                      {(when || s.due) && (
                        <span className="shrink-0 rounded-full bg-background/15 px-2.5 py-1 text-[12px] font-semibold tabular-nums">{when ?? shortDay(s.due as string)}</span>
                      )}
                    </div>
                    <h2 className="mt-3 text-[24px] font-semibold leading-tight tracking-[-0.02em] [overflow-wrap:anywhere] md:text-[28px]">{t(s.title, s.vars)}</h2>
                    <p className="mt-1.5 line-clamp-3 text-[14px] leading-snug opacity-85 [overflow-wrap:anywhere]">
                      {s.due ? <span>{longDay(s.due)} · </span> : null}
                      {t(s.detail, s.detailVars)}
                    </p>
                    <div className="mt-4 flex gap-2">
                      <button
                        type="button"
                        onClick={() => openStep(s)}
                        disabled={s.kind === "invoice" && invUploading}
                        className="h-11 min-w-0 flex-1 truncate rounded-full bg-background px-4 text-[14px] font-semibold text-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
                      >
                        {s.kind === "invoice" && invUploading ? t("Envoi…") : stepVerb(s)}
                      </button>
                      {s.kind !== "event" && (
                        <button
                          type="button"
                          onClick={() => setTab("planning")}
                          className="h-11 min-w-0 flex-1 truncate rounded-full bg-background/15 px-4 text-[14px] font-semibold transition-colors hover:bg-background/25"
                        >
                          {t("Planning")}
                        </button>
                      )}
                    </div>
                  </section>
                );
              })()}

              {/* 2. Combien je vais toucher (net) · 3. Qui m'attend */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setTab("gains")}
                  className="flex min-h-[88px] flex-col justify-center rounded-[20px] bg-surface p-4 text-left transition-transform duration-200 ease-out active:scale-[0.98]"
                >
                  <span className="text-[13px] font-medium text-muted-foreground">{t("Tu vas toucher")}</span>
                  <span className="mt-0.5 flex items-baseline justify-between gap-2">
                    <span className="truncate text-[28px] font-semibold leading-tight tracking-[-0.02em] tabular-nums text-foreground">{formatEuro(net.coming)}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-faint" />
                  </span>
                  <span className="mt-0.5 truncate text-[13px] text-muted-foreground">
                    {net.last ? lastPayoutText(net.last) : t("Pas encore de versement.")}
                  </span>
                </button>
                {(() => {
                  type Wait = { id: string; icon: typeof Mail; text: string; run: () => void };
                  const waits: Wait[] = [];
                  for (const m of missions) {
                    if (m.done) continue;
                    const a = missionAction(m, briefRead(m), !!m.collab && invoiceDue.has(m.collab.id));
                    // « Lire le brief » : seulement quand le brief a quelque chose à lire et tant
                    // que « J'ai lu » n'est pas touché (missionAction).
                    if (a?.key === "brief") waits.push({ id: `b-${m.id}`, icon: FileText, text: t("Brief {brand} à lire", { brand: m.brand }), run: () => goMission(m) });
                  }
                  for (const td of todos) {
                    if (!td.done && agencyAwaits(td.progress)) waits.push({
                      id: `t-${td.id}`, icon: MessageSquare, text: t("Ton agence t'a écrit : {task}", { task: td.text }),
                      // Ouvre la tâche elle-même (même chemin que « Ta prochaine étape »).
                      run: () => {
                        setTab("todo");
                        setTaskView(td);
                      },
                    });
                  }
                  if (mailBadge > 0) {
                    waits.push({ id: "mail", icon: Mail, text: plural(mailBadge, "{n} message de marque", "{n} messages de marque"), run: () => setTab("mails") });
                  }
                  return (
                    <section aria-label={t("On t'attend")} className="flex flex-col rounded-[20px] bg-surface p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-[13px] font-medium text-muted-foreground">{t("On t'attend")}</h2>
                        {waits.length > 3 && (
                          <button type="button" onClick={() => setTab("aujourdhui")} className="-my-3 px-1 py-3 text-[13px] font-medium text-primary">
                            {t("Tout voir")}
                          </button>
                        )}
                      </div>
                      {waits.length === 0 ? (
                        <p className="mt-1.5 text-[15px] font-medium text-foreground">{t("Personne ne t'attend. Profite !")}</p>
                      ) : (
                        <ul className="mt-1 flex flex-col">
                          {waits.slice(0, 3).map((w) => (
                            <li key={w.id}>
                              <button
                                type="button"
                                onClick={w.run}
                                className="flex min-h-11 w-full items-center gap-2.5 rounded-[12px] text-left transition-colors duration-200 ease-out active:bg-rowhover"
                              >
                                <w.icon className="h-4 w-4 shrink-0 text-foreground" />
                                <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-foreground">{w.text}</span>
                                <ChevronRight className="h-4 w-4 shrink-0 text-faint" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  );
                })()}
              </div>

              {/* Carte du vendredi : ce que l'agence a fait pour lui cette semaine (du vendredi au
                  dimanche, liste filtrée par la fonction carte-vendredi). */}
              {/* Avis du trimestre (lot 6) : une note de 1 à 5 sur l'agence, une fois par trimestre. */}
              {objectifsOn && !preview && avisAFaire(objectifs, moisToday) && (
                <div className="rounded-[22px] bg-surface p-5">
                  <div className="text-[16px] font-semibold text-foreground">{t("Comment ça se passe avec ton agence ?")}</div>
                  <p className="mt-1 text-[14px] text-muted-foreground">{t("Une note de 1 à 5, une fois par trimestre. Marc la lit lui-même.")}</p>
                  <div className="mt-3 flex gap-2" role="group" aria-label={t("Ta note")}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} type="button" aria-pressed={avisNote === n} onClick={() => setAvisNote(n)} className={cn("h-11 w-11 rounded-full text-[16px] font-semibold transition-colors", avisNote >= n ? "bg-primary text-primary-foreground" : "bg-field text-muted-foreground")}>
                        {n}
                      </button>
                    ))}
                  </div>
                  {avisNote > 0 && (
                    <div className="mt-3 flex flex-col gap-2">
                      <textarea value={avisTexte} onChange={(e) => setAvisTexte(e.target.value)} rows={2} placeholder={t("Ce qui va, ce qui pourrait aller mieux (facultatif)")} className="rounded-xl border border-border bg-field px-3 py-2 text-[15px] text-foreground" />
                      <button
                        type="button"
                        onClick={async () => {
                          const at = new Date().toISOString();
                          if (await saveObjectifs({ ...objectifs, avis: { ...(objectifs.avis ?? {}), [trimestre(moisToday)]: { note: avisNote, ...(avisTexte.trim() ? { commentaire: avisTexte.trim() } : {}), at } } })) {
                            toast(t("Merci pour ton avis ✓"));
                            setAvisNote(0);
                            setAvisTexte("");
                          }
                        }}
                        className="h-11 self-start rounded-full bg-foreground px-5 text-[15px] font-semibold text-background"
                      >
                        {t("Envoyer")}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <CarteVendredi creator={name} />

              {/* Notifications : plus de carte ici. Tant qu'elles ne sont pas actives, la carte
                  « Installe l'app » / « Active les notifications » est en haut de l'Accueil ;
                  ensuite, elles se gèrent dans Paramètres (PushCard). */}

              {/* Favoris : accès direct aux rubriques préférées (ajoutées depuis Profil ou le menu). */}
              <section aria-label={t("Tes favoris")} className="flex flex-col gap-2">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-[17px] font-semibold text-foreground">{t("Tes favoris")}</h2>
                  <button type="button" onClick={() => setTab("profil")} className="-my-3 px-1 py-3 text-[14px] font-medium text-primary">
                    {t("Modifier")}
                  </button>
                </div>
                {shownFavs.length ? (
                  <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {shownFavs.filter((id) => id !== "accueil" && id !== "mails").map((id) => {
                      const it = navTabs.find((x) => x.id === id);
                      if (!it) return null;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setTab(id)}
                          className="flex min-h-[64px] w-[104px] shrink-0 snap-start flex-col items-start justify-between gap-2 rounded-[16px] bg-surface p-3 text-left transition-transform active:scale-[0.97]"
                        >
                          <it.icon className="h-5 w-5 text-foreground" />
                          <span className="w-full truncate text-[13.5px] font-medium text-foreground">{it.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="px-1 text-[13.5px] leading-snug text-muted-foreground">{t("Mets tes rubriques préférées en favoris (l'étoile dans Profil) pour les ouvrir d'ici en un geste.")}</p>
                )}
              </section>

              {/* À faire : les étapes suivantes, une action par ligne */}
              {steps.length > 1 && (
                <section>
                  <div className="mb-2.5 flex items-baseline justify-between gap-2 px-1">
                    <h2 className="flex items-baseline gap-2 text-[20px] font-semibold tracking-[-0.02em]">
                      {t("To-do")} <span className="text-[16px] font-semibold tabular-nums text-muted-foreground">{steps.length - 1}</span>
                    </h2>
                    <button type="button" onClick={() => setTab("aujourdhui")} className="-my-3 px-1 py-3 text-[14px] font-medium text-primary">
                      {t("Tout voir")}
                    </button>
                  </div>
                  <div className="overflow-hidden rounded-[20px] bg-surface">
                    {steps.slice(1, 5).map((s, i) => {
                      const Icon = STEP_ICON[s.kind];
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => (s.kind === "invoice" ? setTab("gains") : openStep(s))}
                          className={cn("flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-rowhover", i > 0 && "border-t border-border")}
                        >
                          <IconTile tone={stepTone(s)}><Icon /></IconTile>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] font-semibold text-foreground">{t(s.title, s.vars)}</span>
                            <span className="block truncate text-[13px] text-muted-foreground">{stepSub(s)}</span>
                          </span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-faint" />
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Mes missions : collabs et briefs en cours (carrousel au téléphone) */}
              {missions.some((m) => !m.done) && (
                <section>
                  <div className="mb-2.5 flex items-center justify-between gap-3 px-1">
                    <h2 className="text-[20px] font-semibold tracking-[-0.02em]">{t("Mes missions")}</h2>
                    <button type="button" onClick={() => setTab("missions")} className="text-[14px] font-semibold text-primary transition-opacity hover:opacity-80">
                      {t("Tout voir")}
                    </button>
                  </div>
                  <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 xl:grid-cols-3 [&::-webkit-scrollbar]:hidden">
                    {missions.filter((m) => !m.done).slice(0, 6).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => goMission(m)}
                        className="flex w-[78%] max-w-[300px] shrink-0 snap-start flex-col rounded-[20px] bg-surface p-4 text-left transition-colors hover:bg-rowhover md:w-auto md:max-w-none"
                      >
                        <div className="flex items-center gap-3">
                          <IconTile size="sm" tone="info"><span className="text-[14px] font-semibold">{brandInitial(m.brand)}</span></IconTile>
                          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-foreground">{m.brand}</span>
                        </div>
                        <div className="mt-2 line-clamp-2 min-h-[2.5em] text-[13px] leading-snug text-muted-foreground">{m.title ?? t("Livrables à préciser")}</div>
                        <div className="mt-2 truncate text-[12px] font-medium text-foreground">{missionLine(m)}</div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-field">
                          <div className="h-full rounded-full bg-foreground" style={{ width: `${((creatorStage(m) + 1) / CREATOR_STAGES.length) * 100}%` }} />
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Chiffres clés : une carte blanche, grands chiffres fins (style B) */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-5 rounded-[22px] bg-surface p-5 sm:p-6 lg:grid-cols-4">
                {kpis.map((c) => (
                  <div key={c.label} className="flex min-w-0 flex-col px-1 py-1">
                    <span className="text-[12.5px] text-muted-foreground">{c.label}</span>
                    <span className="mt-1.5 truncate text-[26px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-foreground sm:text-[36px]">{c.value}</span>
                    <div className="mt-3 line-clamp-2 text-[12px] leading-snug text-muted-foreground">{c.foot}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                {/* Colonne principale : courbe + à retenir + stats du mois. Sans courbe (moins de
                    2 relevés), pas de grand cadre vide : le chiffre est déjà dans « Abonnés ». */}
                <DashPanel className="flex flex-col xl:col-span-8">
                  {totalPts.length >= 2 ? (
                  <div className="px-5 pb-3 pt-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="text-[30px] font-semibold leading-none tracking-tight tabular-nums">{followersNow ? fmtCompact(followersNow) : "—"}</div>
                        <div className="mt-2 text-[13px] text-muted-foreground">
                          {t("Abonnés cumulés")}{followerSeries.platforms.length > 1 ? ` · ${t("{n} réseaux", { n: followerSeries.platforms.length })}` : ""}
                        </div>
                      </div>
                      <Delta value={followersDelta} suffix={t("vs relevé préc.")} />
                    </div>
                    <div className="mt-4">
                      <Suspense fallback={<div className="h-[240px] animate-pulse rounded-xl bg-panel/60" />}>
                        <DashArea points={totalPts} name={t("Abonnés")} format={(n) => fmtCompact(n)} height={240} />
                      </Suspense>
                    </div>
                  </div>
                  ) : mySuivi === null && suiviErr ? (
                    // creator-history en échec : une ligne discrète + Réessayer (sinon « Chargement… » à vie).
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-[12px] text-muted-foreground">
                      <span>{t("Ton évolution n'a pas pu être récupérée.")}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setSuiviErr(false);
                          setSuiviRetry((n) => n + 1);
                        }}
                        className="font-medium text-primary transition-opacity hover:opacity-80"
                      >
                        {t("Réessayer")}
                      </button>
                    </div>
                  ) : null}
                  <div className={cn("grid flex-1 grid-cols-1 divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0", (totalPts.length >= 2 || (mySuivi === null && suiviErr)) && "border-t border-border")}>
                    <div className="px-5 py-5">
                      <DashSectionTitle icon={Sparkles}>{t("À retenir")}</DashSectionTitle>
                      <p className="line-clamp-4 text-[19px] leading-snug text-muted-foreground md:text-[21px]">{insight}</p>
                    </div>
                    <div className="flex flex-col px-5 py-5">
                      <DashSectionTitle icon={BarChart3}>{t("Mes stats du mois")}</DashSectionTitle>
                      <p className="text-[13px] leading-relaxed text-muted-foreground">
                        {t("Envoie les captures de tes 30 derniers jours en début de mois\u00A0: c'est ce qui prouve ton audience aux marques.")}
                      </p>
                      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                        <button type="button" onClick={() => setStatsModalOpen(true)} className="rounded-full bg-primary px-3.5 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90">
                          {t("Envoyer mes stats")}
                        </button>
                      </div>
                    </div>
                  </div>
                </DashPanel>

                {/* Colonne de synthèse : rendez-vous, dernière facture, media kit */}
                <DashPanel className="flex flex-col xl:col-span-4">
                  <div className="px-5 py-5">
                    <DashSectionTitle icon={CalendarDays}>{t("Prochains rendez-vous")}</DashSectionTitle>
                    {upcoming.length === 0 ? (
                      <div className="text-[12px] text-faint">{t("Aucun rendez-vous à venir.")}</div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {/* Un rendez-vous ouvre sa fiche dans le Planning, placé sur son mois ou sa semaine. */}
                        {upcoming.map((e) => (
                          <button
                            key={e.id}
                            type="button"
                            onClick={() => openRdv(e.id)}
                            className="flex w-full items-center gap-3 rounded-xl bg-panel px-3 py-2.5 text-left transition-colors hover:bg-rowhover max-md:min-h-11"
                          >
                            <span className="shrink-0 text-[11px] font-medium tabular-nums text-muted-foreground">
                              {evIso(e).slice(8, 10)}/{evIso(e).slice(5, 7)}
                              {e.time && e.time !== "—" ? ` · ${e.time}` : ""}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{e.title}</span>
                            <ChevronRight className="h-4 w-4 shrink-0 text-faint md:hidden" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="border-t border-border px-5 py-5">
                    <div className="mb-3 text-[13px] text-muted-foreground">{t("Dernière facture")}</div>
                    {lastInv ? (
                      <dl className="flex flex-col gap-2.5 text-[13px]">
                        <div className="flex items-center justify-between gap-3">
                          <dt className="text-muted-foreground">{t("Marque")}</dt>
                          <dd className="truncate font-medium text-foreground">{lastFact?.brand || "—"}</dd>
                        </div>
                        {lastFact?.part != null && (
                          <div className="flex items-center justify-between gap-3">
                            <dt className="text-muted-foreground">{t("Ta part")}</dt>
                            <dd className="font-medium tabular-nums text-foreground">{formatEuro(lastFact.part)}</dd>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-3">
                          <dt className="text-muted-foreground">{t("Statut")}</dt>
                          <dd>
                            <StatusPill tone={invoiceTone(lastInv).tone} size="xs">{t(invoiceTone(lastInv).label)}</StatusPill>
                          </dd>
                        </div>
                      </dl>
                    ) : (
                      <div className="text-[12px] text-faint">{t("Aucune facture pour le moment.")}</div>
                    )}
                    <div className="mt-4">
                      <DashWideLink label={t("Voir mes gains")} onClick={() => setTab("gains")} />
                    </div>
                  </div>
                  <div className="border-t border-border px-5 py-5">
                    <div className="text-[13px] text-muted-foreground">{t("Mon media kit")}</div>
                    <div className="mt-1 text-[12px] text-faint">
                      {mkUnpublished ? t("Ton media kit n'est pas encore publié.") : mkLive === true ? t("Ta page publique, à partager aux marques.") : mkLive === null ? t("Vérification de ta page…") : t("En préparation avec ton agence.")}
                    </div>
                    {mkLive === true && mkUrl && (
                      <div className="mt-3 flex items-center gap-2">
                        <a
                          href={lienInterne(mkUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full bg-muted px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover md:h-9"
                        >
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{t("Voir mon media kit")}</span>
                        </a>
                        {canShare && (
                          <button
                            type="button"
                            onClick={() => shareMediakit(mkUrl)}
                            className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-muted px-3.5 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover md:h-9"
                          >
                            <Share className="h-3.5 w-3.5" /> {t("Partager")}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(mkUrl);
                            toast(t("Lien copié ✓"));
                          }}
                          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground md:h-9 md:w-9"
                          title={t("Copier le lien")}
                          aria-label={t("Copier le lien")}
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </DashPanel>
              </div>


              {/* Tâches, briefs et le globe (touche déco). Téléphone : « Mes tâches » et « Mes
                  briefs » sont cachés, ils répétaient la To-do et « Mes missions » plus haut (plus
                  complètes) ; le globe reste. L'ordinateur ne change pas. */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                <DashPanel className="max-md:hidden">
                  <div className="px-5 py-5">
                    <DashSectionTitle
                      icon={ListChecks}
                      right={openTodos.length > 0 ? <button type="button" onClick={() => setTab("todo")} className="-my-3 px-1 py-3 text-[13px] text-muted-foreground transition-colors hover:text-foreground">{t("Voir tout")}</button> : undefined}
                    >
                      {t("Mes tâches")}
                    </DashSectionTitle>
                    {openTodos.length === 0 ? (
                      <div className="text-[12px] text-faint">{t("Rien à faire pour le moment.")}</div>
                    ) : (
                      // Une ligne ouvre sa tâche (même chemin que « Ta prochaine étape »).
                      openTodos.slice(0, 5).map((td) => (
                        <button
                          key={td.id}
                          type="button"
                          onClick={() => {
                            setTab("todo");
                            setTaskView(td);
                          }}
                          className="flex w-full items-center gap-2.5 border-b border-border py-2 text-left transition-colors last:border-0 hover:text-primary"
                        >
                          <span className="h-4 w-4 shrink-0 rounded-[5px] border border-faint" />
                          <span className="min-w-0 flex-1 truncate text-[13px]">{td.text}</span>
                        </button>
                      ))
                    )}
                  </div>
                </DashPanel>
                <DashPanel className="max-md:hidden">
                  <div className="px-5 py-5">
                    <DashSectionTitle
                      icon={FileText}
                      right={briefs.length > 0 ? <button type="button" onClick={() => setTab("missions")} className="-my-3 px-1 py-3 text-[13px] text-muted-foreground transition-colors hover:text-foreground">{t("Voir tout")}</button> : undefined}
                    >
                      {t("Mes briefs")}
                    </DashSectionTitle>
                    {briefs.length === 0 ? (
                      <div className="text-[12px] text-faint">{t("Aucun brief pour le moment.")}</div>
                    ) : (
                      // Une ligne ouvre la fiche de sa collab (sinon la liste des Collabs).
                      briefs.slice(0, 5).map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            const m = missions.find((x) => x.brief?.id === b.id);
                            if (m) goMission(m);
                            else setTab("missions");
                          }}
                          className="flex w-full items-center gap-3 border-b border-border py-2.5 text-left transition-colors last:border-0 hover:text-primary"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-medium">{b.brand}</span>
                            <span className="block truncate text-[11px] text-muted-foreground">{b.deliverables || t("Livrables à préciser")}</span>
                          </span>
                          <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{frDate(b.due)}</span>
                        </button>
                      ))
                    )}
                  </div>
                </DashPanel>
                <DashPanel className="md:col-span-2 xl:col-span-1">
                  <div className="px-5 py-5">
                    <DashSectionTitle icon={Globe2}>{t("Le monde de TTP")}</DashSectionTitle>
                    <div className="mx-auto w-full max-w-[240px]">
                      <Suspense fallback={<div className="mx-auto aspect-square w-full max-w-[240px] animate-pulse rounded-full bg-panel/50" />}>
                        <GlobeStickers dark={dark} />
                      </Suspense>
                    </div>
                    <div className="mt-1 text-center text-[11px] text-faint">{t("Glisse pour le faire tourner")}</div>
                  </div>
                </DashPanel>
              </div>


            </div>
            );
          })()}

          {isStatsTab(tab) && (
            <Tabs
              label={t("Mes stats")}
              items={STATS_TABS.map((x) => ({ value: x.value, label: t(x.label) }))}
              value={tab}
              onValueChange={(v) => setTab(v as Tab)}
            />
          )}

          {/* Mes stats (id « evolution ») : feed Instagram et chiffres du jour (ig-sync), puis le
              suivi d'engagement de tous ses réseaux (mesures de l'agence, lecture seule). */}
          {tab === "evolution" && (
            <div className="flex flex-col gap-8">
            <IgFeedStats ig={creator?.ig} onConnect={preview ? undefined : () => void connectIg()} connectBusy={igBusy} />
            {/* Preuve pour une marque (2026-12-01) : le même PDF que l'agence sort de la fiche (src/lib/igStatsExport.ts). */}
            {hasPrivateStats(creator?.ig) && (
              <div className="flex flex-col gap-3 rounded-[22px] bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="text-[16px] font-semibold text-foreground">{t("Une marque te demande une preuve de tes stats ?")}</div>
                  <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">{t("Un PDF propre aux couleurs de TTP : tes chiffres sur 28 jours, ton audience et tes meilleurs posts, donnés par Instagram.")}</p>
                </div>
                <IgStatsExportButton big name={titleCase(name)} ig={creator?.ig} />
              </div>
            )}
            {/* Part de posts sponsorisés (lot 6) : au-delà de 30 %, l'engagement baisse en général. */}
            {sponso && (
              <div className={cn("rounded-[22px] border p-5 shadow-sm", sponso.pct > SPONSO_MAX ? "border-wait/40 bg-wait-soft" : "border-border bg-surface")}>
                <div className="text-[16px] font-semibold text-foreground">
                  {t("{n} posts sponsorisés sur tes {total} derniers ({pct} %)", { n: sponso.sponso, total: sponso.total, pct: sponso.pct })}
                </div>
                <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">
                  {sponso.pct > SPONSO_MAX
                    ? t("C'est beaucoup : au-delà de 30 %, ta communauté décroche souvent. Glisse plus de contenus perso entre deux collabs, tes prochaines collabs marcheront mieux.")
                    : t("Bon équilibre : garde au moins 2 contenus perso pour 1 sponsorisé, c'est ce qui garde ta communauté engagée.")}
                </p>
              </div>
            )}
            {suiviErr ? (
              <div className="rounded-[22px] bg-surface p-8 text-center">
                <div className="text-sm font-medium text-foreground">{t("Chargement impossible")}</div>
                <p className="mt-1 text-xs text-muted-foreground">{t("Ton évolution n'a pas pu être récupérée.")}</p>
                <button
                  type="button"
                  onClick={() => {
                    setSuiviErr(false);
                    setSuivi(null);
                    setSuiviRetry((n) => n + 1);
                  }}
                  className="mt-3 rounded-full border border-border px-4 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
                >
                  {t("Réessayer")}
                </button>
              </div>
            ) : mySuivi === null ? (
              <AnimatedBadge status="loading" size="sm">
                {t("Chargement de ton évolution…")}
              </AnimatedBadge>
            ) : (
              <div className="flex flex-col gap-4">
                <h3 className="-mb-1 px-1 text-[15px] font-semibold text-foreground">{t("Tous tes réseaux")}</h3>
                {mySuivi.length > 0 && (
                  <Suspense fallback={<div className="h-[320px] animate-pulse rounded-2xl bg-panel/50" />}>
                    <CreatorStatsCard entries={mySuivi} />
                  </Suspense>
                )}
                {followerSeries.points.length >= 2 && (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-3 px-1">
                      <div>
                        <div className="text-sm font-semibold text-foreground">{t("Évolution des abonnés")}</div>
                        <div className="mt-0.5 text-[11px] text-faint">{t("D'après les mesures de ton agence")}</div>
                      </div>
                      <div className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">{fmtCompact(followerSeries.lastTotal)}</div>
                    </div>
                    {followerGlassGrid}
                  </div>
                )}
                <SuiviPanel entries={mySuivi} lockedCreator={name} />
              </div>
            )}
            </div>
          )}

          {/* Rapport mensuel : gains, collabs, chiffres et apport de l'agence */}
          {tab === "rapport" && <MonthlyReport name={name} agencyView={!!preview} />}

          {/* Debrief (bilans de campagne de l'agence — lecture seule) */}
          {tab === "debrief" &&
            (debriefErr ? (
              <div className="rounded-[22px] bg-surface p-8 text-center">
                <div className="text-sm font-medium text-foreground">{t("Chargement impossible")}</div>
                <p className="mt-1 text-xs text-muted-foreground">{t("Tes bilans n'ont pas pu être récupérés.")}</p>
                <button
                  type="button"
                  onClick={() => {
                    setDebriefErr(false);
                    setDebriefs(null);
                  }}
                  className="mt-3 rounded-full border border-border px-4 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
                >
                  {t("Réessayer")}
                </button>
              </div>
            ) : myDebriefs === null ? (
              <AnimatedBadge status="loading" size="sm">
                {t("Chargement de tes bilans…")}
              </AnimatedBadge>
            ) : myDebriefs.length === 0 ? (
              <div className="rounded-[22px] bg-surface px-6 py-12 text-center">
                <div className="mx-auto w-fit"><FileCard formatFile="doc" /></div>
                <div className="mt-3 text-sm font-medium text-foreground">{t("Aucun bilan pour l'instant")}</div>
                <p className="mt-1 text-xs text-muted-foreground">{t("Les bilans de tes campagnes apparaîtront ici.")}</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {myDebriefs.map((d, i) => (
                  <article key={i} className="rounded-[22px] bg-surface p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-foreground">{d.brand}</div>
                        {d.period && d.period !== "—" && <div className="mt-0.5 text-[11px] text-faint">{d.period}</div>}
                      </div>
                      {d.roi && d.roi !== "—" && (
                        <span className="shrink-0 rounded-full bg-field px-2.5 py-1 text-[11px] font-semibold text-foreground">ROI {d.roi}</span>
                      )}
                    </div>
                    <div className="mt-2 text-[13px] text-muted-foreground">
                      {d.budget} <span className="text-faint">→</span> <span className="font-semibold text-foreground">{d.revenue}</span>
                    </div>
                    {d.summary && d.summary !== "—" && <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">{d.summary}</p>}
                    {d.highlights?.length > 0 && (
                      <ul className="mt-3 space-y-1.5">
                        {d.highlights.map((h, j) => (
                          <li key={j} className="flex items-start gap-2 text-[13px] text-foreground">
                            <span className="mt-0.5 shrink-0 font-semibold text-signaltext">✓</span>
                            <span className="flex-1">{h}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {d.kpis?.length > 0 && (
                      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {d.kpis.map((k, j) => (
                          <div key={j} className="rounded-xl bg-panel px-3 py-2.5">
                            <div className="text-[10px] font-medium text-muted-foreground">{k.l}</div>
                            <div className="mt-1 text-lg font-semibold leading-none tracking-tight text-foreground">{k.v}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            ))}

          {/* À faire */}
          {tab === "todo" && (
            <CreatorTodos
              todos={todos}
              progressOn={progressOn}
              me={name}
              preview={!!preview}
              mesFichiers={mesFichiers}
              sharedWith={(td) => sharedWithText(td, name, t) || null}
              form={
                <>
                  <InlineForm open={tdOpen} title={t("Nouvelle tâche")} onClose={() => setTdOpen(false)} onSubmit={addTodo}>
                    <TextField label={t("Tâche")} value={tdText} onChange={setTdText} />
                    <AutoGrowTextField label={t("Description")} value={tdDesc} onChange={setTdDesc} placeholder={t("Détaille, le champ s'agrandit tout seul…")} className="min-w-full" />
                    <TextField label={t("Échéance")} type="date" value={tdDue} onChange={setTdDue} />
                    <SelectField label={t("Priorité")} value={tdPrio} onChange={setTdPrio} options={opts.prio} />
                  </InlineForm>
                  <InlineForm open={!!tdEditId} title={t("Modifier la tâche")} onClose={() => setTdEditId(null)} onSubmit={saveEditTodo}>
                    <TextField label={t("Tâche")} value={teText} onChange={setTeText} />
                    <AutoGrowTextField label={t("Description")} value={teDesc} onChange={setTeDesc} className="min-w-full" />
                    <SelectField label={t("Priorité")} value={tePrio} onChange={setTePrio} options={opts.prio} />
                  </InlineForm>
                </>
              }
              onAdd={() => setTdOpen(true)}
              onEdit={(td) => startEditTodo(td)}
              onSetStatus={(td, st) => void setTodoStatus(td, st)}
              onToggleDone={(td) => void markTodo(td, !td.done)}
              onDelete={(td) => void deleteTodo(td)}
              onPatch={patchTodo}
              onUpload={(td, files) => void uploadAttachments(td, files)}
              uploading={attUploading}
              onOpenAttachment={(a) => void openAttachment(a)}
              onRemoveAttachment={(td, path) => void removeAttachment(td, path)}
            />
          )}

          {/* Idées */}
          {tab === "ideas" && (
            <>
              {ideas.length > 0 && (() => {
                const iCnt = (s: string) => ideas.filter((i) => (i.status ?? "À faire") === s).length;
                return (
                  <StatsBento
                    className="mb-5"
                    primary={{ eyebrow: t("Idées publiées"), value: String(iCnt("Publiée")), caption: plural(ideas.length, "sur {n} idée au total.", "sur {n} idées au total.") }}
                    bars={{ label: t("Par statut"), value: t("{n} en cours", { n: iCnt("En cours") }), series: IDEA_STATUS.map((o) => iCnt(o.value)) }}
                    small={{ value: String(iCnt("En cours")), label: t("En cours") }}
                    accent={{ value: String(iCnt("À explorer")), label: t("À explorer"), icon: Sparkles }}
                  />
                );
              })()}
              <PageHeaderRow>
                <div className="text-sm text-muted-foreground">
                  {plural(ideas.length, "{n} idée", "{n} idées")}
                </div>
                <div className="flex items-center gap-2">
                  {ideas.length > 0 && (
                    <Tabs
                      size="sm"
                      label={t("Affichage des idées")}
                      value={ideaView}
                      onValueChange={(v) => setIdeaView(v as "liste" | "colonnes")}
                      items={[
                        { value: "liste", label: t("Liste"), icon: <List className="h-3.5 w-3.5" />, hideLabel: "mobile" },
                        { value: "colonnes", label: t("Colonnes"), icon: <Columns3 className="h-3.5 w-3.5" />, hideLabel: "mobile" },
                      ]}
                    />
                  )}
                  <AddButton navBar label={t("Idée")} onClick={() => setIdOpen(true)} />
                </div>
              </PageHeaderRow>
              <InlineForm open={idOpen} title={t("Nouvelle idée")} onClose={() => setIdOpen(false)} onSubmit={addIdea}>
                <AutoGrowTextField label={t("Idée de contenu")} value={idText} onChange={setIdText} placeholder={t("Décris ton idée, le champ s'agrandit tout seul…")} className="min-w-full" />
              </InlineForm>
              {ideas.length === 0 ? (
                <div className="rounded-[22px] bg-surface p-6 text-sm text-muted-foreground">{t("Aucune idée. Ajoute la première")}</div>
              ) : ideaView === "liste" ? (
                <div className="flex flex-col gap-3">{ideas.map(ideaCard)}</div>
              ) : (
                /* Colonnes par statut (kanban) — défile horizontalement sur mobile. */
                <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 xl:grid-cols-4">
                  {opts.idea.map((s) => {
                    const col = ideas.filter((i) => (i.status ?? "À faire") === s.value);
                    return (
                      <div
                        key={s.value}
                        className="flex w-[78vw] shrink-0 flex-col gap-2 rounded-2xl border border-border bg-panel/50 p-2.5 sm:w-auto sm:shrink"
                      >
                        <div className="flex items-center gap-2 px-1">
                          <span className={"size-2 shrink-0 rounded-full " + s.dot} />
                          <span className="truncate text-[12px] font-medium text-muted-foreground">{s.label}</span>
                          <span className="ml-auto text-[11px] tabular-nums text-faint">{col.length}</span>
                        </div>
                        {col.length === 0 ? (
                          <div className="px-1 pb-1 text-[11px] text-faint">—</div>
                        ) : (
                          col.map(ideaCard)
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
          {/* Contacts du créateur — visibles par l'agence (table partagée, RLS cloisonnée) */}
          {tab === "contacts" && (
            <>
              <PageHeaderRow>
                <div className="text-sm text-muted-foreground">
                  {plural(contacts.length, "{n} contact · visibles par ton agence", "{n} contacts · visibles par ton agence")}
                </div>
                <AddButton navBar label={t("Contact")} onClick={() => setCtOpen(true)} />
              </PageHeaderRow>
              <InlineForm open={ctOpen} title={t("Nouveau contact")} onClose={() => setCtOpen(false)} onSubmit={addContact}>
                <TextField label={t("Marque / société")} value={ctBrand} onChange={setCtBrand} placeholder={t("ex Sephora")} />
                <TextField label={t("Nom du contact")} value={ctPerson} onChange={setCtPerson} placeholder={t("ex Julie Martin")} />
                <TextField label={t("Rôle")} value={ctRole} onChange={setCtRole} placeholder={t("ex Responsable partenariats")} />
                <TextField label={t("Email")} value={ctEmail} onChange={setCtEmail} placeholder={t("ex julie@marque.com")} />
                <TextField label={t("Téléphone")} value={ctPhone} onChange={setCtPhone} placeholder={t("ex 06 12 34 56 78")} />
              </InlineForm>
              <div className="flex flex-col gap-3">
                {contacts.length === 0 ? (
                  <div className="rounded-[22px] bg-surface p-6 text-sm text-muted-foreground">
                    {t("Aucun contact. Ajoute une marque ou une personne que tu connais. Ton agence les verra.")}
                  </div>
                ) : (
                  contacts.map((c) =>
                    ctEditId === c.id ? (
                      <InlineForm key={c.id} open title={t("Modifier le contact")} submitLabel={t("Enregistrer")} onClose={() => setCtEditId(null)} onSubmit={saveContactEdit}>
                        <TextField label={t("Marque / société")} value={ceBrand} onChange={setCeBrand} placeholder={t("ex Sephora")} />
                        <TextField label={t("Nom du contact")} value={cePerson} onChange={setCePerson} placeholder={t("ex Julie Martin")} />
                        <TextField label={t("Rôle")} value={ceRole} onChange={setCeRole} placeholder={t("ex Responsable partenariats")} />
                        <TextField label={t("Email")} value={ceEmail} onChange={setCeEmail} placeholder={t("ex julie@marque.com")} />
                        <TextField label={t("Téléphone")} value={cePhone} onChange={setCePhone} placeholder={t("ex 06 12 34 56 78")} />
                      </InlineForm>
                    ) : (
                      <SwipeRow key={c.id} className="rounded-[22px]" actions={[{ key: "delete", label: t("Supprimer"), icon: Trash2, tone: "red", onClick: () => removeUndoable(setContacts, contacts, c, "contacts", t("Contact supprimé")) }]}>
                        <div
                          onClick={() => setContactView(c)}
                          className="flex cursor-pointer items-center gap-3 rounded-[22px] bg-surface p-4 transition-colors hover:bg-rowhover"
                        >
                          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-panel text-muted-foreground">
                            <Contact className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-semibold text-foreground">{c.brand}</div>
                            <div className="truncate text-xs text-faint">
                              {[c.person && c.person !== "—" ? c.person : "", c.role].filter(Boolean).join(" · ") || "—"}
                            </div>
                            {(c.email || c.phone) && (
                              <>
                                {/* Mobile : email et téléphone sur deux lignes (le téléphone n'est plus coupé) */}
                                {c.email && <div className="truncate text-[11px] text-muted-foreground sm:hidden">{c.email}</div>}
                                {c.phone && <div className="text-[11px] text-muted-foreground sm:hidden">{c.phone}</div>}
                                <div className="hidden truncate text-[11px] text-muted-foreground sm:block">
                                  {[c.email, c.phone].filter(Boolean).join(" · ")}
                                </div>
                              </>
                            )}
                          </div>
                          <div onClick={(e) => e.stopPropagation()}>
                          <ActionMenu
                            items={[
                              {
                                key: "edit",
                                label: t("Modifier"),
                                icon: Pencil,
                                onClick: () => startEditContact(c),
                              },
                              {
                                key: "delete",
                                label: t("Supprimer"),
                                icon: Trash2,
                                danger: true,
                                onClick: () => removeUndoable(setContacts, contacts, c, "contacts", t("Contact supprimé")),
                              },
                            ]}
                          />
                          </div>
                        </div>
                      </SwipeRow>
                    ),
                  )
                )}
              </div>

              {/* Fiche contact (voir + copier) */}
              {contactView && (
                <Overlay className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClose={() => setContactView(null)}>
                  <div className="w-full max-w-sm rounded-[22px] bg-surface p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
                    <div className="mb-4 flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-panel text-muted-foreground"><Contact className="h-4 w-4" /></div>
                        <div className="min-w-0">
                          <div className="truncate text-base font-semibold text-foreground">{contactView.brand}</div>
                          {contactView.person && contactView.person !== "—" && (
                            <div className="truncate text-xs text-faint">{[contactView.person, contactView.role].filter(Boolean).join(" · ")}</div>
                          )}
                        </div>
                      </div>
                      <button type="button" onClick={() => setContactView(null)} className="shrink-0 text-faint transition-colors hover:text-foreground" title={t("Fermer")}>
                        <X className="h-5 w-5" />
                      </button>
                    </div>
                    <div className="flex flex-col gap-2">
                      {contactField(t("Email"), contactView.email)}
                      {contactField(t("Téléphone"), contactView.phone)}
                      {contactField(t("Personne"), contactView.person && contactView.person !== "—" ? contactView.person : null)}
                      {contactField(t("Rôle"), contactView.role)}
                      {!contactView.email && !contactView.phone && !contactView.role && (!contactView.person || contactView.person === "—") && (
                        <div className="rounded-lg bg-panel px-3 py-4 text-center text-xs text-muted-foreground">{t("Aucune info supplémentaire.")}</div>
                      )}
                    </div>
                  </div>
                </Overlay>
              )}
            </>
          )}

          {/* Missions : collabs (étape sur 11) + briefs, en liste ; un tap ouvre la fiche */}
          {/* Ce que tu ne peux pas faire en ce moment (2026-12-01) : exclusivités et droits accordés en cours (src/lib/creatorEngagements.ts). */}
          {tab === "missions" && !openMission && engagements.length > 0 && (
            <section className="mb-4 rounded-[22px] bg-surface p-5">
              <h2 className="text-[16px] font-semibold text-foreground">{t("À garder en tête avant d'accepter une collab")}</h2>
              <div className="mt-2 flex flex-col">
                {engagements.map((e, i) => (
                  <div key={e.kind + e.id} className={cn("flex items-start gap-3 py-3", i > 0 && "border-t border-border")}>
                    <span className={cn("mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold", e.kind === "exclu" ? "bg-danger/10 text-dangertext" : "bg-field text-foreground")}>
                      {e.kind === "exclu" ? "!" : brandInitial(e.brand)}
                    </span>
                    <div className="min-w-0 flex-1 text-[14px] leading-relaxed">
                      {e.kind === "exclu" ? (
                        <>
                          <div className="font-semibold text-foreground">{t("Exclusivité {brand}", { brand: e.brand })}</div>
                          <div className="text-muted-foreground">
                            {e.avoid.length
                              ? t("Pas de collab avec : {names}.", { names: e.avoid.join(", ") })
                              : e.scope
                                ? t("Pas de collab avec une autre marque du secteur {scope}.", { scope: e.scope })
                                : t("Pas de collab avec une marque concurrente.")}{" "}
                            {e.end ? t("Jusqu'au {date}.", { date: fmtDay(e.end, locale) }) : t("Sans date de fin.")}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="font-semibold text-foreground">{t("{brand} peut réutiliser ton contenu", { brand: e.brand })}</div>
                          <div className="text-muted-foreground">
                            {[e.type, e.content].filter(Boolean).join(" · ")}
                            {e.type || e.content ? ". " : ""}
                            {e.end ? t("Jusqu'au {date}.", { date: fmtDay(e.end, locale) }) : t("Sans date de fin.")}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{t("Une marque te contacte en direct ? Parles-en à ton agence avant de dire oui.")}</p>
            </section>
          )}
          {tab === "missions" && !openMission && (
            <StaticFolderTabs
              label={t("Missions, gifting et discussions")}
              orderKey="cs-missions"
              items={[
                { value: "missions", label: t("Collabs"), count: missions.filter((m) => !m.done).length, tone: "blue" },
                { value: "gifting", label: t("Gifting"), count: gifts.length, tone: "pink" },
                { value: "discussions", label: t("En discussion"), count: discussions?.length ?? 0, tone: "orange" },
              ]}
              value={missionTab}
              onValueChange={(v) => setMissionTab(normalizeMissionTab(v))}
            >
            {missionTab === "gifting" ? giftingBlock : missionTab === "discussions" ? (
              discussions === null ? (
                <SkeletonList count={2} label={t("Chargement")} />
              ) : discussions.length === 0 ? (
                <div className="rounded-[20px] bg-surface px-6 py-10 text-center">
                  <div className="text-[16px] font-semibold text-foreground">{t("Rien en discussion pour l'instant.")}</div>
                  <p className="mt-1 text-[15px] text-muted-foreground">{t("Ton agence te prévient dès qu'une marque s'intéresse.")}</p>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {discussions.map((d) => (
                    <div key={d.id} className="flex items-start gap-3 rounded-[20px] bg-surface p-4">
                      <IconTile tone="info"><span className="text-[17px] font-semibold">{(d.brand.trim()[0] ?? "?").toUpperCase()}</span></IconTile>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[16px] font-semibold text-foreground" title={d.brand}>{d.brand}</div>
                        <div className="mt-0.5 truncate text-[14px] text-muted-foreground">
                          {[d.deliverables ?? "", d.created_at ? fmtDay(d.created_at, locale) : ""].filter(Boolean).join(" · ") || t("Détails à venir")}
                        </div>
                      </div>
                      <StatusPill tone={d.stage === "Signé" ? "ok" : d.stage === "Négociation" ? "progress" : "closed"} size="xs">{t(discussionStage(d.stage))}</StatusPill>
                    </div>
                  ))}
                </div>
              )
            ) : !(ready.collabs && ready.briefs) ? (
              <SkeletonList count={3} action label={t("Chargement de tes collabs")} />
            ) : missions.length === 0 ? (
              <div className="rounded-[20px] bg-surface px-6 py-10 text-center">
                <IconTile className="mx-auto"><SquareCheckBig /></IconTile>
                <div className="mt-3 text-[16px] font-semibold text-foreground">{t("Pas de collab en cours.")}</div>
                <p className="mt-1 text-[15px] text-muted-foreground">{t("On te prévient dès qu'une marque dit oui.")}</p>
                <button type="button" onClick={() => setTab("mediakit")} className="mt-4 h-11 rounded-full bg-field px-5 text-[15px] font-semibold text-foreground transition-transform duration-200 ease-out active:scale-[0.97]">
                  {t("Voir mon media kit")}
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-6">
                {([
                  { key: "active", label: t("En cours"), rows: missions.filter((m) => !m.done) },
                  { key: "done", label: t("Terminées"), rows: missions.filter((m) => m.done) },
                ] as const).filter((g) => g.rows.length > 0).map((g) => (
                  <section key={g.key}>
                    <h2 className="mb-2 flex items-baseline gap-2 px-1 text-[13px] font-semibold text-muted-foreground">
                      {g.label} <span className="tabular-nums text-faint">{g.rows.length}</span>
                    </h2>
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {g.rows.map((m) => (
                        <MissionCard
                          key={m.id}
                          m={m}
                          isNew={!!m.brief && activity.keys.has(`brief:${m.brief.id}`)}
                          dateText={m.due ? shortDay(m.due) : ""}
                          whenText={m.due && !m.done ? whenText(daysBetweenIso(todayIso, m.due)) : null}
                          late={!m.done && !!m.due && m.due < todayIso}
                          briefRead={briefRead(m)}
                          invoiceDue={!!m.collab && invoiceDue.has(m.collab.id)}
                          onOpen={() => goMission(m)}
                          onAction={(key) => {
                            // Facture et contenu : le sélecteur de fichier s'ouvre dans le clic (sinon bloqué).
                            if (key === "invoice") pickInvoice(m.collab ? { id: m.collab.id, brand: m.brand } : null);
                            else if (key === "content") pickContent(m);
                            else goMission(m);
                          }}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
            </StaticFolderTabs>
          )}

          {/* Fiche mission : la collab vue par le créateur (phases, échéance, brief, script, étapes, contact) */}
          {tab === "missions" && openMission && (() => {
            const m = openMission;
            const b = m.brief;
            const days = m.due ? daysBetweenIso(todayIso, m.due) : null;
            const contact = brandContact(m.brand);
            const st = missionState(m, todayIso);
            // Ton paiement : ses lignes de « Ce qu'on te doit » pour cette collab (même calcul que
            // Gains, src/lib/creatorOwed.ts). Rien avant la facture : le cachet reste caché.
            const pay = owedForCollab(owed, m.collab?.id);
            return (
              <div className="mx-auto flex w-full max-w-[720px] flex-col gap-4">
                {!iosPhone && (
                  <button type="button" onClick={() => setMissionId(null)} className="flex w-fit items-center gap-1 text-[14px] font-semibold text-primary transition-opacity hover:opacity-80">
                    <ArrowLeft className="h-4 w-4" /> {t("Collabs")}
                  </button>
                )}
                <div className="flex items-center gap-3.5">
                  <IconTile tone="info" size="lg">{brandInitial(m.brand)}</IconTile>
                  <div className="min-w-0 flex-1">
                    <h1 className="page-title text-[28px] font-semibold leading-tight tracking-[-0.025em] [overflow-wrap:anywhere]">{m.brand}</h1>
                    {m.title && <div className="mt-0.5 line-clamp-2 text-[15px] text-muted-foreground">{m.title}</div>}
                  </div>
                  <StatusPill tone={st.tone} size="xs" className="self-start">{t(st.label)}</StatusPill>
                </div>

                {/* Où en est la mission : les 5 étapes créateur */}
                <div className="rounded-[20px] bg-surface px-2 py-4">
                  <MissionStages stage={creatorStage(m)} />
                </div>

                {/* Ton paiement : montant net et où en est l'argent, en une phrase datée */}
                {pay && (
                  <div className="rounded-[20px] bg-surface p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <h2 className="text-[18px] font-semibold tracking-[-0.01em]">{t("Ton paiement")}</h2>
                        <HelpTip title={t("Ton paiement")}>
                          {t("Montant net : ce que tu touches, commission déduite. Le détail de tous tes paiements est dans Gains.")}
                        </HelpTip>
                      </div>
                      <span className="whitespace-nowrap text-[22px] font-semibold tracking-tight tabular-nums">{formatEuro(pay.total)}</span>
                    </div>
                    <div className="mt-2 flex flex-col gap-2">
                      {pay.lines.map((l) => {
                        const phrase = owedPhrase(l, (iso) => fmtDay(iso, locale), "collab");
                        const tone = OWED_LABEL[l.status];
                        return (
                          <div key={l.key} className="flex items-start justify-between gap-3">
                            <span className="min-w-0 text-[14px] leading-snug text-muted-foreground">
                              {pay.lines.length > 1 ? `${formatEuro(l.amount)} · ` : ""}
                              {t(phrase.key, phrase.vars)}
                            </span>
                            <StatusPill tone={tone.tone} size="xs" className="shrink-0">{t(tone.pill)}</StatusPill>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Prochaine échéance */}
                {m.due && !m.done && (
                  <div className="rounded-[20px] border-2 border-primary/50 bg-surface p-5">
                    <div className="text-[13px] font-semibold text-muted-foreground">{t("Prochaine échéance")}</div>
                    <div className="mt-1.5 text-[24px] font-semibold leading-tight tracking-[-0.02em] first-letter:uppercase">{whenText(days) ?? shortDay(m.due)}</div>
                    <div className="mt-1 text-[14px] text-muted-foreground first-letter:uppercase">
                      {longDay(m.due)}{m.deliverables ? ` · ${m.deliverables}` : ""}
                    </div>

                  </div>
                )}

                {/* Le brief : livrables, échéance, statut (modifiable) et script du créateur */}
                {b ? (
                  <div className="rounded-[20px] bg-surface p-5">
                    <h2 className="text-[18px] font-semibold tracking-[-0.01em]">{t("Le brief")}</h2>
                    {hasResume(b.resume) && (
                      <div className="mt-3">
                        <BriefBlocks resume={b.resume} dateText={b.due ? shortDay(toISODate(b.due) || b.due) : ""} />
                      </div>
                    )}
                    {/* Le brief complet de la marque (PDF déposé par l'agence) */}
                    {(() => {
                      const pdf = briefPdfDoc(b, briefs, docs) as Doc | null;
                      return pdf ? (
                        <button
                          type="button"
                          onClick={() => openDocFile(pdf)}
                          className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-field px-4 text-[15px] font-semibold text-foreground transition-transform duration-200 ease-out active:scale-[0.98]"
                        >
                          <FileText className="h-4 w-4" /> {t("Brief complet")}
                        </button>
                      ) : null;
                    })()}
                    <dl className="mt-3 flex flex-col gap-2.5 text-[14px]">
                      <div className="flex items-start justify-between gap-3">
                        <dt className="shrink-0 text-muted-foreground">{t("Livrables")}</dt>
                        <dd className="min-w-0 text-right font-medium text-foreground [overflow-wrap:anywhere]">{b.deliverables || t("Livrables à préciser")}</dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-muted-foreground">{t("Échéance")}</dt>
                        <dd className="font-medium tabular-nums text-foreground">{toISODate(b.due) ? shortDay(toISODate(b.due)) : frDate(b.due)}</dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-muted-foreground">{t("Statut")}</dt>
                        <dd className="w-[150px] max-w-[60%]">
                          <StatusSelect value={briefKey(b.status ?? "attente")} options={opts.brief} onChange={(v) => setBriefStatus(b.id, v)} />
                        </dd>
                      </div>
                    </dl>

                    {/* « J'ai lu » puis le concept proposé (SQL 2026-11-23 ; caché avant) */}
                    {concepts !== null && (() => {
                      const c = concepts[b.id] ?? null;
                      const cs = conceptState(c);
                      return (
                        <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[14px] text-muted-foreground">{t("Lecture")}</span>
                            {c?.read_at ? (
                              <span className="flex items-center gap-1.5 text-[14px] font-medium text-foreground">
                                <Check className="h-4 w-4 text-muted-foreground" /> {t("Lu le {date}", { date: fmtDay(c.read_at, locale) })}
                              </span>
                            ) : preview ? (
                              // Aperçu agence : jamais « J'ai lu » à la place du créateur.
                              <span className="text-[14px] text-muted-foreground">{t("Pas encore lu")}</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void readBrief(b)}
                                className="flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-[14px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                              >
                                <Eye className="h-4 w-4" /> {t("J'ai lu")}
                              </button>
                            )}
                          </div>
                          <div>
                            <div className="mb-2 flex items-center justify-between gap-3">
                              <span className="text-[12px] font-medium text-muted-foreground">{t("Mon concept")}</span>
                              {cs !== "aucun" && conceptFor !== b.id && (
                                <StatusPill tone={cs === "valide" ? "ok" : "wait"} size="xs">{cs === "valide" ? t("Validé") : t("En attente")}</StatusPill>
                              )}
                            </div>
                            {conceptFor === b.id ? (
                              <div className="flex flex-col gap-2">
                                <textarea
                                  value={conceptText}
                                  onChange={(e) => setConceptText(e.target.value)}
                                  rows={4}
                                  maxLength={CONCEPT_MAX}
                                  autoFocus
                                  placeholder={t("Ton idée en quelques lignes")}
                                  className="w-full resize-y rounded-[12px] border border-border bg-field px-3 py-2 text-[15px] leading-relaxed outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                                />
                                <input
                                  type="url"
                                  inputMode="url"
                                  value={conceptLink}
                                  onChange={(e) => setConceptLink(e.target.value)}
                                  placeholder={t("Lien (facultatif)")}
                                  className="h-10 w-full rounded-[12px] border border-border bg-field px-3 text-[15px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                                />
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void sendConcept(b)}
                                    className="flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-[14px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                                  >
                                    <Check className="h-4 w-4" /> {t("Envoyer")}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConceptFor(null)}
                                    className="h-10 rounded-full px-4 text-[14px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
                                  >
                                    {t("Annuler")}
                                  </button>
                                </div>
                              </div>
                            ) : cs === "aucun" && preview ? (
                              <span className="text-[14px] text-muted-foreground">{t("Aucun")}</span>
                            ) : cs === "aucun" ? (
                              <button
                                type="button"
                                onClick={() => openConcept(b)}
                                className="flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-[14px] font-semibold text-primary transition-colors hover:bg-rowhover"
                              >
                                <Sparkles className="h-4 w-4" /> {t("Proposer")}
                              </button>
                            ) : (
                              <>
                                <p className="whitespace-pre-wrap rounded-[12px] bg-field px-3 py-2.5 text-[14px] leading-relaxed text-foreground [overflow-wrap:anywhere]">{c?.concept}</p>
                                {c?.concept_link && (
                                  <a href={c.concept_link} target="_blank" rel="noreferrer" className="mt-2 flex w-fit max-w-full items-center gap-1.5 text-[14px] font-semibold text-primary hover:opacity-80">
                                    <ExternalLink className="h-4 w-4 shrink-0" /> <span className="truncate">{t("Ouvrir le lien")}</span>
                                  </a>
                                )}
                                {cs === "propose" && !preview && (
                                  <button
                                    type="button"
                                    onClick={() => openConcept(b)}
                                    className="mt-3 flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-[14px] font-semibold text-primary transition-colors hover:bg-rowhover"
                                  >
                                    <Pencil className="h-4 w-4" /> {t("Modifier")}
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Script écrit par le créateur — visible et exportable par l'agence */}
                    <div className="mt-4 border-t border-border pt-4">
                      {briefScriptId === b.id ? (
                        <div className="flex flex-col gap-2">
                          <span className="text-[12px] font-medium text-muted-foreground">{t("Mon script")}</span>
                          <textarea
                            value={briefScriptText}
                            onChange={(e) => setBriefScriptText(e.target.value)}
                            rows={7}
                            autoFocus
                            placeholder={t("Écris ton script ici…\n\nHook :\nCorps :\nCall to action :")}
                            className="w-full resize-y rounded-[12px] border border-border bg-field px-3 py-2 text-[15px] leading-relaxed outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => saveBriefScript(b.id)}
                              className="flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-[14px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                            >
                              <Check className="h-4 w-4" /> {t("Enregistrer")}
                            </button>
                            <button
                              type="button"
                              onClick={() => setBriefScriptId(null)}
                              className="h-10 rounded-full px-4 text-[14px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
                            >
                              {t("Annuler")}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="mb-2 text-[12px] font-medium text-muted-foreground">{t("Mon script")}</div>
                          {b.consignes ? (
                            <p className="mb-3 whitespace-pre-wrap rounded-[12px] bg-field px-3 py-2.5 text-[14px] leading-relaxed text-foreground [overflow-wrap:anywhere]">{b.consignes}</p>
                          ) : (
                            <p className="mb-3 text-[13px] text-muted-foreground">{t("Ton agence le voit dès que tu l'enregistres.")}</p>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setBriefScriptId(b.id);
                              setBriefScriptText(b.consignes ?? "");
                            }}
                            className="flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-[14px] font-semibold text-primary transition-colors hover:bg-rowhover"
                          >
                            <Pencil className="h-4 w-4" /> {b.consignes ? t("Modifier mon script") : t("Écrire mon script")}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-[20px] border border-dashed border-border bg-surface p-5 text-[14px] text-muted-foreground">
                    {t("Le brief de cette collab arrive bientôt : ton agence te le transmet.")}
                  </div>
                )}

                {/* Envoyer mon contenu : tant que la mission n'est pas publiée. La limite du stockage
                    (25 Mo par fichier, src/lib/depotFichier.ts) est dite avant l'envoi. */}
                {!m.done && creatorStage(m) >= 0 && creatorStage(m) <= 2 && (
                  <div className="flex flex-col items-center gap-2">
                    <button
                      type="button"
                      onClick={() => pickContent(m)}
                      disabled={!!contentUp && !contentUp.done}
                      className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-[16px] font-semibold text-primary-foreground shadow-sm transition-transform duration-200 ease-out active:scale-[0.98] disabled:opacity-50"
                    >
                      <Upload className="h-5 w-5" /> {t("Envoyer mon contenu")}
                    </button>
                    <p className="text-center text-[13px] text-muted-foreground">{t("{max} Mo au plus par fichier", { max: DOCUMENTS_MAX_MO })}</p>
                  </div>
                )}

                {/* Ta publication : lien du post, puis stats à 7 jours (table collab_posts, SQL 2026-11-23 ; caché avant) */}
                {posts !== null && m.collab && (() => {
                  const collabId = m.collab.id;
                  const mine = posts.filter((p) => p.collab_id === collabId);
                  return (
                    <div className="rounded-[20px] bg-surface p-5">
                      <div className="flex items-center gap-1.5">
                        <h2 className="text-[18px] font-semibold tracking-[-0.01em]">{t("Ta publication")}</h2>
                        <HelpTip title={t("Ta publication")}>
                          {t("Colle le lien de ton post dès qu'il est en ligne, puis tes chiffres 7 jours après. Ton agence s'en sert pour le bilan de la marque.")}
                        </HelpTip>
                      </div>
                      {mine.map((p) => {
                        const due = statsDueDay(p.created_at);
                        const withStats = hasStats(p);
                        const figures = POST_METRICS.filter(({ key }) => typeof p[key] === "number")
                          .map(({ key, label }) => `${fmtCompact(p[key] as number)} ${t(label).toLowerCase()}`)
                          .join(" · ");
                        return (
                          <div key={p.id} className="mt-3 border-t border-border pt-3">
                            <div className="flex items-center gap-2.5">
                              <PlatformIcon platform={p.platform ?? ""} className="h-4 w-4 shrink-0 text-muted-foreground" />
                              <a href={p.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-[15px] font-semibold text-primary hover:opacity-80">
                                {t(platformLabel(p.platform))}
                              </a>
                              <StatusPill tone={withStats ? "ok" : "wait"} size="xs">
                                {withStats ? t("Stats envoyées") : due ? t("Stats le {date}", { date: fmtDay(due, locale) }) : t("Stats à envoyer")}
                              </StatusPill>
                            </div>
                            {withStats && statsFor !== p.id && <div className="mt-1.5 text-[13px] text-muted-foreground">{figures}</div>}
                            {statsFor === p.id ? (
                              <div className="mt-3 flex flex-col gap-2">
                                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                                  {POST_METRICS.map(({ key, label }) => {
                                    // Clavier texte (le pavé décimal de l'iPhone n'a ni K ni M) ;
                                    // « 12,5 » sans K/M est signalé sous le champ et bloque l'envoi.
                                    const raw = statsForm[key].trim();
                                    const ambigu = metricAmbigu(raw);
                                    return (
                                      <label key={key} className="flex flex-col gap-1">
                                        <span className="text-[12px] font-medium text-muted-foreground">{t(label)}</span>
                                        <input
                                          inputMode="text"
                                          autoCapitalize="off"
                                          autoCorrect="off"
                                          autoComplete="off"
                                          spellCheck={false}
                                          placeholder={key === "views" ? t("ex. 12,5K") : undefined}
                                          aria-invalid={ambigu || undefined}
                                          value={statsForm[key]}
                                          onChange={(e) => setStatsForm((f) => ({ ...f, [key]: e.target.value }))}
                                          className={cn(
                                            "h-10 w-full rounded-[12px] border border-border bg-field px-3 text-[15px] tabular-nums outline-none placeholder:text-faint focus:border-primary focus:ring-2 focus:ring-primary/15",
                                            ambigu && "border-danger focus:border-danger focus:ring-danger/15",
                                          )}
                                        />
                                        {ambigu && (
                                          <span role="alert" className="text-[12px] leading-snug text-dangertext">
                                            {t("{value} {field} ? Tape {value}K si c'est des milliers", { value: raw, field: t(label).toLowerCase() })}
                                          </span>
                                        )}
                                      </label>
                                    );
                                  })}
                                </div>
                                <label className="flex h-10 w-fit max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-border px-4 text-[14px] font-semibold text-foreground transition-colors hover:bg-rowhover">
                                  <ImageIcon className="h-4 w-4 shrink-0" />
                                  <span className="truncate">{statsCapture ? statsCapture.name : t("Joindre une capture")}</span>
                                  <input type="file" accept="image/*" className="hidden" onChange={(e) => setStatsCapture(e.target.files?.[0] ?? null)} />
                                </label>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void savePostStats(p, m)}
                                    disabled={postBusy || POST_METRICS.some(({ key }) => metricAmbigu(statsForm[key]))}
                                    className="flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-[14px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                                  >
                                    <Check className="h-4 w-4" /> {postBusy ? t("Envoi…") : t("Enregistrer")}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setStatsFor(null)}
                                    className="h-10 rounded-full px-4 text-[14px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
                                  >
                                    {t("Annuler")}
                                  </button>
                                </div>
                              </div>
                            ) : preview ? null : (
                              <button
                                type="button"
                                onClick={() => openPostStats(p)}
                                className="mt-2 flex h-9 items-center gap-1.5 rounded-full border border-border px-4 text-[14px] font-semibold text-primary transition-colors hover:bg-rowhover"
                              >
                                <BarChart3 className="h-4 w-4" /> {withStats ? t("Modifier") : t("Saisir les stats")}
                              </button>
                            )}
                          </div>
                        );
                      })}
                      {preview ? (
                        // Aperçu agence : lecture seule (le lien et les stats viennent du créateur).
                        !mine.length && <p className="mt-3 text-[14px] text-muted-foreground">{t("Aucun")}</p>
                      ) : (
                      <div className={cn("flex items-center gap-2", mine.length ? "mt-4 border-t border-border pt-4" : "mt-3")}>
                        <input
                          type="url"
                          inputMode="url"
                          value={postUrl}
                          onChange={(e) => setPostUrl(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && void sendPostLink(m)}
                          placeholder={mine.length ? t("Lien d'un autre post") : t("Lien de ton post")}
                          className="h-10 min-w-0 flex-1 rounded-[12px] border border-border bg-field px-3 text-[15px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                        />
                        <button
                          type="button"
                          onClick={() => void sendPostLink(m)}
                          disabled={postBusy || !postUrl.trim()}
                          className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 text-[14px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                        >
                          <Share2 className="h-4 w-4" /> {t("Envoyer")}
                        </button>
                      </div>
                      )}
                    </div>
                  );
                })()}

                {/* Contact de la marque (tes contacts) */}
                {contact && (
                  <div className="rounded-[20px] bg-surface p-5">
                    <h2 className="text-[18px] font-semibold tracking-[-0.01em]">{t("Ton contact chez {brand}", { brand: m.brand })}</h2>
                    <div className="mt-1 text-[14px] text-muted-foreground">
                      {[contact.person && contact.person !== "—" ? contact.person : null, contact.role].filter(Boolean).join(" · ") || m.brand}
                    </div>
                    {(contact.email || contact.phone) && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {contact.email && (
                          <a href={`mailto:${contact.email}`} className="flex h-10 min-w-0 items-center gap-1.5 rounded-full bg-field px-4 text-[14px] font-medium text-foreground transition-colors hover:bg-rowhover">
                            <Mail className="h-4 w-4 shrink-0" /> <span className="truncate">{contact.email}</span>
                          </a>
                        )}
                        {contact.phone && (
                          <a href={`tel:${contact.phone.replace(/\s/g, "")}`} className="flex h-10 items-center gap-1.5 rounded-full bg-field px-4 text-[14px] font-medium tabular-nums text-foreground transition-colors hover:bg-rowhover">
                            {contact.phone}
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Paiement : la facture, seulement si elle est vraiment attendue (ni facture de
                    l'agence, ni dépôt de sa part : invoiceDepositDue, comme « Ta prochaine étape ») */}
                {m.collab && invoiceDue.has(m.collab.id) && (
                  <div className="flex flex-col items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => pickInvoice(m.collab ? { id: m.collab.id, brand: m.brand } : null)}
                      disabled={invUploading}
                      className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-[16px] font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      <Upload className="h-5 w-5" /> {invUploading ? t("Envoi…") : t("Déposer ma facture")}
                    </button>
                    <p className="text-center text-[13px] text-muted-foreground">{t("Dépose-la, ton agence la reçoit aussitôt.")}</p>
                  </div>
                )}
              </div>
            );
          })()}

          {tab === "gifting" && giftingBlock}

          {/* Planning — même calendrier que l'espace agence */}
          {tab === "planning" && (
            <EventCalendar
              events={[
                ...(events.map((e) => ({ id: e.id, date: e.date ?? "", time: e.time && e.time !== "—" ? e.time : "", title: e.title, type: e.type, who: titleCase(e.who ?? name), description: e.description ?? null })) as CalEv[]),
                // Échéances superposées en lecture seule, comme le Planning agence :
                // SES briefs (date = due) et SES factures non payées (date = échéance).
                ...briefs.flatMap((b): CalEv[] => {
                  const date = toISODate(b.due);
                  return date ? [{ id: `brief:${b.id}`, date, time: "", title: (b.brand ?? "").trim() || t("Brief"), type: "deadline", who: titleCase(name), kind: "brief" }] : [];
                }),
                ...invoices.flatMap((iv, i): CalEv[] => {
                  const status = String(iv.status ?? "");
                  const date = toISODate(iv.date);
                  if (!date || status === "payee" || status === "brouillon" || status === "annulee") return [];
                  const ref = String(iv.ref ?? "").trim();
                  const party = String(iv.party ?? "").trim();
                  const title = [ref ? t("Facture {ref}", { ref }) : t("Facture"), party].filter(Boolean).join(" · ");
                  return [{ id: `facture:${ref}:${i}`, date, time: "", title, type: "deadline", who: titleCase(name), kind: "facture" }];
                }),
                // Fin de son contrat, fin de ses exclusivités, son anniversaire.
                ...[...contractEcheances(myEcheances.contrats), ...excluEcheances(myEcheances.exclusivites)].map(
                  ({ id, date, kind, label }): CalEv => ({ id, date, kind, time: "", type: "deadline", who: titleCase(name), title: t(label) || (kind === "contrat" ? t("Contrat") : t("Exclusivité")) }),
                ),
                ...birthdayEcheances(creator ? [{ name, birth: creator.birth }] : [], todayISO()).map(
                  ({ id, date, kind }): CalEv => ({ id, date, kind, time: "", type: "deadline", who: titleCase(name), title: t("Ton anniversaire") }),
                ),
              ]}
              onNavigate={(kind) =>
                setTab(kind === "brief" ? "briefs" : kind === "facture" ? "facturation" : kind === "contrat" || kind === "exclu" ? "documents" : kind === "anniv" ? "infos" : "todo")
              }
              creators={[]}
              focusId={planningFocus}
              onFocusDone={() => setPlanningFocus(null)}
              // Évènement partagé (« A, B ») : la RLS refuserait l'écriture → lecture seule.
              isReadOnly={(e) => (e.who ?? "").includes(",")}
              // « Avec qui » imposé : la créatrice ne peut pas se retirer de son propre évènement.
              fixedWho={name}
              onCreate={async (e) => {
                if (!e.title.trim()) {
                  toast(t("Renseigne le titre"));
                  return false;
                }
                const dateVal = e.date && e.date.trim() ? e.date : todayISO();
                const day = Number(dateVal.split("-")[2]) || 1;
                const description = e.description ?? null;
                const created = await dbInsert("events", {
                  day,
                  date: dateVal,
                  time: e.time || "—",
                  title: e.title,
                  type: e.type,
                  who: name,
                  description,
                  source: src, // « creator » → notif cloche « Nouvel évènement d'un créateur »
                  sort_order: events.length + 1,
                });
                if (!created) {
                  toast(t("Ça n'a pas marché. Réessaie dans un instant."));
                  return false;
                }
                setEvents([{ id: String((created as { id: string }).id), date: dateVal, day, time: e.time || "—", title: e.title, type: e.type, who: name, description }, ...events]);
                if (preview) notifyCreator("event", name, e.title);
                else notifyAgency("evenement", name, e.title); // push immédiat côté agence
                toast(t("Événement ajouté ✓"));
                return true;
              }}
              onUpdate={async (id, patch) => {
                const orig = events.find((r) => r.id === id);
                if (!orig || (orig.who ?? "").includes(",")) return false;
                const dbPatch: Record<string, unknown> = { ...patch };
                delete dbPatch.who; // jamais modifié depuis l'espace créateur
                // Description inchangée → non envoyée (évite d'écraser celle de l'agence / Google).
                if ((patch.description ?? "") === (orig.description ?? "").trim()) delete dbPatch.description;
                if (patch.date) dbPatch.day = Number(patch.date.split("-")[2]) || 1;
                if (await dbUpdate("events", id, dbPatch)) {
                  setEvents((prev) => prev.map((r) => (r.id === id ? ({ ...r, ...dbPatch } as Ev) : r)));
                  toast(t("Événement modifié ✓"));
                  return true;
                }
                toast(t("Ça n'a pas marché. Réessaie dans un instant."));
                return false;
              }}
              onDelete={async (id) => {
                if ((events.find((r) => r.id === id)?.who ?? "").includes(",")) return false;
                if (await dbDelete("events", id)) {
                  setEvents((prev) => prev.filter((r) => r.id !== id));
                  toast(t("Supprimé"));
                  return true;
                }
                toast(t("Ça n'a pas marché. Réessaie dans un instant."));
                return false;
              }}
            />
          )}

          {/* Ma feuille de route — partagée par l'agence (lecture) + report de cadence */}
          {tab === "roadmap" && <CreatorRoadmap name={name} preview={!!preview} />}

          {tab === "mails" && (
            mailsOn ? (
              <Suspense fallback={null}>
                <CreatorMailbox key={mailOpen.n} creator={name} mode={preview ? "preview" : "creator"} alias={mailAlias} aliases={mailAliases} initialThreadId={mailOpen.thread} onThreadOpen={setMailThreadOpen} />
              </Suspense>
            ) : (
              <div className="rounded-[22px] bg-surface p-6 text-sm text-muted-foreground">
                {t("Ta boîte mail n'est pas encore activée. Ton agence s'en occupe.")}
              </div>
            )
          )}

          {/* Media kit — la créatrice consulte SA page publique générée */}
          {tab === "mediakit" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] bg-surface p-4">
                <div className="min-w-0">
                  <div className="text-sm font-semibold">{t("Mon media kit")}</div>
                  <div className="mt-0.5 text-[11px] text-faint">
                    {mkUnpublished
                      ? t("Ton media kit n'est pas encore publié")
                      : mkLive === true
                        ? t("Ta page publique, à partager aux marques")
                        : mkLive === null
                          ? t("Vérification de ta page…")
                          : t("En préparation avec ton agence")}
                  </div>
                </div>
                {mkLive === true && mkUrl && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(mkUrl);
                        toast(t("Lien copié ✓"));
                      }}
                      className="grid h-11 w-11 place-items-center rounded-full bg-panel text-faint transition-colors hover:bg-rowhover hover:text-foreground md:h-9 md:w-9"
                      title={t("Copier le lien")}
                      aria-label={t("Copier le lien")}
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    {canShare && (
                      <button
                        type="button"
                        onClick={() => shareMediakit(mkUrl)}
                        className="flex h-11 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-rowhover md:h-9"
                      >
                        <Share className="h-3.5 w-3.5" /> {t("Partager")}
                      </button>
                    )}
                    {creator?.mediakit?.ugc?.enabled && (
                      <a
                        href={lienInterne(`${mkUrl}ugc/`)}
                        target="_blank"
                        rel="noreferrer"
                        className="flex h-11 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground md:h-9"
                      >
                        <Sparkles className="h-3.5 w-3.5" /> {t("Kit UGC")}
                      </a>
                    )}
                    <a
                      href={lienInterne(mkUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex h-11 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 md:h-9"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> {t("Ouvrir")}
                    </a>
                  </div>
                )}
              </div>

              {/* Aperçu intégré de la page publique (le bouton « Télécharger en PDF »
                  vit dans la page elle-même — pas de lien PDF en dur, il est versionné). */}
              {mkLive === true && mkUrl ? (
                <div className="overflow-hidden rounded-[22px] bg-surface">
                  {/* Desktop : iframe pleine largeur. Mobile : rendu paysage « ordinateur » mis à l'échelle. */}
                  <iframe title={t("Mon media kit")} src={mkUrl} className="hidden h-[68vh] w-full bg-white md:block" />
                  <div className="md:hidden">
                    <ScaledPreview src={mkUrl} title={t("Mon media kit")} height="60vh" />
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-border bg-surface px-6 py-12 text-center">
                  <ImageIcon className="mx-auto h-8 w-8 text-faint" />
                  <div className="mt-3 text-sm font-medium text-foreground">
                    {mkUnpublished ? t("Ton media kit n'est pas encore publié") : mkLive === null ? t("Vérification de ta page…") : t("Media kit en préparation")}
                  </div>
                  <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
                    {t("Ton agence prépare ta page. Elle s'affichera ici dès qu'elle sera en ligne.")}
                  </p>
                </div>
              )}

              {/* Fichiers media kit déposés par l'agence (PDF / liens) */}
              {docs.filter((d) => d.type === "mediakit").length > 0 && (
                <div className="overflow-hidden rounded-[22px] bg-surface">
                  <div className="border-b border-border px-4 py-2.5 text-[11px] font-medium text-muted-foreground">
                    {t("Fichiers déposés par l'agence")}
                  </div>
                  {docs
                    .filter((d) => d.type === "mediakit")
                    .map((doc, i) => (
                      <div key={doc.id} className={"flex items-center gap-3 px-4 py-3 " + (i > 0 ? "border-t border-border" : "")}>
                        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo/15 text-indigo">
                          <FileText className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold">{doc.name}</div>
                          <div className="truncate text-xs text-faint">{doc.size ?? ""}</div>
                        </div>
                        {doc.path && (
                          <button
                            type="button"
                            onClick={() => openDocFile(doc)}
                            className="flex shrink-0 items-center gap-1.5 rounded-full border border-border px-3 py-2 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
                          >
                            <ExternalLink className="h-3.5 w-3.5" /> {t("Ouvrir")}
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* Documents */}
          {tab === "documents" && (
            docs.length === 0 ? (
              <div className="rounded-[22px] bg-surface p-6 text-sm text-muted-foreground">{t("Ton agence déposera ici tes documents (contrats, media kit…).")}</div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {docs.map((doc) => (
                  <div key={doc.id} className="flex items-center gap-4 rounded-[22px] bg-surface px-4 py-3 transition-colors hover:bg-rowhover">
                    <div className="shrink-0 self-center pr-1"><FileCard formatFile={fileFormatOf(doc.name, doc.type)} /></div>
                    <button type="button" onClick={() => openDocFile(doc)} className="min-w-0 flex-1 text-left" title={t("Ouvrir / télécharger")}>
                      <div className="truncate text-sm font-semibold text-foreground hover:underline">{doc.name}</div>
                      <div className="truncate text-xs text-faint">{[doc.type === "mediakit" ? t("Media kit") : doc.type && t(doc.type), doc.size].filter(Boolean).join(" · ")}</div>
                    </button>
                    {doc.path && (
                      <button
                        type="button"
                        onClick={() => openDocFile(doc)}
                        title={t("Ouvrir")}
                        aria-label={t("Ouvrir")}
                        className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )
          )}

          {/* Profil : infos, réseaux connectés, préférences (langue, thème), toutes les
              autres rubriques (ex-écran « Plus ») et déconnexion */}
          {tab === "profil" && (
            <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
              <div className="flex items-center gap-4 rounded-[22px] bg-surface p-5">
                <AvatarUpload
                  creatorId={creator?.id}
                  name={name}
                  photoUrl={creator?.photo_url ?? null}
                  size={60}
                  onUploaded={(url) => setCreator((c) => (c ? { ...c, photo_url: url } : c))}
                />
                {/* Un tap sur le nom ouvre « Mes informations » (coordonnées et chiffres). */}
                <button type="button" onClick={() => setTab("infos")} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[22px] font-semibold tracking-[-0.02em]">{titleCase(name)}</span>
                    <span className="block truncate text-[14px] text-muted-foreground">{t("Mes informations")}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-faint" />
                </button>
              </div>

              {/* Gains en tête : ce que la créatrice regarde le plus, sans section d'une seule ligne. */}
              <IosGroup>
                <IosRow icon={TtpGains} label={t("Gains")} onClick={() => setTab("gains")} chevron />
              </IosGroup>

              {/* Le reste de l'espace, rangé par usage, en lignes façon Réglages iOS. Les onglets de la
                  barre du bas (Accueil, Collabs, To-do, Mail) n'y sont pas répétés. */}
              {MENU_GROUPS.map((g) => (
                <IosGroup key={g.id} title={t(g.title)}>
                  {g.items.map((id) => {
                    const it = navTabs.find((x) => x.id === id);
                    if (!it) return null;
                    const fav = shownFavs.includes(it.id);
                    const badge = "badge" in it && it.badge ? (
                      <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-primary px-1.5 text-[12px] font-semibold tabular-nums text-primary-foreground">{it.badge}</span>
                    ) : null;
                    const star = favEdit && isFavorable(it.id) ? (
                      <button
                        type="button"
                        onClick={() => toggleFav(it.id)}
                        aria-pressed={fav}
                        aria-label={fav ? t("Retirer des favoris") : t("Ajouter aux favoris")}
                        className={cn("grid h-11 w-11 shrink-0 place-items-center", fav ? "text-primary" : "text-faint")}
                      >
                        <TtpStar className="h-5 w-5" fill={fav ? "currentColor" : "none"} />
                      </button>
                    ) : null;
                    return <IosRow key={it.id} icon={it.icon} label={it.label} onClick={() => setTab(it.id)} right={star ?? badge ?? undefined} chevron={!star} />;
                  })}
                  {g.id === "chiffres" && <IosRow icon={BarChart3} label={t("Envoyer mes stats")} onClick={() => setStatsModalOpen(true)} />}
                </IosGroup>
              ))}
              {/* Favoris (menu de l'ordinateur et Accueil) : les étoiles n'apparaissent qu'en modification */}
              <div className="-mt-3 flex flex-col px-4">
                <button type="button" onClick={() => setFavEdit((v) => !v)} className="flex min-h-11 items-center self-start text-[15px] font-medium text-primary">
                  {favEdit ? t("Terminé") : t("Modifier les favoris")}
                </button>
                {favEdit && <p className="text-[13px] leading-snug text-muted-foreground">{t("Tes favoris s'affichent sur l'Accueil.")}</p>}
              </div>

              {/* Recommander un créateur (lot 6) : une tâche pour l'agence, prévenue tout de suite. */}
              {!preview && (
                <IosGroup>
                  {!recoOpen ? (
                    <IosRow icon={TtpContacts} label={t("Recommander un créateur")} onClick={() => setRecoOpen(true)} chevron />
                  ) : (
                    <div className="flex flex-col gap-2 px-3.5 py-3">
                      <div className="text-[16px] font-semibold text-foreground">{t("Tu connais un créateur qui devrait nous rejoindre ?")}</div>
                      <input value={recoNom} onChange={(e) => setRecoNom(e.target.value)} placeholder={t("Son nom ou son @")} className="h-11 rounded-xl border border-border bg-field px-3 text-[15px] text-foreground" />
                      <textarea value={recoNote} onChange={(e) => setRecoNote(e.target.value)} rows={2} placeholder={t("Pourquoi lui ou elle ? (facultatif)")} className="rounded-xl border border-border bg-field px-3 py-2 text-[15px] text-foreground" />
                      <div className="flex gap-2">
                        <button type="button" onClick={() => void recommander()} className="h-11 rounded-full bg-foreground px-5 text-[15px] font-semibold text-background">{t("Envoyer à l'agence")}</button>
                        <button type="button" onClick={() => setRecoOpen(false)} className="h-11 rounded-full px-4 text-[15px] text-muted-foreground">{t("Annuler")}</button>
                      </div>
                    </div>
                  )}
                </IosGroup>
              )}

              <IosGroup>
                <IosRow icon={preview ? ArrowLeft : LogOut} label={exitTitle} destructive chevron={false} onClick={exitAction} />
              </IosGroup>
            </div>
          )}

          {/* Mes réseaux (2026-12-01) : une grande carte par réseau, « Connecter » et « Déconnecter » bien visibles. */}
          {tab === "reseaux" && (
            <>
              <div className="mx-auto flex w-full max-w-[720px] flex-col gap-4">
                {networkBlocks}
                <p className="px-1 text-[13px] leading-relaxed text-muted-foreground">
                  {t("Pour tes autres réseaux, envoie une capture de tes statistiques une fois par mois.")}{" "}
                  <button type="button" onClick={() => setStatsModalOpen(true)} className="font-medium text-primary">
                    {t("Envoyer mes stats")}
                  </button>
                </p>
              </div>
            </>
          )}

          {/* Paramètres (2026-12-01) : sortis du Menu, rangés par thème. */}
          {tab === "parametres" && (
            <>
              <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
                <IosGroup title={t("Langue")}>
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3">
                    <span className="text-[16px] text-foreground">{t("Langue de l'espace")}</span>
                    <LangSwitch lang={lang} disabled={!creator} onChange={(l) => void setSpaceLang(l)} />
                  </div>
                </IosGroup>
                <IosGroup title={t("Apparence")}>
                  {/* Propre à cet appareil. Clair par défaut ; Auto suit le réglage du téléphone ou de l'ordinateur. */}
                  <div className="px-3.5 py-3">
                    <Tabs
                      size="sm"
                      fullWidth
                      label={t("Apparence")}
                      value={themeCtx.theme === "noir" || themeCtx.theme === "auto" ? themeCtx.theme : "studio"}
                      onValueChange={(v) => themeCtx.setTheme(v as ThemeChoice)}
                      items={[
                        { value: "studio", label: t("Clair") },
                        { value: "noir", label: t("Sombre") },
                        { value: "auto", label: t("Auto") },
                      ]}
                    />
                  </div>
                </IosGroup>
                <section className="flex flex-col gap-2">
                  <h2 className="px-4 text-[0.8125rem] uppercase tracking-[0.02em] text-muted-foreground">{t("Notifications")}</h2>
                  <PushCard mails={mailsOn} />
                  <RappelsMatin creator={name} preview={!!preview} />
                </section>
                {/* Mot de passe : jamais dans l'aperçu agence, il changerait celui du compte agence. */}
                {!preview && (
                  <section className="flex flex-col gap-2">
                    <h2 className="px-4 text-[0.8125rem] uppercase tracking-[0.02em] text-muted-foreground">{t("Sécurité")}</h2>
                    <PasswordSettings variant="ios" />
                    <DoubleAuthSettings variant="ios" />
                  </section>
                )}
                <IosGroup>
                  <IosRow icon={preview ? ArrowLeft : LogOut} label={exitTitle} destructive chevron={false} onClick={exitAction} />
                </IosGroup>
              </div>
            </>
          )}

          {/* Gains (ex-Facturation) : à recevoir, encaissé, à venir, historique + dépôt de facture.
              Calculs purs : src/lib/creatorGains.ts (le rouge = argent en retard, seulement). */}
          {/* Mes informations : coordonnées + chiffres, modifiables */}
          {tab === "infos" && (
            <div className="flex flex-col gap-4">
              <Card index={0}>
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div className="text-sm font-semibold text-muted-foreground">{t("Tout ce que l'agence a sur toi")}</div>
                  {editing ? (
                    <div className="flex items-center gap-2">
                      {/* Annuler : on quitte sans enregistrer (le formulaire est rechargé depuis la fiche à la prochaine ouverture) */}
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(false);
                          setForm({});
                        }}
                        className="flex h-8 items-center gap-1.5 rounded-full bg-panel px-3 text-xs font-medium text-foreground shadow-sm transition-colors hover:bg-rowhover"
                      >
                        <X className="h-3.5 w-3.5" /> {t("Annuler")}
                      </button>
                      <button
                        type="button"
                        onClick={saveInfos}
                        className="flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-90"
                      >
                        <Check className="h-3.5 w-3.5" /> {t("Enregistrer")}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={startEdit}
                      disabled={!creator}
                      className="flex h-8 items-center gap-1.5 rounded-full bg-panel px-3 text-xs font-medium text-foreground shadow-sm transition-colors hover:bg-rowhover disabled:opacity-50"
                    >
                      <Pencil className="h-3.5 w-3.5" /> {t("Modifier")}
                    </button>
                  )}
                </div>
                {editing ? (
                  <div className="flex flex-col gap-4">
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {editInput(t("Ville"), "ville")}
                      {/* Son propre numéro proposé, sauf quand l'agence modifie la fiche depuis la preview. */}
                      {editInput(t("Téléphone"), "phone", undefined, preview ? "tel" : "telPerso")}
                      {editInput(t("Email perso"), "email", undefined, "email")}
                      {editInput(t("Email pro"), "email_pro", undefined, "email")}
                      {editInput(t("Instagram"), "instagram", undefined, "handle")}
                      {editInput(t("TikTok"), "tiktok", undefined, "handle")}
                      {editInput(t("Adresse"), "address")}
                      {editInput(t("SIREN"), "siren", undefined, "numeric")}
                      {editInput(t("Naissance"), "birth", undefined, "date")}
                    </div>
                    <div className="text-[12px] font-medium text-muted-foreground">{t("Statistiques")}</div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {editInput(t("Abonnés"), "followers")}
                      {editInput(t("Engagement"), "er")}
                      {editInput(t("Portée"), "reach")}
                    </div>
                    <p className="text-[11px] text-faint">{t("« Encaissé pour toi » se calcule tout seul depuis tes factures payées, commission déduite.")}</p>
                  </div>
                ) : (
                  <>
                    <Tabs
                      size="sm"
                      fullWidth
                      className="mb-4"
                      label={t("Mes infos")}
                      value={infoTab}
                      onValueChange={(v) => setInfoTab(v as "stats" | "coord")}
                      items={[{ value: "coord", label: t("Coordonnées") }, { value: "stats", label: t("Statistiques") }]}
                    />

                    <AnimatePresence mode="wait" initial={false}>
                      {infoTab === "stats" ? (
                        <motion.div
                          key="stats"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.2 }}
                          className="flex flex-col gap-3.5"
                        >
                          <div className="grid grid-cols-2 gap-3.5">
                            {/* Abonnés cumulés = somme de la dernière mesure de chaque plateforme */}
                            <div className="rounded-xl bg-panel p-4">
                              <div className="text-[22px] font-semibold tracking-tight tabular-nums text-foreground">
                                {totalFollowers > 0 ? (
                                  <NumberFlow value={totalFollowers} locales={locale} />
                                ) : toNum(creator?.followers) != null ? (
                                  <NumberFlow value={toNum(creator?.followers) as number} locales={locale} />
                                ) : (
                                  "—"
                                )}
                              </div>
                              <div className="mt-1 text-[10px] font-medium text-faint">
                                {t("Abonnés cumulés")}{platformLatest.length > 1 ? ` · ${t("{n} réseaux", { n: platformLatest.length })}` : ""}
                              </div>
                            </div>
                            <StatTile label={t("Encaissé pour toi")} value={encaisse || null} kind="eur" />
                          </div>
                          {/* Engagement par plateforme (on sait de quel réseau il s'agit) */}
                          <div className="rounded-xl bg-panel p-4">
                            <div className="mb-2.5 text-[12px] font-medium text-muted-foreground">{t("Engagement par plateforme")}</div>
                            {platformLatest.length === 0 ? (
                              <div className="text-xs text-muted-foreground">
                                {toNum(creator?.er) != null ? t("Engagement global · {er}", { er: String(creator?.er) }) : t("Pas encore de mesure d'engagement de ton agence.")}
                              </div>
                            ) : (
                              <div className="flex flex-col gap-2.5">
                                {platformLatest.map((e) => (
                                  <div key={e.platform} className="flex items-center justify-between gap-2">
                                    <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-foreground">
                                      <PlatformIcon platform={e.platform} className="h-4 w-4 shrink-0" />
                                      <span className="truncate">{e.platformLabel}</span>
                                      {toNum(e.followers) ? <span className="shrink-0 text-faint">· {fmtCompact(toNum(e.followers) as number)}</span> : null}
                                    </span>
                                    <span className="shrink-0 text-sm font-semibold text-foreground">{e.er}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="coord"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.2 }}
                          className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                        >
                          {coordRow(t("Ville"), creator?.ville ?? null)}
                          {coordRow(t("Téléphone"), creator?.phone ?? null, true)}
                          {coordRow(t("SIREN"), creator?.siren ?? null, true)}
                          {coordRow(t("Naissance"), frDate(creator?.birth))}
                          {coordRow(t("Instagram"), creator?.instagram ?? null, true, "instagram")}
                          {coordRow(t("TikTok"), creator?.tiktok ?? null, true, "tiktok")}
                          {coordRow(t("Email perso"), creator?.email ?? null, true, undefined, true)}
                          {coordRow(t("Email pro"), creator?.email_pro ?? null, true, undefined, true)}
                          {coordRow(t("Adresse"), creator?.address ?? null, true, undefined, true)}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </>
                )}
              </Card>
            </div>
          )}

          {tab === "gains" && !ready.invoices && (
            <div className="flex flex-col gap-4">
              <SkeletonFigure label={t("Chargement de tes gains")} />
              <SkeletonList count={3} label={t("Chargement de tes versements")} />
            </div>
          )}
          {tab === "gains" && ready.invoices && (
            <div className="flex flex-col gap-4">
              {/* Objectif de revenus (lot 6) : ce qu'elle veut gagner par mois, et où elle en est (versé + ce qui arrive). */}
              {objectifsOn && !preview && (
                <div className="rounded-[22px] bg-surface p-5 md:p-6">
                  {objectifs.revenuMensuel && objDraft === null ? (
                    <>
                      <div className="flex items-center justify-between gap-3">
                        <div className="text-[14px] font-semibold text-muted-foreground">{t("Ton objectif : {amount} par mois", { amount: formatEuro(objectifs.revenuMensuel) })}</div>
                        <button type="button" onClick={() => setObjDraft(String(objectifs.revenuMensuel))} className="text-[13px] font-medium text-primary">{t("Modifier")}</button>
                      </div>
                      {(() => {
                        const verse = moisGains?.verse ?? 0;
                        const probable = verse + (moisGains?.total ?? 0);
                        const pct = Math.min(100, Math.round((probable / objectifs.revenuMensuel) * 100));
                        const pctVerse = Math.min(100, Math.round((verse / objectifs.revenuMensuel) * 100));
                        return (
                          <>
                            <div className="relative mt-3 h-3 overflow-hidden rounded-full bg-field">
                              <div className="absolute inset-y-0 left-0 rounded-full bg-primary/35" style={{ width: `${pct}%` }} />
                              <div className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${pctVerse}%` }} />
                            </div>
                            <div className="mt-2 text-[13px] text-muted-foreground">
                              {t("{verse} déjà versé ce mois-ci, {probable} avec ce qui arrive ({pct} % de ton objectif).", { verse: formatEuro(verse), probable: formatEuro(probable), pct })}
                            </div>
                          </>
                        );
                      })()}
                    </>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <div className="text-[14px] font-semibold text-muted-foreground">{t("Combien veux-tu gagner par mois ?")}</div>
                      <div className="flex items-center gap-2">
                        <input
                          value={objDraft ?? ""}
                          onChange={(e) => setObjDraft(e.target.value)}
                          inputMode="numeric"
                          placeholder="2 000"
                          className="h-11 w-36 rounded-xl border border-border bg-field px-3 text-right text-[16px] tabular-nums text-foreground"
                        />
                        <span className="text-[15px] text-muted-foreground">€</span>
                        <button
                          type="button"
                          onClick={async () => {
                            const n = Number(String(objDraft ?? "").replace(/\s/g, "").replace(",", "."));
                            if (!Number.isFinite(n) || n <= 0) return toast(t("Écris un montant"));
                            if (await saveObjectifs({ ...objectifs, revenuMensuel: Math.round(n) })) setObjDraft(null);
                          }}
                          className="h-11 rounded-full bg-foreground px-5 text-[15px] font-semibold text-background"
                        >
                          {t("Enregistrer")}
                        </button>
                      </div>
                      <p className="text-[13px] text-muted-foreground">{t("Ton agence le voit et cherche les collabs pour l'atteindre.")}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Ce mois-ci (2026-12-01) : ce qu'elle peut encore toucher d'ici la fin du mois, en net (src/lib/creatorMois.ts). */}
              {moisGains && (moisGains.total > 0 || moisGains.verse > 0) && (
                <div className="rounded-[22px] bg-surface p-5 md:p-6">
                  <div className="text-[14px] font-semibold text-muted-foreground">
                    {t("D'ici fin {month}", { month: new Intl.DateTimeFormat(locale, { month: "long" }).format(new Date(`${moisGains.mois}-15T12:00:00`)) })}
                  </div>
                  <div className="mt-1 truncate text-[36px] font-semibold leading-tight tracking-[-0.03em] tabular-nums">{formatEuro(moisGains.total)}</div>
                  <div className="mt-1 text-[14px] text-muted-foreground">
                    {moisGains.verse > 0
                      ? t("Plus {amount} déjà versé ce mois-ci.", { amount: formatEuro(moisGains.verse) })
                      : t("Estimation en net, si les marques paient à l'heure.")}
                  </div>
                  {moisGains.lignes.length > 0 && (
                    <div className="mt-4 flex flex-col">
                      {moisGains.lignes.map((l, i) => (
                        <div key={l.key} className={cn("flex items-center gap-3 py-2.5", i > 0 && "border-t border-border")}>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[15px] font-semibold text-foreground">{brandOnly(l.brand) || t("Versement")}</div>
                            <div className="text-[13px] text-muted-foreground">
                              {l.status === "arrive"
                                ? t("Payée par la marque, ton versement arrive")
                                : l.date && l.date < moisToday
                                  ? t("En retard de paiement, ton agence relance")
                                  : t("La marque doit payer avant le {date}", { date: l.date ? fmtDay(l.date, locale) : "" })}
                            </div>
                          </div>
                          <span className="whitespace-nowrap text-[15px] font-semibold tabular-nums">{formatEuro(l.amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Ce qui arrive : montants NETS, ce qu'elle touche vraiment (src/lib/creatorGains.ts). */}
              <div className="rounded-[22px] bg-surface p-5 md:p-6">
                <div className="text-[14px] font-semibold text-muted-foreground">{t("Ce qui arrive")}</div>
                <div className="mt-1 truncate text-[44px] font-semibold leading-tight tracking-[-0.03em] tabular-nums md:text-[48px]">{formatEuro(net.coming)}</div>
                <div className="mt-1 text-[14px] text-muted-foreground">
                  {net.last ? lastPayoutText(net.last) : t("Pas encore de versement.")}
                </div>
                {net.late > 0 && (
                  <div className="mt-3 flex items-start gap-2.5 rounded-[14px] bg-field px-3.5 py-3 text-[14px] leading-snug text-foreground">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <span>{t("Une marque paie en retard. Ton agence s'en occupe.")}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 rounded-[20px] bg-surface px-5 py-4">
                <span className="text-[15px] text-muted-foreground">{t("Déjà versé")}</span>
                <span className={cn("text-[20px] font-semibold tabular-nums", TONE_TEXT.ok)}>{formatEuro(net.paid)}</span>
              </div>

              {/* Ce qu'on te doit, collab par collab : la marque n'a pas payé, le versement arrive, ou versé (src/lib/creatorOwed.ts) */}
              <section>
                <h2 className="mb-2 px-1 text-[20px] font-semibold tracking-[-0.02em]">{owed ? t("Ce qu'on te doit") : t("Tes versements")}</h2>
                <div className="overflow-hidden rounded-[20px] bg-surface">
                  {owed ? (
                    owed.length === 0 ? (
                      <div className="p-5 text-[15px] text-muted-foreground">{t("Rien pour l'instant. Tes versements arrivent ici.")}</div>
                    ) : (
                      owed.map((l, i) => {
                        const st = OWED_LABEL[l.status];
                        const title = brandOnly(l.brand) || t("Versement");
                        // Échéance, jour où la marque a payé, ou jour du versement ; sans date connue, rien.
                        const phrase = owedPhrase(l, (iso) => fmtDay(iso, locale));
                        return (
                          <div key={l.key} className={cn("flex min-h-[60px] items-center gap-3 px-4 py-2.5", i > 0 && "border-t border-border")}>
                            <IconTile tone="info"><span className="text-[17px] font-semibold">{brandInitial(title)}</span></IconTile>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[16px] font-semibold text-foreground">{title}</div>
                              <div className="text-[13px] text-muted-foreground">{t(phrase.key, phrase.vars)}</div>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-1">
                              <span className="whitespace-nowrap text-[16px] font-semibold tracking-tight tabular-nums">{formatEuro(l.amount)}</span>
                              <StatusPill tone={st.tone} size="xs">{t(st.pill)}</StatusPill>
                            </div>
                          </div>
                        );
                      })
                    )
                  ) : invoices.length === 0 ? (
                    <div className="p-5 text-[15px] text-muted-foreground">{t("Rien pour l'instant. Tes versements arrivent ici.")}</div>
                  ) : (
                    invoices.map((inv, i) => {
                      const st = payoutStatus(inv);
                      const brand = brandOnly(inv.party);
                      return (
                        <div key={(inv.ref ?? "") + i} className={cn("flex min-h-[60px] items-center gap-3 px-4 py-2.5", i > 0 && "border-t border-border")}>
                          <IconTile tone="info"><span className="text-[17px] font-semibold">{brandInitial(brand)}</span></IconTile>
                          <div className="min-w-0 flex-1 truncate text-[16px] font-semibold text-foreground">{brand}</div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <span className="whitespace-nowrap text-[16px] font-semibold tracking-tight tabular-nums">{formatEuro(netShare(parseAmount(inv.amount), rate))}</span>
                            <StatusPill tone={st.tone} size="xs">{t(st.label)}</StatusPill>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
                <p className="mt-2 px-1 text-[13px] text-muted-foreground">{t("Montants nets : ce que tu touches, commission déduite.")}</p>
              </section>

              {/* Dépôt de facture — filet de sécurité si l'agence oublie de la saisir */}
              <div className="rounded-[20px] bg-surface p-4 md:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-semibold">{t("Envoyer une facture")}</div>
                    <div className="mt-0.5 text-[13px] text-muted-foreground">
                      {t("Ta facture n'apparaît pas ci-dessus ? Dépose-la, ton agence la reçoit aussitôt.")}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => pickInvoice(null)}
                    disabled={invUploading}
                    className="flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-[14px] font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    <Upload className="h-4 w-4" /> {invUploading ? t("Envoi…") : t("Déposer ma facture")}
                  </button>
                </div>

                {docs.filter((d) => d.type === "facture").length > 0 && (
                  <div className="mt-3 border-t border-border pt-3">
                    <div className="mb-1.5 text-[12px] font-medium text-muted-foreground">
                      {t("Déposées par toi")}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {docs
                        .filter((d) => d.type === "facture")
                        .map((doc) => (
                          <div key={doc.id} className="flex items-center gap-2.5">
                            <FileText className="h-3.5 w-3.5 shrink-0 text-faint" />
                            <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{doc.name}</span>
                            {doc.path && (
                              <button
                                type="button"
                                onClick={() => openDocFile(doc)}
                                className="shrink-0 text-[13px] font-semibold text-primary transition-opacity hover:opacity-80"
                              >
                                {t("Ouvrir")}
                              </button>
                            )}
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
          </TabFrame>
          </ErrorBoundary>
          </NavActionSlotContext.Provider>
          {/* Espaceur mobile (plus fiable que le padding bas d'un conteneur flex défilant sur iOS) */}
          <div aria-hidden className="h-[calc(6.75rem+env(safe-area-inset-bottom))] md:hidden" />
        </main>
        </div>
      </div>

      <OfflineBanner />
      <UndoBar />
      {iosPhone && <PullToRefresh scrollRef={mainRef} />}
      {iosPhone && (
        <IosTabBar
          items={CS_BAR_TABS.map((id) => {
            const tb = TABS.find((x) => x.id === id);
            // « Plus » ouvre le Menu : toutes les autres rubriques (Gains, Idées, documents…).
            const label = id === "profil" ? t("Plus") : tb ? t(tb.label) : id;
            // Pastille : du nouveau de l'agence ; « Plus » compte les rubriques hors de la barre (Idées…).
            const act = id === "profil"
              ? Object.entries(activity.counts).reduce((s, [k, n]) => (CS_BAR_TABS.includes(k as CsTab) ? s : s + n), 0)
              : activity.counts[id] ?? 0;
            const n = id === "mails" ? mailBadge : act;
            return { id, label, icon: tb?.icon ?? LayoutDashboard, badge: n || null };
          })}
          active={ownerTab(tab)}
          onSelect={(id) => setTab(id)}
          onReselect={(id) => {
            // Toucher l'onglet ouvert : retour à la liste (fiche mission, rubrique de Profil), sinon en haut.
            if (missionId || tab !== id) setTab(id);
            else mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}
      {/* Envoi de contenu (pellicule) + bandeau d'avancement et coche de succès */}
      <input ref={contentFileRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={(e) => { const f = e.target.files; void sendContentFiles(f).finally(() => { e.target.value = ""; }); }} />
      {contentUp && (
        <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-[1302] flex justify-center px-4 md:bottom-6">
          <div className={cn("w-full max-w-[420px] rounded-[20px] bg-surface px-4 py-3.5 shadow-lg", contentUp.etat === "pause" && "pointer-events-auto")}>
            <div className="flex items-center gap-2.5">
              {contentUp.done ? (
                <span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--st-ok,#16a34a)] text-white"><Check className="h-4 w-4" strokeWidth={3} /></span>
              ) : contentUp.etat === "pause" || contentUp.etat === "reprise" ? (
                <WifiOff className="h-5 w-5 text-muted-foreground" />
              ) : (
                <Upload className="h-5 w-5 text-primary" />
              )}
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-foreground">
                {contentUp.done
                  ? t("Contenu envoyé à ton agence")
                  : contentUp.etat === "pause"
                    ? t("Envoi en pause")
                    : contentUp.etat === "reprise"
                      ? t("Réseau coupé, nouvel essai…")
                      : t("Envoi pour {brand}…", { brand: contentUp.brand })}
              </span>
              {!contentUp.done && <span className="text-[14px] font-semibold tabular-nums text-muted-foreground">{Math.round(contentUp.pct * 100)} %</span>}
            </div>
            {!contentUp.done && (
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-field">
                <div className={cn("h-full rounded-full transition-[width] duration-200 ease-out", contentUp.etat === "pause" ? "bg-muted-foreground" : "bg-primary")} style={{ width: `${Math.round(contentUp.pct * 100)}%` }} />
              </div>
            )}
            {/* Pause après une coupure : ce qui est arrivé reste, la suite repart de là. */}
            {contentUp.etat === "pause" && (
              <>
                <p className="mt-2 text-[13px] text-muted-foreground">{t("Réseau coupé. L'envoi reprend tout seul dès qu'il revient.")}</p>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={cancelContent} className="h-11 flex-1 rounded-full bg-field px-4 text-[15px] font-semibold text-foreground transition-transform duration-200 ease-out active:scale-[0.98]">
                    {t("Annuler")}
                  </button>
                  <button type="button" onClick={resumeContent} className="h-11 flex-1 rounded-full bg-primary px-4 text-[15px] font-semibold text-primary-foreground transition-transform duration-200 ease-out active:scale-[0.98]">
                    {t("Reprendre")}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {/* Envoi interrompu par la fermeture de l'app : le fichier se choisit à nouveau (src/lib/envoiInterrompu.ts). */}
      {interrompu && !contentUp && (
        <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-[1302] flex justify-center px-4 md:bottom-6">
          <div className="pointer-events-auto w-full max-w-[420px] rounded-[20px] bg-surface px-4 py-3.5 shadow-lg">
            <div className="flex items-center gap-2.5">
              <Upload className="h-5 w-5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-foreground">{t("Envoi interrompu : {file}", { file: interrompu.nom })}</span>
            </div>
            <p className="mt-2 text-[13px] text-muted-foreground">{t("Choisis à nouveau ce fichier : l'envoi reprend là où il s'était arrêté.")}</p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={abandonnerInterrompu} className="h-11 flex-1 rounded-full bg-field px-4 text-[15px] font-semibold text-foreground transition-transform duration-200 ease-out active:scale-[0.98]">
                {t("Annuler")}
              </button>
              <button type="button" onClick={reprendreInterrompu} className="h-11 flex-1 rounded-full bg-primary px-4 text-[15px] font-semibold text-primary-foreground transition-transform duration-200 ease-out active:scale-[0.98]">
                {t("Reprendre")}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Envoi des stats : hors des onglets pour être ouvrable depuis l'Accueil ET le Guide */}
      <input ref={statsFileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => sendStatsFiles(e.target.files)} />
      {/* Dépôt de facture : hors des onglets, ouvrable depuis Gains, l'Accueil et une mission */}
      <input
        ref={invFileRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) sendInvoiceFile(f);
        }}
      />
      <WelcomeModal
        open={statsModalOpen}
        onClose={() => setStatsModalOpen(false)}
        icon={<BarChart3 className="h-5 w-5 text-primary" />}
        title={t("Envoyer mes stats")}
        description={t("Les captures des 30 derniers jours : c'est ce qui prouve ton audience aux marques.")}
        primaryLabel={statsUploading ? t("Envoi en cours…") : t("Envoyer mes captures")}
        onPrimary={() => statsFileRef.current?.click()}
        primaryDisabled={statsUploading}
      >
        {networkBlocks}

        <div className="mb-3 flex items-start gap-2 rounded-xl bg-primary/5 px-3.5 py-2.5 text-[12px] leading-relaxed text-foreground">
          <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <span>{rich(t("À envoyer {a} (statistiques des 30 derniers jours)."), { a: <span className="font-semibold">{t("en début de chaque mois")}</span> })}</span>
        </div>

        {/* La méthode la plus simple : l'app Edits d'Instagram */}
        <div className="mb-3 rounded-xl border border-primary/25 bg-primary/[0.04] p-3.5">
          <div className="mb-2.5 flex items-center gap-1.5 text-[12px] font-medium text-primary">
            <Share2 className="h-3.5 w-3.5" /> {t("La méthode la plus simple")}
          </div>
          <ol className="flex flex-col gap-2.5">
            {[
              rich(t("Ouvre l'app {a} d'Instagram sur ton téléphone."), { a: <span className="font-semibold text-foreground">Edits</span> }),
              rich(t("Va sur l'onglet {a} (en bas à droite)."), { a: <span className="font-semibold text-foreground">{t("Statistiques")}</span> }),
              rich(t("Appuie sur {a} et envoie-nous la capture ici."), { a: <span className="font-semibold text-foreground">{t("Partager")}</span> }),
            ].map((step, i) => (
              <li key={i} className="flex items-start gap-2.5 text-[12px] leading-relaxed text-foreground">
                <span className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">{i + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="mb-2 text-center text-[12px] font-medium text-muted-foreground">{t("Ou capture toi-même : ce qu'on regarde")}</div>
        <div className="rounded-xl bg-panel/50 p-3.5 text-[12px] leading-relaxed text-muted-foreground">
          <div className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
            <PlatformIcon platform="instagram" className="h-3.5 w-3.5 text-foreground" /> {t("Instagram · Statistiques (Insights) · 30 j")}
          </div>
          <ul className="flex flex-col gap-1 pl-0.5">
            <li>• <span className="font-medium text-foreground">{t("Impressions / vues")}</span> {t("(30 j)")}</li>
            <li>• <span className="font-medium text-foreground">{t("Likes cumulés, commentaires, partages, enregistrements")}</span> {t("(30 j)")}</li>
            <li>• {t("Comptes touchés, taux d'engagement, abonnés")}</li>
            <li>• {rich(t("{a} : pays, âge, genre"), { a: <span className="font-medium text-foreground">{t("Démographie")}</span> })}</li>
          </ul>
          <div className="mb-2 mt-3 flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
            <PlatformIcon platform="tiktok" className="h-3.5 w-3.5 text-foreground" /> {t("TikTok · Analytics · 30 j")}
          </div>
          <ul className="flex flex-col gap-1 pl-0.5">
            <li>• {t("Vues, abonnés, taux d'engagement")}</li>
          </ul>
          <div className="mt-3 text-faint">{rich(t("+ une capture de ton {a} par réseau. Astuce\u00A0: captures nettes, chiffres bien visibles."), { a: <span className="font-medium text-foreground">{t("nombre d'abonnés")}</span> })}</div>
        </div>
        <div className="mt-2 text-center text-[10px] text-faint">{t("Jusqu'à 6 images · elles arrivent directement chez ton agence, qui est notifiée.")}</div>
      </WelcomeModal>

      {/* Confirmation anti-missclick avant de marquer une tâche « faite » */}
      {confirmDoneTodo && (
        <ConfirmDialog
          title={t("Marquer comme fait\u00A0?")}
          message={t("«\u00A0{name}\u00A0» sera marquée comme terminée.", { name: confirmDoneTodo.text })}
          confirmLabel={t("Oui, c'est fait ✓")}
          onCancel={() => setConfirmDoneTodo(null)}
          onConfirm={() => {
            const t = confirmDoneTodo;
            setConfirmDoneTodo(null);
            markTodo(t, true);
          }}
        />
      )}

      {/* Fiche tâche — texte complet en grande carte */}
      {taskView && (
        <Overlay className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClose={() => setTaskView(null)}>
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-[22px] bg-surface p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <AnimatedBadge status={prioBadge(taskView.priority)} size="sm">{t(titleCase(taskView.priority ?? "moyenne"))}</AnimatedBadge>
                <AnimatedBadge status="neutral" size="sm">{t(cStatus(taskView))}</AnimatedBadge>
              </div>
              <button type="button" onClick={() => setTaskView(null)} className="shrink-0 text-faint transition-colors hover:text-foreground" title={t("Fermer")}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className={"whitespace-pre-wrap break-words text-base font-semibold leading-relaxed " + (taskView.done ? "text-muted-foreground line-through" : "text-foreground")}>
              {taskView.text}
            </div>
            {taskView.descr && (
              <div className="mt-3 whitespace-pre-wrap break-words border-t border-border pt-3 text-sm leading-relaxed text-muted-foreground">
                {taskView.descr}
              </div>
            )}
            {taskView.due && taskView.due !== "—" && (
              <div className="mt-4 text-xs text-faint">{t("Échéance · {date}", { date: frDate(taskView.due) })}</div>
            )}
            {sharedWithText(taskView, name, t) && <div className="mt-2 text-xs text-faint">{sharedWithText(taskView, name, t)}</div>}

            {/* Sous-tâches (checklist) ; tâche de l'agence : ni Modifier, et seulement ses propres
                pièces jointes à retirer (ctDroits, ctPeutRetirer) */}
            {(() => {
              const subs = taskView.subtasks ?? [];
              const done = subs.filter((s) => s.done).length;
              const canSubs = ctDroits(taskView).sousTaches;
              return (
                <div className="mt-5 flex flex-col gap-1.5 border-t border-border pt-4">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {t("Sous-tâches")}{subs.length ? ` · ${done}/${subs.length}` : ""}
                  </span>
                  {subs.length > 0 && (
                    <div className="mb-1 h-1.5 w-full overflow-hidden rounded-full bg-panel">
                      <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${subs.length ? (done / subs.length) * 100 : 0}%` }} />
                    </div>
                  )}
                  <div className="flex flex-col gap-1.5">
                    {subs.map((s) => (
                      <div key={s.id} className="group flex items-center gap-2 rounded-lg border border-border bg-panel/40 px-2.5 py-1.5">
                        <button type="button" disabled={!canSubs} onClick={() => toggleSubtask(taskView, s.id)} className={cn("grid h-4 w-4 shrink-0 place-items-center rounded border transition-colors", s.done ? "border-primary bg-primary text-primary-foreground" : "border-faint")}>
                          {s.done && <Check className="h-3 w-3" />}
                        </button>
                        <span className={cn("min-w-0 flex-1 break-words text-[13px]", s.done ? "text-faint line-through" : "text-foreground")}>{s.text}</span>
                        {canSubs && <button type="button" onClick={() => delSubtask(taskView, s.id)} className="shrink-0 text-faint opacity-100 transition-opacity hover:text-destructive pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 focus-visible:opacity-100" aria-label={t("Supprimer la sous-tâche")}><Trash2 className="h-3.5 w-3.5" /></button>}
                      </div>
                    ))}
                  </div>
                  {canSubs && (
                    <form onSubmit={(e) => { e.preventDefault(); addSubtask(taskView); }} className="mt-1.5 flex items-center gap-2">
                      <input value={subInput} onChange={(e) => setSubInput(e.target.value)} placeholder={t("Ajouter une sous-tâche…")} className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-[13px] outline-none focus:border-primary" />
                      <button type="submit" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90"><Plus className="h-4 w-4" /></button>
                    </form>
                  )}
                </div>
              );
            })()}

            {/* Pièces jointes */}
            <div className="mt-4 flex flex-col gap-1.5 border-t border-border pt-4">
              <span className="text-[11px] font-medium text-muted-foreground">
                {t("Pièces jointes")}{(taskView.attachments ?? []).length ? ` · ${(taskView.attachments ?? []).length}` : ""}
              </span>
              <div className="flex flex-col gap-2">
                {(taskView.attachments ?? []).map((a) => (
                  <div key={a.path} className="group flex items-center gap-3 rounded-lg border border-border bg-panel/40 p-2.5">
                    <button type="button" onClick={() => openAttachment(a)} className="shrink-0" title={t("Ouvrir")}><FileCard formatFile={fileFormatOf(a.name)} /></button>
                    <button type="button" onClick={() => openAttachment(a)} className="min-w-0 flex-1 text-left">
                      <div className="truncate text-[13px] font-medium text-foreground hover:underline">{a.name}</div>
                      <div className="text-[11px] text-faint">{a.size}</div>
                    </button>
                    {ctPeutRetirer(taskView, a.path, mesFichiers) && (
                      <button type="button" onClick={() => removeAttachment(taskView, a.path)} className="shrink-0 text-faint opacity-100 transition-opacity hover:text-destructive pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 focus-visible:opacity-100" title={t("Retirer")}><Trash2 className="h-4 w-4" /></button>
                    )}
                  </div>
                ))}
                {ctDroits(taskView).deposer && (
                  <>
                    <input ref={attFileRef} type="file" multiple className="hidden" onChange={(e) => uploadAttachments(taskView, e.target.files)} />
                    <button type="button" onClick={() => attFileRef.current?.click()} disabled={attUploading} className="flex items-center justify-center gap-2 rounded-full border-2 border-dashed border-border px-3 py-2.5 text-[12px] font-semibold text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground disabled:opacity-50">
                      <Upload className="h-4 w-4" /> {attUploading ? t("Envoi…") : t("Ajouter un fichier")}
                    </button>
                  </>
                )}
              </div>
            </div>

            {ctDroits(taskView).modifier && (
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const t = taskView;
                    setTaskView(null);
                    setTab("todo"); // le formulaire de modification est dans « À faire »
                    startEditTodo(t);
                  }}
                  className="flex items-center gap-1.5 rounded-full bg-panel px-3 py-2 text-xs font-medium text-foreground shadow-sm transition-colors hover:bg-rowhover"
                >
                  <Pencil className="h-3.5 w-3.5" /> {t("Modifier")}
                </button>
              </div>
            )}
          </div>
        </Overlay>
      )}
    </div>
    </LangProvider>
  );
}
