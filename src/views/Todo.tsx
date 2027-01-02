import { estMiseEnPageIphone } from "@/lib/appNative";
import { EmptyState } from "@/components/ui/empty-state";
import { buildDeepLink } from "@/lib/deepLink";
import { agendaPossible, ajouterAgenda } from "@/lib/agendaDb";
import { contexte, programmer } from "@/lib/programmer";
import { useIsPhone } from "@/lib/iosUi";
import { relanceRefOf } from "@/lib/relance";
import { recordReminder } from "@/lib/useRelanceInvoices";
import { supabase } from "@/lib/supabase";
import { TtpChecklist, TtpClock, TtpMission, TtpPlanning, TtpProgress, TtpRepeat } from "@/components/icons/ttp-icons";
import { cn, titleCase } from "@/lib/utils";
import { useSearch, matchQuery } from "@/lib/search";
import { dbInsert, dbUpdate, nextOrder } from "@/lib/db";
import { dbTrash } from "@/lib/trash";
import { toast } from "@/components/ui/toast";
import { toastTrashed } from "@/lib/trashUndo";
import {
  AddMenuButton,
  InlineForm,
  TextField,
  SelectField,
  AutoGrowTextField,
  Field,
  Picker,
} from "@/components/ui/form";
import { BOUTON_VALEUR, Groupe } from "@/components/ui/feuille-contexte";
import { ActionMenu, ConfirmDialog } from "@/components/ui/action-menu";
import { FilterPanel, type FilterGroup } from "@/components/ui/filter-panel";
import { Tabs } from "@/components/ui/animated-tabs";
import { StatusPill } from "@/components/ui/status-pill";
import { Kbd } from "@/components/ui/kbd";
import { CreatorMultiPicker, CreatorStack } from "@/components/ui/creator-multi-picker";
import { SwipeRow } from "@/components/mobile/swipe-row";
import { useCreators } from "@/lib/useCreators";
import { proposerPrevenir } from "@/lib/prevenirCreateurEvent";
import { notifyCreator, notifyCreatorsChange } from "@/lib/push";
import type { ActivityWhat } from "@/lib/activityEvents";
import { markActivityRead, useActivityEvents } from "@/lib/useActivityEvents";
import { NewDot } from "@/components/ui/new-dot";
import { writeTodoStatus } from "@/lib/todoStatus";
import { lireTaches } from "@/lib/tachesDb";
import { requestIntent, useIntent } from "@/lib/openIntent";
import { parseDeepLink } from "@/lib/deepLink";
import { useLiveKey } from "@/lib/useLive";
import { fmtDay, fmtDayTime, toISODate, todayISO } from "@/lib/dates";
import { useStickyState } from "@/lib/useStickyState";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { insertMention, mentionAt, mentionSuggestions, parseQuickAdd } from "@/lib/todoQuickAdd";
import { creatorsLabel, creatorsPatch, hasCreator, joinNames, todoCreators } from "@/lib/todoCreators";
import { CollabField, ObjectCollabLink, linkNewToCollab } from "@/components/collab-links";
import { noteCreatorsColumn, todosHaveCreators } from "@/lib/todoCreatorsDb";
import { aPrevenirApresConfier, creatorsANotifier, memesCreateurs, mentionCachee, patchConfier, pushFinTache, visibiliteCreation } from "@/lib/todoDemande";
import { notePourCreateurColumn, todosHavePourCreateur } from "@/lib/todoDemandeDb";
import { AlerteTacheVisible } from "@/components/tache-discrete";
import { alerteTache, CHAMPS_INTERNE, verdictModification } from "../../supabase/functions/_shared/tacheDiscrete.ts";
import { detailClos, detailRendu, ditReprise, ditSuivi, estSuivi, parReprise } from "../../supabase/functions/_shared/suiviClaude.ts";
import { Checkbox } from "@/components/ui/checkbox";
import { appendPoint, latestPoint, parsePoints, progressColumnMissing } from "@/lib/todoProgress";
import { TONE_DOT, TONE_TEXT, type StatusTone } from "@/lib/statusTone";
import { useAppState, mergeAppStateKey, getAppState, invalidateAppState, type AppState } from "@/lib/appState";
import { getCache, setCache } from "@/lib/viewCache";
import { openExternal, openLater } from "@/lib/openLater";
import { StatusSelect, type StatusOption } from "@/components/ui/status-select";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { X, Pencil, Trash2, MessageSquarePlus, Check, List, Columns3, UserRound, Building2, Plus, Upload, Type, AlignLeft, CalendarClock, ArrowUp, Forward, RotateCcw, Paperclip, ChevronDown, ChevronRight, Search } from "@/components/icons";
import { WeeklyRoutines } from "@/components/WeeklyRoutines";
import { ALFRED, aLaColonne, choixResponsable, filtrerQui, LIBRE, libelleResponsable, nomDe, optionsResponsable, type FiltreQui, type Personne } from "@/lib/todoResponsable";
import { champsResponsable, chargerPersonnes, designer, noteResponsableColumn, prendre, relireResponsable, todosHaveAssignee } from "@/lib/todoResponsableDb";
import { teamUserId } from "@/lib/team";
import { FileCard, fileFormatOf } from "@/components/ui/file-card-collections";
import { PageHeaderRow } from "@/components/ui/page-header";
import { BigStat, CardB } from "@/components/ui/big-stat";
import { DoneCircle, InfoRow } from "@/components/todo-parts";
import { Overlay, useIosPhone } from "@/components/mobile/ios-sheet";
import { haptic } from "@/lib/haptics";
import { TodoTri } from "@/components/todo-tri";
import { aTrier, autreTacheDansFiche, dateReport, estClassee, faitParSansMarque, ouvrirTache, relancesSansReponse, vueAAfficher } from "@/lib/todoTri";
import { LoadingRows, LoadingStat } from "@/components/ui/loading";
import { TitreChamp } from "@/components/ui/titre-champ";
import { TexteRepliable } from "@/components/ui/texte-repliable";
import { ListeLongue } from "@/components/ui/liste-longue";

type Priority = "haute" | "moyenne" | "basse";
type Source = "agency" | "creator";

type Subtask = { id: string; text: string; done: boolean };
type Attachment = { name: string; size: string; path: string };
type Row = {
  id: string;
  text: string;
  descr: string | null;
  tag: string | null;
  due: string | null;
  /** Premier créateur de la liste (gardé pour les anciens lecteurs). */
  creator: string | null;
  /** Tous les créateurs de la tâche (colonne ajoutée par le SQL 2026-10-21 ; absente avant). */
  creators?: string[] | null;
  priority: Priority;
  source: Source;
  done: boolean;
  status?: string | null;
  sort_order: number;
  created_at: string | null;
  subtasks?: Subtask[] | null;
  attachments?: Attachment[] | null;
  /** Traçabilité du « Fait » : quand et par qui (colonnes ajoutées par le SQL équipe). */
  done_at?: string | null;
  done_by?: string | null;
  /** Points d'avancement, visibles du créateur (SQL 2026-10-22 ; avant : blob `itemNotes`). */
  progress?: string | null;
  /** Tâche de l'agence que le créateur voit dans son espace (SQL 2026-11-24 ; défaut : interne). */
  visible_createur?: boolean | null;
  /** Tâche de l'agence DEMANDÉE au créateur : il peut la terminer (SQL 2026-11-27, défaut false ;
   *  colonne absente avant ce SQL : undefined). Sinon il la lit dans « Ton agence s'en occupe ». */
  pour_createur?: boolean | null;
  /** Qui s'en charge (SQL 2026-12-20) : un compte, ou null = Libre. Absente avant le SQL. */
  assignee?: string | null;
  /** Qui l'a donnée ou prise (posé par la base). */
  assigned_by?: string | null;
};

/** Créateurs prévenus des nouveautés d'une tâche (push) : aucun si elle est interne, ni si
 *  l'agence la suit sans la leur demander (« Ton agence s'en occupe », contrat a6). */
const shownTo = (r: Pick<Row, "source" | "visible_createur" | "pour_createur" | "creator" | "creators">): string[] => creatorsANotifier(r);

let _stid = 0;
const stid = () => `st${Date.now().toString(36)}${(_stid += 1)}`;

const TODO_STATUS_OPTS: StatusOption[] = [
  { value: "À faire", label: "À faire", dot: TONE_DOT.wait },
  { value: "En cours", label: "En cours", dot: TONE_DOT.progress },
  { value: "Fait", label: "Fait", dot: TONE_DOT.ok },
];
/** Statut affiché : colonne status si présente, sinon dérivé de `done`. */
const todoStatus = (r: Row): string => r.status ?? (r.done ? "Fait" : "À faire");
/** Une tâche terminée est TOUJOURS « Fait » (le statut stocké peut être en retard sur `done`). */
const statusOf = (r: Row): string => (estSuivi(r) ? "" : r.done ? "Fait" : todoStatus(r));
/** Faite pour de bon : un suivi du Claude de Gianni est coché dans la base, mais pas fait. */
const faite = (r: Row): boolean => r.done && !estSuivi(r);

/** Libellé SÛR de la priorité. `todos.priority` n'a pas de contrainte CHECK en base →
 *  une valeur inconnue (legacy/import) est possible ; repli sur la valeur brute. */
const PRIO_LABEL: Record<Priority, string> = { haute: "Haute", moyenne: "Moyenne", basse: "Basse" };
const prioLabel = (p: string): string => (Object.hasOwn(PRIO_LABEL, p) ? PRIO_LABEL[p as Priority] : p || "Aucune");
/** Couleur de la priorité : haute = attente (orange), le reste en gris clôturé. */
const prioTone = (p: string): StatusTone => (p === "haute" ? "wait" : "closed");

// Groupes de la liste, par priorité (une priorité inconnue tombe dans « Autre »).
const PRIO_GROUPS: { key: Priority | "autre"; label: string }[] = [
  { key: "haute", label: "Priorité haute" },
  { key: "moyenne", label: "Priorité moyenne" },
  { key: "basse", label: "Priorité basse" },
  { key: "autre", label: "Autre priorité" },
];

// ── Dates (toujours en date LOCALE, jamais d'UTC) ──
const isoOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** "YYYY-MM-DD" → minuit local. */
const localDay = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const plusDaysISO = (iso: string, n: number) => {
  const d = localDay(iso);
  d.setDate(d.getDate() + n);
  return isoOf(d);
};
/** Jours de retard d'une tâche ouverte dont l'échéance est passée (0 sinon). */
/**
 * Description d'une tâche, lisible (Marc, 22/12 : « trop d'infos ») : la partie « Action : … » (ce
 * qu'il faut faire) sort en premier, en noir ; le contexte reste en gris, coupé à 3 lignes avec « Voir plus ».
 */
function DescriptionTache({ texte }: { texte: string }) {
  const m = texte.match(/^([\s\S]*?)\s*(?:Action|À faire)\s*:\s*([\s\S]+)$/);
  const action = m ? m[2].trim() : null;
  const contexte = (m ? m[1] : texte).trim();
  return (
    <div className="-mt-2 flex flex-col gap-2.5">
      {action && (
        <div className="rounded-[14px] bg-field px-3 py-2.5">
          <span className="block text-[12px] text-muted-foreground">À faire</span>
          <TexteRepliable lignes={5} className="mt-0.5 text-[14px] leading-[1.5] text-foreground">{action}</TexteRepliable>
        </div>
      )}
      {contexte && <TexteRepliable lignes={3} className="text-[13px] leading-[1.55] text-muted-foreground">{contexte}</TexteRepliable>}
    </div>
  );
}

function lateDays(r: Row): number {
  if (r.done) return 0;
  const iso = toISODate(r.due);
  const today = todayISO();
  if (!iso || iso >= today) return 0;
  return Math.round((localDay(today).getTime() - localDay(iso).getTime()) / 86400000);
}
/** Titre de ligne : 45 caractères au plus, le texte entier reste dans la fiche et au survol. */
const clip45 = (t: string) => (t.length > 45 ? `${t.slice(0, 44).trimEnd()}…` : t);
/** « 13 oct. » (ligne de la liste), null si aucune date. */
const shortDay = (iso: string | null | undefined): string | null => fmtDay(iso) || null;
/** Échéance lisible : « 14 oct. », texte libre gardé tel quel (« fin juin »), null si aucune. */
function dueLabel(due: string | null): string | null {
  const iso = toISODate(due);
  if (iso) return fmtDay(iso);
  const t = (due ?? "").trim();
  return t && t !== "—" ? t : null;
}
/** Point de départ d'un report : l'échéance si elle est à venir, sinon aujourd'hui. */
const postponeBase = (r: Row): string => {
  const iso = toISODate(r.due);
  const today = todayISO();
  return iso && iso > today ? iso : today;
};

/** « le 3 oct. à 14:32 · Marc » : quand et par qui une tâche a été faite (ou classée : le
 *  repère « classée sans suite » est dit par le libellé de la ligne, pas répété ici). */
const formatDone = (r: Pick<Row, "done_at" | "done_by">): string | null => {
  if (!r.done_at) return null;
  const qui = faitParSansMarque(r.done_by);
  return `le ${fmtDayTime(r.done_at)}${qui ? ` · ${qui}` : ""}`;
};

// Écran large (≥ 1024 px) : liste + fiche à droite. En dessous, la fiche s'ouvre en feuille.
const desktopMq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(min-width: 1024px)") : null;
function useIsDesktop(): boolean {
  return useSyncExternalStore(
    (fn) => {
      desktopMq?.addEventListener("change", fn);
      return () => desktopMq?.removeEventListener("change", fn);
    },
    () => !!desktopMq?.matches,
    () => true,
  );
}

