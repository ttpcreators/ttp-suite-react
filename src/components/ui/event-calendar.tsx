import { CollabField, ObjectCollabLink } from "@/components/collab-links";
import { useStickyState } from "@/lib/useStickyState";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, X, Trash2, SlidersHorizontal } from "@/components/icons";
import { AddButton, Field, TextField, TextAreaField, SelectField } from "@/components/ui/form";
import { CreatorPicker } from "@/components/ui/creator-picker";
import { ConfirmDialog } from "@/components/ui/action-menu";
import { cn, titleCase } from "@/lib/utils";
import { fmtDay } from "@/lib/dates";
import { Tabs } from "@/components/ui/animated-tabs";
import { Overlay } from "@/components/mobile/ios-sheet";
import { isPhoneNow, useIsPhone } from "@/lib/iosUi";
import { useLang, useT, type Lang } from "@/lib/i18n";
import { curseurAgenda, rdvAOuvrir } from "@/lib/agendaFocus";

type T = (fr: string, vars?: Record<string, string | number>) => string;

export type Ev = {
  id: string;
  date: string; // YYYY-MM-DD
  time: string;
  title: string;
  type: string;
  who: string | null;
  description?: string | null;
  /** Création seulement : collab à relier (agence, après le SQL collab_id). Jamais écrit dans `events` tel quel. */
  collabId?: string;
  /** Idée de contenu reliée (events.idea_id, SQL 2026-12-18) : lien « Ouvrir l'idée » côté agence. */
  ideaId?: string | null;
  /** Catégorie de la puce. Par défaut "event" (vrai rendez-vous, modifiable).
   *  "brief" / "todo" / "facture" / "contrat" / "exclu" / "anniv" = échéances superposées en
   *  LECTURE SEULE (clic = navigation). */
  kind?: Kind;
};

type Kind = "event" | "brief" | "todo" | "facture" | "post" | "contrat" | "exclu" | "anniv";
/** Puces superposées : jamais modifiables ici, un clic ouvre leur page. */
export type OverlayKind = Exclude<Kind, "event">;
/** Catégories affichées seulement quand il y en a (agenda agence, pas l'espace créateur). */
const OPTIONAL_KINDS: Kind[] = ["post", "contrat", "exclu", "anniv"];

type View = "day" | "week" | "month" | "list";

const TYPE_OPTIONS = [
  { value: "call", label: "Call" },
  { value: "reunion", label: "Réunion" },
  { value: "collab", label: "Collab" },
  { value: "shoot", label: "Shoot" },
  { value: "event", label: "Event" },
  { value: "voyage", label: "Voyage" },
  { value: "deadline", label: "Deadline" },
];

// Couleur du trait de la puce, une par type de rendez-vous (seule légende de couleur).
const TYPE_BG: Record<string, string> = {
  call: "bg-blue-500",
  reunion: "bg-sky-400",
  collab: "bg-emerald-500",
  shoot: "bg-zinc-800 dark:bg-zinc-200",
  event: "bg-violet-500",
  voyage: "bg-amber-500",
  deadline: "bg-red-500",
};
function typeBg(t: string) {
  return TYPE_BG[t] ?? "bg-violet-500";
}
function typeLabel(t: string, tr: T) {
  const label = TYPE_OPTIONS.find((o) => o.value === t)?.label;
  return label ? tr(label) : t;
}

// ─── Overlays lecture seule (briefs / to-do datés) ───────────────────────────
// Une puce peut être un vrai événement (couleur = son type) OU une échéance
// dérivée d'un brief (bleu-vert) / d'une to-do (indigo), affichée en lecture seule.
function evKind(e: Ev): Kind {
  return e.kind ?? "event";
}
/** Trait de couleur d'une puce : le type pour un rendez-vous, gris pour une échéance
 *  (brief, to-do, facture, lecture seule), rose Instagram pour un post. */
function chipBg(e: Ev) {
  if (e.kind === "brief" || e.kind === "todo" || e.kind === "facture" || e.kind === "contrat" || e.kind === "exclu") return "bg-zinc-300 dark:bg-zinc-600";
  if (e.kind === "post") return "bg-pink-500";
  if (e.kind === "anniv") return "bg-yellow-400";
  return typeBg(e.type);
}
/** Libellé de catégorie (vue Semaine et Liste) : discret, la couleur est portée par le trait. */
function chipText(_e: Ev) {
  return "text-muted-foreground";
}
function chipLabel(e: Ev, t: T) {
  if (e.kind === "brief") return t("Brief");
  if (e.kind === "todo") return t("To-do");
  if (e.kind === "facture") return t("Facture");
  if (e.kind === "post") return t("Post Instagram");
  if (e.kind === "contrat") return t("Fin de contrat");
  if (e.kind === "exclu") return t("Fin d'exclu");
  if (e.kind === "anniv") return t("Anniversaire");
  return typeLabel(e.type, t);
}

const KIND_META: { id: Kind; label: string; dot: string }[] = [
  { id: "event", label: "Événements", dot: "bg-primary" },
  { id: "brief", label: "Briefs", dot: "bg-info" },
  { id: "todo", label: "To-do", dot: "bg-indigo" },
  { id: "facture", label: "Factures", dot: "bg-signal" },
  { id: "post", label: "Posts Instagram", dot: "bg-pink-500" },
  { id: "contrat", label: "Contrats", dot: "bg-zinc-400" },
  { id: "exclu", label: "Exclusivités", dot: "bg-zinc-400" },
  { id: "anniv", label: "Anniversaires", dot: "bg-yellow-400" },
];

// ─── Helpers de date (locaux, sans dépendance) ───────────────────────────────

function pad2(n: number) {
  return String(n).padStart(2, "0");
}
/** Date -> "YYYY-MM-DD" (local, pas d'UTC pour éviter le décalage). */
function toKey(d: Date) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function todayKey() {
  return toKey(new Date());
}
/** Lundi (0) → Dimanche (6) pour un Date donné. */
function mondayIndex(d: Date) {
  return (d.getDay() + 6) % 7;
}
function startOfWeek(d: Date) {
  const r = new Date(d);
  r.setDate(d.getDate() - mondayIndex(d));
  r.setHours(0, 0, 0, 0);
  return r;
}
function addDays(d: Date, n: number) {
  const r = new Date(d);
  r.setDate(d.getDate() + n);
  return r;
}

const MONTHS_FR = [
  "Janvier",
  "Février",
  "Mars",
  "Avril",
  "Mai",
  "Juin",
  "Juillet",
  "Août",
  "Septembre",
  "Octobre",
  "Novembre",
  "Décembre",
];
const DAYS_FR = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
// Espace créateur en anglais (LangProvider) : mêmes tableaux, en anglais.
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monthsOf = (lang: Lang) => (lang === "en" ? MONTHS_EN : MONTHS_FR);
const daysOf = (lang: Lang) => (lang === "en" ? DAYS_EN : DAYS_FR);

