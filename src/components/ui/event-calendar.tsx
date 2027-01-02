import type { Teinte } from "@/lib/teintes";
import { useIntent } from "@/lib/openIntent";
import { CollabField, ObjectCollabLink } from "@/components/collab-links";
import { useStickyState } from "@/lib/useStickyState";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, X, Trash2, SlidersHorizontal } from "@/components/icons";
import { AddButton, FeuilleFormulaire, Field, TextField, TextAreaField, SelectField } from "@/components/ui/form";
import { CreatorPicker } from "@/components/ui/creator-picker";
import { ConfirmDialog } from "@/components/ui/action-menu";
import { cn, titleCase } from "@/lib/utils";
import { fmtDay } from "@/lib/dates";
import { finAbsence } from "@/lib/nouvelles";
import { teinteRdv, traitRdv } from "@/lib/couleurRdv";
import { Tabs } from "@/components/ui/animated-tabs";
import { Overlay, useIosPhone } from "@/components/mobile/ios-sheet";
import { lireRdv } from "@/lib/phraseRdv";
import { contexte, lireRdvPrepare, type RdvPrepare } from "@/lib/programmer";
import { agendaPossible, ajouterAgenda } from "@/lib/agendaDb";
import { buildDeepLink } from "@/lib/deepLink";
import { PhoneDropdown } from "@/components/ui/phone-dropdown";
import { isPhoneNow, useIsPhone } from "@/lib/iosUi";
import { useLang, useT, type Lang } from "@/lib/i18n";
import { curseurAgenda, curseurPourVue, rdvAOuvrir } from "@/lib/agendaFocus";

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
   *  "brief" / "publication" / "todo" / "facture" / "contrat" / "exclu" / "anniv" = échéances superposées en
   *  LECTURE SEULE (clic = navigation). */
  kind?: Kind;
};

