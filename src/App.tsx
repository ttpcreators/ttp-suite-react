import { emojiDuJour } from "@/lib/salut";
import { lazy, memo, startTransition, Suspense, useEffect, useLayoutEffect, useMemo, useState, useRef, useCallback, type ComponentType, type MouseEvent as ReactMouseEvent } from "react";
import { oublierEnvoi } from "@/lib/envoiInterrompu";
import { estAppNative, estMiseEnPageIphone } from "@/lib/appNative";
import { ParlerAlfredHost } from "@/components/parler-alfred";
import { lazyImport, preparerPage } from "@/lib/appUpdate";
import { glisser, oublierPages } from "@/lib/glisser";
import { PageActive } from "@/lib/useLive";
import { SIGNATURE_KEY, setCurrentSignature, validSig } from "@/lib/agencySignature";
import { Loader } from "@/components/ui/loader";
import { FileSignature, Moon, Sun, X, Columns2, SquareArrowRight, Plus, LogOut, Star, StarOff, Trash2, Eye } from "@/components/icons";
import { cn, titleCase } from "@/lib/utils";
import { restoreTabs, navigateTab, addTab, closeTab as closeTabState } from "@/lib/tabs";
import { preparerOnglets, prechargerPages } from "@/lib/prechargePages";
import { enDefilement, marquerRappel, suivreDefilement, rendrePlace } from "@/lib/defilement";
import { isAuthRetryableFetchError, type Session } from "@supabase/supabase-js";
import { GlobalSearch } from "@/components/GlobalSearch";
import { TtpBrief, TtpCollabs, TtpContacts, TtpHome, TtpMail, TtpMore, TtpPerson, TtpPlanning, TtpSearch, TtpTodo } from "@/components/icons/ttp-icons";
import { CommandPalette } from "@/components/CommandPalette";
import { openCommandPalette } from "@/lib/commandPalette";
import { useLitAppels } from "@/lib/appelsDb";
import { RestrictedViewsContext } from "@/lib/restrictedViews";
import { Toaster, toast } from "@/components/ui/toast";
import { ConfirmHost, askConfirm } from "@/components/ui/action-menu";
import { UndoSendBar } from "@/components/ui/undo-send";
import { FactureRelanceHost } from "@/components/facture-relance";
import { PrevenirCreateurHost } from "@/components/prevenir-createur";
import { Notifications } from "@/components/ui/notifications";
import { BoutonLogo } from "@/components/mobile/bouton-logo";
import { fmtDayTitle } from "@/lib/dates";
import { useNotifications } from "@/lib/useNotifications";
import { useNavBadges } from "@/lib/useNavBadges";
import { useActivityEvents } from "@/lib/useActivityEvents";
import { markNavSeen } from "@/lib/navSeen";
import { creatorNameById, useCreators } from "@/lib/useCreators";
import { useAppState, saveAppStateKeyIf, updateAppStateKey, type AppState } from "@/lib/appState";
import { DEFAULT_HIDDEN_PAGES, HIDDEN_PAGES_EVENT, hiddenPagesOf } from "@/lib/hiddenPages";
import { useFondVerre } from "@/lib/fondVerreEquipe";
import { maybeAutoRun } from "@/lib/diagnostics";
import { applyTheme, getThemeChoice, resolveTheme, setThemeChoice, type ResolvedTheme, type ThemeChoice } from "@/lib/accent";
import { Sidebar } from "@/components/Sidebar";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { PageFrame } from "@/components/ui/page-header";
import { AncienneIcone } from "@/components/ancienne-icone";
import { PastilleMiseAJour } from "@/components/pastille-maj";
import { VIEW_HINTS } from "@/lib/viewHints";
import { PasswordRecoveryScreen } from "@/components/password-form";
import { retourDuLien } from "@/lib/passwordRecovery";
import { couperMesConnexionsClaude } from "@/lib/mesConnexionsClaudeDb";
import { DoubleAuthCodeScreen } from "@/components/double-auth";
import { codeAttendu } from "@/lib/doubleAuth";
import { FAVORIS_BASE, FAVORIS_ID, MAX_PINS, NAV, findItem, findPinnable, mergeOrder, orderByIds, viewTitle, withFavorites, type NavFamily, type NavItem, type ViewId } from "@/lib/nav";
import { NavSubContext, NavSubSetContext } from "@/lib/navSub";
import { choisirASigner } from "@/lib/docASigner";
import { setTeamSession } from "@/lib/team";
import { seDeconnecter } from "@/lib/push";
import { forgetStoredSession, isDataBlocked, setDataBlocked, storedSessionRaw, supabase } from "@/lib/supabase";
import { compteHorsLigne, jetonExpire, lireSessionGardee } from "@/lib/sessionHorsLigne";
import { DELAI_DECONNEXION_MS, DELAI_PROFIL_MS, sessionEnAttente } from "@/lib/demarrage";
import { AttenteDemarrage } from "@/components/attente-demarrage";
import { setReportRole } from "@/lib/errorReport";
import { SearchContext } from "@/lib/search";
import { ThemeContext } from "@/lib/theme";
import { AgencyAvatar, MyName } from "@/components/ui/agency-avatar";
import { useIsPhone } from "@/lib/iosUi";
import { NavActionSlotContext } from "@/lib/navAction";
import { useActionPage } from "@/lib/actionPage";
import { poserRaccourcis } from "@/lib/raccourcis";
import { IosBackButton, IosBarIcon, IosNavBar, IosTabBar, type IosTab } from "@/components/mobile/ios-shell";
import { FavorisFeuille } from "@/components/mobile/favoris-feuille";
import { MoreScreen, type MoreItem } from "@/components/mobile/more-screen";
import { RepereDemo } from "@/components/repere-demo";
import { PullToRefresh } from "@/components/mobile/pull-to-refresh";
import { OfflineBanner } from "@/components/mobile/offline-banner";
import { langueAppareil, translate } from "@/lib/i18n";
import { demarrerAttente, etatAttente } from "@/lib/attenteDb";
import { applyCopies, saveProfileCopy, startCopies, wipeCopies } from "@/lib/viewCache";
import { COPY_READ_WAIT_MS, PAGE_COPY_KEYS, PROFILE_COPY_WAIT_MS, isNetworkFailure } from "@/lib/viewCopy";
import { useCopyAge } from "@/lib/useCopyAge";
import { KeptPage } from "@/components/mobile/kept-page";
import { keptPages, subToRestore, touchRecent } from "@/lib/keptPages";
import { creatorIdOf, onDeepLink, setCurrentPlace, takeDeepLink } from "@/lib/deepLink";
import { useEdgeSwipeBack } from "@/lib/useEdgeSwipeBack";
import { useGlisseMenu } from "@/lib/glisseMenu";
import { requestIntent, type OpenIntent } from "@/lib/openIntent";
import { collabTabRedirect } from "@/lib/collabTabs";
import { PAGE_MERGES, pageMerge } from "@/lib/pageMerges";
import { MergedPage } from "@/components/ui/merged-page";
import { useAppBadge, useCloseMailNotifications } from "@/lib/appBadge";
import { unreadCount, useNotifLocal } from "@/lib/notifLocal";
import { marquerMaison } from "@/lib/mediakitSlug";
import { BootSkeleton, PageSkeleton } from "@/components/boot-skeleton";

// Lien du mail « Mot de passe oublié » : lu au chargement, avant que Supabase ne retire le
// jeton de l'adresse (l'évènement PASSWORD_RECOVERY peut partir avant l'abonnement plus bas).
const RETOUR_LIEN = typeof window !== "undefined" ? retourDuLien(window.location.hash, window.location.search) : null;

// Vues chargées à la demande (code-splitting → démarrage plus léger, mobile compris).
const RosterTabs = lazy(lazyImport(() => import("@/views/RosterTabs").then((m) => ({ default: m.RosterTabs })), "RosterTabs"));
// Écran de connexion : chargé seulement sans session (un compte déjà connecté ne le télécharge plus).
const Login = lazy(lazyImport(() => import("@/components/Login").then((m) => ({ default: m.Login }))));
const WidgetsAgence = lazy(lazyImport(() => import("@/components/widgets-iphone").then((m) => ({ default: m.WidgetsAgence }))));
const Aujourdhui = lazy(lazyImport(() => import("@/views/Aujourdhui").then((m) => ({ default: m.Aujourdhui })), "Aujourdhui"));
/** Session gardée sur l'appareil (classe posée par index.html) : l'app va s'ouvrir, pas la connexion. */
const BOOT_APP = typeof document !== "undefined" && document.documentElement.classList.contains("boot-app");
// L'accueil se télécharge pendant la vérification de la session et du profil, au lieu d'après
// (gain d'un aller-retour au lancement, 22/12/2026).
if (BOOT_APP) void preparerPage("Aujourdhui").catch(() => {});
const Stats = lazy(lazyImport(() => import("@/views/Stats").then((m) => ({ default: m.Stats })), "Stats"));
const Facturation = lazy(lazyImport(() => import("@/views/Facturation").then((m) => ({ default: m.Facturation })), "Facturation"));
const Devis = lazy(lazyImport(() => import("@/views/Facturation").then((m) => ({ default: m.Devis })), "Devis"));
const Briefs = lazy(lazyImport(() => import("@/views/Briefs").then((m) => ({ default: m.Briefs })), "Briefs"));
const Collabs = lazy(lazyImport(() => import("@/views/Collabs").then((m) => ({ default: m.Collabs })), "Collabs"));
const AgentView = lazy(lazyImport(() => import("@/views/Agent").then((m) => ({ default: m.AgentView })), "AgentView"));
const WhatsappView = lazy(lazyImport(() => import("@/views/Whatsapp").then((m) => ({ default: m.WhatsappView })), "WhatsappView"));
const Gifting = lazy(lazyImport(() => import("@/views/Gifting").then((m) => ({ default: m.Gifting })), "Gifting"));
const Idees = lazy(lazyImport(() => import("@/views/Idees").then((m) => ({ default: m.Idees })), "Idees"));
const Todo = lazy(lazyImport(() => import("@/views/Todo").then((m) => ({ default: m.Todo })), "Todo"));
const Planning = lazy(lazyImport(() => import("@/views/Planning").then((m) => ({ default: m.Planning })), "Planning"));
const Documents = lazy(lazyImport(() => import("@/views/Documents").then((m) => ({ default: m.Documents })), "Documents"));
const Contacts = lazy(lazyImport(() => import("@/views/Contacts").then((m) => ({ default: m.Contacts })), "Contacts"));
const Mails = lazy(lazyImport(() => import("@/views/Mails").then((m) => ({ default: m.Mails })), "Mails"));
const Contrats = lazy(lazyImport(() => import("@/views/Contrats").then((m) => ({ default: m.Contrats })), "Contrats"));
const Prospection = lazy(lazyImport(() => import("@/views/Prospection").then((m) => ({ default: m.Prospection })), "Prospection"));
const PagesVente = lazy(lazyImport(() => import("@/views/PagesVente").then((m) => ({ default: m.PagesVente })), "PagesVente"));
const Vivier = lazy(lazyImport(() => import("@/views/Vivier").then((m) => ({ default: m.Vivier })), "Vivier"));
const Sourcing = lazy(lazyImport(() => import("@/views/Sourcing").then((m) => ({ default: m.Sourcing })), "Sourcing"));
const BaseCreateurs = lazy(lazyImport(() => import("@/views/BaseCreateurs").then((m) => ({ default: m.BaseCreateurs })), "BaseCreateurs"));
const Messages = lazy(lazyImport(() => import("@/views/Messages").then((m) => ({ default: m.Messages })), "Messages"));
const Acces = lazy(lazyImport(() => import("@/views/Acces").then((m) => ({ default: m.Acces })), "Acces"));
const Objectifs = lazy(lazyImport(() => import("@/views/Objectifs").then((m) => ({ default: m.Objectifs })), "Objectifs"));
const Debrief = lazy(lazyImport(() => import("@/views/Debrief").then((m) => ({ default: m.Debrief })), "Debrief"));
const Envois = lazy(lazyImport(() => import("@/views/Envois").then((m) => ({ default: m.Envois })), "Envois"));
const Appels = lazy(lazyImport(() => import("@/views/Appels").then((m) => ({ default: m.Appels })), "Appels"));
const Checklist = lazy(lazyImport(() => import("@/views/Checklist").then((m) => ({ default: m.Checklist })), "Checklist"));
const Mediakit = lazy(lazyImport(() => import("@/views/Mediakit").then((m) => ({ default: m.Mediakit })), "Mediakit"));
const Templates = lazy(lazyImport(() => import("@/views/Templates").then((m) => ({ default: m.Templates })), "Templates"));
const CreatorDetail = lazy(lazyImport(() => import("@/views/CreatorDetail").then((m) => ({ default: m.CreatorDetail })), "CreatorDetail"));
const DocumentsRecus = lazy(lazyImport(() => import("@/components/documents-recus")));
const CreatorSpace = lazy(lazyImport(() => import("@/views/CreatorSpace").then((m) => ({ default: m.CreatorSpace }))));
const FreelanceSpace = lazy(lazyImport(() => import("@/views/FreelanceSpace").then((m) => ({ default: m.FreelanceSpace }))));
const Corbeille = lazy(lazyImport(() => import("@/views/Corbeille").then((m) => ({ default: m.Corbeille })), "Corbeille"));
const Activite = lazy(lazyImport(() => import("@/views/Activite").then((m) => ({ default: m.Activite })), "Activite"));
const Reversements = lazy(lazyImport(() => import("@/views/Reversements").then((m) => ({ default: m.Reversements })), "Reversements"));
const Compta = lazy(lazyImport(() => import("@/views/Compta").then((m) => ({ default: m.Compta })), "Compta"));
const Relances = lazy(lazyImport(() => import("@/views/Relances").then((m) => ({ default: m.Relances })), "Relances"));
const Echeances = lazy(lazyImport(() => import("@/views/Echeances").then((m) => ({ default: m.Echeances })), "Echeances"));
const Exclusivites = lazy(lazyImport(() => import("@/views/Exclusivites").then((m) => ({ default: m.Exclusivites })), "Exclusivites"));
const Parametres = lazy(lazyImport(() => import("@/views/Parametres").then((m) => ({ default: m.Parametres })), "Parametres"));
const Diagnostique = lazy(lazyImport(() => import("@/views/Diagnostique").then((m) => ({ default: m.Diagnostique })), "Diagnostique"));
const EngagementSuivi = lazy(lazyImport(() => import("@/views/EngagementSuivi").then((m) => ({ default: m.EngagementSuivi })), "EngagementSuivi"));
const Engagement = lazy(lazyImport(() => import("@/views/Engagement").then((m) => ({ default: m.Engagement })), "Engagement"));
const Pricing = lazy(lazyImport(() => import("@/views/Pricing").then((m) => ({ default: m.Pricing })), "Pricing"));


