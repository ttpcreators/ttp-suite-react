import { jourProche } from "@/lib/creatorIphone";
import { EmptyState } from "@/components/ui/empty-state";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { buildDeepLink } from "@/lib/deepLink";
import { agendaPossible, ajouterAgenda } from "@/lib/agendaDb";
import { estMiseEnPageIphone } from "@/lib/appNative";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowUp, Check, ChevronDown, Columns3, List, MessageSquarePlus, Pencil, Plus, RotateCcw, Trash2, Upload, X } from "@/components/icons";
import { TtpPlanning } from "@/components/icons/ttp-icons";
import { ActionMenu } from "@/components/ui/action-menu";
import { Tabs } from "@/components/ui/animated-tabs";
import { FilterPanel, type FilterGroup } from "@/components/ui/filter-panel";
import { AddButton } from "@/components/ui/form";
import { BigStat, CardB } from "@/components/ui/big-stat";
import { PageHeaderRow } from "@/components/ui/page-header";
import { AnneauLueur } from "@/components/ui/anneau-lueur";
import { StatusPill } from "@/components/ui/status-pill";
import { FileCard, fileFormatOf } from "@/components/ui/file-card-collections";
import { SwipeRow } from "@/components/mobile/swipe-row";
import { Overlay } from "@/components/mobile/ios-sheet";
import { DoneCircle, InfoRow } from "@/components/todo-parts";
import { TitreChamp } from "@/components/ui/titre-champ";
import { NewDot } from "@/components/ui/new-dot";
import { HelpTip } from "@/components/ui/help-tip";
import { markActivityRead, useActivityEvents } from "@/lib/useActivityEvents";
import { notifyAgencyChange } from "@/lib/push";
import { useIntent } from "@/lib/openIntent";
import { cn } from "@/lib/utils";
import { EMPTY, fmtDay, toISODate, todayISO } from "@/lib/dates";
import { useLocale, useT } from "@/lib/i18n";
import { TONE_DOT, TONE_TEXT } from "@/lib/statusTone";
import { agencyAwaits, appendPoint, latestPoint, parsePoints } from "@/lib/todoProgress";
import { clip45, ctDroits, ctGroups, ctKpis, ctLateDays, ctMatchFilter, ctPeutRetirer, ctPoint, ctPostpone, ctSorte, ctStatus, type CtFilter, type CtKpi, type CtPriority } from "@/lib/creatorTodos";
import { pourToi } from "@/lib/todoVisibility";
import { haptic } from "@/lib/haptics";
import { TexteRepliable } from "@/components/ui/texte-repliable";

/*
 * « À faire » de l'espace créateur, avec le design de la To-do agence (src/views/Todo.tsx) :
 * bouton « Filtres » et Liste / Colonnes dans l'en-tête, tuiles qui filtrent, groupes par
 * priorité, fiche à droite (feuille sur téléphone) avec « Où j'en suis », statut, échéance,
 * « Terminer » et « Reporter ». Les points d'avancement (colonne `todos.progress`) montrent
 * les messages de l'agence ; le créateur y répond. Données et écritures : celles de
 * CreatorSpace (RLS du créateur), passées en props.
 *
 * Vague 1 : deux sections. « Pour toi » (ses tâches et celles que l'agence lui demande)
 * porte les tuiles, les filtres et les retards. « Ton agence s'en occupe » (tâches de
 * l'agence qu'il voit sans avoir à les faire) se lit et reçoit ses réponses, sans rond
 * « Fait », sans retard, sans Modifier ni Supprimer (droits : ctDroits).
 */

type Subtask = { id: string; text: string; done: boolean };
type Attachment = { name: string; size: string; path: string };
export type CreatorTodo = {
  id: string;
  text: string;
  descr: string | null;
  due: string | null;
  priority: string | null;
  done: boolean;
  status?: string | null;
  subtasks?: Subtask[] | null;
  attachments?: Attachment[] | null;
  creator?: string | null;
  creators?: string[] | null;
  created_at?: string | null;
  done_at?: string | null;
  source?: string | null;
  progress?: string | null;
  /** Tâche de l'agence demandée au créateur (SQL 2026-11-27 ; undefined tant que la colonne manque). */
  pour_createur?: boolean | null;
};

type Props = {
  todos: CreatorTodo[];
  /** La colonne `todos.progress` existe (SQL 2026-10-22) : on peut lire et écrire les points. */
  progressOn: boolean;
  /** « Avec Chloé et Léna » pour une tâche partagée, sinon null. */
  sharedWith: (td: CreatorTodo) => string | null;
  /** Formulaire d'ajout ou de modification (InlineForm de la page), affiché sous les tuiles. */
  form?: ReactNode;
  onAdd: () => void;
  onEdit: (td: CreatorTodo) => void;
  onSetStatus: (td: CreatorTodo, status: string) => void;
  onToggleDone: (td: CreatorTodo) => void;
  onDelete: (td: CreatorTodo) => void;
  onPatch: (id: string, build: (td: CreatorTodo) => Partial<CreatorTodo>) => Promise<boolean>;
  onUpload: (td: CreatorTodo, files: FileList | null) => void;
  uploading: boolean;
  onOpenAttachment: (a: Attachment) => void;
  onRemoveAttachment: (td: CreatorTodo, path: string) => void;
  /** Créateur connecté (prévient l'agence quand il écrit sur une tâche). */
  me?: string;
  /** Vue agence de l'espace : ni repère « nouveau », ni notification. */
  preview?: boolean;
  /** Son dossier de fichiers (« creator-uploads/<son id>/ ») : sur une tâche demandée par l'agence, il ne retire que ceux-là. */
  mesFichiers?: string;
};