/**
 * Fiche de droite : sa hauteur suit la place visible sous elle (de son haut jusqu'au bas
 * de l'écran, 20 px de marge). Sans ça, tant que la page n'a pas défilé, le bas de la
 * fiche (points d'avancement, boutons) sortait de l'écran.
 */
function useFitViewport(ref: React.RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    let raf = 0;
    const fit = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const top = Math.max(el.getBoundingClientRect().top, 20);
        el.style.maxHeight = `${Math.max(320, Math.round(window.innerHeight - top - 20))}px`;
      });
    };
    fit();
    // Le défilement se fait dans le conteneur de l'app (pas la fenêtre) : écoute en capture.
    window.addEventListener("scroll", fit, { capture: true, passive: true });
    window.addEventListener("resize", fit);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", fit, { capture: true });
      window.removeEventListener("resize", fit);
      el.style.maxHeight = "";
    };
  }, [ref, active]);
}

// Filtre créateur : null = tous, "__agency__" = agence, sinon nom du créateur.
type CreatorFilter = null | "__agency__" | string;
// Filtre priorité : null = toutes, sinon la priorité.
type PriorityFilter = null | Priority;

// Filtre de vue par statut (comme CreatorSpace) + « En retard » (échéance passée).
type TodoFilter = "encours" | "retard" | "suivis" | "terminees" | "toutes";
const TODO_FILTERS: { id: TodoFilter; label: string }[] = [
  { id: "encours", label: "Pas terminées" },
  { id: "retard", label: "En retard" },
  { id: "suivis", label: "Suivis par Claude" },
  { id: "terminees", label: "Terminées" },
  { id: "toutes", label: "Toutes" },
];
const matchTodoFilter = (f: TodoFilter, r: Row) =>
  f === "encours" ? !r.done : f === "retard" ? lateDays(r) > 0 : f === "suivis" ? estSuivi(r) : f === "terminees" ? faite(r) : true;

// Tuiles du haut : chacune est un filtre de la liste.
type KpiId = "encours" | "retard" | "prioritaires" | "terminees";