// Pages regroupées en onglets (refonte du menu) : l'onglet suit la sous-page de la sidebar.
const FacturationPage = () => (
  <MergedPage label="Sous-pages Facturation" tabs={[{ value: "factures", label: "Factures", View: Facturation }, { value: "devis", label: "Devis", View: Devis }, { value: "relances", label: "Relances", View: Relances }]} />
);
const StatsPage = () => (
  <MergedPage label="Sous-pages Stats" tabs={[{ value: "chiffres", label: "Chiffres", View: Stats }, { value: "objectifs", label: "Objectifs", View: Objectifs }]} />
);
const ContactsPage = () => (
  <MergedPage label="Sous-pages Contacts" tabs={[{ value: "repertoire", label: "Répertoire", View: Contacts }, { value: "whatsapp", label: "À contacter", View: WhatsappView }]} />
);
const MessagesPage = () => (
  <MergedPage variant="pills" label="Messagerie" tabs={[{ value: "boite", label: "Mails", View: Mails }, { value: "messages", label: "DM Instagram", View: Messages }]} />
);

const VIEWS: Partial<Record<ViewId, ComponentType>> = {
  aujourdhui: Aujourdhui,
  agent: AgentView,
  stats: StatsPage,
  facturation: FacturationPage,
  reversements: Reversements,
  compta: Compta,
  relances: Relances,
  echeances: Echeances,
  exclusivites: Exclusivites,
  briefs: Briefs,
  collabs: Collabs,
  gifting: Gifting,
  ideas: Idees,
  todo: Todo,
  planning: Planning,
  documents: Documents,
  contacts: ContactsPage,
  whatsapp: WhatsappView,
  mails: MessagesPage,
  contrats: Contrats,
  prospection: Prospection,
  pagesvente: PagesVente,
  vivier: Vivier,
  sourcing: Sourcing,
  base: BaseCreateurs,
  messages: Messages,
  acces: Acces,
  objectifs: Objectifs,
  debrief: Debrief,
  envois: Envois,
  appels: Appels,
  checklist: Checklist,
  mediakit: Mediakit,
  templates: Templates,
  parametres: Parametres,
  diagnostique: Diagnostique,
  suivi: EngagementSuivi,
  engagement: Engagement,
  pricing: Pricing,
  corbeille: Corbeille,
  activite: Activite,
};

/** Ce qu'une notification touchée ouvre dans la page visée, à partir de l'identifiant qu'elle porte. */
const OUVRIR_OBJET: Partial<Record<string, OpenIntent>> = {
  todo: "todo:open",
  collabs: "collab:open",
  facturation: "facture:open",
  planning: "event:open",
  agent: "proposition:open",
  pagesvente: "page-vente:open",
  envois: "envois:open",
  appels: "appels:open",
  ideas: "idea:voir",
  briefs: "brief:voir",
  documents: "document:voir",
  contacts: "contact:voir",
  messages: "dm:open",
  // Avis ou remarque d'un créateur sur un mail : sa boîte, sur cet échange.
  mails: "mail:createur",
};

// `roster` est une vue valide gérée à part (pas dans VIEWS). hasOwn : `in`
// traverserait la chaîne de prototypes ("constructor"… passerait).
const isNavView = (id: string) => Object.hasOwn(VIEWS, id) || id === "roster";

function ViewContent({
  active,
  onOpenCreator,
}: {
  active: ViewId;
  onOpenCreator: (name: string) => void;
}) {
  const item = findItem(active);
  if (active === "roster") return <RosterTabs onOpen={onOpenCreator} />;
  const View = VIEWS[active];
  if (View) return <View />;
  return (
    <div className="grid min-h-[40vh] place-items-center rounded-[24px] bg-surface">
      <div className="px-6 text-center">
        {item && <item.icon className="mx-auto h-8 w-8 text-muted-foreground" />}
        <div className="mt-3 text-sm font-medium">Page introuvable</div>
        <div className="mt-1 text-xs text-muted-foreground">
          Elle a peut-être été renommée : choisis une page dans le menu.
        </div>
      </div>
    </div>
  );
}

/**
 * iPhone : page gardée ouverte (cachée) d'un onglet du bas à l'autre. Mémorisée : elle ne se
 * redessine pas à chaque mise à jour de la coque (pastilles, cloche), seulement quand ce qu'elle
 * lit change. Ses données viennent de ses propres lectures et des contextes, jamais des props.
 */
const PhoneKeptView = memo(ViewContent);

/** Pages réservées aux fondateurs (cachées à un membre, côté menus comme côté pages). */
const FOUNDER_ONLY: ViewId[] = ["facturation", "reversements", "compta", "relances", "echeances", "acces", "diagnostique", "agent"];
const NO_HIDDEN_IDS: ViewId[] = [];
/** « Appels » : deux comptes seulement, le niveau fondateur ne suffit pas (src/lib/appelsDb.ts). */
const SANS_APPELS: ViewId[] = ["appels"];
const CACHEES_MEMBRE: ViewId[] = [...FOUNDER_ONLY, ...SANS_APPELS];

/** Vues sans en-tête de page posé par App (elles affichent leur propre titre, ou aucun). */
const NO_PAGE_HEADER: ViewId[] = ["parametres"];

/** Onglets du bas sur téléphone (refonte du 21 déc. 2026, toile Design validée par Marc). */
type PhoneTab = { id: ViewId; label: string; icon: IosTab["icon"] };
// Quatre onglets et un rond « + » (Marc, 29/12/2026, sur un modèle qu'il a choisi). La To-do est sur
// l'Accueil (« Mes tâches »), dans le menu, et s'ouvre par « + » › « Tâche » ; Alfred est dans le menu.
const PHONE_TABS: PhoneTab[] = [
  { id: "aujourdhui", label: "Accueil", icon: TtpHome },
  { id: "collabs", label: "Collabs", icon: TtpCollabs },
  { id: "roster", label: "Roster", icon: TtpPerson },
  { id: "mails", label: "Messages", icon: TtpMail },
];
/** Le « + » : ce qu'on crée, dans la page qui le range. Le plus courant d'abord, près du pouce. */
/** `surPlace` : seulement sur sa propre page (Marc, 31/12/2026 : le menu était trop long), où c'est la seule façon d'en créer. */
const PHONE_CREER: { id: OpenIntent; label: string; view: ViewId; icon: IosTab["icon"]; surPlace?: boolean }[] = [
  { id: "mail:new", label: "Mail", view: "mails", icon: TtpMail, surPlace: true },
  { id: "collab:new", label: "Collab", view: "collabs", icon: TtpCollabs, surPlace: true },
  { id: "todo:new", label: "Tâche", view: "todo", icon: TtpTodo },
  { id: "event:new", label: "Rendez-vous", view: "planning", icon: TtpPlanning },
  { id: "brief:new", label: "Brief", view: "briefs", icon: TtpBrief },
  { id: "contact:new", label: "Contact", view: "contacts", icon: TtpContacts },
  { id: "roster:new", label: "Créateur", view: "roster", icon: TtpPerson },
];

// Écran en cours de téléchargement : la forme de la page, pas un point qui tourne (22/12/2026).
const PANE_FALLBACK = <PageSkeleton />;