function monthTitle(d: Date, lang: Lang) {
  return `${monthsOf(lang)[d.getMonth()]} ${d.getFullYear()}`;
}
/** Séparateur de jour de la liste : « Mer. 4 nov. » (format commun des dates + jour de semaine). */
function formatListDay(key: string, lang: Lang) {
  const [y, m, dd] = key.split("-").map(Number);
  const d = new Date(y, (m ?? 1) - 1, dd ?? 1);
  const locale = lang === "en" ? "en-GB" : "fr-FR";
  const wd = d.toLocaleDateString(locale, { weekday: "short" });
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)} ${fmtDay(d, locale)}`;
}

// ─── Composant ───────────────────────────────────────────────────────────────

type Draft = {
  id: string | null;
  date: string;
  time: string;
  title: string;
  type: string;
  who: string;
  description: string;
  /** Nouvel événement : collab à relier (Planning agence). */
  collabId?: string;
  /** Idée reliée (lien « Ouvrir l'idée »), jamais réécrite par le panneau. */
  ideaId?: string | null;
  /** Lecture seule (ex. évènement partagé que l'utilisateur ne peut pas modifier). */
  readOnly?: boolean;
};

function emptyDraft(date: string): Draft {
  return { id: null, date, time: "", title: "", type: "call", who: "", description: "" };
}

/** Résultat d'un callback : false = échec (la modale reste ouverte), sinon succès. */
type CbResult = void | boolean | Promise<void | boolean>;

export function EventCalendar({
  events,
  onCreate,
  onUpdate,
  onDelete,
  onNavigate,
  creators = [],
  isReadOnly,
  fixedWho,
  navAdd = false,
  collabLinks = false,
  toolbarExtra,
  focusId = null,
  onFocusDone,
}: {
  events: Ev[];
  /** Peuvent renvoyer false (ou Promise<false>) en cas d'échec : la modale reste ouverte. */
  onCreate: (e: Omit<Ev, "id">) => CbResult;
  onUpdate: (id: string, patch: Partial<Ev>) => CbResult;
  onDelete: (id: string) => CbResult;
  /** Évènement ouvert en lecture seule (pas d'enregistrement ni de suppression). */
  isReadOnly?: (e: Ev) => boolean;
  /** « Avec qui » imposé (champ masqué, jamais vidé) : ex. espace créateur. */
  fixedWho?: string;
  /** Clic sur une échéance brief/to-do/facture (lecture seule) → navigation vers sa page. */
  onNavigate?: (kind: OverlayKind, ev: Ev) => void;
  creators?: { name: string; photo_url?: string | null }[];
  /** Téléphone : « + » dans la barre de titre pour créer un événement (Planning agence). */
  navAdd?: boolean;
  /** Champ « Collab » (Planning agence seulement, jamais l'espace créateur). */
  collabLinks?: boolean;
  /** Contrôle ajouté en tête de la ligne des filtres (ex. choix d'une créatrice). */
  toolbarExtra?: ReactNode;
  /** Rendez-vous à ouvrir (espace créateur : touché dans l'Accueil) : l'agenda se place sur
   *  son mois ou sa semaine et ouvre sa fiche, puis appelle `onFocusDone`. */
  focusId?: string | null;
  onFocusDone?: () => void;
}) {
  const t = useT();
  const phone = useIsPhone();
  const lang = useLang();
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
    return d;
  });
  // Téléphone : l'agenda en liste se lit mieux qu'une grille de mois.
  // Nouveau style (2026-12-02) : la semaine en grille horaire par défaut sur ordinateur (clé neuve :
  // tout le monde repart sur la semaine une fois), la liste au téléphone.
  const [view, setView] = useStickyState<View>("agenda:vue2", ["day", "week", "month", "list"], () => (isPhoneNow() ? "day" : "week"));
  // Vue « Semaine » mémorisée : la page rouvre sur la semaine d'aujourd'hui, pas sur celle du
  // 1er du mois (les rendez-vous du jour étaient invisibles tant qu'on ne cliquait pas « Aujourd'hui »).
  useEffect(() => {
    if (view !== "week" && view !== "day") return;
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    setCursor(view === "week" ? startOfWeek(d) : d);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false); // enregistrement / suppression en cours
  // Ouverture sur un rendez-vous (src/lib/agendaFocus.ts) : son mois (ou sa semaine), puis sa
  // fiche. Introuvable (supprimé entre-temps) : l'agenda s'ouvre simplement.
  useEffect(() => {
    if (!focusId) return;
    const e = rdvAOuvrir(events, focusId);
    if (e) {
      const c = curseurAgenda(e.date, view);
      if (c) setCursor(c);
      openEdit(e);
    }
    onFocusDone?.();
  }, [focusId]); // eslint-disable-line react-hooks/exhaustive-deps
  // Filtres de catégorie (événements / briefs / to-do) — actifs par défaut.
  const [kinds, setKinds] = useState<Record<Kind, boolean>>({ event: true, brief: true, todo: true, facture: true, post: true, contrat: true, exclu: true, anniv: true });

  const tKey = todayKey();

  // N'affiche que les catégories cochées.
  const visibleEvents = useMemo(() => events.filter((e) => kinds[evKind(e)]), [events, kinds]);

  // Regroupe les events par jour (clé YYYY-MM-DD), triés par heure.
  const byDay = useMemo(() => {
    const m = new Map<string, Ev[]>();
    for (const e of visibleEvents) {
      const arr = m.get(e.date) ?? [];
      arr.push(e);
      m.set(e.date, arr);
    }
    for (const arr of m.values()) arr.sort((a, b) => a.time.localeCompare(b.time));
    return m;
  }, [visibleEvents]);

  // « Avec qui » : le roster (photos), plus les noms déjà utilisés qui n'y sont plus.
  const whoExtra = useMemo(() => {
    const names = new Set<string>();
    for (const e of events) if (e.who && e.who !== "—") names.add(e.who);
    return [...names].sort();
  }, [events]);

  // Navigation
  function goToday() {
    const d = new Date();
    if (view === "day") {
      d.setHours(0, 0, 0, 0);
      setCursor(d);
    } else if (view === "week") {
      d.setHours(0, 0, 0, 0);
      setCursor(startOfWeek(d));
    } else {
      d.setDate(1);
      d.setHours(0, 0, 0, 0);
      setCursor(d);
    }
  }
  function shift(delta: number) {
    setCursor((c) => {
      const d = new Date(c);
      if (view === "week") d.setDate(d.getDate() + delta * 7);
      else if (view === "day") d.setDate(d.getDate() + delta);
      else {
        // Normalise au 1er du mois AVANT de décaler : avec un jour ≥ 29 (curseur
        // hérité de la vue semaine), setMonth déborderait et sauterait un mois.
        d.setDate(1);
        d.setMonth(d.getMonth() + delta);
      }
      return d;
    });
  }

  // Ouverture des modales
  function openCreate(date: string, time?: string) {
    setDraft({ ...emptyDraft(date), ...(time ? { time } : {}) });
  }
  /** Mini-calendrier : place l'agenda sur ce jour (sa semaine, son mois, ou le jour lui-même). */
  function pickDay(d: Date) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    if (view === "week") setCursor(startOfWeek(x));
    else if (view === "month") setCursor(new Date(x.getFullYear(), x.getMonth(), 1));
    else {
      setCursor(x);
      if (view === "list") setView("day");
    }
  }
  function openEdit(e: Ev) {
    setDraft({ id: e.id, date: e.date, time: e.time, title: e.title, type: e.type, who: e.who ?? "", description: e.description ?? "", ideaId: e.ideaId ?? null, readOnly: isReadOnly?.(e) ?? false });
  }
  // Un vrai événement s'édite ; une échéance brief/to-do renvoie vers sa page.
  function handleEventClick(e: Ev) {
    if (e.kind && e.kind !== "event") {
      onNavigate?.(e.kind, e);
      return;
    }
    openEdit(e);
  }
  function closeModal() {
    setDraft(null);
  }
  // La modale ne se ferme qu'après succès (undefined = succès, compat anciens appels).
  async function submit() {
    if (!draft || draft.readOnly || busy) return;
    const who = fixedWho ?? (draft.who ? draft.who : null);
    const payload = {
      date: draft.date,
      time: draft.time,
      title: draft.title.trim(),
      type: draft.type,
      who,
      description: draft.description.trim() ? draft.description.trim() : null,
    };
    setBusy(true);
    try {
      const ok = draft.id ? await onUpdate(draft.id, payload) : await onCreate(collabLinks && draft.collabId ? { ...payload, collabId: draft.collabId } : payload);
      if (ok !== false) setDraft(null);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!draft?.id || draft.readOnly || busy) return;
    setBusy(true);
    try {
      const ok = await onDelete(draft.id);
      if (ok !== false) setDraft(null);
    } finally {
      setBusy(false);
    }
  }

  // Téléphone : filtres repliés derrière un bouton, gestes de glissement.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const hiddenKinds = (Object.keys(kinds) as Kind[]).filter((k) => !kinds[k] && events.some((e) => evKind(e) === k)).length;
  const swipe = (onSwipe: (dir: 1 | -1) => void) => {
    let x0: number | null = null;
    let y0 = 0;
    return {
      onTouchStart: (ev: React.TouchEvent) => {
        x0 = ev.touches[0].clientX;
        y0 = ev.touches[0].clientY;
      },
      onTouchEnd: (ev: React.TouchEvent) => {
        if (x0 === null) return;
        const dx = ev.changedTouches[0].clientX - x0;
        const dy = ev.changedTouches[0].clientY - y0;
        x0 = null;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) onSwipe(dx < 0 ? 1 : -1);
      },
    };
  };
  const headerTitle =
    view === "week"
      ? weekRangeTitle(cursor, lang)
      : view === "day"
        ? cursor.toLocaleDateString(lang === "en" ? "en-GB" : "fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
        : monthTitle(cursor, lang);
  // Ordinateur : colonne de gauche (mini-calendrier, « Mes agendas ») et grille horaire.
  const pro = !phone;
  const marks = useMemo(() => new Set(visibleEvents.map((e) => e.date)), [visibleEvents]);
  const kindFilters = KIND_META.filter((k) => !(OPTIONAL_KINDS.includes(k.id) && !events.some((e) => evKind(e) === k.id)));

  return (
    <div className="flex flex-col gap-4">
      {/* En-tête téléphone (2026-12-02, revu) : le mois, Aujourd'hui et Filtres ; les vues en
          segments ; le bandeau des jours (glisser = semaine d'avant / d'après). */}
      {phone ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1 truncate text-[26px] font-bold capitalize leading-none tracking-tight text-foreground">
              {view === "list"
                ? t("Agenda")
                : (() => {
                    const ref = view === "week" ? addDays(startOfWeek(cursor), 3) : cursor;
                    return (
                      <>
                        {monthsOf(lang)[ref.getMonth()]} <span className="text-[17px] font-semibold text-faint">{ref.getFullYear()}</span>
                      </>
                    );
                  })()}
            </div>
            {view === "month" && (
              <>
                <button type="button" onClick={() => shift(-1)} aria-label={t("Précédent")} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface text-foreground shadow-sm ring-1 ring-border">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => shift(1)} aria-label={t("Suivant")} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface text-foreground shadow-sm ring-1 ring-border">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            )}
            {view !== "list" && view !== "month" && (
              <button type="button" onClick={goToday} className="h-9 shrink-0 rounded-full bg-surface px-3.5 text-[13px] font-semibold text-foreground shadow-sm ring-1 ring-border">
                {t("Aujourd'hui")}
              </button>
            )}
            <button
              type="button"
              onClick={() => setFiltersOpen((o) => !o)}
              aria-expanded={filtersOpen}
              aria-label={t("Filtres")}
              className={cn("relative grid h-9 w-9 shrink-0 place-items-center rounded-full shadow-sm ring-1 ring-border", filtersOpen ? "bg-foreground text-background" : "bg-surface text-foreground")}
            >
              <SlidersHorizontal className="h-4 w-4" />
              {hiddenKinds > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">{hiddenKinds}</span>}
            </button>
          </div>
          <div role="tablist" aria-label={t("Vue du calendrier")} className="grid grid-cols-4 rounded-full bg-field p-1">
            {(["day", "week", "month", "list"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => {
                  const now = new Date();
                  now.setHours(0, 0, 0, 0);
                  if (v === "week") setCursor((c) => startOfWeek(view === "day" ? c : now));
                  if (v === "day") setCursor((c) => (toKey(startOfWeek(now)) === toKey(startOfWeek(c)) ? now : new Date(c)));
                  if (v === "month") setCursor((c) => { const ref = view === "week" ? addDays(startOfWeek(c), 3) : c; return new Date(ref.getFullYear(), ref.getMonth(), 1); });
                  setView(v);
                }}
                className={cn("h-9 rounded-full text-[14px] font-semibold transition-colors", view === v ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground")}
              >
                {t(v === "day" ? "Jour" : v === "week" ? "Semaine" : v === "month" ? "Mois" : "Liste")}
              </button>
            ))}
          </div>
          {(view === "day" || view === "week") && (
            <div {...swipe((dir) => setCursor((c) => addDays(c, dir * 7)))}>
              <WeekStrip
                start={startOfWeek(cursor)}
                selected={view === "day" ? toKey(cursor) : null}
                tKey={tKey}
                marks={marks}
                onPick={(d) => {
                  setCursor(d);
                  setView("day");
                }}
              />
            </div>
          )}
        </div>
      ) : (
      <>
      {/* En-tête */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Vue Liste : pas de navigation par mois (la liste a son propre filtre À venir / Passés / Tous). */}
        {view !== "list" ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shift(-1)}
            className="grid h-8 w-8 place-items-center rounded-lg border border-border bg-surface text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
            aria-label={t("Précédent")}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => shift(1)}
            className="grid h-8 w-8 place-items-center rounded-lg border border-border bg-surface text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
            aria-label={t("Suivant")}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={goToday}
            className="h-8 rounded-lg border border-border bg-surface px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover"
          >
            {t("Aujourd'hui")}
          </button>
          <div className="ml-2 text-[18px] font-semibold capitalize text-foreground">{headerTitle}</div>
        </div>
        ) : <div />}

        {/* ViewToggle */}
        <Tabs
          size="md"
          label={t("Vue du calendrier")}
          value={view}
          onValueChange={(next) => {
            const v = next as View;
            // Mois en cours affiché : la semaine d'aujourd'hui, sinon celle du 1er du mois affiché.
            if (v === "week") setCursor((c) => { const now = new Date(); now.setHours(0, 0, 0, 0); return startOfWeek(c.getFullYear() === now.getFullYear() && c.getMonth() === now.getMonth() ? now : c); });
            // Jour : aujourd'hui s'il est dans la semaine ou le mois affiché, sinon le premier jour affiché.
            if (v === "day") setCursor((c) => { const now = new Date(); now.setHours(0, 0, 0, 0); const memeSemaine = toKey(startOfWeek(now)) === toKey(startOfWeek(c)); const memeMois = c.getFullYear() === now.getFullYear() && c.getMonth() === now.getMonth(); return memeSemaine || (view === "month" && memeMois) ? now : new Date(c); });
            // Mois : recale au 1er du mois du curseur (cohérent + pas d'overflow).
            if (v === "month") setCursor((c) => { const ref = view === "week" ? addDays(startOfWeek(c), 3) : c; return new Date(ref.getFullYear(), ref.getMonth(), 1); });
            setView(v);
          }}
          items={[
            { value: "day", label: t("Jour") },
            { value: "week", label: t("Semaine") },
            { value: "month", label: t("Mois") },
            { value: "list", label: t("Liste") },
          ]}
        />
        {pro && (
          <button type="button" onClick={() => openCreate(view === "day" ? toKey(cursor) : tKey)} className="flex h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-[13px] font-semibold text-background transition-opacity hover:opacity-90">
            + {t("Événement")}
          </button>
        )}
      </div>

      </>
      )}

      {/* Filtres de catégorie (cliquables), puis la légende des types de rendez-vous. */}
      <div className={cn("flex items-center gap-x-1 gap-y-1.5", phone ? "flex-wrap" : "flex-wrap", phone && !filtersOpen && "hidden", pro && view !== "list" && "lg:hidden")}>
        {toolbarExtra}
        {KIND_META.map((k) => {
          const on = kinds[k.id];
          const count = events.filter((e) => evKind(e) === k.id).length;
          // Posts Instagram : seulement là où il y en a (agenda agence), pas dans l'espace créateur.
          if (OPTIONAL_KINDS.includes(k.id) && !count) return null;
          return (
            <button
              key={k.id}
              type="button"
              aria-pressed={on}
              onClick={() => setKinds((s) => ({ ...s, [k.id]: !s[k.id] }))}
              className={cn(
                phone ? "flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors" : "flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors",
                on ? "border-border bg-surface text-foreground" : "border-transparent text-faint line-through decoration-faint/60 hover:text-muted-foreground",
              )}
              title={on ? t("Masquer : {label}", { label: t(k.label) }) : t("Afficher : {label}", { label: t(k.label) })}
            >
              {t(k.label)}
              <span className="tabular-nums text-faint no-underline">{count}</span>
            </button>
          );
        })}
        <span className="mx-2 h-4 w-px shrink-0 bg-border max-sm:hidden" />
        <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1", phone && "hidden")}>
          {TYPE_OPTIONS.map((o) => (
            <span key={o.value} className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
              <span className={cn("h-3 w-[3px] shrink-0 rounded-full", typeBg(o.value))} />
              {t(o.label)}
            </span>
          ))}
        </div>
      </div>

      {navAdd && phone && <AddButton navBar label={t("Événement")} onClick={() => openCreate(tKey)} />}
      <div className={cn(pro && view !== "list" && "grid items-start gap-4 lg:grid-cols-[264px_minmax(0,1fr)]")}>
        {pro && view !== "list" && (
          <aside className="hidden flex-col gap-3 lg:flex">
            <MiniMonth
              selected={view === "week" && toKey(startOfWeek(new Date())) === toKey(cursor) ? new Date() : cursor}
              tKey={tKey}
              marks={marks}
              onPick={pickDay}
            />
            {toolbarExtra && <div>{toolbarExtra}</div>}
            <div className="rounded-2xl border border-border bg-surface p-3">
              <div className="mb-1.5 px-1 text-[12px] font-semibold text-foreground">{t("Mes agendas")}</div>
              {kindFilters.map((k) => {
                const on = kinds[k.id];
                const count = events.filter((e) => evKind(e) === k.id).length;
                const p = PASTEL[k.id === "event" ? "event" : k.id] ?? PASTEL.event;
                return (
                  <button key={k.id} type="button" aria-pressed={on} onClick={() => setKinds((st) => ({ ...st, [k.id]: !st[k.id] }))} className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left text-[13px] transition-colors hover:bg-rowhover">
                    <span className={cn("grid h-4 w-4 shrink-0 place-items-center rounded border", on ? "border-foreground bg-foreground text-background" : "border-border")}>
                      {on && <span className="text-[10px] leading-none">✓</span>}
                    </span>
                    <span className={cn("h-2.5 w-2.5 shrink-0 rounded-sm border", p.card)} />
                    <span className={cn("flex-1", on ? "text-foreground" : "text-faint")}>{t(k.label)}</span>
                    <span className="text-[11px] tabular-nums text-faint">{count}</span>
                  </button>
                );
              })}
            </div>
            <div className="rounded-2xl border border-border bg-surface p-3">
              <div className="mb-1.5 px-1 text-[12px] font-semibold text-foreground">{t("Types de rendez-vous")}</div>
              <div className="flex flex-wrap gap-1.5 px-1">
                {TYPE_OPTIONS.map((o) => (
                  <span key={o.value} className={cn("rounded-md border px-2 py-0.5 text-[11px] font-medium", PASTEL[o.value]?.card, PASTEL[o.value]?.tag)}>
                    {t(o.label)}
                  </span>
                ))}
              </div>
            </div>
          </aside>
        )}
        <div className="min-w-0">
          {view === "month" &&
            (phone ? (
              // Téléphone : glisser = mois d'avant / d'après, un toucher sur un jour ouvre ce jour.
              <div {...swipe((dir) => shift(dir))}>
                <MonthView
                  cursor={cursor}
                  byDay={byDay}
                  tKey={tKey}
                  onCellClick={(key) => {
                    const [y, m, dd] = key.split("-").map(Number);
                    setCursor(new Date(y, m - 1, dd));
                    setView("day");
                  }}
                  onEventClick={handleEventClick}
                />
              </div>
            ) : (
              <MonthView cursor={cursor} byDay={byDay} tKey={tKey} onCellClick={openCreate} onEventClick={handleEventClick} />
            ))}
          {view === "week" &&
            (pro ? (
              <TimeGridView days={Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(cursor), i))} byDay={byDay} tKey={tKey} onCellClick={openCreate} onEventClick={handleEventClick} />
            ) : (
              <WeekView cursor={cursor} byDay={byDay} tKey={tKey} onCellClick={openCreate} onEventClick={handleEventClick} />
            ))}
          {view === "day" &&
            (phone ? (
              <div {...swipe((dir) => setCursor((c) => addDays(c, dir)))}>
                <TimeGridView compact days={[cursor]} byDay={byDay} tKey={tKey} onCellClick={openCreate} onEventClick={handleEventClick} />
              </div>
            ) : (
              <TimeGridView days={[cursor]} byDay={byDay} tKey={tKey} onCellClick={openCreate} onEventClick={handleEventClick} />
            ))}
          {phone && !navAdd && (
            <button
              type="button"
              onClick={() => openCreate(view === "day" ? toKey(cursor) : tKey)}
              aria-label={t("Événement")}
              className="fixed bottom-[calc(env(safe-area-inset-bottom)+92px)] right-5 z-30 grid h-14 w-14 place-items-center rounded-full bg-foreground text-[28px] font-light leading-none text-background shadow-lg active:scale-95"
            >
              +
            </button>
          )}
          {view === "list" && <ListView events={visibleEvents} onEventClick={handleEventClick} />}
        </div>
      </div>

      {draft && (
        <EventModal
          draft={draft}
          setDraft={setDraft}
          creators={creators}
          whoExtra={whoExtra}
          hideWho={fixedWho !== undefined}
          collabLinks={collabLinks}
          busy={busy}
          onSubmit={submit}
          onDelete={remove}
          onClose={closeModal}
        />
      )}
    </div>
  );
}

function weekRangeTitle(cursor: Date, lang: Lang) {
  const start = startOfWeek(cursor);
  const end = addDays(start, 6);
  const sameMonth = start.getMonth() === end.getMonth();
  const MONTHS = monthsOf(lang);
  if (sameMonth) return `${start.getDate()}–${end.getDate()} ${MONTHS[end.getMonth()]} ${end.getFullYear()}`;
  return `${start.getDate()} ${MONTHS[start.getMonth()]} – ${end.getDate()} ${MONTHS[end.getMonth()]} ${end.getFullYear()}`;
}

// ─── Vue Mois ────────────────────────────────────────────────────────────────

function MonthView({
  cursor,
  byDay,
  tKey,
  onCellClick,
  onEventClick,
}: {
  cursor: Date;
  byDay: Map<string, Ev[]>;
  tKey: string;
  onCellClick: (date: string) => void;
  onEventClick: (e: Ev) => void;
}) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const gridStart = startOfWeek(first);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const curMonth = cursor.getMonth();
  const lang = useLang();
  const t = useT();

  return (
    <div className="overflow-x-auto overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
      <div className="grid min-w-[320px] grid-cols-7 border-b border-border bg-panel sm:min-w-0">
        {daysOf(lang).map((d) => (
          <div key={d} className="px-2 py-2 text-center text-[12px] font-medium text-muted-foreground">
            {d}
          </div>
        ))}
      </div>
      <div className="grid min-w-[320px] grid-cols-7 sm:min-w-0">
        {cells.map((d, i) => {
          const key = toKey(d);
          const inMonth = d.getMonth() === curMonth;
          const isToday = key === tKey;
          const dayEvents = byDay.get(key) ?? [];
          const shown = dayEvents.slice(0, 3);
          const extra = dayEvents.length - shown.length;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onCellClick(key)}
              className={cn(
                "group relative flex min-h-[64px] flex-col items-center gap-1 border-b border-r border-border p-1.5 text-left transition-colors hover:bg-rowhover sm:min-h-[92px] sm:items-stretch md:min-h-[112px]",
                i % 7 === 6 && "border-r-0",
                i >= 35 && "border-b-0",
                (!inMonth || i % 7 >= 5) && "bg-panel/50",
                isToday && "bg-field/60",
              )}
            >
              <span
                className={cn(
                  "grid h-7 min-w-7 place-items-center rounded-full px-1 text-[13px] font-medium tabular-nums sm:h-6 sm:min-w-6 sm:self-start sm:text-[12px]",
                  inMonth ? "text-foreground" : "text-faint",
                  isToday && "bg-foreground text-background",
                )}
              >
                {d.getDate()}
              </span>
              {/* Mobile (< sm) : cellules trop étroites pour du texte → pastilles colorées (max 3 + « +n »), un tap ouvre l'événement. */}
              {shown.length > 0 && (
                <div className="flex flex-wrap items-center justify-center sm:hidden">
                  {shown.map((e) => (
                    <span
                      key={e.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`${e.time ? e.time + " · " : ""}${e.title}`}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        onEventClick(e);
                      }}
                      onKeyDown={(ev) => {
                        if (ev.key === "Enter" || ev.key === " ") {
                          ev.preventDefault();
                          ev.stopPropagation();
                          onEventClick(e);
                        }
                      }}
                      className="grid place-items-center p-1"
                      title={`${e.time ? e.time + " · " : ""}${e.title}`}
                    >
                      <span className={cn("block h-2 w-2 rounded-full", chipBg(e))} />
                    </span>
                  ))}
                  {extra > 0 && <span className="text-[9px] font-medium leading-none text-muted-foreground">+{extra}</span>}
                </div>
              )}
              <div className="hidden flex-col gap-1 sm:flex">
                {shown.map((e) => (
                  <span
                    key={e.id}
                    role="button"
                    tabIndex={0}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      onEventClick(e);
                    }}
                    onKeyDown={(ev) => {
                      if (ev.key === "Enter" || ev.key === " ") {
                        ev.preventDefault();
                        ev.stopPropagation();
                        onEventClick(e);
                      }
                    }}
                    className="relative flex items-center gap-1.5 truncate rounded-md bg-surface py-0.5 pl-2.5 pr-1.5 text-[11.5px] text-foreground ring-1 ring-border/70 transition-colors hover:bg-rowhover"
                    title={`${e.time ? e.time + " · " : ""}${e.kind && e.kind !== "event" ? `${chipLabel(e, t)} · ` : ""}${e.title}`}
                  >
                    <span aria-hidden className={cn("absolute inset-y-1 left-1 w-[3px] rounded-full", chipBg(e))} />
                    {e.time && e.time !== "—" && <span className="shrink-0 tabular-nums text-muted-foreground">{e.time}</span>}
                    {e.kind && e.kind !== "event" && !e.title.toLowerCase().startsWith(chipLabel(e, t).toLowerCase()) && (
                      <span className="shrink-0 text-muted-foreground">{chipLabel(e, t)}</span>
                    )}
                    <span className="truncate">{e.title}</span>
                  </span>
                ))}
                {extra > 0 && (
                  <span className="px-1 text-[11px] font-medium text-muted-foreground">{extra} de plus</span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Vue Semaine ─────────────────────────────────────────────────────────────

function WeekView({
  cursor,
  byDay,
  tKey,
  onCellClick,
  onEventClick,
}: {
  cursor: Date;
  byDay: Map<string, Ev[]>;
  tKey: string;
  onCellClick: (date: string) => void;
  onEventClick: (e: Ev) => void;
}) {
  const start = startOfWeek(cursor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const t = useT();
  const lang = useLang();

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-7">
      {days.map((d, i) => {
        const key = toKey(d);
        const isToday = key === tKey;
        const dayEvents = byDay.get(key) ?? [];
        return (
          <div
            key={key}
            className={cn(
              "flex flex-col rounded-2xl border bg-surface shadow-sm",
              isToday ? "border-foreground/50" : "border-border",
            )}
          >
            <button
              type="button"
              onClick={() => onCellClick(key)}
              className={cn(
                "flex items-center justify-between rounded-t-2xl border-b border-border px-3 py-2 text-left transition-colors hover:bg-rowhover",
                isToday && "bg-field",
              )}
            >
              <span className="text-[12px] font-medium text-muted-foreground">{daysOf(lang)[i]}</span>
              <span className={cn("grid h-6 min-w-6 place-items-center rounded-full px-1 text-sm font-semibold tabular-nums", isToday ? "bg-foreground text-background" : "text-foreground")}>
                {d.getDate()}
              </span>
            </button>
            <div className="flex flex-1 flex-col gap-1.5 p-2">
              {dayEvents.length === 0 && (
                <span className="px-1 py-2 text-[11px] text-faint">{t("Aucun événement")}</span>
              )}
              {dayEvents.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => onEventClick(e)}
                  className={cn("flex items-start gap-2 rounded-xl border px-2.5 py-2 text-left transition-transform active:scale-[0.99]", pastelOf(e).card)}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-medium text-foreground">{e.title}</span>
                    <span className="block truncate text-[10px] text-muted-foreground">
                      {e.time && <span className="tabular-nums">{e.time}</span>}
                      {e.time && " · "}
                      <span className={chipText(e)}>{chipLabel(e, t)}</span>
                      {e.who && ` · ${titleCase(e.who)}`}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Vue Liste ───────────────────────────────────────────────────────────────

function ListView({ events, onEventClick }: { events: Ev[]; onEventClick: (e: Ev) => void }) {
  const t = useT();
  const lang = useLang();
  const [filter, setFilter] = useStickyState("agenda:liste", ["avenir", "passe", "tous"] as const, "avenir");
  const today = todayKey();
  const groups = useMemo(() => {
    const shown = events.filter((e) =>
      filter === "tous" ? true : filter === "avenir" ? e.date >= today : e.date < today,
    );
    const sorted = [...shown].sort((a, b) => {
      if (a.date !== b.date)
        return filter === "passe" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date);
      return a.time.localeCompare(b.time);
    });
    const m = new Map<string, Ev[]>();
    for (const e of sorted) {
      const arr = m.get(e.date) ?? [];
      arr.push(e);
      m.set(e.date, arr);
    }
    return [...m.entries()];
  }, [events, filter, today]);

  const FILTERS: { id: "avenir" | "passe" | "tous"; label: string }[] = [
    { id: "avenir", label: t("À venir") },
    { id: "passe", label: t("Passés") },
    { id: "tous", label: t("Tous") },
  ];

  return (
    <div className="flex flex-col gap-4">
      <Tabs
        size="sm"
        label={t("Filtrer les événements")}
        value={filter}
        onValueChange={(v) => setFilter(v as "avenir" | "passe" | "tous")}
        items={FILTERS.map((f) => ({ value: f.id, label: f.label }))}
      />
      {groups.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-8 text-center text-sm text-muted-foreground shadow-sm">
          {filter === "passe" ? t("Aucun événement passé.") : filter === "avenir" ? t("Aucun événement à venir.") : t("Aucun événement .")}
        </div>
      ) : (
        groups.map(([date, evs]) => (
        <div key={date} className="flex flex-col gap-2">
          <div className={cn("px-1 text-[13px] font-semibold capitalize", date === today ? "text-foreground" : "text-muted-foreground")}>
            {formatListDay(date, lang)}
          </div>
          {evs.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => onEventClick(e)}
              className={cn("flex w-full items-start gap-3 rounded-2xl border px-4 py-3 text-left transition-transform active:scale-[0.99]", pastelOf(e).card)}
            >
              <span className={cn("w-11 shrink-0 pt-0.5 tabular-nums", e.time ? "text-[13px] font-semibold text-foreground" : "text-[11px] text-muted-foreground")}>{e.time || t("Journée")}</span>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-[11px] font-semibold", pastelOf(e).tag)}>{chipLabel(e, t)}</span>
                <span className="block truncate text-[15px] font-semibold text-foreground">{e.title}</span>
                {(e.who || e.description) && (
                  <span className="block truncate text-[12px] text-muted-foreground">{[e.who ? titleCase(e.who) : "", e.description ?? ""].filter(Boolean).join(" · ")}</span>
                )}
              </span>
            </button>
          ))}
        </div>
        ))
      )}
    </div>
  );
}

// ─── Modale (création / édition) ─────────────────────────────────────────────

function EventModal({
  draft,
  setDraft,
  creators,
  whoExtra,
  hideWho = false,
  collabLinks = false,
  busy = false,
  onSubmit,
  onDelete,
  onClose,
}: {
  draft: Draft;
  setDraft: (d: Draft) => void;
  creators: { name: string; photo_url?: string | null }[];
  whoExtra: string[];
  hideWho?: boolean;
  collabLinks?: boolean;
  busy?: boolean;
  onSubmit: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const isEdit = draft.id !== null;
  const ro = !!draft.readOnly;
  const canSave = !ro && !busy && draft.title.trim().length > 0 && draft.date.length > 0;
  const [showConfirm, setShowConfirm] = useState(false);
  const t = useT();
  const typeOptions = TYPE_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }));

  return (
    <Overlay className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClose={onClose}>
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) onSubmit();
        }}
        className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-sm"
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="text-sm font-semibold text-foreground">
            {ro ? t("Détail de l'événement") : isEdit ? t("Modifier l'événement") : t("Nouvel événement")}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-7 w-7 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
            aria-label={t("Fermer")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {ro && (
          <div className="mb-3 rounded-lg bg-panel px-3 py-2 text-[12px] text-muted-foreground">
            {t("Événement partagé avec plusieurs personnes : seule l'agence peut le modifier.")}
          </div>
        )}
        {/* fieldset désactivé = champs non modifiables en lecture seule */}
        <fieldset disabled={ro} className={cn("flex min-w-0 flex-col gap-3", ro && "pointer-events-none")}>
          <TextField
            label={t("Titre")}
            value={draft.title}
            onChange={(v) => setDraft({ ...draft, title: v })}
            placeholder={t("Intitulé de l'événement")}
            mentions={hideWho ? undefined : creators}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField
              label={t("Date")}
              type="date"
              value={draft.date}
              onChange={(v) => setDraft({ ...draft, date: v })}
            />
            <TextField
              label={t("Heure")}
              type="time"
              value={draft.time === "—" ? "" : draft.time}
              onChange={(v) => setDraft({ ...draft, time: v })}
            />
          </div>
          <div className={cn("grid grid-cols-1 gap-3", !hideWho && "sm:grid-cols-2")}>
            <SelectField
              label={t("Type")}
              value={draft.type}
              onChange={(v) => setDraft({ ...draft, type: v })}
              options={typeOptions}
            />
            {!hideWho && (
              <Field label={t("Avec qui")}>
                <CreatorPicker
                  ariaLabel={t("Avec qui")}
                  value={draft.who === "—" ? "" : draft.who}
                  onChange={(v) => setDraft({ ...draft, who: v })}
                  creators={creators}
                  extraNames={whoExtra}
                />
              </Field>
            )}
            {collabLinks && !draft.readOnly && (
              draft.id ? (
                <ObjectCollabLink table="events" id={draft.id} creator={(draft.who ?? "").split(",")[0]?.trim() || null} withLabel />
              ) : (
                <CollabField value={draft.collabId ?? ""} onChange={(v) => setDraft({ ...draft, collabId: v || undefined })} creator={(draft.who ?? "").split(",")[0]?.trim() || null} />
              )
            )}
            {collabLinks && draft.ideaId && (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "ideas" }))}
                className="self-start rounded-full border border-border px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover"
              >
                Ouvrir l'idée
              </button>
            )}
          </div>
          <TextAreaField
            label={t("Description / commentaire")}
            value={draft.description}
            onChange={(v) => setDraft({ ...draft, description: v })}
            mentions={hideWho ? undefined : creators}
            placeholder={t("Notes, ordre du jour, lien visio… (synchronisé avec Google Agenda)")}
          />
        </fieldset>

        <div className="mt-5 flex items-center justify-between gap-2">
          {isEdit && !ro ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowConfirm(true)}
              className="flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-[12px] font-medium text-destructive transition-colors hover:bg-rowhover"
            >
              <Trash2 className="h-3.5 w-3.5" /> {t("Supprimer")}
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-border bg-surface px-4 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
            >
              {ro ? t("Fermer") : t("Annuler")}
            </button>
            {!ro && (
              <button
                type="submit"
                disabled={!canSave}
                className="rounded-full bg-primary px-5 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {busy ? t("Enregistrement…") : t("Enregistrer")}
              </button>
            )}
          </div>
        </div>
        {showConfirm && (
          <ConfirmDialog
            title={t("Supprimer l'événement")}
            message={t("Cette action est irréversible.")}
            confirmLabel={t("Supprimer définitivement")}
            danger
            onCancel={() => setShowConfirm(false)}
            onConfirm={() => {
              setShowConfirm(false);
              onDelete();
            }}
          />
        )}
      </form>
    </Overlay>
  );
}

// ─── Style « calendrier pro » (demande de Marc, 2026-12-02) ──────────────────
// Grille horaire (Jour / Semaine) façon agenda : cartes pastel par type, ligne de l'heure
// actuelle, mini-calendrier et « Mes agendas » à gauche (ordinateur).

/** Carte pastel d'un rendez-vous ou d'une échéance : fond doux, pastille et texte de la même famille. */
const PASTEL: Record<string, { card: string; tag: string }> = {
  call: { card: "bg-blue-50 border-blue-200/70 dark:bg-blue-500/10 dark:border-blue-400/20", tag: "text-blue-700 dark:text-blue-300" },
  reunion: { card: "bg-sky-50 border-sky-200/70 dark:bg-sky-500/10 dark:border-sky-400/20", tag: "text-sky-700 dark:text-sky-300" },
  collab: { card: "bg-emerald-50 border-emerald-200/70 dark:bg-emerald-500/10 dark:border-emerald-400/20", tag: "text-emerald-700 dark:text-emerald-300" },
  shoot: { card: "bg-zinc-100 border-zinc-200 dark:bg-zinc-500/15 dark:border-zinc-400/20", tag: "text-zinc-700 dark:text-zinc-300" },
  event: { card: "bg-violet-50 border-violet-200/70 dark:bg-violet-500/10 dark:border-violet-400/20", tag: "text-violet-700 dark:text-violet-300" },
  voyage: { card: "bg-amber-50 border-amber-200/70 dark:bg-amber-500/10 dark:border-amber-400/20", tag: "text-amber-700 dark:text-amber-300" },
  deadline: { card: "bg-red-50 border-red-200/70 dark:bg-red-500/10 dark:border-red-400/20", tag: "text-red-700 dark:text-red-300" },
  brief: { card: "bg-teal-50 border-teal-200/70 dark:bg-teal-500/10 dark:border-teal-400/20", tag: "text-teal-700 dark:text-teal-300" },
  todo: { card: "bg-indigo-50 border-indigo-200/70 dark:bg-indigo-500/10 dark:border-indigo-400/20", tag: "text-indigo-700 dark:text-indigo-300" },
  facture: { card: "bg-green-50 border-green-200/70 dark:bg-green-500/10 dark:border-green-400/20", tag: "text-green-700 dark:text-green-300" },
  post: { card: "bg-pink-50 border-pink-200/70 dark:bg-pink-500/10 dark:border-pink-400/20", tag: "text-pink-700 dark:text-pink-300" },
  contrat: { card: "bg-zinc-100 border-zinc-200 dark:bg-zinc-500/15 dark:border-zinc-400/20", tag: "text-zinc-700 dark:text-zinc-300" },
  exclu: { card: "bg-zinc-100 border-zinc-200 dark:bg-zinc-500/15 dark:border-zinc-400/20", tag: "text-zinc-700 dark:text-zinc-300" },
  anniv: { card: "bg-yellow-50 border-yellow-200/70 dark:bg-yellow-500/10 dark:border-yellow-400/20", tag: "text-yellow-800 dark:text-yellow-300" },
};
function pastelOf(e: Ev) {
  const k = e.kind && e.kind !== "event" ? e.kind : e.type;
  return PASTEL[k] ?? PASTEL.event;
}

const HOUR_START = 7;
const HOUR_END = 22;
const HOUR_PX = 80;

/** « 14:30 » → minutes depuis minuit, null sans heure lisible. */
function minutesOf(time: string): number | null {
  const m = /^(\d{1,2})[:hH](\d{2})?/.exec(time.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mn = Number(m[2] ?? 0);
  return h >= 0 && h < 24 && mn < 60 ? h * 60 + mn : null;
}

/** Colonnes côte à côte pour les rendez-vous qui se chevauchent (durée affichée : 1 h). */
function layoutDay(evs: Ev[]): { e: Ev; top: number; col: number; cols: number }[] {
  const timed = evs
    .map((e) => ({ e, m: minutesOf(e.time) }))
    .filter((x): x is { e: Ev; m: number } => x.m !== null)
    .sort((a, b) => a.m - b.m);
  const out: { e: Ev; top: number; col: number; cols: number }[] = [];
  let cluster: { e: Ev; m: number; col: number }[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((c) => c.col + 1));
    for (const c of cluster) out.push({ e: c.e, top: c.m, col: c.col, cols });
    cluster = [];
  };
  for (const x of timed) {
    if (cluster.length && x.m >= clusterEnd) flush();
    const used = new Set(cluster.filter((c) => c.m + 60 > x.m).map((c) => c.col));
    let col = 0;
    while (used.has(col)) col++;
    cluster.push({ ...x, col });
    clusterEnd = Math.max(clusterEnd, x.m + 60);
  }
  if (cluster.length) flush();
  return out;
}

function TimeGridView({
  days,
  byDay,
  tKey,
  onCellClick,
  onEventClick,
  compact = false,
}: {
  /** Téléphone : gouttière étroite, heures « 9h », pas de défilement interne (la page défile). */
  compact?: boolean;
  days: Date[];
  byDay: Map<string, Ev[]>;
  tKey: string;
  onCellClick: (date: string, time?: string) => void;
  onEventClick: (e: Ev) => void;
}) {
  const t = useT();
  const lang = useLang();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const hours = Array.from({ length: HOUR_END - HOUR_START + 1 }, (_, i) => HOUR_START + i);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const nowTop = ((nowMin - HOUR_START * 60) / 60) * (compact ? 76 : HOUR_PX);
  const showNow = days.some((d) => toKey(d) === tKey) && nowMin >= HOUR_START * 60 && nowMin <= HOUR_END * 60;
  const nowLabel = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  const hourPx = compact ? 76 : HOUR_PX;
  const cols = `${compact ? 44 : 56}px repeat(${days.length}, minmax(0, 1fr))`;
  const allDay = days.map((d) => (byDay.get(toKey(d)) ?? []).filter((e) => minutesOf(e.time) === null));
  const hasAllDay = allDay.some((l) => l.length);

  return (
    <div className={cn("overflow-hidden border-border bg-surface", compact ? "rounded-[22px] border shadow-sm" : "rounded-2xl border")}>
      {/* En-têtes des jours (pas pour un seul jour : la date est déjà au-dessus) */}
      <div className={cn("grid border-b border-border", days.length === 1 && "hidden")} style={{ gridTemplateColumns: cols }}>
        <div className="flex items-end justify-center pb-2 text-[10px] text-faint">GMT+1</div>
        {days.map((d) => {
          const key = toKey(d);
          const isToday = key === tKey;
          return (
            <button key={key} type="button" onClick={() => onCellClick(key)} className="flex items-center justify-center gap-1.5 border-l border-border py-3 text-[13px] transition-colors hover:bg-rowhover">
              <span className={cn("font-medium", isToday ? "text-foreground" : "text-muted-foreground")}>{daysOf(lang)[mondayIndex(d)]}</span>
              <span className={cn("grid h-6 min-w-6 place-items-center rounded-full px-1 text-[12px] font-semibold tabular-nums", isToday ? "bg-foreground text-background" : "bg-field text-foreground")}>{d.getDate()}</span>
            </button>
          );
        })}
      </div>

      {/* Toute la journée : échéances sans heure (briefs, to-do, factures…) */}
      {hasAllDay && (
        <div className="grid border-b border-border" style={{ gridTemplateColumns: cols }}>
          <div className="flex items-start justify-center pt-2 text-[10px] leading-tight text-faint">{t("Journée")}</div>
          {allDay.map((list, i) => (
            <div key={i} className="flex min-w-0 flex-col gap-1 border-l border-border p-1.5">
              {list.slice(0, 3).map((e) => (
                <button key={e.id} type="button" onClick={() => onEventClick(e)} className={cn("truncate rounded-md border px-1.5 py-1 text-left text-[11px] font-medium text-foreground", pastelOf(e).card)} title={`${chipLabel(e, t)} · ${e.title}`}>
                  <span className={cn("mr-1", pastelOf(e).tag)}>{chipLabel(e, t)}</span>
                  {e.title}
                </button>
              ))}
              {list.length > 3 && <span className="px-1 text-[10px] text-faint">+{list.length - 3}</span>}
            </div>
          ))}
        </div>
      )}

      {/* Grille horaire */}
      <div className={cn(!compact && "max-h-[70vh] overflow-y-auto")}>
        <div className="relative grid" style={{ gridTemplateColumns: cols, height: (HOUR_END - HOUR_START) * hourPx }}>
          <div className="relative">
            {hours.slice(0, -1).map((h) => (
              <div key={h} className="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums text-faint" style={{ top: (h - HOUR_START) * hourPx }}>
                {h > HOUR_START ? (compact ? `${h}h` : `${h}:00`) : ""}
              </div>
            ))}
          </div>
          {days.map((d) => {
            const key = toKey(d);
            const placed = layoutDay(byDay.get(key) ?? []);
            return (
              <div key={key} className={cn("relative border-l border-border", key === tKey && "bg-field/40")}>
                {hours.slice(0, -1).map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-label={`${key} ${h}:00`}
                    onClick={() => onCellClick(key, `${pad2(h)}:00`)}
                    className="absolute inset-x-0 border-t border-border/60 transition-colors hover:bg-rowhover/60"
                    style={{ top: (h - HOUR_START) * hourPx, height: hourPx }}
                  />
                ))}
                {placed.map(({ e, top, col, cols: n }) => {
                  const y = Math.max(0, ((top - HOUR_START * 60) / 60) * hourPx);
                  const p = pastelOf(e);
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => onEventClick(e)}
                      className={cn("absolute flex flex-col overflow-hidden rounded-xl border text-left shadow-sm transition-transform hover:z-10 hover:-translate-y-px", compact ? "py-2 pl-3 pr-2" : "p-2", p.card)}
                      style={{ top: y + 2, height: hourPx - 4, left: `calc(${(col / n) * 100}% + 3px)`, width: `calc(${100 / n}% - 6px)` }}
                    >
                      {compact && <span aria-hidden className={cn("absolute inset-y-2 left-1 w-[3px] rounded-full bg-current opacity-60", p.tag)} />}
                      <span className={cn("truncate font-semibold", compact ? "text-[11px]" : "text-[10px]", p.tag)}>
                        {chipLabel(e, t)} · <span className="tabular-nums">{e.time}</span>
                      </span>
                      <span className={cn("mt-0.5 font-semibold leading-snug text-foreground", compact ? "line-clamp-1 text-[14px]" : n > 1 ? "line-clamp-1 text-[12px]" : "line-clamp-2 text-[12px]")}>{e.title}</span>
                      {e.description && n === 1 && !compact && <span className="mt-0.5 truncate text-[10px] text-muted-foreground">{e.description}</span>}
                      {(e.who || (compact && e.description)) && (
                        <span className={cn("mt-auto flex min-w-0 items-center gap-1 text-muted-foreground", compact ? "text-[12px]" : "text-[10px]")}>
                          {e.who && <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-surface text-[8px] font-semibold text-foreground ring-1 ring-border">{titleCase(e.who).charAt(0)}</span>}
                          <span className="truncate">{[e.who ? titleCase(e.who) : "", compact && n === 1 ? e.description ?? "" : ""].filter(Boolean).join(" · ")}</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
          {/* Heure actuelle */}
          {showNow && (
            <div className="pointer-events-none absolute inset-x-0 z-20 flex items-center" style={{ top: nowTop }}>
              <span className="ml-1 rounded-full bg-foreground px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-background">{nowLabel}</span>
              <span className="h-px flex-1 bg-foreground" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Mini-calendrier du mois (colonne de gauche) : un clic place l'agenda sur ce jour. */
function MiniMonth({ selected, tKey, marks, onPick }: { selected: Date; tKey: string; marks: Set<string>; onPick: (d: Date) => void }) {
  const lang = useLang();
  const t = useT();
  const [month, setMonth] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1));
  useEffect(() => setMonth(new Date(selected.getFullYear(), selected.getMonth(), 1)), [selected]);
  const first = startOfWeek(month);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(first, i));
  const selKey = toKey(selected);
  return (
    <div className="rounded-2xl border border-border bg-surface p-3">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))} aria-label={t("Précédent")} className="grid h-7 w-7 place-items-center rounded-lg border border-border text-muted-foreground hover:bg-rowhover">
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <span className="text-[13px] font-semibold capitalize text-foreground">{monthTitle(month, lang)}</span>
        <button type="button" onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))} aria-label={t("Suivant")} className="grid h-7 w-7 place-items-center rounded-lg border border-border text-muted-foreground hover:bg-rowhover">
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-[10px] font-medium uppercase text-faint">
        {daysOf(lang).map((d) => (
          <span key={d} className="py-1">{d.slice(0, 2)}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center">
        {cells.map((d) => {
          const key = toKey(d);
          const out = d.getMonth() !== month.getMonth();
          const isSel = key === selKey;
          const isToday = key === tKey;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onPick(d)}
              className={cn(
                "relative mx-auto grid h-8 w-8 place-items-center rounded-full text-[12px] tabular-nums transition-colors",
                isSel ? "bg-foreground font-semibold text-background" : isToday ? "font-semibold text-foreground ring-1 ring-foreground/30" : out ? "text-faint" : "text-foreground hover:bg-rowhover",
              )}
            >
              {d.getDate()}
              {marks.has(key) && !isSel && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-muted-foreground" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Téléphone : les 7 jours de la semaine en pastilles (point = jour occupé), un toucher ouvre ce jour. */
function WeekStrip({ start, selected, tKey, marks, onPick }: { start: Date; selected: string | null; tKey: string; marks: Set<string>; onPick: (d: Date) => void }) {
  const lang = useLang();
  return (
    <div className="grid grid-cols-7 gap-1">
      {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((d, i) => {
        const key = toKey(d);
        const isSel = key === selected;
        const isToday = key === tKey;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onPick(d)}
            className={cn("flex flex-col items-center gap-1 rounded-2xl py-2 transition-colors", isSel ? "bg-foreground text-background" : "bg-surface text-foreground")}
          >
            <span className={cn("text-[11px] font-medium", isSel ? "text-background/70" : "text-muted-foreground")}>{daysOf(lang)[i].slice(0, 3)}</span>
            <span className={cn("text-[16px] font-semibold tabular-nums", isToday && !isSel && "underline decoration-2 underline-offset-4")}>{d.getDate()}</span>
            <span className={cn("h-1 w-1 rounded-full", marks.has(key) ? (isSel ? "bg-background" : "bg-muted-foreground") : "bg-transparent")} />
          </button>
        );
      })}
    </div>
  );
}