const STATUS: { value: string; label: string; dot: string }[] = [
  { value: "À faire", label: "À faire", dot: TONE_DOT.wait },
  { value: "En cours", label: "En cours", dot: TONE_DOT.progress },
  { value: "Fait", label: "Fait", dot: TONE_DOT.ok },
];
/** « + Ajouter », à droite d'une ligne de la fiche encore vide. */
const AJOUTER = "flex shrink-0 items-center gap-1 text-[13px] font-medium text-primary";
const PRIO_LABEL: Record<string, string> = { haute: "Haute", moyenne: "Moyenne", basse: "Basse" };
const GROUP_LABEL: Record<CtPriority | "autre", string> = { haute: "Priorité haute", moyenne: "Priorité moyenne", basse: "Priorité basse", autre: "Autre priorité" };
const FILTERS: { id: CtFilter; label: string }[] = [
  { id: "encours", label: "Pas terminées" },
  { id: "retard", label: "En retard" },
  { id: "terminees", label: "Terminées" },
  { id: "toutes", label: "Toutes" },
];

// Panneau détail à droite à partir de 1280 px : en dessous (menu de 224 px + panneau de 340 px),
// la liste et les chiffres étaient écrasés (« En c… », « Priori… ») ; la fiche s'ouvre alors en feuille.
const lgMq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(min-width: 1280px)") : null;
function useIsLg(): boolean {
  return useSyncExternalStore(
    (fn) => {
      lgMq?.addEventListener("change", fn);
      return () => lgMq?.removeEventListener("change", fn);
    },
    () => lgMq?.matches ?? false,
    () => false,
  );
}

function readView(): "liste" | "colonnes" {
  try {
    return globalThis.localStorage?.getItem("ttp:cs-todo-view") === "colonnes" ? "colonnes" : "liste";
  } catch {
    return "liste";
  }
}