type Kind = "event" | "brief" | "publication" | "todo" | "facture" | "post" | "contrat" | "exclu" | "anniv";
/** Puces superposées : jamais modifiables ici, un clic ouvre leur page. */
export type OverlayKind = Exclude<Kind, "event">;
/** Catégories affichées seulement quand il y en a (agenda agence, pas l'espace créateur). */
const OPTIONAL_KINDS: Kind[] = ["publication", "post", "contrat", "exclu", "anniv"];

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
  if (e.kind === "post" || e.kind === "publication") return "bg-stage-publication";
  if (e.kind === "anniv") return "bg-yellow-400";
  return traitRdv(e.type);
}
/** Téléphone : tout le bloc prend la couleur de son trait, comme dans Calendrier sur iPhone. */
const TEINTE_ECHEANCE: Partial<Record<Kind, Teinte>> = { todo: "indigo", brief: "cyan", facture: "vert", contrat: "rouge", exclu: "rouge", post: "rose", publication: "rose", anniv: "orange" };
const blocVif = (e: Ev) => `rdv-vif t-${TEINTE_ECHEANCE[evKind(e)] ?? teinteRdv(e.type)}`;
/** Libellé de catégorie (vue Semaine et Liste) : discret, la couleur est portée par le trait. */
function chipText(_e: Ev) {
  return "text-muted-foreground";
}
function chipLabel(e: Ev, t: T) {
  if (e.kind === "brief") return t("Brief");
  if (e.kind === "publication") return t("Publication");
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
  { id: "publication", label: "Publications", dot: "bg-stage-publication" },
  { id: "todo", label: "To-do", dot: "bg-indigo" },
  { id: "facture", label: "Factures", dot: "bg-signal" },
  { id: "post", label: "Posts Instagram", dot: "bg-stage-publication" },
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
  const [kinds, setKinds] = useState<Record<Kind, boolean>>({ event: true, brief: true, publication: true, todo: true, facture: true, post: true, contrat: true, exclu: true, anniv: true });

  const tKey = todayKey();

  // N'affiche que les catégories cochées.
  const visibleEvents = useMemo(() => events.filter((e) => kinds[evKind(e)]), [events, kinds]);

  // Regroupe les events par jour (clé YYYY-MM-DD), triés par heure.
  const byDay = useMemo(() => {
    const m = new Map<string, Ev[]>();
    for (const e of visibleEvents) {
      // Une absence occupe chaque jour, jusqu'au dernier.
      const fin = finAbsence(e.description);
      for (let j = e.date, n = 0; n === 0 || (j <= fin && n < 366); n++) {
        const arr = m.get(j) ?? [];
        arr.push(e);
        m.set(j, arr);
        j = toKey(addDays(new Date(`${j}T12:00:00`), 1));
      }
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
  // Sans données : formulaire vide. Avec : préparé depuis un contact, une collab, un mail ou une tâche.
  useIntent("event:new", (data) => {
    const r = Object.fromEntries(Object.entries(lireRdvPrepare(data)).filter(([, v]) => v)) as RdvPrepare;
    setDraft({ ...emptyDraft(r.date ?? tKey), ...r });
  });
  /** Jour, Semaine, Mois ou Liste : la date suit, avec la même règle au téléphone et sur ordinateur. */
  function changerVue(v: View) {
    setCursor((c) => curseurPourVue(v, view, c, new Date()));
    setView(v);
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
      // Nouvel événement : la date et l'heure lues dans le titre en sortent.
      title: draft.id ? draft.title.trim() : lireRdv(draft.title).title,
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
  const marks = useMemo(() => new Set(byDay.keys()), [byDay]); // une absence marque chacun de ses jours
  const kindFilters = KIND_META.filter((k) => !(OPTIONAL_KINDS.includes(k.id) && !events.some((e) => evKind(e) === k.id)));

  return (
    <div className="flex flex-col gap-4">
      {/* En-tête téléphone (31/12/2026, façon Calendrier d'Apple) : le mois, la vue et les filtres sur une
          seule ligne ; « Aujourd'hui » seulement quand on en est parti ; les jours dessous (glisser =
          semaine d'avant ou d'après). */}
      {phone ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1 truncate font-titre capitalize leading-tight tracking-mid text-foreground" style={{ fontSize: "var(--t-section)" }}>
              {view === "list"
                ? t("Agenda")
                : (() => {
                    const ref = view === "week" ? addDays(startOfWeek(cursor), 3) : cursor;
                    // Vue Mois : les flèches prennent la place. L'année ne s'écrit que si ce n'est pas celle-ci.
                    const serre = view === "month";
                    const autreAnnee = ref.getFullYear() !== new Date().getFullYear();
                    return (
                      <>
                        {serre && autreAnnee ? ref.toLocaleDateString(lang === "en" ? "en-GB" : "fr-FR", { month: "short" }) : monthsOf(lang)[ref.getMonth()]}
                        {(!serre || autreAnnee) && <span className="font-normal text-muted-foreground"> {ref.getFullYear()}</span>}
                      </>
                    );
                  })()}
            </div>
            {view === "month" && (
              <>
                <button type="button" onClick={() => shift(-1)} aria-label={t("Précédent")} className="grid h-11 w-9 shrink-0 place-items-center text-foreground">
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button type="button" onClick={() => shift(1)} aria-label={t("Suivant")} className="grid h-11 w-9 shrink-0 place-items-center text-foreground">
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            )}
            {view !== "list" && view !== "month" && toKey(view === "week" ? startOfWeek(cursor) : cursor) !== toKey(view === "week" ? startOfWeek(new Date()) : new Date()) && (
              <button type="button" onClick={goToday} className="h-11 shrink-0 px-2 text-[15px] text-primary active:opacity-60">
                {t("Aujourd'hui")}
              </button>
            )}
            <PhoneDropdown
              className="h-11 shrink-0"
              label={t("Vue du calendrier")}
              value={view}
              onChange={(v) => changerVue(v as typeof view)}
              items={(["day", "week", "month", "list"] as const).map((v) => ({ value: v, label: t(v === "day" ? "Jour" : v === "week" ? "Semaine" : v === "month" ? "Mois" : "Liste") }))}
            />
            <button
              type="button"
              onClick={() => setFiltersOpen((o) => !o)}
              aria-expanded={filtersOpen}
              aria-label={t("Filtres")}
              className={cn("relative grid h-11 w-11 shrink-0 place-items-center rounded-full border", filtersOpen ? "border-primary bg-primary text-primary-foreground" : "border-input bg-surface text-foreground")}
            >
              <SlidersHorizontal className="h-4 w-4" />
              {hiddenKinds > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[12px] font-medium leading-none text-primary-foreground">{hiddenKinds}</span>}
            </button>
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
            className="grid h-9 w-9 place-items-center rounded-[14px] border border-input bg-surface text-foreground transition-colors hover:bg-rowhover"
            aria-label={t("Précédent")}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => shift(1)}
            className="grid h-9 w-9 place-items-center rounded-[14px] border border-input bg-surface text-foreground transition-colors hover:bg-rowhover"
            aria-label={t("Suivant")}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={goToday}
            className="h-9 rounded-[14px] border border-input bg-surface px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover"
          >
            {t("Aujourd'hui")}
          </button>
          <div className="ml-2 text-[22px] font-normal capitalize leading-none tracking-mid text-foreground">{headerTitle}</div>
        </div>
        ) : <div />}

        {/* ViewToggle */}
        <Tabs
          size="md"
          label={t("Vue du calendrier")}
          value={view}
          onValueChange={(v) => changerVue(v as View)}
          items={[
            { value: "day", label: t("Jour") },
            { value: "week", label: t("Semaine") },
            { value: "month", label: t("Mois") },
            { value: "list", label: t("Liste") },
          ]}
        />
        {pro && (
          <button type="button" onClick={() => openCreate(view === "day" ? toKey(cursor) : tKey)} className="flex h-9 items-center gap-1.5 rounded-[14px] bg-primary px-4 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90">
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
                phone ? "flex h-11 shrink-0 items-center gap-1.5 rounded-[14px] border px-3.5 text-[14px] font-medium transition-colors" : "flex h-8 shrink-0 items-center gap-1.5 rounded-[12px] border px-2.5 text-[12px] font-medium transition-colors",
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
              <span className={cn("h-3 w-[3px] shrink-0 rounded-full", traitRdv(o.value))} />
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
            <div className="rounded-[20px] border border-border bg-surface p-3 shadow-card">
              <div className="mb-1.5 px-1 text-[13px] font-medium text-foreground">{t("Mes agendas")}</div>
              {kindFilters.map((k) => {
                const on = kinds[k.id];
                const count = events.filter((e) => evKind(e) === k.id).length;
                return (
                  <button key={k.id} type="button" aria-pressed={on} onClick={() => setKinds((st) => ({ ...st, [k.id]: !st[k.id] }))} className="flex w-full items-center gap-2.5 rounded-[12px] px-1.5 py-1.5 text-left text-[13px] transition-colors hover:bg-rowhover">
                    <span className={cn("grid h-4 w-4 shrink-0 place-items-center rounded-[4px] border", on ? "border-primary bg-primary text-primary-foreground" : "border-input")}>
                      {on && <span className="text-[10px] leading-none">✓</span>}
                    </span>
                    <span aria-hidden className={cn("h-3 w-[3px] shrink-0 rounded-full", k.dot)} />
                    <span className={cn("flex-1", on ? "text-foreground" : "text-faint")}>{t(k.label)}</span>
                    <span className="text-[11px] tabular-nums text-faint">{count}</span>
                  </button>
                );
              })}
            </div>
            <div className="rounded-[20px] border border-border bg-surface p-3 shadow-card">
              <div className="mb-1.5 px-1 text-[13px] font-medium text-foreground">{t("Types de rendez-vous")}</div>
              <div className="flex flex-wrap gap-x-3 gap-y-1.5 px-1">
                {TYPE_OPTIONS.map((o) => (
                  <span key={o.value} className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                    <span aria-hidden className={cn("h-3 w-[3px] shrink-0 rounded-full", traitRdv(o.value))} />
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
              className="fixed bottom-[calc(env(safe-area-inset-bottom)+92px)] right-5 z-30 grid h-14 w-14 place-items-center rounded-full bg-primary text-[28px] font-normal leading-none text-primary-foreground shadow-card active:scale-95"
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
    <div className="overflow-x-auto overflow-hidden rounded-[20px] border border-border bg-surface shadow-card">
      <div className="grid min-w-[320px] grid-cols-7 border-b border-border sm:min-w-0">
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
                isToday && "bg-field/40",
              )}
            >
              <span
                className={cn(
                  "grid h-7 min-w-7 place-items-center rounded-full px-1 text-[13px] font-medium tabular-nums sm:h-6 sm:min-w-6 sm:self-start sm:text-[12px]",
                  inMonth ? "text-foreground" : "text-faint",
                  isToday && "bg-primary text-primary-foreground",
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
                  {extra > 0 && <span className="text-[12px] leading-none text-muted-foreground">+{extra}</span>}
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
                    className="relative flex items-center gap-1.5 truncate rounded-[6px] bg-surface py-0.5 pl-2.5 pr-1.5 text-[12px] text-foreground ring-1 ring-border transition-colors hover:bg-rowhover"
                    title={`${e.time ? e.time + " · " : ""}${e.kind && e.kind !== "event" ? `${chipLabel(e, t)} · ` : ""}${e.title}`}
                  >
                    <span aria-hidden className={cn("absolute inset-y-1 left-1 w-[3px] rounded-full", chipBg(e))} />
                    {e.time && e.time !== "—" && <span className="shrink-0 tabular-nums text-muted-foreground">{e.time}</span>}
                    {e.kind && e.kind !== "event" && e.kind !== "publication" && !e.title.toLowerCase().startsWith(chipLabel(e, t).toLowerCase()) && (
                      <span className="shrink-0 text-muted-foreground">{chipLabel(e, t)}</span>
                    )}
                    <span className="truncate">{e.title}</span>
                  </span>
                ))}
                {extra > 0 && (
                  <span className="px-1 text-[12px] text-muted-foreground">{extra} de plus</span>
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
              "flex flex-col rounded-[20px] border bg-surface shadow-card",
              isToday ? "border-primary/40" : "border-border",
            )}
          >
            <button
              type="button"
              onClick={() => onCellClick(key)}
              className={cn(
                "flex min-h-11 items-center justify-between rounded-t-[20px] border-b border-border px-3 py-2 text-left transition-colors hover:bg-rowhover",
                // Téléphone : un jour sans rien tient sur une ligne, au lieu d'une carte vide.
                dayEvents.length === 0 && "iphone:rounded-[20px] iphone:border-b-0",
                isToday && "bg-field",
              )}
            >
              <span className={cn("text-[13px]", isToday ? "font-medium text-primary" : "text-muted-foreground")}>{daysOf(lang)[i]}</span>
              <span className={cn("grid h-7 min-w-7 place-items-center rounded-[12px] px-1 text-[14px] font-medium tabular-nums", isToday ? "bg-primary text-primary-foreground" : "text-foreground")}>
                {d.getDate()}
              </span>
            </button>
            <div className={cn("flex flex-1 flex-col gap-1.5 p-2", dayEvents.length === 0 && "iphone:hidden")}>
              {dayEvents.length === 0 && (
                <span className="px-1 py-2 text-[12px] text-faint">{t("Aucun événement")}</span>
              )}
              {dayEvents.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => onEventClick(e)}
                  className="relative flex min-h-11 items-start gap-2 rounded-[9px] border border-border bg-surface py-2 pl-4 pr-2.5 text-left transition-colors hover:bg-rowhover"
                >
                  <span aria-hidden className={cn("absolute inset-y-2 left-1.5 w-[3px] rounded-full", chipBg(e))} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-foreground">{e.title}</span>
                    <span className="block truncate text-[12px] text-muted-foreground">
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
        <div className="rounded-[20px] border border-border bg-surface p-8 text-center text-[14px] text-muted-foreground shadow-card">
          {filter === "passe" ? t("Aucun événement passé.") : filter === "avenir" ? t("Aucun événement à venir.") : t("Aucun événement .")}
        </div>
      ) : (
        groups.map(([date, evs]) => (
        <div key={date} className="flex flex-col gap-2">
          <div className={cn("px-1 text-[13px] font-medium first-letter:uppercase iphone:px-0", date === today ? "text-primary" : "text-muted-foreground")}>
            {formatListDay(date, lang)}
          </div>
          <div className="lignes flex flex-col gap-2 iphone:gap-0 iphone:overflow-hidden iphone:rounded-[24px] iphone:bg-surface">
          {evs.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => onEventClick(e)}
              className="relative flex w-full items-start gap-3 rounded-[20px] border border-border bg-surface py-3 pl-5 pr-4 text-left shadow-card transition-colors hover:bg-rowhover iphone:rounded-none iphone:border-0 iphone:shadow-none"
            >
              <span aria-hidden className={cn("absolute inset-y-3 left-2 w-[3px] rounded-full", chipBg(e))} />
              <span className={cn("w-14 shrink-0 pt-0.5 tabular-nums", e.time ? "text-[13px] font-medium text-foreground" : "text-[12px] text-muted-foreground")}>{e.time || t("Journée")}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] text-muted-foreground">{chipLabel(e, t)}</span>
                <span className="block truncate text-[15px] font-medium text-foreground">{e.title}</span>
                {(e.who || e.description) && (
                  <span className="block truncate text-[12px] text-muted-foreground">{[e.who ? titleCase(e.who) : "", e.description ?? ""].filter(Boolean).join(" · ")}</span>
                )}
              </span>
            </button>
          ))}
          </div>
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
  const ios = useIosPhone();
  // Nouvel événement : la phrase du titre remplit la date, l'heure, le créateur et le type, sauf ce
  // qui a été choisi à la main.
  const choisis = useRef(new Set<string>());
  const depart = useRef(draft);
  const choisir = (cle: "date" | "time" | "type" | "who", v: string) => {
    choisis.current.add(cle);
    setDraft({ ...draft, [cle]: v });
  };
  const titre = (title: string) => {
    if (isEdit) return setDraft({ ...draft, title });
    const lu = lireRdv(title, hideWho ? [] : creators);
    const garde = (cle: "date" | "time" | "type" | "who", v: string | null) => (choisis.current.has(cle) ? draft[cle] : (v ?? depart.current[cle]));
    setDraft({ ...draft, title, date: garde("date", lu.date), time: garde("time", lu.time), type: garde("type", lu.type), who: hideWho ? draft.who : garde("who", lu.who) });
  };
  const nom = ro ? t("Détail de l'événement") : isEdit ? t("Modifier l'événement") : t("Nouvel événement");
  const notes = (
    <TextAreaField
      nu
      label={t("Description / commentaire")}
      value={draft.description}
      onChange={(v) => setDraft({ ...draft, description: v })}
      mentions={hideWho ? undefined : creators}
      placeholder={ios ? t("Notes, lien visio…") : t("Notes, ordre du jour, lien visio… (synchronisé avec Google Agenda)")}
    />
  );
  const champs = (
    <>
        {ro && (
          <div className="mb-3 rounded-[14px] bg-field px-3 py-2 text-[13px] text-muted-foreground">
            {t("Événement partagé avec plusieurs personnes : seule l'agence peut le modifier.")}
          </div>
        )}
        {/* fieldset désactivé = champs non modifiables en lecture seule */}
        <fieldset disabled={ro} className={cn("min-w-0", ios ? "feuille-champs" : "flex flex-col gap-3", ro && "pointer-events-none")}>
          <TextField
            nu
            label={t("Titre")}
            value={draft.title}
            onChange={titre}
            placeholder={isEdit ? t("Intitulé de l'événement") : t("Ex. Appel Maison Alba demain 15h")}
            mentions={hideWho ? undefined : creators}
          />
          {ios && notes}
          <div className={ios ? undefined : "grid grid-cols-2 gap-3"}>
            <TextField
              label={t("Date")}
              type="date"
              value={draft.date}
              onChange={(v) => choisir("date", v)}
            />
            <TextField
              label={t("Heure")}
              type="time"
              value={draft.time === "—" ? "" : draft.time}
              onChange={(v) => choisir("time", v)}
            />
          </div>
          <div className={ios ? undefined : cn("grid grid-cols-1 gap-3", !hideWho && "sm:grid-cols-2")}>
            <SelectField
              label={t("Type")}
              value={draft.type}
              onChange={(v) => choisir("type", v)}
              options={typeOptions}
            />
            {!hideWho && (
              <Field label={t("Avec qui")} forme="ligne">
                <CreatorPicker
                  ariaLabel={t("Avec qui")}
                  value={draft.who === "—" ? "" : draft.who}
                  onChange={(v) => choisir("who", v)}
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
                className="self-start rounded-[14px] border border-input bg-surface px-3 py-2 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover max-md:mt-3"
              >
                Ouvrir l'idée
              </button>
            )}
          </div>
          {!ios && notes}
        </fieldset>
    </>
  );
  const confirmer = showConfirm && (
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
        );

  if (ios)
    return (
      <>
        <FeuilleFormulaire
          title={nom}
          onClose={onClose}
          onSubmit={(e) => {
            e.preventDefault();
            if (canSave) onSubmit();
          }}
          submitLabel={ro ? undefined : isEdit ? t("Enregistrer") : t("Ajouter")}
          disabled={!canSave}
        >
          {champs}
          {isEdit && agendaPossible() && draft.date && (
            <button
              type="button"
              onClick={() => void ajouterAgenda({
                titre: draft.title,
                date: draft.date,
                heure: draft.time,
                notes: contexte([t("Avec qui"), draft.who === "—" ? "" : draft.who], ["", draft.description]),
                vers: buildDeepLink(hideWho ? { open: "cs-tab", tab: "planning" } : { open: "view", view: "planning" }),
              }, t)}
              className="mt-2 h-12 w-full rounded-[14px] bg-surface text-[15px] text-primary"
            >
              {t("Ajouter à l'agenda")}
            </button>
          )}
          {isEdit && !ro && (
            <button type="button" disabled={busy} onClick={() => setShowConfirm(true)} className="mt-2 h-12 w-full rounded-[14px] bg-surface text-[15px] text-destructive">
              {t("Supprimer")}
            </button>
          )}
        </FeuilleFormulaire>
        {confirmer}
      </>
    );

  return (
    <Overlay className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClose={onClose}>
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) onSubmit();
        }}
        className="w-full max-w-md rounded-[20px] border border-border bg-surface p-5 shadow-card"
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="text-[17px] font-medium text-foreground">
            {nom}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-[12px] text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
            aria-label={t("Fermer")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {champs}

        <div className="mt-5 flex items-center justify-between gap-2">
          {isEdit && !ro ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowConfirm(true)}
              className="flex h-10 items-center gap-1.5 rounded-[14px] border border-input bg-surface px-3 text-[13px] font-medium text-destructive transition-colors hover:bg-rowhover"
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
              className="h-10 rounded-[14px] border border-input bg-surface px-4 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover"
            >
              {ro ? t("Fermer") : t("Annuler")}
            </button>
            {!ro && (
              <button
                type="submit"
                disabled={!canSave}
                className="h-10 rounded-[14px] bg-primary px-5 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {busy ? t("Enregistrement…") : t("Enregistrer")}
              </button>
            )}
          </div>
        </div>
        {confirmer}
      </form>
    </Overlay>
  );
}

// ─── Style « calendrier pro » (demande de Marc, 2026-12-02) ──────────────────
// Grille horaire (Jour / Semaine) façon agenda : cartes blanches à trait de couleur par type, ligne de l'heure
// actuelle, mini-calendrier et « Mes agendas » à gauche (ordinateur).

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
  const cols = `${compact ? 54 : 56}px repeat(${days.length}, minmax(0, 1fr))`;
  const allDay = days.map((d) => (byDay.get(toKey(d)) ?? []).filter((e) => minutesOf(e.time) === null));
  const hasAllDay = allDay.some((l) => l.length);

  return (
    <div className="overflow-hidden rounded-[20px] border border-border bg-surface shadow-card">
      {/* En-têtes des jours (pas pour un seul jour : la date est déjà au-dessus) */}
      <div className={cn("grid border-b border-border", days.length === 1 && "hidden")} style={{ gridTemplateColumns: cols }}>
        <div className="flex items-end justify-center pb-2 text-[11px] text-muted-foreground">GMT+1</div>
        {days.map((d) => {
          const key = toKey(d);
          const isToday = key === tKey;
          return (
            <button key={key} type="button" onClick={() => onCellClick(key)} className="flex h-[46px] items-center justify-center gap-1.5 border-l border-border text-[13px] transition-colors hover:bg-rowhover">
              <span className={isToday ? "font-medium text-primary" : "text-muted-foreground"}>{daysOf(lang)[mondayIndex(d)]}</span>
              <span className={cn("grid h-6 min-w-6 place-items-center rounded-[7px] px-1 text-[13px] tabular-nums", isToday ? "bg-primary font-medium text-primary-foreground" : "text-foreground")}>{d.getDate()}</span>
            </button>
          );
        })}
      </div>

      {/* Toute la journée : échéances sans heure (briefs, to-do, factures…) */}
      {hasAllDay && (
        <div className="grid border-b border-border" style={{ gridTemplateColumns: cols }}>
          <div className={cn("flex items-start justify-center pt-2 leading-tight text-muted-foreground", compact ? "text-[11px] iphone:text-[10px]" : "text-[11px]")}>{t("Journée")}</div>
          {allDay.map((list, i) => (
            <div key={i} className="flex min-w-0 flex-col gap-1 border-l border-border p-1.5">
              {list.slice(0, 3).map((e) => (
                <button key={e.id} type="button" onClick={() => onEventClick(e)} className={cn(compact && blocVif(e), "relative truncate rounded-[6px] border border-border bg-surface py-1 pl-3 pr-1.5 text-left font-medium text-foreground transition-colors hover:bg-rowhover", compact ? "min-h-11 text-[12px]" : "text-[11px]")} title={`${chipLabel(e, t)} · ${e.title}`}>
                  <span aria-hidden className={cn("absolute inset-y-1 left-1 w-[3px] rounded-full", compact ? "bg-[var(--teinte)]!" : chipBg(e))} />
                  {/* Publication : la marque d'abord, elle ne tient pas après le mot dans une colonne étroite. */}
                  {e.kind !== "publication" && <span className="mr-1 font-normal text-muted-foreground">{chipLabel(e, t)}</span>}
                  {e.title}
                  {e.kind === "publication" && <span className="ml-1 font-normal text-muted-foreground">{chipLabel(e, t)}</span>}
                </button>
              ))}
              {list.length > 3 && <span className={cn("px-1 text-muted-foreground", compact ? "text-[12px]" : "text-[11px]")}>+{list.length - 3}</span>}
            </div>
          ))}
        </div>
      )}

      {/* Grille horaire */}
      <div className={cn(!compact && "max-h-[70vh] overflow-y-auto")}>
        <div className="relative grid" style={{ gridTemplateColumns: cols, height: (HOUR_END - HOUR_START) * hourPx }}>
          <div className="relative">
            {hours.slice(0, -1).map((h) => (
              <div key={h} className="absolute right-2 -translate-y-1/2 text-[12px] tabular-nums text-muted-foreground" style={{ top: (h - HOUR_START) * hourPx }}>
                {h > HOUR_START && !(showNow && Math.abs(h * 60 - nowMin) < 18) ? (compact ? `${h}h` : `${h}:00`) : ""}
              </div>
            ))}
          </div>
          {days.map((d) => {
            const key = toKey(d);
            const placed = layoutDay(byDay.get(key) ?? []);
            return (
              <div key={key} className={cn("relative border-l border-border", key === tKey && !compact && "bg-field/40")}>
                {hours.slice(0, -1).map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-label={`${key} ${h}:00`}
                    onClick={() => onCellClick(key, `${pad2(h)}:00`)}
                    className="absolute inset-x-0 border-t border-border/70 transition-colors hover:bg-rowhover/60"
                    style={{ top: (h - HOUR_START) * hourPx, height: hourPx }}
                  />
                ))}
                {placed.map(({ e, top, col, cols: n }) => {
                  const y = Math.max(0, ((top - HOUR_START * 60) / 60) * hourPx);
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => onEventClick(e)}
                      className={cn("absolute flex flex-col overflow-hidden rounded-[9px] border border-border bg-surface text-left shadow-card transition-colors hover:z-10 hover:bg-rowhover", compact ? cn("py-1.5 pl-4 pr-2", blocVif(e)) : "py-1.5 pl-3.5 pr-2")}
                      style={{ top: y + 2, height: hourPx - 4, left: `calc(${(col / n) * 100}% + 3px)`, width: `calc(${100 / n}% - 6px)` }}
                    >
                      <span aria-hidden className={cn("absolute left-1.5 w-[3px] rounded-full", compact ? "inset-y-2 bg-[var(--teinte)]" : cn("inset-y-1.5", chipBg(e)))} />
                      <span className={cn("font-medium text-foreground", compact ? "line-clamp-2 shrink-0 text-[14px] leading-tight" : "leading-snug", compact ? "" : n > 1 ? "line-clamp-1 text-[12px]" : "line-clamp-2 text-[13px]")}>{e.title}</span>
                      <span className={cn("mt-0.5 truncate text-muted-foreground", compact ? "text-[12px]" : "text-[11px]")}>
                        <span className="tabular-nums">{e.time}</span> · {chipLabel(e, t)}
                        {/* Téléphone : la personne sur la même ligne, pour laisser deux lignes au titre. */}
                        {compact && e.who && ` · ${titleCase(e.who)}`}
                      </span>
                      {e.description && n === 1 && !compact && <span className="mt-0.5 truncate text-[11px] text-muted-foreground">{e.description}</span>}
                      {!compact && e.who && (
                        <span className="mt-auto flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground">
                          <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-field text-[10px] font-medium text-foreground">{titleCase(e.who).charAt(0)}</span>
                          <span className="truncate">{titleCase(e.who)}</span>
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
            <div className="pointer-events-none absolute inset-x-0 z-20 flex -translate-y-1/2 items-center" style={{ top: nowTop }}>
              <span className="ml-1 rounded-[6px] bg-primary px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-primary-foreground">{nowLabel}</span>
              <span className="h-[2px] flex-1 bg-primary" />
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
    <div className="rounded-[20px] border border-border bg-surface p-3 shadow-card">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))} aria-label={t("Précédent")} className="grid h-7 w-7 place-items-center rounded-[12px] border border-input text-muted-foreground hover:bg-rowhover">
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <span className="text-[14px] font-medium capitalize text-foreground">{monthTitle(month, lang)}</span>
        <button type="button" onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))} aria-label={t("Suivant")} className="grid h-7 w-7 place-items-center rounded-[12px] border border-input text-muted-foreground hover:bg-rowhover">
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] text-muted-foreground">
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
                isSel ? "bg-primary font-medium text-primary-foreground" : isToday ? "font-medium text-primary ring-1 ring-primary/40" : out ? "text-faint" : "text-foreground hover:bg-rowhover",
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

/** Téléphone : les 7 jours posés sur la page, comme dans Calendrier : le jour ouvert dans un rond plein, un point si le jour est occupé. */
function WeekStrip({ start, selected, tKey, marks, onPick }: { start: Date; selected: string | null; tKey: string; marks: Set<string>; onPick: (d: Date) => void }) {
  const lang = useLang();
  return (
    <div className="grid grid-cols-7">
      {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((d, i) => {
        const key = toKey(d);
        const isSel = key === selected;
        const isToday = key === tKey;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onPick(d)}
            aria-current={isSel ? "date" : undefined}
            className="flex flex-col items-center gap-1 text-foreground active:opacity-60"
          >
            <span className="text-[12px] text-muted-foreground">{daysOf(lang)[i].slice(0, 3)}</span>
            <span className={cn("grid h-10 w-10 place-items-center rounded-full tabular-nums transition-colors", isSel ? "bg-primary text-primary-foreground" : isToday && "text-primary")} style={{ fontSize: 18 }}>{d.getDate()}</span>
            <span className={cn("h-1 w-1 rounded-full", marks.has(key) ? "bg-muted-foreground" : "bg-transparent")} />
          </button>
        );
      })}
    </div>
  );
}
