import { EmptyState } from "@/components/ui/empty-state";
import { useAssistant } from "@/lib/useAssistant";
import { SesNouvelles } from "@/components/nouvelles";
import { estMiseEnPageIphone, origineWeb } from "@/lib/appNative";
import { useStickyState } from "@/lib/useStickyState";
import { contractEnd as contractEndIso } from "@/lib/anticipation";
import { lazyImport } from "@/lib/appUpdate";
import { fmtCompact } from "@/lib/timeSeries";
import { useEffect, useRef, useState, lazy, Suspense, type ReactNode } from "react";
import { ExternalLink, Copy, Pencil, Check, X, ArrowUpRight, Share, Mail, TrendingUp, Phone, AlertTriangle, MessageCircle, MoreHorizontal, Plus, RefreshCw, FileText, Bot, Clock } from "@/components/icons";
import { supabase } from "@/lib/supabase";
import { selectTodosFor } from "@/lib/todoCreatorsDb";
import { cn, titleCase } from "@/lib/utils";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { Tabs } from "@/components/ui/animated-tabs";
import { FolderTabs, type FolderTabItem } from "@/components/ui/folder-tabs";
import { fmtDay, fmtDayAny, frDate, todayISO, toISODate } from "@/lib/dates";
import { isMainPlatform } from "@/lib/platform";
import { dbUpdate } from "@/lib/db";
import { toast } from "@/components/ui/toast";
import { useLiveKey } from "@/lib/useLive";
import { invoiceHT, type InvoiceDetailLike } from "@/lib/invoice";
import { EXCLU_BLOB_KEY, estExclusif, excluAEcrire, excluKey, hasExcluColumn } from "@/lib/creatorExclu";
import { SEUIL_FICHE, contratsSignes, ficheCompletude, type ChampFiche } from "@/lib/ficheComplete";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TONE_PILL } from "@/lib/statusTone";
import { useAppState, mergeAppStateKey, listAppStateKey, getAppState, invalidateAppState, type AppState } from "@/lib/appState";
import { markActivityRead, useActivityEvents } from "@/lib/useActivityEvents";
import { champsModifies, infosEvents, type ActivityEvent } from "@/lib/activityEvents";
import { NewDot } from "@/components/ui/new-dot";
import { absoluteDeepLink, creatorDeepLink } from "@/lib/deepLink";
import { AlfredSurFiche } from "@/components/alfred-app";
import { parlerAlfred } from "@/components/parler-alfred";
import { FenetreFilNouvelles } from "@/components/nouvelles";
import { RetourFiche } from "@/components/mobile/retour-fiche";
import { IosSwitch } from "@/components/mobile/ios-shell";
import { ActionMenu, type ActionItem } from "@/components/ui/action-menu";
import { LigneACocher } from "@/components/accueil-iphone";
import { FeuilleFormulaire, SelectField, TextField } from "@/components/ui/form";
import { ChiffresIphone, EnTeteFiche, FeuilleFiche, JournalIphone, LienTitre, LigneContact, LigneFiche, Liste, SuiviIphone, type ToucheFiche } from "@/components/fiche-createur-iphone";
import { shareLink } from "@/lib/shareLink";

const CreatorMailsAgency = lazy(lazyImport(() => import("./CreatorMails").then((m) => ({ default: m.CreatorMailsAgency }))));
import { parseAmount, formatEuro } from "@/lib/money";
import { useIsFounder } from "@/lib/useFounder";

type CtDeadline = { id?: string; creator: string; start: string; months: number; type?: string; note?: string };
function ctEndDate(start: string, months: number): Date | null {
  // Même date que la page Fins de contrat et que le contrat imprimé (une seule règle).
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(contractEndIso(start, months) ?? "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}
function daysUntil(d: Date): number {
  const t = new Date();
  return Math.round((d.getTime() - new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()) / 86400000);
}
function frDateShort(d: Date): string {
  return fmtDay(d);
}
const uid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());

/** Historique d'engagement (mesures du calculateur) — pour le bloc « par plateforme ». */
type EngEntry = {
  creator: string;
  platform: string;
  platformLabel: string;
  er: string;
  followers: string;
  date: string; // date du calcul (jj/mm/aaaa), posée automatiquement à l'enregistrement
  vals?: Record<string, string>;
};
function frTime(s: string): number {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec((s ?? "").trim());
  if (!m) return 0;
  const y = m[3].length === 2 ? "20" + m[3] : m[3];
  return new Date(Number(y), Number(m[2]) - 1, Number(m[1])).getTime();
}
function numOf(v: string | undefined): number {
  const n = Number(String(v ?? "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}
import { AvatarUpload } from "@/components/ui/avatar-upload";
import { EditorialProfileCard, MonthlyTracking, JournalCard, CreatorAlerts } from "@/views/CreatorTracking";
import { ASavoir, OuOnEnEst } from "@/components/suivi-createur";
import { useSuiviFiche } from "@/lib/useSuiviCreateur";
import { MonthlyReport } from "@/components/MonthlyReport";
import { DateInput } from "@/components/ui/date-range-picker";
import { TelField } from "@/components/tel-field";
import { instagramUrl, telHref, tiktokUrl } from "@/lib/contactLinks";
import { keyboardProps, type KeyboardKind } from "@/lib/inputKeyboard";
import { InstagramCard } from "@/components/InstagramCard";
import { IgFeedStats } from "@/components/ig-feed-stats";
import { TikTokCard } from "@/components/TikTokCard";
import { YouTubeCard } from "@/components/YouTubeCard";
import type { TtCreator } from "@/lib/tiktok";
import type { YtCreator } from "@/lib/youtube";
import { fmtAgo, type IgCreator } from "@/lib/instagram";
import { BioCheckAlert, controlerBiosKit, KitCheckAlert, useMesures } from "@/components/kit-check";
import { LigneNotifications } from "@/components/createurs-prevenus";
import { IconeTitre, TitreChamp } from "@/components/ui/titre-champ";
import { mettreChiffresReels } from "@/lib/mediakitControleDb";
import { controlerKit } from "../../supabase/functions/_shared/mediakitControle.ts";

type Creator = {
  id: string;
  name: string;
  lang?: string | null; // langue de son espace : « fr » ou « en »
  handle: string | null;
  niche: string | null;
  platform: string | null;
  followers: string | null;
  reach: string | null;
  er: string | null;
  ca: string | null;
  status: string | null;
  photo_url: string | null;
  ville: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  siren: string | null;
  birth: string | null;
  commission: string | null;
  instagram: string | null;
  tiktok: string | null;
  ig?: IgCreator | null; // chiffres Instagram du jour (ig-sync, après la migration 2026-10-13)
  tt?: TtCreator | null; // TikTok connecté par la créatrice (tt-sync, après la migration 2026-10-14)
  yt?: YtCreator | null; // chaîne YouTube connectée par la créatrice (yt-sync)
  mediakit?: { platforms?: { key?: string }[]; bio?: string } | null;
  email_pro: string | null;
  /** Exclusivité avec l'agence : la colonne fait foi (src/lib/creatorExclu.ts). */
  exclu?: boolean | null;
};
/** Le media kit a-t-il une ligne YouTube ? (carte YouTube affichée même sans @). */
const hasKitYouTube = (mk: Creator["mediakit"]) => !!mk?.platforms?.some((p) => p?.key === "youtube");
type Inv = { id: string; ref: string; party: string; amount: string; date: string; status?: string | null };
type Td = { id: string; text: string; done: boolean };
type Br = { brand: string; deliverables: string | null; due: string | null };
type Idea = { text: string };

/** Sections de la fiche (mêmes ids que le sélecteur du téléphone, gardés sur l'appareil). */
const SECTION_TABS: FolderTabItem[] = [
  { value: "suivi", label: "Accompagnement" },
  { value: "infos", label: "Infos" },
  { value: "activite", label: "Activité" },
  { value: "mails", label: "Mails" },
];

type Coord = Pick<Creator, "ville" | "phone" | "email" | "address" | "siren" | "birth" | "email_pro" | "instagram" | "tiktok" | "commission" | "handle" | "niche" | "platform" | "status">;

/** Statuts du roster (mêmes valeurs que Roster.tsx). */
const STATUS_OPTIONS = [
  { value: "actif", label: "Actif" },
  { value: "live", label: "Live" },
  { value: "pause", label: "Pause" },
  { value: "inactif", label: "Inactif" },
];

/** Construit l'objet de formulaire éditable à partir d'une fiche (ou vide). */
function coordOf(c: Creator | null): Coord {
  return {
    ville: c?.ville ?? "",
    phone: c?.phone ?? "",
    email: c?.email ?? "",
    address: c?.address ?? "",
    siren: c?.siren ?? "",
    email_pro: c?.email_pro ?? "",
    instagram: c?.instagram ?? "",
    tiktok: c?.tiktok ?? "",
    commission: c?.commission ?? "",
    handle: c?.handle ?? "",
    niche: c?.niche ?? "",
    platform: c?.platform ?? "",
    status: (c?.status ?? "actif").toLowerCase(),
    birth: toISODate(c?.birth),
  };
}

/** Point de couleur du statut (refonte) : actif ou live en menthe, pause en ambre, inactif gris. */
const statusDot = (s: string | null) =>
  s === "pause" ? "bg-amber" : s === "inactif" ? "bg-faint" : "bg-mint";

/* Refonte (toile Design « Fiche créateur », 22 déc. 2026) : cartes blanches bordées, arrondi 14,
   titres 17 px medium, pastilles fines, boutons 10 px. */
const CARD = "rounded-[20px] border border-border bg-surface p-4 shadow-card md:p-5";
const PILL = "inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 text-[12.5px] text-foreground/80";
const BTN_SECONDAIRE = "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[12px] border border-input bg-surface px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover";
const BTN_PRIMAIRE = "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-[14px] bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50";
const BTN_ICONE = "grid h-9 w-9 shrink-0 place-items-center rounded-[12px] text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground";
const CHAMP = "h-10 w-full rounded-[14px] border border-input bg-surface px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15";
const LIBELLE = "mb-1.5 text-[12px] text-muted-foreground";
/** Ligne de coordonnée : libellé au-dessus, valeur, filet fin dessous (comme « Infos » de la toile). */
const COPY_ROW = "flex min-h-[52px] items-center justify-between gap-3 border-b border-border py-2";

/**
 * Chiffres clés, dans la carte d'identité : une colonne par chiffre quand la carte est large
 * (768 px et plus), deux par rangée sinon (téléphone, ou ordinateur avec le menu ouvert sur un
 * petit écran) : c'est la largeur de la carte qui décide (`@3xl`), jamais celle de l'écran, pour
 * qu'un chiffre ne soit jamais coupé. Les chiffres vides de la fin (« — ») tiennent chacun sur
 * une petite ligne au lieu d'une grande case : un chiffre vide ne pèse pas autant qu'un vrai.
 */
function ChiffresFiche({ items }: { items: { label: string; valeur: string; note?: string }[] }) {
  const estVide = (v: string) => !v || v === "—";
  let n = items.length;
  while (n > 0 && estVide(items[n - 1].valeur)) n--;
  // Un seul vide en fin de rangée garde sa case (une colonne d'une seule ligne ferait un trou).
  if (n > 0 && items.length - n === 1) n = items.length;
  const pleins = items.slice(0, n);
  const vides = items.slice(n);
  const trois = pleins.length === 3 && vides.length === 0;
  const trait = "border-border";
  // Petite ligne « libellé — ». `rangee` : aucun chiffre n'est rempli, elles font toute la rangée.
  const petite = (c: { label: string }, i: number, rangee: boolean) => (
    <div
      key={c.label}
      className={cn(
        "flex min-h-[44px] min-w-0 items-center justify-between gap-3 px-4 py-2.5 text-[13px]",
        i % 2 === 1 && `@max-3xl:border-l ${trait}`,
        i > 1 && `@max-3xl:border-t ${trait}`,
        rangee ? ["@3xl:flex-1 @3xl:justify-start @3xl:px-6 @3xl:py-4", i > 0 && `@3xl:border-l ${trait}`] : "@3xl:min-h-0 @3xl:p-0",
      )}
    >
      <span className="truncate text-muted-foreground">{c.label}</span>
      <span className="text-faint">—</span>
    </div>
  );
  return (
    <div className={cn("grid border-t border-border @3xl:flex", trois ? "grid-cols-3" : "grid-cols-2")}>
      {pleins.map((c, i) => (
        <div
          key={c.label}
          className={cn(
            "flex min-w-0 flex-col gap-1 px-4 py-3.5 @3xl:flex-1 @3xl:px-6 @3xl:py-5",
            i > 0 && `@3xl:border-l ${trait}`,
            trois
              ? i > 0 && `border-l ${trait}`
              : [i % 2 === 1 && `@max-3xl:border-l ${trait}`, i > 1 && `@max-3xl:border-t ${trait}`, pleins.length % 2 === 1 && i === pleins.length - 1 && "@max-3xl:col-span-2"],
          )}
        >
          <span className="text-[12px] text-muted-foreground @3xl:text-[13px]">{c.label}</span>
          <span className={cn("truncate text-[24px] leading-[1.1] tabular-nums tracking-mid @3xl:text-[28px] @3xl:leading-none @3xl:tracking-title", estVide(c.valeur) ? "text-faint" : "text-foreground")}>{c.valeur}</span>
          {c.note && <span className="line-clamp-2 text-[12px] leading-snug text-muted-foreground">{c.note}</span>}
        </div>
      ))}
      {vides.length > 0 &&
        (pleins.length === 0 ? (
          vides.map((c, i) => petite(c, i, true))
        ) : (
          <div className={cn("col-span-2 grid grid-cols-2 border-t @3xl:flex @3xl:w-[26%] @3xl:min-w-[230px] @3xl:flex-col @3xl:justify-center @3xl:gap-3 @3xl:border-l @3xl:border-t-0 @3xl:px-6 @3xl:py-5", trait)}>
            {vides.map((c, i) => petite(c, i, false))}
          </div>
        ))}
    </div>
  );
}

/** Icônes réseaux en SVG inline (lucide a retiré les logos de marque). */
function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  );
}
function TikTokIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 1 1-2.59-2.59c.27 0 .53.04.77.12v-3.2a5.67 5.67 0 0 0-.77-.05A5.68 5.68 0 1 0 15.54 15.4V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3a4.28 4.28 0 0 1-3.24-1.48z" />
    </svg>
  );
}
function YoutubeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z" />
      <polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02" fill="currentColor" stroke="none" />
    </svg>
  );
}
function XIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M18.9 1.5h3.3l-7.2 8.2L23.7 22.5h-6.6l-5.2-6.8-6 6.8H2.6l7.7-8.8L2.3 1.5h6.8l4.7 6.2 5.1-6.2zm-1.2 18.9h1.8L7.4 3.4H5.5l12.2 17z" />
    </svg>
  );
}
function SnapchatIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M12.206.793c.99 0 4.347.276 5.93 3.821.529 1.193.403 3.219.299 4.847l-.003.06c-.012.18-.022.345-.03.51.075.045.203.09.401.09.3-.016.659-.12 1.033-.301.165-.088.344-.104.464-.104.182 0 .359.029.509.09.45.149.734.479.734.838.015.449-.39.839-1.213 1.168-.089.029-.209.075-.344.119-.45.135-1.139.36-1.333.81-.09.224-.061.524.12.868l.015.015c.06.136 1.526 3.475 4.791 4.014.255.044.435.27.42.509 0 .075-.015.149-.045.225-.24.569-1.273.988-3.146 1.271-.059.091-.12.375-.164.57-.029.179-.074.36-.134.553-.076.271-.27.405-.555.405h-.03c-.135 0-.313-.031-.538-.074-.36-.075-.765-.135-1.273-.135-.3 0-.599.015-.913.074-.6.104-1.123.464-1.723.884-.853.599-1.826 1.288-3.294 1.288-.06 0-.119-.015-.18-.015h-.149c-1.468 0-2.427-.675-3.279-1.288-.599-.42-1.107-.779-1.707-.884-.314-.045-.629-.074-.928-.074-.54 0-.958.089-1.272.149-.211.043-.391.074-.54.074-.374 0-.523-.224-.583-.42-.061-.192-.09-.389-.135-.567-.046-.181-.105-.494-.166-.57-1.918-.222-2.95-.642-3.189-1.226-.031-.063-.052-.15-.055-.225-.015-.243.165-.465.42-.509 3.264-.54 4.73-3.879 4.791-4.02l.016-.029c.18-.345.224-.645.119-.869-.195-.434-.884-.658-1.332-.809-.121-.029-.24-.074-.346-.119-1.107-.435-1.257-.93-1.197-1.273.09-.479.674-.793 1.168-.793.146 0 .27.029.383.074.42.194.789.3 1.104.3.234 0 .384-.06.465-.105l-.046-.569c-.098-1.626-.225-3.651.307-4.837C7.392 1.077 10.739.807 11.727.807l.419-.015h.06z" />
    </svg>
  );
}

