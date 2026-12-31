import { glisser } from "@/lib/glisser";
import { TtpPlanning } from "@/components/icons/ttp-icons";
import { absoluteDeepLink, buildDeepLink } from "@/lib/deepLink";
import { lireRdv } from "@/lib/phraseRdv";
import { contexte, programmer } from "@/lib/programmer";
import { RetourFiche } from "@/components/mobile/retour-fiche";
import { useStickyState } from "@/lib/useStickyState";
import { useIsPhone } from "@/lib/iosUi";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { useSeen } from "@/lib/useSeen";
import { ExcluAlert } from "@/components/exclu-alert";
import { lazyImport } from "@/lib/appUpdate";
import { contextPrompt, threadTranscript } from "@/lib/mailThreadContext";
import { Suspense, cloneElement, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement, type ReactNode, type RefObject } from "react";
import { ExpandableActionBar } from "@/components/ui/expandable-action-bar";
import { Loader, Spin } from "@/components/ui/loader";
import { Mail, MailOpen, ArrowDownLeft, ArrowUpRight, ArrowLeft, Archive, Inbox, Search, PenLine, Reply, Forward, Settings2, RefreshCw, Send, Copy, MessageSquareText, Trash2, Undo2, BookUser, UsersRound, ChevronLeft, ChevronRight, ChevronDown, CircleAlert, Keyboard, RotateCw, X, FilePen, Smartphone, CircleSlash, type LucideIcon, UserRound } from "@/components/icons";
import { GmailIcon } from "@/components/ui/canal-icons";
import { ActionMenu, ConfirmDialog } from "@/components/ui/action-menu";
import { PhoneMenu } from "@/components/ui/phone-bar";
import {
  deleteGmailDraft, draftBodyText, draftDeleteErrText, gmailDraftLocalKey, isReplyDraft, parseDraftsRes, parseReplyDraftKey, seedReplyDraft,
  type GmailDraftRow, type ReplyDraft,
} from "@/lib/mailDrafts";
import { supabase } from "@/lib/supabase";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { markActivity } from "@/lib/mailReadSync";
import { mailRuns } from "@/lib/mailRuns";
import { adjustUnread, applyOverride, pruneOverrides, revertAdj, settleAdjs, trashConfirmText, unreadDelta, type Override, type UnreadAdj } from "@/lib/mailOptimistic";
import { allAddresses } from "@/lib/mailAddresses";
import { cn, titleCase } from "@/lib/utils";
import { PhoneDropdown } from "@/components/ui/phone-dropdown";
import { getCache, setCache } from "@/lib/viewCache";
import { invalidateMailUnread } from "@/lib/useMailUnread";
import { brandFromEmail } from "@/lib/mailModels";
import { Initial, MailItem, fmtWhen } from "@/components/mail-reader";
import { dayGroup } from "@/lib/mailDayGroup";
import { Kbd, SearchField, Tip, ToolButton, mailCardBtnCls, mailCardCls, mailCardListCls, mailRowCls, type TipSide } from "@/components/mail-shell";
import { SwipeRow, type SwipeAction } from "@/components/mobile/swipe-row";
import { joindreALaReponse } from "@/lib/docASigner";
import { base64EnFichier } from "@/lib/fichierNavigateur";
import { STORED_STATUSES, creatorOfThread, saveBase64, statusMeta, type MailAttachment, type MailMessage } from "@/lib/creatorMail";
import { toast } from "@/components/ui/toast";
import { parseTouches, nextKind, touchId, type Touch } from "@/lib/touches";
import { updateTouches } from "@/lib/touchesDb";
import { MailComposer, type ComposerContact } from "@/components/mail-composer";
import { BoxChip } from "@/components/mail-box-chip";
import { BOX_LABEL, BOX_STYLE, readDraft, readDraftRaw, replyDraftKey, scheduleSend, sendFailText, sendGmail, writeDraft, type MailBox, type OutAttachment } from "@/lib/mailSend";
import { ForwardDialog, MailSettingsDialog, NewMailDialog, ReplyBox, useDeviceDraftKeys, type ForwardReopen } from "@/components/mail-tools";
import { Tabs } from "@/components/ui/animated-tabs";
import { PageHeaderRow } from "@/components/ui/page-header";
import { useNavActionSlot } from "@/lib/navAction";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { CreatorBoxMails, useCreatorBoxes } from "@/components/creator-box-mails";
import { useCreators } from "@/lib/useCreators";
import { useCreatorMailCounts } from "@/lib/creatorMailCounts";
import { connect as connectGoogle, consumeOAuthReturn } from "@/lib/googleCalendar";
import { useSearch } from "@/lib/search";
import { appInUse, useLiveKey } from "@/lib/useLive";
import { buildBrandIndex, collabTag, creatorTone, matchCollabs, relanceDays, type BrandIndex, type CollabLite, type MailTag } from "@/lib/mailCollab";
import { LinkedCollabCard } from "@/components/mail-collab";
import { MailReactions } from "@/components/mail-reactions";
import { canReact, reactionErrorText, reactionRecipients, splitReactions, type ReactionPill } from "@/lib/mailReactions";
import { myDisplayName, teamNames } from "@/lib/team";
import { auteurDuMessage, auteursDuFil, type SendLogRow } from "@/lib/sentBy";
import { loadSendLog } from "@/lib/sentByDb";
import { useIntent } from "@/lib/openIntent";
import { addrOf, addrsOf, replyPlan } from "@/lib/mailReply";
import { ignoreSender, unignoreSender, useIgnoredSenders } from "@/lib/mailIgnored";
import { isIgnoredSender, type IgnoredSenders } from "../../supabase/functions/_shared/mailIgnore.ts";
import { haptic } from "@/lib/haptics";
import { useEdgeSwipeBack } from "@/lib/useEdgeSwipeBack";
import { EmptyState } from "@/components/ui/empty-state";
import { RepereEcran } from "@/components/ui/repere-ecran";

// Espace mails d'un créateur (statuts, remarques, suivi), chargé seulement à la demande.
const CreatorMailsAgency = lazy(lazyImport(() => import("@/views/CreatorMails").then((m) => ({ default: m.CreatorMailsAgency }))));

/**
 * Page « Mails » de l'agence, façon client mail : dossiers (reçus, envoyés,
 * contacts, créateurs), liste des conversations des deux boîtes (partnerships@ et
 * talent@, filtrées sans rechargement), lecture d'un fil, réponse, transfert,
 * archivage, corbeille, lu / non lu, brouillons et raccourcis clavier.
 *
 * Fiabilité : les réponses périmées sont ignorées, une erreur ne vide jamais la
 * liste affichée, les actions ne sont gardées que si le serveur les confirme
 * (une ancienne version des fonctions Gmail ne fait rien : l'app revient en arrière).
 */
type Contact = {
  id: string;
  email: string;
  label: string;
  tag?: string;
  lastContacted?: string | null;
  brand?: string | null;
  person?: string | null;
  first_name?: string | null;
  touches?: unknown;
};
type MailMsg = { id: string; threadId: string; from: string; to?: string; subject: string; date: string; snippet: string; direction: "in" | "out"; source?: string; box?: MailBox };
type ThreadMsg = {
  id: string; from: string; to?: string; cc?: string; /** Copie cachée : sur nos envois seulement (Gmail ne la garde que là). */ bcc?: string; subject: string; date: string; html: string; text: string;
  direction: "in" | "out"; ts: number; attachments?: MailAttachment[];
  /** En-têtes ajoutés par la v2 de gmail-thread (absents avec une ancienne version). */
  messageIdHeader?: string; inReplyTo?: string; references?: string; replyTo?: string;
  /** Brouillon Gmail du fil (libellé DRAFT) : pas affiché comme un message. */
  draft?: boolean;
  /** Réaction emoji (gmail-thread 2026-10-23) : pastille sous le message visé. */
  reaction?: string;
  /** Message d'une liste de diffusion : pas de réaction proposée. */
  list?: boolean;
};
type InboxThread = {
  threadId: string; subject: string; name: string; email: string; snippet: string;
  ts: number; count: number; direction: "in" | "out"; unread: boolean; box: MailBox;
  /** v2 : adresses du fil (To/Cc/Delivered-To) et fil hors boîte de réception (recherche). */
  to?: string[]; archived?: boolean;
  /** v3 : n'attend pas de réponse (réponse auto, notification, newsletter, transfert) → hors « À traiter ». */
  kind?: "auto" | "notif" | "newsletter" | "forward";
};
/** Étiquette des fils qui n'attendent pas de réponse. */
const KIND_LABEL: Record<NonNullable<InboxThread["kind"]>, string> = { auto: "Réponse auto", notif: "Notification", newsletter: "Newsletter", forward: "Transféré" };
/** « À traiter » : le dernier message vient de l'extérieur ET attend une réponse, d'un
 *  expéditeur que l'équipe n'a pas marqué « Pas à traiter » (réglages des mails). */
const needsReply = (t: InboxThread, ignored: IgnoredSenders) => t.direction !== "out" && !t.kind && !isIgnoredSender(t.email, ignored);
type Folder = "inbox" | "sent";
type PageTokens = Partial<Record<MailBox, string>>;
type ListRes = { ok?: boolean; threads?: InboxThread[]; nextPageTokens?: PageTokens; partial?: boolean; failedBoxes?: string[]; error?: string };
type ListState = { threads: InboxThread[]; next: PageTokens | null; partial: boolean; failedBoxes: MailBox[]; pages: number; v2: boolean };
type ThreadRes = { ok?: boolean; messages?: ThreadMsg[]; error?: string };
/** Messages d'un fil à afficher : sans les brouillons (ils reviennent dans la zone de réponse). */
const shownMsgs = (r: ThreadRes) => (r.messages ?? []).filter((m) => !m.draft);
type DraftsRes = { ok?: boolean; error?: string; folder?: unknown; threads?: unknown; partial?: boolean; failedBoxes?: unknown };
type DraftsState = { rows: GmailDraftRow[]; partial: boolean; failedBoxes: MailBox[]; old: boolean };
type ActionRes = { ok?: boolean; action?: string; error?: string };
type PeekRes = { ok?: boolean; boxes?: Partial<Record<MailBox, { historyId?: string; unread?: number }>>; error?: string };
/** Fil visé par une action (archiver, corbeille, lu / non lu). */
type Target = { threadId: string; box: MailBox; subject: string };
/** Fil à ouvrir (depuis la liste, l'historique d'un contact ou les raccourcis). */
type OpenRef = { threadId: string; subject: string; box: MailBox; contact?: string; name?: string };
type OpenThread = { contact: string; name: string; subject: string; threadId: string; box: MailBox };
/** Changement en cours (lu, non lu, archivé, supprimé) : de quoi le confirmer ou revenir en arrière. */
type Change = { key: string; at: number; adjId: string; adj: UnreadAdj | null };
type SearchState = { q: string; folder: Folder; threads: InboxThread[]; busy: boolean; err: string | null; off: boolean };
type UndoState =
  | { kind: "trash" | "archive"; t: Target; row: InboxThread | null; folder: Folder; done: Promise<boolean>; at: number; change: Change }
  /** « Pas à traiter » : l'expéditeur retenu, oublié par « Annuler ». */
  | { kind: "ignore"; email: string; at: number };

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const AGENCY_DOMAIN = "@ttpcreators.pro";
const LIST_TIMEOUT = 20_000;
const FILE_TIMEOUT = 60_000;
const THREAD_TTL = 60_000;
const OLD_RETRY_MS = 10 * 60_000;
const OLD_SERVER_TEXT = "Pas encore disponible. Réessaie plus tard.";

const tkey = (box: MailBox, threadId: string) => `${box}:${threadId}`;
const keyOf = (t: { box: MailBox; threadId: string }) => tkey(t.box, t.threadId);

// Caches de module : gardés quand on change de page (perdus au rechargement).
const threadCache = new Map<string, { at: number; msgs: ThreadMsg[] }>();
const prefetching = new Set<string>();
let actionsOldAt = 0; // gmail-thread n'a pas reconnu `action` (ancienne version déployée)
let searchOldAt = 0; // gmail-history n'a pas reconnu `q`
let draftsOldAt = 0; // gmail-history n'a pas reconnu le dossier « drafts »
const DRAFTS_OLD_TEXT = "Brouillons pas encore disponibles.";
let peekOff = false; // gmail-history n'a pas reconnu `peek` : actualisation complète toutes les 2 min
let peekSig = ""; // derniers historyId vus (coup d'œil)
// Lu / non lu, archivé, corbeille pas encore confirmés par une liste FRAÎCHE du serveur :
// gardés quand on quitte la page (sinon la liste en cache remontrait l'ancien état).
const pendingOv = new Map<string, Override>();
// Écarts au compte des non lus du serveur (clics pas encore vus par le coup d'œil), gardés de même.
const pendingAdj = new Map<string, UnreadAdj>();