// En-tête d'un volet en mode split (titre + fermeture pour le volet de droite).
function PaneHeader({ title, onClose }: { title: string; onClose?: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2.5 md:px-6">
      <h2 className="truncate text-[15px] font-semibold tracking-tight">{title}</h2>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="ml-auto grid h-9 w-9 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
          title="Fermer le volet"
          aria-label="Fermer le volet"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

// Barre d'onglets façon navigateur (desktop). Chaque page ouverte = un onglet.
function TabBar({
  tabs,
  active,
  onSelect,
  onClose,
  onNew,
}: {
  tabs: ViewId[];
  active: ViewId;
  onSelect: (id: ViewId) => void;
  onClose: (id: ViewId) => void;
  onNew: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border px-3 pt-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map((id) => {
        const item = findItem(id);
        const isActive = id === active;
        return (
          <div
            key={id}
            role="button"
            tabIndex={0}
            onClick={() => onSelect(id)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(id)}
            className={cn(
              "group flex shrink-0 cursor-pointer items-center gap-2 rounded-t-lg border border-b-0 px-3 py-2 text-[12px] transition-colors",
              isActive
                ? "border-border bg-panel font-medium text-foreground"
                : "border-transparent text-muted-foreground hover:bg-rowhover",
            )}
          >
            {item && <item.icon className="h-3.5 w-3.5 shrink-0" />}
            <span className="max-w-[130px] truncate">{item?.label ?? id}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose(id);
              }}
              className="grid h-4 w-4 shrink-0 place-items-center rounded text-faint transition-colors hover:bg-border hover:text-foreground"
              aria-label={`Fermer ${item?.label ?? id}`}
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        onClick={onNew}
        className="ml-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
        title="Nouvel onglet"
        aria-label="Nouvel onglet"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Retire de l'adresse ce qu'y a laissé un lien de connexion (jeton, erreur, « # » vide). */
function cleanAuthHash() {
  try {
    if (window.location.hash !== "" || window.location.href.endsWith("#")) window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  } catch {
    /* adresse non modifiable : sans gravité */
  }
}

/** Tient à jour la signature de l'agence que posent les contrats (lib/agencySignature.ts). */
function AgencySignatureSync() {
  const { data } = useAppState<unknown>((st) => st[SIGNATURE_KEY] ?? null);
  useEffect(() => setCurrentSignature(validSig(data)), [data]);
  return null;
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  // Session expirée sans réseau : compte ouvert EN LECTURE sur la copie de l'appareil, en
  // attendant que la session revienne (src/lib/sessionHorsLigne.ts). null hors de ce cas.
  const [offlineUid, setOfflineUid] = useState<string | null>(null);
  // Session ouverte par le lien « Mot de passe oublié » : on demande d'abord le nouveau mot de passe.
  const [recovery, setRecovery] = useState(RETOUR_LIEN === "recovery");
  const [active, setActive] = useState<ViewId>(() => {
    // Restaure la dernière page ouverte (évite de retomber sur l'accueil à chaque refresh).
    try {
      const saved = localStorage.getItem("ttp:view");
      if (saved && pageMerge(saved)) return pageMerge(saved)!.view;
      if (saved && isNavView(saved)) return saved as ViewId;
    } catch {
      /* localStorage indisponible */
    }
    return "aujourdhui";
  });
  // Onglets ouverts (façon navigateur). L'onglet actif = `active`.
  const [tabs, setTabs] = useState<ViewId[]>(() => {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem("ttp:tabs");
    } catch {
      /* localStorage indisponible */
    }
    try {
      const ids = JSON.parse(raw ?? "null");
      if (Array.isArray(ids)) raw = JSON.stringify([...new Set(ids.map((x) => (typeof x === "string" ? pageMerge(x)?.view ?? x : x)))]);
    } catch {
      /* valeur illisible : restoreTabs la remplace */
    }
    return restoreTabs(raw, active, isNavView) as ViewId[];
  });
  // Ref vers l'onglet actif : navigateCurrentTab (stable) lit la valeur à jour.
  const activeRef = useRef(active);
  activeRef.current = active;
  // Sous-onglet demandé (3e niveau de nav : Media kit → Agence…). Posé au clic d'une
  // sous-page, lu par la vue à son montage, réinitialisé sur toute autre nav. Mémorisé avec
  // sa page : après un rechargement, on rouvre la même sous-page (Contrats → Représentation…).
  const [sub, setSub] = useState<string | null>(() => {
    try {
      const savedView = localStorage.getItem("ttp:view");
      if (savedView && pageMerge(savedView)) return pageMerge(savedView)!.sub;
      const saved = JSON.parse(localStorage.getItem("ttp:sub") ?? "null") as { view?: string; sub?: string } | null;
      return saved?.view === active && typeof saved.sub === "string" ? saved.sub : null;
    } catch {
      return null; // stockage indisponible ou valeur illisible
    }
  });
  // Volet secondaire (multi-pages côte à côte, desktop) + son menu contextuel.
  const [splitView, setSplitView] = useState<ViewId | null>(() => {
    try {
      const saved = localStorage.getItem("ttp:split");
      // isNavView (et pas seulement VIEWS) → 'roster' est une cible de split valide,
      // donc restaurable après un refresh comme les autres vues.
      if (saved && isNavView(saved)) return saved as ViewId;
    } catch {
      /* localStorage indisponible */
    }
    return null;
  });
  const [ctxMenu, setCtxMenu] = useState<{ id: ViewId; x: number; y: number } | null>(null);
  // Thème mémorisé PAR APPAREIL (Clair, Verre, Noir ou Auto), déjà posé par initAccent().
  const [theme, setTheme] = useState<ThemeChoice>(() => getThemeChoice());
  const [resolved, setResolved] = useState<ResolvedTheme>(() => resolveTheme(getThemeChoice()));
  // Noir et Verre sont les deux thèmes sombres.
  const dark = resolved !== "studio";
  // Dernier thème sombre choisi (Noir ou Verre) : le bouton lune y revient depuis le Clair.
  const lastDark = useRef<"noir" | "verre">(theme === "verre" ? "verre" : "noir");
  // Mode iPhone : écran « Plus » ou « Rechercher » affiché par-dessus la page courante.
  const [phoneScreen, setPhoneScreen] = useState<null | "more" | "search">(null);
  // Emplacement du « + » de la page dans la barre de titre (iPhone).
  const [navSlot, setNavSlot] = useState<HTMLElement | null>(null);
  const actionPage = useActionPage();
  const [query, setQuery] = useState("");
  const [detailCreator, setDetailCreator] = useState<string | null>(null);
  // Cache keep-alive : les vues déjà visitées restent MONTÉES (masquées) pour
  // préserver leur état (saisie Media kit, sous-page, scroll) — que la navigation
  // passe par les onglets, la sidebar (qui remplace le contenu de l'onglet) ou le
  // retour d'une fiche. Capé aux plus récentes pour borner la mémoire.
  const [visitedIds, setVisitedIds] = useState<ViewId[]>([]);
  const [space, setSpace] = useState<"agency" | "portal">("agency");
  const [portalCreator, setPortalCreator] = useState<string | null>(null);
  const creators = useCreators();
  // Pages épinglées (dossier « Raccourcis » en haut de la sidebar) — blob agence.
  const { data: pinnedData } = useAppState<ViewId[]>((s: AppState) => (s["pinnedPages"] as ViewId[]) ?? []);
  const [localPins, setLocalPins] = useState<ViewId[] | null>(null);
  const pinned = localPins ?? pinnedData ?? [];
  // Ordre de la section Favoris (glisser-déposer), partagé comme les favoris.
  // Valeur brute (null : jamais rangé) : l'ordre n'est écrit que si la base a encore celui affiché.
  const { data: favOrderData } = useAppState<string[] | null>((s: AppState) => (s["favoritesOrder"] as string[] | undefined) ?? null);
  const [localFavOrder, setLocalFavOrder] = useState<string[] | null>(null);
  const favOrder = localFavOrder ?? favOrderData ?? [];
  const saveFavOrder = async (ids: string[]) => {
    const shown = favOrder;
    const before = localFavOrder ?? favOrderData;
    setLocalFavOrder(ids);
    const r = await saveAppStateKeyIf("favoritesOrder", ids, before);
    if (r === "conflit") setLocalFavOrder(null); // l'ordre à jour s'affiche
    else if (r === "erreur") {
      setLocalFavOrder(shown);
      toast("Ordre non enregistré, réessaie");
    }
  };
  const togglePin = async (id: ViewId) => {
    // Valeur CIBLE (ce que montre l'étoile), appliquée sur la liste À JOUR et réappliquée
    // si un autre poste a écrit entre-temps : son favori reste.
    const target = !pinned.includes(id);
    const r = await updateAppStateKey<ViewId[]>("pinnedPages", (cur) => {
      const fresh = (cur as ViewId[] | undefined) ?? [];
      if (!target) return fresh.filter((x) => x !== id);
      if (fresh.includes(id)) return fresh;
      return fresh.length >= MAX_PINS ? undefined : [...fresh, id];
    });
    if (r.etat === "ok") setLocalPins(r.valeur);
    else if (r.etat === "annule") toast(`${MAX_PINS} favoris au plus : retire d'abord une étoile`);
    else if (r.etat === "erreur") toast("Favori non enregistré, réessaie");
  };
  // Pages rangées (Paramètres → « Pages affichées ») : hors du menu, de la recherche et des
  // raccourcis, mais toujours ouvrables. Paramètres prévient tout de suite par un événement.
  const { data: parkedData } = useAppState<ViewId[]>(hiddenPagesOf);
  const [localParked, setLocalParked] = useState<ViewId[] | null>(null);
  useEffect(() => {
    const on = (e: Event) => setLocalParked((e as CustomEvent<ViewId[]>).detail);
    window.addEventListener(HIDDEN_PAGES_EVENT, on);
    return () => window.removeEventListener(HIDDEN_PAGES_EVENT, on);
  }, []);
  const parked = localParked ?? parkedData ?? DEFAULT_HIDDEN_PAGES;
  const [profile, setProfile] = useState<
    { role: string; creator_name: string | null } | null | undefined
  >(undefined);
  // Photo de fond du Verre choisie par l'équipe (Paramètres → Apparence) : posée sur ce poste
  // dès que le réglage est lu, et quand un collègue la change.
  useFondVerre(profile?.role === "agency");
  // Chargement du profil : échec persistant après réessais → écran de secours (pas de
  // spinner infini). `profileReload` permet de relancer la tentative depuis l'UI.
  const [profileError, setProfileError] = useState(false);
  const [profileReload, setProfileReload] = useState(0);
  const relancerSession = useRef<(() => void) | null>(null);
  // Niveau agence : 'founder' (Marc & Gianni, accès total) | 'member' (tout sauf
  // Finance & Accès). Défaut 'pending' (non fondateur) : les pages fondateur restent
  // masquées tant que le rôle n'est pas chargé, et aussi en cas d'erreur.
  const [agencyRole, setAgencyRole] = useState<string>("pending");
  // Journal des bugs : dans quel espace (agence ou créateur) le bug est arrivé.
  useEffect(() => setReportRole(profile?.role), [profile?.role]);

  // Navigue l'onglet COURANT vers `id` (comme un lien dans Chrome) : remplace la
  // page de l'onglet actif, ou bascule dessus s'il est déjà ouvert.
  const navigateCurrentTab = useCallback((target: ViewId) => {
    // Gifting et Pipeline vivent dans Collabs (onglets) : on y ouvre le bon onglet.
    const r = collabTabRedirect(target);
    if (r) requestIntent("collabs:tab", r.tab);
    const id = (r?.view ?? target) as ViewId;
    setTabs((prev) => navigateTab(prev, activeRef.current, id) as ViewId[]);
    setActive(id);
  }, []);

  useEffect(() => {
    setThemeChoice(theme);
    if (theme === "noir" || theme === "verre") lastDark.current = theme;
    const sync = () => {
      const r = resolveTheme(theme);
      setResolved(r);
      applyTheme(r);
    };
    sync();
    if (theme !== "auto") return;
    // Auto : suit l'appareil en direct (passage jour/nuit).
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [theme]);

  // Retour de la connexion Instagram d'une créatrice faite depuis sa fiche (ig-callback).
  // Comptes agence seulement : pour une créatrice, c'est son espace qui lit le retour
  // (bandeau « Réessayer » avec la raison), il ne faut pas le lui prendre ici.
  const igRetourAgence = profile?.role === "agency";
  useEffect(() => {
    // Le code Instagram ne se télécharge que pour un vrai retour (« ?instagram=… » dans l'adresse).
    if (!igRetourAgence || !new URLSearchParams(window.location.search).has("instagram")) return;
    let alive = true;
    void import("@/lib/instagram").then(({ consumeIgReturn, RAISON_AGENCE }) => {
      if (!alive) return;
      const back = consumeIgReturn();
      if (back) toast(back.statut === "connected" ? "Instagram connecté ✓ Ses stats arrivent toutes seules" : `Instagram non connecté : ${RAISON_AGENCE[back.raison]} (détail sur sa fiche)`);
    });
    return () => {
      alive = false;
    };
  }, [igRetourAgence]);

  // Mémorise la page courante pour la rouvrir au prochain refresh.
  useEffect(() => {
    try {
      localStorage.setItem("ttp:view", active);
    } catch {
      /* localStorage indisponible */
    }
  }, [active]);

  // Mémorise la sous-page de la page courante.
  useEffect(() => {
    try {
      if (sub) localStorage.setItem("ttp:sub", JSON.stringify({ view: active, sub }));
      else localStorage.removeItem("ttp:sub");
    } catch {
      /* localStorage indisponible */
    }
  }, [active, sub]);

  // Mémorise la liste d'onglets ouverts.
  useEffect(() => {
    try {
      localStorage.setItem("ttp:tabs", JSON.stringify(tabs));
    } catch {
      /* localStorage indisponible */
    }
  }, [tabs]);

  // Invariant : l'onglet actif fait toujours partie de la liste.
  useEffect(() => {
    setTabs((prev) => (prev.includes(active) ? prev : [...prev, active]));
  }, [active]);

  // Mémorise les vues visitées (cache keep-alive), 8 max.
  useEffect(() => {
    setVisitedIds((prev) => (prev.includes(active) ? prev : [...prev, active].slice(-8)));
  }, [active]);

  // iPhone : pages vues, la plus récente d'abord. src/lib/keptPages.ts en tire les pages gardées
  // ouvertes (cachées) : les onglets du bas déjà visités et la dernière page ouverte depuis « Plus ».
  const [phoneRecent, setPhoneRecent] = useState<ViewId[]>([]);
  useEffect(() => {
    setPhoneRecent((prev) => touchRecent(prev, active));
  }, [active]);
  // Sous-onglet de chaque page (Mails › DM Instagram, Roster › Accompagnement…), retrouvé en y
  // revenant par la barre du bas ou « Plus » tant que la page est restée ouverte.
  const subMem = useRef(new Map<ViewId, string | null>());
  useEffect(() => {
    subMem.current.set(active, sub);
  }, [active, sub]);
  // Une page cachée qui change elle-même de sous-onglet le note pour son retour, sans toucher
  // à celui de la page affichée. Une fonction stable par page.
  const subSetters = useRef(new Map<ViewId, (s: string | null) => void>());
  const subSetterFor = (id: ViewId) => {
    let set = subSetters.current.get(id);
    if (!set) {
      set = (s: string | null) => {
        subMem.current.set(id, s);
      };
      subSetters.current.set(id, set);
    }
    return set;
  };
  // Recherche partagée : même objet tant que la requête ne change pas (moins de rendus inutiles).
  const searchValue = useMemo(() => ({ query, setQuery }), [query]);

  // Anti double-montage : jamais la MÊME vue dans les deux volets (évite les ids
  // SVG / compteurs de module dupliqués). Si ça arrive, on ferme le volet droit.
  useEffect(() => {
    if (splitView && splitView === active) setSplitView(null);
  }, [splitView, active]);

  // Mémorise le volet secondaire (ou l'efface quand il est fermé).
  useEffect(() => {
    try {
      if (splitView) localStorage.setItem("ttp:split", splitView);
      else localStorage.removeItem("ttp:split");
    } catch {
      /* localStorage indisponible */
    }
  }, [splitView]);

  // Ferme le menu contextuel sur Échap.
  useEffect(() => {
    if (!ctxMenu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setCtxMenu(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ctxMenu]);

  // Navigation déclenchée par une vue (ex. clic sur une échéance brief/to-do dans le Planning).
  useEffect(() => {
    const onNav = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      // « creator:Nom » : fiche du créateur, par-dessus la page en cours (Retour y revient).
      if (typeof detail === "string" && detail.startsWith("creator:")) {
        const name = detail.slice("creator:".length).trim();
        if (!name) return;
        glisser("avant", () => {
          setPhoneScreen(null);
          setDetailCreator(name);
          setSpace("agency");
        });
        return;
      }
      // « planning:creneaux » : la page, sur cet onglet.
      const [id, onglet] = String(detail ?? "").split(":");
      if (id && isNavView(id)) {
        // Page devenue onglet d'une autre (Échéances, Exclusivités…) : page hôte, bon onglet.
        const merged = pageMerge(id);
        const page = (merged?.view ?? id) as ViewId;
        // Un onglet du bas s'affiche d'un coup, les autres pages glissent.
        glisser(PHONE_TABS.some((x) => x.id === page) ? null : "avant", () => {
          navigateCurrentTab(page);
          setSub(onglet ?? merged?.sub ?? null);
          setDetailCreator(null);
          setSpace("agency");
        });
      }
    };
    window.addEventListener("ttp-navigate", onNav);
    return () => window.removeEventListener("ttp-navigate", onNav);
  }, [navigateCurrentTab]);

  useEffect(() => {
    let hadSession = false;
    let alive = true;
    // Session revenue (ou jamais perdue) : le mode lecture s'arrête, les requêtes repartent.
    const gotSession = (s: Session | null) => {
      if (!s) return;
      hadSession = true;
      setDataBlocked(false);
      setOfflineUid(null);
    };
    // Session gardée mais pas rafraîchie faute de réseau : l'app s'ouvre en lecture sur la copie
    // de CE compte, s'il a retenu son rôle agence sur l'appareil et sans code de double
    // authentification en attente (compteHorsLigne). Les requêtes de données sont coupées avant
    // l'affichage (rien ne part avec la clé publique ; ce qu'on fait est gardé, attente.ts).
    let offlineTried = false;
    // Session gardée sur l'appareil, réseau absent : on attend qu'elle revienne (src/lib/demarrage.ts).
    let attendSession = false;
    const tryOffline = () => {
      if (offlineTried || hadSession) return;
      const gardee = lireSessionGardee(storedSessionRaw());
      if (!gardee || !jetonExpire(gardee, Date.now())) return;
      offlineTried = true;
      void startCopies(gardee.uid).then((p) => {
        const id = compteHorsLigne(gardee, p);
        if (!alive || hadSession || !id) {
          offlineTried = false;
          return;
        }
        // Une déconnexion venue du serveur (session refusée au retour du réseau) recharge l'app.
        hadSession = true;
        setDataBlocked(true);
        setOfflineUid(id);
      });
    };
    // getSession() attend ~25 s hors connexion quand le jeton a expiré : on n'attend pas autant.
    const offlineTimer = setTimeout(tryOffline, navigator.onLine === false ? 0 : PROFILE_COPY_WAIT_MS);
    supabase.auth.getSession().then(({ data, error }) => {
      clearTimeout(offlineTimer);
      gotSession(data.session);
      if (!data.session && isAuthRetryableFetchError(error)) tryOffline();
      // Personne de connecté (hors simple panne de réseau, qui garde la session) : la copie
      // des écrans gardée sur l'appareil part aussi (src/lib/viewCache.ts).
      if (!data.session && !isAuthRetryableFetchError(error)) {
        setDataBlocked(false);
        setOfflineUid(null);
        void wipeCopies();
        oublierEnvoi();
      }
      // Session gardée mais pas rafraîchie faute de réseau : on l'attend, sans montrer la connexion.
      if (sessionEnAttente(data.session, storedSessionRaw())) return void (attendSession = true);
      setSession(data.session);
    });
    // Mode lecture, ou session attendue : au retour du réseau, puis toutes les 20 s, on redemande la session
    // (Supabase la rafraîchit ; TOKEN_REFRESHED arrive alors ici, plus bas).
    const retrySession = () => {
      if ((!isDataBlocked() && !attendSession) || !navigator.onLine) return;
      void supabase.auth.getSession().then(({ data }) => {
        if (!alive) return;
        if (data.session) {
          gotSession(data.session);
          setSession(data.session);
        } else if (attendSession && !sessionEnAttente(null, storedSessionRaw())) {
          // Le serveur a répondu et refuse la session gardée : là, il faut bien se reconnecter.
          attendSession = false;
          setSession(null);
        }
      });
    };
    relancerSession.current = retrySession;
    window.addEventListener("online", retrySession);
    const sessionTimer = setInterval(retrySession, 20_000);
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => {
      // Déconnexion : on recharge l'app. Les mémoires partagées (blob agence, pages gardées
      // en cache, factures de la palette…) ne passent jamais au compte suivant, sur un
      // appareil partagé (agence puis créateur, fondateur puis membre). Le rechargement ne
      // vide pas ce qui est gardé sur l'appareil : la copie des écrans est effacée avant.
      if (e === "SIGNED_OUT") {
        // Envoi de vidéo interrompu gardé sur l'appareil (src/lib/envoiInterrompu.ts) : jamais
        // proposé au compte suivant.
        oublierEnvoi();
        const reload = hadSession;
        setDataBlocked(false);
        setOfflineUid(null);
        void wipeCopies().finally(() => {
          if (reload) window.location.reload();
        });
        if (reload) return;
      }
      if (e === "PASSWORD_RECOVERY") {
        setRecovery(true);
        // Lien « Mot de passe oublié » : les connexions Claude du compte sont coupées
        // (une connexion ouverte depuis une session volée ne survit pas à la reprise du compte).
        // (hors du rappel : un appel à Supabase Auth dedans attendrait la fin du rappel).
        setTimeout(() => void couperMesConnexionsClaude(), 0);
      }
      gotSession(s);
      if (e === "INITIAL_SESSION" && sessionEnAttente(s, storedSessionRaw())) return void (attendSession = true);
      setSession(s);
    });
    return () => {
      alive = false;
      relancerSession.current = null;
      clearTimeout(offlineTimer);
      clearInterval(sessionTimer);
      window.removeEventListener("online", retrySession);
      sub.subscription.unsubscribe();
    };
  }, []);

  // Double authentification (facultative, src/lib/doubleAuth.ts) : un compte qui l'a activée
  // tape son code après la connexion. Lecture locale du jeton (pas d'appel réseau), refaite
  // à chaque nouveau jeton. Lecture impossible : on laisse entrer (le serveur ne l'exige pas).
  const [codeDemande, setCodeDemande] = useState<boolean | undefined>(undefined);
  const jeton = session ? session.access_token : null;
  useEffect(() => {
    if (!jeton) {
      setCodeDemande(undefined);
      return;
    }
    let alive = true;
    supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(
      ({ data }) => alive && setCodeDemande(codeAttendu(data)),
      () => alive && setCodeDemande(false),
    );
    return () => {
      alive = false;
    };
  }, [jeton]);

  // Lien périmé : l'erreur est dite sur l'écran de connexion, l'adresse est remise au propre.
  useEffect(() => {
    if (RETOUR_LIEN === "expired") cleanAuthHash();
  }, []);
  const finishRecovery = () => {
    cleanAuthHash();
    setRecovery(false);
  };

  // Rôle de l'utilisateur connecté (agence vs créateur). Clé = id utilisateur (pas
  // l'objet session, renouvelé à chaque rafraîchissement du jeton).
  // Mode lecture hors connexion (offlineUid) : le compte de la session gardée, sans session.
  const uid = session ? session.user.id : (offlineUid ?? session);
  // Rôle agence retenu sur l'appareil, utilisé faute de réseau (src/lib/viewCopy.ts) : la coque
  // s'ouvre sur la copie des écrans, et le vrai profil est relu dès que le réseau répond.
  const [profileFromCopy, setProfileFromCopy] = useState(false);
  const reloadProfileFromCopy = useRef<(() => void) | null>(null);
  useEffect(() => {
    // Nouvelle session : on repart de zéro → le rôle de l'utilisateur précédent ne
    // fuit jamais et le spinner s'affiche avant la coque.
    setProfile(uid === null ? null : undefined);
    setAgencyRole("pending");
    setTeamSession(null);
    setProfileFromCopy(false);
    if (!uid) return;
    let alive = true;
    let attempt = 0;
    let fromCopy = false;
    let absentOnce = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    setProfileError(false);
    // Copie de l'appareil (écrans + rôle retenu), lue pendant que le profil arrive.
    const remembered = startCopies(uid);
    // Pas de réseau (hors ligne, ou aucune réponse au bout de PROFILE_COPY_WAIT_MS) : le rôle
    // retenu ouvre la coque agence. Seul un compte agence retient son rôle (jamais un créateur
    // ni un compte non rattaché), et seulement celui de CE compte : un défaut réseau ne change
    // jamais le rôle, il fait seulement réutiliser le dernier rôle confirmé par le serveur.
    const openOnRemembered = () => {
      void remembered.then((p) => {
        if (!alive || fromCopy || !p) return;
        fromCopy = true;
        setAgencyRole(p.agency_role);
        setTeamSession(uid);
        setProfileFromCopy(true);
        setProfileError(false);
        setProfile({ role: "agency", creator_name: null });
        // Réessais épuisés avant la lecture du rôle retenu : le profil est quand même relu en fond.
        retry ??= setTimeout(load, 30_000);
      });
    };
    // Ouverte en lecture faute de session (requêtes coupées) : pas la peine d'attendre le réseau.
    const watchdog = setTimeout(openOnRemembered, isDataBlocked() ? 0 : PROFILE_COPY_WAIT_MS);
    const load = () => {
      retry = null;
      // Sans `retry(false)`, le client réessaie seul 3 fois par lecture : l'écran de secours
      // n'arrivait qu'au bout de 35 s. Un serveur muet est coupé au bout de DELAI_PROFIL_MS.
      const coupure = new AbortController();
      const delai = setTimeout(() => coupure.abort(), DELAI_PROFIL_MS);
      supabase
        .from("profiles")
        .select("role,creator_name,agency_role")
        .eq("user_id", uid)
        .abortSignal(coupure.signal)
        .maybeSingle()
        .retry(false)
        .then(({ data, error }) => {
          clearTimeout(delai);
          if (!alive) return;
          if (error) {
            console.error("Chargement du profil échoué:", error);
            if (coupure.signal.aborted || isNetworkFailure(error.message, navigator.onLine)) openOnRemembered();
            // Le serveur a répondu (droits, panne) : on n'ouvre pas la coque sur le rôle retenu.
            else clearTimeout(watchdog);
            // Réessais bornés. Sur échec réseau/RLS, NE PAS basculer en « agence » :
            // un créateur atterrirait dans le mauvais espace. On réessaie puis, si
            // l'échec persiste, on montre un écran de secours (Réessayer / Se déconnecter)
            // au lieu d'un spinner infini. Coque ouverte sur le rôle retenu : on réessaie en
            // fond (et au retour du réseau, plus bas).
            if (attempt < 3) {
              attempt += 1;
              retry = setTimeout(load, 800 * attempt);
            } else if (fromCopy) {
              retry = setTimeout(load, 30_000);
            } else {
              setProfileError(true);
            }
            return;
          }
          clearTimeout(watchdog);
          // Ligne absente = compte non rattaché (écran dédié, jamais la coque agence).
          const row = data as { role: string; creator_name: string | null; agency_role?: string | null } | null;
          // Profil absent juste au retour de la session (une requête partie sans elle) : relu une
          // fois avant de conclure.
          if (fromCopy && !row && !absentOnce) {
            absentOnce = true;
            retry = setTimeout(load, 1500);
            return;
          }
          // Rôle retenu démenti par le serveur : la copie part et l'app repart de zéro.
          if (fromCopy && row?.role !== "agency") {
            void wipeCopies().finally(() => window.location.reload());
            return;
          }
          fromCopy = false;
          setProfileFromCopy(false);
          setAgencyRole(row?.agency_role || "member");
          // Session agence : ses actions préviennent le reste de l'équipe (« qui fait quoi »).
          setTeamSession(row?.role === "agency" ? uid : null);
          setProfile(row ? { role: row.role, creator_name: row.creator_name } : { role: "none", creator_name: null });
          // Rôle retenu pour la prochaine ouverture sans réseau (agence seulement) ; un autre
          // rôle ne garde aucune copie sur l'appareil.
          if (row) marquerMaison();
          if (row?.role === "agency") void saveProfileCopy(uid, row);
          else void wipeCopies();
        });
    };
    // Retour du réseau alors que la coque tourne sur le rôle retenu : profil relu tout de suite.
    const onOnline = () => {
      if (!fromCopy) return;
      if (retry) clearTimeout(retry);
      load();
    };
    // Session revenue après une ouverture en lecture (session expirée hors connexion) : même chose.
    reloadProfileFromCopy.current = onOnline;
    window.addEventListener("online", onOnline);
    load();
    return () => {
      alive = false;
      clearTimeout(watchdog);
      if (retry) clearTimeout(retry);
      window.removeEventListener("online", onOnline);
      reloadProfileFromCopy.current = null;
    };
  }, [uid, profileReload]);
  const hasSession = !!session;
  useEffect(() => {
    if (hasSession) reloadProfileFromCopy.current?.();
  }, [hasSession]);

  // Accueil de l'agence ouvert : les autres pages principales se préparent en silence.
  const agenceOuverte = profile?.role === "agency";
  useEffect(() => (agenceOuverte ? prechargerPages() : undefined), [agenceOuverte]);

  // Copie des écrans de l'appareil : lue avant d'afficher la coque agence (au plus
  // COPY_READ_WAIT_MS ; plus lente, elle n'est pas attendue et les pages chargent comme avant),
  // puis versée dans le cache des pages une fois le rôle agence connu (src/lib/viewCache.ts).
  const [copiesReadFor, setCopiesReadFor] = useState<string | null>(null);
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    const done = () => {
      if (alive) setCopiesReadFor(uid);
    };
    const timer = setTimeout(done, COPY_READ_WAIT_MS);
    void startCopies(uid).finally(() => {
      clearTimeout(timer);
      done();
    });
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [uid]);
  const copiesUid = profile?.role === "agency" && uid && copiesReadFor === uid ? uid : null;
  // Versée pendant le rendu (sans effet si c'est déjà fait) : les pages, rendues juste après,
  // trouvent la copie dans le cache dès leur premier rendu.
  // Ouverture en lecture sans session : la copie est montrée, rien ne s'écrit sur l'appareil.
  if (copiesUid) applyCopies(copiesUid, !!session);

  // Audit de santé auto (matin/soir) : au chargement, si le dernier date de +8 h.
  // Réservé au fondateur (les checks lisent des données finance/RLS), jamais sur le rôle retenu.
  useEffect(() => {
    if (profile?.role !== "agency" || agencyRole !== "founder" || profileFromCopy) return;
    void maybeAutoRun();
    // Factures émises ailleurs (Alfred, ancienne app iPhone) ou PDF pas encore rangé : rattrapés sans bruit.
    // Puis les contrats signés qui n'ont pas de PDF, pour qu'ils soient eux aussi dans Drive.
    const t = setTimeout(() => void import("@/lib/factureFigeeDb").then((m) => m.rattraperFactures()).catch(() => {}).then(() => import("@/lib/driveDb")).then((m) => m.rattraperContrats()).catch(() => {}), 20_000);
    return () => clearTimeout(t);
  }, [profile, agencyRole, profileFromCopy]);

  const select = (id: ViewId, subId?: string) => {
    // Page devenue onglet d'une autre (refonte du menu) : on ouvre la page hôte, sur cet onglet.
    const merged = pageMerge(id);
    navigateCurrentTab(merged?.view ?? id);
    setSub(merged?.sub ?? subId ?? null); // sous-page ciblée (ou reset si nav normale)
    setPhoneScreen(null);
    setQuery("");
    setDetailCreator(null);
    setSpace("agency");
  };
  // Ouvre `id` dans un NOUVEL onglet (ou bascule dessus s'il est déjà ouvert).
  const openInNewTab = (target: ViewId) => {
    const r = collabTabRedirect(target);
    if (r) requestIntent("collabs:tab", r.tab);
    const merged = pageMerge(target);
    const id = (r?.view ?? merged?.view ?? target) as ViewId;
    setTabs((prev) => addTab(prev, id) as ViewId[]);
    setActive(id);
    setSub(merged?.sub ?? null);
    setQuery("");
    setDetailCreator(null);
    setSpace("agency");
  };
  // Ferme un onglet ; si c'était l'actif, bascule sur un voisin.
  const closeTab = (id: ViewId) => {
    const res = closeTabState(tabs, active, id);
    setTabs(res.tabs as ViewId[]);
    if (res.active !== active) setActive(res.active as ViewId);
    if (splitView === id) setSplitView(null);
  };
  const newTab = () => openInNewTab("aujourdhui");
  // Clic sur un onglet : bascule dessus (et referme un éventuel drill-down).
  const switchTab = (id: ViewId) => {
    setActive(id);
    setSub(null);
    setDetailCreator(null);
    setSpace("agency");
  };
  // Ce qui a été fait sans réseau part dès qu'une session est ouverte (src/lib/attente.ts).
  const compteOuvert = session?.user.id;
  useEffect(() => {
    if (compteOuvert) demarrerAttente();
  }, [compteOuvert]);
  // Clic droit sur un élément du menu (desktop) → menu contextuel.
  const onItemContext = (id: ViewId, e: ReactMouseEvent) => {
    e.preventDefault();
    const x = Math.min(e.clientX, window.innerWidth - 230);
    const y = Math.min(e.clientY, window.innerHeight - 150);
    setCtxMenu({ id, x, y });
  };
  const toggleTheme = () => setTheme(dark ? "studio" : lastDark.current);
  // Ouverte en lecture sans session (hors connexion) : signOut() échouerait sans rien effacer.
  // La copie de l'appareil et la session gardée partent ici, puis l'app repart de zéro.
  const logout = async () => {
    // Du travail pas encore envoyé : il reste sur l'appareil, à ce compte, mais on le dit avant.
    const { attente, soucis } = etatAttente();
    if (attente + soucis > 0) {
      const mots = (fr: string, v?: Record<string, string | number>) => translate(langueAppareil(), fr, v);
      if (!(await askConfirm({ title: mots("{n} en attente", { n: attente + soucis }), message: mots("Pas encore envoyé. Ça partira quand tu te reconnecteras sur ce téléphone."), confirmLabel: mots("Se déconnecter") }))) return;
    }
    if (!session && offlineUid) {
      setDataBlocked(false);
      void wipeCopies().finally(() => {
        forgetStoredSession();
        window.location.reload();
      });
      return;
    }
    // Serveur muet ou en panne : signOut() n'efface rien et le bouton semblait mort. Passé un délai,
    // l'appareil oublie la session lui-même.
    void Promise.race([seDeconnecter().catch(() => {}), new Promise((r) => setTimeout(r, DELAI_DECONNEXION_MS))]).then(() => {
      if (!storedSessionRaw()) return;
      void wipeCopies().finally(() => {
        forgetStoredSession();
        window.location.reload();
      });
    });
  };
  // Stable : les pages gardées ouvertes sur iPhone (PhoneKeptView) ne se redessinent pas pour elle.
  const openDetail = useCallback((name: string) => {
    glisser("avant", () => {
      setDetailCreator(name);
      setPhoneScreen(null);
    });
  }, []);
  // Navigation depuis la recherche globale : garde la requête pour que la vue
  // cible filtre dessus (contrairement à `select` qui remet à zéro).
  const gotoSearch = (id: ViewId) => {
    navigateCurrentTab(id);
    setDetailCreator(null);
    setSpace("agency");
    setPhoneScreen(null);
  };
  const openPortal = (name: string) => {
    setPortalCreator(name);
    setDetailCreator(null);
    setSpace("portal");
  };
  const changeSpace = (s: "agency" | "portal") => {
    setSpace(s);
    setDetailCreator(null);
  };

  // Rôle agence : fondateur = accès total ; membre = tout SAUF Finance & Accès.
  const isFounder = agencyRole === "founder";
  // Liste stable d'un rendu à l'autre : les pages gardées ouvertes qui la lisent ne se redessinent pas pour rien.
  const litAppels = useLitAppels(isFounder);
  const hiddenIds = !isFounder ? CACHEES_MEMBRE : litAppels ? NO_HIDDEN_IDS : SANS_APPELS;
  const canSee = (id: ViewId) => !hiddenIds.includes(id);
  // Dans les menus : ni les pages fondateur (pour un membre), ni les pages rangées.
  const navHidden = [...hiddenIds, ...parked];
  const inNav = (id: ViewId) => !navHidden.includes(id);
  // Volet secondaire affiché SEULEMENT si la vue est autorisée (un volet restauré du
  // localStorage ne doit jamais montrer une page fondateur à un membre).
  const splitShown = splitView && canSee(splitView) ? splitView : null;

  // Pages mises en favoris : ajoutées à la section Favoris (menu et écran « Plus »).
  const pinnedNavItems = pinned
    .filter(inNav)
    .map((id) => findPinnable(id))
    .filter((i): i is NavItem => !!i)
    .map((i): NavItem => ({ id: i.id, label: i.label, icon: i.icon }));
  const navFiltered = withFavorites<NavItem, NavFamily>(
    NAV.map((f) => ({ ...f, items: f.items.filter((i) => inNav(i.id)) })).filter((f) => f.items.length > 0),
    pinnedNavItems,
    (items) => ({ id: FAVORIS_ID, label: "Favoris", icon: Star, fixed: true, items }),
  );

  // Page qui affiche encore la copie de l'appareil (src/lib/viewCopy.ts) : sa date, pour la
  // mention « À jour à … » sous le bandeau hors connexion. Rien sur une fiche créateur ni « Plus ».
  const copyAt = useCopyAge(detailCreator || phoneScreen ? [] : (PAGE_COPY_KEYS[active] ?? []));
  // Cloche : lue pour l'agence seulement (un créateur ne la voit jamais : pas de lectures pour rien).
  const { items: notifs, dismiss: dismissNotifs } = useNotifications(profile?.role === "agency", profile?.role === "agency" && agencyRole === "founder");
  // Pastilles du menu, des onglets iPhone et de l'écran « Plus » : nouveautés pas encore
  // vues + choses à traiter, par page. Une page ouverte compte comme vue (à l'ouverture,
  // en la quittant et quand l'app passe en arrière-plan).
  const seenUid = uid ?? undefined;
  const viewing = useMemo(() => [active, splitShown].filter((x): x is ViewId => !!x), [active, splitShown]);
  const navBadgesBase = useNavBadges(seenUid, notifs, viewing);
  // + objets sur lesquels un créateur a écrit (tâches, idées, briefs, mails) : repères
  // « nouveau » écrits par la base (activity_events), effacés à l'ouverture de l'objet.
  const activity = useActivityEvents("agency", profile?.role === "agency");
  const navBadges = useMemo(() => {
    const out: Record<string, number> = { ...navBadgesBase };
    for (const [page, n] of Object.entries(activity.counts)) out[page] = (out[page] ?? 0) + n;
    return out;
  }, [navBadgesBase, activity.counts]);
  /** Compteur d'un onglet de la barre du bas : la page, plus les pages qui sont devenues ses onglets. */
  const tabBadge = (id: ViewId) =>
    Object.entries(PAGE_MERGES).reduce((n, [page, m]) => (m?.view === id ? n + (navBadges[page] ?? 0) : n), navBadges[id] ?? 0) || undefined;
  const viewingKey = viewing.join("|");
  useEffect(() => {
    if (!seenUid) return;
    const pages = viewingKey.split("|");
    markNavSeen(pages);
    const onHide = () => {
      if (document.visibilityState === "hidden") markNavSeen(pages);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      markNavSeen(pages);
    };
  }, [seenUid, viewingKey]);
  const title = viewTitle(active);

  // ── Affichage iPhone (téléphone) ──
  const iosPhone = useIsPhone();
  // App iPhone : les pages des onglets du bas s'ouvrent d'avance, cachées (`KeptPage`).
  useEffect(() => {
    if (!agenceOuverte || !iosPhone || !estAppNative()) return;
    suivreDefilement();
    return preparerOnglets(
      PHONE_TABS.map((t) => t.id),
      (id) => {
        marquerRappel(); // ce que la page cachée lit arrive entre deux gestes
        startTransition(() => setPhoneRecent((prev) => (prev.includes(id) ? prev : [...prev, id])));
      },
      // Une page entière, c'est lourd : seulement après un vrai calme, pas entre deux glissements.
      () => enDefilement(undefined, 1800) || document.hidden || !!document.querySelector("[data-copie]"),
    );
  }, [agenceOuverte, iosPhone]);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Onglets du bas (refonte du 21 déc. 2026) : Accueil, Collabs, Alfred, Messages, Créateurs.
  // Un membre sans accès aux agents a sa To-do à la place d'Alfred. Le reste de l'app est dans
  // « Menu » (bouton en haut à gauche), qui porte un point quand une autre page a du nouveau.
  const phoneTabs = PHONE_TABS.filter((t) => inNav(t.id));
  const tabIds = phoneTabs.map((t) => t.id);
  // Page Menu du téléphone : les favoris dans l'ordre choisi (le même que sur l'ordinateur) et les familles, sans les
  // pages de la barre du bas, déjà sous le doigt.
  const [favorisOuverts, setFavorisOuverts] = useState(false);
  const horsBarre = (i: { id: string }) => !tabIds.includes(i.id as ViewId);
  const favorisTous = orderByIds(navFiltered.find((f) => f.id === FAVORIS_ID)?.items ?? [], favOrder);
  const favorisTel = favorisTous.filter(horsBarre);
  const corbeille = { id: "corbeille", label: "Corbeille", icon: Trash2 };
  const famillesTel = navFiltered.filter((f) => f.id !== FAVORIS_ID).map((f) => ({ id: f.id, label: f.label, items: f.items.filter(horsBarre) as MoreItem[] })).filter((f) => f.items.length > 0);
  const menuTel = famillesTel.some((f) => f.id === "reglages")
    ? famillesTel.map((f) => (f.id === "reglages" ? { ...f, items: [...f.items, corbeille] } : f))
    : [...famillesTel, { id: "reglages", label: "Réglages", items: [corbeille] }];
  /** Pages qu'on peut encore mettre en favoris, sous-pages comprises (Relances, DM Instagram…). */
  const favorisPossibles = NAV.flatMap((f) => f.items.flatMap((i) => [i, ...(i.children ?? []).filter((c) => c.pinnable).flatMap((c) => findPinnable(c.id as ViewId) ?? [])]))
    .filter((i) => inNav(i.id) && horsBarre(i) && !favorisTous.some((x) => x.id === i.id));
  const iosTabs: IosTab[] = phoneTabs.map((t) => ({ id: t.id, label: t.label, icon: t.icon, badge: tabBadge(t.id) }));
  const menuDot = Object.entries(navBadges).some(([id, c]) => c > 0 && !tabIds.includes(pageMerge(id)?.view ?? (id as ViewId)) && inNav(id as ViewId));
  const iosActive = phoneScreen ? "" : tabIds.includes(active) ? active : "";
  // Pages gardées ouvertes (cachées) sur iPhone : au plus 5, jamais une page réservée aux fondateurs pour un membre.
  const phoneKept = iosPhone ? keptPages({ recent: phoneRecent, active, tabs: tabIds, allowed: canSee }) : [];
  // Page affichée : celle en cours, sauf quand « Plus », « Rechercher » ou une fiche créateur passe par-dessus.
  const phonePageShown = !phoneScreen && !detailCreator;
  // Barre du bas et « Plus » : une page restée ouverte rouvre son sous-onglet (un sous-onglet demandé l'emporte).
  const phoneSelect = (id: ViewId, subId?: string) => select(id, subId ?? subToRestore(id, phoneKept, subMem.current));
  // Écran « Rechercher » : garde la requête (la page filtre dessus) et rouvre le sous-onglet de
  // la page si elle est restée ouverte, au lieu de lui passer celui de la page d'avant.
  const phoneGotoSearch = (id: ViewId) => {
    gotoSearch(id);
    setSub(subToRestore(id, phoneKept, subMem.current) ?? null);
  };
  // Chaque écran garde sa position de défilement, comme les onglets d'une app iOS.
  const screenKey = phoneScreen ?? (detailCreator ? `d:${detailCreator}` : active);
  const scrollMem = useRef(new Map<string, number>());
  const lastScroll = useRef(0);
  const prevScreen = useRef(screenKey);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || prevScreen.current === screenKey) return;
    const avant = prevScreen.current;
    scrollMem.current.set(avant, lastScroll.current);
    prevScreen.current = screenKey;
    // Sur le site, seulement autour de la fiche d'un créateur (la liste retrouve sa place au retour) et entre des
    // onglets gardés ouverts, qui défilent dans la même zone.
    if (!iosPhone && !("onglets" in el.dataset) && !screenKey.startsWith("d:") && !avant.startsWith("d:")) return;
    const y = scrollMem.current.get(screenKey) ?? 0;
    lastScroll.current = y;
    return rendrePlace(el, y);
  }, [screenKey, iosPhone]);
  const scrollTop = () => scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  // Glisser depuis le bord gauche fait comme le bouton « ‹ » de la barre de titre : fiche
  // créateur → page d'origine, page ouverte depuis « Plus » → « Plus ». Un mail ouvert dans
  // Mails (ou dans la fiche) se referme d'abord : sa zone est plus profonde.
  const fermerMenu = () => {
    setPhoneScreen(null);
    if (!tabIds.includes(active)) phoneSelect(tabIds[0]);
  };
  const edgeBack = phoneScreen === "more" ? fermerMenu
    : phoneScreen ? null
    : detailCreator ? () => setDetailCreator(null)
    : !tabIds.includes(active) ? () => setPhoneScreen("more")
    : null;
  useEdgeSwipeBack(scrollRef, edgeBack, iosPhone);
  // Glisser vers la gauche depuis un onglet du bas ouvre le Menu, vers la droite le referme (Marc, 31/12/2026).
  useGlisseMenu(scrollRef, !iosPhone || detailCreator ? null
    : phoneScreen === "more" ? { droite: () => glisser("arriere", fermerMenu) }
    : !phoneScreen && tabIds.includes(active) ? { gauche: () => glisser("avant", () => setPhoneScreen("more")) }
    : null);

  // Pastille sur l'icône de l'app (écran d'accueil iPhone) : même chiffre que la cloche
  // (notifications ni lues ni archivées), remise au bon chiffre au retour au premier plan
  // (le service worker l'augmente à chaque push reçu app fermée). Côté créateur, c'est
  // l'espace créateur qui la tient.
  const isAgency = profile?.role === "agency";
  // App iPhone : les actions de l'appui long sur l'icône.
  useEffect(() => {
    if (estAppNative() && isAgency) poserRaccourcis("agence");
  }, [isAgency]);

  const notifLocal = useNotifLocal();
  useAppBadge(unreadCount(notifs.filter((n) => !n.read).map((n) => n.id), notifLocal.read, notifLocal.archived), isAgency);

  // Notifications de mails : ouvrir Mails les retire (comme Gmail) ; le service worker
  // demande où l'on est pour ne pas afficher un mail qu'on a déjà sous les yeux.
  const onMails = isAgency && space === "agency" && (active === "mails" || splitShown === "mails");
  useCloseMailNotifications(onMails);
  useEffect(() => {
    if (isAgency) setCurrentPlace(onMails ? "mails" : space === "agency" ? active : "portal");
  }, [isAgency, onMails, space, active]);

  // Lien d'ouverture d'une notification (src/lib/deepLink.ts) : Mails, sur le fil du mail.
  const creatorLinkReq = useRef(0);
  useEffect(() => {
    if (!isAgency) return;
    const run = () => {
      const lu = takeDeepLink((x) => x.open === "mails" || x.open === "accueil" || (x.open === "view" && isNavView(x.view)));
      const l = lu?.open === "accueil" ? { open: "view" as const, view: "aujourdhui" } : lu;
      if (!l || (l.open !== "mails" && l.open !== "view")) return;
      // Lien d'une fiche créateur (« Partager le lien », cloche) : sa fiche, par-dessus le Roster
      // (Retour y revient). Créateur introuvable (supprimé) : le Roster seul.
      const creatorId = creatorIdOf(l);
      if (creatorId) {
        const req = ++creatorLinkReq.current;
        navigateCurrentTab("roster");
        setSub(null);
        setDetailCreator(null);
        setSpace("agency");
        setPhoneScreen(null);
        void creatorNameById(creatorId).then((name) => {
          if (req !== creatorLinkReq.current) return; // un autre lien est arrivé entre-temps
          if (name) setDetailCreator(name);
          else toast("Fiche introuvable");
        });
        return;
      }
      creatorLinkReq.current++;
      if (l.open === "view") {
        // Une marque proposée par Alfred : « Trouver des contacts » s'ouvre sur elle.
        if (l.view === "contacts" && l.chercher) requestIntent("contacts:chercher", l.chercher);
        // Une page devenue l'onglet d'une autre (DM Instagram dans Messagerie) : l'hôte, sur cet onglet.
        const hote = pageMerge(l.view);
        navigateCurrentTab((hote?.view ?? l.view) as ViewId);
        setSub(hote?.sub ?? null);
        // Puis l'objet visé : la tâche, la collab, la facture, la conversation… Demandé après la page :
        // Gifting et Négociations sont des onglets de Collabs, qui passe l'objet à l'onglet ouvert.
        const onglet = collabTabRedirect(l.view);
        const intention = OUVRIR_OBJET[l.view];
        if (l.item && onglet) requestIntent("collabs:tab", `${onglet.tab}@${l.item}`);
        else if (l.item && intention) requestIntent(intention, l.item);
      } else {
        requestIntent("mail:open", JSON.stringify({ thread: l.thread, box: l.box }));
        navigateCurrentTab("mails");
        setSub(null);
      }
      setDetailCreator(null);
      setSpace("agency");
      setPhoneScreen(null);
    };
    run();
    return onDeepLink(run);
  }, [isAgency, navigateCurrentTab]);

  // Ouverture de l'app : blocs gris, puis un message si le réseau ne répond pas. Le même élément
  // d'une étape à l'autre (session, code, profil) : son attente ne repart pas de zéro.
  const attente = (echec = false) => (
    <AttenteDemarrage
      echec={echec}
      onRetry={() => {
        relancerSession.current?.();
        setProfileReload((n) => n + 1);
      }}
      onLogout={logout}
    >
      {BOOT_APP || session ? (
        <BootSkeleton />
      ) : (
        <div className="grid min-h-screen place-items-center bg-background">
          <Loader variant="dot-matrix" size={26} className="text-muted-foreground" />
        </div>
      )}
    </AttenteDemarrage>
  );
  if (session === undefined && !offlineUid) return attente();
  if (!session && !offlineUid)
    return (
      <Suspense
        fallback={
          <div className="grid min-h-screen place-items-center bg-background">
            <Loader variant="dot-matrix" size={26} className="text-muted-foreground" />
          </div>
        }
      >
        <Login lienPerime={RETOUR_LIEN === "expired"} />
      </Suspense>
    );
  // Session revenue sur une app ouverte en lecture : la coque reste affichée pendant la
  // vérification (un code demandé remplace bien la coque, plus bas).
  if (session && codeDemande === undefined && !profileFromCopy) return attente();
  if (session && codeDemande) return <DoubleAuthCodeScreen onDone={() => setCodeDemande(false)} onLogout={logout} />;
  // Session OK mais profil pas encore chargé ; réessais épuisés : une sortie (Réessayer / Se déconnecter).
  if (profile === undefined) return attente(profileError);

  // Lien « Mot de passe oublié » : choisir le nouveau mot de passe avant d'entrer (agence ou créateur).
  if (recovery) return <PasswordRecoveryScreen creatorName={profile?.role === "creator" ? profile.creator_name : null} onDone={finishRecovery} />;

  // Espace CRÉATEUR : vue dédiée quand un créateur se connecte
  if (profile?.role === "creator" && profile.creator_name) {
    return (
      // Thème partagé (Paramètres : Clair, Verre, Sombre, Auto), comme côté agence.
      <ThemeContext.Provider value={{ dark, toggle: toggleTheme, theme, setTheme }}>
      <Suspense fallback={<BootSkeleton />}>
        <CreatorSpace
          name={profile.creator_name}
          dark={dark}
          onToggleTheme={toggleTheme}
          onLogout={logout}
        />
      </Suspense>
      {/* Notifications et questions de l'espace créateur (la coque agence n'est pas montée ici). */}
      <Suspense fallback={null}><DocumentsRecus role="createur" nom={profile.creator_name} /></Suspense>
      <Toaster />
      <RepereDemo />
      <ConfirmHost />
      </ThemeContext.Provider>
    );
  }

  // Espace FREELANCE (talent manager externe, 20/12) : ses créateurs seulement, par les
  // fonctions SQL fl_* ; la base lui refuse tout le reste (voir views/FreelanceSpace.tsx).
  if (profile?.role === "freelance") {
    return (
      <ThemeContext.Provider value={{ dark, toggle: toggleTheme, theme, setTheme }}>
      <Suspense fallback={<BootSkeleton />}>
        <FreelanceSpace dark={dark} onToggleTheme={toggleTheme} onLogout={logout} />
      </Suspense>
      <Toaster />
      <ConfirmHost />
      </ThemeContext.Provider>
    );
  }

  // Compte sans profil, créateur sans nom rattaché ou rôle inconnu : pas de coque agence.
  if (!profile || profile.role !== "agency") {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-6">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-6 text-center shadow-sm">
          <p className="text-sm font-semibold text-foreground">Compte non rattaché</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Ton compte n'est pas encore relié à un espace. Contacte ton agence pour qu'elle termine la configuration.
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setProfileReload((n) => n + 1)}
              className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              Réessayer
            </button>
            <button
              type="button"
              onClick={logout}
              className="rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-rowhover"
            >
              Se déconnecter
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Copie des écrans pas encore lue : on attend (un instant, voir COPY_READ_WAIT_MS) pour que
  // chaque page la trouve à son premier rendu.
  if (!copiesUid) return <BootSkeleton />;

  // Portail créateur (mode agence) : on rend le VRAI espace créateur en PLEIN ÉCRAN
  // (mêmes onglets/données via RLS agence) avec une bannière de sortie + un sélecteur.
  // → visualiser l'espace d'un créateur sans se déconnecter.
  if (space === "portal") {
    const pc = portalCreator ?? creators[0]?.name ?? null;
    if (!pc) {
      return (
        <div className="grid min-h-screen place-items-center bg-background p-6 text-center">
          <div>
            <p className="text-sm text-muted-foreground">Aucun créateur dans le roster.</p>
            <button type="button" onClick={() => setSpace("agency")} className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90">
              Retour à l'espace agence
            </button>
          </div>
        </div>
      );
    }
    return (
      <ThemeContext.Provider value={{ dark, toggle: toggleTheme, theme, setTheme }}>
      <Suspense fallback={<BootSkeleton />}>
        {/* key : changer de créateur repart d'un espace neuf (formulaires, listes,
            infos) au lieu d'enregistrer les données du précédent sur le suivant. */}
        <CreatorSpace
          key={pc}
          name={pc}
          dark={dark}
          onToggleTheme={toggleTheme}
          onLogout={logout}
          preview={{ onExit: () => setSpace("agency"), onPick: setPortalCreator, creators }}
        />
      </Suspense>
      <Toaster />
      <ConfirmHost />
      </ThemeContext.Provider>
    );
  }

  // Barre du haut (recherche + profil + notifs + thème) — partagée normal/split.
  const topBar = (
    // Ordinateur : recherche, notifications et thème vivent dans le menu (maquette) ;
    // cette barre ne sert plus qu'aux écrans étroits hors mode iPhone.
    <header className="flex items-center gap-4 px-4 pt-5 md:hidden">
      {/* recherche globale (filtre + navigation) */}
      <GlobalSearch query={query} setQuery={setQuery} onOpenCreator={openDetail} onGoto={gotoSearch} hidden={navHidden} />
      {/* right cluster */}
      <div className="ml-auto flex shrink-0 items-center gap-2.5">
        <Notifications items={notifs} onDismiss={dismissNotifs} onOpenPage={(p) => select(p as ViewId)} />
        {/* Thème : desktop uniquement (sur mobile → Paramètres → Apparence, gain de place) */}
        <button
          type="button"
          onClick={toggleTheme}
          className="hidden h-10 w-10 place-items-center rounded-full bg-surface text-foreground shadow-sm transition-colors hover:bg-rowhover md:grid"
          aria-label="Basculer le thème"
        >
          {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
    </header>
  );

  // Contenu principal (portail / fiche créateur / vue nav). Sans le <h1> ni la
  // barrière : chaque volet ajoute sa propre ErrorBoundary autour.
  const accessDenied = (
    <div className="grid h-full place-items-center p-6 text-center">
      <div className="max-w-sm">
        <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl bg-panel text-muted-foreground"><LogOut className="h-5 w-5" /></div>
        <p className="text-sm font-semibold text-foreground">Accès réservé aux fondateurs</p>
        <p className="mt-1 text-xs text-muted-foreground">Ton compte n'ouvre pas cette page. Demande à Marc ou à Gianni.</p>
      </div>
    </div>
  );
  const mainInner =
    detailCreator ? (
      <CreatorDetail key={detailCreator} name={detailCreator} onBack={() => setDetailCreator(null)} onOpenPortal={openPortal} />
    ) : !canSee(active) ? (
      accessDenied
    ) : (
      <NavSubContext.Provider value={sub}>
        <ViewContent active={active} onOpenCreator={openDetail} />
      </NavSubContext.Provider>
    );
  // (Le mode portail a déjà fait un return anticipé plus haut : ici space === "agency".)
  const primaryTitle = detailCreator ? titleCase(detailCreator) : canSee(active) ? title : "Accès réservé";
  // Paramètres n'a pas d'en-tête de page (le titre vit en tête de sa colonne de réglages).
  // App iPhone : sur un onglet du bas, le Menu rejoint la recherche et les notifications à droite,
  // et le grand titre de la page prend sa place à gauche.
  const ongletPrincipal = estMiseEnPageIphone() && !phoneScreen && !detailCreator && tabIds.includes(active) && !NO_PAGE_HEADER.includes(active);
  // App iPhone, page ouverte depuis le Menu : la barre garde le retour et les boutons de la page.
  // La recherche et les notifications restent dans le Menu.
  const pageSecondaire = estMiseEnPageIphone() && !phoneScreen && (!!detailCreator || !tabIds.includes(active));
  const showPrimaryH1 = !detailCreator && !NO_PAGE_HEADER.includes(active);
  // Multi-pages actif dès qu'il y a ≥ 2 onglets ou un volet latéral.
  // (Mode iPhone : une seule page affichée à la fois, comme une app ; les onglets du bas déjà
  // vus restent ouverts et cachés dans la mise en page simple, voir phoneKept.)
  const multi = !iosPhone && (tabs.length > 1 || splitShown != null);
  // Overlay = fiche créateur (rendue PAR-DESSUS les vues nav, qui restent montées
  // en dessous pour ne pas perdre leur état).
  const overlayActive = !!detailCreator;
  // Vues gardées montées = onglets ouverts ∪ vues récemment visitées (jamais une
  // vue réservée aux fondateurs pour un membre).
  const aliveIds = [...new Set<ViewId>([...tabs, ...visitedIds])].filter(canSee);

  return (
    <ThemeContext.Provider value={{ dark, toggle: toggleTheme, theme, setTheme }}>
    <RestrictedViewsContext.Provider value={hiddenIds}>
    <SearchContext.Provider value={searchValue}>
    <NavSubSetContext.Provider value={setSub}>
      {/* Refonte (21 déc. 2026) : menu blanc collé à gauche, contenu sur le gris, sans marge autour. */}
      <div className={iosPhone ? "app-frame h-[100dvh] bg-background" : "app-frame h-[100dvh] bg-background p-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] md:p-0"}>
        <div className="flex h-full overflow-hidden">
          {/* Desktop sidebar */}
          <div className="hidden h-full md:block">
            <Sidebar
              active={active}
              activeSub={sub}
              onSelect={select}
              onLogout={logout}
              space={space}
              onSpaceChange={changeSpace}
              onItemContext={onItemContext}
              pinned={pinned.filter(inNav)}
              onTogglePin={togglePin}
              favOrder={favOrder}
              onFavReorder={(ids) => void saveFavOrder(ids)}
              hidden={navHidden}
              userId={uid!}
              badges={navBadges}
              search={<GlobalSearch variant="sidebar" query={query} setQuery={setQuery} onOpenCreator={openDetail} onGoto={gotoSearch} hidden={navHidden} onActivate={openCommandPalette} />}
              tools={
                <>
                  <Notifications variant="sidebar" items={notifs} onDismiss={dismissNotifs} onOpenPage={(p) => select(p as ViewId)} />
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-foreground/60 transition-colors hover:bg-rowhover hover:text-foreground"
                    aria-label={dark ? "Passer en clair" : "Passer en sombre"}
                    title={dark ? "Passer en clair" : "Passer en sombre"}
                  >
                    {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  </button>
                </>
              }
              onItemSplit={(id) => {
                if (id !== active) setSplitView(id);
              }}
            />
          </div>

          {/* Main panel */}
          <div className={cn("shell-panel flex min-w-0 flex-1 flex-col overflow-hidden bg-panel", !iosPhone && "rounded-[20px] md:rounded-none")}>
            {!multi ? (
              /* Une seule page : mise en page d'origine (l'en-tête défile avec le contenu). */
              <div
                ref={scrollRef}
                data-defile
                data-ecran={screenKey}
                onScroll={(e) => { lastScroll.current = e.currentTarget.scrollTop; }}
                className={cn("flex-1 overflow-y-auto md:pb-7", iosPhone ? "pb-[calc(env(safe-area-inset-bottom)+6.5rem)]" : "pb-28")}
              >
                {iosPhone ? (
                  <IosNavBar
                    scrollRef={scrollRef}
                    actionSlotRef={setNavSlot}
                    title={phoneScreen === "more" ? "Menu" : phoneScreen === "search" ? "Rechercher" : primaryTitle}
                    left={
                      phoneScreen ? null
                        : detailCreator ? <IosBackButton label={title} onClick={() => setDetailCreator(null)} />
                        : !tabIds.includes(active) ? <IosBackButton label="Menu" onClick={() => setPhoneScreen("more")} />
                        : ongletPrincipal ? null
                        : <IosBarIcon icon={TtpMore} label="Menu" dot={menuDot} onClick={() => glisser("avant", () => setPhoneScreen("more"))} />
                    }
                    titreEnLigne={ongletPrincipal || phoneScreen === "more" || (pageSecondaire && !detailCreator) || (estMiseEnPageIphone() && phoneScreen === "search")}
                    right={
                      phoneScreen === "search" ? (
                        <button type="button" onClick={() => glisser("fondu", () => { setPhoneScreen(null); setQuery(""); })} className="h-11 px-3 text-[17px] text-primary">Annuler</button>
                      ) : (
                        <>
                          {/* App iPhone : sur un onglet du bas, la cloche puis le logo, qui ouvre le Menu
                              (Marc, 30/12/2026), et la loupe (31/12), sauf dans Messages et Roster, qui ont déjà leur champ. */}
                          {ongletPrincipal ? (
                            <>
                              {!["mails", "roster"].includes(active) && <IosBarIcon icon={TtpSearch} label="Rechercher" onClick={() => glisser("fondu", () => setPhoneScreen("search"))} />}
                              <Notifications items={notifs} onDismiss={dismissNotifs} onOpenPage={(p) => select(p as ViewId)} variant="bar" />
                              <BoutonLogo onClick={() => glisser("avant", () => setPhoneScreen("more"))} />
                            </>
                          ) : pageSecondaire ? null : (
                            <>
                              <IosBarIcon icon={TtpSearch} label="Rechercher" onClick={() => glisser("fondu", () => setPhoneScreen("search"))} />
                              <Notifications items={notifs} onDismiss={dismissNotifs} onOpenPage={(p) => select(p as ViewId)} variant="bar" />
                            </>
                          )}
                        </>
                      )
                    }
                  />
                ) : (
                  topBar
                )}
                <main className={cn("px-4 md:px-8", iosPhone ? "pt-1 iphone:pt-0" : "pt-5 md:pt-6")}>
                  {/* iPhone : les pages des onglets du bas déjà vues (et la dernière ouverte depuis « Plus »)
                      restent ouvertes et cachées ; une seule est affichée (src/lib/keptPages.ts). « Plus »,
                      « Rechercher » et la fiche créateur passent par-dessus sans les démonter. */}
                  {phoneKept.map((id) => {
                    const shown = phonePageShown && id === active;
                    const current = id === active;
                    return (
                      <KeptPage key={id} shown={shown} navSlot={navSlot}>
                        {id === "aujourdhui" && <PastilleMiseAJour />}
                        {id === "aujourdhui" && <AncienneIcone />}
                        <ErrorBoundary variant="inline" label="Cette page" resetKey={shown ? `tab:${id}` : `tab:${id}:cachée`}>
                          <Suspense fallback={PANE_FALLBACK}>
                            <NavSubSetContext.Provider value={current ? setSub : subSetterFor(id)}>
                              <NavSubContext.Provider value={current ? sub : subMem.current.get(id) ?? null}>
                                {NO_PAGE_HEADER.includes(id) ? (
                                  <PhoneKeptView active={id} onOpenCreator={openDetail} />
                                ) : (
                                  <PageFrame title={viewTitle(id)} {...(id === "aujourdhui" && estMiseEnPageIphone() ? { surtitre: fmtDayTitle(), emoji: emojiDuJour() } : { hint: VIEW_HINTS[id] })}>
                                    <PhoneKeptView active={id} onOpenCreator={openDetail} />
                                  </PageFrame>
                                )}
                              </NavSubContext.Provider>
                            </NavSubSetContext.Provider>
                          </Suspense>
                        </ErrorBoundary>
                      </KeptPage>
                    );
                  })}
                  {(!iosPhone || !phonePageShown || !canSee(active)) && (
                  <NavActionSlotContext.Provider value={iosPhone && !phoneScreen ? navSlot : null}>
                  <ErrorBoundary variant="inline" label="Cette page" resetKey={`${space}:${detailCreator ?? ""}:${active}:${phoneScreen ?? ""}`}>
                    <Suspense fallback={PANE_FALLBACK}>
                      {iosPhone && phoneScreen === "more" ? (
                        <PageFrame title="Menu">
                          <MoreScreen
                            profile={{
                              avatar: <AgencyAvatar userId={uid!} readOnly className="h-[54px] w-[54px]" rounded="rounded-full" />,
                              name: <MyName userId={uid!} fallback="Marc & Gianni" />,
                              sub: isFounder ? "Direction · TTP" : "Équipe · TTP",
                              onClick: () => glisser("avant", () => select("parametres")),
                            }}
                            favorites={favorisTel}
                            onEditFavorites={() => setFavorisOuverts(true)}
                            sections={menuTel}
                            onSelect={(id, subId) => glisser(tabIds.includes(id as ViewId) ? null : "avant", () => phoneSelect(id as ViewId, subId))}
                            dark={dark}
                            onToggleTheme={toggleTheme}
                            onExit={logout}
                            badges={navBadges}
                            links={[{ icon: Eye, label: "Espace créateurs", onClick: () => changeSpace("portal") }]}
                          />
                        </PageFrame>
                      ) : iosPhone && phoneScreen === "search" ? (
                        <PageFrame title="Rechercher">
                          <GlobalSearch inline query={query} setQuery={setQuery} onOpenCreator={openDetail} onGoto={phoneGotoSearch} hidden={navHidden} suggestions={favorisTel.map((f) => f.id as ViewId)} />
                        </PageFrame>
                      ) : showPrimaryH1 ? (
                        <PageFrame title={title} hint={VIEW_HINTS[active]}>{mainInner}</PageFrame>
                      ) : (
                        mainInner
                      )}
                    </Suspense>
                  </ErrorBoundary>
                  </NavActionSlotContext.Provider>
                  )}
                </main>
              </div>
            ) : (
              /* Multi-pages : barre du haut + onglets fixes, contenu défilant. */
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="shrink-0">{topBar}</div>
                <TabBar tabs={tabs} active={active} onSelect={switchTab} onClose={closeTab} onNew={newTab} />
                {splitShown ? (
                  /* Deux volets côte à côte, défilement + barrière d'erreur indépendants. */
                  <div className="flex min-h-0 flex-1 flex-col md:flex-row">
                    {/* Volet principal (onglet actif) */}
                    <section className="flex min-w-0 flex-1 flex-col overflow-hidden md:border-r md:border-border">
                      <PaneHeader title={primaryTitle} />
                      <div data-ecran={screenKey} className="flex-1 overflow-y-auto px-4 pb-24 pt-4 md:px-6 md:pb-6">
                        <ErrorBoundary variant="inline" label="Ce volet" resetKey={`main:${space}:${detailCreator ?? ""}:${active}`}>
                          <Suspense fallback={PANE_FALLBACK}>{mainInner}</Suspense>
                        </ErrorBoundary>
                      </div>
                    </section>
                    {/* Volet secondaire (à côté) */}
                    <section className="flex min-w-0 flex-1 flex-col overflow-hidden border-t border-border md:border-t-0">
                      <PaneHeader title={findPinnable(splitShown)?.label ?? viewTitle(splitShown)} onClose={() => setSplitView(null)} />
                      <div data-ecran={splitShown} className="flex-1 overflow-y-auto px-4 pb-24 pt-4 md:px-6 md:pb-6">
                        <ErrorBoundary variant="inline" label="Ce volet" resetKey={`split:${splitShown}`}>
                          <Suspense fallback={PANE_FALLBACK}>
                            {/* Volet secondaire : n'écrit pas le sous-onglet global (sidebar = volet principal). */}
                            <NavSubSetContext.Provider value={() => {}}>
                              <NavSubContext.Provider value={null}>
                                <ViewContent active={splitShown} onOpenCreator={openDetail} />
                              </NavSubContext.Provider>
                            </NavSubSetContext.Provider>
                          </Suspense>
                        </ErrorBoundary>
                      </div>
                    </section>
                  </div>
                ) : (
                  /* ≥ 2 onglets, un seul visible. TOUS les onglets nav restent MONTÉS
                     (masqués via `hidden`) — même quand une fiche/portail s'ouvre par
                     dessus — pour préserver leur état (saisie Media kit, sous-page,
                     scroll) au changement d'onglet ET à l'ouverture d'une fiche. */
                  <div
                    ref={scrollRef}
                    data-ecran={screenKey}
                    data-onglets
                    onScroll={(e) => { lastScroll.current = e.currentTarget.scrollTop; }}
                    className="flex-1 overflow-y-auto pb-24 md:pb-7"
                  >
                    <main className="px-4 pt-5 md:px-6">
                      {aliveIds.map((id) => {
                        const tabTitle = viewTitle(id);
                        return (
                          <div key={id} hidden={overlayActive || id !== active}>
                            <PageActive active={!overlayActive && id === active}>
                            <ErrorBoundary variant="inline" label="Cette page" resetKey={`tab:${id}`}>
                              <Suspense fallback={PANE_FALLBACK}>
                                <NavSubContext.Provider value={id === active ? sub : null}>
                                  {!NO_PAGE_HEADER.includes(id) ? (
                                    <PageFrame title={tabTitle} hint={VIEW_HINTS[id]}>
                                      <ViewContent active={id} onOpenCreator={openDetail} />
                                    </PageFrame>
                                  ) : (
                                    <ViewContent active={id} onOpenCreator={openDetail} />
                                  )}
                                </NavSubContext.Provider>
                              </Suspense>
                            </ErrorBoundary>
                            </PageActive>
                          </div>
                        );
                      })}
                      {/* Onglet réservé aux fondateurs (non monté pour un membre) : message au lieu d'une page vide */}
                      {!overlayActive && !canSee(active) && accessDenied}
                      {overlayActive && (
                        <ErrorBoundary variant="inline" label="Cette page" resetKey={`${space}:${detailCreator ?? ""}`}>
                          <Suspense fallback={PANE_FALLBACK}>{mainInner}</Suspense>
                        </ErrorBoundary>
                      )}
                    </main>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {iosPhone && <PullToRefresh scrollRef={scrollRef} />}
        {iosPhone && favorisOuverts && (
          <FavorisFeuille
            favoris={favorisTel}
            fixes={FAVORIS_BASE}
            autres={favorisPossibles}
            reste={MAX_PINS - pinned.length}
            onOrdre={(ids) => void saveFavOrder(mergeOrder(favorisTous.map((f) => f.id), ids))}
            onBascule={(id) => void togglePin(id as ViewId)}
            onClose={() => setFavorisOuverts(false)}
          />
        )}
        <OfflineBanner copyAt={copyAt} forced={!session && !!offlineUid} />
        {/* Mode iPhone : barre d'onglets en bas */}
        {iosPhone && (
          <IosTabBar
            items={iosTabs}
            active={iosActive}
            rond={{
              label: "Créer",
              icon: Plus,
              actions: [
                ...(phoneScreen === "more" ? [] : [{ id: "menu", label: "Menu", icon: TtpMore, onClick: () => glisser("avant", () => setPhoneScreen("more")) }]),
                ...(actionPage && !phoneScreen ? [{ id: "page", label: actionPage.label, icon: Plus, onClick: actionPage.onClick }] : []),
                // Sur sa propre page, l'action de la page remplace le raccourci (pas deux fois « Tâche »).
                ...PHONE_CREER.filter((c) => { const ici = !phoneScreen && c.view === active; return inNav(c.view) && (c.surPlace ? ici : !(actionPage && ici)); }).map((c) => ({ id: c.id as string, label: c.label, icon: c.icon, onClick: () => { requestIntent(c.id); phoneSelect(c.view); } })),
                { id: "signer", label: "Signer un document", icon: FileSignature, onClick: choisirASigner },
              ],
            }}
            onSelect={(id) => { oublierPages(); phoneSelect(id as ViewId); }}
            onReselect={() => {
              // Comme iOS : retoucher l'onglet ouvert revient à sa racine, puis en haut.
              if (detailCreator) glisser("arriere", () => setDetailCreator(null));
              else scrollTop();
            }}
          />
        )}

        {/* Menu contextuel (clic droit sur un élément du menu, desktop) */}
        {ctxMenu && (
          <div
            className="fixed inset-0 z-[1200]"
            onClick={() => setCtxMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setCtxMenu(null);
            }}
          >
            <div
              className="absolute min-w-[210px] overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-xl"
              style={{ top: ctxMenu.y, left: ctxMenu.x }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="truncate px-3 py-1.5 text-[12px] font-medium text-muted-foreground">
                {findPinnable(ctxMenu.id)?.label}
              </div>
              <button
                type="button"
                onClick={() => {
                  select(ctxMenu.id);
                  setCtxMenu(null);
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-rowhover"
              >
                <SquareArrowRight className="h-4 w-4 text-faint" /> Ouvrir
              </button>
              <button
                type="button"
                onClick={() => {
                  openInNewTab(ctxMenu.id);
                  setCtxMenu(null);
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-rowhover"
              >
                <Plus className="h-4 w-4 text-faint" /> Ouvrir dans un nouvel onglet
              </button>
              {/* Pages fixes de Favoris : toujours là, rien à ajouter ni retirer. */}
              {!FAVORIS_BASE.has(ctxMenu.id) && (
                <button
                  type="button"
                  onClick={() => {
                    togglePin(ctxMenu.id);
                    setCtxMenu(null);
                  }}
                  className="flex w-full items-center gap-2.5 border-t border-border px-3 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-rowhover"
                >
                  {pinned.includes(ctxMenu.id)
                    ? <><StarOff className="h-4 w-4 text-faint" /> Retirer des favoris</>
                    : <><Star className="h-4 w-4 text-faint" /> Ajouter aux favoris</>}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (ctxMenu.id !== active) setSplitView(ctxMenu.id);
                  setCtxMenu(null);
                }}
                className="flex w-full items-center gap-2.5 border-t border-border px-3 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-rowhover"
              >
                <Columns2 className="h-4 w-4 text-faint" /> Ouvrir à côté
              </button>
              {splitView && (
                <button
                  type="button"
                  onClick={() => {
                    setSplitView(null);
                    setCtxMenu(null);
                  }}
                  className="flex w-full items-center gap-2.5 border-t border-border px-3 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-rowhover"
                >
                  <X className="h-4 w-4 text-faint" /> Fermer le volet de droite
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      <Toaster />
      <RepereDemo />
      <ConfirmHost />
      <AgencySignatureSync />
      {/* Un document glissé dans l'app, partagé depuis l'iPhone, ou à signer. */}
      {isAgency && <Suspense fallback={null}><DocumentsRecus role="agence" fondateur={isFounder} /></Suspense>}
      {/* App iPhone : les données de ses widgets. */}
      {estAppNative() && isAgency && <Suspense fallback={null}><WidgetsAgence fondateur={isFounder} /></Suspense>}
      <UndoSendBar />
      {/* Relance d'une facture envoyée depuis l'app (Aujourd'hui, Relances, palette ⌘K). */}
      <FactureRelanceHost />
      {isAgency && isFounder && <ParlerAlfredHost versApp={() => phoneSelect("agent")} />}
      {/* « Contacter Nova pour Léa » cochée : le message pour Léa (To-do, Aujourd'hui). */}
      <PrevenirCreateurHost />
      {/* Palette ⌘K : actions, pages, recherche et Alfred, depuis n'importe quelle page. */}
      <CommandPalette hidden={navHidden} restricted={hiddenIds} onSelect={select} onGoto={gotoSearch} onOpenCreator={openDetail} setQuery={setQuery} />
    </NavSubSetContext.Provider>
    </SearchContext.Provider>
    </RestrictedViewsContext.Provider>
    </ThemeContext.Provider>
  );
}