/** Construit une URL de profil à partir d'un @handle ou d'une URL déjà complète. */
function socialUrl(base: string, raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  return base + v.replace(/^@/, "").replace(/\s+/g, "");
}

export function CreatorDetail({
  name,
  onBack,
  onOpenPortal,
}: {
  name: string;
  onBack: () => void;
  onOpenPortal: (n: string) => void;
}) {
  const [c, setC] = useState<Creator | null>(null);
  // La fiche est découpée en sections (au lieu d'une très longue page) : onglets
  // « dossier » sur ordinateur, sélecteur collé sous la barre de titre sur téléphone.
  // Section choisie gardée sur l'appareil, la même pour les deux affichages.
  const iosPhone = useIosPhone();
  const assistant = useAssistant();
  const [phoneSeg, setPhoneSeg] = useStickyState("fiche-createur:section", ["suivi", "infos", "activite", "mails"] as const, "suivi");
  const segHide = (seg: typeof phoneSeg) => (phoneSeg !== seg ? "hidden" : "");
  // App iPhone : une fiche façon Contacts (components/fiche-createur-iphone.tsx) ; ce qui est long s'ouvre dans une feuille.
  const natif = estMiseEnPageIphone();
  const [feuille, setFeuille] = useState<"editoriale" | "suivi" | "rapport" | "instagram" | "tiktok" | "youtube" | "ecrire" | null>(null);
  const [inv, setInv] = useState<Inv[]>([]);
  // Montants (CA, factures) réservés aux fondateurs, comme Facturation.
  const founder = useIsFounder() === true;
  const [td, setTd] = useState<Td[]>([]);
  // Suivi, lot 1 : ses alertes et le résumé « Où on en est » (lib/useSuiviCreateur.ts).
  const suivi = useSuiviFiche(name, td);
  const [br, setBr] = useState<Br[]>([]);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [form, setForm] = useState<Coord>(() => coordOf(null));
  const [editing, setEditing] = useState(false);
  const [exclusive, setExclusive] = useState(false);
  // L'interrupteur a-t-il été changé pendant cette édition ? Sinon l'exclusivité n'est pas réécrite.
  const [exclusiveTouched, setExclusiveTouched] = useState(false);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  // Édition inline du contrat (écrit dans le blob `contractDeadlines`, partagé avec Échéances).
  const [ctEditing, setCtEditing] = useState(false);
  const [ctStart, setCtStart] = useState("");
  const [ctMonths, setCtMonths] = useState("12");
  const [ctType, setCtType] = useState("représentation");
  // Infos modifiées par le créateur lui-même (repère écrit par la base, vague 1 : noms des
  // champs, jamais les valeurs). Le repère est effacé dès l'ouverture de la fiche ; les champs
  // restent affichés pendant la visite.
  const activity = useActivityEvents("agency");
  const infosNow = infosEvents(activity.events, name, c?.id);
  const [infosVues, setInfosVues] = useState<ActivityEvent[]>([]);
  // Copie gardée pendant le rendu, avant que l'effet ci-dessous n'efface les repères.
  const infosNouvelles = infosNow.filter((e) => !infosVues.some((x) => x.id === e.id));
  if (infosNouvelles.length > 0) setInfosVues([...infosVues, ...infosNouvelles]);
  useEffect(() => {
    for (const id of new Set(infosEvents(activity.events, name, c?.id).map((e) => e.object_id))) void markActivityRead("creator", id);
  }, [activity.events, name, c?.id]);
  const champsVus = champsModifies(infosVues.map((e) => e.excerpt));

  const live = useLiveKey();
  // Chiffres du media kit comparés aux chiffres réels (« Chiffres à mettre à jour »).
  const mesures = useMesures();
  const kitControle = c?.mediakit ? controlerKit({ name: c.name, mediakit: c.mediakit, ig: c.ig, tt: c.tt, yt: c.yt }, mesures) : null;
  const bioControle = c?.mediakit ? controlerBiosKit(c.mediakit) : null;
  const [kitBusy, setKitBusy] = useState(false);
  const updateKit = async () => {
    if (!c?.id || kitBusy) return;
    setKitBusy(true);
    try {
      const r = await mettreChiffresReels(c.id, c.name);
      if (!r.ok) return toast(r.error);
      if (!r.changements.length) return toast("Media kit déjà à jour");
      const { data } = await supabase.from("creators").select("mediakit").eq("id", c.id).maybeSingle();
      if (data) setC((prev) => (prev && prev.id === c.id ? { ...prev, mediakit: (data as Pick<Creator, "mediakit">).mediakit } : prev));
      toast("Media kit mis à jour ✓");
    } finally {
      setKitBusy(false);
    }
  };
  // Lignes des factures (blob) : le CA encaissé s'affiche en HORS TAXES (choix de Marc, 2026-10-25).
  const { data: invDetails } = useAppState<Record<string, InvoiceDetailLike>>((s: AppState) => (s["invoiceDetails"] as Record<string, InvoiceDetailLike>) ?? {});
  const { data: deadlinesRemote } = useAppState<CtDeadline[]>((s: AppState) => (s["contractDeadlines"] as CtDeadline[]) ?? []);
  // Contrats de représentation enregistrés (pour l'alerte « contrat manquant »).
  const { data: repHistory } = useAppState<{ creator?: string }[]>((s: AppState) => (s["contractHistory"] as { creator?: string }[]) ?? []);
  // Contrats (les deux historiques) : « contrat de représentation signé » de la complétude.
  const { data: ctHist } = useAppState<{ brand: unknown; repr: unknown }>((s: AppState) => ({ brand: s["brandContractHistory"], repr: s["contractHistory"] }));
  // Copie locale prioritaire après enregistrement du contrat (le blob ne se
  // resynchronise qu'au prochain tick live, ~20 s) — effacée dès que le remote arrive.
  const [deadlinesLocal, setDeadlinesLocal] = useState<CtDeadline[] | null>(null);
  useEffect(() => {
    setDeadlinesLocal(null);
  }, [deadlinesRemote]);
  const deadlines = deadlinesLocal ?? deadlinesRemote;
  // Copie de l'exclusivité (repli si la colonne creators.exclu manque).
  const { data: exclusiveMap } = useAppState<Record<string, boolean>>(
    (s: AppState) => (s[EXCLU_BLOB_KEY] as Record<string, boolean>) ?? {},
  );
  // Dernière mesure PAR PLATEFORME (la fiche principale n'affiche que la
  // plateforme principale — ce bloc montre toutes celles mesurées, datées).
  const { data: engHist } = useAppState<EngEntry[]>(
    (s: AppState) => (s["engagementHistory"] as EngEntry[]) ?? [],
  );
  const perPlatform = (() => {
    const mine = (engHist ?? []).filter((h) => (h.creator ?? "").toLowerCase() === name.toLowerCase());
    const byPlat = new Map<string, EngEntry>();
    // `mine` est dans l'ordre du blob (plus récent en tête) ; à date ÉGALE on
    // garde donc la première rencontrée (`>` strict) = la plus récente.
    for (const h of mine) {
      const cur = byPlat.get(h.platform);
      if (!cur || frTime(h.date) > frTime(cur.date)) byPlat.set(h.platform, h);
    }
    return [...byPlat.values()];
  })();
  const exKey = excluKey(name);
  // Reflète l'exclusivité stockée : la colonne de la fiche, sinon la copie du blob
  // (sauf en cours d'édition, où l'utilisateur la modifie).
  useEffect(() => {
    if (!editingRef.current) setExclusive(estExclusif(c, exclusiveMap, name));
  }, [c, exclusiveMap, name]);

  // Date de fin du dernier contrat suivi (connecté à la page Échéances).
  let contractEnd: Date | null = null;
  let contractType = "";
  let contractEntry: CtDeadline | null = null;
  for (const d of deadlines ?? []) {
    if ((d.creator ?? "").toLowerCase() !== name.toLowerCase()) continue;
    const e = ctEndDate(d.start, d.months);
    if (e && (!contractEnd || e > contractEnd)) {
      contractEnd = e;
      contractType = d.type ?? "";
      contractEntry = d;
    }
  }
  const contractLeft = contractEnd ? daysUntil(contractEnd) : null;

  useEffect(() => {
    let alive = true;
    supabase.from("creators").select("*").eq("name", name).limit(1).then(({ data, error }) => {
      if (!alive) return;
      if (error) console.error("Chargement de la fiche créateur échoué:", error);
      const row = (data?.[0] as Creator) ?? null;
      setC(row);
      if (row && !editingRef.current) setForm(coordOf(row));
    });
    // Sans tenir compte des majuscules (« LÉNA TEST » = « Léna Test »), comme Reversements et creator-report.
    supabase.from("invoices").select("id,ref,party,amount,date,status").ilike("creator", name.trim().replace(/[\\%_]/g, (m) => "\\" + m)).then(({ data, error }) => { if (error) console.error("Factures créateur:", error); if (alive) setInv((data as Inv[]) ?? []); });
    // Ses tâches + celles partagées avec d'autres créateurs (todos.creators).
    void selectTodosFor<Td>(name, "id,text,done").then(({ data, error }) => { if (error) console.error("À faire créateur:", error); if (alive) setTd(data ?? []); });
    supabase.from("briefs").select("brand,deliverables,due").eq("creator", name).then(({ data, error }) => { if (error) console.error("Briefs créateur:", error); if (alive) setBr((data as Br[]) ?? []); });
    supabase.from("ideas").select("text").eq("creator", name).then(({ data, error }) => { if (error) console.error("Idées créateur:", error); if (alive) setIdeas((data as Idea[]) ?? []); });
    return () => {
      alive = false;
    };
  }, [name, live]);

  // Gardes anti double envoi (double clic sur Enregistrer).
  const [savingInfo, setSavingInfo] = useState(false);
  const [savingCt, setSavingCt] = useState(false);
  const save = async () => {
    if (savingInfo) return;
    if (!c) {
      toast("Fiche non chargée, réessaie dans un instant");
      return;
    }
    setSavingInfo(true);
    try {
      await doSave(c);
    } finally {
      setSavingInfo(false);
    }
  };
  const doSave = async (c: Creator) => {
    const patch: Partial<Creator> = { ...form };
    // Date de naissance legacy en texte libre illisible : le champ date arrive
    // vide (toISODate a renvoyé "") → on la PRÉSERVE au lieu de l'effacer.
    if (!form.birth && c.birth && !toISODate(c.birth)) delete patch.birth;
    // Exclusivité : écrite seulement si l'interrupteur a été changé, alors dans la colonne
    // (avec le reste de la fiche) ET dans la copie du blob (src/lib/creatorExclu.ts).
    const withColumn = hasExcluColumn(c);
    const ex = excluAEcrire(exclusiveTouched, exclusive, withColumn);
    if (ex.column !== null) patch.exclu = ex.column;
    const ok = await dbUpdate("creators", c.id, patch);
    if (!ok) {
      toast("Erreur, réessaie");
      return;
    }
    // Copie dans le blob agence (repli des écrans sans la colonne) : n'envoie QUE l'entrée
    // de ce créateur (fusion côté base), les autres créateurs ne sont jamais réécrits.
    if (ex.blob !== null) {
      let okEx = false;
      try {
        okEx = await mergeAppStateKey(EXCLU_BLOB_KEY, { [exKey]: ex.blob });
      } catch {
        /* réseau : la fiche est enregistrée, pas la copie */
      }
      // Lecture « colonne OU blob » : un blob resté à oui garderait l'exclusivité, ça se dit.
      if (!okEx) toast("Exclusivité non enregistrée partout, réessaie");
    }
    setExclusiveTouched(false);
    setC({ ...c, ...patch });
    setEditing(false);
    toast("Infos enregistrées ✓");
  };

  const changerLangue = async (l: "fr" | "en") => {
    if (!c || (c.lang === "en" ? "en" : "fr") === l) return;
    if (!(await dbUpdate("creators", c.id, { lang: l }))) return toast("Erreur, réessaie (le réglage de langue est-il installé ?)");
    setC({ ...c, lang: l });
    toast(l === "en" ? `L'espace de ${titleCase(name)} est en anglais ✓` : `L'espace de ${titleCase(name)} est en français ✓`);
  };

  const cancel = () => {
    if (c) setForm(coordOf(c));
    setExclusive(estExclusif(c, exclusiveMap, name));
    setExclusiveTouched(false);
    setEditing(false);
  };

  // Ouvre l'éditeur de contrat en pré-remplissant depuis l'échéance existante.
  const openCtEdit = () => {
    setCtStart(contractEntry?.start || todayISO());
    setCtMonths(String(contractEntry?.months ?? 12));
    setCtType(contractEntry?.type || "représentation");
    setCtEditing(true);
  };
  const saveContract = async () => {
    if (savingCt) return;
    const months = parseInt(ctMonths, 10);
    // Durée vide / 0 / négative : refusée (avant, retombait silencieusement sur 1 mois).
    if (!Number.isFinite(months) || months < 1) {
      toast("Indique une durée d'au moins 1 mois");
      return;
    }
    setSavingCt(true);
    try {
      await doSaveContract(months);
    } catch {
      // Relecture du blob impossible (réseau) : rien n'a été écrit.
      toast("Lecture impossible : rien n'a été enregistré, réessaie");
    } finally {
      setSavingCt(false);
    }
  };
  const doSaveContract = async (months: number) => {
    const start = ctStart || todayISO();
    // Relit le blob FRAIS : si `deadlines` n'était pas encore chargé, écrire
    // depuis l'état local effacerait toutes les échéances des autres créateurs.
    invalidateAppState();
    const list = (((await getAppState())["contractDeadlines"] as CtDeadline[]) ?? []).slice();
    const idx = contractEntry?.id ? list.findIndex((d) => d.id === contractEntry!.id) : -1;
    const entry: CtDeadline & { id: string } =
      idx >= 0
        ? { ...list[idx], id: contractEntry!.id!, creator: list[idx].creator || name, type: ctType, start, months }
        : { id: uid(), creator: name, type: ctType, start, months };
    if (idx >= 0) list[idx] = entry;
    else list.push(entry);
    // N'envoie QUE cette échéance (remplacée sur place ou ajoutée en fin, côté base).
    const ok = await listAppStateKey("contractDeadlines", [entry]);
    if (!ok) {
      toast("Erreur, réessaie");
      return;
    }
    setDeadlinesLocal(list); // reflète immédiatement (évite le doublon et l'affichage périmé)
    setCtEditing(false);
    toast("Contrat mis à jour ✓");
  };

  const copyAll = () => {
    const text = [
      titleCase(name),
      [c?.handle, c?.niche].filter(Boolean).join(" · "),
      form.email && `Mail perso : ${form.email}`,
      form.email_pro && `Mail pro : ${form.email_pro}`,
      form.instagram && `Instagram : ${form.instagram}`,
      form.tiktok && `TikTok : ${form.tiktok}`,
      form.phone && `Tél : ${form.phone}`,
      form.ville && `Ville : ${form.ville}`,
      form.address && `Adresse : ${form.address}`,
      form.siren && `SIREN : ${form.siren}`,
      form.birth && `Naissance : ${frDate(form.birth)}`,
      c?.commission && `Commission : ${c.commission}`,
    ]
      .filter(Boolean)
      .join("\n");
    navigator.clipboard?.writeText(text);
    toast("Infos copiées ✓");
  };

  // `kind` : « date », ou le clavier du téléphone pour ce champ (src/lib/inputKeyboard.ts).
  const field = (label: string, key: keyof Coord, kind?: KeyboardKind | "date") => (
    <div>
      <label htmlFor={`fiche-${key}`} className={cn("block", LIBELLE)}><TitreChamp>{label}</TitreChamp></label>
      <input
        id={`fiche-${key}`}
        type={kind === "date" ? "date" : undefined}
        {...keyboardProps(kind === "date" ? undefined : kind)}
        value={form[key] ?? ""}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
        placeholder="—"
        className={CHAMP}
      />
    </div>
  );

  // `href` : la valeur s'ouvre d'un toucher (profil Instagram ou TikTok), le bouton copie toujours.
  const aCompleter = ([
    ["Ville", form.ville], ["Téléphone", form.phone], ["Mail perso", form.email], ["Mail pro", form.email_pro], ["Instagram", form.instagram],
    ["TikTok", form.tiktok], ["Adresse", form.address], ["SIREN", form.siren], ["Naissance", form.birth],
  ] as const).filter(([, v]) => !v?.trim()).map(([l]) => l);
  const copyRow = (label: string, value: string, href?: string | null, large?: boolean) => {
    const v = value?.trim() ?? "";
    // Téléphone : les champs vides sont résumés en une ligne « À compléter » sous la liste.
    if (iosPhone && (!v || v === "—")) return null;
    const text = (
      <>
        <div className="text-[12px] text-muted-foreground"><TitreChamp>{label}</TitreChamp></div>
        <div className={cn("truncate text-sm max-md:text-[15px]", v && href && "text-primary")}>{v || "—"}</div>
      </>
    );
    return (
      <div className={cn(COPY_ROW, large && "@[34rem]:col-span-2")}>
        {v && href ? (
          <a href={href} target="_blank" rel="noreferrer" title={`Ouvrir ${label}`} className="min-w-0 flex-1">
            {text}
          </a>
        ) : (
          <div className="min-w-0">{text}</div>
        )}
        {v && (
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(v);
              toast(`${label} copié ✓`);
            }}
            className={BTN_ICONE}
            title={`Copier ${label.toLowerCase()}`}
            aria-label={`Copier ${label.toLowerCase()}`}
          >
            <Copy className="h-4 w-4" />
          </button>
        )}
      </div>
    );
  };

  // Titre de carte de la refonte : 17 px medium, sans icône.
  const sectionTitle = (title: string) => (
    <h2 className="text-[17px] font-medium leading-tight text-foreground">{title}</h2>
  );

  // Liens réseaux cliquables (depuis les @handles ou la plateforme principale).
  const platform = (c?.platform ?? "").toLowerCase();
  const socialLinks: { label: string; url: string; icon: ReactNode }[] = [];
  const ig = socialUrl("https://instagram.com/", c?.instagram || (platform.includes("insta") ? c?.handle : null));
  if (ig) socialLinks.push({ label: "Instagram", url: ig, icon: <InstagramIcon className="h-4 w-4" /> });
  const tt = socialUrl("https://www.tiktok.com/@", c?.tiktok || (platform.includes("tiktok") ? c?.handle : null));
  if (tt) socialLinks.push({ label: "TikTok", url: tt, icon: <TikTokIcon className="h-4 w-4" /> });
  if (platform.includes("youtube") && c?.handle) {
    const yt = socialUrl("https://youtube.com/@", c.handle);
    if (yt) socialLinks.push({ label: "YouTube", url: yt, icon: <YoutubeIcon className="h-4 w-4" /> });
  }
  if ((platform.includes("twitter") || platform === "x" || platform.includes(" x")) && c?.handle) {
    const xu = socialUrl("https://x.com/", c.handle);
    if (xu) socialLinks.push({ label: "X", url: xu, icon: <XIcon className="h-4 w-4" /> });
  }

  // Carte « Plateformes » : réunit lien du profil (logo cliquable) + abonnés/taux
  // issus de la DERNIÈRE mesure d'engagement (datée automatiquement au jour du calcul).
  const platCards = (() => {
    const map = new Map<string, { key: string; label: string; url: string | null; entry: EngEntry | null }>();
    for (const s of socialLinks) {
      const k = s.label.toLowerCase();
      map.set(k, { key: k, label: s.label, url: s.url, entry: null });
    }
    for (const e of perPlatform) {
      const cur = map.get(e.platform);
      if (cur) cur.entry = e;
      else map.set(e.platform, { key: e.platform, label: e.platformLabel, url: null, entry: e });
    }
    return [...map.values()];
  })();
  const platIcon = (k: string) =>
    k === "instagram" ? (
      <InstagramIcon className="h-4 w-4" />
    ) : k === "tiktok" ? (
      <TikTokIcon className="h-4 w-4" />
    ) : k === "youtube" ? (
      <YoutubeIcon className="h-4 w-4" />
    ) : k === "snapchat" ? (
      <SnapchatIcon className="h-4 w-4" />
    ) : (
      <XIcon className="h-4 w-4" />
    );

  // Cartes du haut CONNECTÉES aux dernières mesures :
  // Abonnés = cumul des dernières mesures de chaque plateforme (comme le portail) ;
  // Engagement = dernière mesure de la plateforme principale (sinon la plus récente).
  // Instagram : le chiffre du jour donné par Meta remplace la dernière mesure.
  const liveIg = c?.ig?.followers ?? 0;
  const totalFollowers = perPlatform.reduce((a, p) => a + (p.platform === "instagram" && liveIg > 0 ? 0 : numOf(p.followers)), 0) + liveIg;
  // CA encaissé HT = somme hors taxes des factures payées de ce créateur (auto, plus de saisie manuelle).
  const caEncaisse = inv.filter((i) => i.status === "payee").reduce((a, i) => a + invoiceHT(parseAmount(i.amount), invDetails?.[i.id]), 0);
  const latestMeasure = perPlatform.slice().sort((a, b) => frTime(b.date) - frTime(a.date))[0] ?? null;
  const nPlatforms = new Set([...perPlatform.map((p) => p.platform), ...(liveIg > 0 ? ["instagram"] : [])]).size;
  const followersSub =
    nPlatforms > 1
      ? `cumul ${nPlatforms} plateformes${latestMeasure ? ` · au ${latestMeasure.date}` : ""}`
      : liveIg > 0
        ? ["Instagram", c?.ig?.ok ? fmtAgo(c.ig.ok) : "Meta"].join(" · ")
        : `${perPlatform[0]?.platformLabel ?? ""} · au ${latestMeasure?.date ?? "—"}`;
  const mainEntry =
    perPlatform.length === 0
      ? null
      : (perPlatform.find((p) => isMainPlatform(c?.platform, p.platform)) ?? latestMeasure);
  // Section Infos : les cartes « du jour » des réseaux (une par réseau connu de la fiche), côte à côte.
  const carteIg = !!(c?.id && (c.ig || socialLinks.some((l) => l.label === "Instagram")));
  const carteTt = !!(c?.id && (c.tt || socialLinks.some((l) => l.label === "TikTok")));
  const carteYt = !!(c?.id && (c.yt || socialLinks.some((l) => l.label === "YouTube") || hasKitYouTube(c.mediakit)));
  const nReseaux = [carteIg, carteTt, carteYt].filter(Boolean).length;
  // Ce qui manque pour facturer juste : la commission et le contrat de représentation. Chaque
  // manque est dit dans la carte qu'il concerne (Coordonnées, Contrat).
  const cleNom = (c?.name ?? "").trim().toLowerCase();
  const commissionManquante = !c?.commission?.trim();
  const contratRepManquant = !!cleNom && !!repHistory && !repHistory.some((h) => (h.creator ?? "").trim().toLowerCase() === cleNom);
  const manque = (texte: string) => {
    const i = texte.indexOf(" : ");
    return (
      <div role="alert" className="mb-3 flex items-start gap-2.5 rounded-[12px] bg-field px-3 py-2.5 text-[13px] leading-snug text-muted-foreground">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-foreground" aria-hidden />
        <span className="min-w-0">{i < 0 ? texte : <><span className="font-medium text-foreground">{texte.slice(0, i)}</span>{texte.slice(i)}</>}</span>
      </div>
    );
  };

  // Les 4 sections de la fiche (mêmes que le sélecteur du téléphone). Toutes restent
  // montées : seule la section choisie est visible, une saisie en cours n'est pas perdue.
  // Fiche complète à X % (src/lib/ficheComplete.ts) : chaque manque mène au bon champ.
  const completude = c ? ficheCompletude(c, ctHist ? contratsSignes(ctHist.brand, ctHist.repr) : null) : null;
  const FIELD_OF: Partial<Record<ChampFiche, keyof Coord>> = { email: "email", phone: "phone", platform: "platform", commission: "commission" };
  const goToMissing = (k: ChampFiche) => {
    const f = FIELD_OF[k];
    if (f) {
      setPhoneSeg("infos");
      setEditing(true);
      // Le formulaire s'ouvre au rendu suivant : on y place le curseur ensuite.
      requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`fiche-${f}`)?.focus()));
    } else if (k === "contrat") window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "contrats" }));
    else if (k === "mediakit") window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "mediakit" }));
  };
  const completudeChip = completude && completude.pct < 100 ? (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title="Ce qui manque à la fiche"
          className={cn(
            "inline-flex h-7 items-center rounded-full px-2.5 text-[12.5px] tabular-nums transition-opacity hover:opacity-80",
            completude.pct < SEUIL_FICHE ? TONE_PILL.wait : "border border-border bg-surface text-muted-foreground",
          )}
        >
          Fiche {completude.pct} %
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(16rem,calc(100vw-2rem))] p-3 text-[13px]">
        <div className="mb-1.5 text-[14px] font-medium text-foreground">Manque</div>
        <div className="flex flex-col">
          {completude.manque.map((m) =>
            m.key === "photo" ? (
              <span key={m.key} className="px-1.5 py-1 text-muted-foreground">Photo : clique sur l'avatar</span>
            ) : (
              <button key={m.key} type="button" onClick={() => goToMissing(m.key)} className="flex items-center justify-between gap-2 rounded-md px-1.5 py-1 text-left text-foreground transition-colors hover:bg-rowhover">
                {m.label}
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-faint" />
              </button>
            ),
          )}
        </div>
      </PopoverContent>
    </Popover>
  ) : null;
  // Infos qu'il vient de modifier lui-même (le détail est dans la section Infos).
  const infosChip = champsVus.length > 0 ? (
    <button
      type="button"
      onClick={() => setPhoneSeg("infos")}
      title="Infos modifiées par le créateur"
      className={cn(PILL, "text-foreground transition-colors hover:bg-rowhover")}
    >
      <NewDot label="Nouveau" />
      <span className="truncate">Infos modifiées · {champsVus.join(", ")}</span>
    </button>
  ) : null;

  // Les champs de la fiche : dans la carte Coordonnées, ou dans une feuille sur l'app iPhone.
  const champsCoord = (
    <div className="space-y-4 pt-2">
      {/* Exclusivité (stockée côté agence) */}
      {natif ? (
        <div className="flex min-h-[52px] items-center justify-between gap-3 rounded-[16px] bg-surface px-4">
          <span className="text-[17px] text-foreground">En exclusivité</span>
          <IosSwitch label="En exclusivité" checked={exclusive} onChange={(x) => { setExclusive(x); setExclusiveTouched(true); }} />
        </div>
      ) : (
        <div className="flex min-h-[44px] items-center gap-2.5 rounded-[12px] bg-field px-3 py-2">
          <button
            type="button"
            role="switch"
            aria-checked={exclusive}
            onClick={() => {
              setExclusive((x) => !x);
              setExclusiveTouched(true);
            }}
            className={"relative h-5 w-9 shrink-0 rounded-full transition-colors " + (exclusive ? "bg-primary" : "bg-faint/40")}
            title="Basculer l'exclusivité"
          >
            <span className={"absolute top-0.5 h-4 w-4 rounded-full transition-all " + (exclusive ? "left-[18px] bg-primary-foreground" : "left-0.5 bg-white")} />
          </button>
          <span className="text-sm text-foreground">Créateur en exclusivité</span>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {field("Pseudo (@)", "handle", "handle")}
        {field("Niche", "niche")}
        {field("Plateforme", "platform")}
        <SelectField
          label="Statut"
          value={form.status ?? "actif"}
          onChange={(v) => setForm((f) => ({ ...f, status: v }))}
          options={STATUS_OPTIONS}
        />
        {field("Ville", "ville")}
        {field("Téléphone", "phone", "tel")}
        {field("Mail perso", "email", "email")}
        {field("Mail pro", "email_pro", "email")}
        {field("Instagram", "instagram", "handle")}
        {field("TikTok", "tiktok", "handle")}
        {field("Adresse", "address")}
        {field("SIREN", "siren", "numeric")}
        {field("Naissance", "birth", "date")}
        {field("Commission (%)", "commission", "decimal")}
      </div>
    </div>
  );

  const sections = (
    <>
      {/* Accompagnement : suivi éditorial, suivi du mois, rapport, journal. Grand écran : deux colonnes,
          les deux documents (fiche éditoriale, rapport du mois) face à ce que l'agence note au fil de
          l'eau (suivi du mois, journal). Écran étroit : une colonne, dans l'ordre fiche, suivi, rapport,
          journal (d'où les `order`). */}
      <div className={cn("flex min-w-0 flex-col gap-4", segHide("suivi"))}>
        <CreatorAlerts alerts={suivi.alertes} />
        <SesNouvelles creator={name} />
        <div className="flex min-w-0 flex-col gap-4 min-[90rem]:grid min-[90rem]:grid-cols-2 min-[90rem]:items-start">
          <div className="contents min-[90rem]:flex min-[90rem]:min-w-0 min-[90rem]:flex-col min-[90rem]:gap-4">
            {/* Suivi, lot 1 : où on en est (calculé), en tête de l'onglet. */}
            <div className="-order-2 min-w-0 empty:hidden"><OuOnEnEst lignes={suivi.lignes} chargement={suivi.chargement} /></div>
            <div className="order-1 min-w-0"><EditorialProfileCard name={name} /></div>
            <div className="order-3 min-w-0"><MonthlyReport name={name} agencyView /></div>
          </div>
          <div className="contents min-[90rem]:flex min-[90rem]:min-w-0 min-[90rem]:flex-col min-[90rem]:gap-4">
            {/* La mémoire du créateur : la base ne la donne qu'aux fondateurs (règle is_founder). */}
            {founder && <div className="-order-1 min-w-0"><ASavoir name={name} /></div>}
            <div className="order-2 min-w-0"><MonthlyTracking name={name} /></div>
            <div className="order-4 min-w-0"><JournalCard name={name} /></div>
          </div>
        </div>
        {c?.id && (
          <AlfredSurFiche
            contexte={`Créateur ${titleCase(name)}`}
            lien={creatorDeepLink(c.id)}
            exemple="Ex : prépare son bilan du mois"
          />
        )}
      </div>

      {/* Infos : d'abord ce qui sert à travailler (coordonnées, puis contrat et plateformes), ensuite
          les chiffres du jour de chaque réseau, côte à côte sur grand écran. */}
      <div className={cn("flex min-w-0 flex-col gap-4", segHide("infos"))}>
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
          <section className={cn(CARD, "@container xl:col-span-2")}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
              {sectionTitle("Coordonnées")}
              <div className="flex items-center gap-2">
                {c?.commission && (
                  <div className="hidden rounded-[12px] bg-field px-2.5 py-1 text-[13px] tabular-nums text-foreground sm:block">
                    Commission {c.commission}
                  </div>
                )}
                {/* (Échéance du contrat : voir la carte « Contrat » juste en dessous.) */}
                {editing ? (
                  <>
                    <button type="button" onClick={save} disabled={savingInfo} className={cn(BTN_PRIMAIRE, "h-9 rounded-[12px] px-3 text-[13px]")}>
                      <Check className="h-3.5 w-3.5" /> Enregistrer
                    </button>
                    <button type="button" onClick={cancel} className={BTN_ICONE} title="Annuler" aria-label="Annuler">
                      <X className="h-4 w-4" />
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => setEditing(true)} className={BTN_SECONDAIRE}>
                    <Pencil className="h-3.5 w-3.5" /> Modifier
                  </button>
                )}
              </div>
            </div>

            {commissionManquante && manque("Commission manquante. Ajoute-la avec « Modifier ».")}
            {editing ? (
              champsCoord
            ) : (
              <>
                <div className="grid grid-cols-1 gap-x-6 @[34rem]:grid-cols-2">
                  {copyRow("Ville", form.ville ?? "")}
                  {(!iosPhone || form.phone?.trim()) && <TelField value={form.phone} className={cn(COPY_ROW, "rounded-none")} labelClassName="text-[12px] text-muted-foreground" valueClassName="text-sm max-md:text-[15px]" />}
                  {copyRow("Mail perso", form.email ?? "")}
                  {copyRow("Mail pro", form.email_pro ?? "")}
                  {copyRow("Instagram", form.instagram ?? "", instagramUrl(form.instagram))}
                  {copyRow("TikTok", form.tiktok ?? "", tiktokUrl(form.tiktok))}
                  {copyRow("Adresse", form.address ?? "", null, true)}
                  {copyRow("SIREN", form.siren ?? "")}
                  {copyRow("Naissance", fmtDayAny(form.birth) || "—")}
                  <LigneNotifications nom={name} className={COPY_ROW} />
                </div>
                {iosPhone && aCompleter.length > 0 && (
                  <p className="mt-3 text-[13px] leading-snug text-muted-foreground">À compléter : {aCompleter.join(", ")}</p>
                )}
                <button type="button" onClick={copyAll} className={cn(BTN_SECONDAIRE, "mt-4")}>
                  <Copy className="h-3.5 w-3.5" /> Copier toutes les infos
                </button>
                {/* Langue de SON espace (créateur anglophone) : l'espace agence reste en français. */}
                {c && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                    <span className="text-[13px] text-muted-foreground"><TitreChamp lecture>Langue de son espace</TitreChamp></span>
                    <div className="flex gap-0.5 rounded-[14px] p-[3px] ring-1 ring-inset ring-border" role="group" aria-label="Langue de son espace">
                      {(["fr", "en"] as const).map((l) => {
                        const on = (c.lang === "en" ? "en" : "fr") === l;
                        return (
                          <button key={l} type="button" aria-pressed={on}
                            onClick={() => void changerLangue(l)}
                            className={cn("h-8 rounded-[11px] px-3 text-[13px] transition-colors", on ? "bg-field font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}>
                            {l === "fr" ? "Français" : "English"}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          <div className="flex min-w-0 flex-col gap-4">
            {/* Contrat — date de fin, connecté à la page Échéances */}
            <section className={cn(CARD, "@container")}>
              <div className="mb-3 flex items-center justify-between gap-3">
                {sectionTitle("Contrat")}
                {!ctEditing && (
                  <button type="button" onClick={openCtEdit} className={BTN_SECONDAIRE}>
                    <Pencil className="h-3.5 w-3.5" /> {contractEnd ? "Modifier" : "Définir"}
                  </button>
                )}
              </div>

              {contratRepManquant && manque("Pas encore de contrat. Fais-le dans Contrats.")}
              {ctEditing ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 @md:grid-cols-3">
                    <div>
                      <div className={LIBELLE}><TitreChamp>Date de début</TitreChamp></div>
                      <DateInput value={ctStart} onChange={setCtStart} className={CHAMP} />
                    </div>
                    <div>
                      <label htmlFor="fiche-ct-mois" className={cn("block", LIBELLE)}><TitreChamp>Durée (mois)</TitreChamp></label>
                      <input id="fiche-ct-mois" type="number" min={1} value={ctMonths} onChange={(e) => setCtMonths(e.target.value)} className={CHAMP} />
                    </div>
                    <div>
                      <label htmlFor="fiche-ct-type" className={cn("block", LIBELLE)}><TitreChamp>Type</TitreChamp></label>
                      <input id="fiche-ct-type" value={ctType} onChange={(e) => setCtType(e.target.value)} placeholder="représentation" className={CHAMP} />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={saveContract} disabled={savingCt} className={cn(BTN_PRIMAIRE, "h-9 rounded-[12px] px-3 text-[13px]")}>
                      <Check className="h-3.5 w-3.5" /> Enregistrer
                    </button>
                    <button type="button" onClick={() => setCtEditing(false)} className={BTN_ICONE} title="Annuler" aria-label="Annuler">
                      <X className="h-4 w-4" />
                    </button>
                    <span className="text-[12px] text-muted-foreground">Synchronisé avec la page Échéances.</span>
                  </div>
                </div>
              ) : contractEnd ? (
                <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
                  <div>
                    <div className="text-[12px] text-muted-foreground"><TitreChamp lecture>Se termine le</TitreChamp></div>
                    <div className="mt-1 text-[22px] leading-none tracking-mid tabular-nums text-foreground">{frDateShort(contractEnd)}</div>
                  </div>
                  <div>
                    <div className="text-[12px] text-muted-foreground"><TitreChamp lecture>Échéance</TitreChamp></div>
                    <div
                      className={cn(
                        "mt-0.5 text-sm font-medium",
                        contractLeft != null && contractLeft <= 30
                          ? "text-late"
                          : contractLeft != null && contractLeft <= 60
                            ? "text-amber"
                            : "text-foreground",
                      )}
                    >
                      {contractLeft == null
                        ? "—"
                        : contractLeft < 0
                          ? `Expiré depuis ${-contractLeft} j`
                          : contractLeft === 0
                            ? "Se termine aujourd'hui"
                            : `Dans ${contractLeft} j`}
                    </div>
                  </div>
                  {contractType && (
                    <div>
                      <div className="text-[12px] text-muted-foreground">Type</div>
                      <div className="mt-0.5 text-sm font-medium capitalize">{contractType}</div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-[13px] text-muted-foreground">
                  Aucun contrat renseigné. Clique sur « Définir » pour ajouter la date de fin (visible aussi dans Échéances).
                </div>
              )}
            </section>

            {/* Plateformes : une ligne par réseau. Le logo ouvre le profil ; les abonnés et le taux viennent
                de la dernière mesure d'engagement, datée au jour du calcul (Instagram : chiffre du jour). */}
            {platCards.length > 0 && (
              <section className={CARD}>
                <div className="mb-1 flex items-center justify-between gap-3">
                  {sectionTitle("Plateformes")}
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "suivi" }))}
                    className="-mr-2 inline-flex h-9 shrink-0 items-center gap-1 rounded-[12px] px-2 text-[13px] text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
                    title="Courbes d'évolution"
                  >
                    Voir l'évolution
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="divide-y divide-border">
                  {platCards.map((p) => (
                    <div key={p.key} className="flex items-center gap-3 py-3 last:pb-0">
                      {p.url ? (
                        <a
                          href={p.url}
                          target="_blank"
                          rel="noreferrer"
                          title={`Ouvrir le ${p.label} de ${titleCase(name)}`}
                          className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-field text-foreground transition-colors hover:bg-rowhover hover:text-primary"
                        >
                          {platIcon(p.key)}
                        </a>
                      ) : (
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-field text-muted-foreground">
                          {platIcon(p.key)}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[14px] font-medium text-foreground">{p.label}</div>
                        {p.key === "instagram" && liveIg > 0 ? (
                          <div className="truncate text-[12px] text-muted-foreground">Meta · {fmtAgo(c?.ig?.ok)}</div>
                        ) : (
                          p.entry && <div className="truncate text-[12px] text-muted-foreground">au {p.entry.date}</div>
                        )}
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="whitespace-nowrap text-[20px] leading-tight tabular-nums tracking-mid text-foreground">
                          {p.key === "instagram" && liveIg > 0
                            ? fmtCompact(liveIg)
                            : p.entry && numOf(p.entry.followers) > 0 ? fmtCompact(numOf(p.entry.followers)) : "—"}
                          <span className="ml-1 text-[12px] tracking-normal text-muted-foreground">abonnés</span>
                        </div>
                        {p.entry && <div className="text-[13px] tabular-nums text-muted-foreground">{p.entry.er}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>

        {c?.id && nReseaux > 0 && (
          <div className={cn("grid grid-cols-1 items-start gap-4", nReseaux >= 2 && "lg:grid-cols-2", nReseaux >= 3 && "min-[90rem]:grid-cols-3")}>
            {carteIg && (
              <InstagramCard
                creatorId={c.id}
                name={c.name}
                ig={c.ig}
                onChange={(ig) => setC((prev) => (prev ? { ...prev, ig } : prev))}
              />
            )}
            {carteTt && (
              <TikTokCard
                creatorId={c.id}
                name={c.name}
                tt={c.tt}
                onChange={(tt) => setC((prev) => (prev ? { ...prev, tt } : prev))}
              />
            )}
            {carteYt && (
              <YouTubeCard
                creatorId={c.id}
                name={c.name}
                yt={c.yt}
                onChange={(yt) => setC((prev) => (prev ? { ...prev, yt } : prev))}
                className={nReseaux === 3 ? "lg:col-span-2 min-[90rem]:col-span-1" : undefined}
              />
            )}
          </div>
        )}

        {/* Feed Instagram : ce qui marche, derniers posts, audience (même vue que « Mes stats » du créateur). */}
        {c?.ig?.feed?.length ? <IgFeedStats ig={c.ig} withKpis={false} /> : null}
      </div>

      {/* Activité : factures, tâches, briefs, idées. Deux cartes par rangée : à quatre de front, les
          lignes (marque, échéance, montant) n'avaient plus la place de se lire. */}
      <div className={cn("@container", segHide("activite"))}>
      <div className="grid grid-cols-1 items-start gap-4 @2xl:grid-cols-2">
        {founder && (
          <section className={CARD}>
            <div className="mb-1 flex items-center justify-between gap-3">
              {sectionTitle("Facturation")}
              {inv.length > 0 && <span className="rounded-full bg-field px-2 py-0.5 text-[12px] tabular-nums text-muted-foreground">{inv.length}</span>}
            </div>
            {inv.length === 0 ? (
              <div className="pt-1 text-[13px] text-muted-foreground">Aucune facture.</div>
            ) : (
              inv.map((v, i) => (
                <div key={`${v.ref}-${i}`} className="flex items-center justify-between gap-3 border-b border-border py-2.5 last:border-0">
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium">{v.party}</div>
                    <div className="truncate text-[12px] text-muted-foreground">#{v.ref}{v.date ? ` · Échéance ${v.date}` : ""}</div>
                  </div>
                  <span className="shrink-0 text-[14px] tabular-nums">{parseAmount(v.amount) > 0 ? formatEuro(parseAmount(v.amount)) : v.amount || "—"}</span>
                </div>
              ))
            )}
          </section>
        )}
        <section className={CARD}>
          <div className="mb-1 flex items-center justify-between gap-3">
            {sectionTitle(`À faire pour ${titleCase(name).split(" ")[0]}`)}
            {td.length > 0 && <span className="rounded-full bg-field px-2 py-0.5 text-[12px] tabular-nums text-muted-foreground">{td.filter((t) => !t.done).length}</span>}
          </div>
          {td.length === 0 ? (
            <div className="pt-1 text-[13px] text-muted-foreground">Rien à faire.</div>
          ) : (
            td.map((t) => (
              <div key={t.id} className="flex items-start gap-2.5 border-b border-border py-2.5 last:border-0">
                <span
                  aria-hidden
                  className={cn("mt-px grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border", t.done ? "border-primary bg-primary text-primary-foreground" : "border-input")}
                >
                  {t.done && <Check className="h-3 w-3" />}
                </span>
                <span className={cn("text-[14px] leading-snug", t.done && "text-muted-foreground line-through")}>
                  {t.done && <span className="sr-only">Fait : </span>}
                  {t.text}
                </span>
              </div>
            ))
          )}
        </section>
        <section className={CARD}>
          <div className="mb-1 flex items-center justify-between gap-3">
            {sectionTitle("Briefs")}
            {br.length > 0 && <span className="rounded-full bg-field px-2 py-0.5 text-[12px] tabular-nums text-muted-foreground">{br.length}</span>}
          </div>
          {br.length === 0 ? (
            <div className="pt-1 text-[13px] text-muted-foreground">Aucun brief.</div>
          ) : (
            br.map((b, i) => (
              <div key={`${b.brand}-${i}`} className="flex items-start justify-between gap-3 border-b border-border py-2.5 last:border-0">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-medium">{b.brand}</div>
                  {b.deliverables && <div className="truncate text-[12px] text-muted-foreground">{b.deliverables}</div>}
                </div>
                <span className="shrink-0 text-[13px] tabular-nums text-muted-foreground">{fmtDayAny(b.due) || "—"}</span>
              </div>
            ))
          )}
        </section>
        <section className={CARD}>
          <div className="mb-1 flex items-center justify-between gap-3">
            {sectionTitle("Idées de contenu")}
            {ideas.length > 0 && <span className="rounded-full bg-field px-2 py-0.5 text-[12px] tabular-nums text-muted-foreground">{ideas.length}</span>}
          </div>
          {ideas.length === 0 ? (
            <div className="pt-1 text-[13px] text-muted-foreground">Aucune idée.</div>
          ) : (
            ideas.map((x, i) => (
              <div key={`${x.text}-${i}`} className="border-b border-border py-2.5 text-[14px] leading-snug last:border-0">
                {x.text}
              </div>
            ))
          )}
        </section>
      </div>
      </div>

      {/* Mails : lien alias/libellé + boîte filtrée (statuts, messages du créateur) */}
      <div className={segHide("mails")}>
        <Suspense fallback={null}>
          <CreatorMailsAgency creator={name} suggestedAlias={c?.email_pro} className="mt-0" />
        </Suspense>
      </div>
    </>
  );

  // « Partager le lien » : l'adresse de cette fiche (son identifiant, jamais son nom). Téléphone :
  // le menu de partage ; ordinateur : copiée. Appelé dans le clic (le menu l'exige sur iPhone).
  const shareFiche = () => {
    if (!c?.id) return;
    void shareLink(absoluteDeepLink(creatorDeepLink(c.id), origineWeb()), `Fiche de ${titleCase(name)}`).then((r) => {
      if (r === "copied") toast("Lien copié");
    });
  };

  // Pastilles d'identité (statut, exclusivité, fiche complète, infos modifiées), mêmes pour les deux écrans.
  // « Actif » est le cas normal : la pastille ne s'affiche que pour un autre statut (pause, ancien…).
  const actif = !c?.status || c.status.trim().toLowerCase() === "actif";
  const statusPill = actif ? null : (
    <span className={PILL}>
      <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", statusDot(c?.status ?? null))} />
      {c?.status ? titleCase(c.status) : "Actif"}
    </span>
  );
  // Sous le nom : @ et niche en texte simple (le réseau se lit déjà dans les chiffres).
  const identite = [c?.handle, c?.niche].filter(Boolean) as string[];
  const chiffres = [
    {
      label: "Abonnés",
      valeur: (totalFollowers > 0 ? fmtCompact(totalFollowers) : Number(c?.followers) > 0 ? fmtCompact(Number(c?.followers)) : c?.followers) || "—",
      note: totalFollowers > 0 ? followersSub : undefined,
    },
    {
      label: iosPhone ? "Engagement" : "Engagement (sur les vues)",
      valeur: (mainEntry ? mainEntry.er : c?.er) || "—",
      note: mainEntry ? `${mainEntry.platformLabel} · ses statistiques au ${mainEntry.date}` : undefined,
    },
    ...(founder ? [{ label: "CA encaissé HT", valeur: caEncaisse > 0 ? formatEuro(caEncaisse) : "—" }] : []),
    { label: "Couverture", valeur: c?.reach || "—" },
  ];

  // Téléphone : les touches sous le nom (son espace, e-mail, appel, profil, évolution, partage).
  const profile = platCards.find((p) => p.url);
  const mail = (c?.email_pro || c?.email || "").trim();
  const actionsTel: { key: string; label: string; icon: ReactNode; onClick?: () => void; href?: string }[] = [
    { key: "portail", label: "Son espace", icon: <ExternalLink className="h-[19px] w-[19px]" />, onClick: () => onOpenPortal(name) },
    ...(mail ? [{ key: "mail", label: "Mail", icon: <Mail className="h-[19px] w-[19px]" />, href: `mailto:${mail}` }] : []),
    ...(telHref(c?.phone) ? [{ key: "appel", label: "Appeler", icon: <Phone className="h-[19px] w-[19px]" />, href: telHref(c?.phone) ?? undefined }] : []),
    ...(profile?.url ? [{ key: "profil", label: profile.label, icon: platIcon(profile.key), href: profile.url }] : []),
    { key: "evolution", label: "Évolution", icon: <TrendingUp className="h-[19px] w-[19px]" />, onClick: () => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "suivi" })) },
    ...(c?.id ? [{ key: "partager", label: "Partager", icon: <Share className="h-[19px] w-[19px]" />, onClick: shareFiche }] : []),
  ];
  // Trois par ligne : à six de front, les noms étaient coupés (« Son… », « Appe… »). La première
  // touche (son espace) est l'action principale de la fiche, en bleu comme sur ordinateur.
  const toucheTel = (principale: boolean) =>
    cn(
      "flex min-h-[56px] min-w-0 flex-col items-center justify-center gap-1 rounded-[14px] px-1 py-2 text-[13px] transition-colors",
      principale ? "bg-primary text-primary-foreground active:opacity-90" : "bg-field text-foreground active:bg-rowhover",
    );
  const pastilles =
    statusPill || exclusive || completudeChip || infosChip ? (
      <div className={cn("flex flex-wrap items-center gap-1.5", iosPhone ? "w-full" : "mt-3")}>
        {statusPill}
        {exclusive && <span className={PILL}>Exclusif</span>}
        {completudeChip}
        {infosChip}
      </div>
    ) : null;

  if (natif) {
    const prenom = titleCase(name).split(" ")[0];
    const aller = (vue: string) => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: vue }));
    const touches: ToucheFiche[] = [
      { key: "ecrire", label: "Écrire", icon: <MessageCircle className="h-[22px] w-[22px]" />, onClick: () => setFeuille("ecrire") },
      ...(telHref(c?.phone) ? [{ key: "appel", label: "Appeler", icon: <Phone className="h-[22px] w-[22px]" />, href: telHref(c?.phone) ?? undefined }] : []),
      ...(mail ? [{ key: "mail", label: "Mail", icon: <Mail className="h-[22px] w-[22px]" />, href: `mailto:${mail}` }] : []),
      { key: "portail", label: "Son espace", icon: <ExternalLink className="h-[22px] w-[22px]" />, onClick: () => onOpenPortal(name) },
    ];
    const menu: ActionItem[] = [
      { key: "modifier", label: "Modifier", icon: Pencil, onClick: () => { setPhoneSeg("infos"); setEditing(true); } },
      { key: "evolution", label: "Évolution", icon: TrendingUp, onClick: () => aller("suivi") },
      { key: "copier", label: "Copier ses infos", icon: Copy, onClick: copyAll },
      ...(c?.id ? [{ key: "partager", label: "Partager", icon: Share, onClick: shareFiche }] : []),
    ];
    const etat = [actif ? "" : titleCase(c?.status ?? ""), exclusive ? "En exclusivité" : "", champsVus.length ? `A modifié : ${champsVus.join(", ")}` : ""].filter(Boolean).join(" · ");
    const fin = contractLeft == null ? "" : contractLeft < 0 ? `Terminé depuis ${-contractLeft} j` : contractLeft === 0 ? "Se termine aujourd'hui" : `Dans ${contractLeft} j`;
    const lang = c?.lang === "en" ? "en" : "fr";
    const manques = (completude?.manque ?? []).filter((m) => m.key !== "photo");
    const tachesOuvertes = td.filter((t) => !t.done);
    const cocher = async (t: Td) => {
      if (!(await dbUpdate("todos", t.id, { done: true }))) return toast("Erreur, réessaie");
      setTd((l) => l.map((x) => (x.id === t.id ? { ...x, done: true } : x)));
      toast("Tâche terminée ✓", { action: { label: "Annuler", onClick: () => void dbUpdate("todos", t.id, { done: false }).then((ok) => ok && setTd((l) => l.map((x) => (x.id === t.id ? { ...x, done: false } : x)))) } });
    };
    const rienDActif = tachesOuvertes.length + br.length + ideas.length + (founder ? inv.length : 0) === 0;
    return (
      <div>
        <RetourFiche label="Créateurs" onClick={onBack} actions={<ActionMenu items={menu} label="Plus" sheetTitle={titleCase(name)} buttonClassName="grid h-11 w-11 place-items-center"><MoreHorizontal className="h-[22px] w-[22px]" /></ActionMenu>} />
        <EnTeteFiche
          photo={<AvatarUpload creatorId={c?.id} name={name} photoUrl={c?.photo_url ?? null} size={96} rounded="rounded-[28px]" onUploaded={(url) => setC((prev) => (prev ? { ...prev, photo_url: url } : prev))} />}
          nom={titleCase(name)}
          identite={identite.join(" · ")}
          etat={etat}
          touches={touches}
        />
        <div className="ios-bar sticky z-30 -mx-4 px-4 py-2" style={{ top: "calc(env(safe-area-inset-top) + 44px)" }}>
          <Tabs fullWidth size="sm" label="Section de la fiche" value={phoneSeg} onValueChange={(v) => setPhoneSeg(v as typeof phoneSeg)} items={SECTION_TABS} />
        </div>

        <div className={cn("blocs-accueil pt-2", segHide("suivi"))}>
          <ChiffresIphone items={chiffres} />
          {(kitControle?.aCorriger.length || bioControle?.perimes.length || bioControle?.anglaiseManquante) ? (
            <div className="mt-3">
              <Liste>
                {!!kitControle?.aCorriger.length && <LigneFiche icon={RefreshCw} titre={kitBusy ? "Mise à jour…" : "Mettre à jour son media kit"} detail={kitControle.aCorriger.map((l) => l.texte).join(" · ")} action onClick={() => void updateKit()} />}
                {!!(bioControle?.perimes.length || bioControle?.anglaiseManquante) && <LigneFiche icon={FileText} titre="Relire la bio du kit" detail={bioControle.perimes.length ? "Le nombre d'abonnés a changé" : "La bio anglaise manque"} onClick={() => aller("mediakit")} />}
              </Liste>
            </div>
          ) : null}
          <SesNouvelles creator={name} />
          <SuiviIphone lignes={suivi.lignes} founder={founder} />
          <JournalIphone name={name} />
          {founder && <ASavoir name={name} />}
          <Liste titre="Dossier">
            <LigneFiche sujet titre="Fiche éditoriale" onClick={() => setFeuille("editoriale")} />
            <LigneFiche sujet titre="Suivi mensuel" onClick={() => setFeuille("suivi")} />
            <LigneFiche sujet titre="Rapport du mois" onClick={() => setFeuille("rapport")} />
          </Liste>
          {founder && (
            <div className="mt-3">
              <Liste><LigneFiche titre={`Demander à ${assistant.nom}`} icon={Bot} action onClick={() => parlerAlfred(`${titleCase(name)} : `)} /></Liste>
            </div>
          )}
        </div>

        <div className={cn("blocs-accueil", segHide("infos"))}>
          {manques.length > 0 && (
            <Liste titre="À compléter" compte={manques.length}>
              {manques.map((m) => <LigneFiche key={m.key} sujet titre={m.label} onClick={() => goToMissing(m.key)} />)}
            </Liste>
          )}
          <Liste titre="Coordonnées" droite={<LienTitre onClick={() => setEditing(true)}>Modifier</LienTitre>}>
            <LigneContact label="Téléphone" valeur={form.phone} href={telHref(form.phone)} />
            <LigneContact label="Mail perso" valeur={form.email} href={form.email?.trim() ? `mailto:${form.email.trim()}` : null} />
            <LigneContact label="Mail pro" valeur={form.email_pro} href={form.email_pro?.trim() ? `mailto:${form.email_pro.trim()}` : null} />
            <LigneContact label="Instagram" valeur={form.instagram} href={instagramUrl(form.instagram)} />
            <LigneContact label="TikTok" valeur={form.tiktok} href={tiktokUrl(form.tiktok)} />
            <LigneContact label={form.address?.trim() ? "Adresse" : "Ville"} valeur={[form.address, form.ville].filter((x) => x?.trim()).join(", ")} />
            <LigneContact label="Naissance" valeur={fmtDayAny(form.birth)} />
            <LigneContact label="SIREN" valeur={form.siren} />
            {aCompleter.length > 0 && <LigneFiche titre="Ajouter une info" detail={aCompleter.join(", ")} icon={Plus} action onClick={() => setEditing(true)} />}
          </Liste>
          <Liste titre="Contrat" droite={contractEnd ? <LienTitre onClick={openCtEdit}>Modifier</LienTitre> : undefined}>
            {c?.commission?.trim() && <LigneFiche sujet titre="Commission" valeur={c.commission} />}
            {contractEnd && <LigneFiche sujet titre="Fin du contrat" valeur={frDateShort(contractEnd)} detail={[fin, contractType && titleCase(contractType)].filter(Boolean).join(" · ")} late={contractLeft != null && contractLeft < 0} />}
            {!contractEnd && <LigneFiche titre="Ajouter la fin du contrat" icon={Plus} action onClick={openCtEdit} />}
          </Liste>
          {platCards.length > 0 && (
            <Liste titre="Réseaux">
              {platCards.map((p) => {
                const abonnes = p.key === "instagram" && liveIg > 0 ? liveIg : numOf(p.entry?.followers);
                const detail = p.key === "instagram" && carteIg ? "instagram" : p.key === "tiktok" && carteTt ? "tiktok" : p.key === "youtube" && carteYt ? "youtube" : null;
                return (
                  <LigneFiche
                    key={p.key}
                    logo={platIcon(p.key)}
                    titre={p.label}
                    valeur={abonnes > 0 ? fmtCompact(abonnes) : undefined}
                    detail={[p.entry && `${p.entry.er} d'engagement`, p.key === "instagram" && liveIg > 0 ? c?.ig?.ok && `relevé ${fmtAgo(c.ig.ok)}` : p.entry && `au ${fmtDayAny(p.entry.date)}`].filter(Boolean).join(" · ") || undefined}
                    onClick={detail ? () => setFeuille(detail) : undefined}
                    href={detail ? undefined : (p.url ?? undefined)}
                  />
                );
              })}
            </Liste>
          )}
          {c && (
            <Liste titre="Son espace">
              <div className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2">
                <span className="flex items-center gap-3 text-[17px] text-foreground"><IconeTitre titre="Langue" className="h-[22px] w-[22px] shrink-0 text-muted-foreground" />Langue</span>
                <Tabs size="sm" label="Langue de son espace" value={lang} onValueChange={(l) => void changerLangue(l as "fr" | "en")} items={[{ value: "fr", label: "Français" }, { value: "en", label: "English" }]} />
              </div>
            </Liste>
          )}
        </div>

        <div className={cn("blocs-accueil", segHide("activite"))}>
          {rienDActif && <EmptyState icon={Clock} title="Aucune activité" />}
          {tachesOuvertes.length > 0 && (
            <Liste titre="À faire" compte={tachesOuvertes.length}>
              {tachesOuvertes.map((t) => <LigneACocher key={t.id} titre={t.text} cocher="Terminer" onCocher={() => cocher(t)} onOpen={() => aller("todo")} />)}
            </Liste>
          )}
          {br.length > 0 && (
            <Liste titre="Briefs" compte={br.length}>
              {br.map((b, i) => <LigneFiche key={`${b.brand}-${i}`} titre={b.brand} valeur={fmtDayAny(b.due) || undefined} detail={b.deliverables ?? undefined} onClick={() => aller("briefs")} />)}
            </Liste>
          )}
          {founder && inv.length > 0 && (
            <Liste titre="Factures" compte={inv.length}>
              {inv.map((v, i) => (
                <LigneFiche key={`${v.ref}-${i}`} titre={v.party} valeur={parseAmount(v.amount) > 0 ? formatEuro(parseAmount(v.amount)) : v.amount || undefined} detail={[v.status === "payee" ? "Payée" : v.date ? `Échéance ${fmtDayAny(v.date)}` : "", v.ref].filter(Boolean).join(" · ")} onClick={() => aller("facturation")} />
              ))}
            </Liste>
          )}
          {ideas.length > 0 && (
            <Liste titre="Idées de contenu" compte={ideas.length}>
              {ideas.map((x, i) => <LigneFiche key={`${x.text}-${i}`} titre={x.text} />)}
            </Liste>
          )}
        </div>

        <div className={cn("pt-3", segHide("mails"))}>
          <Suspense fallback={null}><CreatorMailsAgency creator={name} suggestedAlias={c?.email_pro} className="mt-0" /></Suspense>
        </div>

        {feuille === "ecrire" && <FenetreFilNouvelles creator={name} onClose={() => setFeuille(null)} />}
        {feuille === "editoriale" && <FeuilleFiche titre="Fiche éditoriale" onClose={() => setFeuille(null)}><EditorialProfileCard name={name} /></FeuilleFiche>}
        {feuille === "suivi" && <FeuilleFiche titre="Suivi mensuel" onClose={() => setFeuille(null)}><MonthlyTracking name={name} /></FeuilleFiche>}
        {feuille === "rapport" && <FeuilleFiche titre={`Rapport de ${prenom}`} onClose={() => setFeuille(null)}><MonthlyReport name={name} agencyView /></FeuilleFiche>}
        {c?.id && feuille === "instagram" && (
          <FeuilleFiche titre="Instagram" onClose={() => setFeuille(null)}>
            <InstagramCard creatorId={c.id} name={c.name} ig={c.ig} onChange={(ig) => setC((prev) => (prev ? { ...prev, ig } : prev))} />
            {c.ig?.feed?.length ? <IgFeedStats ig={c.ig} withKpis={false} /> : null}
          </FeuilleFiche>
        )}
        {c?.id && feuille === "tiktok" && <FeuilleFiche titre="TikTok" onClose={() => setFeuille(null)}><TikTokCard creatorId={c.id} name={c.name} tt={c.tt} onChange={(tt) => setC((prev) => (prev ? { ...prev, tt } : prev))} /></FeuilleFiche>}
        {c?.id && feuille === "youtube" && <FeuilleFiche titre="YouTube" onClose={() => setFeuille(null)}><YouTubeCard creatorId={c.id} name={c.name} yt={c.yt} onChange={(yt) => setC((prev) => (prev ? { ...prev, yt } : prev))} /></FeuilleFiche>}
        {editing && <FeuilleFormulaire title="Coordonnées" submitLabel="Enregistrer" disabled={savingInfo} onClose={cancel} onSubmit={(e) => { e.preventDefault(); void save(); }}>{champsCoord}</FeuilleFormulaire>}
        {ctEditing && (
          <FeuilleFormulaire title="Contrat" submitLabel="Enregistrer" disabled={savingCt} onClose={() => setCtEditing(false)} onSubmit={(e) => { e.preventDefault(); void saveContract(); }}>
            <TextField label="Début" type="date" value={ctStart} onChange={setCtStart} />
            <TextField label="Durée en mois" value={ctMonths} onChange={setCtMonths} keyboard="numeric" />
            <TextField label="Type" value={ctType} onChange={setCtType} placeholder="représentation" />
          </FeuilleFormulaire>
        )}
      </div>
    );
  }

  return (
    <div>
      {/* Ordinateur : le fil « Roster / Fiche créateur » (téléphone : la barre du haut ramène au roster). */}
      <nav aria-label="Fil d'Ariane" className={cn("ios-phone-hide mb-3 px-1 text-[14px] text-muted-foreground", iosPhone && "hidden")}>
        <button type="button" onClick={onBack} title="Retour au roster" className="transition-colors hover:text-foreground">
          Roster
        </button>
        <span aria-hidden> / </span>
        <span>Fiche créateur</span>
      </nav>

      {/* Carte d'identité : la photo, le nom et les actions ; puis les chiffres ; puis ce qui reste à corriger. */}
      <section aria-label="Identité" className="@container mb-5 rounded-[20px] border border-border bg-surface shadow-card">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3.5 p-4 md:p-6">
          <div className={cn("shrink-0 ring-1 ring-border", iosPhone ? "rounded-[16px]" : "rounded-[22px]")}>
            <AvatarUpload
              creatorId={c?.id}
              name={name}
              photoUrl={c?.photo_url ?? null}
              size={iosPhone ? 64 : 96}
              rounded={iosPhone ? "rounded-[16px]" : "rounded-[22px]"}
              onUploaded={(url) => setC((prev) => (prev ? { ...prev, photo_url: url } : prev))}
            />
          </div>
          <div className="min-w-0 flex-[1_1_0%] md:flex-[1_1_280px]">
            <h1 className="text-[28px] font-normal leading-[1.05] tracking-title text-foreground md:text-[36px]">{titleCase(name)}</h1>
            {identite.length > 0 && <div className="mt-1.5 truncate text-[15px] text-muted-foreground">{identite.join(" · ")}</div>}
            {!iosPhone && pastilles}
          </div>
          {iosPhone ? (
            pastilles
          ) : (
            <div className="flex w-full flex-wrap gap-2 self-start sm:w-auto">
              {c?.id && (
                <button type="button" onClick={shareFiche} className={cn(BTN_SECONDAIRE, "h-10 flex-1 rounded-[14px] px-3.5 text-[14px] font-normal sm:flex-none")}>
                  <Share className="h-4 w-4" /> Partager le lien
                </button>
              )}
              <button type="button" onClick={() => onOpenPortal(name)} className={cn(BTN_PRIMAIRE, "flex-1 sm:flex-none")}>
                <ExternalLink className="h-4 w-4" /> Voir son espace
              </button>
            </div>
          )}
        </div>
        {iosPhone && (
          <div className={cn("grid w-full gap-2 px-4 pb-4", actionsTel.length === 4 ? "grid-cols-2" : "grid-cols-3")}>
            {actionsTel.map((a, i) =>
              a.href ? (
                <a key={a.key} href={a.href} target={a.key === "mail" || a.key === "appel" ? undefined : "_blank"} rel="noreferrer" className={toucheTel(i === 0)}>
                  {a.icon}
                  <span className="max-w-full truncate">{a.label}</span>
                </a>
              ) : (
                <button key={a.key} type="button" onClick={a.onClick} className={toucheTel(i === 0)}>
                  {a.icon}
                  <span className="max-w-full truncate">{a.label}</span>
                </button>
              ),
            )}
          </div>
        )}
        <ChiffresFiche items={chiffres} />
        {kitControle && <KitCheckAlert controle={kitControle} onUpdate={updateKit} busy={kitBusy} ligne />}
        {bioControle && <BioCheckAlert controle={bioControle} onOpen={() => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "mediakit" }))} ligne />}
      </section>

      {/* Téléphone : un seul bloc à la fois, sélecteur collé sous la barre de titre */}
      {iosPhone && (
        <div className="ios-bar sticky z-30 -mx-4 mb-4 px-4 py-2" style={{ top: "calc(env(safe-area-inset-top) + 44px)" }}>
          <Tabs
            fullWidth
            size="sm"
            label="Section de la fiche"
            value={phoneSeg}
            onValueChange={(v) => setPhoneSeg(v as typeof phoneSeg)}
            items={SECTION_TABS}
          />
        </div>
      )}

      {/* Ordinateur : onglets « dossier » (comme Agents) ; téléphone : le sélecteur collé ci-dessus. */}
      <FolderTabs
        label="Sections de la fiche"
       
        items={SECTION_TABS}
        value={phoneSeg}
        onValueChange={(v) => setPhoneSeg(v as typeof phoneSeg)}
        phoneTabs={false}
      >
        {sections}
      </FolderTabs>
    </div>
  );
}