export function CreatorTodos(p: Props) {
  const t = useT();
  const locale = useLocale();
  const isLg = useIsLg();
  const today = todayISO();
  // Téléphone : une liste, sans colonnes ni chiffres au-dessus.
  const iosPhone = useIosPhone();
  const [vue, setViewState] = useState<"liste" | "colonnes">(readView);
  const view = iosPhone ? "liste" : vue;
  const setView = (v: "liste" | "colonnes") => {
    setViewState(v);
    try {
      globalThis.localStorage?.setItem("ttp:cs-todo-view", v);
    } catch {
      /* stockage indisponible */
    }
  };
  const [filter, setFilter] = useState<CtFilter>("encours");
  const [prio, setPrio] = useState<CtPriority | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [postponeOpen, setPostponeOpen] = useState(false);
  const [subInput, setSubInput] = useState("");
  const [subsOpenId, setSubsOpenId] = useState<string | null>(null);
  const [pointInput, setPointInput] = useState("");
  const pointRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const rows = p.todos;
  // « Pour toi » : seules ces tâches comptent (tuiles, filtres, groupes). Les autres tâches de
  // l'agence vont dans « Ton agence s'en occupe », avec les mêmes filtres (en colonnes : les ouvertes).
  const mine = rows.filter(pourToi);
  const kpis = ctKpis(rows, today);
  const filtered = mine.filter((r) => (view === "colonnes" || ctMatchFilter(filter, r, today)) && (!prio || r.priority === prio));
  const groups = ctGroups(filtered);
  const agencyRows = rows.filter((r) => !pourToi(r) && (view === "colonnes" ? !r.done : ctMatchFilter(filter, r, today)) && (!prio || r.priority === prio));
  /** Téléphone, sans filtre, et plus rien à faire : la carte du haut le dit déjà. */
  const toutFait = iosPhone && filter === "encours" && !prio && groups.length === 0;
  const dernieres = toutFait ? mine.filter((r) => r.done).sort((a, b) => (b.done_at ?? "").localeCompare(a.done_at ?? "")).slice(0, 8) : [];
  const ordered = [...groups.flatMap((g) => g.rows), ...agencyRows];
  const showInspector = isLg && view === "liste" && rows.length > 0;
  const inspected = ordered.find((r) => r.id === selId) ?? ordered[0] ?? null;
  const sheetRow = sheetOpen && (!isLg || view === "colonnes") ? rows.find((r) => r.id === selId) ?? null : null;

  useEffect(() => {
    setPostponeOpen(false);
    setSubInput("");
    setPointInput("");
  }, [selId]);

  // Repères « nouveau » : tâches sur lesquelles l'agence a écrit (activity_events).
  const activity = useActivityEvents("creator", !p.preview);
  const pick = (id: string) => {
    setSelId(id);
    if (!isLg || view === "colonnes") setSheetOpen(true);
    if (!p.preview) void markActivityRead("todo", id);
  };
  // Notification « du nouveau sur une tâche » : ouvre la fiche de la tâche.
  const pickRef = useRef(pick);
  pickRef.current = pick;
  useIntent("cs-todo:open", (id) => {
    if (id) pickRef.current(id);
  });
  // Tâche montrée d'office dans le panneau (ordinateur, vue Liste) : elle compte comme ouverte,
  // son point « nouveau » s'efface, une fois par tâche, jamais dans l'aperçu (constat WC6).
  // Seulement une fois son repère chargé (les repères arrivent parfois après la liste).
  const shownId = showInspector ? inspected?.id ?? null : null;
  const shownNew = !!shownId && activity.keys.has(`todo:${shownId}`);
  const shownRead = useRef(new Set<string>());
  useEffect(() => {
    if (p.preview || !shownId || !shownNew || shownRead.current.has(shownId)) return;
    shownRead.current.add(shownId);
    void markActivityRead("todo", shownId);
  }, [shownId, shownNew, p.preview]);
  /** Prévient l'agence (push, 1 fois par tâche et par changement toutes les 10 min). */
  const tellAgency = (td: CreatorTodo, what: "progress" | "subtask") => {
    if (!p.preview && p.me) notifyAgencyChange("todo", p.me, what, td.text, td.id);
  };
  const closeSheet = () => setSheetOpen(false);

  const activeKpi: CtKpi | null =
    view !== "liste" ? null
    : prio === "haute" && filter === "encours" ? "prioritaires"
    : prio ? null
    : filter === "encours" || filter === "retard" || filter === "terminees" ? filter
    : null;
  const pickKpi = (id: CtKpi) => {
    setView("liste");
    const target = activeKpi === id ? "encours" : id;
    setFilter(target === "prioritaires" ? "encours" : target);
    setPrio(target === "prioritaires" ? "haute" : null);
  };
  const KPIS: { id: CtKpi; label: string }[] = [
    { id: "encours", label: t("En cours") },
    { id: "retard", label: t("En retard") },
    { id: "prioritaires", label: t("Prioritaires") },
    { id: "terminees", label: t("Terminées") },
  ];

  const prioLabel = (v: string | null) => t(PRIO_LABEL[v ?? "moyenne"] ?? "Moyenne");
  const dueText = (td: CreatorTodo) => {
    const iso = toISODate(td.due);
    if (iso) return fmtDay(iso, locale);
    const free = (td.due ?? "").trim();
    return free && free !== "—" ? free : null;
  };

  const natif = estMiseEnPageIphone();
  const jourCourt = (td: CreatorTodo, due: string) => {
    const iso = toISODate(td.due);
    if (!iso) return due;
    const n = Math.round((Date.parse(iso) - Date.parse(today)) / 86400000);
    return n === 0 ? t("aujourd'hui") : n === 1 ? t("demain") : jourProche(iso, today, locale);
  };

  const addPoint = async (td: CreatorTodo) => {
    const text = pointInput.trim();
    if (!text) return;
    // Aperçu agence : le point est signé « Agence », jamais au nom du créateur.
    if (await p.onPatch(td.id, (x) => ({ progress: appendPoint(x.progress, text, new Date(), p.preview ? "Agence" : "Créateur") }))) {
      setPointInput("");
      tellAgency(td, "progress");
    }
  };
  const addSubtask = (td: CreatorTodo) => {
    const text = subInput.trim();
    if (!text) return;
    setSubInput("");
    void p.onPatch(td.id, (x) => ({ subtasks: [...(x.subtasks ?? []), { id: `st${Date.now().toString(36)}`, text, done: false }] })).then(
      (ok) => ok && tellAgency(td, "subtask"),
    );
  };
  const toggleSubtask = (td: CreatorTodo, sid: string) =>
    void p.onPatch(td.id, (x) => ({ subtasks: (x.subtasks ?? []).map((s) => (s.id === sid ? { ...s, done: !s.done } : s)) }));
  const delSubtask = (td: CreatorTodo, sid: string) =>
    void p.onPatch(td.id, (x) => ({ subtasks: (x.subtasks ?? []).filter((s) => s.id !== sid) }));
  const postpone = async (td: CreatorTodo, iso: string) => {
    if (await p.onPatch(td.id, () => ({ due: iso }))) setPostponeOpen(false);
  };
  const doneLabels: [string, string] = [t("Rouvrir"), t("Terminer")];

  // ── Ligne de la liste ──
  const renderRow = (td: CreatorTodo) => {
    const late = ctLateDays(td, today);
    const on = showInspector && inspected?.id === td.id;
    const subs = td.subtasks ?? [];
    const subDone = subs.filter((s) => s.done).length;
    const status = ctStatus(td);
    const shared = p.sharedWith(td);
    const due = dueText(td);
    const awaits = p.progressOn && agencyAwaits(td.progress);
    const can = ctDroits(td);
    // Trois infos au plus : qui l'a demandée ou qui s'en occupe (tâche de l'agence, même
    // partagée : « Avec … » reste dans la fiche), sinon avec qui ; l'échéance ; un message de l'agence.
    const meta = [
      td.source === "agency" ? t(ctSorte(td) === "suivie" ? "Suivie par ton agence" : natif ? "Ton agence" : "Demandée par l'agence") : shared,
      due && !td.done && !natif ? t("Échéance {date}", { date: due }) : null,
    ].filter(Boolean) as string[];
    return (
      <li key={td.id}>
        <SwipeRow
          avant={!can.terminer ? undefined : td.done
            ? { key: "reopen", label: t("Rouvrir"), icon: RotateCcw, tone: "blue", onClick: () => p.onToggleDone(td) }
            : { key: "done", label: t("Fait"), icon: Check, tone: "green", onClick: () => { haptic("succes"); p.onToggleDone(td); } }}
          actions={[
            ...(can.supprimer ? [{ key: "delete", label: t("Supprimer"), icon: Trash2, tone: "red" as const, onClick: () => p.onDelete(td) }] : []),
          ]}
        >
          <div
            role="button"
            tabIndex={0}
            aria-current={on ? "true" : undefined}
            onClick={() => pick(td.id)}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                pick(td.id);
              }
            }}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-[20px] px-2.5 py-2.5 iphone:px-4 iphone:py-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 sm:px-3",
              on ? "bg-primary/[0.06] ring-[1.5px] ring-inset ring-primary" : "hover:bg-rowhover",
            )}
          >
            {can.terminer && <DoneCircle done={td.done} high={td.priority === "haute"} onToggle={() => p.onToggleDone(td)} labels={doneLabels} />}
            <div className="min-w-0 flex-1">
              <div
                className={cn("truncate text-[15px] font-medium leading-snug text-foreground iphone:line-clamp-2 iphone:whitespace-normal", td.done && "text-muted-foreground line-through iphone:no-underline decoration-faint")}
                title={td.text.length > 45 ? td.text : undefined}
              >
                {activity.keys.has(`todo:${td.id}`) && <NewDot label={t("Du nouveau de ton agence")} className="mr-1.5 align-middle" />}
                {estMiseEnPageIphone() ? td.text : clip45(td.text)}
              </div>
              {(meta.length > 0 || awaits) && (
                <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
                  {meta.length > 0 && <span className="min-w-0 truncate">{meta.join(" · ")}</span>}
                  {awaits && (
                    <span className="inline-flex shrink-0 items-center gap-1 font-medium text-primary">
                      {meta.length > 0 && <span className="text-muted-foreground">·</span>}
                      <MessageSquarePlus className="h-3 w-3" /> {t("Message de l'agence")}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {subs.length > 0 && (
                <span className="inline-flex h-6 items-center rounded-full bg-field px-2 text-[12px] font-medium tabular-nums text-muted-foreground" title={t("Sous-tâches faites")}>
                  {subDone} / {subs.length}
                </span>
              )}
              {/* App iPhone : le jour est à droite de la ligne, en un mot (« demain », « samedi »). */}
              {natif && !td.done && late <= 0 && due && <span className="text-[15px] tabular-nums text-muted-foreground">{jourCourt(td, due)}</span>}
              {late > 0 ? (
                <StatusPill tone="late">
                  <span className="sm:hidden">{t("{n} j", { n: late })}</span>
                  <span className="max-sm:hidden">{t("{n} j de retard", { n: late })}</span>
                </StatusPill>
              ) : td.done ? (
                <StatusPill tone="ok" className="max-sm:hidden">{t("Faite")}</StatusPill>
              ) : status === "En cours" ? (
                <StatusPill tone="progress">{t("En cours")}</StatusPill>
              ) : null}
            </div>
          </div>
        </SwipeRow>
      </li>
    );
  };

  // ── Fiche (à droite, ou feuille) ──
  const renderInspector = (td: CreatorTodo, inSheet: boolean) => {
    const late = ctLateDays(td, today);
    const subs = td.subtasks ?? [];
    const subDone = subs.filter((s) => s.done).length;
    const subsOpen = subsOpenId === td.id;
    const atts = td.attachments ?? [];
    const due = dueText(td);
    const created = td.created_at ? fmtDay(td.created_at, locale) : "";
    const points = parsePoints(td.progress);
    const last = latestPoint(td.progress);
    const awaits = p.progressOn && agencyAwaits(td.progress);
    const shared = p.sharedWith(td);
    const whoLabel = (w?: string | null) => (w === "Agence" ? t("L'agence") : w === "Créateur" ? t("Toi") : null);
    const can = ctDroits(td);
    const suivie = ctSorte(td) === "suivie";
    const status = ctStatus(td);
    return (
      <>
        <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-1 pb-4 [&>*]:shrink-0">
          <div className="flex items-start gap-3">
            {can.terminer && <DoneCircle done={td.done} high={td.priority === "haute"} onToggle={() => p.onToggleDone(td)} size="lg" labels={doneLabels} />}
            <h2
              className={cn(
                "min-w-0 flex-1 pt-px text-[22px] font-medium leading-tight tracking-[-0.02em] text-foreground [overflow-wrap:anywhere]",
                td.done && "text-muted-foreground line-through iphone:no-underline decoration-faint",
              )}
            >
              {td.text}
            </h2>
            <div className="-mr-1.5 -mt-1 flex shrink-0 items-center">
              {(can.modifier || can.deposer || can.supprimer) && (
                <ActionMenu
                  items={[
                    ...(can.modifier ? [{ key: "edit", label: t("Modifier"), icon: Pencil, onClick: () => { closeSheet(); p.onEdit(td); } }] : []),
                    ...(agendaPossible() && td.due && toISODate(td.due) ? [{ key: "agenda", label: t("Ajouter à l'agenda"), icon: TtpPlanning, onClick: () => void ajouterAgenda({ titre: td.text, date: toISODate(td.due), notes: td.descr ?? "", vers: buildDeepLink({ open: "cs-tab", tab: "todo", item: td.id }) }, t) }] : []),
                    ...(can.deposer ? [{ key: "file", label: t("Ajouter un fichier"), icon: Upload, onClick: () => fileRef.current?.click() }] : []),
                    ...(can.supprimer ? [{ key: "delete", label: t("Supprimer"), icon: Trash2, danger: true, onClick: () => { closeSheet(); p.onDelete(td); } }] : []),
                  ]}
                />
              )}
              {inSheet && (
                <button
                  type="button"
                  onClick={closeSheet}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
                  aria-label={t("Fermer")}
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>

          {td.descr && <div className="-mt-2"><TexteRepliable className="text-[14px] leading-relaxed text-muted-foreground">{td.descr}</TexteRepliable></div>}

          {/* Où j'en suis : le dernier point ; un message de l'agence ressort en bleu. Tâche suivie
              par l'agence : « Où ça en est » (on ne lui demande pas où il en est d'un travail de l'agence). */}
          {p.progressOn && (last || !estMiseEnPageIphone()) && (
            <button
              type="button"
              onClick={() => {
                pointRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
                pointRef.current?.focus({ preventScroll: true });
              }}
              className={cn(
                "flex w-full flex-col gap-1 rounded-[20px] px-3.5 text-left transition-colors",
                last ? "py-3" : "min-h-12 justify-center",
                awaits ? "bg-primary/[0.07] hover:bg-primary/[0.11]" : "bg-panel hover:bg-rowhover",
              )}
            >
              <span className={cn("flex justify-between gap-2", last ? "items-baseline" : "items-center")}>
                <span className={cn("font-medium", last ? "text-[12px]" : "text-[13px]", awaits ? "text-primary" : "text-muted-foreground")}>
                  <TitreChamp titre={awaits ? "message" : "étape"}>{awaits ? t("Message de l'agence") : suivie ? t("Où ça en est ?") : t("Où j'en suis ?")}</TitreChamp>
                </span>
                {!last && <span className={AJOUTER}><Plus className="h-3.5 w-3.5" /> {t("Écrire")}</span>}
                {last?.date && <span className="text-[11px] tabular-nums text-faint">{last.date}</span>}
              </span>
              {last && <span className="line-clamp-3 whitespace-pre-wrap text-[13px] leading-snug text-foreground [overflow-wrap:anywhere]">{last.text}</span>}
            </button>
          )}

          <dl className="divide-y divide-border overflow-hidden rounded-[20px] bg-panel">
            {shared && <InfoRow label={t("Avec")}><span className="min-w-0 truncate font-medium">{shared}</span></InfoRow>}
            <InfoRow label={t("Statut")}>
              {can.terminer ? (
                <Tabs
                  size="sm"
                  label={t("Statut")}
                  items={STATUS.map((o) => ({ value: o.value, label: t(o.label) }))}
                  value={status}
                  onValueChange={(s) => {
                    if (s !== status) p.onSetStatus(td, s);
                  }}
                />
              ) : (
                // Tâche suivie par l'agence : son statut se lit, l'agence le tient à jour.
                <StatusPill tone={status === "Fait" ? "ok" : status === "En cours" ? "progress" : "closed"}>{t(status)}</StatusPill>
              )}
            </InfoRow>
            <InfoRow label={t("Priorité")}>
              <StatusPill tone={td.priority === "haute" ? "wait" : "closed"} className={td.priority === "haute" ? "bg-priority" : undefined}>{prioLabel(td.priority)}</StatusPill>
            </InfoRow>
            <InfoRow label={t("Échéance")}>
              <span className={cn("font-medium", late > 0 ? TONE_TEXT.late : !due && "text-muted-foreground")}>
                {due ?? EMPTY}
                {late > 0 ? ` · ${t("{n} j de retard", { n: late })}` : ""}
              </span>
            </InfoRow>
            {/* Qui l'a demandée (ou la suit) et quand : une seule ligne. */}
            {suivie ? (
              <InfoRow label={t("Suivie par")} titre="équipe">{t("Ton agence")}</InfoRow>
            ) : (
              <InfoRow label={t("Demandée")} titre="Créée le">{[created, td.source === "agency" ? t("par l'agence") : t("par toi")].filter(Boolean).join(" ")}</InfoRow>
            )}
          </dl>

          {/* Sous-tâches et pièces jointes : une ligne chacune, qui s'ouvre ou s'ajoute d'un toucher, comme
              côté agence (en lecture seule sur une tâche suivie par l'agence). */}
          {(can.sousTaches || subs.length > 0) && (
            <section className="flex flex-col rounded-[20px] bg-panel">
              <button type="button" onClick={() => setSubsOpenId(subsOpen ? null : td.id)} aria-expanded={subsOpen} className="flex min-h-12 w-full items-center justify-between gap-3 px-3.5 text-left">
                <span className="text-[13px] font-medium text-muted-foreground"><TitreChamp titre="tâches">{t("Sous-tâches")}</TitreChamp></span>
                {subs.length ? (
                  <span className="flex shrink-0 items-center gap-1.5 text-[13px] font-medium tabular-nums text-foreground">
                    {t("{done} sur {total}", { done: subDone, total: subs.length })} <ChevronDown className={cn("h-4 w-4 text-faint transition-transform", subsOpen && "rotate-180")} />
                  </span>
                ) : !subsOpen && (
                  <span className={AJOUTER}><Plus className="h-3.5 w-3.5" /> {t("Ajouter")}</span>
                )}
              </button>
              {subs.length > 0 && (
                <div className="mx-3.5 mb-3 h-1 overflow-hidden rounded-full bg-field">
                  <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${(subDone / subs.length) * 100}%` }} />
                </div>
              )}
              {subsOpen && (
                <div className="flex flex-col gap-1.5 px-2.5 pb-2.5">
                  {subs.map((s) => (
                    <div key={s.id} className="group flex items-center gap-2.5 rounded-[14px] bg-surface px-3 py-2">
                      {can.sousTaches ? (
                        <button
                          type="button"
                          onClick={() => toggleSubtask(td, s.id)}
                          aria-label={s.done ? t("Décocher") : t("Cocher")}
                          className={cn(
                            "grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] transition-colors",
                            s.done ? "bg-primary text-primary-foreground" : "border-2 border-faint hover:border-foreground/60",
                          )}
                        >
                          {s.done && <Check className="h-3 w-3" strokeWidth={3} />}
                        </button>
                      ) : (
                        <span
                          aria-hidden
                          className={cn("grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px]", s.done ? "bg-primary text-primary-foreground" : "border-2 border-faint")}
                        >
                          {s.done && <Check className="h-3 w-3" strokeWidth={3} />}
                        </span>
                      )}
                      <span className={cn("min-w-0 flex-1 break-words text-[13px]", s.done ? "text-faint line-through iphone:no-underline" : "text-foreground")}>{s.text}</span>
                      {can.sousTaches && (
                        <button
                          type="button"
                          onClick={() => delSubtask(td, s.id)}
                          aria-label={t("Supprimer la sous-tâche")}
                          className="shrink-0 text-faint transition-opacity hover:text-destructive pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  {can.sousTaches && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        addSubtask(td);
                      }}
                      className="flex h-10 items-center gap-2 rounded-full bg-surface pl-3.5 pr-1"
                    >
                      <input
                        value={subInput}
                        onChange={(e) => setSubInput(e.target.value)}
                        placeholder={t("Ajouter une sous-tâche…")}
                        aria-label={t("Nouvelle sous-tâche")}
                        className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-faint"
                      />
                      <button type="submit" disabled={!subInput.trim()} aria-label={t("Ajouter")} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40">
                        <Plus className="h-4 w-4" />
                      </button>
                    </form>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Pièces jointes (tâche demandée : il ne retire que les siennes ; tâche suivie : il les ouvre) */}
          {(can.deposer || atts.length > 0) && (
            <section className="-mt-2.5 flex flex-col rounded-[20px] bg-panel">
              {can.deposer ? (
                <button type="button" onClick={() => fileRef.current?.click()} disabled={p.uploading} className="flex min-h-12 w-full items-center justify-between gap-3 px-3.5 text-left disabled:opacity-50">
                  <span className="text-[13px] font-medium text-muted-foreground"><TitreChamp titre="pièce jointe">{t("Pièces jointes")}{atts.length ? ` · ${atts.length}` : ""}</TitreChamp></span>
                  <span className={AJOUTER}>{p.uploading ? t("Envoi…") : <><Plus className="h-3.5 w-3.5" /> {t("Ajouter")}</>}</span>
                </button>
              ) : (
                <div className="flex min-h-12 items-center px-3.5 text-[13px] font-medium text-muted-foreground"><TitreChamp titre="pièce jointe">{t("Pièces jointes")} · {atts.length}</TitreChamp></div>
              )}
              {atts.map((a) => (
                <div key={a.path} className="group mx-2.5 mb-2 flex items-center gap-3 rounded-[14px] bg-surface p-2.5">
                  <button type="button" onClick={() => p.onOpenAttachment(a)} className="shrink-0" title={t("Ouvrir")}><FileCard formatFile={fileFormatOf(a.name)} /></button>
                  <button type="button" onClick={() => p.onOpenAttachment(a)} className="min-w-0 flex-1 text-left">
                    <div className="truncate text-[13px] font-medium text-foreground hover:underline">{a.name}</div>
                    <div className="text-[11px] text-faint">{a.size}</div>
                  </button>
                  {ctPeutRetirer(td, a.path, p.mesFichiers ?? "creator-uploads/") && (
                    <button type="button" onClick={() => p.onRemoveAttachment(td, a.path)} className="shrink-0 text-faint transition-opacity hover:text-destructive pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100" title={t("Retirer")} aria-label={t("Retirer")}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
              {can.deposer && <input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => { p.onUpload(td, e.target.files); e.target.value = ""; }} />}
            </section>
          )}

          {/* Échanges avec l'agence : points d'avancement, questions, réponses */}
          {p.progressOn && (
            <section className="flex flex-col gap-2">
              <h3 className="text-[14px] font-medium text-foreground">{t("Échanges avec l'agence")}</h3>
              {points.length ? (
                <ol className="flex flex-col gap-1.5 rounded-[20px] bg-panel px-3.5 py-2.5">
                  {points.map((pt, i) => (
                    <li key={i} className="flex flex-col">
                      {(pt.date || pt.who) && (
                        <span className={cn("text-[11px] tabular-nums", pt.who === "Agence" ? "font-medium text-primary" : "text-faint")}>
                          {[whoLabel(pt.who), pt.date].filter(Boolean).join(" · ")}
                        </span>
                      )}
                      <TexteRepliable className="text-[13px] leading-relaxed text-foreground">{pt.text}</TexteRepliable>
                    </li>
                  ))}
                </ol>
              ) : null}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void addPoint(td);
                }}
                className="flex h-11 items-center gap-2 rounded-full bg-field pl-4 pr-1.5"
              >
                <input
                  ref={pointRef}
                  value={pointInput}
                  onChange={(e) => setPointInput(e.target.value)}
                  placeholder={awaits ? t("Réponds à l'agence…") : suivie ? t("Écris à ton agence…") : t("Où en es-tu ?")}
                  aria-label={t("Nouveau point d'avancement")}
                  className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-faint"
                />
                <button
                  type="submit"
                  disabled={!pointInput.trim()}
                  aria-label={t("Envoyer")}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-30"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
              </form>
            </section>
          )}
        </div>

        {/* Actions, hors de la zone qui défile (aucune sur une tâche suivie par l'agence ;
            Reporter : seulement sur sa tâche) */}
        {(can.terminer || can.modifier) && (
          <div className="mt-3 flex shrink-0 flex-col gap-2 border-t border-border pt-4">
            {postponeOpen && can.modifier && (
              <div className="flex flex-col gap-2 rounded-[20px] bg-panel p-3">
                <span className="text-[12px] font-medium text-muted-foreground">{t("Nouvelle échéance")}</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: t("+ 1 jour"), n: 1 },
                    { label: t("+ 1 semaine"), n: 7 },
                  ].map((o) => (
                    <button
                      key={o.n}
                      type="button"
                      onClick={() => void postpone(td, ctPostpone(td, o.n, today))}
                      className="h-8 rounded-full bg-surface px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover"
                    >
                      {o.label}
                    </button>
                  ))}
                  <input
                    type="date"
                    aria-label={t("Autre date")}
                    defaultValue={toISODate(td.due)}
                    onChange={(e) => {
                      if (e.target.value) void postpone(td, e.target.value);
                    }}
                    className="h-8 min-w-0 flex-1 rounded-full border border-border bg-surface px-3 text-[12px] text-foreground outline-none focus:border-primary"
                  />
                </div>
              </div>
            )}
            {can.terminer && (
              <button
                type="button"
                onClick={() => p.onToggleDone(td)}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 max-md:h-12 max-md:text-[16px]"
              >
                {td.done ? <RotateCcw className="h-4 w-4" /> : <Check className="h-4 w-4" strokeWidth={2.5} />}
                {td.done ? t("Rouvrir") : t("Terminer")}
              </button>
            )}
            {!td.done && can.modifier && (
              <button
                type="button"
                onClick={() => setPostponeOpen((v) => !v)}
                aria-expanded={postponeOpen}
                className={cn(
                  "flex h-10 items-center justify-center gap-1.5 rounded-full bg-field px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover max-md:h-12 max-md:text-[15px]",
                  postponeOpen && "ring-[1.5px] ring-inset ring-primary",
                )}
              >
                <TtpPlanning className="h-4 w-4" /> {t("Reporter")}
              </button>
            )}
          </div>
        )}
      </>
    );
  };

  // ── Colonnes (par statut) ──
  const renderColumns = () => (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {STATUS.map((col) => {
        const colRows = filtered.filter((r) => ctStatus(r) === col.value);
        return (
          <div key={col.value} className="flex flex-col gap-2 rounded-[20px] border border-border bg-surface shadow-card p-2.5">
            <div className="flex items-center justify-between px-1.5 pt-1">
              <div className="flex items-center gap-2">
                <span className={cn("h-2 w-2 rounded-full", col.dot)} />
                <span className="text-[13px] font-medium text-foreground">{t(col.label)}</span>
              </div>
              <span className="text-[12px] font-medium tabular-nums text-muted-foreground">{colRows.length}</span>
            </div>
            {colRows.length === 0 ? (
              <div className="px-2 py-8 text-center text-[12px] text-faint">{t("Aucune tâche")}</div>
            ) : (
              colRows.map((td) => {
                const late = ctLateDays(td, today);
                const due = dueText(td);
                return (
                  <button
                    key={td.id}
                    type="button"
                    onClick={() => pick(td.id)}
                    className="flex flex-col gap-1.5 rounded-[20px] bg-panel p-3 text-left transition-colors hover:bg-rowhover"
                  >
                    <span className="flex items-start gap-2">
                      {td.priority === "haute" && <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-priority" />}
                      <span className={cn("line-clamp-2 text-[13px] font-medium leading-snug text-foreground [overflow-wrap:anywhere]", td.done && "text-muted-foreground line-through iphone:no-underline")}>{td.text}</span>
                    </span>
                    {(due || late > 0) && (
                      <span className={cn("text-[12px]", late > 0 ? TONE_TEXT.late : "text-muted-foreground")}>
                        {late > 0 ? t("{n} j de retard", { n: late }) : due}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        );
      })}
    </div>
  );

  // ── Contenu ──
  let content: ReactNode;
  if (rows.length === 0) {
    content = <EmptyState icon={Check} title={t("Aucune tâche.")} />;
  } else if (view === "colonnes") {
    content = renderColumns();
  } else if (toutFait) {
    // « Tout est fait » est déjà écrit juste au-dessus : pas une seconde carte qui dit « rien », mais ce qu'il a fini.
    content = dernieres.length > 0 ? (
      <section className="mt-6">
        <h2 className="titre-groupe px-1 pb-2.5 text-[20px] font-semibold tracking-[-0.02em] text-foreground">{t("Faites récemment")}</h2>
        <ul className="lignes flex flex-col gap-0.5 iphone:[--retrait:54px] rounded-[20px] border border-border bg-surface shadow-card p-1.5">{dernieres.map(renderRow)}</ul>
      </section>
    ) : null;
  } else if (groups.length === 0) {
    content = (
      <EmptyState className="iphone:mt-4" icon={Check} title={mine.length === 0 ? t("Aucune tâche.") : filter === "terminees" ? t("Aucune tâche faite.") : t("Aucune tâche pour ces filtres.")} />
    );
  } else {
    content = (
      <div className="flex flex-col gap-4 max-md:pt-4">
        {groups.map((g) => (
          <section key={g.key}>
            <div className="flex items-center gap-2 px-1 pb-2">
              <span aria-hidden className={cn("h-2 w-2 rounded-full", g.key === "haute" ? "bg-priority" : "bg-faint")} />
              <h3 className="text-[13px] font-medium text-foreground">{t(GROUP_LABEL[g.key])}</h3>
              <span className="ml-auto text-[12px] font-medium tabular-nums text-muted-foreground">{g.rows.length}</span>
            </div>
            <ul className="lignes flex flex-col gap-0.5 iphone:[--retrait:54px] rounded-[20px] border border-border bg-surface shadow-card p-1.5">{g.rows.map(renderRow)}</ul>
          </section>
        ))}
      </div>
    );
  }
  // « Ton agence s'en occupe » : sous la liste (et sous les colonnes), à lire et à commenter.
  // Le titre « Pour toi » n'apparaît que si cette section est là.
  const agencySection =
    agencyRows.length > 0 ? (
      <section className="mt-6">
        <div className="flex items-center gap-2 px-1 pb-2">
          <h2 className="text-[15px] font-medium text-foreground">{t("Ton agence s'en occupe")}</h2>
          <HelpTip title={t("Ton agence s'en occupe")}>{t("Ce que ton agence fait pour toi. Tu peux répondre.")}</HelpTip>
          <span className="ml-auto text-[12px] font-medium tabular-nums text-muted-foreground">{agencyRows.length}</span>
        </div>
        <ul className="lignes flex flex-col gap-0.5 iphone:[--retrait:54px] rounded-[20px] border border-border bg-surface shadow-card p-1.5">{agencyRows.map(renderRow)}</ul>
      </section>
    ) : null;

  const filterGroups: FilterGroup[] = [
    ...(view === "liste"
      ? [{
          id: "statut",
          label: t("Statut"),
          value: filter,
          onChange: (v: string) => setFilter(v as CtFilter),
          options: FILTERS.map((f) => ({ value: f.id, label: t(f.label), count: mine.filter((r) => ctMatchFilter(f.id, r, today)).length })),
        }]
      : []),
    {
      id: "priorite",
      label: t("Priorité"),
      value: prio ?? "__all__",
      onChange: (v: string) => setPrio(v === "__all__" ? null : (v as CtPriority)),
      options: [
        { value: "__all__", label: t("Toutes") },
        { value: "haute", label: t("Haute") },
        { value: "moyenne", label: t("Moyenne") },
        { value: "basse", label: t("Basse") },
      ],
    },
  ];
  const activeCount = (prio ? 1 : 0) + (view === "liste" && filter !== "encours" ? 1 : 0);

  const filtres = (
    <FilterPanel
      title={t("Filtres")}
      activeCount={activeCount}
      groups={filterGroups}
      rond={iosPhone}
      onClear={() => {
        setFilter("encours");
        setPrio(null);
      }}
    />
  );
  const point = ctPoint(rows, today);

  return (
    <div>
      {/* Téléphone : où il en est, en un coup d'œil. Les filtres sont dans la barre du haut. */}
      {iosPhone && rows.length > 0 && filtres}
      {iosPhone && rows.length > 0 && (
        <section className="flex items-center gap-4 rounded-[24px] bg-surface p-4">
          <AnneauLueur ton={point.reste ? "avance" : "ok"} etat={point.reste ? point.part : "ferme"} taille={60} trait={3.6}>
            {point.reste ? <span className="text-[15px] font-medium tabular-nums leading-none text-foreground">{point.faites}/{point.reste + point.faites}</span> : <Check className="h-6 w-6 text-foreground" />}
          </AnneauLueur>
          <div className="min-w-0 flex-1">
            <p className="text-[20px] font-medium leading-tight tracking-[-0.01em]">{point.reste ? t("{n} à faire", { n: point.reste }) : t("Tout est fait")}</p>
            <p className="mt-1 text-pretty text-[13px] leading-snug text-muted-foreground">
              {[
                point.retard ? t("{n} en retard", { n: point.retard }) : null,
                point.aujourdhui ? t("{n} pour aujourd'hui", { n: point.aujourdhui }) : null,
                point.faites ? t(point.faites > 1 ? "{n} faites cette semaine" : "{n} faite cette semaine", { n: point.faites }) : null,
              ].filter(Boolean)[0] || t("Rien pour aujourd'hui")}
            </p>
          </div>
        </section>
      )}
      <PageHeaderRow>
        {rows.length > 0 && !iosPhone && filtres}
        {!iosPhone && (
          <Tabs
            size="sm"
            label={t("Affichage")}
            items={[
              { value: "liste", label: t("Liste"), icon: <List className="h-3.5 w-3.5" />, hideLabel: "mobile" },
              { value: "colonnes", label: t("Colonnes"), icon: <Columns3 className="h-3.5 w-3.5" />, hideLabel: "mobile" },
            ]}
            value={view}
            onValueChange={(v) => setView(v as "liste" | "colonnes")}
          />
        )}
        <AddButton navBar label={t("Tâche")} onClick={p.onAdd} />
      </PageHeaderRow>

      <div className={cn(showInspector && "grid grid-cols-[minmax(0,1fr)_340px] items-start gap-5")}>
        <div className="min-w-0">
          {mine.length > 0 && !iosPhone && (
            // Même bande de chiffres que le To-do de l'agence (tour visuel du 22/12).
            <CardB className="mb-5 p-2 iphone:mb-1 iphone:bg-transparent iphone:p-0! sm:p-3">
              <div className="tuiles grid grid-cols-2 gap-1 sm:grid-cols-4">
                {KPIS.map((k) => (
                  <BigStat
                    key={k.id}
                    label={k.label}
                    value={String(kpis[k.id])}
                    late={k.id === "retard" && kpis[k.id] > 0}
                    muted={k.id === "terminees"}
                    active={activeKpi === k.id}
                    onClick={() => pickKpi(k.id)}
                  />
                ))}
              </div>
            </CardB>
          )}
          {p.form}
          {agencySection && !toutFait && <h2 className="px-1 pb-2 text-[15px] font-medium text-foreground">{t("Pour toi")}</h2>}
          {content}
          {agencySection}
        </div>

        {showInspector && (
          <aside aria-label={t("Fiche de la tâche")} className="sticky top-5 flex max-h-[calc(100dvh-2.5rem)] flex-col rounded-[20px] border border-border bg-surface shadow-card p-5">
            {inspected ? renderInspector(inspected, false) : <p className="m-auto text-center text-[13px] text-muted-foreground">{t("Aucune tâche à afficher.")}</p>}
          </aside>
        )}
      </div>

      {sheetRow && (
        <Overlay className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" label={sheetRow.text} onClose={closeSheet}>
          <div className="feuille-groupee flex max-h-[88dvh] w-full max-w-md flex-col rounded-[20px] border border-border bg-surface p-5 shadow-card" onClick={(e) => e.stopPropagation()}>
            {renderInspector(sheetRow, true)}
          </div>
        </Overlay>
      )}
    </div>
  );
}