/** Date façon Gmail : « 14:32 » aujourd'hui, sinon la date commune (« 3 oct. », « 3 oct. 2025 »). */
function fmtDate(d: string): string {
  const t = new Date(d).getTime();
  return Number.isNaN(t) ? "" : fmtWhen(t);
}
/** Nom affiché depuis un entête "Nom <email>" ou "email". */
function displayName(from: string): string {
  const m = /^\s*"?([^"<]+?)"?\s*</.exec(from);
  return (m ? m[1] : from.replace(/[<>]/g, "")).trim();
}
/** « JULIE MERCIER » → « Julie Mercier » (noms d'expéditeur tout en majuscules). */
function prettyName(n: string): string {
  if (!n || n !== n.toUpperCase() || !/[A-Z]/.test(n)) return n;
  return n.toLowerCase().replace(/\p{L}[\p{L}'’-]*/gu, (w) => (w.length <= 3 ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)));
}
/** Extrait d'une réponse envoyée (sans signature ni citation), comme Gmail l'afficherait. */
function htmlToSnippet(html: string): string {
  // DOMParser : document inerte (aucune image chargée, aucun attribut on… exécuté), même si
  // le texte cite un mail reçu.
  const d = new DOMParser().parseFromString(html.replace(/<(br|\/p|\/div)[^>]*>/gi, " "), "text/html");
  return (d.body.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
}
/** Décode les entités HTML des extraits Gmail (« l&#39;ensemble » → « l'ensemble »). */
const entityCache = new Map<string, string>();
function decodeEntities(s: string): string {
  if (!s.includes("&")) return s;
  const hit = entityCache.get(s);
  if (hit != null) return hit;
  const t = document.createElement("textarea");
  t.innerHTML = s;
  if (entityCache.size > 500) entityCache.clear();
  entityCache.set(s, t.value);
  return t.value;
}
const needsReconnect = (code?: string | null) => code === "google_non_connecte" || code === "gmail_scope_manquant";
/** Texte d'une erreur de chargement (liste, fil, historique). */
function loadErrText(code: string | null | undefined, fallback: string): string {
  if (needsReconnect(code)) return "Google n'est plus connecté à l'app (ou les droits Gmail manquent).";
  if (code === "limite_gmail") return "Gmail limite les demandes, réessaie dans une minute.";
  if (code === "talent_non_configure") return "La boîte talent@ n'est pas encore reliée à l'app.";
  if (code === "reseau") return "Pas de réponse du serveur (connexion lente ou coupée).";
  return fallback;
}
const actionErrText = (code?: string) =>
  needsReconnect(code) ? "Reconnecte Google (droits Gmail) pour modifier tes mails."
    : code === "limite_gmail" ? "Gmail limite les demandes, réessaie dans une minute."
    : code === "talent_droit_manquant" ? "talent@ n'a pas encore ce droit dans Google."
    : code === "reseau" ? "Pas de réponse du serveur : action non faite, réessaie."
    : "Action impossible, réessaie";
const trashErrorText = (code?: string, b?: MailBox) =>
  code === "gmail_scope_manquant" || code === "talent_droit_manquant"
    ? b === "talent"
      ? "talent@ n'a pas encore le droit de supprimer dans Google."
      : "Reconnecte Google dans Planning pour pouvoir supprimer."
    : code === "introuvable" ? "Mail introuvable dans Gmail (déjà supprimé ?)"
    : code === "limite_gmail" ? "Gmail limite les demandes : mail non supprimé, réessaie dans une minute."
    : code === "google_non_connecte" ? "Google n'est plus connecté à l'app : mail non supprimé."
    : code === "reseau" ? "Pas de réponse du serveur : mail non supprimé, réessaie."
    : "Pas supprimé. Le mail est revenu, réessaie.";

/**
 * Appel d'une fonction Gmail, avec délai max. supabase-js met le corps JSON des
 * réponses non-2xx dans error.context ; coupure réseau / délai dépassé → `{ error: "reseau" }`.
 */
async function invokeJson<T extends { error?: string }>(fn: string, body: Record<string, unknown>, timeout = LIST_TIMEOUT): Promise<T> {
  try {
    const { data, error } = await supabase.functions.invoke(fn, { body, timeout });
    if (error) {
      const ctx = (error as { context?: { json?: () => Promise<unknown> } }).context;
      const parsed = ctx && typeof ctx.json === "function" ? ((await ctx.json().catch(() => null)) as T | null) : null;
      return parsed ?? ({ error: "reseau" } as T);
    }
    return ((data && typeof data === "object" ? data : {}) as T) ?? ({} as T);
  } catch {
    return { error: "reseau" } as T;
  }
}

function readPref<T extends string>(key: string, allowed: readonly T[], def: T): T {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : def;
  } catch {
    return def;
  }
}
function writePref(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* stockage indisponible */
  }
}

/** Conteneur qui défile autour de la page (zone principale de l'app). */
function scrollParent(el: HTMLElement | null): HTMLElement | null {
  let p = el?.parentElement ?? null;
  while (p) {
    const oy = getComputedStyle(p).overflowY;
    if (oy === "auto" || oy === "scroll") return p;
    p = p.parentElement;
  }
  return null;
}
const isWide = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;

/** Grand écran : le client mail remplit la hauteur visible de la zone principale. */
function useFillHeight(ref: RefObject<HTMLElement | null>): number | null {
  const [h, setH] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const scroller = scrollParent(el);
    const mq = window.matchMedia("(min-width: 1024px)");
    const fit = () => {
      if (!mq.matches) return setH(null);
      if (!scroller || !el.getClientRects().length) return; // onglet masqué : on garde la hauteur
      const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      const pb = parseFloat(getComputedStyle(scroller).paddingBottom) || 0;
      setH(Math.max(560, Math.floor(scroller.clientHeight - top - pb)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    if (scroller) ro.observe(scroller);
    mq.addEventListener("change", fit);
    window.addEventListener("resize", fit);
    return () => {
      ro.disconnect();
      mq.removeEventListener("change", fit);
      window.removeEventListener("resize", fit);
    };
  }, [ref]);
  return h;
}

/** Fusionne une liste fraîche avec celle affichée, sans perdre les pages chargées ni une boîte muette. */
function mergeList(prev: ListState | null, res: ListRes): ListState {
  const fresh = res.threads ?? [];
  const failed = (res.failedBoxes ?? []).filter((b): b is MailBox => b === "partnerships" || b === "talent");
  const seen = new Set(fresh.map(keyOf));
  const threads = [...fresh];
  if (prev) {
    // Boîte qui n'a pas répondu : ses fils déjà affichés restent.
    for (const t of prev.threads) {
      if (failed.includes(t.box) && !seen.has(keyOf(t))) {
        threads.push(t);
        seen.add(keyOf(t));
      }
    }
    // Pages déjà chargées (« Voir plus ») : les fils plus anciens restent.
    if (prev.pages > 1) {
      const oldest: Partial<Record<MailBox, number>> = {};
      for (const t of fresh) oldest[t.box] = Math.min(oldest[t.box] ?? Infinity, t.ts);
      for (const t of prev.threads) {
        if (!seen.has(keyOf(t)) && t.ts < (oldest[t.box] ?? Infinity)) {
          threads.push(t);
          seen.add(keyOf(t));
        }
      }
    }
  }
  threads.sort((a, b) => b.ts - a.ts);
  const keep = !!prev && prev.pages > 1;
  return {
    threads,
    next: keep && prev ? prev.next : res.nextPageTokens ?? null,
    partial: !!res.partial,
    failedBoxes: failed,
    pages: keep && prev ? prev.pages : 1,
    v2: "nextPageTokens" in res || fresh.some((t) => typeof t.archived === "boolean"),
  };
}
const hasTokens = (p: PageTokens | null | undefined, box: "all" | MailBox) =>
  !!p && (box === "all" ? !!(p.partnerships || p.talent) : !!p[box]);

/*
 * Mise en page façon client mail : barre d'icônes (dossiers), liste avec son
 * en-tête (titre, boîtes, recherche), lecture.
 */
type Mode = "inbox" | "sent" | "drafts" | "contacts" | "creators" | "boxes";
const MODES: { id: Mode; label: string; short: string; wide: string; icon: LucideIcon; shortcut?: string }[] = [
  { id: "inbox", label: "Boîte de réception", short: "Reçus", wide: "Réception", icon: Inbox, shortcut: "g puis i" },
  { id: "sent", label: "Envoyés", short: "Envoyés", wide: "Envoyés", icon: Send, shortcut: "g puis s" },
  { id: "drafts", label: "Brouillons", short: "Brouillons", wide: "Brouillons", icon: FilePen, shortcut: "g puis d" },
  { id: "contacts", label: "Contacts", short: "Contacts", wide: "Contacts", icon: BookUser },
  { id: "creators", label: "Par créateur", short: "Créateurs", wide: "Suivi créateurs", icon: UsersRound },
  // Boîtes Gmail des créateurs reliées (ex. Léna) : visible seulement s'il y en a (fondateurs).
  { id: "boxes", label: "Boîtes des créateurs", short: "Leurs boîtes", wide: "Boîtes créateurs", icon: Mail },
];
const BOX_FILTERS: { id: "all" | MailBox; label: string }[] = [
  { id: "all", label: "Toutes" },
  { id: "partnerships", label: BOX_LABEL.partnerships },
  { id: "talent", label: BOX_LABEL.talent },
];
const SHORTCUTS: [string, string][] = [
  ["j / k", "Mail suivant / précédent"],
  ["Entrée / o", "Ouvrir"],
  ["r", "Répondre"],
  ["a", "Répondre à tous"],
  ["f", "Transférer"],
  ["c", "Copier le fil pour Claude"],
  ["e", "Archiver"],
  ["# / Suppr", "Supprimer (avec confirmation)"],
  ["⇧ U", "Marquer non lu"],
  ["/", "Rechercher"],
  ["c", "Nouveau mail"],
  ["Échap", "Fermer le mail"],
  ["g puis i", "Boîte de réception"],
  ["g puis s", "Envoyés"],
  ["g puis d", "Brouillons"],
  ["?", "Cette aide"],
];

/** Lignes fantômes pendant le premier chargement de la liste. */
function ListSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <ul aria-hidden className={mailCardListCls}>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex gap-3 border-b border-border px-4 py-3 last:border-b-0">
          <span className="size-9 shrink-0 animate-pulse rounded-full bg-muted" />
          <span className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
            <span className="flex gap-2">
              <span className="h-3 w-28 animate-pulse rounded bg-muted" />
              <span className="ml-auto h-3 w-10 animate-pulse rounded bg-muted" />
            </span>
            <span className="h-3 w-4/5 animate-pulse rounded bg-muted" />
            <span className="h-3 w-3/5 animate-pulse rounded bg-muted/70" />
          </span>
        </li>
      ))}
    </ul>
  );
}
/** Corps fantôme pendant le chargement d'un fil. */
function BodySkeleton() {
  return (
    <div aria-hidden className="mt-5 flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="size-10 shrink-0 animate-pulse rounded-full bg-muted" />
        <span className="flex flex-1 flex-col gap-2">
          <span className="h-3 w-40 animate-pulse rounded bg-muted" />
          <span className="h-3 w-56 animate-pulse rounded bg-muted/70" />
        </span>
      </div>
      {[92, 100, 85, 96, 60].map((w, i) => (
        <span key={i} className="h-3 animate-pulse rounded bg-muted" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}

/** Bandeau d'erreur dans la liste (la liste affichée reste en place). */
function ErrorBanner({ text, onRetry, onReconnect, tone = "error" }: { text: string; onRetry?: () => void; onReconnect?: () => void; tone?: "error" | "info" }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn(
      "flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border px-4 py-2.5 text-[12.5px]",
      tone === "error" ? "bg-danger/[0.06] text-foreground" : "bg-muted/50 text-muted-foreground",
    )}>
      <CircleAlert className={cn("h-3.5 w-3.5 shrink-0", tone === "error" ? "text-dangertext" : "text-muted-foreground")} />
      <span className="min-w-0 flex-1">{text}</span>
      {onReconnect && (
        <button type="button" onClick={onReconnect} className="shrink-0 rounded-[14px] bg-primary px-2.5 py-1 text-[12px] font-medium text-primary-foreground hover:opacity-90">
          Reconnecter Google
        </button>
      )}
      {onRetry && (
        <button type="button" onClick={onRetry} className="flex shrink-0 items-center gap-1 rounded-[14px] px-2 py-1 text-[12px] font-medium text-foreground hover:bg-rowhover">
          <RotateCw className="h-3 w-3" /> Réessayer
        </button>
      )}
    </div>
  );
}
/** Carte d'erreur (fil ou liste impossible à charger). */
function ErrorCard({ text, onRetry, onReconnect }: { text: string; onRetry: () => void; onReconnect?: () => void }) {
  return (
    <div role="alert" className="mx-auto mt-6 flex max-w-md flex-col items-center gap-3 rounded-[20px] border border-border bg-surface px-5 py-6 text-center shadow-card">
      <CircleAlert className="h-5 w-5 text-dangertext" />
      <p className="text-[13px] text-foreground">{text}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {onReconnect && (
          <button type="button" onClick={onReconnect} className="h-9 rounded-[14px] bg-primary px-3.5 text-[13px] font-medium text-primary-foreground hover:opacity-90">
            Reconnecter Google
          </button>
        )}
        <button type="button" onClick={onRetry} className="flex h-9 items-center gap-1.5 rounded-[14px] border border-input bg-surface px-3.5 text-[13px] font-medium text-foreground hover:bg-rowhover">
          <RotateCw className="h-3.5 w-3.5" /> Réessayer
        </button>
      </div>
    </div>
  );
}

/** Bouton d'action au survol d'une ligne (ordinateur). */
function RowAction({ icon: Icon, label, shortcut, onClick, danger, side = "bottom-end" }: {
  icon: LucideIcon; label: string; shortcut?: string; onClick: () => void; danger?: boolean; side?: TipSide;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={label}
      className={cn(
        "group/tip relative grid h-7 w-7 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground",
        danger && "hover:text-dangertext dark:hover:text-dangertext",
      )}
    >
      <Icon className="h-[15px] w-[15px]" />
      <Tip side={side}>
        {label}
        {shortcut && <Kbd>{shortcut}</Kbd>}
      </Tip>
    </button>
  );
}

/** Une conversation de la liste : expéditeur et heure, objet, une ligne d'extrait. */
function ThreadRow({ t, folder, on, cursor, "data-fin": fin, showBox, draft, creator, creatorPhoto, tags, sentBy, onOpen, onArchive, onTrash, onToggleRead, onNotTodo }: {
  t: InboxThread; folder: Folder; on: boolean; cursor: boolean; showBox?: boolean; draft: boolean;
  /** Dernière ligne avant un titre (« Hier ») : la carte s'arrête là, ses coins sont ronds. */
  "data-fin"?: "";
  creator: string | null; creatorPhoto: string | null;
  /** Prénom de qui de l'équipe a envoyé le dernier mail du fil (« Envoyé par »), sinon "". */
  sentBy?: string;
  /** Étiquettes de statut (collab liée, suivi créateur, relance), seulement si elles existent. */
  tags?: MailTag[];
  onOpen: () => void; onArchive: () => void; onTrash: () => void; onToggleRead: () => void;
  /** Fil de « À traiter » : retire l'expéditeur de « À traiter » (absent sinon). */
  onNotTodo?: () => void;
}) {
  const phone = useIosPhone();
  const name = prettyName(t.name) || t.email;
  const extrait = phone ? decodeEntities(t.snippet).trim() : "";
  // Envoyés : depuis quelle boîte (quand la liste mélange les deux), et combien d'autres destinataires.
  const depuis = folder === "sent" && showBox ? BOX_LABEL[t.box] : "";
  const autres = folder === "sent" ? (t.to ?? []).filter((a) => a.toLowerCase() !== t.email.toLowerCase() && !a.toLowerCase().endsWith(AGENCY_DOMAIN)).length : 0;
  const swipe: SwipeAction[] = [
    ...(onNotTodo ? [{ key: "nottodo", label: "Pas à traiter", icon: CircleSlash, tone: "gray" as const, onClick: onNotTodo }] : []),
    ...(folder === "inbox" ? [{ key: "archive", label: "Archiver", icon: Archive, tone: "blue" as const, onClick: onArchive }] : []),
    { key: "trash", label: "Supprimer", icon: Trash2, tone: "red", onClick: onTrash },
  ];
  return (
    <li className={mailCardCls(on, cursor)} data-key={keyOf(t)} data-fin={fin}>
      <SwipeRow actions={swipe} avant={{ key: "lu", label: t.unread ? "Marquer comme lu" : "Marquer non lu", icon: t.unread ? MailOpen : Mail, tone: "blue", onClick: onToggleRead }}>
        <button type="button" aria-current={on || undefined} onClick={onOpen} className={mailCardBtnCls}>
          <span className="flex w-full min-w-0 items-center gap-3 max-md:items-start">
            <Initial name={name} email={t.email} size={phone ? "lg" : "md"} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              {/* Ligne 1 : qui, puis depuis quand (remplacé par les actions au survol). */}
              <span className="flex min-w-0 items-center gap-2">
                {t.unread && <span className="sr-only">Non lu</span>}
                <span className={cn("min-w-0 truncate text-[14px] leading-5 max-md:text-[16px] max-md:leading-[22px]", t.unread ? "font-medium text-foreground" : "font-normal text-foreground")}>
                  {folder === "sent" && <span className="font-normal text-muted-foreground">À : </span>}
                  {name}
                  {autres > 0 && <span className="font-normal text-muted-foreground"> +{autres}</span>}
                </span>
                {creator && (
                  <span title={`Créateur : ${titleCase(creator)}`} className="shrink-0">
                    <CreatorAvatar name={creator} photoUrl={creatorPhoto} className="h-4 w-4 rounded-full text-[7px]" />
                  </span>
                )}
                <span className="flex-1" />
                <span className="flex shrink-0 items-center gap-1.5 lg:group-focus-within:invisible lg:group-hover:invisible">
                  <span className="text-[12px] leading-5 tabular-nums text-faint max-md:text-[13px]">{fmtWhen(t.ts)}</span>
                  {t.unread && <span aria-hidden className="size-2 rounded-full bg-primary" />}
                </span>
              </span>
              {/* Ligne 2 : quoi. Où en est l'échange en tête, en texte discret ; l'extrait s'affiche au toucher (lecture). */}
              <span className="flex min-w-0 items-center gap-1.5 text-[13px] leading-5 max-md:text-[15px]">
                {draft && <span className="shrink-0 font-medium text-foreground/80">Brouillon ·</span>}
                {folder === "inbox" && t.direction === "out" && !draft && (
                  <span title="Tu as répondu en dernier : la balle est chez eux" className="shrink-0 text-faint">{sentBy ? `${sentBy} a répondu` : "Répondu"} ·</span>
                )}
                {t.archived && <span className="shrink-0 text-faint">Archivé ·</span>}
                {folder === "inbox" && t.direction !== "out" && t.kind && (
                  <span title="N'attend pas de réponse : hors « À traiter »" className="shrink-0 text-faint">{KIND_LABEL[t.kind]} ·</span>
                )}
                {folder === "sent" && !phone && (depuis || sentBy) && <span className="shrink-0 text-faint">{[depuis, sentBy].filter(Boolean).join(" · ")} ·</span>}
                <span title={decodeEntities(t.snippet)} className={cn("min-w-0 truncate", phone ? "text-foreground" : t.unread ? "text-foreground/80" : "text-muted-foreground")}>
                  {t.subject || "(sans objet)"}
                </span>
                {tags?.[0] && (
                  <span title={tags.map((g) => g.title || g.label).join(" · ")} className="ml-auto shrink-0 pl-2 text-[12px] text-faint">
                    {tags[0].label}{tags.length > 1 ? ` +${tags.length - 1}` : ""}
                  </span>
                )}
              </span>
              {/* Ligne 3, sur téléphone : le début du mail, comme dans Mail. */}
              {phone && (extrait || depuis) && <span className="truncate text-[13px] leading-5 text-muted-foreground">{[depuis, folder === "sent" ? sentBy : "", extrait].filter(Boolean).join(" · ")}</span>}
            </span>
          </span>
        </button>
      </SwipeRow>
      <div className="pointer-events-none absolute right-3 top-2.5 z-[2] hidden items-center gap-0.5 rounded-[14px] bg-surface p-0.5 opacity-0 shadow-card ring-1 ring-border transition-opacity lg:flex lg:group-focus-within:pointer-events-auto lg:group-focus-within:opacity-100 lg:group-hover:pointer-events-auto lg:group-hover:opacity-100">
        {onNotTodo && <RowAction icon={CircleSlash} label="Pas à traiter" onClick={onNotTodo} />}
        {folder === "inbox" && !t.archived && <RowAction icon={Archive} label="Archiver" shortcut="e" onClick={onArchive} />}
        <RowAction icon={Trash2} label="Supprimer" shortcut="#" onClick={onTrash} danger />
        <RowAction icon={t.unread ? MailOpen : Mail} label={t.unread ? "Marquer comme lu" : "Marquer non lu"} shortcut={t.unread ? undefined : "⇧U"} onClick={onToggleRead} />
      </div>
    </li>
  );
}

/** Un brouillon (Gmail ou gardé sur cet appareil), en carte comme les fils de la liste. */
function DraftRow({ k, subject, to, email, snippet, ts, byClaude, hint, on, onOpen, onDelete }: {
  k: string; subject: string; to: string; email: string; snippet: string; ts: number; box?: MailBox | null; showBox?: boolean;
  byClaude?: boolean; hint?: string; on: boolean; onOpen: () => void; onDelete: () => void;
}) {
  return (
    <li className={mailCardCls(on)} data-key={k}>
      <SwipeRow actions={[{ key: "delete", label: "Supprimer", icon: Trash2, tone: "red", onClick: onDelete }]}>
        <button type="button" aria-current={on || undefined} onClick={onOpen} className={mailCardBtnCls}>
          <span className="flex w-full min-w-0 items-center gap-3">
            <Initial name={to || email || "?"} email={email} size="md" />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 truncate text-[14px] leading-5 text-foreground max-md:text-[15px]">
                  <span className="text-muted-foreground">À : </span>{to || "(aucun destinataire)"}
                </span>
                <span className="flex-1" />
                {ts > 0 && <span className="shrink-0 text-[12px] leading-5 tabular-nums text-faint lg:group-focus-within:invisible lg:group-hover:invisible">{fmtWhen(ts)}</span>}
              </span>
              <span className="flex min-w-0 items-center gap-1.5 text-[13px] leading-5">
                <span className="shrink-0 text-faint">{byClaude ? "Préparé par Claude" : "Brouillon"}{hint ? ` · ${hint}` : ""} ·</span>
                <span title={snippet || undefined} className="min-w-0 truncate text-muted-foreground">{subject || "(sans objet)"}</span>
              </span>
            </span>
          </span>
        </button>
      </SwipeRow>
      <div className="pointer-events-none absolute right-3 top-2.5 z-[2] hidden items-center gap-0.5 rounded-[14px] bg-surface p-0.5 opacity-0 shadow-card ring-1 ring-border transition-opacity lg:flex lg:group-focus-within:pointer-events-auto lg:group-focus-within:opacity-100 lg:group-hover:pointer-events-auto lg:group-hover:opacity-100">
        <RowAction icon={Trash2} label="Supprimer le brouillon" onClick={onDelete} danger />
      </div>
    </li>
  );
}
/**
 * Action principale de l'en-tête : « Écrire » (bouton bleu de la refonte). Sur iPhone,
 * c'est le « + » de la barre du bas.
 */
function WriteButton({ onClick }: { onClick: () => void }) {
  const slot = useNavActionSlot();
  // Téléphone : « Mail » est dans le « + » de la barre du bas.
  if (slot) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-10 shrink-0 items-center gap-1.5 rounded-[14px] bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 max-md:h-11"
    >
      <PenLine className="h-4 w-4" /> Écrire
    </button>
  );
}

/** Brouillon proposé dans le dossier : Gmail (supprimable dans Gmail) ou gardé sur cet appareil. */
type DraftItem =
  | { kind: "gmail"; key: string; row: GmailDraftRow }
  | { kind: "reply"; key: string; box: MailBox; threadId: string; subject: string; to: string; email: string; text: string; at: number; contact?: string; name?: string }
  | { kind: "new"; key: string; subject: string; to: string; text: string; at: number };

export function Mails() {
  const rootRef = useRef<HTMLDivElement>(null);
  const fillH = useFillHeight(rootRef);
  const searchRef = useRef<HTMLInputElement>(null);
  const contactSearchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // ── Créateurs reliés (alias talent@) ─────────────────────────────────────
  // Filtre « Par créateur » : ses échanges (talent@, son alias) avec statuts et remarques.
  // Tous les créateurs du Roster y sont : un créateur pas encore relié affiche
  // de quoi relier son adresse mail.
  const allCreators = useCreators();
  // `addresses` : toutes ses adresses (alias principal + adresses en plus), en minuscules.
  const [linked, setLinked] = useState<{ creator: string; alias: string | null; addresses: string[]; enabled: boolean }[]>([]);
  const [linkedTick, setLinkedTick] = useState(0);
  const [emailPro, setEmailPro] = useState<Map<string, string> | null>(null);
  const [creatorView, setCreatorView] = useState<{ name: string; threadId?: string } | null>(null);
  const phone = useIsPhone();
  useEffect(() => {
    let alive = true;
    // « * » : marche avant et après l'ajout de la colonne `aliases` (adresses en plus).
    void supabase.from("creator_mail_settings").select("*").then(({ data }) => {
      if (!alive) return;
      const rows = (data ?? []) as { creator: string; alias: string | null; aliases?: string[] | null; label_id: string | null; enabled: boolean }[];
      setLinked(rows
        .map((r) => ({ creator: r.creator, alias: r.alias, addresses: allAddresses(r.alias, r.aliases), label_id: r.label_id, enabled: r.enabled }))
        .filter((r) => r.addresses.length || r.label_id)
        .sort((a, b) => a.creator.localeCompare(b.creator)));
    });
    return () => {
      alive = false;
    };
  }, [linkedTick]);
  const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  // Créateurs reliés d'abord, puis le reste du Roster actif.
  const creatorChoices = useMemo(() => {
    const names = linked.map((l) => l.creator);
    for (const c of allCreators) {
      if (c.status !== "inactif" && !names.some((n) => sameName(n, c.name))) names.push(c.name);
    }
    return names;
  }, [linked, allCreators]);
  // Pastilles : échanges à traiter par créateur relié (nouvelles demandes + messages non lus).
  // (relues seulement quand la page Mails est affichée : `rootRef`)
  const mailCount = useCreatorMailCounts(linked.map((l) => l.creator), { rootRef });
  const mailTotal = linked.reduce((sum, l) => sum + mailCount(l.creator), 0);
  // Adresse (alias ou adresse en plus) → créateur (avatar sur les lignes de talent@).
  const aliasOwner = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of linked) for (const a of l.addresses) m.set(a, l.creator);
    return m;
  }, [linked]);
  const photoOf = (n: string) => allCreators.find((c) => sameName(c.name, n))?.photo_url ?? null;

  // ── Collabs actives, marques des contacts, suivi créateur ────────────────
  // Servent à l'encart « Collab liée » et aux étiquettes de la liste. Rien n'est
  // déduit sans ces données : sans correspondance, rien n'est affiché.
  const live = useLiveKey();
  const [collabs, setCollabs] = useState<CollabLite[]>(() => getCache<CollabLite[]>("mails:collabs") ?? []);
  const [brandIndex, setBrandIndex] = useState<BrandIndex | null>(null);
  const [cmRows, setCmRows] = useState<Map<string, { creator: string; status: string; brand: string | null }>>(() => new Map());
  const sideAsked = useRef(false);
  const sideSig = useRef({ collabs: "", cm: "" }); // pas de nouveau rendu si rien n'a changé
  useEffect(() => {
    // Relu au rythme de l'app, seulement quand la page Mails est affichée.
    if (sideAsked.current && !rootRef.current?.getClientRects().length) return;
    const first = !sideAsked.current;
    sideAsked.current = true;
    let alive = true;
    void supabase
      .from("collabs")
      .select("id, brand, creator, contact, title, deliverables, cachet, step, status, updated_at")
      .eq("status", "active")
      .then(({ data, error }) => {
        if (!alive || error) return; // table absente ou réseau : on garde ce qu'on a
        const rows = (data ?? []) as CollabLite[];
        const sig = JSON.stringify(rows);
        if (sig === sideSig.current.collabs) return;
        sideSig.current.collabs = sig;
        setCollabs(rows);
        setCache("mails:collabs", rows);
      });
    // Statut rangé à la main dans le suivi créateur (fils de talent@).
    void supabase
      .from("creator_mail_threads")
      .select("creator, thread_id, status, brand")
      .then(({ data, error }) => {
        if (!alive || error) return;
        const sig = JSON.stringify(data ?? []);
        if (sig === sideSig.current.cm) return;
        sideSig.current.cm = sig;
        const m = new Map<string, { creator: string; status: string; brand: string | null }>();
        for (const r of (data ?? []) as { creator: string; thread_id: string; status: string; brand: string | null }[]) {
          const cur = m.get(r.thread_id);
          const stored = (STORED_STATUSES as readonly string[]).includes(r.status);
          if (!cur || (stored && !(STORED_STATUSES as readonly string[]).includes(cur.status))) m.set(r.thread_id, { creator: r.creator, status: r.status, brand: r.brand });
        }
        setCmRows(m);
      });
    // Marques des contacts (adresse → marque) : une fois par visite, par pages de 1000.
    if (first) {
      void (async () => {
        const rows: { email: string | null; brand: string | null }[] = [];
        for (let from = 0; from < 10_000; from += 1000) {
          const { data, error } = await supabase.from("contacts").select("email, brand").not("brand", "is", null).order("id").range(from, from + 999);
          if (error) break; // on garde ce qui a été lu
          rows.push(...((data ?? []) as typeof rows));
          if ((data ?? []).length < 1000) break;
        }
        setBrandIndex(buildBrandIndex(rows));
      })();
    }
    return () => {
      alive = false;
    };
  }, [live]);

  // Créateur et collabs d'un fil de la liste (calculés une fois par fil).
  const rowInfo = useMemo(() => {
    const cache = new Map<string, { creator: string | null; collabs: CollabLite[] }>();
    return (t: InboxThread) => {
      const k = keyOf(t);
      const hit = cache.get(k);
      if (hit) return hit;
      const cm = t.box === "talent" ? cmRows.get(t.threadId) : undefined;
      const owner = (t.to ?? []).map((a) => aliasOwner.get(a.toLowerCase())).find(Boolean) ?? cm?.creator ?? null;
      const v = {
        creator: owner,
        collabs: matchCollabs({ emails: [t.email, ...(t.to ?? [])], creator: owner, text: `${t.subject} ${t.name}`, brands: [cm?.brand] }, brandIndex, collabs),
      };
      cache.set(k, v);
      return v;
    };
  }, [aliasOwner, cmRows, brandIndex, collabs]);
  /** Créateurs concernés par un fil : alias dans le fil, suivi créateur, ou collab unique. */
  const rowCreators = useCallback((t: InboxThread): string[] => {
    const i = rowInfo(t);
    const names = new Set<string>();
    if (i.creator) names.add(i.creator.trim().toLowerCase());
    if (i.collabs.length === 1 && i.collabs[0].creator) names.add(i.collabs[0].creator.trim().toLowerCase());
    return [...names];
  }, [rowInfo]);
  // Étiquettes d'un fil : étape de la collab liée, statut du suivi créateur, relance.
  const tagsOf = (t: InboxThread): MailTag[] => {
    const out: MailTag[] = [];
    const ct = collabTag(rowInfo(t).collabs);
    if (ct) out.push(ct);
    const cm = t.box === "talent" ? cmRows.get(t.threadId) : undefined;
    if (cm && (STORED_STATUSES as readonly string[]).includes(cm.status)) {
      const m = statusMeta(cm.status);
      out.push({ key: "suivi", label: m.label, cls: m.badge, title: `Suivi de ${titleCase(cm.creator)} : ${m.label}` });
    }
    const r = relanceDays(t);
    if (r != null) out.push({ key: "relance", label: `Relance J+${r}`, cls: "bg-pill-wait text-white", title: `Dernier message envoyé par l'agence il y a ${r} jours, sans réponse depuis` });
    return out;
  };
  // Dossier de couleur choisi dans la colonne de gauche : filtre la liste sur un créateur.
  const [creatorFilter, setCreatorFilter] = useState<string | null>(null);
  const creatorKey = creatorFilter?.trim().toLowerCase() ?? null;

  // ── Dossier et boîte ─────────────────────────────────────────────────────
  const [mode, setModeState] = useState<Mode>(() => readPref("ttp:mails-mode", MODES.map((m) => m.id), "inbox"));
  const folder: Folder = mode === "sent" ? "sent" : "inbox";
  // Boîtes Gmail des créateurs reliées : l'onglet n'apparaît que s'il y en a (fondateurs).
  const creatorBoxes = useCreatorBoxes();
  const boxesOn = mode === "boxes" && creatorBoxes.length > 0;
  const modes = creatorBoxes.length ? MODES : MODES.filter((m) => m.id !== "boxes");
  // Boîte affichée : un simple filtre (les deux boîtes sont chargées ensemble).
  const [box, setBoxState] = useState<"all" | MailBox>(() => readPref("ttp:mails-box", ["all", "partnerships", "talent"] as const, "all"));
  const setBox = (v: "all" | MailBox) => {
    setBoxState(v);
    writePref("ttp:mails-box", v);
  };

  // Adresse pro des créateurs (suggestion d'alias), seulement pour le dossier Créateurs.
  useEffect(() => {
    if (mode !== "creators" || emailPro) return;
    let alive = true;
    void supabase.from("creators").select("name, email_pro").then(({ data }) => {
      if (!alive) return;
      const m = new Map<string, string>();
      for (const c of (data ?? []) as { name: string; email_pro: string | null }[]) if (c.email_pro) m.set(c.name.trim().toLowerCase(), c.email_pro);
      setEmailPro(m);
    });
    return () => {
      alive = false;
    };
  }, [mode, emailPro]);

  // Retour de la reconnexion Google lancée depuis cette page.
  useEffect(() => {
    try {
      if (!sessionStorage.getItem("ttp:mails-reconnect")) return;
      sessionStorage.removeItem("ttp:mails-reconnect");
    } catch {
      return;
    }
    const r = consumeOAuthReturn();
    if (r.justConnected) toast("Google reconnecté ✓");
    else if (r.wrongAccount) toast("Connecte la boîte partnerships@ de l'agence, pas un autre compte Google");
    else if (r.error) toast("Échec de la connexion Google, réessaie");
  }, []);
  const reconnectGoogle = async () => {
    try {
      sessionStorage.setItem("ttp:mails-reconnect", "1");
    } catch {
      /* stockage indisponible */
    }
    try {
      await connectGoogle();
    } catch {
      toast("Impossible de démarrer la connexion Google");
    }
  };

  // ── Listes (reçus / envoyés), les deux boîtes ensemble, en cache ─────────
  const [lists, setLists] = useState<Record<Folder, ListState | null>>(() => ({
    inbox: getCache<ListState>("mails:list:inbox"),
    sent: getCache<ListState>("mails:list:sent"),
  }));
  useEffect(() => {
    setCache("mails:list:inbox", lists.inbox);
    setCache("mails:list:sent", lists.sent);
  }, [lists]);
  const [listBusy, setListBusy] = useState<Record<Folder, boolean>>({ inbox: false, sent: false });
  const [listErr, setListErr] = useState<Record<Folder, string | null>>({ inbox: null, sent: null });
  const [moreBusy, setMoreBusy] = useState(false);
  const listReq = useRef<Record<Folder, number>>({ inbox: 0, sent: 0 });
  const lastLoad = useRef<Record<Folder, number>>({ inbox: 0, sent: 0 });

  // Changements affichés avant confirmation (lu / non lu, archivé, corbeille).
  const [overrides, setOverrides] = useState<Map<string, Override>>(() => new Map(pendingOv));
  useEffect(() => {
    pendingOv.clear();
    for (const [k, o] of overrides) pendingOv.set(k, o);
  }, [overrides]);
  const putOv = (key: string, o: Override) => setOverrides((m) => new Map(m).set(key, o));
  const dropOv = (key: string, at: number) =>
    setOverrides((m) => {
      if (m.get(key)?.at !== at) return m;
      const n = new Map(m);
      n.delete(key);
      return n;
    });
  const doneOv = (key: string, at: number) =>
    setOverrides((m) => {
      const o = m.get(key);
      return o && o.at === at ? new Map(m).set(key, { ...o, done: Date.now() }) : m;
    });
  // Écarts au compte des non lus du serveur (même vie que les changements ci-dessus).
  const [unreadAdjs, setUnreadAdjs] = useState<Map<string, UnreadAdj>>(() => new Map(pendingAdj));
  useEffect(() => {
    pendingAdj.clear();
    for (const [k, a] of unreadAdjs) pendingAdj.set(k, a);
  }, [unreadAdjs]);
  // « Non lus » plus anciens que les fils chargés (demandés quand le filtre s'ouvre), bruts.
  const [unreadExtra, setUnreadExtra] = useState<InboxThread[]>([]);

  const refreshList = useCallback(async (f: Folder) => {
    const id = ++listReq.current[f];
    const started = Date.now();
    setListBusy((b) => ({ ...b, [f]: true }));
    const res = await invokeJson<ListRes>("gmail-history", { inbox: true, box: "all", folder: f });
    if (id !== listReq.current[f]) return; // une actualisation plus récente est en cours
    lastLoad.current[f] = Date.now();
    setListBusy((b) => ({ ...b, [f]: false }));
    if (!res.ok) {
      // La liste affichée reste en place : bandeau d'erreur + « Réessayer ».
      setListErr((e) => ({ ...e, [f]: res.error ?? "erreur" }));
      return;
    }
    setListErr((e) => ({ ...e, [f]: null }));
    setLists((prev) => ({ ...prev, [f]: mergeList(prev[f], res) }));
    // Un changement confirmé n'est retiré que quand une liste DEMANDÉE APRÈS lui le
    // montre aussi (Gmail met quelques secondes à se mettre à jour, et une actualisation
    // partie avant le clic revient avec l'ancien état : « lu » repassait en « non lu »).
    // Au-delà de 90 s, la liste du serveur fait foi (ex. nouveau message dans le fil).
    const freshRows = new Map((res.threads ?? []).map((t) => [keyOf(t), t]));
    setOverrides((m) => pruneOverrides(m, freshRows, f, started));
  }, []);
  // Ouverture et changement de dossier : liste en cache tout de suite, actualisée en fond.
  useEffect(() => {
    void refreshList(folder);
  }, [folder, refreshList]);

  // Modifie les fils connus (listes + résultats de recherche).
  const [search, setSearch] = useState<SearchState | null>(null);
  const patchThreads = (fn: (t: InboxThread) => InboxThread | null) => {
    const map = (l: InboxThread[]) => l.map(fn).filter((x): x is InboxThread => !!x);
    setLists((p) => ({
      inbox: p.inbox && { ...p.inbox, threads: map(p.inbox.threads) },
      sent: p.sent && { ...p.sent, threads: map(p.sent.threads) },
    }));
    setSearch((s) => s && { ...s, threads: map(s.threads) });
    setUnreadExtra((l) => map(l));
  };
  const applyOv = useCallback((t: InboxThread): InboxThread | null => applyOverride(t, overrides.get(keyOf(t))), [overrides]);
  const effList = (l: InboxThread[] | undefined) => (l ?? []).map(applyOv).filter((x): x is InboxThread => !!x);

  // Non lus par boîte (pastilles) : le compte du serveur (coup d'œil, même calcul que
  // l'accueil et le connecteur : boîte de réception hors Promotions et Réseaux sociaux),
  // sinon la boîte de réception chargée (qui ne contient que les fils les plus récents).
  const inboxEff = useMemo(() => effList(lists.inbox?.threads), [lists.inbox, applyOv]); // eslint-disable-line react-hooks/exhaustive-deps
  const [serverUnread, setServerUnread] = useState<Partial<Record<MailBox, number>>>({});
  const unreadBy = useMemo(() => {
    const c = { all: 0, partnerships: 0, talent: 0 };
    for (const t of inboxEff) {
      if (!t.unread) continue;
      c.all++;
      c[t.box]++;
    }
    // Compte du serveur corrigé des clics qu'il n'a pas encore vus : le chiffre bouge tout de suite.
    const srv = adjustUnread(serverUnread, unreadAdjs.values());
    const p = Math.max(c.partnerships, srv.partnerships ?? 0);
    const tl = Math.max(c.talent, srv.talent ?? 0);
    return { all: p + tl, partnerships: p, talent: tl };
  }, [inboxEff, serverUnread, unreadAdjs]);
  const unreadShown = unreadBy[box];
  // Non lus par créateur (dossiers de couleur), d'après la boîte de réception chargée.
  const creatorUnread = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of inboxEff) {
      if (!t.unread || (box !== "all" && t.box !== box)) continue;
      for (const n of rowCreators(t)) m.set(n, (m.get(n) ?? 0) + 1);
    }
    return m;
  }, [inboxEff, box, rowCreators]);

  // ── Recherche : filtre local immédiat + recherche Gmail (350 ms, ≥ 2 caractères) ──
  const [inboxQuery, setInboxQuery] = useState("");
  const [searchTick, setSearchTick] = useState(0);
  const searchReq = useRef(0);
  const baseKeys = useRef<Record<Folder, Set<string>>>({ inbox: new Set(), sent: new Set() });
  baseKeys.current = {
    inbox: new Set((lists.inbox?.threads ?? []).map(keyOf)),
    sent: new Set((lists.sent?.threads ?? []).map(keyOf)),
  };
  useEffect(() => {
    const q = inboxQuery.trim();
    if (q.length < 2 || Date.now() - searchOldAt < OLD_RETRY_MS) {
      searchReq.current++;
      setSearch(null);
      return;
    }
    const f = folder;
    const timer = window.setTimeout(async () => {
      const id = ++searchReq.current;
      setSearch({ q, folder: f, threads: [], busy: true, err: null, off: false });
      const res = await invokeJson<ListRes>("gmail-history", { inbox: true, box: "all", folder: f, q: q.slice(0, 200) });
      if (id !== searchReq.current) return;
      if (!res.ok) return setSearch({ q, folder: f, threads: [], busy: false, err: res.error ?? "erreur", off: false });
      const threads = res.threads ?? [];
      // Ancienne version : `q` ignoré, la boîte de réception revient telle quelle.
      const noKey = !("nextPageTokens" in res);
      const noV2 = threads.length > 0 && threads.every((x) => x.archived === undefined);
      const base = baseKeys.current[f];
      const same = threads.length > 0 && threads.length >= Math.min(base.size, 20) && threads.every((x) => base.has(keyOf(x)));
      const old = noKey && (noV2 || same);
      if (old && noV2) searchOldAt = Date.now();
      setSearch({ q, folder: f, threads: old ? [] : threads, busy: false, err: null, off: old });
    }, 350);
    return () => {
      window.clearTimeout(timer);
    };
  }, [inboxQuery, folder, searchTick]);

  // ── Contacts (chargés à la première ouverture du dossier Contacts) ───────
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState("__all__"); // filtre par niche/tag
  const [contactFilter, setContactFilter] = useStickyState("mails:echange", ["all", "contacted", "never"] as const, "all"); // déjà échangé ?
  const [selected, setSelected] = useState<Contact | null>(null);
  const contactsAsked = useRef(false);
  useEffect(() => {
    if (mode !== "contacts" || contactsAsked.current) return;
    contactsAsked.current = true;
    void fetchAllRows<Record<string, unknown>>((from, to) =>
      supabase
        .from("contacts")
        .select("id, brand, person, first_name, last_name, email, tag, last_contacted, touches")
        .order("sort_order")
        .order("id")
        .range(from, to),
    ).then(({ data, error }) => {
        if (error) {
          contactsAsked.current = false;
          setContacts([]);
          return toast("Contacts indisponibles, réessaie");
        }
        const rows = (data as Record<string, unknown>[]) ?? [];
        setContacts(
          rows
            .map((r) => {
              const person = [r.first_name, r.last_name].filter(Boolean).join(" ") || String(r.person ?? "");
              const label = [String(r.brand ?? ""), person].filter((x) => x && x !== "—").join(" · ") || String(r.email ?? "");
              return {
                id: String(r.id ?? ""),
                email: String(r.email ?? "").trim(),
                label,
                tag: String(r.tag ?? "").trim(),
                lastContacted: r.last_contacted ? String(r.last_contacted) : null,
                brand: r.brand ? String(r.brand) : null,
                person: person || null,
                first_name: r.first_name ? String(r.first_name) : null,
                touches: r.touches,
              };
            })
            .filter((c) => EMAIL_RE.test(c.email)),
        );
      });
  }, [mode]);

  // Historique du contact sélectionné.
  const [history, setHistory] = useState<MailMsg[] | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyErr, setHistoryErr] = useState<string | null>(null);
  const [historyPartial, setHistoryPartial] = useState<{ boxes: MailBox[] } | null>(null);
  const [historyTick, setHistoryTick] = useState(0);
  useEffect(() => {
    setHistory(null);
    setHistoryErr(null);
    setHistoryPartial(null);
    const email = selected?.email?.toLowerCase();
    if (!email) return;
    let alive = true;
    setHistoryBusy(true);
    (async () => {
      // Gmail (fils réels) + email_activity (envois Resend / media kit non présents dans Gmail).
      const [res, act] = await Promise.all([
        // Toujours les DEUX boîtes : le choix de boîte filtre ensuite l'affichage.
        invokeJson<{ ok?: boolean; messages?: MailMsg[]; error?: string; partial?: boolean; failedBoxes?: string[] }>("gmail-history", { contact: email, box: "all" }),
        supabase
          .from("email_activity")
          .select("subject,snippet,direction,source,created_at,thread_id,gmail_message_id")
          .eq("contact_email", email)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      if (!alive) return;
      // Erreur (réseau compris) : un état d'erreur, jamais « Aucun échange ».
      if (!res.ok) setHistoryErr(res.error ?? "erreur");
      if (res.partial) setHistoryPartial({ boxes: (res.failedBoxes ?? []).filter((b): b is MailBox => b === "partnerships" || b === "talent") });
      const gmail = res.ok ? res.messages ?? [] : [];
      const gmailIds = new Set(gmail.map((m) => m.id));
      const extra: MailMsg[] = ((act.data as { subject: string | null; snippet: string | null; direction: string | null; source: string | null; created_at: string | null; thread_id: string | null; gmail_message_id: string | null }[]) ?? [])
        .filter((a) => a.source && a.source !== "manual" && (!a.gmail_message_id || !gmailIds.has(a.gmail_message_id)))
        .map((a) => ({
          id: `act-${a.created_at}-${a.subject ?? ""}`.slice(0, 60),
          threadId: a.thread_id ?? "",
          from: "",
          subject: a.subject ?? "",
          date: a.created_at ?? "",
          snippet: a.snippet ?? "",
          direction: a.direction === "in" ? "in" : "out",
          source: a.source ?? undefined,
          box: "partnerships" as const, // envois automatiques : partent de partnerships@
        }));
      const merged = [...gmail, ...extra].sort((x, y) => new Date(y.date).getTime() - new Date(x.date).getTime());
      setHistory(merged);
      setHistoryBusy(false);
    })();
    return () => {
      alive = false;
    };
  }, [selected, historyTick]);

  // ── Fil ouvert ───────────────────────────────────────────────────────────
  const [thread, setThread] = useState<OpenThread | null>(null);
  const threadRef = useRef<OpenThread | null>(null);
  threadRef.current = thread;
  const [threadMsgs, setThreadMsgs] = useState<ThreadMsg[] | null>(null);
  const [threadErr, setThreadErr] = useState<string | null>(null);
  const threadReq = useRef(0);
  const [expanded, setExpanded] = useState<Set<string>>(new Set()); // messages dépliés du fil
  const [showAllMsgs, setShowAllMsgs] = useState(false); // « N messages plus anciens »
  const [replyZone, setReplyZone] = useState<HTMLDivElement | null>(null);
  const replySeen = useSeen(replyZone);
  const [replyFocus, setReplyFocus] = useState<{ key: number; mode: "reply" | "all" }>({ key: 0, mode: "reply" });
  const [forward, setForward] = useState<{ msg: MailMessage; subject: string; box: MailBox } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newMailOpen, setNewMailOpen] = useState(false); // mail libre, n'importe quelle adresse
  const [newMailKey, setNewMailKey] = useState(0); // fenêtre flottante : ré-agrandie à chaque demande
  const openNewMail = () => {
    setNewMailDraft(null);
    setNewMailOpen(true);
    setNewMailKey((n) => n + 1);
  };
  const [composerOpen, setComposerOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null); // ligne choisie au clavier (j / k)
  const draftSet = useDeviceDraftKeys(); // réponses (« reply:… ») et nouveau mail (« new ») sur cet appareil
  // Brouillon Gmail ouvert dans « Nouveau mail » (null = mail libre).
  const [newMailDraft, setNewMailDraft] = useState<GmailDraftRow | null>(null);

  // ── Brouillons Gmail (dossier « Brouillons ») ────────────────────────────
  const [drafts, setDrafts] = useState<DraftsState | null>(() => getCache<DraftsState>("mails:drafts"));
  useEffect(() => {
    setCache("mails:drafts", drafts);
  }, [drafts]);
  const [draftsBusy, setDraftsBusy] = useState(false);
  const [draftsErr, setDraftsErr] = useState<string | null>(null);
  const draftsReq = useRef(0);
  const draftsAt = useRef(0); // dernière demande de la liste
  const refreshDrafts = useCallback(async (force = false) => {
    // Ancienne version déployée : on ne redemande qu'après 10 min (ou à la demande).
    if (!force && Date.now() - draftsOldAt < OLD_RETRY_MS) return;
    const id = ++draftsReq.current;
    draftsAt.current = Date.now();
    setDraftsBusy(true);
    const p = parseDraftsRes(await invokeJson<DraftsRes>("gmail-history", { inbox: true, box: "all", folder: "drafts" }));
    if (id !== draftsReq.current) return;
    setDraftsBusy(false);
    if (p.kind === "error") return setDraftsErr(p.error);
    setDraftsErr(null);
    if (p.kind === "old") {
      draftsOldAt = Date.now();
      return setDrafts({ rows: [], partial: false, failedBoxes: [], old: true });
    }
    draftsOldAt = 0;
    // Boîte qui n'a pas répondu : ses brouillons déjà affichés restent.
    setDrafts((prev) => {
      const kept = (prev?.rows ?? []).filter((r) => p.failedBoxes.includes(r.box));
      return { rows: [...p.rows, ...kept].sort((a, b) => b.ts - a.ts), partial: p.partial, failedBoxes: p.failedBoxes, old: false };
    });
  }, []);
  // Brouillons Gmail retirés tout de suite (envoyés ou supprimés), en attendant la liste du serveur.
  const [goneDrafts, setGoneDrafts] = useState<Set<string>>(() => new Set());
  const gmailDraftRows = useMemo(() => (drafts?.rows ?? []).filter((r) => !goneDrafts.has(`${r.box}:${r.draftId}`)), [drafts, goneDrafts]);
  // Fils qui ont une réponse en brouillon dans Gmail (marque « Brouillon » dans la liste, encart dans le fil).
  const gmailReplyDrafts = useMemo(() => {
    const m = new Map<string, GmailDraftRow>();
    for (const r of gmailDraftRows) if (isReplyDraft(r) && !m.has(tkey(r.box, r.threadId))) m.set(tkey(r.box, r.threadId), r);
    return m;
  }, [gmailDraftRows]);

  const applyMsgs = (msgs: ThreadMsg[]) => {
    setThreadMsgs(msgs);
    // Dernier message déplié, les précédents repliés (comme Gmail).
    setExpanded(new Set(msgs.length ? [msgs[msgs.length - 1].id] : []));
  };
  const loadThread = async (t: OpenThread, id: number) => {
    const res = await invokeJson<ThreadRes>("gmail-thread", { threadId: t.threadId, contact: t.contact, box: t.box });
    if (id !== threadReq.current) return; // un autre fil a été ouvert entre-temps
    if (!res.ok) return setThreadErr(res.error ?? "erreur");
    const msgs = shownMsgs(res);
    threadCache.set(tkey(t.box, t.threadId), { at: Date.now(), msgs });
    applyMsgs(msgs);
    // Fil ouvert depuis une notification : l'objet n'était pas encore connu.
    if (!t.subject && msgs[0]?.subject) {
      setThread((cur) => (cur && keyOf(cur) === keyOf(t) && !cur.subject ? { ...cur, subject: msgs[0].subject } : cur));
    }
  };
  const retryThread = () => {
    if (!thread) return;
    setThreadErr(null);
    setThreadMsgs(null);
    void loadThread(thread, ++threadReq.current);
  };

  // Défilement de la liste (téléphone, tablette) : retrouvé en fermant un mail.
  const listScroll = useRef<number | null>(null);
  const closeThread = () => {
    threadReq.current++;
    setThread(null);
    setThreadMsgs(null);
    setThreadErr(null);
  };
  // iPhone : glisser depuis le bord gauche referme le mail ouvert (comme « ‹ Mails »). Sans
  // mail ouvert, la coque prend le geste (page ouverte depuis « Plus » → « Plus »).
  useEdgeSwipeBack(rootRef, thread ? closeThread : null, phone);
  useLayoutEffect(() => {
    if (thread || listScroll.current == null) return;
    const sc = scrollParent(rootRef.current);
    if (sc) sc.scrollTop = listScroll.current;
    listScroll.current = null;
  }, [thread]);

  // Lu / non lu, archiver : via gmail-thread `action`, gardé seulement si le serveur renvoie `action`.
  const callAction = async (t: Target, action: "read" | "unread" | "archive" | "unarchive"): Promise<"ok" | "old" | string> => {
    const res = await invokeJson<ActionRes>("gmail-thread", { threadId: t.threadId, box: t.box, action });
    if (res.ok && res.action === action) return "ok";
    if (res.ok) {
      actionsOldAt = Date.now(); // ancienne version : elle a lu le fil sans rien modifier
      return "old";
    }
    return res.error ?? "erreur";
  };
  const allKnown = () => [...(lists.inbox?.threads ?? []), ...(lists.sent?.threads ?? []), ...(search?.threads ?? []), ...unreadExtra];
  const findRow = (key: string) => {
    const row = allKnown().find((t) => keyOf(t) === key);
    return row ? applyOv(row) : null;
  };
  /** Le fil tel qu'affiché dans la boîte de réception (seule boîte comptée par les non lus du serveur). */
  const inboxRow = (key: string) => {
    const row = [...(lists.inbox?.threads ?? []), ...unreadExtra].find((t) => keyOf(t) === key);
    return row ? applyOv(row) : null;
  };
  // Un changement s'affiche tout de suite (liste, gras, point, compteurs), puis Gmail le
  // confirme (`settle`) ou le refuse (`rollback` : l'ancien état revient).
  const begin = (t: Target, next: { unread?: boolean; hidden?: "archive" | "trash" }): Change => {
    const key = keyOf(t);
    const at = Date.now();
    const delta = unreadDelta(inboxRow(key), next);
    const adj: UnreadAdj | null = delta ? { box: t.box, delta } : null;
    const adjId = `${key}@${at}`;
    putOv(key, { ...next, at });
    if (adj) setUnreadAdjs((m) => new Map(m).set(adjId, adj));
    return { key, at, adjId, adj };
  };
  const settle = (c: Change) => {
    doneOv(c.key, c.at);
    const adj = c.adj;
    if (adj) setUnreadAdjs((m) => (m.has(c.adjId) ? new Map(m).set(c.adjId, { ...adj, done: Date.now() }) : m));
  };
  const rollback = (c: Change) => {
    dropOv(c.key, c.at);
    if (c.adj) setUnreadAdjs((m) => {
      if (!m.has(c.adjId)) return m;
      const n = new Map(m);
      n.delete(c.adjId);
      return n;
    });
  };
  const markRead = (t: Target) => {
    const key = keyOf(t);
    if (Date.now() - actionsOldAt < OLD_RETRY_MS) return;
    const row = findRow(key);
    if (row && !row.unread) return;
    if (!row) {
      // Fil pas (encore) dans la liste (notification, historique d'un contact) : lu dans Gmail, sans message.
      void callAction(t, "read").then((r) => {
        if (r !== "ok") return;
        invalidateMailUnread();
        void markActivity([t.threadId], true);
      });
      return;
    }
    const c = begin(t, { unread: false });
    void callAction(t, "read").then((r) => {
      if (r !== "ok") {
        rollback(c); // reste non lu
        if (r !== "old") toast(`Pas marqué lu dans Gmail. ${actionErrText(r)}`);
        return;
      }
      patchThreads((x) => (keyOf(x) === key ? { ...x, unread: false } : x));
      settle(c);
      invalidateMailUnread();
      void markActivity([t.threadId], true); // la cloche le voit lu tout de suite
    });
  };
  const setRead = async (t: Target, unread: boolean) => {
    const key = keyOf(t);
    const c = begin(t, { unread });
    const cur = threadRef.current;
    if (unread && cur && keyOf(cur) === key) closeThread(); // comme Gmail : retour à la liste
    const r = await callAction(t, unread ? "unread" : "read");
    if (r === "ok") {
      patchThreads((x) => (keyOf(x) === key ? { ...x, unread } : x));
      invalidateMailUnread();
      void markActivity([t.threadId], !unread);
      return settle(c);
    }
    rollback(c);
    toast(r === "old" ? OLD_SERVER_TEXT : `${unread ? "Pas remis non lu" : "Pas marqué lu"} dans Gmail. ${actionErrText(r)}`);
  };

  /** « Tout lire » : marque lus tous les fils non lus affichés (boîte et créateur choisis), 4 à
   *  la fois. Rien n'est demandé avant : le toast propose « Annuler », qui les remet non lus. */
  const [allReadBusy, setAllReadBusy] = useState(false);
  const runRead = async (targets: Target[], unread: boolean): Promise<Target[]> => {
    const queue = [...targets];
    const ok: Target[] = [];
    const work = async () => {
      for (let t = queue.shift(); t; t = queue.shift()) {
        const c = begin(t, { unread });
        const r = await callAction(t, unread ? "unread" : "read");
        if (r === "ok") {
          const key = keyOf(t);
          patchThreads((x) => (keyOf(x) === key ? { ...x, unread } : x));
          settle(c);
          ok.push(t);
        } else rollback(c);
      }
    };
    await Promise.all([work(), work(), work(), work()]);
    if (ok.length) {
      invalidateMailUnread();
      void markActivity(ok.map((t) => t.threadId), !unread);
    }
    return ok;
  };
  const markAllRead = async () => {
    const seen = new Set<string>();
    const targets: Target[] = [];
    for (const t of [...boxAll, ...extraEff.filter((x) => (box === "all" || x.box === box) && (!creatorKey || rowCreators(x).includes(creatorKey)))]) {
      const k = keyOf(t);
      if (!t.unread || seen.has(k)) continue;
      seen.add(k);
      targets.push({ threadId: t.threadId, box: t.box, subject: t.subject });
    }
    if (!targets.length) return;
    setAllReadBusy(true);
    const ok = await runRead(targets, false);
    setAllReadBusy(false);
    if (!ok.length) return void toast("Pas marqué lu dans Gmail, réessaie", { variant: "error" });
    const n = ok.length;
    toast(n < targets.length ? `${n} sur ${targets.length} marqués lus` : `${n} mail${n > 1 ? "s" : ""} marqué${n > 1 ? "s" : ""} lu${n > 1 ? "s" : ""}`, {
      variant: "success",
      duration: 6000,
      action: { label: "Annuler", onClick: () => void runRead(ok, true) },
    });
  };

  /** La liste laisse la place au mail en glissant ; de mail en mail, il change sur place. */
  const openThread = (m: OpenRef) => glisser(threadRef.current ? null : "avant", () => montrerFil(m));
  const montrerFil = (m: OpenRef) => {
    const contact = (m.contact ?? selected?.email ?? "").toLowerCase();
    const t: OpenThread = { contact, name: m.name ?? selected?.person ?? "", subject: m.subject, threadId: m.threadId, box: m.box };
    // Téléphone : on retient où on était dans la liste, et le mail s'ouvre en haut.
    if (!isWide()) {
      const sc = scrollParent(rootRef.current);
      if (sc) {
        if (!threadRef.current) listScroll.current = sc.scrollTop;
        sc.scrollTop = 0;
      }
    }
    setThread(t);
    setThreadErr(null);
    setShowAllMsgs(false);
    setReplyFocus({ key: 0, mode: "reply" }); // la zone de réponse du nouveau fil ne prend pas le focus
    setCursor(keyOf(t));
    const id = ++threadReq.current;
    const cached = threadCache.get(keyOf(t));
    if (cached && Date.now() - cached.at < THREAD_TTL) applyMsgs(cached.msgs);
    else {
      setThreadMsgs(null);
      void loadThread(t, id);
    }
    markRead({ threadId: t.threadId, box: t.box, subject: t.subject });
  };

  // ── Liste affichée (filtre de boîte + recherche) et navigation ───────────
  const folderList = useMemo(() => effList(lists[folder]?.threads), [lists, folder, applyOv]); // eslint-disable-line react-hooks/exhaustive-deps
  // « Non lus » : les fils non lus, plus ceux qui l'étaient quand on a activé le filtre
  // (un mail ouvert ne disparaît pas de la liste pendant qu'on le lit).
  const [unreadOnly, setUnreadOnly] = useState<Set<string> | null>(null);
  // « À traiter » : les fils dont le dernier message vient de l'extérieur (on n'a pas
  // encore répondu). Le fil ouvert reste affiché même après la réponse.
  const [todoOnly, setTodoOnlyState] = useState(() => readPref("ttp:mails-vue", ["todo", "all"] as const, "todo") === "todo");
  const setTodoOnly = (v: boolean) => {
    setTodoOnlyState(v);
    writePref("ttp:mails-vue", v ? "todo" : "all");
  };
  const openKey = thread ? keyOf(thread) : null;
  // Expéditeurs « Pas à traiter » (liste de l'équipe) : leurs mails restent dans la boîte.
  const ignored = useIgnoredSenders();
  const boxAll = useMemo(
    () => folderList.filter((t) => (box === "all" || t.box === box) && (!creatorKey || rowCreators(t).includes(creatorKey))),
    [folderList, box, creatorKey, rowCreators],
  );
  // Non lus plus anciens que les fils chargés : demandés au serveur quand le filtre s'ouvre, pour
  // que « Non lus » montre le même chiffre que la boîte (audit du 2 nov., n° 56).
  const extraEff = useMemo(() => effList(unreadExtra), [unreadExtra, applyOv]); // eslint-disable-line react-hooks/exhaustive-deps
  // « Envoyé par » (demande de Gianni du 25/11) : qui de l'équipe a envoyé chaque mail, lu
  // dans le journal des envois (src/lib/sentBy.ts). Rien tant que le SQL n'est pas lancé.
  const [sendLog, setSendLog] = useState<SendLogRow[]>([]);
  const [teamNameMap, setTeamNameMap] = useState<Map<string, string>>(() => new Map());
  const [sentByFilter, setSentByFilter] = useState("all");
  useEffect(() => {
    let alive = true;
    void teamNames()
      .then((m) => {
        if (alive) setTeamNameMap(m);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const openThreadId = thread?.threadId ?? "";
  const logKey = useMemo(() => {
    const ids = boxAll.filter((t) => folder === "sent" || t.direction === "out").map((t) => t.threadId);
    if (openThreadId) ids.push(openThreadId);
    return [...new Set(ids)].sort().join(",");
  }, [boxAll, folder, openThreadId]);
  const sentCount = threadMsgs?.filter((m) => m.direction === "out").length ?? 0;
  useEffect(() => {
    if (!logKey) {
      setSendLog([]);
      return;
    }
    let alive = true;
    void loadSendLog(logKey.split(",")).then((rows) => {
      if (alive) setSendLog(rows);
    });
    return () => {
      alive = false;
    };
  }, [logKey, sentCount]);
  const sentAuthors = useMemo(() => {
    if (folder !== "sent") return [];
    const s = new Set<string>();
    for (const t of boxAll) for (const n of auteursDuFil(t.threadId, sendLog, teamNameMap)) s.add(n);
    return [...s].sort((a, b) => a.localeCompare(b, "fr"));
  }, [folder, boxAll, sendLog, teamNameMap]);
  const sentByEff = folder === "sent" && sentAuthors.includes(sentByFilter) ? sentByFilter : "all";
  const boxThreads = useMemo(() => {
    if (sentByEff !== "all") return boxAll.filter((t) => auteursDuFil(t.threadId, sendLog, teamNameMap).includes(sentByEff) || keyOf(t) === openKey);
    if (!(unreadOnly && folder === "inbox")) {
      if (todoOnly && folder === "inbox") return boxAll.filter((t) => needsReply(t, ignored) || keyOf(t) === openKey);
      return boxAll;
    }
    const here = boxAll.filter((t) => t.unread || unreadOnly.has(keyOf(t)));
    const seen = new Set(here.map(keyOf));
    const more = extraEff.filter((t) => !seen.has(keyOf(t)) && (box === "all" || t.box === box) && (!creatorKey || rowCreators(t).includes(creatorKey)));
    return [...here, ...more];
  }, [boxAll, unreadOnly, todoOnly, openKey, folder, extraEff, box, creatorKey, rowCreators, ignored, sentByEff, sendLog, teamNameMap]);
  const todoCount = useMemo(() => boxAll.filter((t) => needsReply(t, ignored)).length, [boxAll, ignored]);
  const unreadLoaded = useMemo(() => boxAll.filter((t) => t.unread).length, [boxAll]);
  // Même chiffre que la pastille de la boîte (compte du serveur), sauf filtre par créateur.
  const unreadHere = creatorKey ? unreadLoaded : Math.max(unreadLoaded, unreadShown);
  const toggleUnread = () => {
    if (unreadOnly) return setUnreadOnly(null);
    setTodoOnly(false);
    setUnreadOnly(new Set(boxAll.filter((t) => t.unread).map(keyOf)));
    if (unreadHere > unreadLoaded) {
      void invokeJson<ListRes>("gmail-history", { inbox: true, box: "all", folder: "inbox", q: "is:unread" }).then((res) => {
        // Bruts : l'état affiché (lu, supprimé…) leur est appliqué à chaque rendu.
        if (res.ok) setUnreadExtra((res.threads ?? []).filter((t) => t.unread));
      });
    }
  };
  const inboxQ = inboxQuery.trim().toLowerCase();
  // Mails en série (notifications d'affilée du même expéditeur, même jour) : une ligne, le reste replié.
  const [openRuns, setOpenRuns] = useState<Set<string>>(() => new Set());
  const runs = useMemo(
    () => mailRuns(boxThreads, (t) => (folder === "inbox" && t.direction !== "out" && t.kind ? `${(t.email || t.name).toLowerCase()}|${dayGroup(t.ts)}` : null)),
    [boxThreads, folder],
  );
  const localMatches = useMemo(
    () => (inboxQ ? boxThreads.filter((t) => `${t.name} ${t.email} ${t.subject} ${decodeEntities(t.snippet)}`.toLowerCase().includes(inboxQ)) : boxThreads),
    [boxThreads, inboxQ],
  );
  const searchLive = !!search && search.q === inboxQuery.trim() && search.folder === folder;
  const remote = useMemo(() => {
    if (!searchLive || !search) return [];
    const local = new Set(localMatches.map(keyOf));
    return effList(search.threads).filter((t) => (box === "all" || t.box === box) && (!creatorKey || rowCreators(t).includes(creatorKey)) && !local.has(keyOf(t)));
  }, [searchLive, search, localMatches, box, applyOv, creatorKey, rowCreators]); // eslint-disable-line react-hooks/exhaustive-deps

  // « 3 sur 12 » ‹ › : les fils de la liste d'où le mail a été ouvert.
  const navList = useMemo<OpenRef[]>(() => {
    if (mode === "contacts" && selected) {
      const seen = new Set<string>();
      const out: OpenRef[] = [];
      for (const m of history ?? []) {
        const b = m.box ?? "partnerships";
        if (!m.threadId || seen.has(tkey(b, m.threadId))) continue;
        seen.add(tkey(b, m.threadId));
        out.push({ threadId: m.threadId, subject: m.subject, box: b, contact: selected.email });
      }
      return out;
    }
    return [...localMatches, ...remote].map((t) => ({ threadId: t.threadId, subject: t.subject, box: t.box, contact: t.email, name: t.name }));
  }, [mode, selected, history, localMatches, remote]);
  const navIdx = thread ? navList.findIndex((n) => keyOf(n) === keyOf(thread)) : -1;

  // Fil suivant préchargé quand le navigateur est libre.
  useEffect(() => {
    if (!thread || !threadMsgs || navIdx < 0) return;
    const next = navList[navIdx + 1];
    if (!next) return;
    const key = keyOf(next);
    const c = threadCache.get(key);
    if ((c && Date.now() - c.at < THREAD_TTL) || prefetching.has(key)) return;
    const run = () => {
      prefetching.add(key);
      void invokeJson<ThreadRes>("gmail-thread", { threadId: next.threadId, contact: (next.contact ?? "").toLowerCase(), box: next.box }).then((r) => {
        prefetching.delete(key);
        if (r.ok) threadCache.set(key, { at: Date.now(), msgs: shownMsgs(r) });
      });
    };
    // requestIdleCallback absent sur Safari : petit délai à la place.
    const w = window as Window & { requestIdleCallback?: Window["requestIdleCallback"] };
    if (w.requestIdleCallback) {
      const h = w.requestIdleCallback(run, { timeout: 3000 });
      return () => window.cancelIdleCallback(h);
    }
    const h = window.setTimeout(run, 1200);
    return () => window.clearTimeout(h);
  }, [thread, threadMsgs, navIdx, navList]);

  // ── Archiver / corbeille (optimiste, annulable 10 s) ─────────────────────
  const [undo, setUndo] = useState<UndoState | null>(null);
  useEffect(() => {
    if (!undo) return;
    const t = window.setTimeout(() => setUndo((u) => (u === undo ? null : u)), 10_000);
    return () => window.clearTimeout(t);
  }, [undo]);
  // Le fil retiré est ouvert : on passe au suivant (ou au précédent, sinon on ferme).
  const leave = (t: Target) => {
    const cur = threadRef.current;
    if (!cur || keyOf(cur) !== keyOf(t)) return;
    const i = navList.findIndex((n) => keyOf(n) === keyOf(t));
    const next = i >= 0 ? navList[i + 1] ?? navList[i - 1] : null;
    if (next) openThread(next);
    else closeThread();
  };
  const removeRows = (key: string) => patchThreads((x) => (keyOf(x) === key ? null : x));
  const archive = (t: Target) => {
    haptic("retrait");
    const key = keyOf(t);
    const row = allKnown().find((x) => keyOf(x) === key) ?? null;
    leave(t);
    const c = begin(t, { hidden: "archive" });
    const at = c.at;
    const done = callAction(t, "archive").then((r) => {
      if (r === "ok") {
        removeRows(key);
        threadCache.delete(key);
        settle(c);
        return true;
      }
      rollback(c);
      setUndo((u) => (u?.at === at ? null : u));
      toast(r === "old" ? `Archiver : ${OLD_SERVER_TEXT.charAt(0).toLowerCase()}${OLD_SERVER_TEXT.slice(1)}` : `Pas archivé : le mail est revenu dans la liste. ${actionErrText(r)}`);
      return false;
    });
    setUndo({ kind: "archive", t, row, folder, done, at, change: c });
  };
  // Supprimer = corbeille Gmail, TOUJOURS après la fenêtre de confirmation (boutons, glissé,
  // menu ⋯ et raccourci # / Suppr passent tous par `askTrash`).
  const [trashAsk, setTrashAsk] = useState<Target | null>(null);
  const trashAskRef = useRef<Target | null>(null);
  trashAskRef.current = trashAsk;
  const askTrash = (t: Target) => setTrashAsk(t);
  const trash = (t: Target) => {
    haptic("retrait");
    const key = keyOf(t);
    const row = allKnown().find((x) => keyOf(x) === key) ?? null;
    leave(t);
    const c = begin(t, { hidden: "trash" });
    const at = c.at;
    // Corbeille Gmail de la boîte du fil (récupérable 30 jours), jamais de suppression définitive.
    const done = invokeJson<{ ok?: boolean; error?: string }>("gmail-trash", { threadId: t.threadId, box: t.box }).then((res) => {
      if (res.ok) {
        removeRows(key);
        threadCache.delete(key);
        setHistory((l) => l?.filter((x) => x.threadId !== t.threadId) ?? l);
        settle(c);
        return true;
      }
      // Refus de Gmail : le mail revient dans la liste, avec la raison.
      rollback(c);
      setUndo((u) => (u?.at === at ? null : u));
      toast(trashErrorText(res.error, t.box));
      return false;
    });
    setUndo({ kind: "trash", t, row, folder, done, at, change: c });
  };
  /** « Pas à traiter » : l'expéditeur sort de « À traiter » (ses mails restent dans la boîte). */
  const notTodo = (t: InboxThread) => {
    const email = ignoreSender(t.email);
    if (!email) return;
    setUndo({ kind: "ignore", email, at: Date.now() });
  };
  const undoLast = async () => {
    const u = undo;
    if (!u) return;
    setUndo(null);
    if (u.kind === "ignore") {
      unignoreSender(u.email);
      toast("Remis dans « À traiter » ✓");
      return;
    }
    if (!(await u.done)) return;
    let ok = false;
    let err: string | undefined;
    if (u.kind === "trash") {
      const res = await invokeJson<{ ok?: boolean; error?: string }>("gmail-trash", { threadId: u.t.threadId, box: u.t.box, undo: true });
      ok = !!res.ok;
      err = res.error;
    } else {
      const r = await callAction(u.t, "unarchive");
      ok = r === "ok";
      err = r === "old" ? undefined : r;
    }
    if (!ok) return toast(u.kind === "trash" ? trashErrorText(err, u.t.box) : actionErrText(err));
    // Le fil revient tout de suite dans la liste d'où il venait (et dans le compte des non lus).
    const key = keyOf(u.t);
    setUnreadAdjs((m) => revertAdj(m, u.change.adjId, `${u.change.adjId}:annule`, u.change.adj, Date.now()));
    setOverrides((m) => {
      if (!m.has(key)) return m;
      const n = new Map(m);
      n.delete(key);
      return n;
    });
    if (u.row) {
      const row = { ...u.row, archived: false };
      setLists((p) => {
        const l = p[u.folder];
        if (!l || l.threads.some((x) => keyOf(x) === key)) return p;
        return { ...p, [u.folder]: { ...l, threads: [...l.threads, row].sort((a, b) => b.ts - a.ts) } };
      });
    }
    toast(u.kind === "trash" ? "Mail restauré ✓" : "Mail remis dans la boîte de réception ✓");
    void refreshList(u.folder);
    if (u.kind === "trash" && selected) setHistoryTick((n) => n + 1);
  };

  // ── « Voir plus » (pages suivantes de Gmail) ──────────────────────────
  const cur = lists[folder];
  const canMore = !inboxQ && hasTokens(cur?.next, box);
  const loadMore = async () => {
    const l = lists[folder];
    if (!l?.next || moreBusy) return;
    const f = folder;
    const boxes: MailBox[] = box === "all" ? (["partnerships", "talent"] as MailBox[]).filter((b) => l.next?.[b]) : [box];
    const tokens: PageTokens = {};
    for (const b of boxes) if (l.next[b]) tokens[b] = l.next[b];
    if (!Object.keys(tokens).length) return;
    setMoreBusy(true);
    const res = await invokeJson<ListRes>("gmail-history", { inbox: true, box: boxes.length > 1 ? "all" : boxes[0], folder: f, pageTokens: tokens });
    setMoreBusy(false);
    if (!res.ok) return toast(loadErrText(res.error, "Impossible de charger la suite, réessaie"));
    setLists((p) => {
      const pl = p[f];
      if (!pl) return p;
      const seen = new Set(pl.threads.map(keyOf));
      const add = (res.threads ?? []).filter((t) => !seen.has(keyOf(t)));
      const next: PageTokens = { ...pl.next };
      for (const b of Object.keys(tokens) as MailBox[]) {
        const tok = res.nextPageTokens?.[b];
        if (tok) next[b] = tok;
        else delete next[b];
      }
      return { ...p, [f]: { ...pl, threads: [...pl.threads, ...add].sort((a, b) => b.ts - a.ts), next, pages: pl.pages + 1 } };
    });
  };

  // ── Coup d'œil toutes les 60 s (page visible) + au retour sur la fenêtre ─
  const folderRef = useRef(folder);
  folderRef.current = folder;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  useEffect(() => {
    let alive = true;
    let lastCheck = 0;
    const visible = () => document.visibilityState === "visible" && !!rootRef.current?.getClientRects().length;
    const fullIfStale = (ms: number) => {
      const f = folderRef.current;
      if (Date.now() - lastLoad.current[f] >= ms) void refreshList(f);
    };
    const check = async () => {
      if (!alive || !visible()) return;
      lastCheck = Date.now();
      // Ancienne version (coup d'œil inconnu) : liste complète toutes les 2 min.
      if (peekOff) return fullIfStale(110_000);
      const peekStarted = Date.now();
      const res = await invokeJson<PeekRes>("gmail-history", { peek: true, box: "all" });
      if (!alive) return;
      if (!res.ok || !res.boxes) {
        if (res.error === "contact_invalide" || (res.ok && !res.boxes)) {
          peekOff = true;
          fullIfStale(110_000);
        }
        return; // coupure réseau : on réessaiera au prochain tour
      }
      setServerUnread(Object.fromEntries(Object.entries(res.boxes).map(([b, v]) => [b, Number(v?.unread) || 0])));
      // Les clics confirmés avant ce coup d'œil y sont déjà comptés : leurs écarts disparaissent.
      setUnreadAdjs((m) => settleAdjs(m, peekStarted));
      const sig = Object.entries(res.boxes).map(([b, v]) => `${b}:${v?.historyId ?? ""}`).sort().join("|");
      if (peekSig && sig !== peekSig) {
        void refreshList(folderRef.current);
        if (modeRef.current === "drafts") void refreshDrafts(); // un brouillon créé (Claude, Gmail) change aussi l'historique
      }
      peekSig = sig;
    };
    const first = window.setTimeout(() => void check(), 4000);
    // Au repos (fenêtre derrière une autre, pas de geste depuis 2 min) : pas de sondage ;
    // le retour sur la fenêtre relance un coup d'œil (onFocus).
    const iv = window.setInterval(() => { if (appInUse()) void check(); }, 60_000);
    const onFocus = () => {
      if (!visible()) return;
      if (peekOff) fullIfStale(30_000);
      else if (Date.now() - lastCheck > 15_000) void check();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      alive = false;
      window.clearTimeout(first);
      window.clearInterval(iv);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [refreshList, refreshDrafts]);

  // ── Dossiers ─────────────────────────────────────────────────────────────
  const setMode = (m: Mode) => {
    setModeState(m);
    writePref("ttp:mails-mode", m);
  };
  const goMode = (m: Mode) => {
    if (m !== mode) closeThread();
    setCreatorFilter(null); // un dossier (Réception, Envoyés…) montre tous ses mails
    setMode(m);
    if (m !== "contacts") setSelected(null);
    if (m === "creators" && mode === "creators") setCreatorView(null);
  };
  const openCreator = (name: string, threadId?: string) => {
    setCreatorView({ name, threadId });
    setMode("creators");
  };
  useIntent("mail:new", () => openNewMail());
  // Avis ou remarque d'un créateur sur un mail : sa boîte, ouverte sur cet échange.
  useIntent("mail:createur", (thread) => {
    if (!thread) return;
    void creatorOfThread(thread).then((nom) => (nom ? openCreator(nom, thread) : setMode("creators")));
  });
  // Notification d'un nouveau mail (src/lib/deepLink.ts) : ouvre la Réception sur ce
  // fil, même avant que la liste soit chargée (l'objet arrive avec le fil).
  useIntent("mail:open", (data) => {
    let want: { thread?: unknown; box?: unknown } = {};
    try {
      want = JSON.parse(data ?? "{}") as typeof want;
    } catch {
      return;
    }
    if (mode !== "inbox") goMode("inbox");
    const threadId = typeof want.thread === "string" ? want.thread : "";
    if (!threadId) return;
    const box: MailBox = want.box === "talent" ? "talent" : "partnerships";
    const known = [...(lists.inbox?.threads ?? []), ...(lists.sent?.threads ?? [])].find((t) => t.threadId === threadId && t.box === box);
    openThread({ threadId, box, subject: known?.subject ?? "", contact: known?.email ?? "", name: known?.name ?? "" });
  });
  // Dossier de couleur d'un créateur : filtre la liste (reçus ou envoyés) ; second clic, tout revient.
  const pickCreator = (name: string) => {
    const on = !!creatorFilter && sameName(creatorFilter, name);
    if (mode !== "inbox" && mode !== "sent") {
      closeThread();
      setSelected(null);
      setMode("inbox");
    }
    setCreatorFilter(on ? null : name);
  };
  // « Ouvrir la collab » : page Collabs, filtrée sur la marque (recherche de l'app).
  const { setQuery: setAppQuery } = useSearch();
  const openCollab = (c: CollabLite) => {
    setAppQuery(c.brand);
    window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "collabs" }));
  };

  // ── Réponse ──────────────────────────────────────────────────────────────
  const firstName = (n: string) => titleCase(n).split(" ")[0] || titleCase(n);
  // Réactions emoji : pastilles sous le message visé, retirées du fil (comme Gmail).
  const split = useMemo(() => splitReactions(threadMsgs ?? []), [threadMsgs]);
  // Réactions envoyées depuis cet écran, en attendant que Gmail les renvoie dans le fil.
  const [myReacts, setMyReacts] = useState<Map<string, string[]>>(() => new Map());
  const threadKey = thread ? keyOf(thread) : "";
  useEffect(() => setMyReacts(new Map()), [threadKey]);
  const pillsOf = (id: string): ReactionPill[] => {
    const list = (split.pills.get(id) ?? []).map((p) => ({ ...p }));
    for (const e of myReacts.get(id) ?? []) {
      const same = list.find((p) => p.emoji === e);
      if (same?.mine) continue;
      if (same) {
        same.mine = true;
        same.count += 1;
      } else list.push({ emoji: e, who: "Toi", mine: true, count: 1 });
    }
    return list;
  };
  const sendReaction = (msgId: string, emoji: string) => {
    const t = thread;
    const m = (threadMsgs ?? []).find((x) => x.id === msgId);
    if (!t || !m) return;
    const { to, cc } = reactionRecipients(m, AGENCY_DOMAIN.slice(1));
    const mark = (on: boolean) =>
      setMyReacts((prev) => {
        const next = new Map(prev);
        const cur = (next.get(msgId) ?? []).filter((e) => e !== emoji);
        next.set(msgId, on ? [...cur, emoji] : cur);
        return next;
      });
    mark(true);
    scheduleSend(`Réaction ${emoji}`, 5, async () => {
      const name = await myDisplayName().catch(() => "");
      const res = await sendGmail({
        to, cc, subject: t.subject, html: "", threadId: t.threadId, source: "manual", box: t.box,
        inReplyTo: m.messageIdHeader, references: [m.references?.trim(), m.messageIdHeader?.trim()].filter(Boolean).join(" ").slice(-1900) || undefined,
        reaction: { emoji, name: name || "TTP Creators" },
      });
      if (!res.ok || res.reaction !== emoji) {
        mark(false);
        toast(reactionErrorText(res.ok ? "ancienne_version" : res.error));
        return;
      }
      threadCache.delete(keyOf(t));
    }, { onCancel: () => mark(false) });
  };
  // Fil → format du lecteur partagé (messages envoyés = agence).
  const readerMsgs: MailMessage[] = useMemo(
    () =>
      split.shown.map((m) => ({
        id: m.id,
        from: displayName(m.from),
        fromEmail: addrOf(m.from),
        fromAgency: m.direction === "out",
        to: m.to ?? "",
        cc: m.cc ?? "",
        bcc: m.bcc ?? "",
        boite: thread ? `${thread.box}${AGENCY_DOMAIN}` : undefined,
        // Notre boîte n'est ni dans À ni dans Cc (et ce n'est pas une liste) : reçu en copie cachée, comme Gmail le dit.
        enCopieCachee: m.direction === "in" && !m.list && !!m.to && !addrsOf(`${m.to} ${m.cc ?? ""}`).some((a) => a.toLowerCase().endsWith(AGENCY_DOMAIN)),
        ts: m.ts || new Date(m.date).getTime(),
        html: m.html,
        text: m.html ? "" : m.text,
        attachments: m.attachments ?? [],
        sentBy: m.direction === "out" && thread
          ? auteurDuMessage({ id: m.id, threadId: thread.threadId, ts: m.ts || new Date(m.date).getTime() }, sendLog, teamNameMap) || undefined
          : undefined,
      })),
    [split, thread, sendLog, teamNameMap],
  );
  const plan = useMemo(() => replyPlan(split.shown, thread?.contact ?? "", AGENCY_DOMAIN), [split, thread]);
  const replyName = thread
    ? plan.to === thread.contact
      ? titleCase(prettyName(selected?.person || thread.name || displayName(thread.contact))) || plan.to
      : plan.to
    : "";
  // Échange de talent@ qui concerne un créateur relié (son alias y apparaît) :
  // lien direct vers son suivi (statut, remarques).
  const threadCreator = useMemo(() => {
    if (!thread || thread.box !== "talent" || !linked.length) return null;
    const addrs = new Set((threadMsgs ?? []).flatMap((m) => addrsOf(`${m.from} ${m.to ?? ""} ${m.cc ?? ""}`)));
    for (const a of allKnown().find((t) => keyOf(t) === keyOf(thread))?.to ?? []) addrs.add(a.toLowerCase());
    return linked.find((l) => l.addresses.some((a) => addrs.has(a))) ?? null;
  }, [thread, threadMsgs, linked, lists, search]); // eslint-disable-line react-hooks/exhaustive-deps

  // Collab(s) active(s) liée(s) au fil ouvert : adresses de tous ses messages, alias, objet.
  const threadCollabs = useMemo(() => {
    if (!thread) return [];
    const row = allKnown().find((t) => keyOf(t) === keyOf(thread));
    const addrs = new Set(
      [thread.contact, ...(row?.to ?? []), ...(threadMsgs ?? []).flatMap((m) => addrsOf(`${m.from} ${m.to ?? ""} ${m.cc ?? ""}`))]
        .filter(Boolean)
        .map((a) => a.toLowerCase()),
    );
    const cm = thread.box === "talent" ? cmRows.get(thread.threadId) : undefined;
    const creator = [...addrs].map((a) => aliasOwner.get(a)).find(Boolean) ?? cm?.creator ?? null;
    const names = (threadMsgs ?? []).filter((m) => m.direction === "in").map((m) => displayName(m.from)).join(" ");
    return matchCollabs({ emails: [...addrs], creator, text: `${thread.subject} ${thread.name} ${names}`, brands: [cm?.brand] }, brandIndex, collabs);
  }, [thread, threadMsgs, aliasOwner, cmRows, brandIndex, collabs, lists, search]); // eslint-disable-line react-hooks/exhaustive-deps

  const focusReply = (m: "reply" | "all" = "reply") => {
    const last = readerMsgs[readerMsgs.length - 1];
    if (last) setExpanded((s) => new Set([...s, last.id]));
    setReplyFocus({ key: Date.now(), mode: m });
  };
  /**
   * « Copier le fil » : toute la discussion (qui, quand, à qui, chaque message sans les
   * citations répétées) + la demande d'un bon suivi, prête à coller dans Claude.
   */
  const copyThread = async () => {
    if (!thread || !readerMsgs.length) return;
    const transcript = threadTranscript(thread.subject, thread.box, readerMsgs);
    const prompt = contextPrompt({ transcript, threadId: thread.threadId, box: thread.box, consigne: "fais un bon suivi de cet échange : réponds à ce qui attend une réponse et propose la prochaine étape" });
    try {
      await navigator.clipboard.writeText(prompt);
      toast(`Fil copié (${readerMsgs.length} message${readerMsgs.length > 1 ? "s" : ""}) : colle-le dans Claude (Cmd+V)`);
    } catch {
      toast("Copie impossible sur cet appareil");
    }
  };

  const forwardLast = () => {
    if (!thread || !readerMsgs.length) return;
    setForward({ msg: readerMsgs[readerMsgs.length - 1], subject: thread.subject, box: thread.box });
  };

  // Répondre : envoie via Gmail dans le MÊME fil (threadId), depuis la boîte du fil.
  // Appelé à l'envoi réel (après le délai d'annulation de ReplyBox).
  const sendReply = async ({ cc, bcc, html, attachments, draftKey, from }: { cc: string[]; bcc: string[]; html: string; attachments: OutAttachment[]; draftKey?: string; from?: string }): Promise<boolean> => {
    if (!thread) return false;
    const t = thread;
    const p = plan;
    if (!p.to) {
      toast("Destinataire introuvable pour ce fil, utilise « Transférer ».");
      return false;
    }
    const subject = t.subject.replace(/^\s*re\s*:\s*/i, "");
    // Réponse reprise d'un brouillon Gmail : il sera retiré de Gmail une fois la réponse partie.
    const gd = draftKey ? readDraftRaw<ReplyDraft>(draftKey)?.gdraft : undefined;
    const res = await sendGmail(
      {
        to: p.to, cc, subject: `Re: ${subject}`, html, threadId: t.threadId, source: "manual", box: t.box, bcc, attachments,
        ...(from ? { from } : {}),
        ...(p.inReplyTo ? { inReplyTo: p.inReplyTo } : {}),
        ...(p.references ? { references: p.references } : {}),
      },
      { label: `Réponse à ${p.to}`, draftKey },
    );
    if (!res.ok) {
      toast(sendFailText(res.error, res.detail));
      return false;
    }
    if (gd) {
      void finishGmailDraft({ draftId: gd.id, box: gd.box }).then((ok) =>
        toast(ok ? "Réponse envoyée ✓" : "Réponse envoyée ✓ Pense à retirer le brouillon."),
      );
    } else toast("Réponse envoyée ✓");
    const key = keyOf(t);
    threadCache.delete(key);
    // Le fil passe « Répondu » tout de suite (Gmail met quelques secondes à l'indexer), puis
    // les listes (reçus ET envoyés) sont relues à 0, 5 et 15 s pour se caler sur Gmail.
    const at = Date.now();
    const snippet = htmlToSnippet(html);
    setOverrides((m) => new Map(m).set(key, { ...(m.get(key) ?? {}), unread: false, reply: { ts: at, snippet }, at, done: at }));
    invalidateMailUnread();
    for (const ms of [0, 5_000, 15_000]) {
      window.setTimeout(() => {
        void refreshList("inbox");
        if (lists.sent || folderRef.current === "sent") void refreshList("sent");
      }, ms);
    }
    // Recharge le fil pour afficher la réponse, seulement s'il est encore ouvert.
    const fresh = await invokeJson<ThreadRes>("gmail-thread", { threadId: t.threadId, contact: t.contact, box: t.box });
    if (fresh.ok) {
      const msgs = shownMsgs(fresh);
      threadCache.set(key, { at: Date.now(), msgs });
      const now = threadRef.current;
      if (now && keyOf(now) === key) {
        threadReq.current++;
        setThreadMsgs(msgs);
        if (msgs.length) setExpanded((e) => new Set([...e, msgs[msgs.length - 1].id]));
      }
    }
    return true;
  };

  // Pièce jointe d'un fil agence : lue côté serveur dans la boîte du fil.
  const downloadAgencyAttachment = async (a: MailAttachment) => {
    if (!thread) return;
    const r = await invokeJson<{ ok?: boolean; data?: string; error?: string }>("gmail-thread", {
      action: "attachment", messageId: a.messageId, attachmentId: a.attachmentId, box: thread.box,
    }, FILE_TIMEOUT);
    if (!r.ok || !r.data) return toast(r.error === "piece_trop_lourde" ? "Pièce jointe trop lourde (20 Mo max)." : r.error === "reseau" ? "Téléchargement interrompu, réessaie" : "Téléchargement impossible");
    saveBase64(r.data, a.filename);
  };

  /** La pièce en fichier, pour l'enregistrer ou la signer dans l'app. */
  const lirePieceAgence = async (a: MailAttachment): Promise<File> => {
    const r = await invokeJson<{ ok?: boolean; data?: string; mimeType?: string; error?: string }>("gmail-thread", {
      action: "attachment", messageId: a.messageId, attachmentId: a.attachmentId, box: thread?.box,
    }, FILE_TIMEOUT);
    if (!r.ok || !r.data) throw new Error(r.error ?? "vide");
    return base64EnFichier(r.data, a.filename, a.mimeType || r.mimeType || "application/octet-stream");
  };

  // ── Brouillons : ouvrir, envoyer, supprimer ─────────────────────────────
  const [replyNonce, setReplyNonce] = useState(0); // remonte la zone de réponse (brouillon repris)
  const pendingReplyFocus = useRef<string | null>(null);
  const [delAsk, setDelAsk] = useState<DraftItem | null>(null);
  const gkey = (r: { box: MailBox; draftId: string }) => `${r.box}:${r.draftId}`;
  const hideDraft = (r: { box: MailBox; draftId: string }, gone: boolean) =>
    setGoneDrafts((s) => {
      if (s.has(gkey(r)) === gone) return s;
      const n = new Set(s);
      if (gone) n.add(gkey(r));
      else n.delete(gkey(r));
      return n;
    });
  /** Mail parti depuis l'app : le brouillon Gmail repris est supprimé (vrai si Gmail confirme). */
  const finishGmailDraft = async (r: { box: MailBox; draftId: string }): Promise<boolean> => {
    hideDraft(r, true);
    const del = await deleteGmailDraft({ id: r.draftId, box: r.box });
    if (!del.ok) hideDraft(r, false);
    window.setTimeout(() => void refreshDrafts(), 2_000);
    return del.ok;
  };
  /** Prépare la zone de réponse du fil avec le brouillon Gmail (sans écraser une réponse commencée ici). */
  const resumeReplyDraft = (r: GmailDraftRow, subject: string) => {
    const key = replyDraftKey(r.box, r.threadId);
    const had = !!readDraft<ReplyDraft>(key)?.text?.trim();
    const res = seedReplyDraft(key, r, { subject, toLabel: prettyName(r.name) || r.email });
    if (res === "kept") {
      toast(had ? "Tu avais déjà commencé une réponse. Elle est gardée." : "Brouillon Gmail vide : rien à reprendre.");
    }
    setReplyNonce((n) => n + 1);
    pendingReplyFocus.current = tkey(r.box, r.threadId);
  };
  const openGmailDraft = (r: GmailDraftRow) => {
    if (isReplyDraft(r)) {
      // Réponse dans un fil : le fil s'ouvre, la zone de réponse reprend le brouillon (fil gardé groupé).
      const known = allKnown().find((t) => t.box === r.box && t.threadId === r.threadId);
      const subject = known?.subject || r.subject;
      resumeReplyDraft(r, subject);
      openThread({ threadId: r.threadId, subject, box: r.box, contact: known?.email ?? r.email, name: known?.name ?? r.name });
      return;
    }
    setNewMailDraft(r);
    setNewMailOpen(true);
    setNewMailKey((n) => n + 1);
  };
  // Fil ouvert depuis un brouillon : la zone de réponse prend le focus une fois le fil chargé.
  useEffect(() => {
    if (!thread || !threadMsgs?.length || pendingReplyFocus.current !== keyOf(thread)) return;
    pendingReplyFocus.current = null;
    focusReply("reply");
  }, [thread, threadMsgs]); // eslint-disable-line react-hooks/exhaustive-deps
  const deleteDraftItem = async (it: DraftItem) => {
    if (it.kind !== "gmail") {
      writeDraft(it.key, null);
      if (it.kind === "reply") setReplyNonce((n) => n + 1);
      return toast("Brouillon supprimé de cet appareil ✓");
    }
    const r = it.row;
    hideDraft(r, true);
    const del = await deleteGmailDraft({ id: r.draftId, box: r.box });
    if (!del.ok) {
      hideDraft(r, false);
      return toast(draftDeleteErrText(del.error));
    }
    // Copies locales liées à ce brouillon : retirées aussi.
    writeDraft(gmailDraftLocalKey(r), null);
    if (isReplyDraft(r)) {
      const k = replyDraftKey(r.box, r.threadId);
      if (readDraftRaw<ReplyDraft>(k)?.gdraft?.id === r.draftId) {
        writeDraft(k, null);
        setReplyNonce((n) => n + 1);
      }
    }
    toast("Brouillon supprimé ✓");
    window.setTimeout(() => void refreshDrafts(), 1_500);
  };
  // Chargement : en ouvrant le dossier, et une fois en fond (compteur du dossier).
  useEffect(() => {
    if (mode === "drafts") void refreshDrafts();
  }, [mode, refreshDrafts]);
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (document.visibilityState !== "visible" || !rootRef.current?.getClientRects().length) return;
      if (Date.now() - draftsAt.current > 30_000) void refreshDrafts();
    }, 5_000);
    return () => window.clearTimeout(t);
  }, [refreshDrafts]);

  // Brouillons affichés : Gmail d'abord, puis ceux gardés sur cet appareil (filtre de boîte).
  const gmailDraftsShown = useMemo(() => gmailDraftRows.filter((r) => box === "all" || r.box === box), [gmailDraftRows, box]);
  const deviceDrafts = useMemo<DraftItem[]>(() => {
    const listed = new Set(gmailDraftRows.map(gkey));
    const out: DraftItem[] = [];
    for (const k of draftSet) {
      if (k === "new") {
        const d = readDraft<{ to?: string; subject?: string; body?: string; box?: MailBox; at: number }>(k);
        if (!d || (box !== "all" && d.box && d.box !== box)) continue;
        out.push({ kind: "new", key: k, subject: d.subject ?? "", to: d.to ?? "", text: d.body ?? "", at: d.at });
        continue;
      }
      const p = parseReplyDraftKey(k);
      const d = p ? readDraft<ReplyDraft>(k) : null;
      if (!p || !d?.text?.trim() || (box !== "all" && p.box !== box)) continue;
      if (d.gdraft && listed.has(`${d.gdraft.box}:${d.gdraft.id}`)) continue; // déjà dans la liste Gmail
      const known = allKnown().find((t) => t.box === p.box && t.threadId === p.threadId);
      out.push({
        kind: "reply", key: k, box: p.box, threadId: p.threadId,
        subject: d.subject || known?.subject || "",
        to: d.toLabel || (known ? prettyName(known.name) || known.email : ""),
        email: known?.email ?? "", text: d.text, at: d.at, contact: known?.email, name: known?.name,
      });
    }
    return out.sort((a, b) => ("at" in b ? b.at : 0) - ("at" in a ? a.at : 0));
  }, [draftSet, gmailDraftRows, box, mode, lists, search]); // eslint-disable-line react-hooks/exhaustive-deps
  const draftsCount = gmailDraftsShown.length + deviceDrafts.length;

  // ── Raccourcis clavier ───────────────────────────────────────────────────
  const gAt = useRef(0);
  const curTarget = (): Target | null => {
    if (thread) return { threadId: thread.threadId, box: thread.box, subject: thread.subject };
    const n = cursor ? navList.find((x) => keyOf(x) === cursor) : null;
    return n ? { threadId: n.threadId, box: n.box, subject: n.subject } : null;
  };
  const move = (dir: 1 | -1) => {
    if (thread) {
      const n = navIdx >= 0 ? navList[navIdx + dir] : null;
      if (n) openThread(n);
      return;
    }
    if (!navList.length) return;
    const i = cursor ? navList.findIndex((x) => keyOf(x) === cursor) : -1;
    const n = navList[i < 0 ? 0 : Math.min(navList.length - 1, Math.max(0, i + dir))];
    setCursor(keyOf(n));
  };
  useEffect(() => {
    if (!cursor || thread) return;
    listRef.current?.querySelector(`[data-key="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor, thread]);
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    const k = e.key;
    // Confirmation de suppression ouverte : Entrée supprime, Échap annule, rien d'autre.
    if (trashAsk) {
      if (k === "Escape" || k === "Enter") {
        e.preventDefault();
        const t = trashAsk;
        setTrashAsk(null);
        if (k === "Enter") trash(t);
      }
      return;
    }
    // Fenêtre ouverte (nouveau mail, transfert, réglages…) : aucun raccourci.
    const dialog = newMailOpen || !!forward || settingsOpen || composerOpen || !!delAsk || !!document.querySelector('[role="dialog"]:not([data-mails-help]), [aria-modal="true"], [role="alertdialog"]');
    if (dialog) return;
    if (k === "?" || (k === "Escape" && helpOpen)) {
      e.preventDefault();
      setHelpOpen((v) => (k === "Escape" ? false : !v));
      return;
    }
    if (gAt.current && Date.now() - gAt.current < 1500) {
      gAt.current = 0;
      if (k === "i" || k === "s" || k === "d") {
        e.preventDefault();
        goMode(k === "i" ? "inbox" : k === "s" ? "sent" : "drafts");
        return;
      }
    }
    if (k === "g") {
      gAt.current = Date.now();
      return;
    }
    if (k === "c") {
      e.preventDefault();
      openNewMail();
      return;
    }
    if (k === "Escape") {
      if (thread) {
        e.preventDefault();
        closeThread();
      }
      return;
    }
    if (mode === "creators" || boxesOn) return;
    if (k === "/") {
      e.preventDefault();
      (mode === "contacts" ? contactSearchRef : searchRef).current?.focus();
      return;
    }
    if ((mode === "contacts" || mode === "drafts") && !thread) return;
    switch (k) {
      case "j":
      case "k":
        e.preventDefault();
        move(k === "j" ? 1 : -1);
        return;
      case "Enter":
      case "o": {
        if (thread) return;
        const n = (cursor ? navList.find((x) => keyOf(x) === cursor) : null) ?? navList[0];
        if (n) {
          e.preventDefault();
          openThread(n);
        }
        return;
      }
      case "r":
      case "a":
        if (thread && readerMsgs.length) {
          e.preventDefault();
          focusReply(k === "a" ? "all" : "reply");
        }
        return;
      case "f":
        if (thread && readerMsgs.length) {
          e.preventDefault();
          forwardLast();
        }
        return;
      case "c":
        if (thread && readerMsgs.length) {
          e.preventDefault();
          void copyThread();
        }
        return;
      case "e": {
        const t = curTarget();
        if (t) {
          e.preventDefault();
          archive(t);
        }
        return;
      }
      case "#":
      case "Delete": {
        const t = curTarget();
        if (t) {
          e.preventDefault();
          askTrash(t);
        }
        return;
      }
      case "U":
        if (e.shiftKey) {
          const t = curTarget();
          if (t) {
            e.preventDefault();
            void setRead(t, true);
          }
        }
        return;
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || (e.ctrlKey && !e.altKey)) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      // Entrée sur un bouton : son action (sauf confirmation de suppression ouverte : Entrée supprime).
      if (e.key === "Enter" && el?.closest("button, a") && !trashAskRef.current) return;
      if (document.visibilityState !== "visible" || !rootRef.current?.getClientRects().length) return;
      keyHandler.current(e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ── Contacts : filtres ───────────────────────────────────────────────────
  // Tags/niches réellement présents (pour le filtre) — hors « perso » (défaut créateurs).
  const tagList = useMemo(
    () => [...new Set((contacts ?? []).map((c) => (c.tag ?? "").trim()).filter((t) => t && t.toLowerCase() !== "perso"))],
    [contacts],
  );
  const contacted = (c: Contact) => !!c.lastContacted || parseTouches(c.touches).length > 0;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (contacts ?? []).filter((c) => {
      if (tagFilter !== "__all__" && (c.tag ?? "").trim() !== tagFilter) return false;
      // Même règle qu'ailleurs : échangé = dernier mail suivi OU touche manuelle.
      const done = contacted(c);
      if (contactFilter === "contacted" && !done) return false;
      if (contactFilter === "never" && done) return false;
      if (q && !(c.label.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || (c.tag ?? "").toLowerCase().includes(q))) return false;
      return true;
    });
  }, [contacts, query, tagFilter, contactFilter]);

  const readerOpen = !!thread || (mode === "contacts" && !!selected);
  // Refonte : la liste et la lecture sont deux cartes blanches côte à côte (ordinateur) ;
  // sur téléphone, la liste des fils est la carte, l'en-tête (recherche, filtres) reste sur le fond.
  const cardCls = "lg:overflow-hidden lg:rounded-[20px] lg:border lg:border-border lg:bg-surface lg:shadow-card";
  const phoneListCardCls = "iphone:overflow-visible! iphone:rounded-none! iphone:border-0! iphone:bg-transparent! iphone:shadow-none! iphone:backdrop-filter-none! max-lg:overflow-hidden max-lg:rounded-[20px] max-lg:border max-lg:border-border max-lg:bg-surface max-lg:shadow-card";
  const listCls = cn("flex min-h-0 min-w-0 flex-col", cardCls);
  const centerNote = (icon: ReactNode, text: string) => (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-full bg-field text-muted-foreground [&_svg]:h-6 [&_svg]:w-6">{icon}</span>
      <p className="text-pretty text-[15px] font-medium text-foreground">{text}</p>
    </div>
  );
  const boxesText = (boxes: MailBox[]) => boxes.map((b) => BOX_LABEL[b]).join(" et ");

  // ── Barre d'icônes (ordinateur moyen) : dossiers ─────────────────────────
  const creatorOn = (n: string) => !!creatorFilter && sameName(creatorFilter, n) && (mode === "inbox" || mode === "sent");
  // Barre horizontale au-dessus de la liste (Marc, 22/12 : « mets la barre en horizontale, on
  // gagnera de l'espace ») : dossiers à gauche, photos des créateurs, Réglages au bout.
  const railBtn = "relative flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[14px] px-3 text-[13px] transition-colors";
  const rail = (
    <nav aria-label="Dossiers" className="hidden min-w-0 items-center gap-1 lg:col-span-full lg:flex">
      {modes.map((m) => {
        const on = mode === m.id;
        const n = m.id === "inbox" ? unreadShown : m.id === "creators" ? mailTotal : m.id === "drafts" ? draftsCount : 0;
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => goMode(m.id)}
            aria-pressed={on}
            title={m.shortcut ? `${m.label} (${m.shortcut})` : m.label}
            className={cn(railBtn, on ? "bg-surface font-medium text-foreground shadow-card ring-1 ring-border" : "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground")}
          >
            <m.icon className="h-4 w-4" />
            {m.short}
            {!!n && <span className="ml-0.5 rounded-full bg-primary px-1.5 text-[11px] font-medium leading-[18px] tabular-nums text-primary-foreground">{n > 99 ? "99+" : n}</span>}
          </button>
        );
      })}
      {/* Les créateurs (photo ; sans photo, la pastille de couleur avec l'initiale) : filtre de la liste. */}
      {linked.length > 0 && (
        <div className="ml-2 flex min-w-0 items-center gap-1 overflow-x-auto border-l border-border pl-3 [scrollbar-width:none]">
          {linked.map((l) => {
            const on = creatorOn(l.creator);
            const n = creatorUnread.get(l.creator.trim().toLowerCase()) ?? 0;
            return (
              <button
                key={l.creator}
                type="button"
                onClick={() => pickCreator(l.creator)}
                aria-pressed={on}
                aria-label={`Mails de ${titleCase(l.creator)}`}
                title={`Mails de ${titleCase(l.creator)}${n ? ` (${n} non lu${n > 1 ? "s" : ""})` : ""}`}
                className={cn("relative grid h-9 w-9 shrink-0 place-items-center rounded-[14px] transition-colors", on ? "bg-surface shadow-card ring-1 ring-border" : "hover:bg-foreground/[0.05]")}
              >
                {photoOf(l.creator) ? (
                  <CreatorAvatar name={titleCase(l.creator)} photoUrl={photoOf(l.creator)} className="size-7 rounded-full" />
                ) : (
                  <span className={cn("grid size-7 place-items-center rounded-full text-[12px] font-medium text-black/75", creatorTone(l.creator))}>
                    {titleCase(l.creator).charAt(0)}
                  </span>
                )}
                {n > 0 && <span aria-hidden className="absolute right-0.5 top-0.5 size-2 rounded-full bg-primary ring-2 ring-background" />}
              </button>
            );
          })}
        </div>
      )}
      <button
        type="button"
        onClick={() => setSettingsOpen(true)}
        title="Signature et délai d'annulation"
        className={cn(railBtn, "ml-auto text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground")}
      >
        <Settings2 className="h-4 w-4" />
        Réglages
      </button>
    </nav>
  );

  const boxSelect = (
    <label className="relative flex shrink-0 items-center">
      <span className="sr-only">Boîte affichée</span>
      <select
        value={box}
        onChange={(e) => setBox(e.target.value as "all" | MailBox)}
        className="h-8 appearance-none rounded-[14px] bg-field pl-3 pr-7 text-[12px] [field-sizing:content] max-lg:h-11 max-lg:bg-transparent max-lg:text-[13px] max-lg:text-muted-foreground font-medium text-foreground outline-none transition-colors hover:bg-rowhover focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        {BOX_FILTERS.map((b) => (
          <option key={b.id} value={b.id}>
            {b.label}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-faint" />
    </label>
  );

  // ── Même barre, en ligne (téléphone, tablette) ──────────────────────────
  const dossiers = (
    <PhoneDropdown
      label="Dossier"
      value={linked.find((l) => creatorOn(l.creator)) ? `c:${linked.find((l) => creatorOn(l.creator))!.creator}` : mode}
      onChange={(v) => {
        if (v.startsWith("b:")) setBox(v.slice(2) as "all" | MailBox);
        else if (v.startsWith("c:")) pickCreator(v.slice(2));
        else goMode(v as typeof mode);
      }}
      className="shrink-0"
      items={[
        ...modes.map((m) => ({
          value: m.id as string,
          label: m.label,
          court: m.short,
          count: (m.id === "inbox" ? unreadShown : m.id === "creators" ? mailTotal : m.id === "drafts" ? draftsCount : 0) || undefined,
        })),
        ...linked.map((l, i) => ({
          value: `c:${l.creator}`,
          label: `Mails de ${firstName(l.creator)}`,
          count: creatorUnread.get(l.creator.trim().toLowerCase()) || undefined,
          dot: creatorTone(l.creator),
          section: i === 0,
        })),
        // Quelle boîte Gmail : dans la même liste, au lieu d'un second menu à côté.
        ...(mode === "inbox" || mode === "sent" ? BOX_FILTERS.map((b, i) => ({ value: `b:${b.id}`, label: b.id === "all" ? "Toutes les boîtes" : `Boîte ${b.label}`, section: i === 0, coche: b.id === box })) : []),
      ]}
    />
  );
  // Boîte de réception et envoyés : le dossier est sur la rangée des filtres, sous la recherche.
  const mobileNav = mode !== "inbox" && mode !== "sent" && (
    <div className={cn("flex items-center gap-1 pb-1 lg:hidden", readerOpen && "max-lg:hidden")}>{dossiers}</div>
  );

  // ── Liste : boîte de réception / envoyés ────────────────────────────────
  const busyNow = listBusy[folder];
  const errNow = listErr[folder];
  const metaText = inboxQ
    ? `${localMatches.length} dans la liste${searchLive && search && !search.off && !search.busy ? ` · ${remote.length} de plus dans Gmail` : ""}`
    : `${boxThreads.length} plus récente${boxThreads.length > 1 ? "s" : ""}`;
  const partialText = cur?.partial
    ? cur.failedBoxes.length
      ? `${boxesText(cur.failedBoxes)} ${cur.failedBoxes.length > 1 ? "ne répondent" : "ne répond"} pas : ses mails peuvent dater.`
      : cur.v2
        ? "Certains mails n'ont pas pu être lus : la liste peut être incomplète."
        : "Une des deux boîtes n'a pas répondu : la liste peut être incomplète."
    : null;
  const rowFor = (t: InboxThread) => {
    const key = keyOf(t);
    const on = !!thread && keyOf(thread) === key;
    const owner = t.box === "talent" ? (t.to ?? []).map((a) => aliasOwner.get(a.toLowerCase())).find(Boolean) ?? null : null;
    const target: Target = { threadId: t.threadId, box: t.box, subject: t.subject };
    return (
      <ThreadRow
        key={key}
        t={t}
        folder={folder}
        on={on}
        cursor={cursor === key}
        showBox={box === "all"}
        draft={draftSet.has(replyDraftKey(t.box, t.threadId)) || gmailReplyDrafts.has(key)}
        creator={owner}
        creatorPhoto={owner ? photoOf(owner) : null}
        tags={tagsOf(t)}
        sentBy={folder === "sent" || t.direction === "out" ? auteurDuMessage({ id: "", threadId: t.threadId, ts: t.ts }, sendLog, teamNameMap) : ""}
        onOpen={() => openThread({ threadId: t.threadId, subject: t.subject, box: t.box, contact: t.email, name: t.name })}
        onArchive={() => archive(target)}
        // Balayé au doigt : rien à confirmer, « Annuler » reste 10 s (règle des gestes, CLAUDE.md).
        onTrash={() => (phone ? trash(target) : askTrash(target))}
        onToggleRead={() => void setRead(target, !t.unread)}
        onNotTodo={folder === "inbox" && needsReply(t, ignored) ? () => notTodo(t) : undefined}
      />
    );
  };

  const voir = (v: string) => {
    if (v === "unread") {
      if (!unreadOnly) toggleUnread();
      return;
    }
    setUnreadOnly(null);
    setTodoOnly(v === "todo");
  };
  const hasUnreadShown = boxAll.some((t) => t.unread);
  const actionsListe = [
    ...(folder === "inbox" && hasUnreadShown && !allReadBusy ? [{ key: "allread", label: "Tout marquer comme lu", icon: MailOpen, onClick: () => void markAllRead() }] : []),
    ...(busyNow ? [] : [{ key: "refresh", label: "Actualiser", icon: RefreshCw, onClick: () => void refreshList(folder) }]),
    { key: "settings", label: "Signature et délai d'annulation", icon: Settings2, onClick: () => setSettingsOpen(true) },
    ...(phone ? [] : [{ key: "keys", label: "Raccourcis clavier", icon: Keyboard, onClick: () => setHelpOpen((v) => !v) }]),
  ];
  const inboxCol = (
    <section className={cn(listCls, readerOpen && "max-lg:hidden")} aria-label={folder === "sent" ? "Envoyés" : "Boîte de réception"}>
      <div className="shrink-0 pb-3 pt-2 iphone:pt-0 lg:border-b lg:border-border lg:px-4 lg:pb-2.5 lg:pt-3">
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <SearchField size="sm" inputRef={searchRef} value={inboxQuery} onChange={setInboxQuery} placeholder="Rechercher"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  if (inboxQuery) setInboxQuery("");
                  else e.currentTarget.blur();
                }
              }} />
          </div>
          <span className="max-lg:hidden">{boxSelect}</span>
          {busyNow && <Spin size={14} />}
          {/* Téléphone : « … » monte dans la barre du haut, la recherche prend toute la largeur. */}
          {phone ? (
            <PhoneMenu items={readerOpen ? [] : actionsListe} />
          ) : (
            <ActionMenu
              label="Plus d'actions"
              buttonClassName="grid h-8 w-8 shrink-0 place-items-center rounded-[14px] text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground max-lg:h-11 max-lg:w-11"
              items={actionsListe}
            />
          )}
        </div>
        {/* Téléphone : une seule rangée, le dossier puis ce qu'on veut voir. */}
        <div className="-mx-4 mt-3 flex items-center gap-2 overflow-x-auto px-4 lg:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {dossiers}
          {(folder === "inbox"
            ? [
                { v: "todo", label: "À traiter", n: todoCount, on: !unreadOnly && todoOnly },
                { v: "unread", label: "Non lus", n: unreadHere, on: !!unreadOnly },
                { v: "all", label: "Tout", n: 0, on: !unreadOnly && !todoOnly },
              ]
            : (sentAuthors.length > 0 ? ["all", ...sentAuthors] : []).map((a) => ({ v: a, label: a === "all" ? "Tout" : a, n: 0, on: sentByEff === a }))
          ).map((c) => (
            <button key={c.v} type="button" aria-pressed={c.on} data-haptic="nav" onClick={() => (folder === "inbox" ? voir(c.v) : setSentByFilter(c.v))} className={cn("puce", c.on && "puce-on")}>
              {c.label}
              {c.n > 0 && <span className="tabular-nums opacity-60">{c.n}</span>}
            </button>
          ))}
        </div>
        {folder === "inbox" && (
          <Tabs
            className="mt-2 max-lg:hidden"
            size="sm"
            fullWidth
            label="Mails affichés"
            value={unreadOnly ? "unread" : todoOnly ? "todo" : "all"}
            onValueChange={voir}
            items={[
              { value: "todo", label: "À traiter", count: todoCount || undefined },
              { value: "unread", label: "Non lus", count: unreadHere || undefined },
              { value: "all", label: "Tout" },
            ]}
          />
        )}
        {folder === "sent" && sentAuthors.length > 0 && (
          <Tabs
            className="mt-2 max-lg:hidden"
            size="sm"
            fullWidth
            label="Envoyés par"
            value={sentByEff}
            onValueChange={setSentByFilter}
            items={[{ value: "all", label: "Tout" }, ...sentAuthors.map((n) => ({ value: n, label: n }))]}
          />
        )}
        {creatorFilter && (
          <div className="mt-2 flex min-w-0 items-center gap-2 pl-1">
            <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-border bg-surface py-0.5 pl-2 pr-0.5 text-[12px] font-medium text-foreground">
              <span aria-hidden className={cn("size-2.5 shrink-0 rounded-[3px]", creatorTone(creatorFilter))} />
              <span className="truncate">{titleCase(creatorFilter)}</span>
              <button type="button" onClick={() => setCreatorFilter(null)} aria-label="Retirer le filtre créateur"
                className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground">
                <X className="h-3 w-3" />
              </button>
            </span>
            <button type="button" onClick={() => openCreator(creatorFilter)} className="shrink-0 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground">
              Voir son suivi
            </button>
          </div>
        )}
        {(inboxQ || (!cur && busyNow)) && <p className="mt-1.5 truncate pl-1 text-[12px] text-muted-foreground" aria-live="polite">{cur ? metaText : "Chargement…"}</p>}
      </div>
      <div ref={listRef} className={cn("min-h-0 flex-1 overflow-y-auto", phoneListCardCls)} aria-busy={busyNow}>
        {errNow && cur && (
          <ErrorBanner
            text={loadErrText(errNow, "Actualisation impossible : la liste affichée peut dater.")}
            onRetry={() => void refreshList(folder)}
            onReconnect={needsReconnect(errNow) ? () => void reconnectGoogle() : undefined}
          />
        )}
        {partialText && <ErrorBanner tone="info" text={partialText} onRetry={() => void refreshList(folder)} />}
        {!cur ? (
          errNow ? (
            <ErrorCard
              text={loadErrText(errNow, "Impossible de charger la boîte de réception.")}
              onRetry={() => void refreshList(folder)}
              onReconnect={needsReconnect(errNow) ? () => void reconnectGoogle() : undefined}
            />
          ) : (
            <ListSkeleton />
          )
        ) : !boxThreads.length && !inboxQ ? (
          centerNote(
            <Inbox className="h-5 w-5 text-faint" />,
            unreadOnly && folder === "inbox"
              ? "Aucun mail non lu"
              : todoOnly && folder === "inbox"
              ? "Rien à traiter : tu as répondu à tout"
              : creatorFilter
              ? `Aucun mail de ${titleCase(creatorFilter)} dans les mails chargés.`
              : folder === "sent" ? "Aucun mail envoyé depuis cette boîte." : "Aucun mail dans cette boîte.",
          )
        ) : (
          <>
            {inboxQ && !localMatches.length && (
              <p className="px-5 py-4 text-[12.5px] text-muted-foreground">Aucun mail de la liste ne correspond à « {inboxQuery.trim()} ».</p>
            )}
            <ul className={mailCardListCls}>
              {inboxQ
                ? localMatches.map(rowFor)
                : runs.map((run, i) => {
                    const t = run.head;
                    const g = dayGroup(t.ts);
                    const head = i === 0 || dayGroup(runs[i - 1].head.ts) !== g;
                    const k = keyOf(t);
                    const open = openRuns.has(k);
                    const nodes = [rowFor(t)];
                    if (run.rest.length) {
                      if (open) nodes.push(...run.rest.map(rowFor));
                      nodes.push(
                        <li key={`run:${k}`}>
                          <button
                            type="button"
                            onClick={() => setOpenRuns((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })}
                            aria-expanded={open}
                            className="flex w-full items-center gap-1.5 py-2 pl-[3.75rem] pr-4 text-left text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                          >
                            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
                            {open ? "Replier" : `${run.rest.length} autre${run.rest.length > 1 ? "s" : ""} de ${t.name || t.email}`}
                          </button>
                        </li>,
                      );
                    }
                    if (i < runs.length - 1 && dayGroup(runs[i + 1].head.ts) !== g) nodes.push(cloneElement(nodes.pop() as ReactElement<{ "data-fin"?: "" }>, { "data-fin": "" }));
                    return head ? [<li key={`g:${g}:${i}`} data-titre className="sticky top-0 z-[3] border-b border-border bg-surface px-4 pb-1.5 pt-3 text-[12px] font-medium text-muted-foreground">{g}</li>, ...nodes] : nodes;
                  })}
            </ul>
            {inboxQ && searchLive && search && !search.off && (
              <div className="border-t border-border">
                <div className="flex items-center gap-2 bg-muted/60 px-4 py-2 text-[12px] font-medium text-muted-foreground">
                  <Search className="h-3.5 w-3.5" /> Résultats dans Gmail
                  {search.busy && <Spin size={14} />}
                </div>
                {search.err ? (
                  <ErrorBanner text={loadErrText(search.err, "Recherche Gmail impossible.")} onRetry={() => setSearchTick((n) => n + 1)}
                    onReconnect={needsReconnect(search.err) ? () => void reconnectGoogle() : undefined} />
                ) : !search.busy && !remote.length ? (
                  <p className="px-5 py-3 text-[12.5px] text-muted-foreground">Rien de plus dans Gmail.</p>
                ) : (
                  <ul className={mailCardListCls}>{remote.map(rowFor)}</ul>
                )}
              </div>
            )}
            {canMore && (
              <div className="flex justify-center border-t border-border px-4 py-3">
                <button type="button" onClick={() => void loadMore()} disabled={moreBusy}
                  className="flex h-9 items-center gap-1.5 rounded-[14px] border border-input bg-surface px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover disabled:opacity-60 max-md:h-11">
                  {moreBusy && <Spin size={14} />} Voir plus
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );

  // ── Liste : brouillons (Gmail + cet appareil) ───────────────────────────
  const draftsOld = !!drafts?.old;
  const sectionHead = (icon: ReactNode, text: string, extra?: ReactNode) => (
    <div className="flex items-center gap-2 border-t border-border bg-muted/60 px-4 py-2 text-[12px] font-medium text-muted-foreground first:border-t-0">
      {icon} {text} {extra}
    </div>
  );
  const draftOpenKey = thread ? keyOf(thread) : null;
  const gmailDraftItem = (r: GmailDraftRow) => {
    const k = `g:${gkey(r)}`;
    return (
      <DraftRow
        key={k}
        k={k}
        subject={r.subject}
        to={prettyName(r.name) || r.email || r.to[0] || ""}
        email={r.email}
        snippet={decodeEntities(r.snippet) || draftBodyText(r).slice(0, 200)}
        ts={r.ts}
        box={r.box}
        showBox={box === "all"}
        byClaude={r.byClaude}
        hint={isReplyDraft(r) ? "réponse" : undefined}
        on={isReplyDraft(r) && draftOpenKey === tkey(r.box, r.threadId)}
        onOpen={() => openGmailDraft(r)}
        onDelete={() => setDelAsk({ kind: "gmail", key: k, row: r })}
      />
    );
  };
  const deviceDraftItem = (it: DraftItem) => {
    if (it.kind === "gmail") return null;
    const reply = it.kind === "reply";
    return (
      <DraftRow
        key={it.key}
        k={it.key}
        subject={it.subject || (reply ? "(objet inconnu)" : "(sans objet)")}
        to={it.to}
        email={reply ? it.email : addrOf(it.to)}
        snippet={it.text.replace(/\s+/g, " ").trim().slice(0, 200)}
        ts={it.at}
        box={reply ? it.box : null}
        showBox={box === "all"}
        hint={reply ? "réponse" : "nouveau mail"}
        on={reply && draftOpenKey === tkey(it.box, it.threadId)}
        onOpen={() => (reply ? openThread({ threadId: it.threadId, subject: it.subject, box: it.box, contact: it.contact, name: it.name }) : openNewMail())}
        onDelete={() => setDelAsk(it)}
      />
    );
  };
  const draftsCol = (
    <section className={cn(listCls, readerOpen && "max-lg:hidden")} aria-label="Brouillons">
      <div className="shrink-0 pb-3 pt-2 iphone:pt-0 lg:border-b lg:border-border lg:px-4 lg:pb-2.5 lg:pt-3">
        <div className="flex items-center gap-1">
          <h2 className="min-w-0 flex-1 truncate text-[17px] font-medium text-foreground lg:pl-1">Brouillons</h2>
          {boxSelect}
          <ToolButton icon={RefreshCw} label="Actualiser" spin={draftsBusy} disabled={draftsBusy} onClick={() => void refreshDrafts(true)} className="h-8 w-8" />
        </div>
        <Tabs
          className="mt-2 max-lg:hidden"
          size="sm"
          fullWidth
          label="Boîte affichée"
          value={box}
          onValueChange={(v) => setBox(v as "all" | MailBox)}
          items={BOX_FILTERS.map((b) => ({ value: b.id, label: b.label, dot: b.id === "all" ? undefined : BOX_STYLE[b.id].dot }))}
        />
        <p className="mt-1.5 truncate text-[12px] text-muted-foreground lg:pl-1" aria-live="polite">
          {drafts || draftsOld ? `${draftsCount} brouillon${draftsCount > 1 ? "s" : ""}` : draftsBusy ? "Chargement…" : ""}
        </p>
      </div>
      <div className={cn("min-h-0 flex-1 overflow-y-auto", phoneListCardCls)} aria-busy={draftsBusy}>
        {draftsErr && (
          <ErrorBanner
            text={loadErrText(draftsErr, "Impossible de lire les brouillons Gmail.")}
            onRetry={() => void refreshDrafts(true)}
            onReconnect={needsReconnect(draftsErr) ? () => void reconnectGoogle() : undefined}
          />
        )}
        {draftsOld && <ErrorBanner tone="info" text={DRAFTS_OLD_TEXT} onRetry={() => void refreshDrafts(true)} />}
        {drafts?.partial && !draftsOld && (
          <ErrorBanner
            tone="info"
            text={drafts.failedBoxes.length
              ? `${boxesText(drafts.failedBoxes)} ${drafts.failedBoxes.length > 1 ? "ne répondent" : "ne répond"} pas : ses brouillons peuvent dater.`
              : "Certains brouillons n'ont pas pu être lus : la liste peut être incomplète."}
            onRetry={() => void refreshDrafts(true)}
          />
        )}
        {!drafts && !draftsErr && draftsBusy && !deviceDrafts.length ? (
          <ListSkeleton rows={4} />
        ) : !gmailDraftsShown.length && !deviceDrafts.length ? (
          centerNote(<FilePen className="h-5 w-5 text-faint" />, "Aucun brouillon")
        ) : (
          <>
            {gmailDraftsShown.length > 0 && (
              <>
                {deviceDrafts.length > 0 && sectionHead(<GmailIcon className="h-3.5 w-3.5" />, "Dans Gmail")}
                <ul className={mailCardListCls}>{gmailDraftsShown.map(gmailDraftItem)}</ul>
              </>
            )}
            {deviceDrafts.length > 0 && (
              <>
                {sectionHead(<Smartphone className="h-3.5 w-3.5" />, "Sur cet appareil")}
                <ul className={mailCardListCls}>{deviceDrafts.map(deviceDraftItem)}</ul>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );

  // ── Liste : contacts ─────────────────────────────────────────────────────
  const contactsCol = (
    <section className={cn(listCls, readerOpen && "max-lg:hidden")} aria-label="Contacts">
      <div className="shrink-0 pb-3 pt-2 iphone:pt-0 lg:border-b lg:border-border lg:px-4 lg:pt-3">
        <h2 className="truncate text-[17px] font-medium text-foreground lg:pl-1">Contacts</h2>
        <p className="mt-0.5 text-[12px] text-muted-foreground lg:pl-1">
          {contacts ? `${filtered.length} contact${filtered.length > 1 ? "s" : ""} avec mail` : "Chargement…"}
        </p>
        <div className="mt-2 flex flex-col gap-2">
          <SearchField size="sm" inputRef={contactSearchRef} value={query} onChange={setQuery} placeholder="Rechercher un contact…" />
          {/* Filtre « déjà échangé » (basé sur le suivi de contact) */}
          <Tabs
            size="sm"
            fullWidth
            label="Filtrer par échange"
            items={[
              { value: "all", label: "Tous" },
              { value: "contacted", label: "Déjà échangé" },
              { value: "never", label: "Jamais" },
            ]}
            value={contactFilter}
            onValueChange={(v) => setContactFilter(v as "all" | "contacted" | "never")}
          />
          {/* Filtre par type (marque, agence…) */}
          {tagList.length > 0 && (
            <Tabs
              size="sm"
              label="Filtrer par catégorie"
              wrap
              items={[{ value: "__all__", label: "Toutes les catégories" }, ...tagList.map((t) => ({ value: t, label: t }))]}
              value={tagFilter}
              onValueChange={setTagFilter}
            />
          )}
        </div>
      </div>
      <div className={cn("min-h-0 flex-1 overflow-y-auto", phoneListCardCls)}>
        {!contacts ? (
          <ListSkeleton rows={6} />
        ) : filtered.length === 0 ? (
          <EmptyState bare icon={UserRound} title={query.trim() || tagFilter !== "__all__" || contactFilter !== "all" ? "Aucun contact pour ce filtre" : "Aucun contact avec une adresse mail"} />
        ) : (
          <ul className="divide-y divide-border">
            {filtered.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  aria-current={selected?.id === c.id || undefined}
                  onClick={() => {
                    setSelected(c);
                    closeThread();
                  }}
                  className={cn(mailRowCls(selected?.id === c.id), "items-center py-3 hover:bg-rowhover", selected?.id === c.id && "bg-muted hover:bg-muted dark:bg-white/[0.06]")}
                >
                  <Initial name={c.brand || c.label} email={c.email} />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[14px] font-medium text-foreground" title={c.label}>{c.brand || c.label}</span>
                      {contacted(c) && <span className="size-1.5 shrink-0 rounded-full bg-signal" title="Déjà échangé" />}
                    </span>
                    <span className="block truncate text-[12px] text-muted-foreground">{c.person || c.email}</span>
                  </span>
                  {c.tag && c.tag.toLowerCase() !== "perso" && (
                    <span className="shrink-0 whitespace-nowrap text-[12px] text-faint">{c.tag}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );

  // ── Lecture d'un fil ─────────────────────────────────────────────────────
  const openThreadCreator = () => {
    if (thread && threadCreator) openCreator(threadCreator.creator, thread.threadId);
  };
  /** Un rendez-vous tiré du mail ouvert : son sujet, qui écrit, et la date si le mail en propose une. */
  const planifierFil = () => {
    if (!thread) return;
    const recu = [...readerMsgs].reverse().find((m) => !m.fromAgency) ?? readerMsgs[readerMsgs.length - 1];
    const lu = lireRdv((recu?.text ?? "").slice(0, 600), []);
    programmer({
      title: thread.subject.replace(/^(\s*(re|fwd?|tr)\s*:\s*)+/i, "").slice(0, 80),
      date: lu.date ?? undefined,
      time: lu.time ?? undefined,
      type: "call",
      who: threadCreator?.creator,
      description: contexte(["Mail de", recu ? `${recu.from} (${recu.fromEmail})` : null], ["", recu?.text?.trim().slice(0, 300)], ["Fil", absoluteDeepLink(buildDeepLink({ open: "mails", thread: thread.threadId, box: thread.box }), "https://app.ttpcreators.pro")]),
    });
  };
  const tgt: Target | null = thread ? { threadId: thread.threadId, box: thread.box, subject: thread.subject } : null;
  // Fil ouvert qui est dans « À traiter » : « Pas à traiter » proposé dans la barre du lecteur.
  const tgtRow = tgt ? findRow(keyOf(tgt)) : null;
  const tgtTodo = tgtRow && needsReply(tgtRow, ignored) ? tgtRow : null;
  const loaded = !!threadMsgs && readerMsgs.length > 0;
  const draftKey = thread ? replyDraftKey(thread.box, thread.threadId) : "";
  // Réponse en brouillon dans Gmail pour ce fil, pas encore reprise dans la zone de réponse.
  const threadGmailDraft = thread ? gmailReplyDrafts.get(keyOf(thread)) : undefined;
  const gmailDraftWaiting = !!threadGmailDraft && readDraftRaw<ReplyDraft>(draftKey)?.gdraft?.id !== threadGmailDraft.draftId;
  const listName = thread ? selected?.label ?? (prettyName(thread.name) || thread.contact) : "";
  const many = readerMsgs.length > 4 && !showAllMsgs;
  const navBtns = navIdx >= 0 && navList.length > 1 && (
    <>
      <ToolButton icon={ChevronLeft} label="Mail précédent" shortcut="k" className="h-8 w-8" disabled={navIdx <= 0} onClick={() => openThread(navList[navIdx - 1])} />
      <span className="whitespace-nowrap px-1 text-[12.5px] tabular-nums text-muted-foreground">{navIdx + 1} sur {navList.length}</span>
      <ToolButton icon={ChevronRight} label="Mail suivant" shortcut="j" className="h-8 w-8" disabled={navIdx >= navList.length - 1} onClick={() => openThread(navList[navIdx + 1])} />
    </>
  );
  const filActions = thread && tgt && (
    <>
        {navIdx >= 0 && navList.length > 1 && (
          <div className="paire flex">
            <button type="button" aria-label="Mail précédent" disabled={navIdx <= 0} onClick={() => openThread(navList[navIdx - 1])}
              className="grid h-11 w-11 place-items-center rounded-full text-primary disabled:text-faint">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button type="button" aria-label="Mail suivant" disabled={navIdx >= navList.length - 1} onClick={() => openThread(navList[navIdx + 1])}
              className="grid h-11 w-11 place-items-center rounded-full text-primary disabled:text-faint">
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        )}
        <ActionMenu
          buttonClassName="h-11 w-11 text-primary"
          items={[
            { key: "reply", label: "Répondre", icon: Reply, onClick: () => focusReply("reply") },
            { key: "forward", label: "Transférer", icon: Forward, onClick: forwardLast },
            { key: "rdv", label: "Planifier", icon: TtpPlanning, onClick: planifierFil },
            { key: "archive", label: "Archiver", icon: Archive, onClick: () => archive(tgt) },
            ...(tgtTodo ? [{ key: "nottodo", label: "Pas à traiter", icon: CircleSlash, onClick: () => notTodo(tgtTodo) }] : []),
            { key: "unread", label: "Marquer non lu", icon: Mail, onClick: () => void setRead(tgt, true) },
            { key: "copy", label: "Copier le fil pour Claude", icon: Copy, onClick: () => void copyThread() },
            ...(threadCreator ? [{ key: "creator", label: `Ce que voit ${firstName(threadCreator.creator)}`, icon: MessageSquareText, onClick: openThreadCreator }] : []),
            { key: "trash", label: "Supprimer", icon: Trash2, danger: true, onClick: () => askTrash(tgt) },
          ]}
        />
    </>
  );
  const threadReader = thread && tgt && (
    <section className={cn("flex min-h-0 min-w-0 flex-col", cardCls)} aria-label="Lecture du mail">
      {/* Téléphone : « ‹ Mails », précédent / suivant et « ⋯ » (toutes les actions du fil). */}
      <RetourFiche garde={false} label="Mails" onClick={closeThread} actions={filActions}>
      <div className="sous-barre ios-bar sticky top-[calc(2.75rem+env(safe-area-inset-top))] z-20 flex h-12 shrink-0 items-center gap-0.5 px-1 md:hidden">
        <button type="button" onClick={closeThread} className="flex h-11 items-center gap-0.5 pr-2 text-[17px] text-primary">
          <ChevronLeft className="h-6 w-6" /> Mails
        </button>
        <span className="min-w-0 flex-1" />
        {filActions}
      </div>
      </RetourFiche>
      <div className="@container sticky top-0 z-20 flex h-14 shrink-0 items-center gap-0.5 border-b border-border bg-surface px-2 max-md:hidden sm:px-3 lg:static">
        <ToolButton icon={ArrowLeft} label={selected ? "Retour aux échanges" : "Retour à la liste"} shortcut="Échap" tipSide="bottom-start" onClick={closeThread} />
        {/* Ordinateur : barre extensible (icônes, noms au survol). Téléphone : boutons simples. */}
        <ExpandableActionBar
          size="sm"
          className="ml-1 max-md:hidden"
          classNames={{ track: "border-transparent bg-transparent shadow-none backdrop-blur-none" }}
          items={[
            { id: "archive", label: "Archiver", icon: <Archive className="h-full w-full" />, shortcut: "e", onClick: () => archive(tgt) },
            { id: "trash", label: "Supprimer", icon: <Trash2 className="h-full w-full" />, shortcut: "#", onClick: () => askTrash(tgt) },
            { id: "unread", label: "Non lu", icon: <Mail className="h-full w-full" />, shortcut: "⇧U", onClick: () => void setRead(tgt, true) },
            ...(tgtTodo ? [{ id: "nottodo", label: "Pas à traiter", icon: <CircleSlash className="h-full w-full" />, onClick: () => notTodo(tgtTodo) }] : []),
            ...(threadCreator ? [{ id: "creator", label: `Ce que voit ${firstName(threadCreator.creator)}`, icon: <MessageSquareText className="h-full w-full" />, onClick: openThreadCreator }] : []),
          ]}
        />
        <div className="flex min-w-0 flex-1 items-center justify-center gap-0.5 max-md:invisible">{navBtns}</div>
        <ToolButton icon={Copy} label="Copier le fil pour Claude" text="Copier le fil" shortcut="c" tipSide="bottom" disabled={!loaded} onClick={() => void copyThread()} />
        <ToolButton icon={Reply} label="Répondre" text="Répondre" shortcut="r" className="max-md:hidden" disabled={!loaded} onClick={() => focusReply("reply")} />
        <ToolButton icon={Forward} label="Transférer" text="Transférer" shortcut="f" tipSide="bottom-end" disabled={!loaded} onClick={forwardLast} />
      </div>

      <div className="@container min-h-0 flex-1 overflow-y-auto bg-panel max-md:bg-transparent">
        <div className={cn("mx-auto w-full px-4 pb-6 pt-4 max-md:px-0 max-md:pb-40 sm:px-6", threadCollabs.length ? "max-w-[1140px]" : "max-w-[860px]")}>
          {/* Grand lecteur : encart « Collab liée » à droite ; sinon en haut du mail. */}
          <div className={cn(threadCollabs.length > 0 && "@3xl:grid @3xl:grid-cols-[minmax(0,1fr)_248px] @3xl:items-start @3xl:gap-8")}>
            <div className="min-w-0">
              {/* En-tête : l'objet en titre, puis avec qui, la boîte et le nombre de messages. */}
              <div className="flex flex-col gap-2">
                <h1 className="text-[22px] font-normal leading-tight tracking-mid text-foreground [overflow-wrap:anywhere]">{thread.subject || "(sans objet)"}</h1>
                {/* Téléphone : deux lignes à côté de l'avatar, sans pastille ni points perdus. */}
                <div className="flex min-w-0 items-center gap-3 md:hidden">
                  <Initial name={listName || thread.contact} email={thread.contact} size="md" />
                  <div className="min-w-0">
                    <div className="truncate text-[15px] text-foreground">{listName || thread.contact}</div>
                    <div className="truncate text-[13px] tabular-nums text-muted-foreground">
                      {[BOX_LABEL[thread.box], threadMsgs ? `${threadMsgs.length} message${threadMsgs.length > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground max-md:hidden">
                  <Initial name={listName || thread.contact} email={thread.contact} size="sm" />
                  <span className="min-w-0 truncate font-medium text-foreground">{listName || thread.contact}</span>
                  <span aria-hidden className="text-faint">·</span>
                  <BoxChip box={thread.box} className="text-[12px] font-medium" />
                  {threadMsgs && (
                    <>
                      <span aria-hidden className="text-faint">·</span>
                      <span className="tabular-nums">{threadMsgs.length} message{threadMsgs.length > 1 ? "s" : ""}</span>
                    </>
                  )}
                </div>
              </div>
              <LinkedCollabCard collabs={threadCollabs} photoOf={photoOf} onOpen={openCollab} className="mt-3 @3xl:hidden" />
              {threadErr ? (
                <ErrorCard
                  text={loadErrText(threadErr, "Impossible de charger ce fil.")}
                  onRetry={retryThread}
                  onReconnect={needsReconnect(threadErr) ? () => void reconnectGoogle() : undefined}
                />
              ) : !threadMsgs ? (
                <BodySkeleton />
              ) : readerMsgs.length === 0 ? (
                <ErrorCard text="Ce fil est vide (mail supprimé ?)." onRetry={retryThread} />
              ) : (
                <div className="mt-4 flex flex-col gap-2.5">
                  {/* Fil long (maquette) : les anciens messages repliés derrière un bouton en haut. */}
                  {many && (
                    <button type="button" onClick={() => setShowAllMsgs(true)}
                      className="flex h-9 items-center gap-2 self-start rounded-[14px] px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-surface hover:text-foreground max-md:h-11 max-md:self-stretch max-md:justify-center max-md:rounded-full max-md:bg-surface max-md:text-[14px] max-md:text-foreground">
                      <ChevronDown className="h-4 w-4 max-md:text-primary" />
                      {/* « Charger » en moins sur téléphone : la flèche le dit. */}
                      {readerMsgs.length - 2 > 1 ? `${phone ? "" : "Charger les "}${readerMsgs.length - 2} messages précédents` : phone ? "Message précédent" : "Charger le message précédent"}
                    </button>
                  )}
                  {readerMsgs.map((m, i) => {
                    if (many && i < readerMsgs.length - 2) return null;
                    return (
                      <div key={m.id} className="flex flex-col">
                        <MailItem
                          variant="conversation"
                          m={m}
                          index={i}
                          onDownload={downloadAgencyAttachment}
                          lire={lirePieceAgence}
                          joindre={(p) => { joindreALaReponse(p); focusReply("reply"); }}
                          open={expanded.has(m.id)}
                          onToggle={() => setExpanded((s) => {
                            const n = new Set(s);
                            if (n.has(m.id)) n.delete(m.id); else n.add(m.id);
                            return n;
                          })}
                          // Téléphone, dernier message : les deux boutons sont déjà en bas de l'écran.
                          actions={phone && i === readerMsgs.length - 1 ? [] : [
                            { icon: Reply, label: "Répondre", onClick: () => focusReply("reply") },
                            { icon: Forward, label: "Transférer", onClick: () => setForward({ msg: m, subject: thread.subject, box: thread.box }) },
                          ]}
                          extra={(() => {
                            const src = split.shown.find((x) => x.id === m.id);
                            return (
                              <MailReactions
                                pills={pillsOf(m.id)}
                                canReact={!!src && canReact(src, AGENCY_DOMAIN.slice(1))}
                                onReact={(e) => sendReaction(m.id, e)}
                              />
                            );
                          })()}
                        />
                      </div>
                    );
                  })}
                  {/* Réponse : sous la conversation, dans sa propre carte. */}
                  <div ref={setReplyZone} className="mt-2">
                            {/* Créateurs en exclusivité avec un concurrent de cette marque : à ne pas proposer. */}
                            <ExcluAlert brand={brandFromEmail(plan.to)} className="mb-2" />
                            {gmailDraftWaiting && threadGmailDraft && (
                              <div role="status" className="mb-2 flex flex-wrap items-center gap-2 rounded-[20px] border border-border bg-surface px-3.5 py-2 text-[13px] text-muted-foreground shadow-card">
                                <FilePen className="h-3.5 w-3.5 shrink-0" />
                                <span className="min-w-0 flex-1">
                                  Un brouillon de réponse attend dans Gmail{threadGmailDraft.byClaude ? " (préparé par Claude)" : ""}.
                                </span>
                                <button type="button" onClick={() => resumeReplyDraft(threadGmailDraft, thread.subject)}
                                  className="h-8 shrink-0 rounded-[14px] bg-primary px-3 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 max-md:h-11">
                                  Reprendre
                                </button>
                              </div>
                            )}
                            <ReplyBox
                              key={`${draftKey}:${replyNonce}`}
                              draftMeta={{ subject: thread.subject, to: replyName || plan.to }}
                              variant="card"
                              to={replyName}
                              toTitle={plan.to}
                              box={thread.box}
                              focusKey={replyFocus.key}
                              focusMode={replyFocus.mode}
                              draftKey={draftKey}
                              replyAllCc={plan.cc}
                              sendLabel={`Réponse à ${replyName || plan.to}`}
                              placeholder="Écris ta réponse…"
                              onSend={sendReply}
                              claude={{ threadId: thread.threadId, subject: thread.subject, messages: readerMsgs }}
                              meet={{ guests: plan.to ? [plan.to] : [], title: `TTP Creators x ${replyName || plan.to}`.trim() }}
                              modelVars={{
                                marque: brandFromEmail(plan.to),
                                createur: threadCreator ? titleCase(threadCreator.creator) : null,
                                prenom: replyName && !replyName.includes("@") ? replyName.split(" ")[0] : null,
                              }}
                            />
                  </div>
                </div>
              )}
            </div>
            <LinkedCollabCard collabs={threadCollabs} photoOf={photoOf} onOpen={openCollab} className="sticky top-4 hidden @3xl:block" />
          </div>
        </div>
      </div>

      {/* Téléphone : champ « Répondre… » collé en bas, AU-DESSUS de la barre d'onglets ; il amène
          à la zone de réponse complète (signature, Cc/Cci, pièces jointes, modèles, Claude), puis
          s'efface dès qu'elle est à l'écran : elle recouvrait « Envoyer ». */}
      <div className={cn("fixed inset-x-4 bottom-[calc(62px+max(0.75rem,env(safe-area-inset-bottom))+0.5rem)] z-40 flex items-center gap-2 md:hidden", replySeen && "hidden")}>
        <button type="button" onClick={() => focusReply("reply")} disabled={!loaded}
          className="flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-4 text-[16px] font-medium text-primary-foreground shadow-[0_10px_24px_-10px_rgba(15,23,42,0.45)] disabled:opacity-50">
          <Reply className="h-[18px] w-[18px] shrink-0" />
          <span className="min-w-0 truncate">{replyName && !replyName.includes("@") ? `Répondre à ${replyName.split(" ")[0]}` : "Répondre"}</span>
        </button>
        <button type="button" onClick={forwardLast} disabled={!loaded} aria-label="Transférer"
          className="barre-groupe grid h-12 w-12 shrink-0 place-items-center rounded-full text-foreground shadow-[0_10px_24px_-10px_rgba(15,23,42,0.45)] disabled:opacity-50">
          <Forward className="h-5 w-5" />
        </button>
      </div>
    </section>
  );

  // ── Lecture : échanges d'un contact ──────────────────────────────────────
  const visibleHistory = history ?? [];
  const contactReader = selected && (
    <section className={cn("flex min-h-0 min-w-0 flex-col", cardCls)} aria-label="Échanges avec ce contact">
      <div className="sous-barre sticky top-0 z-20 flex h-14 shrink-0 items-center gap-1 border-b border-border bg-surface px-2 max-md:top-[calc(2.75rem+env(safe-area-inset-top))] sm:px-3 lg:static">
        <ToolButton icon={ArrowLeft} label="Retour aux contacts" className="lg:hidden" onClick={() => setSelected(null)} />
        <span className="min-w-0 flex-1 truncate px-2 text-[12.5px] text-muted-foreground">Échanges avec ce contact, dans les deux boîtes</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[860px]">
          <div className="flex items-center gap-4 px-4 py-5 sm:px-8">
            <Initial name={selected.brand || selected.label} email={selected.email} size="lg" />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-[18px] font-normal text-foreground sm:text-[20px] sm:tracking-mid">{selected.brand || selected.person || selected.email}</h1>
              <p className="truncate text-[12.5px] text-muted-foreground">{[selected.brand ? selected.person : null, selected.email].filter(Boolean).join(" · ")}</p>
            </div>
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-[14px] bg-primary px-3.5 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90 max-md:h-11 max-md:px-3"
            >
              <PenLine className="h-3.5 w-3.5" /> <span className="max-sm:hidden">Nouveau mail</span>
            </button>
          </div>

          <div className="border-t border-border">
            {historyErr && !historyBusy && (
              <ErrorBanner
                text={loadErrText(historyErr, "Impossible de lire les échanges Gmail avec ce contact.")}
                onRetry={() => setHistoryTick((n) => n + 1)}
                onReconnect={needsReconnect(historyErr) ? () => void reconnectGoogle() : undefined}
              />
            )}
            {historyPartial && !historyBusy && (
              <ErrorBanner
                tone="info"
                text={historyPartial.boxes.length
                  ? `${boxesText(historyPartial.boxes)} ${historyPartial.boxes.length > 1 ? "ne répondent" : "ne répond"} pas : l'historique est peut-être incomplet.`
                  : "Une des deux boîtes n'a pas répondu : l'historique peut être incomplet."}
                onRetry={() => setHistoryTick((n) => n + 1)}
              />
            )}
            {historyBusy ? (
              <ListSkeleton rows={4} />
            ) : visibleHistory.length === 0 ? (
              historyErr ? null : centerNote(<Mail className="h-5 w-5 text-faint" />, "Aucun échange trouvé dans les deux boîtes avec ce contact.")
            ) : (
              <ul className="divide-y divide-border">
                {visibleHistory.map((m) => {
                  const b = m.box ?? "partnerships";
                  return (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => m.threadId && openThread({ threadId: m.threadId, subject: m.subject, box: b, contact: selected.email })}
                        className={cn("flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors sm:px-8", m.threadId ? "hover:bg-rowhover" : "cursor-default")}
                      >
                        <span className={cn("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full", BOX_STYLE[b].soft)} title={m.direction === "in" ? "Reçu" : "Envoyé"}>
                          {m.direction === "in" ? <ArrowDownLeft className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex min-w-0 items-baseline gap-2">
                            <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-foreground">{m.subject || "(sans objet)"}</span>
                            <span className="shrink-0 text-[12px] tabular-nums text-faint">{fmtDate(m.date)}</span>
                          </span>
                          <span className="mt-1 flex min-w-0 items-center gap-2">
                            <span className="shrink-0 text-[12px] text-muted-foreground">{m.direction === "in" ? "Reçu" : "Envoyé"}</span>
                            <BoxChip box={b} className="text-[12px]" />
                            {m.source === "mediakit" && (
                              <span className="shrink-0 rounded bg-muted px-1.5 py-px text-[12px] font-medium text-muted-foreground">Media kit</span>
                            )}
                            <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">{decodeEntities(m.snippet)}</span>
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );

  // ── Lecture vide (ordinateur) ────────────────────────────────────────────
  const emptyReader = (
    <section className={cn("hidden min-h-0 min-w-0 flex-col items-center justify-center lg:flex", cardCls)}>
      <EmptyState
        bare
        icon={Mail}
        title={mode === "contacts" ? "Aucun contact ouvert" : mode === "drafts" ? "Aucun brouillon ouvert" : "Aucun mail ouvert"}
        text={mode === "contacts"
          ? "Choisis un contact pour voir tous vos échanges, dans les deux boîtes."
          : mode === "drafts"
            ? "Choisis un brouillon pour le reprendre."
            : "Choisis un mail dans la liste pour le lire et y répondre ici."}
      />
    </section>
  );

  // ── Par créateur : ses échanges (talent@, son alias), statuts et remarques ──
  const creatorsCol = (
    <section className={cn("min-h-0 min-w-0 overflow-y-auto", cardCls, "lg:overflow-y-auto")} aria-label="Par créateur">
      <div className="px-4 pt-4 sm:px-6 sm:pt-5">
        <div className="flex items-center gap-1">
          {creatorView && <ToolButton icon={ArrowLeft} label="Tous les créateurs" className="-ml-2" onClick={() => setCreatorView(null)} />}
          <h2 className="min-w-0 flex-1 truncate text-[20px] font-normal tracking-mid text-foreground sm:text-[22px]">Par créateur</h2>
        </div>
        <p className="mt-0.5 text-[13px] text-muted-foreground">
          Ses échanges (talent@, son alias), rangés par statut, avec les remarques qu'il voit dans son espace.
        </p>
        {creatorView && creatorChoices.length > 1 && (
          <Tabs
            className="mt-3"
            size="sm"
            // Téléphone : une ligne qui défile au doigt (en plusieurs lignes, le fond devenait une bulle).
            wrap={!phone}
            label="Créateur"
            value={creatorView.name}
            onValueChange={(v) => openCreator(v)}
            items={creatorChoices.map((n) => ({
              value: n,
              label: titleCase(n),
              count: mailCount(n) || undefined,
              icon: <CreatorAvatar name={n} photoUrl={photoOf(n)} className="h-4 w-4 rounded-full text-[7px]" />,
            }))}
          />
        )}
      </div>
      <div className="px-4 pb-6 pt-4 sm:px-6">
        {creatorView ? (
          <Suspense fallback={<div className="flex items-center justify-center gap-2 p-10 text-[13px] text-muted-foreground"><Loader variant="dots" size={16} /> Chargement…</div>}>
            <CreatorMailsAgency
              key={`${creatorView.name}-${creatorView.threadId ?? ""}`}
              creator={creatorView.name}
              suggestedAlias={emailPro?.get(creatorView.name.trim().toLowerCase()) ?? null}
              initialThreadId={creatorView.threadId}
              initialFilter={!creatorView.threadId && mailCount(creatorView.name) > 0 ? "atraiter" : undefined}
              onSaved={() => setLinkedTick((n) => n + 1)}
              className="mt-0"
            />
          </Suspense>
        ) : creatorChoices.length === 0 ? (
          <p className="py-10 text-center text-[13px] text-muted-foreground">Aucun créateur actif dans le Roster.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 2xl:grid-cols-3">
            {creatorChoices.map((n) => {
              const l = linked.find((x) => sameName(x.creator, n));
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => openCreator(n)}
                  className="flex min-h-[64px] items-center gap-3 rounded-[20px] border border-border bg-surface px-4 py-3 text-left shadow-card transition-colors hover:bg-rowhover lg:shadow-none"
                >
                  <CreatorAvatar name={n} photoUrl={photoOf(n)} className="h-10 w-10 shrink-0 rounded-full text-[12px]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium text-foreground">{titleCase(n)}</span>
                    <span className={cn("block truncate text-[12px]", l ? "text-muted-foreground" : "text-faint")}>
                      {l
                        ? l.addresses.length > 1 ? `${l.addresses[0]} +${l.addresses.length - 1}` : l.addresses[0] ?? "Libellé Gmail"
                        : "Pas encore relié"}
                    </span>
                  </span>
                  {mailCount(n) > 0 && (
                    <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-[12px] font-medium tabular-nums text-primary-foreground">
                      {mailCount(n)} à traiter
                    </span>
                  )}
                  <ChevronRight className="h-4 w-4 shrink-0 text-faint" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );

  return (
    <>
      {!boxesOn && mode !== "creators" && (
        <PageHeaderRow>
          <WriteButton onClick={openNewMail} />
        </PageHeaderRow>
      )}
      {thread && <RepereEcran nom="mail-ouvert" />}
      <div
        ref={rootRef}
        style={fillH ? { height: fillH } : undefined}
        className={cn(
          // Refonte : la barre des dossiers en haut, sur le fond, puis la liste et la lecture en cartes blanches.
          "flex min-w-0 flex-col lg:grid lg:min-h-[560px] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-x-4 lg:gap-y-3",
          mode === "creators" || boxesOn
            ? "lg:grid-cols-[minmax(0,1fr)]"
            : "lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(360px,400px)_minmax(0,1fr)]",
        )}
      >
        {rail}
        {mobileNav}
        {boxesOn ? (
          <div className={cn("min-h-0 min-w-0 lg:grid lg:grid-rows-[minmax(0,1fr)]", cardCls)}>
            <CreatorBoxMails boxes={creatorBoxes} />
          </div>
        ) : mode === "creators" ? (
          creatorsCol
        ) : (
          <>
            {mode === "contacts" ? contactsCol : mode === "drafts" ? draftsCol : inboxCol}
            {thread ? threadReader : mode === "contacts" && selected ? contactReader : emptyReader}
          </>
        )}
      </div>

      {/* Archivé / mis à la corbeille / pas à traiter : « Annuler » pendant 10 s. */}
      {undo && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(10rem+env(safe-area-inset-bottom))] z-[1301] flex justify-center px-4 md:bottom-24">
          <div role="status" className="pointer-events-auto flex w-full max-w-[440px] items-center gap-3 rounded-xl border border-border bg-surface px-4 py-2.5 shadow-lg shadow-black/5">
            {undo.kind === "ignore" ? (
              <>
                <CircleSlash className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-[13px] text-foreground" title={`Les mails de ${undo.email} restent dans la boîte de réception`}>
                  Retiré de À traiter <span className="text-muted-foreground">· {undo.email}</span>
                </span>
              </>
            ) : (
              <>
                {undo.kind === "trash" ? <Trash2 className="h-4 w-4 shrink-0 text-muted-foreground" /> : <Archive className="h-4 w-4 shrink-0 text-muted-foreground" />}
                <span className="min-w-0 flex-1 truncate text-[13px] text-foreground">
                  « {undo.t.subject || "(sans objet)"} » {undo.kind === "trash" ? "mis à la corbeille" : "archivé"}
                </span>
              </>
            )}
            <button type="button" onClick={() => void undoLast()}
              className="flex shrink-0 items-center gap-1 rounded-[14px] px-2 py-1 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover">
              <Undo2 className="h-3.5 w-3.5" /> Annuler
            </button>
          </div>
        </div>
      )}

      {/* Aide des raccourcis clavier (?) */}
      {helpOpen && (
        <>
          <div className="fixed inset-0 z-[1199]" onClick={() => setHelpOpen(false)} />
          <div role="dialog" data-mails-help aria-label="Raccourcis clavier" className="fixed bottom-6 right-6 z-[1200] w-[300px] rounded-2xl border border-border bg-surface p-4 shadow-xl">
            <div className="mb-2 flex items-center gap-2">
              <Keyboard className="h-4 w-4 text-muted-foreground" />
              <span className="flex-1 text-[13px] font-medium text-foreground">Raccourcis clavier</span>
              <button type="button" onClick={() => setHelpOpen(false)} aria-label="Fermer"
                className="grid h-7 w-7 place-items-center rounded-full text-faint hover:bg-rowhover hover:text-foreground">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-[12.5px]">
              {SHORTCUTS.map(([k, label]) => (
                <div key={k} className="contents">
                  <dt><Kbd className="bg-muted px-1.5 text-foreground">{k}</Kbd></dt>
                  <dd className="text-muted-foreground">{label}</dd>
                </div>
              ))}
            </dl>
          </div>
        </>
      )}

      <ForwardDialog
        message={forward?.msg ?? null}
        subject={forward?.subject ?? ""}
        defaultBox={forward?.box ?? "partnerships"}
        sourceBox={forward?.box}
        onClose={() => setForward(null)}
        onReopen={(p: ForwardReopen) => setForward({ msg: p.message, subject: p.subject, box: p.sourceBox ?? p.defaultBox })}
      />
      <MailSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <NewMailDialog
        open={newMailOpen}
        floating
        expandKey={newMailKey}
        defaultBox={box === "talent" ? "talent" : "partnerships"}
        onClose={() => setNewMailOpen(false)}
        onSent={() => void refreshList("sent")}
        onReopen={newMailDraft ? () => openGmailDraft(newMailDraft) : openNewMail}
        gmailDraft={newMailDraft}
        onGmailDraftDone={(d, deleted) => {
          if (deleted) hideDraft(d, true);
          window.setTimeout(() => void refreshDrafts(), 2_000);
        }}
      />

      {/* Supprimer un mail : corbeille Gmail de sa boîte (effacé par Gmail au bout de 30 jours). */}
      {trashAsk && (
        <ConfirmDialog
          {...trashConfirmText(trashAsk.box)}
          confirmLabel="Supprimer"
          cancelLabel="Annuler"
          danger
          onCancel={() => setTrashAsk(null)}
          onConfirm={() => {
            const t = trashAsk;
            setTrashAsk(null);
            trash(t);
          }}
        />
      )}

      {/* Supprimer un brouillon (Gmail : définitif ; appareil : copie locale). */}
      {delAsk && (
        <ConfirmDialog
          title="Supprimer ce brouillon ?"
          message={delAsk.kind === "gmail"
            ? `« ${delAsk.row.subject || "(sans objet)"} » sera supprimé pour de bon.`
            : `« ${delAsk.subject || "(sans objet)"} » sera supprimé de cet appareil.`}
          confirmLabel="Supprimer"
          danger
          onCancel={() => setDelAsk(null)}
          onConfirm={() => {
            const it = delAsk;
            setDelAsk(null);
            void deleteDraftItem(it);
          }}
        />
      )}

      {/* Composeur : nouveau mail depuis un modèle (prospection / relance) */}
      <MailComposer
        open={composerOpen}
        contact={
          selected
            ? ({
                email: selected.email,
                label: selected.label,
                brand: selected.brand,
                person: selected.person,
                first_name: selected.first_name,
                hasBeenContacted: parseTouches(selected.touches).length > 0 || Boolean(selected.lastContacted),
              } satisfies ComposerContact)
            : null
        }
        onClose={() => setComposerOpen(false)}
        defaultBox={box === "talent" ? "talent" : "partnerships"}
        onSent={(gmailId) => {
          // Journalise la touche (même logique que le poste de prospection)
          // puis recharge l'historique du contact.
          if (!selected?.id) return;
          const id = selected.id;
          const list = parseTouches(selected.touches);
          // Id « gm<id> » si envoyé via Gmail : le scan horaire le reconnaît (pas de doublon).
          const t: Touch = { id: gmailId ? `gm${gmailId}` : touchId(), date: new Date().toISOString(), canal: "email", kind: nextKind(list, selected.lastContacted ?? null) };
          // Relit la ligne avant d'écrire : pas d'écrasement des touches concurrentes.
          void updateTouches(id, { add: t }).then((res) => {
            if (!res) return toast("Mail envoyé, mais la touche n'a pas été notée");
            const upd = (c: Contact): Contact => (c.id === id ? { ...c, touches: res.touches, lastContacted: res.last_contacted } : c);
            setContacts((prev) => prev && prev.map(upd));
            setSelected((prev) => (prev ? upd(prev) : prev));
          });
        }}
      />
    </>
  );
}