export function Todo() {
  const iosPhone = useIosPhone();
  const telephone = useIsPhone();
  const [rows, setRows] = useState<Row[] | null>(() => getCache<Row[]>("todos"));
  const [error, setError] = useState(false);
  const { query } = useSearch();
  const creators = useCreators();
  // Noms du roster : « un autre créateur » dans l'avertissement des tâches visibles.
  const roster = useMemo(() => creators.map((c) => c.name), [creators]);
  const live = useLiveKey();
  const isDesktop = useIsDesktop();

  const [formOpen, setFormOpen] = useState(false);
  const [routineAdd, setRoutineAdd] = useState(0); // « + Tâche → Chaque semaine »
  const [text, setText] = useState("");
  const [descr, setDescr] = useState("");
  const [note, setNote] = useState("");
  const [due, setDue] = useState("");
  const [priority, setPriority] = useState<Priority>("moyenne");
  const [creatorList, setCreatorList] = useState<string[]>([]);
  const [collabId, setCollabId] = useState(""); // formulaire : collab à relier (après le SQL collab_id)
  // Formulaire : qui s'en charge ("" = moi, défaut choisi par Marc ; LIBRE ; sinon un user_id).
  const [formQui, setFormQui] = useState("");
  // Bouton dédié « Tâche agence » : ouvre le formulaire verrouillé sur l'agence
  // (aucun créateur) et masque le champ « Pour qui » → tâche interne, sans créateur.
  const [forceAgency, setForceAgency] = useState(false);
  // « Passer en interne » de l'avertissement du formulaire (adresse, montant, commission ou autre
  // créateur dans une tâche que le créateur verrait) : la tâche est créée avec les deux cases à false.
  const [formInterne, setFormInterne] = useState(false);
  // « + » d'Aujourd'hui ou « Nouvelle tâche » de la palette ⌘K : ouvre le formulaire.
  // Avec un nom (balayage d'un créateur dans le Roster) : la tâche est déjà pour lui.
  useIntent("todo:new", (createur) => {
    setForceAgency(false);
    if (createur) setCreatorList([createur]);
    setFormOpen(true);
  });
  // Repères « nouveau » : tâches sur lesquelles un créateur a écrit (activity_events).
  const activity = useActivityEvents("agency");
  // Lien vers une tâche (notification, Alfred, « À corriger ») : ouvre sa fiche, en fermant le
  // tri s'il est ouvert (`ouvrirDepuisLien`, plus bas).
  const pickRef = useRef<(id: string) => void>(() => {});
  useIntent("todo:open", (id) => {
    if (id) pickRef.current(id);
  });

  // Points d'avancement : colonne `todos.progress` (le créateur les voit) ; avant le SQL
  // 2026-10-22, ou pour une tâche pas encore reprise, l'ancien blob agence `itemNotes`.
  const { data: notesData } = useAppState<Record<string, string>>(
    (s: AppState) => (s["itemNotes"] as Record<string, string>) ?? {},
  );
  const [notes, setNotes] = useState<Record<string, string>>({});
  useEffect(() => {
    if (notesData) setNotes(notesData);
  }, [notesData]);
  const noteOf = (id: string): string => {
    const col = (rows ?? []).find((r) => r.id === id)?.progress;
    return col && col.trim() ? col : notes[id] ?? "";
  };
  // Ancien rangement (blob) : avant le SQL, ou si la colonne manque.
  const saveNoteBlob = async (id: string, value: string): Promise<boolean> => {
    try {
      // Relit la map FRAÎCHE avant d'écrire (jamais depuis l'état local : on
      // écraserait les commentaires posés depuis un autre poste / pas encore chargés).
      invalidateAppState();
      const fresh = ((await getAppState())["itemNotes"] as Record<string, string>) ?? {};
      const next = { ...fresh };
      if (value.trim()) next[id] = value.trim();
      else delete next[id];
      // N'envoie QUE ce commentaire (posé ou retiré), fusionné côté base.
      const ok = value.trim()
        ? await mergeAppStateKey("itemNotes", { [id]: value.trim() })
        : await mergeAppStateKey("itemNotes", {}, [id]);
      if (!ok) return false;
      setNotes(next);
      return true;
    } catch {
      return false; // lecture du blob impossible (réseau…)
    }
  };
  // Renvoie true si le commentaire est bien enregistré (les appelants affichent le toast).
  const saveNote = async (id: string, value: string): Promise<boolean> => {
    const v = value.trim();
    if (v === noteOf(id).trim()) return true; // rien de changé
    const { error } = await supabase.from("todos").update({ progress: v || null }).eq("id", id);
    if (error) return progressColumnMissing(error) ? saveNoteBlob(id, v) : false;
    setRows((prev) => (prev ?? []).map((r) => (r.id === id ? { ...r, progress: v || null } : r)));
    // L'ancien point du blob ne doit pas revenir (ex. avancement vidé) : retiré, sans bloquer.
    if (notes[id]) void saveNoteBlob(id, "");
    return true;
  };
  // Édition du commentaire d'avancement (dans la fiche).
  const [noteEditId, setNoteEditId] = useState<string | null>(null);
  const [noteEditText, setNoteEditText] = useState("");
  const startNote = (id: string) => {
    setNoteEditId(id);
    setNoteEditText(noteOf(id));
  };
  // « Points d'avancement » : un nouveau point s'ajoute à la suite du commentaire.
  const [pointInput, setPointInput] = useState("");
  const pointRef = useRef<HTMLInputElement>(null);
  // « Où j'en suis » (haut de la fiche) : descend jusqu'au champ d'ajout d'un point.
  const focusPoint = (id: string) => {
    if (noteEditId === id) return;
    const el = pointRef.current;
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.focus({ preventScroll: true });
  };
  const addPoint = async (row: Row) => {
    const t = pointInput.trim();
    if (!t) return;
    // Point daté (« 21/10/2026 · … ») ajouté à la suite des précédents.
    // On part de l'avancement RELU en base : le créateur a pu ajouter un point entre-temps.
    const { data: live } = await supabase.from("todos").select("progress").eq("id", row.id).maybeSingle();
    const liveNote = (live as { progress?: string | null } | null)?.progress;
    const base = typeof liveNote === "string" && liveNote.trim() ? liveNote : noteOf(row.id);
    if (await saveNote(row.id, appendPoint(base, t, new Date(), "Agence"))) {
      setPointInput("");
      toast("Point d'avancement ajouté ✓");
      notifyCreatorsChange("todo", shownTo(row), "progress", row.text, row.id);
    } else {
      toast("Avancement non enregistré, réessaie");
    }
  };

  const [creatorFilter, setCreatorFilter] = useState<CreatorFilter>(null);
  // « Qui s'en charge » (SQL 2026-12-20) : comptes de l'équipe et freelances, et le compte connecté.
  const [personnes, setPersonnes] = useState<Personne[]>([]);
  useEffect(() => {
    void chargerPersonnes().then(setPersonnes);
  }, []);
  const moi = teamUserId();
  const [quiFilter, setQuiFilter] = useState<FiltreQui>("tous");
  // Filtres priorité et statut : retenus sur l'appareil (les tuiles du haut les pilotent).
  const [prioRaw, setPrioRaw] = useStickyState("todo:priorite", ["__all__", "haute", "moyenne", "basse"] as const, "__all__");
  const priorityFilter: PriorityFilter = prioRaw === "__all__" ? null : prioRaw;
  const setPriorityFilter = (p: PriorityFilter) => setPrioRaw(p ?? "__all__");
  const [todoFilter, setTodoFilter] = useStickyState<TodoFilter>("todo:statut", ["encours", "retard", "suivis", "terminees", "toutes"], "encours");
  // Bloc « Équipe » de l'accueil (app iPhone) : les tâches en cours d'une personne.
  useIntent("todo:qui", (id) => {
    if (!id) return;
    setQuiFilter(`u:${id}`);
    setCreatorFilter(null);
    setPriorityFilter(null);
    setTodoFilter("encours");
  });

  // Tâche ouverte dans la fiche (à droite sur grand écran, en feuille sinon).
  const [selId, setSelId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Panneaux de la fiche, liés à UNE tâche (changer de tâche les referme).
  const [pane, setPane] = useState<{ id: string; kind: "reporter" | "deleguer" } | null>(null);
  const [subsOpenId, setSubsOpenId] = useState<string | null>(null);
  const [confirmAtt, setConfirmAtt] = useState<{ todo: Row; att: Attachment } | null>(null); // confirmation retrait pièce jointe
  const [subInput, setSubInput] = useState(""); // saisie nouvelle sous-tâche
  const attFileRef = useRef<HTMLInputElement>(null);
  const [attUploading, setAttUploading] = useState(false);

  // Persiste un patch de tâche (sous-tâches / pièces jointes / échéance…) : base + local.
  // Optimiste : le patch est calculé depuis la DERNIÈRE version de la ligne (ref à jour
  // sans attendre le rendu) et les écritures d'une même tâche sont sérialisées → deux
  // coches rapides ne s'écrasent plus. Échec = retour arrière si rien n'a bougé depuis.
  const rowsRef = useRef<Row[] | null>(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  const todoQueue = useRef<Record<string, Promise<boolean>>>({});
  // Tâches passées en interne d'office par la dernière écriture (voir patchTodo) : l'appelant
  // ne prévient pas le créateur et ne dit pas « visible ».
  const gardeesInternes = useRef(new Set<string>());
  const patchTodo = (id: string, build: (r: Row) => Partial<Row>): Promise<boolean> => {
    const cur = (rowsRef.current ?? []).find((r) => r.id === id);
    if (!cur) return Promise.resolve(false);
    // Même règle que le connecteur (modifier_element) : une tâche de l'agence qui serait lue par
    // ses créateurs avec un autre créateur, une adresse mail, un montant ou un taux de commission
    // reste interne, et le toast dit quoi retirer (décision de Marc du 6 déc. 2026).
    const demande = build(cur);
    const verdict = verdictModification(cur as unknown as Record<string, unknown>, demande as Record<string, unknown>, roster, titleCase);
    const forcee = verdict.interne && verdict.alerte;
    const patch: Partial<Row> = forcee
      ? { ...demande, visible_createur: CHAMPS_INTERNE.visible_createur, ...("pour_createur" in cur || "pour_createur" in demande ? { pour_createur: CHAMPS_INTERNE.pour_createur } : {}) }
      : demande;
    if (forcee) {
      gardeesInternes.current.add(id);
      toast(`Tâche gardée interne : elle contient ${verdict.alerte!.dit}. Retire ce passage pour la montrer.`);
    } else gardeesInternes.current.delete(id);
    const next = { ...cur, ...patch };
    const keys = Object.keys(patch) as (keyof Row)[];
    const back = Object.fromEntries(keys.map((k) => [k, cur[k]])) as Partial<Row>;
    rowsRef.current = (rowsRef.current ?? []).map((r) => (r.id === id ? next : r));
    setRows((prev) => (prev ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r)));
    const run = async () => {
      if (await dbUpdate("todos", id, patch)) return true;
      const untouched = (r: Row) => keys.every((k) => r[k] === next[k]);
      const revert = (r: Row) => (r.id === id && untouched(r) ? { ...r, ...back } : r);
      rowsRef.current = (rowsRef.current ?? []).map(revert);
      setRows((prev) => (prev ?? []).map(revert));
      toast("Modification non enregistrée, réessaie");
      return false;
    };
    const p = (todoQueue.current[id] ?? Promise.resolve(true)).then(run, run);
    todoQueue.current[id] = p;
    return p;
  };
  // Sous-tâches (checklist)
  // Chaque changement part de la liste RELUE en base (le créateur coche aussi ses
  // sous-tâches) : écrire depuis la copie de l'écran effaçait sa coche.
  type Sub = Subtask;
  const changeSubtasks = async (id: string, change: (list: Sub[]) => Sub[]) => {
    const { data, error } = await supabase.from("todos").select("subtasks").eq("id", id).maybeSingle();
    const fresh = !error && data && Array.isArray((data as { subtasks?: unknown }).subtasks) ? ((data as { subtasks: Sub[] }).subtasks) : null;
    return patchTodo(id, (r) => ({ subtasks: change(fresh ?? r.subtasks ?? []) }));
  };
  const addSubtask = (todo: Row) => {
    const t = subInput.trim();
    if (!t) return;
    setSubInput("");
    void changeSubtasks(todo.id, (list) => [...list, { id: stid(), text: t, done: false }]);
    notifyCreatorsChange("todo", shownTo(todo), "subtask", todo.text, todo.id);
  };
  const toggleSubtask = (todo: Row, sid: string) => {
    // Le sens voulu est celui vu à l'écran (pas l'inverse de ce qu'un autre vient d'écrire).
    const want = !(todo.subtasks ?? []).find((s) => s.id === sid)?.done;
    return changeSubtasks(todo.id, (list) => list.map((s) => (s.id === sid ? { ...s, done: want } : s)));
  };
  const delSubtask = (todo: Row, sid: string) => changeSubtasks(todo.id, (list) => list.filter((s) => s.id !== sid));
  // Pièces jointes (bucket `documents`, chemin todo-attachments/<id>/…)
  const uploadAttachments = async (todo: Row, files: FileList | null) => {
    const list = Array.from(files ?? []);
    if (list.length === 0) return;
    setAttUploading(true);
    try {
      const added: Attachment[] = [];
      for (const file of list) {
        if (file.size > 15 * 1024 * 1024) { toast(`« ${file.name} » trop lourd (max 15 Mo)`); continue; }
        const ext = (file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const path = `todo-attachments/${todo.id}/${Date.now()}-${added.length}${ext ? "." + ext : ""}`;
        const up = await supabase.storage.from("documents").upload(path, file, { contentType: file.type || undefined, upsert: false });
        if (up.error) { toast("Envoi échoué, réessaie"); continue; }
        added.push({ name: file.name, size: `${Math.max(1, Math.round(file.size / 1024))} Ko`, path });
      }
      if (added.length) await patchTodo(todo.id, (r) => ({ attachments: [...(r.attachments ?? []), ...added] }));
    } finally {
      setAttUploading(false);
      if (attFileRef.current) attFileRef.current.value = "";
    }
  };
  const openAttachment = async (att: Attachment) => {
    // « Voir le mail » d'une tâche tirée d'un mail (gmail-poll) : le fil dans la page Mails.
    const link = att.path.startsWith("/?") ? parseDeepLink(att.path) : null;
    if (link?.open === "mails") {
      requestIntent("mail:open", JSON.stringify({ thread: link.thread, box: link.box }));
      window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "mails" }));
      return;
    }
    if (/^https?:\/\//i.test(att.path)) { openExternal(att.path); return; }
    // Onglet ouvert dans le clic, avant l'await (sinon bloqué sur iPhone).
    const ok = await openLater(async () => {
      const { data, error } = await supabase.storage.from("documents").createSignedUrl(att.path, 3600);
      return error || !data?.signedUrl ? null : data.signedUrl;
    });
    if (!ok) toast("Lien indisponible, réessaie");
  };
  // Base d'abord, fichier ensuite : un échec ne laisse pas une pièce jointe pointant vers rien.
  const removeAttachment = async (todo: Row, path: string) => {
    const ok = await patchTodo(todo.id, (r) => ({ attachments: (r.attachments ?? []).filter((a) => a.path !== path) }));
    if (ok) await supabase.storage.from("documents").remove([path]).catch(() => {});
  };

  // Mode de vue : liste (+ fiche) ↔ colonnes par statut (kanban). Mémorisé (reprend
  // l'ancien réglage « ttp:todo-view » la première fois).
  const [viewMode, setViewMode] = useStickyState<"liste" | "colonnes">("todo:vue", ["liste", "colonnes"], () => {
    try {
      return localStorage.getItem("ttp:todo-view") === "colonnes" ? "colonnes" : "liste";
    } catch {
      return "liste"; // stockage indisponible
    }
  });

  // Colonne `pour_createur` (SQL 2026-11-27) : la case « À faire par le créateur » n'existe
  // qu'avec elle (la lecture `select *` la ramène, ou pas).
  const pourCol = !!rows && rows.length > 0 && "pour_createur" in rows[0];

  // « Visible par le créateur » : la tâche de l'agence apparaît (ou disparaît) de son espace.
  // En la rendant visible, le créateur est prévenu comme pour une nouvelle tâche, seulement si
  // elle lui est demandée. La décocher décoche aussi « À faire par le créateur » (contrat a7).
  const setVisibleCreateur = async (row: Row, on: boolean) => {
    // Avec la colonne, les deux à false : sinon la base, qui pose visible dès que pour_createur
    // est vrai, la rendrait de nouveau visible.
    const avecColonne = !on && (await todosHavePourCreateur());
    const ok = await patchTodo(row.id, () => (on ? { visible_createur: true } : { visible_createur: false, ...(avecColonne ? { pour_createur: false } : {}) }));
    if (!ok || (on && gardeesInternes.current.has(row.id))) return;
    if (on) for (const name of shownTo({ ...row, visible_createur: true })) notifyCreator("task", name, row.text, row.id);
    toast(on ? `Visible par ${creatorsLabel(todoCreators(row))} ✓` : "Tâche redevenue interne ✓");
  };
  // « À faire par le créateur » : la tâche lui est demandée (il peut la terminer) ; la cocher la
  // rend aussi visible et le prévient. Décochée : il la lit dans « Ton agence s'en occupe ».
  const setPourCreateur = async (row: Row, on: boolean) => {
    const ok = await patchTodo(row.id, () => (on ? { pour_createur: true, visible_createur: true } : { pour_createur: false }));
    if (!ok || (on && gardeesInternes.current.has(row.id))) return;
    if (on) for (const name of todoCreators(row)) notifyCreator("task", name, row.text, row.id);
    const who = creatorsLabel(todoCreators(row));
    toast(on ? `À faire par ${who} ✓ · visible par ${who}` : "Suivie par l'agence ✓ · toujours visible");
  };

  // Prévient le créateur (si notifs activées) quand l'agence termine une tâche qui le concerne :
  // « Ta demande est faite » pour SA tâche, « Tâche terminée » pour une tâche qu'on lui demandait,
  // rien pour une tâche interne ou suivie par l'agence (constat W16).
  const notifyTaskDone = (row: Row, status: string) => {
    if (status !== "Fait") return;
    const push = pushFinTache(row);
    if (!push) return;
    for (const name of push.to) {
      if (push.kind === "task-done") notifyCreator("task-done", name, `« ${row.text} »`, row.id);
      else notifyCreator("task-closed", name, `Tâche terminée : « ${row.text} »`, row.id, row.text);
    }
  };

  /**
   * Écrit le statut d'une tâche + la trace du « Fait » (date et auteur). Repli sans la
   * trace tant que le SQL équipe n'est pas lancé. Renvoie ce qui a été enregistré.
   */
  const writeStatus = (id: string, status: string): Promise<Partial<Row> | null> => writeTodoStatus(id, status);

  // Statut d'une tâche (rond à cocher, fiche, colonnes, ou glisser « Fait » / « Rouvrir » sur iPhone).
  const setStatusTo = async (id: string, status: string) => {
    const row = (rows ?? []).find((r) => r.id === id);
    if (!row) return;
    const finie = status === "Fait" && !faite(row);
    if (finie) haptic("succes");
    const saved = await writeStatus(id, status);
    if (saved) {
      setRows((prev) => (prev ?? []).map((r) => (r.id === id ? { ...r, ...saved } : r)));
      notifyTaskDone(row, status);
      // Un suivi perd sa marque : remis dans la to-do, c'est une vraie tâche ; fait, il est clos.
      const suivi = estSuivi(row);
      if (suivi) void patchTodo(id, (r) => ({ descr: (saved.done ? detailClos : detailRendu)(r.descr) }));
      if (finie) toast(suivi ? "Suivi terminé ✓" : "Tâche terminée ✓", { action: { label: "Annuler", onClick: () => void (suivi ? patchTodo(id, () => ({ descr: row.descr })) : setStatusTo(id, row.status || "À faire")) } });
      // « Contacter Nova pour Léa » cochée : le petit message pour Léa, proposé tout de suite.
      if (finie) proposerPrevenir(row, (creators ?? []).map((c) => c.name));
      // Tâche de relance d'une facture cochée : la relance est notée sur la facture.
      const ref = finie ? relanceRefOf(`${row.text} ${row.descr ?? ""}`) : null;
      if (ref) {
        void supabase.from("invoices").select("id").eq("ref", ref).limit(1).then(async ({ data }) => {
          const invId = (data as { id: string }[] | null)?.[0]?.id;
          if (invId && (await recordReminder(invId))) toast(`Relance notée sur la facture ${ref}`);
        });
      }
    } else {
      toast("Statut non enregistré, réessaie");
    }
  };
  /** Rond à cocher : faite ↔ à refaire. */
  const toggleDone = (row: Row) => void setStatusTo(row.id, faite(row) ? "À faire" : "Fait");

  // ── Mode « À trier » (src/lib/todoTri.ts, src/components/todo-tri.tsx) ──
  // Les tâches ouvertes en retard, une par une. « Passer » la met de côté le temps du tri.
  const [triOpen, setTriOpen] = useState(false);
  const [triPassees, setTriPassees] = useState<string[]>([]);
  // Le tri s'affiche en liste sans écrire le mode mémorisé : « Colonnes » revient à la sortie.
  const vueAffichee = vueAAfficher(triOpen, viewMode);
  /**
   * « Classer » : faite comme avec « Fait » (status, done, done_at), le repère « classée sans
   * suite » dans le « fait par ». Pour le créateur, rien ne change par rapport à « Fait » : même
   * ligne en base hors `done_by` (qu'il ne lit pas), même notification. Seule différence côté
   * agence : la relance d'une facture n'est pas notée sur la facture (rien n'a été relancé).
   */
  const classer = async (row: Row): Promise<boolean> => {
    const saved = await writeTodoStatus(row.id, "Fait", { classee: true });
    if (!saved) return false;
    setRows((prev) => (prev ?? []).map((r) => (r.id === row.id ? { ...r, ...saved } : r)));
    notifyTaskDone(row, "Fait");
    return true;
  };
  const triFait = (row: Row) => setStatusTo(row.id, "Fait");
  const triReporter = async (row: Row) => {
    const iso = dateReport(todayISO());
    if (await patchTodo(row.id, () => ({ due: iso }))) toast(`Échéance reportée au ${dueLabel(iso)} ✓`);
  };
  const triClasser = async (row: Row) => {
    toast((await classer(row)) ? "Tâche classée ✓" : "Tâche non enregistrée, réessaie");
  };
  // Relances sans réponse, d'un coup : jamais une tâche visible par un créateur (relanceSansReponse).
  const triClasserRelances = async (list: Row[]) => {
    let ok = 0;
    for (const r of list) if (await classer(r)) ok += 1;
    toast(
      ok === list.length
        ? `${ok} relance${ok > 1 ? "s" : ""} classée${ok > 1 ? "s" : ""} ✓`
        : `${ok} sur ${list.length} relances classées, les autres non enregistrées : réessaie`,
    );
  };

  // Édition de la tâche ouverte (dans la fiche) : liée à UNE tâche.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [editDescr, setEditDescr] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editDue, setEditDue] = useState("");
  const [editPriority, setEditPriority] = useState<Priority>("moyenne");
  const [editCreators, setEditCreators] = useState<string[]>([]);

  // Ouvre le mode édition en pré-remplissant depuis la tâche.
  const openEdit = (row: Row) => {
    setEditText(row.text);
    setEditDescr(row.descr ?? "");
    setEditNote(noteOf(row.id));
    setEditDue(toISODate(row.due));
    setEditPriority(row.priority);
    setEditCreators(todoCreators(row));
    setEditingId(row.id);
  };

  const saveEdit = async (row: Row) => {
    if (!editText.trim()) {
      toast("Renseigne la tâche");
      return;
    }
    // Échéance : si l'ancienne valeur est un texte libre illisible (ex. « fin
    // juin ») le champ date arrive vide — on la PRÉSERVE au lieu de l'écraser.
    const oldDue = row.due ?? "";
    const dueVal = editDue.trim()
      ? editDue.trim()
      : oldDue && oldDue !== "—" && !toISODate(oldDue)
        ? oldDue
        : "—";
    // Confiée à un créateur alors qu'elle n'en avait aucun : visible et demandée ; plus aucun
    // créateur : interne (contrat a7). Entre créateurs, rien ne change.
    const confier = patchConfier(row, editCreators, await todosHavePourCreateur());
    const patch = {
      text: editText.trim(),
      descr: editDescr.trim() || null,
      due: dueVal,
      priority: editPriority,
      // creator (le premier), tag (« Claude · … » gardé), et creators si la colonne existe.
      ...creatorsPatch(editCreators, await todosHaveCreators(), row.tag),
      ...confier,
    };
    if (!(await dbUpdate("todos", row.id, patch))) {
      toast("Erreur, réessaie");
      return;
    }
    setRows((prev) =>
      (prev ?? []).map((r) =>
        r.id === row.id ? { ...r, ...patch } : r
      )
    );
    const noteOk = await saveNote(row.id, editNote);
    // Nouveaux destinataires : une tâche qu'on leur confie (push « task »).
    const recus = aPrevenirApresConfier(row, editCreators, confier);
    for (const name of recus) notifyCreator("task", name, patch.text, row.id);
    // Du nouveau pour les créateurs déjà prévenus de la tâche (texte ou description).
    const changed: ActivityWhat | null =
      (patch.descr ?? "") !== (row.descr ?? "") && patch.descr ? "description" : patch.text !== row.text ? "text" : null;
    const dejaLa = shownTo(row).filter((n) => editCreators.some((e) => e.trim().toLowerCase() === n.trim().toLowerCase()));
    if (changed && dejaLa.length) notifyCreatorsChange("todo", dejaLa, changed, patch.text, row.id);
    setEditingId(null);
    const label = creatorsLabel(editCreators);
    // Créateurs changés sur une tâche qui reste interne (rappel de collab…) : le dire (constat W4).
    const cachee = memesCreateurs(todoCreators(row), editCreators) ? "" : mentionCachee(row, editCreators, confier);
    toast(
      !noteOk
        ? "Tâche modifiée, avancement non enregistré : réessaie"
        : confier.visible_createur
          ? `Tâche confiée à ${label} ✓ · visible par ${label}`
          : cachee
            ? `Tâche modifiée ✓ · ${cachee}`
            : "Tâche modifiée ✓",
    );
  };

  // « Reporter » : déplace l'échéance (champ `due` existant).
  const postpone = async (row: Row, iso: string) => {
    setPane(null);
    if (await patchTodo(row.id, () => ({ due: iso }))) toast(`Échéance reportée au ${dueLabel(iso)} ✓`);
  };
  // « Déléguer » : change « Pour qui » (un ou plusieurs créateurs, comme dans « Modifier »).
  // Le panneau reste ouvert : on peut cocher plusieurs créateurs à la suite.
  // Confiée alors qu'elle n'avait aucun créateur : visible, demandée, et le créateur est
  // prévenu (constat W4) ; rendue à l'agence : interne. L'étiquette « Claude · … » reste.
  const delegate = async (row: Row, list: string[]) => {
    const confier = patchConfier(row, list, await todosHavePourCreateur());
    const patch = { ...creatorsPatch(list, await todosHaveCreators(), row.tag), ...confier };
    const ok = await patchTodo(row.id, () => patch);
    if (!ok || gardeesInternes.current.has(row.id)) return;
    for (const name of aPrevenirApresConfier(row, list, confier)) notifyCreator("task", name, row.text, row.id);
    const label = creatorsLabel(list);
    // Tâche qui reste interne (rappel de collab, case « Côté créateur » décochée) : le créateur
    // ne la voit pas, le toast le dit (constat W4).
    const cachee = mentionCachee(row, list, confier);
    toast(
      !patch.creator
        ? "Tâche rendue à l'agence ✓"
        : confier.visible_createur
          ? `Tâche confiée à ${label} ✓ · visible par ${label}`
          : cachee
            ? `Tâche confiée à ${label} ✓ · ${cachee}`
            : `Tâche confiée à ${label} ✓`,
    );
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: list, error } = await lireTaches<Row>();
      if (!active) return;
      if (error) {
        // Rafraîchissement raté : on garde les tâches déjà affichées (l'erreur ne
        // s'affiche que s'il n'y a rien à montrer).
        setError(true);
        setRows((prev) => prev ?? []);
        return;
      }
      noteCreatorsColumn(list);
      notePourCreateurColumn(list);
      noteResponsableColumn(list);
      setError(false);
      setCache("todos", list);
      setRows(list);
    })();
    return () => {
      active = false;
    };
  }, [live]);

  /** Création d'une tâche (formulaire complet ET barre d'ajout rapide). Renvoie la ligne créée. */
  const createTodo = async (f: { text: string; descr: string; note: string; due: string; priority: Priority; creators: string[]; interne?: boolean; qui?: string }): Promise<Row | null> => {
    // Visible par un créateur avec un passage de trop : créée interne d'office (comme creer_tache
    // du connecteur, décision de Marc du 6 déc. 2026), et le toast dit quoi retirer.
    const alerte = !f.interne && f.creators.length ? alerteTache({ text: f.text, descr: f.descr, creators: f.creators }, roster, titleCase) : null;
    if (alerte) f = { ...f, interne: true };
    const row = {
      text: f.text.trim(),
      descr: f.descr.trim() || null,
      due: f.due.trim() || "—",
      // creator (le premier), tag, et creators si la colonne existe.
      ...creatorsPatch(f.creators, await todosHaveCreators()),
      priority: f.priority,
      source: "agency" as Source,
      // Tâche écrite à la main pour un créateur : elle lui est demandée, donc visible dans son
      // espace et à faire par lui (les cases « Côté créateur » de la fiche la rendent interne,
      // ou la laissent suivie par l'agence). « L'agence (tâche interne) » : les deux à false.
      // Ailleurs : les tâches d'Alfred sont visibles du créateur (décision du 24/11) mais suivies
      // par l'agence (pour_createur false) ; les rappels automatiques des collabs restent internes.
      // « Passer en interne » (avertissement du formulaire) : les deux cases à false.
      ...visibiliteCreation(f.interne ? 0 : f.creators.length, await todosHavePourCreateur()),
      done: false,
      sort_order: nextOrder(rows ?? []),
      // Qui s'en charge : sans choix, la base la donne à celui qui la crée (défaut de la colonne).
      ...(f.qui && (await todosHaveAssignee()) ? champsResponsable(f.qui) : {}),
    };
    const created = await dbInsert("todos", row);
    if (!created) {
      toast("Erreur, réessaie");
      return null;
    }
    const createdRow = created as unknown as Row;
    if (!("creators" in row) && f.creators.length > 1) toast("Un seul créateur enregistré pour l'instant");
    setRows((prev) => [createdRow, ...(prev ?? [])]);
    // Le commentaire ne bloque jamais la réinitialisation du formulaire (saveNote ne lève pas).
    if (f.note.trim() && !(await saveNote(createdRow.id, f.note))) toast("Avancement non enregistré, réessaie");
    // Push à chaque créateur concerné (s'il a activé les notifs sur son téléphone).
    for (const name of shownTo(createdRow)) notifyCreator("task", name, f.text.trim(), createdRow.id);
    toast(
      alerte
        ? `Tâche ajoutée, gardée interne : elle contient ${alerte.dit}. Retire ce passage pour la montrer.`
        : f.creators.length && !f.interne
          ? `Tâche ajoutée ✓ · visible par ${creatorsLabel(f.creators)}`
          : f.creators.length
            ? "Tâche ajoutée ✓ · interne"
            : "Tâche ajoutée ✓",
    );
    return createdRow;
  };

  const submit = async () => {
    if (!text.trim()) {
      toast("Renseigne la tâche");
      return;
    }
    const created = await createTodo({ text, descr, note, due, priority, creators: forceAgency ? [] : creatorList, interne: formInterne, qui: formQui });
    if (!created) return;
    setFormQui("");
    void linkNewToCollab("todos", created.id, collabId);
    setCollabId("");
    setFormOpen(false);
    setForceAgency(false);
    setFormInterne(false);
    setText("");
    setDescr("");
    setNote("");
    setDue("");
    setPriority("moyenne");
    setCreatorList([]);
  };

  // ── Barre d'ajout rapide (« N » pour y aller) ──
  const [quick, setQuick] = useState("");
  // « @ » dans l'ajout rapide : liste des créateurs sous la barre (flèches, Entrée, clic).
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  const [mentionIdx, setMentionIdx] = useState(0);
  const mentionList = mention ? mentionSuggestions(mention.query, creators) : [];
  const syncMention = (el: HTMLInputElement) => {
    const m = mentionAt(el.value, el.selectionStart ?? el.value.length);
    setMention(m);
    if (!m || m.query !== mention?.query) setMentionIdx(0);
  };
  const pickMention = (name: string) => {
    const el = quickRef.current;
    if (!el || !mention) return;
    const r = insertMention(quick, mention.start, el.selectionStart ?? quick.length, name, creators);
    setQuick(r.text);
    setMention(null);
    requestAnimationFrame(() => {
      el.focus({ preventScroll: true });
      el.setSelectionRange(r.caret, r.caret);
    });
  };
  const [quickBusy, setQuickBusy] = useState(false);
  const quickRef = useRef<HTMLInputElement>(null);
  const submitQuick = async () => {
    if (quickBusy) return;
    const parsed = parseQuickAdd(quick, creators);
    if (!parsed.title) {
      toast("Renseigne la tâche");
      return;
    }
    setQuickBusy(true);
    try {
      const created = await createTodo({
        text: parsed.title,
        descr: "",
        note: "",
        due: parsed.due ?? "",
        priority: parsed.priority ?? "moyenne",
        creators: parsed.creators,
      });
      if (created) setQuick("");
    } catch {
      toast("Erreur, réessaie");
    } finally {
      // Jamais laissé bloqué après une erreur ; le champ garde le focus pour la suivante.
      setQuickBusy(false);
      quickRef.current?.focus({ preventScroll: true });
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "n" && e.key !== "N") return;
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (document.querySelector('[role="dialog"]')) return; // une fenêtre est ouverte
      const input = quickRef.current;
      // Page gardée en mémoire mais cachée (autre onglet) : on ne vole pas la touche.
      if (!input || document.visibilityState !== "visible" || !input.getClientRects().length) return;
      e.preventDefault();
      input.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const removeRow = (id: string) => {
    setRows((prev) => (prev ?? []).filter((r) => r.id !== id));
    if (selId === id) {
      setSelId(null);
      setSheetOpen(false);
    }
  };

  // Base : recherche + filtre créateur (les tuiles du haut comptent sur cette base).
  const respCol = (rows ?? []).some(aLaColonne);
  const quiActif: FiltreQui = respCol ? quiFilter : "tous";
  const quiIds = new Set(filtrerQui(rows ?? [], quiActif, moi).map((r) => r.id));
  const scoped = (rows ?? []).filter((row) => {
    if (quiActif !== "tous" && !quiIds.has(row.id)) return false;
    if (!matchQuery(query, row.text, row.descr, todoCreators(row).join(" "), row.tag)) return false;
    // Filtre créateur : une tâche partagée compte pour CHACUN de ses créateurs.
    if (creatorFilter === "__agency__") {
      if (todoCreators(row).length) return false;
    } else if (creatorFilter != null) {
      if (!hasCreator(row, creatorFilter)) return false;
    }
    return true;
  });
  // À trier : sur la même base que les tuiles (recherche + créateur choisi), la plus ancienne d'abord.
  const today = todayISO();
  const triListe = aTrier(scoped, today);
  const triCourante = triListe.find((r) => !triPassees.includes(r.id)) ?? null;
  const triRelances = relancesSansReponse(scoped, today, (id) => activity.keys.has(`todo:${id}`));
  const ouvrirTri = () => {
    setTriPassees([]);
    setTriOpen(true);
  };
  // + filtre priorité (sans le filtre de statut) : base des colonnes.
  const filteredBase = scoped.filter((row) => priorityFilter == null || row.priority === priorityFilter);
  // Vue liste : on applique en plus le filtre En cours / En retard / Terminées / Toutes.
  // Une tâche terminée par le créateur (repère « nouveau » pas encore lu) reste dans « Pas
  // terminées » jusqu'à son ouverture : sinon la pastille To-do resterait allumée sans rien à voir.
  // La même règle sert à la liste et au compteur du filtre (sinon « Pas terminées 4 » sur 5 lignes).
  const dansFiltre = (f: TodoFilter, row: Row) => matchTodoFilter(f, row) || (f === "encours" && row.done && activity.keys.has(`todo:${row.id}`));
  const gardees = filteredBase.filter((row) => dansFiltre(todoFilter, row));
  const filtered = todoFilter === "suivis" ? parReprise(gardees) : gardees;
  // Liste groupée par priorité (ordre d'origine dans chaque groupe).
  const groups = (todoFilter === "suivis"
    ? [{ key: "suivis", label: "Par date de reprise", rows: filtered }]
    : PRIO_GROUPS.map((g) => ({
        ...g,
        rows: filtered.filter((r) => (g.key === "autre" ? !Object.hasOwn(PRIO_LABEL, r.priority) : r.priority === g.key)),
      }))).filter((g) => g.rows.length > 0);
  const ordered = groups.flatMap((g) => g.rows);

  const noFilterMatch =
    rows !== null &&
    rows.length > 0 &&
    filtered.length === 0 &&
    !(query.trim() && filtered.length === 0);

  // Filtre créateur en Select : le Select ne manipule que des strings, on
  // encode donc null via le sentinel "__all__" (le state garde bien null).
  const ALL = "__all__";
  const creatorSelectValue =
    creatorFilter === null ? ALL : creatorFilter;
  const onCreatorSelect = (v: string) =>
    setCreatorFilter(v === ALL ? null : (v as CreatorFilter));

  const priorityPills: { label: string; value: PriorityFilter }[] = [
    { label: "Toutes", value: null },
    { label: "Haute", value: "haute" },
    { label: "Moyenne", value: "moyenne" },
    { label: "Basse", value: "basse" },
  ];

  // ── Tuiles (compteurs sur la recherche + le créateur choisi) ──
  const kpiCounts: Record<KpiId, number> = {
    encours: scoped.filter((r) => !r.done).length,
    retard: scoped.filter((r) => lateDays(r) > 0).length,
    prioritaires: scoped.filter((r) => !r.done && r.priority === "haute").length,
    terminees: scoped.filter((r) => matchTodoFilter("terminees", r)).length,
  };
  const activeKpi: KpiId | null =
    vueAffichee !== "liste"
      ? null
      : todoFilter === "retard" && priorityFilter == null
        ? "retard"
        : todoFilter === "encours" && priorityFilter === "haute"
          ? "prioritaires"
          : todoFilter === "encours" && priorityFilter == null
            ? "encours"
            : todoFilter === "terminees" && priorityFilter == null
              ? "terminees"
              : null;
  const pickKpi = (id: KpiId) => {
    setTriOpen(false);
    setViewMode("liste");
    // Re-cliquer une tuile active (autre que « En cours ») revient à la vue par défaut.
    const target = activeKpi === id ? "encours" : id;
    setTodoFilter(target === "prioritaires" ? "encours" : target);
    setPriorityFilter(target === "prioritaires" ? "haute" : null);
  };
  const KPIS: { id: KpiId; label: string; tone: StatusTone; icon: ReactNode }[] = [
    { id: "encours", label: "En cours", tone: "progress", icon: <TtpProgress /> },
    { id: "retard", label: "En retard", tone: "wait", icon: <TtpClock /> },
    { id: "prioritaires", label: "Prioritaires", tone: "wait", icon: <TtpMission /> },
    { id: "terminees", label: "Terminées", tone: "ok", icon: <TtpChecklist /> },
  ];

  // ── Sélection (fiche) ──
  const creatorByName = new Map(creators.map((c) => [c.name, c]));
  const photoOf = (name: string) => creatorByName.get(name)?.photo_url ?? null;
  /** « Pour » d'une tâche : la liste, « Justine + 2 » (court) et « Justine, Léna et Inès » (complet). */
  const whoOf = (row: Row) => {
    const names = todoCreators(row);
    return { names, short: names.length ? creatorsLabel(names) : "Agence", full: names.length ? joinNames(names) : "Agence" };
  };
  const showInspector = isDesktop && vueAffichee === "liste" && rows !== null && rows.length > 0;
  const asideRef = useRef<HTMLElement>(null);
  useFitViewport(asideRef, showInspector);
  // La tâche choisie reste affichée tant qu'elle existe, même si un filtre mémorisé la cache
  // ou qu'un collègue vient de la terminer : sinon la fiche basculait sur la première de la
  // liste (mauvaise tâche ouverte depuis une notification, point d'avancement ajouté ailleurs).
  // Pendant le tri, la fiche montre la tâche à trier.
  const inspected =
    (triOpen && triCourante) || ordered.find((r) => r.id === selId) || (selId ? (rows ?? []).find((r) => r.id === selId) : undefined) || ordered[0] || null;
  const sheetRow = sheetOpen && (!isDesktop || vueAffichee === "colonnes") ? (rows ?? []).find((r) => r.id === selId) ?? null : null;
  // Brouillons de la fiche (« Où en es-tu ? », sous-tâche) liés à la tâche affichée : vidés quand
  // elle change (le tri avance, un lien en ouvre une), sinon ils partiraient sur la mauvaise tâche.
  const ficheId = sheetRow?.id ?? (showInspector ? inspected?.id ?? null : null);
  const derniereFiche = useRef<string | null>(null);
  useEffect(() => {
    if (autreTacheDansFiche(derniereFiche.current, ficheId)) {
      setSubInput("");
      setPointInput("");
    }
    if (ficheId !== null) derniereFiche.current = ficheId;
  }, [ficheId]);
  // Ouvrir une tâche : depuis l'écran (ligne, « Fiche » du tri sur téléphone) le tri reste
  // ouvert ; depuis un lien il se ferme, sinon la fiche resterait sur la tâche du tri.
  const ouvrir = (id: string, origine: "lien" | "ecran") => {
    const o = ouvrirTache(origine, { triOuvert: triOpen, vue: viewMode, ordinateur: isDesktop });
    if (triOpen && !o.triOuvert) setTriOpen(false);
    if (id !== selId) {
      setSubInput("");
      setPointInput("");
    }
    setSelId(id);
    if (o.feuille) setSheetOpen(true);
    void markActivityRead("todo", id);
  };
  // Ouverte par un lien mais terminée depuis longtemps (lireTaches n'a que les dernières) : lue seule.
  useEffect(() => {
    if (!selId || !rows || rows.some((r) => r.id === selId)) return;
    let vivant = true;
    void supabase.from("todos").select("*").eq("id", selId).maybeSingle<Row>().then(({ data }) => {
      if (vivant && data) setRows((prev) => ((prev ?? []).some((r) => r.id === data.id) ? prev : [...(prev ?? []), data]));
    });
    return () => {
      vivant = false;
    };
  }, [selId, rows]);
  const pick = (id: string) => ouvrir(id, "ecran");
  const ouvrirDepuisLien = (id: string) => ouvrir(id, "lien");
  pickRef.current = ouvrirDepuisLien;
  const closeSheet = () => {
    setSheetOpen(false);
    setEditingId(null);
  };

  // Supprimer = corbeille (restaurable), depuis le menu ⋯ ou en glissant la ligne.
  const trashTodo = async (row: Row) => {
    if (await dbTrash("todos", row.id, row.text, row.creator ?? undefined)) {
      removeRow(row.id);
      toastTrashed("todos", row.id, () => setRows((prev) => [row, ...(prev ?? []).filter((x) => x.id !== row.id)]));
    } else {
      toast("Erreur, réessaie");
    }
  };

  // ── Qui s'en charge (SQL 2026-12-20) ──
  const majResponsable = (id: string, assignee: string | null, assignedBy: string | null, tag?: string) =>
    setRows((prev) => (prev ?? []).map((r) => (r.id === id ? { ...r, assignee, assigned_by: assignedBy, ...(tag ? { tag } : {}) } : r)));
  const choisirResponsable = async (row: Row, qui: string) => {
    if (qui === choixResponsable(row)) return;
    const err = await designer(row.id, qui, row.tag);
    if (err) {
      toast(err);
      return;
    }
    const lu = await relireResponsable(row.id);
    const ecrit = champsResponsable(qui, row.tag);
    majResponsable(row.id, lu ? lu.assignee : ecrit.assignee, lu ? lu.assigned_by : moi, ecrit.tag);
    toast(qui === ALFRED ? "Alfred s'en charge ✓" : qui === LIBRE ? "Tâche libre ✓ : celui qui a le temps la prend" : qui === moi ? "Tu t'en charges ✓" : `Donnée à ${nomDe(qui, personnes)} ✓`);
  };
  const prendreTache = async (row: Row) => {
    if (!moi) return;
    const err = await prendre(row.id, moi);
    if (err) {
      toast(err);
      const lu = await relireResponsable(row.id);
      if (lu) majResponsable(row.id, lu.assignee, lu.assigned_by);
      return;
    }
    haptic("succes");
    majResponsable(row.id, moi, moi);
    toast("Tu t'en charges ✓");
  };
  const optionsQui = optionsResponsable(personnes, moi);

  // ── Ligne de la liste ──
  const renderRow = (row: Row) => {
    const late = lateDays(row);
    const on = showInspector && inspected?.id === row.id;
    const subs = row.subtasks ?? [];
    const subDone = subs.filter((s) => s.done).length;
    const status = statusOf(row);
    const day = shortDay(row.created_at);
    const atts = row.attachments?.length ?? 0;
    const who = whoOf(row);
    const resp = respCol ? libelleResponsable(row, personnes) : null;
    return (
      <li key={row.id}>
        <SwipeRow
          avant={row.done
            ? { key: "reopen", label: estSuivi(row) ? "À faire" : "Rouvrir", icon: RotateCcw, tone: "blue", onClick: () => void setStatusTo(row.id, "À faire") }
            : { key: "done", label: "Fait", icon: Check, tone: "green", onClick: () => void setStatusTo(row.id, "Fait") }}
          actions={[
            { key: "delete", label: "Supprimer", icon: Trash2, tone: "red", onClick: () => void trashTodo(row) },
          ]}
        >
          <div
            role="button"
            tabIndex={0}
            aria-current={on ? "true" : undefined}
            onClick={() => pick(row.id)}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                pick(row.id);
              }
            }}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-[20px] px-2.5 py-2.5 iphone:px-4 iphone:py-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 sm:px-3",
              on ? "bg-primary/[0.06] ring-[1.5px] ring-inset ring-primary" : "hover:bg-rowhover",
            )}
          >
            <DoneCircle done={faite(row)} high={row.priority === "haute"} onToggle={() => toggleDone(row)} />
            <div className="min-w-0 flex-1">
              <div
                className={cn(
                  "text-[15px] font-medium leading-snug text-foreground [overflow-wrap:anywhere] max-md:line-clamp-2 md:truncate",
                  faite(row) && "text-muted-foreground line-through iphone:no-underline decoration-faint",
                )}
                title={row.text.length > 45 ? row.text : undefined}
              >
                {activity.keys.has(`todo:${row.id}`) && <NewDot label="Du nouveau d'un créateur" className="mr-1.5 align-middle" />}
                {telephone ? row.text : clip45(row.text)}
              </div>
              <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-muted-foreground">
                <CreatorStack names={who.names} photoOf={photoOf} size="xs" />
                <span className="font-medium text-foreground/80" title={who.full}>{who.short}</span>
                {resp && (
                  <span className={resp.libre ? "text-faint" : undefined} title={resp.de ? `Donnée par ${resp.de}` : undefined}>
                    · {resp.libre ? "Libre" : resp.qui}
                    {resp.de && <span className="max-sm:hidden"> (de {resp.de})</span>}
                  </span>
                )}
                {/* Trois infos au plus : qui · une date · pièces jointes. La date (déjà dans la fiche)
                    laisse la place au titre sur téléphone. */}
                {estSuivi(row) ? (
                  <span>· {ditReprise(row)}</span>
                ) : row.done && row.done_at ? (
                  estClassee(row) ? (
                    <span>· classée le {shortDay(row.done_at)}</span>
                  ) : (
                    <span className={TONE_TEXT.ok}>· faite le {shortDay(row.done_at)}</span>
                  )
                ) : row.source === "creator" ? (
                  <span>· demandée{day && <span className="max-sm:hidden"> le {day}</span>}</span>
                ) : (
                  day && <span className="max-sm:hidden">· créée le {day}</span>
                )}
                {atts > 0 && (
                  <span className="inline-flex items-center gap-0.5" title={`${atts} pièce${atts > 1 ? "s" : ""} jointe${atts > 1 ? "s" : ""}`}>
                    · <Paperclip className="h-3 w-3" /> {atts}
                  </span>
                )}
                {noteOf(row.id) && <MessageSquarePlus className="h-3 w-3" aria-label="Point d'avancement" />}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {resp?.libre && !row.done && moi && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void prendreTache(row);
                  }}
                  className="relative before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-[''] inline-flex h-7 items-center rounded-full bg-field px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover max-sm:h-9"
                >
                  Je m'en charge
                </button>
              )}
              {subs.length > 0 && (
                <span className="inline-flex h-6 items-center rounded-full bg-field px-2 text-[12px] font-medium tabular-nums text-muted-foreground" title="Sous-tâches faites">
                  {subDone} / {subs.length}
                </span>
              )}
              {late > 0 ? (
                <StatusPill tone="late">
                  <span className="sm:hidden">{late} j</span>
                  <span className="max-sm:hidden">{late} j de retard</span>
                </StatusPill>
              ) : row.done ? (
                <StatusPill tone={faite(row) ? "ok" : "closed"} className="max-sm:hidden">{faite(row) ? "Faite" : "En suivi"}</StatusPill>
              ) : status === "En cours" ? (
                // Style B : « En cours » est l'état normal, en gris (et caché sur téléphone) ; l'orange reste aux retards.
                <StatusPill tone="closed" className="max-sm:hidden">En cours</StatusPill>
              ) : null}
            </div>
          </div>
        </SwipeRow>
      </li>
    );
  };

  // ── Formulaire « Modifier » (dans la fiche) ──
  const renderEditForm = (row: Row) => {
    const champs = (
      <>
        <Groupe>
          <TextField nu label="Tâche" value={editText} onChange={setEditText} className="min-w-full" mentions={creators} />
          <AutoGrowTextField nu label="Description" value={editDescr} onChange={setEditDescr} className="min-w-full" placeholder="Description" mentions={creators} />
        </Groupe>
        <Groupe>
          <TextField label="Échéance" type="date" value={editDue} onChange={setEditDue} />
          <SelectField
            label="Priorité"
            value={editPriority}
            onChange={(v) => setEditPriority(v as Priority)}
            options={[
              { value: "haute", label: "Haute" },
              { value: "moyenne", label: "Moyenne" },
              { value: "basse", label: "Basse" },
            ]}
          />
        </Groupe>
        <Field label="Pour qui" forme="ligne">
          <CreatorMultiPicker ariaLabel="Pour qui" value={editCreators} onChange={setEditCreators} creators={creators} agencyLabel="L'agence (tâche interne)" />
        </Field>
        <TextField label="Avancement" value={editNote} onChange={setEditNote} className="min-w-full" placeholder="Où ça en est" mentions={creators} />
        {row.source !== "creator" && row.visible_createur === true && editCreators.length > 0 && (
          <AlerteTacheVisible
            tache={{ text: editText, descr: editDescr, progress: editNote, subtasks: row.subtasks, creators: editCreators }}
            roster={roster}
            onInterne={() => void setVisibleCreateur(row, false)}
          />
        )}
      </>
    );
    if (iosPhone) return <InlineForm open title="Modifier la tâche" submitLabel="Enregistrer" onClose={() => setEditingId(null)} onSubmit={() => saveEdit(row)}>{champs}</InlineForm>;
    return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void saveEdit(row);
      }}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-end gap-3">{champs}</div>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setEditingId(null)}
          className="h-10 shrink-0 rounded-full bg-field px-5 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover"
        >
          Annuler
        </button>
        <button type="submit" className="h-10 shrink-0 rounded-full bg-primary px-5 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90">
          Enregistrer
        </button>
      </div>
    </form>
    );
  };

  // ── Fiche de la tâche (colonne de droite, ou feuille sur petit écran) ──
  const renderInspector = (row: Row, inSheet: boolean) => {
    const late = lateDays(row);
    const subs = row.subtasks ?? [];
    const subDone = subs.filter((s) => s.done).length;
    const subsOpen = subsOpenId === row.id;
    const atts = row.attachments ?? [];
    const dueText = dueLabel(row.due);
    const created = row.created_at ? new Date(row.created_at) : null;
    const paneKind = pane?.id === row.id ? pane.kind : null;
    const who = whoOf(row);
    const points = parsePoints(noteOf(row.id));
    const last = latestPoint(noteOf(row.id));
    const closeBtn = inSheet && (
      <button
        type="button"
        onClick={closeSheet}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
        aria-label="Fermer"
      >
        <X className="h-5 w-5" />
      </button>
    );

    if (editingId === row.id) {
      return (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain [&>*]:shrink-0">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-[20px] font-medium leading-tight tracking-[-0.02em] text-foreground">Modifier la tâche</h2>
            {closeBtn}
          </div>
          {renderEditForm(row)}
        </div>
      );
    }

    return (
      <>
        <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-1 pb-4 [&>*]:shrink-0">
          {/* Titre : rond à cocher + intitulé, menu ⋯ (toutes les actions) */}
          <div className="flex items-start gap-3">
            <DoneCircle done={faite(row)} high={row.priority === "haute"} onToggle={() => toggleDone(row)} size="lg" />
            <h2
              className={cn(
                "min-w-0 flex-1 pt-px text-[22px] font-medium leading-tight tracking-[-0.02em] text-foreground [overflow-wrap:anywhere]",
                faite(row) && "text-muted-foreground line-through iphone:no-underline decoration-faint",
              )}
            >
              {row.text}
            </h2>
            <div className="-mr-1.5 -mt-1 flex shrink-0 items-center">
              <ActionMenu
                items={[
                  { key: "edit", label: "Modifier", icon: Pencil, onClick: () => openEdit(row) },
                  { key: "rdv", label: "Planifier", icon: TtpPlanning, onClick: () => {
                    closeSheet();
                    programmer({ title: row.text, date: row.due ? toISODate(row.due) || undefined : undefined, who: row.creator ?? undefined, description: row.descr ?? undefined });
                  } },
                  ...(agendaPossible() && row.due && toISODate(row.due) ? [{ key: "agenda", label: "Ajouter à l'agenda", icon: TtpPlanning, onClick: () => void ajouterAgenda({ titre: row.text, date: toISODate(row.due), notes: contexte(["Créateur", row.creator], ["", row.descr]), vers: buildDeepLink({ open: "view", view: "todo", item: row.id }) }) }] : []),
                  { key: "file", label: "Ajouter un fichier", icon: Upload, onClick: () => attFileRef.current?.click() },
                  { key: "delete", label: "Mettre à la corbeille", icon: Trash2, danger: true, onClick: () => void trashTodo(row) },
                ]}
              />
              {closeBtn}
            </div>
          </div>

          {row.descr && <DescriptionTache key={row.id} texte={row.descr} />}

          {/* Où j'en suis : le dernier point d'avancement, visible sans faire défiler. App iPhone : rien
              tant qu'il n'y en a pas, le champ est plus bas. */}
          {(last || !estMiseEnPageIphone()) && <button
            type="button"
            onClick={() => focusPoint(row.id)}
            className={cn("flex w-full flex-col gap-1 rounded-[20px] bg-panel px-3.5 text-left transition-colors hover:bg-rowhover", last ? "py-3" : "min-h-12 justify-center")}
          >
            <span className={cn("flex justify-between gap-2", last ? "items-baseline" : "items-center")}>
              <span className={cn("font-medium text-muted-foreground", last ? "text-[12px]" : "text-[13px]")}><TitreChamp titre="étape">Où j'en suis ?</TitreChamp></span>
              {!last && <span className="flex shrink-0 items-center gap-1 text-[13px] font-medium text-primary"><Plus className="h-3.5 w-3.5" /> Ajouter</span>}
              {last?.date && <span className="text-[11px] tabular-nums text-faint">{last.who === "Créateur" ? "Le créateur, " : ""}le {last.date}</span>}
            </span>
            {last && <span className="line-clamp-3 whitespace-pre-wrap text-[13px] leading-snug text-foreground [overflow-wrap:anywhere]">{last.text}</span>}
          </button>}

          {/* Infos groupées */}
          <dl className="divide-y divide-border overflow-hidden rounded-[20px] bg-panel">
            <InfoRow label="Pour">
              <CreatorStack names={who.names} photoOf={photoOf} size="sm" />
              <span className="min-w-0 truncate font-medium" title={who.full}>{who.full}</span>
            </InfoRow>
            <InfoRow label="Statut">
              {/* Segments plutôt qu'un menu : rien à ouvrir, marche aussi dans la feuille iPhone. */}
              <Tabs
                size="sm"
                label="Statut"
                items={TODO_STATUS_OPTS.map((o) => ({ value: o.value, label: o.label }))}
                value={statusOf(row)}
                onValueChange={(s) => {
                  if (s !== statusOf(row)) void setStatusTo(row.id, s);
                }}
              />
            </InfoRow>
            <InfoRow label="Priorité">
              <StatusPill tone={prioTone(row.priority)} className={row.priority === "haute" ? "bg-priority" : undefined}>{prioLabel(row.priority)}</StatusPill>
            </InfoRow>
            <InfoRow label="Échéance">
              <span className={cn("font-medium", late > 0 ? TONE_TEXT.late : !dueText && "text-muted-foreground")}>
                {dueText ?? "Aucune"}
                {late > 0 ? ` · ${late} j de retard` : ""}
              </span>
            </InfoRow>
            {/* Qui l'a demandée et quand : une seule ligne. */}
            <InfoRow label="Demandée" titre="Créée le">
              {[created && !Number.isNaN(created.getTime()) ? fmtDay(created) : null, row.source === "creator" ? "par le créateur" : "par l'agence"].filter(Boolean).join(" ")}
            </InfoRow>
            {respCol && row.source !== "creator" && (
              <InfoRow label="Qui s'en charge" titre="équipe">
                <div className="flex min-w-0 items-center gap-2">
                  {(() => {
                    const r = libelleResponsable(row, personnes);
                    return r?.de ? <span className="shrink-0 text-[12px] text-muted-foreground">de {r.de}</span> : null;
                  })()}
                  <Select value={choixResponsable(row)} onValueChange={(v) => void choisirResponsable(row, v)}>
                    <SelectTrigger className={BOUTON_VALEUR} aria-label="Qui s'en charge" />
                    <SelectContent>
                      {/* Personne pas (encore) dans la liste : son nom ou « Quelqu'un », jamais son identifiant. */}
                      {(row.assignee && !optionsQui.some((o) => o.value === row.assignee) ? [...optionsQui, { value: row.assignee, label: libelleResponsable(row, personnes)?.qui ?? "Quelqu'un" }] : optionsQui).map((o, i) => (
                        <SelectItem key={o.value} index={i} value={o.value}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </InfoRow>
            )}
            {row.source !== "creator" && todoCreators(row).length > 0 && (
              <InfoRow label="Côté créateur">
                <label className="flex min-h-7 cursor-pointer items-center gap-2 font-medium">
                  <Checkbox
                    checked={row.visible_createur === true}
                    onCheckedChange={(v) => void setVisibleCreateur(row, v === true)}
                    aria-label={`Visible par ${creatorsLabel(todoCreators(row))}`}
                  />
                  <span className={row.visible_createur ? "text-foreground" : "text-muted-foreground"}>
                    {row.visible_createur ? `Visible par ${creatorsLabel(todoCreators(row))}` : "Interne, cachée au créateur"}
                  </span>
                </label>
              </InfoRow>
            )}
            {/* Après le SQL 2026-11-27 : demandée au créateur (il peut la terminer) ou suivie par l'agence. */}
            {pourCol && row.source !== "creator" && todoCreators(row).length > 0 && (
              <InfoRow label="À faire par">
                <label className="flex min-h-7 cursor-pointer items-center gap-2 font-medium">
                  <Checkbox
                    checked={row.pour_createur === true}
                    onCheckedChange={(v) => void setPourCreateur(row, v === true)}
                    aria-label="À faire par le créateur"
                  />
                  <span className={row.pour_createur ? "text-foreground" : "text-muted-foreground"}>
                    {row.pour_createur ? creatorsLabel(todoCreators(row)) : "L'agence"}
                  </span>
                </label>
              </InfoRow>
            )}
            <ObjectCollabLink table="todos" id={row.id} creator={row.creator} asRow />
            {row.done && formatDone(row) && <InfoRow label={estSuivi(row) ? "Pas faite" : estClassee(row) ? "Classée sans suite" : "Faite"}>{estSuivi(row) ? ditSuivi(row) : formatDone(row)}</InfoRow>}
          </dl>
          {/* Tâche lue par le créateur qui contient un passage de trop : le dire, sans bloquer. */}
          {row.source !== "creator" && (row.visible_createur === true || row.pour_createur === true) && (
            <AlerteTacheVisible tache={{ ...row, progress: noteOf(row.id) }} roster={roster} onInterne={() => void setVisibleCreateur(row, false)} />
          )}

          {/* Sous-tâches et pièces jointes : une ligne chacune, qui s'ouvre ou s'ajoute d'un toucher. */}
          <section className="flex flex-col rounded-[20px] bg-panel">
            <button type="button" onClick={() => setSubsOpenId(subsOpen ? null : row.id)} aria-expanded={subsOpen} className="flex min-h-12 w-full items-center justify-between gap-3 px-3.5 text-left">
              <span className="text-[13px] font-medium text-muted-foreground"><TitreChamp titre="tâches">Sous-tâches</TitreChamp></span>
              {subs.length ? (
                <span className="flex shrink-0 items-center gap-1.5 text-[13px] font-medium tabular-nums text-foreground">{subDone} sur {subs.length} <ChevronDown className={cn("h-4 w-4 text-faint transition-transform", subsOpen && "rotate-180")} /></span>
              ) : !subsOpen && (
                <span className="flex shrink-0 items-center gap-1 text-[13px] font-medium text-primary"><Plus className="h-3.5 w-3.5" /> Ajouter</span>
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
                    <button
                      type="button"
                      onClick={() => toggleSubtask(row, s.id)}
                      aria-label={s.done ? "Décocher" : "Cocher"}
                      className={cn(
                        "grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] transition-colors",
                        s.done ? "bg-primary text-primary-foreground" : "border-2 border-faint hover:border-foreground/60",
                      )}
                    >
                      {s.done && <Check className="h-3 w-3" strokeWidth={3} />}
                    </button>
                    <span className={cn("min-w-0 flex-1 break-words text-[13px]", s.done ? "text-faint line-through iphone:no-underline" : "text-foreground")}>{s.text}</span>
                    <button
                      type="button"
                      onClick={() => delSubtask(row, s.id)}
                      aria-label="Supprimer la sous-tâche"
                      className="shrink-0 text-faint opacity-100 transition-opacity hover:text-destructive focus-visible:opacity-100 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    addSubtask(row);
                  }}
                  className="flex h-10 items-center gap-2 rounded-full bg-surface pl-3.5 pr-1"
                >
                  <input
                    value={subInput}
                    onChange={(e) => setSubInput(e.target.value)}
                    placeholder="Ajouter une sous-tâche…"
                    className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-faint"
                  />
                  <button type="submit" disabled={!subInput.trim()} aria-label="Ajouter" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40">
                    <Plus className="h-4 w-4" />
                  </button>
                </form>
              </div>
            )}
          </section>

          <section className="-mt-2.5 flex flex-col rounded-[20px] bg-panel">
            <button type="button" onClick={() => attFileRef.current?.click()} disabled={attUploading} className="flex min-h-12 w-full items-center justify-between gap-3 px-3.5 text-left disabled:opacity-50">
              <span className="text-[13px] font-medium text-muted-foreground"><TitreChamp titre="pièce jointe">Pièces jointes{atts.length ? ` · ${atts.length}` : ""}</TitreChamp></span>
              <span className="flex shrink-0 items-center gap-1 text-[13px] font-medium text-primary">{attUploading ? "Envoi…" : <><Plus className="h-3.5 w-3.5" /> Ajouter</>}</span>
            </button>
            {atts.map((a) => (
              <div key={a.path} className="group mx-2.5 mb-2 flex items-center gap-3 rounded-[14px] bg-surface p-2.5">
                <button type="button" onClick={() => openAttachment(a)} className="shrink-0" title="Ouvrir"><FileCard formatFile={fileFormatOf(a.name)} /></button>
                <button type="button" onClick={() => openAttachment(a)} className="min-w-0 flex-1 text-left">
                  <div className="truncate text-[13px] font-medium text-foreground hover:underline">{a.name}</div>
                  <div className="text-[11px] text-faint">{a.size}</div>
                </button>
                <button type="button" onClick={() => setConfirmAtt({ todo: row, att: a })} className="shrink-0 text-faint opacity-100 transition-opacity hover:text-destructive focus-visible:opacity-100 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100" title="Retirer"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            <input ref={attFileRef} type="file" multiple className="hidden" onChange={(e) => uploadAttachments(row, e.target.files)} />
          </section>

          {/* Points d'avancement (commentaire de la tâche, visible de l'équipe) */}
          <section className="flex flex-col gap-2">
            <h3 className="text-[14px] font-medium text-foreground">Points d'avancement</h3>
            {noteEditId === row.id ? (
              <div className="flex flex-col gap-2">
                <textarea
                  value={noteEditText}
                  onChange={(e) => setNoteEditText(e.target.value)}
                  rows={3}
                  autoFocus
                  placeholder="Où en es-tu ? Note ton avancement, un blocage, un lien…"
                  className="w-full resize-y rounded-[16px] border border-border bg-surface px-3 py-2 text-[13px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      if (await saveNote(row.id, noteEditText)) {
                        setNoteEditId(null);
                        toast("Avancement enregistré ✓");
                      } else {
                        toast("Avancement non enregistré, réessaie");
                      }
                    }}
                    className="flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
                  >
                    <Check className="h-3.5 w-3.5" /> Enregistrer
                  </button>
                  <button type="button" onClick={() => setNoteEditId(null)} className="grid h-8 w-8 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground" aria-label="Annuler">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : points.length ? (
              <div className="rounded-[20px] bg-panel px-3.5 py-2.5">
                <ol className="flex flex-col gap-1.5">
                  {points.map((p, i) => (
                    <li key={i} className="flex flex-col">
                      {(p.date || p.who) && (
                        <span className="text-[11px] tabular-nums text-faint">
                          {[p.date, p.who === "Créateur" ? "Le créateur" : p.who === "Agence" ? "L'agence" : null].filter(Boolean).join(" · ")}
                        </span>
                      )}
                      <TexteRepliable className="text-[13px] leading-relaxed text-foreground">{p.text}</TexteRepliable>
                    </li>
                  ))}
                </ol>
                <button type="button" onClick={() => startNote(row.id)} className="mt-1 text-[12px] font-medium text-primary hover:underline">
                  Modifier
                </button>
              </div>
            ) : null}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void addPoint(row);
              }}
              className="flex h-11 items-center gap-2 rounded-full bg-field pl-4 pr-1.5"
            >
              <input
                ref={pointRef}
                value={pointInput}
                onChange={(e) => setPointInput(e.target.value)}
                placeholder="Où en es-tu ?"
                aria-label="Nouveau point d'avancement"
                className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-faint"
              />
              <button
                type="submit"
                disabled={!pointInput.trim()}
                aria-label="Ajouter le point"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-30"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            </form>
          </section>
        </div>

        {/* Actions, en bas de la fiche : hors de la zone qui défile (jamais par-dessus son contenu).
            La fiche tient dans l'écran (useFitViewport), donc elles restent visibles. */}
        <div className="mt-3 shrink-0">
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          {paneKind === "reporter" && (
            <div className="flex flex-col gap-2 rounded-[20px] bg-panel p-3">
              <span className="text-[12px] font-medium text-muted-foreground"><TitreChamp>Nouvelle échéance</TitreChamp></span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "+ 1 jour", n: 1 },
                  { label: "+ 1 semaine", n: 7 },
                ].map((o) => (
                  <button
                    key={o.n}
                    type="button"
                    onClick={() => void postpone(row, plusDaysISO(postponeBase(row), o.n))}
                    className="h-8 rounded-full bg-surface px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover"
                  >
                    {o.label}
                  </button>
                ))}
                <input
                  type="date"
                  aria-label="Autre date"
                  defaultValue={toISODate(row.due)}
                  onChange={(e) => {
                    if (e.target.value) void postpone(row, e.target.value);
                  }}
                  className="h-8 min-w-0 flex-1 rounded-full border border-border bg-surface px-3 text-[12px] text-foreground outline-none focus:border-primary"
                />
              </div>
            </div>
          )}
          {paneKind === "deleguer" && (
            <div className="flex flex-col gap-2 rounded-[20px] bg-panel p-3">
              <span className="text-[12px] font-medium text-muted-foreground"><TitreChamp>Confier la tâche à</TitreChamp></span>
              <CreatorMultiPicker
                size="sm"
                pill
                ariaLabel="Pour qui"
                value={todoCreators(row)}
                onChange={(list) => void delegate(row, list)}
                creators={creators}
                agencyLabel="L'agence (tâche interne)"
              />
            </div>
          )}
          <button
            type="button"
            onClick={() => toggleDone(row)}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 max-md:h-12 max-md:text-[16px]"
          >
            {faite(row) ? <RotateCcw className="h-4 w-4" /> : <Check className="h-4 w-4" strokeWidth={2.5} />}
            {faite(row) ? "Rouvrir" : "Terminer"}
          </button>
          <div className="grid grid-cols-2 gap-2">
            {[
              { kind: "reporter" as const, label: "Reporter", icon: TtpPlanning },
              { kind: "deleguer" as const, label: "Déléguer", icon: Forward },
            ].map((b) => (
              <button
                key={b.kind}
                type="button"
                onClick={() => setPane(paneKind === b.kind ? null : { id: row.id, kind: b.kind })}
                aria-expanded={paneKind === b.kind}
                className={cn(
                  "flex h-10 items-center justify-center gap-1.5 rounded-full bg-field px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover max-md:h-12 max-md:text-[15px]",
                  paneKind === b.kind && "ring-[1.5px] ring-inset ring-primary",
                )}
              >
                <b.icon className="h-4 w-4" /> {b.label}
              </button>
            ))}
          </div>
        </div>
        </div>
      </>
    );
  };

  // ── Colonnes (kanban) ──
  const renderColumns = () => (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {TODO_STATUS_OPTS.map((col) => {
        const colRows = filteredBase.filter((r) => !estSuivi(r) && todoStatus(r) === col.value);
        return (
          <div key={col.value} className="flex flex-col gap-2 rounded-[20px] bg-surface p-2.5">
            <div className="flex items-center justify-between px-1.5 pt-1">
              <div className="flex items-center gap-2">
                <span className={cn("h-2 w-2 rounded-full", col.dot)} />
                <span className="text-[13px] font-medium text-foreground">{col.label}</span>
              </div>
              <span className="text-[12px] font-medium tabular-nums text-muted-foreground">{colRows.length}</span>
            </div>
            {colRows.length === 0 ? (
              <div className="px-2 py-8 text-center text-[12px] text-faint">Aucune tâche</div>
            ) : (
              <ListeLongue id={`taches:colonne:${col.value}`} paquet="flex flex-col gap-2" balise="div" ligne={96} lignes={colRows} rendre={(row) => {
                const late = lateDays(row);
                const subs = row.subtasks ?? [];
                const who = whoOf(row);
                return (
                  <div
                    key={row.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => pick(row.id)}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        pick(row.id);
                      }
                    }}
                    className="flex cursor-pointer flex-col gap-2 rounded-[20px] bg-panel p-3 transition-colors hover:bg-rowhover"
                  >
                    <div className="flex items-start gap-2">
                      <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", row.priority === "haute" ? "bg-priority" : "bg-faint")} title={`Priorité ${prioLabel(row.priority).toLowerCase()}`} />
                      <span className={cn("min-w-0 flex-1 text-[13px] font-medium leading-snug text-foreground [overflow-wrap:anywhere]", row.done && "text-muted-foreground line-through iphone:no-underline")}>
                        {row.text}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
                        <CreatorStack names={who.names} photoOf={photoOf} size="xs" />
                        <span className="truncate" title={who.full}>{who.short}</span>
                      </span>
                      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        {subs.length > 0 && (
                          <span className="inline-flex h-6 items-center rounded-full bg-field px-2 text-[11px] font-medium tabular-nums text-muted-foreground">
                            {subs.filter((s) => s.done).length} / {subs.length}
                          </span>
                        )}
                        {late > 0 && <StatusPill tone="wait" size="xs">{late} j</StatusPill>}
                        <StatusSelect value={todoStatus(row)} options={TODO_STATUS_OPTS} onChange={(s) => void setStatusTo(row.id, s)} />
                      </div>
                    </div>
                  </div>
                );
              }} />
            )}
          </div>
        );
      })}
    </div>
  );

  // ── Contenu principal ──
  let content: ReactNode;
  if (rows === null) {
    content = (
      <LoadingRows label="Chargement des tâches" rows={5} />
    );
  } else if (error && rows.length === 0) {
    content = (
      <div className="rounded-[20px] bg-surface px-4 py-3">
        <p className="text-sm text-muted-foreground">Impossible de charger les tâches.</p>
      </div>
    );
  } else if (rows.length === 0) {
    content = (
      <EmptyState icon={Check} title="Aucune tâche" />
    );
  } else if (triOpen) {
    content = (
      <TodoTri
        courante={triCourante}
        restantes={triListe.length}
        passees={triListe.filter((r) => triPassees.includes(r.id)).length}
        relances={triRelances}
        aujourdhui={today}
        whoOf={whoOf}
        photoOf={photoOf}
        noteOf={noteOf}
        clavier={!sheetRow && !confirmAtt}
        fiche={!showInspector}
        onFait={triFait}
        onReporter={triReporter}
        onClasser={triClasser}
        onClasserRelances={triClasserRelances}
        onFiche={(row) => pick(row.id)}
        onPasser={(row) => setTriPassees((l) => [...l.filter((id) => id !== row.id), row.id])}
        onRevenir={() => {
          // La dernière passée encore à trier (une tâche faite ailleurs entre-temps ne compte plus).
          const encore = new Set(triListe.map((r) => r.id));
          setTriPassees((l) => {
            for (let i = l.length - 1; i >= 0; i -= 1) if (encore.has(l[i])) return [...l.slice(0, i), ...l.slice(i + 1)];
            return l;
          });
        }}
        onReprendre={() => setTriPassees([])}
        onQuitter={() => setTriOpen(false)}
      />
    );
  } else if (vueAffichee === "colonnes") {
    content = renderColumns();
  } else if (query.trim() && filtered.length === 0) {
    content = <EmptyState icon={Search} title={`Aucun résultat pour « ${query} »`} />;
  } else if (noFilterMatch) {
    content = <EmptyState icon={Search} title="Aucune tâche pour ces filtres" />;
  } else {
    content = (
      <div className="flex flex-col gap-4 iphone:pt-4">
        {groups.map((g) => (
          <section key={g.key}>
            <div className="flex items-center gap-2 px-1 pb-2">
              <span aria-hidden className={cn("h-2 w-2 rounded-full", g.key === "haute" ? "bg-priority" : "bg-faint")} />
              <h3 className="text-[13px] font-medium text-foreground">{g.label}</h3>
              <span className="ml-auto text-[12px] font-medium tabular-nums text-muted-foreground">{g.rows.length}</span>
            </div>
            <ul className="lignes flex flex-col gap-0.5 iphone:[--retrait:54px] rounded-[20px] bg-surface p-1.5"><ListeLongue id={`taches:${g.key}`} paquet="flex flex-col gap-0.5" lignes={g.rows} rendre={renderRow} /></ul>
          </section>
        ))}
      </div>
    );
  }

  // Filtres : un simple bouton à côté de « Liste / Colonnes » (en-tête de page).
  const affichage = (
    <Tabs
      size="sm"
      label="Affichage"
      items={[
        { value: "liste", label: "Liste", icon: <List className="h-3.5 w-3.5" />, hideLabel: "mobile" },
        { value: "colonnes", label: "Colonnes", icon: <Columns3 className="h-3.5 w-3.5" />, hideLabel: "mobile" },
      ]}
      value={vueAffichee}
      onValueChange={(v) => {
        setTriOpen(false);
        setViewMode(v as "liste" | "colonnes");
      }}
    />
  );
  const filterButton =
    rows !== null && rows.length > 0
      ? (() => {
          const activeCount =
            (quiActif !== "tous" ? 1 : 0) +
            (creatorFilter != null ? 1 : 0) +
            (priorityFilter != null ? 1 : 0) +
            // Le filtre de statut n'existe (et ne s'applique) qu'en vue liste.
            (vueAffichee === "liste" && todoFilter !== "encours" ? 1 : 0);
          const groups: FilterGroup[] = [
            ...(vueAffichee === "liste"
              ? [{
                  id: "statut",
                  label: "Statut",
                  value: todoFilter,
                  onChange: (v: string) => setTodoFilter(v as TodoFilter),
                  // Aucun suivi en cours : pas de filtre vide dans la liste.
                  options: TODO_FILTERS.filter((f) => f.id !== "suivis" || todoFilter === "suivis" || (rows ?? []).some(estSuivi)).map((f) => ({
                    value: f.id,
                    label: f.label,
                    count: filteredBase.filter((r) => dansFiltre(f.id, r)).length,
                  })),
                }]
              : []),
            ...(respCol
              ? [{
                  id: "qui",
                  label: "Qui s'en charge",
                  value: quiFilter,
                  onChange: (v: string) => setQuiFilter(v as FiltreQui),
                  options: [
                    { value: "tous", label: "Tout le monde" },
                    { value: "moi", label: "Moi", count: filtrerQui(rows ?? [], "moi", moi).filter((r) => !r.done).length },
                    { value: "libres", label: "Libres", count: filtrerQui(rows ?? [], "libres", moi).filter((r) => !r.done).length },
                    { value: "donnees", label: "Données par moi", count: filtrerQui(rows ?? [], "donnees", moi).filter((r) => !r.done).length },
                    { value: "alfred", label: "Alfred", count: filtrerQui(rows ?? [], "alfred", moi).filter((r) => !r.done).length },
                    ...personnes.filter((p) => p.user_id !== moi).map((p) => ({
                      value: `u:${p.user_id}`,
                      label: p.nom,
                      count: filtrerQui(rows ?? [], `u:${p.user_id}`, moi).filter((r) => !r.done).length,
                    })),
                  ],
                }]
              : []),
            {
              id: "priorite",
              label: "Priorité",
              value: priorityFilter ?? "__all__",
              onChange: (v: string) => setPriorityFilter(v === "__all__" ? null : (v as Priority)),
              options: priorityPills.map((p) => ({ value: p.value ?? "__all__", label: p.label })),
            },
          ];
          return (
            <FilterPanel
              right={iosPhone ? affichage : undefined}
              activeCount={activeCount}
              groups={groups}
              onClear={() => { setQuiFilter("tous"); setCreatorFilter(null); setPriorityFilter(null); setTodoFilter("encours"); }}
              extra={
                iosPhone ? (
                  <Field label="Créateur" forme="ligne">
                    <Picker ariaLabel="Créateur" value={creatorFilter ?? ""} onChange={(v) => setCreatorFilter(v || null)}
                      options={[{ value: "", label: "Tous" }, { value: "__agency__", label: "Agence" }, ...creators.map((c) => ({ value: c.name, label: titleCase(c.name), img: c.photo_url }))]} />
                  </Field>
                ) : (
                <div className="flex flex-col gap-2">
                  <span className="text-[12px] font-medium text-muted-foreground"><TitreChamp titre="équipe">Périmètre</TitreChamp></span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Tabs
                      size="sm"
                      label="Périmètre"
                      items={[
                        { value: "__all__", label: "Tous" },
                        { value: "__agency__", label: "Agence" },
                      ]}
                      value={creatorFilter ?? "__all__"}
                      onValueChange={(v) => setCreatorFilter(v === "__all__" ? null : "__agency__")}
                    />
                    <Select value={creatorSelectValue} onValueChange={onCreatorSelect}>
                      <SelectTrigger className="h-9 w-auto min-w-[170px] rounded-full bg-surface" placeholder="Un créateur…" />
                      <SelectContent>
                        <SelectItem index={0} value={ALL}>Tous</SelectItem>
                        <SelectItem index={1} value="__agency__">Agence</SelectItem>
                        {creators.map((c, i) => (
                          <SelectItem key={c.id} index={i + 2} value={c.name} img={c.photo_url}>
                            {titleCase(c.name)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                )
              }
            />
          );
        })()
      : null;

  return (
    <div>
      <PageHeaderRow>
        {/* Place du bouton Filtres gardée pendant le chargement : « Liste / Colonnes » ne bouge pas. */}
        {rows === null ? <span aria-hidden className="h-9 w-[92px] rounded-full bg-field motion-safe:animate-pulse max-md:hidden" /> : filterButton}
        {!iosPhone && affichage}
        <AddMenuButton
          label="Tâche"
          items={[
            {
              key: "creator",
              label: "Pour un créateur",
              hint: "Tu choisis qui dans le formulaire",
              icon: UserRound,
              onClick: () => {
                setForceAgency(false);
                setFormOpen(true);
              },
            },
            {
              key: "agency",
              label: "Pour l'agence",
              hint: "Tâche interne, sans créateur",
              icon: Building2,
              onClick: () => {
                setCreatorList([]);
                setForceAgency(true);
                setFormOpen(true);
              },
            },
            {
              key: "weekly",
              label: "Chaque semaine",
              hint: "Revient toute seule chaque semaine, le jour choisi",
              icon: TtpRepeat,
              onClick: () => setRoutineAdd((n) => n + 1),
            },
          ]}
        />
      </PageHeaderRow>

      <div className={cn(showInspector && "grid grid-cols-[minmax(0,1fr)_340px] items-start gap-5")}>
        {/* Colonne principale */}
        <div className="min-w-0">
          {/* Grands chiffres fins (style B, 5 déc. 2026) : chacun filtre la liste. */}
          {/* Pendant le chargement : les mêmes quatre cases, à la même hauteur (rien ne saute). */}
          {rows === null && (
            <CardB className="mb-4 p-2 iphone:mb-1 iphone:bg-transparent iphone:p-0! sm:p-3">
              <div aria-hidden className="tuiles quatre grid grid-cols-2 gap-1 iphone:grid-cols-4 sm:grid-cols-4">
                {KPIS.map((k) => <LoadingStat key={k.id} />)}
              </div>
            </CardB>
          )}
          {rows !== null && rows.length > 0 && (
            <CardB className="mb-4 p-2 iphone:mb-1 iphone:bg-transparent iphone:p-0! sm:p-3">
              <div className="tuiles quatre grid grid-cols-2 gap-1 iphone:grid-cols-4 sm:grid-cols-4">
                {KPIS.map((k) => (
                  <BigStat
                    key={k.id}
                    label={k.label}
                    value={String(kpiCounts[k.id])}
                    late={k.id === "retard" && kpiCounts[k.id] > 0}
                    muted={k.id === "terminees"}
                    active={activeKpi === k.id}
                    onClick={() => pickKpi(k.id)}
                  />
                ))}
              </div>
            </CardB>
          )}

          <InlineForm
            open={formOpen}
            title={forceAgency ? "Nouvelle tâche agence" : "Nouvelle tâche"}
            onClose={() => {
              setFormOpen(false);
              setForceAgency(false);
              setFormInterne(false);
            }}
            onSubmit={submit}
          >
            <Groupe>
              <TextField nu label="Tâche" value={text} onChange={setText} icon={Type} placeholder="Nom de la tâche" mentions={creators} />
              <AutoGrowTextField nu label="Description" value={descr} onChange={setDescr} icon={AlignLeft} mentions={creators} placeholder="Description" className="min-w-full" />
            </Groupe>
            <Groupe>
              <TextField label="Échéance" type="date" value={due} onChange={setDue} icon={CalendarClock} />
              <SelectField
                label="Priorité"
                value={priority}
                onChange={(v) => setPriority(v as Priority)}
                options={[
                  { value: "haute", label: "Haute" },
                  { value: "moyenne", label: "Moyenne" },
                  { value: "basse", label: "Basse" },
                ]}
              />
            </Groupe>
            {forceAgency ? (
              <p className="text-[11px] text-faint">Tâche interne à l'agence (pas de créateur).</p>
            ) : (
              <Field label="Pour qui" forme="ligne">
                <CreatorMultiPicker ariaLabel="Pour qui" value={creatorList} onChange={setCreatorList} creators={creators} agencyLabel="L'agence (tâche interne)" />
              </Field>
            )}
            <CollabField value={collabId} onChange={setCollabId} creator={forceAgency ? null : creatorList[0] ?? null} />
            {respCol && personnes.length > 0 && (
              <SelectField label="Qui s'en charge" value={formQui || moi || LIBRE} onChange={setFormQui} options={optionsQui} />
            )}
            <TextField label="Avancement" value={note} onChange={setNote} icon={MessageSquarePlus} placeholder="Où ça en est" mentions={creators} />
            {!forceAgency && creatorList.length > 0 && (formInterne ? (
              <p className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted-foreground max-md:px-4">
                Tâche interne : le créateur ne la verra pas.
                <button type="button" onClick={() => setFormInterne(false)} className="font-medium text-foreground underline-offset-2 hover:underline">
                  Rendre visible
                </button>
              </p>
            ) : (
              <AlerteTacheVisible tache={{ text, descr, progress: note, creators: creatorList }} roster={roster} onInterne={() => setFormInterne(true)} />
            ))}
          </InlineForm>

          {/* Tâches qui reviennent chaque semaine (date et auteur de chaque « Fait ») */}
          <WeeklyRoutines addSignal={routineAdd} />


          {/* Ajout rapide, en haut de la liste (à sa place, ne flotte plus par-dessus les cartes).
              « N » y amène le curseur. Pendant l'envoi le champ passe en lecture seule (pas
              désactivé : il garde le focus pour enchaîner la tâche suivante). */}
          {(
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitQuick();
              }}
              className="relative mb-4"
            >
              <label className="flex h-11 w-full items-center gap-2.5 rounded-full border border-border bg-surface px-4 transition-colors focus-within:border-primary iphone:border-0">
                <Plus className="h-4 w-4 shrink-0 text-muted-foreground" />
                <input
                  ref={quickRef}
                  value={quick}
                  onChange={(e) => {
                    setQuick(e.target.value);
                    syncMention(e.currentTarget);
                  }}
                  onSelect={(e) => syncMention(e.currentTarget)}
                  onBlur={() => window.setTimeout(() => setMention(null), 120)}
                  onKeyDown={(e) => {
                    if (mentionList.length) {
                      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                        e.preventDefault();
                        const d = e.key === "ArrowDown" ? 1 : -1;
                        setMentionIdx((i) => (i + d + mentionList.length) % mentionList.length);
                        return;
                      }
                      if (e.key === "Enter" || e.key === "Tab") {
                        e.preventDefault();
                        pickMention(mentionList[Math.min(mentionIdx, mentionList.length - 1)].name);
                        return;
                      }
                      if (e.key === "Escape") {
                        e.preventDefault();
                        setMention(null);
                        return;
                      }
                    }
                    if (e.key === "Escape") e.currentTarget.blur();
                  }}
                  role="combobox"
                  aria-expanded={mentionList.length > 0}
                  aria-controls="quick-mention-list"
                  aria-autocomplete="list"
                  readOnly={quickBusy || rows === null}
                  aria-busy={quickBusy || undefined}
                  enterKeyHint="done"
                  aria-label="Nouvelle tâche (ajout rapide)"
                  placeholder={telephone ? "Nouvelle tâche" : "Nouvelle tâche, ex. « Relancer la marque demain »"}
                  className={cn("min-w-0 flex-1 bg-transparent text-[14px] text-foreground outline-none placeholder:text-faint", quickBusy && "opacity-60")}
                />
                <Kbd className="shrink-0 max-md:hidden">N</Kbd>
              </label>
              {mentionList.length > 0 && (
                <ul
                  id="quick-mention-list"
                  role="listbox"
                  aria-label="Créateurs"
                  className="absolute left-4 top-[calc(100%+6px)] z-30 w-[min(300px,calc(100%-2rem))] overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.3)]"
                >
                  {mentionList.map((c, i) => (
                    <li key={c.id ?? c.name} role="option" aria-selected={i === mentionIdx}>
                      <button
                        type="button"
                        tabIndex={-1}
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setMentionIdx(i)}
                        onClick={() => pickMention(c.name)}
                        className={cn("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13.5px] text-foreground transition-colors", i === mentionIdx ? "bg-rowhover" : "hover:bg-rowhover")}
                      >
                        <CreatorAvatar name={c.name} photoUrl={c.photo_url} className="h-6 w-6 shrink-0 rounded-full text-[9px]" />
                        <span className="min-w-0 truncate">{titleCase(c.name)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </form>
          )}

          {/* « X à trier » : ouvre le tri des tâches en retard, une par une. */}
          {rows !== null && !triOpen && triListe.length > 0 && (
            <button
              type="button"
              onClick={ouvrirTri}
              className="mb-3 flex h-11 w-full items-center gap-2.5 rounded-full bg-surface px-4 text-left transition-colors hover:bg-rowhover"
            >
              <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", TONE_DOT.wait)} />
              <span className="text-[14px] font-medium tabular-nums text-foreground">{triListe.length} à trier</span>
              {triRelances.length > 0 && (
                <span className="truncate text-[12px] text-muted-foreground max-sm:hidden">
                  · dont {triRelances.length} relance{triRelances.length > 1 ? "s" : ""} sans réponse
                </span>
              )}
              <span className="ml-auto flex shrink-0 items-center gap-0.5 text-[13px] font-medium text-primary">
                Trier <ChevronRight className="h-4 w-4" />
              </span>
            </button>
          )}

          {content}
        </div>

        {/* Fiche de la tâche sélectionnée (grand écran, vue liste) */}
        {showInspector && (
          <aside
            aria-label="Fiche de la tâche"
            ref={asideRef}
            className="sticky top-5 flex max-h-[calc(100dvh-2.5rem)] flex-col rounded-[20px] bg-surface p-5"
          >
            {inspected ? (
              renderInspector(inspected, false)
            ) : (
              <p className="m-auto text-center text-[13px] text-muted-foreground">Aucune tâche à afficher.</p>
            )}
          </aside>
        )}
      </div>

      {/* Fiche en fenêtre : téléphone / tablette, et vue colonnes */}
      {sheetRow && (
        <Overlay className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" label={sheetRow.text} onClose={closeSheet}>
          <div
            className="feuille-groupee flex max-h-[88vh] max-h-[88dvh] w-full max-w-md flex-col rounded-[20px] bg-surface p-5 shadow-sm"
            onClick={(e) => e.stopPropagation()}
          >
            {renderInspector(sheetRow, true)}
          </div>
        </Overlay>
      )}

      {/* Confirmation avant de retirer une pièce jointe (fichier supprimé du stockage) */}
      {confirmAtt && (
        <ConfirmDialog
          title="Retirer la pièce jointe"
          message={`Retirer « ${confirmAtt.att.name} » ? Le fichier sera supprimé.`}
          confirmLabel="Retirer"
          danger
          onCancel={() => setConfirmAtt(null)}
          onConfirm={() => {
            const c = confirmAtt;
            setConfirmAtt(null);
            removeAttachment(c.todo, c.att.path);
          }}
        />
      )}
    </div>
  );
}
