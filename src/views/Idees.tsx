import { GROUPE_LIGNES } from "@/components/ui/ligne-reglage";
import { useViser } from "@/lib/viser";
import { SwipeRow } from "@/components/mobile/swipe-row";
import { useStickyState } from "@/lib/useStickyState";
import { supabase } from "@/lib/supabase";
import { cn, titleCase } from "@/lib/utils";
import { SubtaskChecklist, type Subtask } from "@/components/ui/subtask-checklist";
import { dbInsert, dbUpdate, nextOrder } from "@/lib/db";
import { dbTrash } from "@/lib/trash";
import { toast } from "@/components/ui/toast";
import { toastTrashed } from "@/lib/trashUndo";
import {
  AddButton,
  InlineForm,
  TextField,
  AutoGrowTextField,
  Field,
  Picker,
} from "@/components/ui/form";
import { ActionMenu } from "@/components/ui/action-menu";
import { FilterPanel, type FilterGroup } from "@/components/ui/filter-panel";
import { useCreators } from "@/lib/useCreators";
import { notifyCreator, notifyCreatorsChange } from "@/lib/push";
import { markActivityRead, useActivityEvents } from "@/lib/useActivityEvents";
import { NewDot } from "@/components/ui/new-dot";
import { CalendarDays, Check, ListChecks, MessageSquarePlus, Pencil, Sparkles, Trash2, X } from "@/components/icons";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { StatsBento } from "@/components/ui/stats-bento";
import { StatusSelect, type StatusOption } from "@/components/ui/status-select";
import { useEffect, useRef, useState } from "react";
import { useLiveKey } from "@/lib/useLive";
import { useAppState, mergeAppStateKey, getAppState, invalidateAppState, type AppState } from "@/lib/appState";
import { getCache, setCache } from "@/lib/viewCache";
import { PageHeaderRow } from "@/components/ui/page-header";
import { CreatorPickerField } from "@/components/ui/creator-picker";
import { fmtDay, todayISO } from "@/lib/dates";
import { dateIdeeAuPlanning } from "@/lib/ideesPlanningDb";
import { ORIGINE_LABEL, etatEcheance, lireOrigine } from "../../supabase/functions/_shared/idees.ts";
import { LoadingBar, LoadingRows } from "@/components/ui/loading";
import { TitreChamp } from "@/components/ui/titre-champ";
import { TexteRepliable } from "@/components/ui/texte-repliable";

type Row = {
  id: string;
  text: string;
  creator: string | null;
  status: string | null;
  source: string | null;
  sort_order: number | null;
  subtasks?: Subtask[] | null;
  /** SQL 2026-12-18 : d'où vient l'idée, sa date (AAAA-MM-JJ) et sa collab. */
  origine?: string | null;
  echeance?: string | null;
  collab_id?: string | null;
};

const COLS = "id, text, creator, status, source, sort_order, subtasks, origine, echeance, collab_id";
const COLS_AVANT = "id, text, creator, status, source, sort_order, subtasks";

const STATUS_OPTS: StatusOption[] = [
  { value: "À explorer", label: "À explorer", dot: "bg-info" },
  { value: "À faire", label: "À faire", dot: "bg-wait" },
  { value: "En cours", label: "En cours", dot: "bg-progress" },
  { value: "Publiée", label: "Publiée", dot: "bg-ok" },
];

const STATUS_FILTERS = ["À explorer", "À faire", "En cours", "Publiée"];
const ALL_STATUS = "__all__";

export function Idees() {
  const [rows, setRows] = useState<Row[] | null>(() => getCache<Row[]>("ideas"));
  // Repères « nouveau » : idées sur lesquelles un créateur a écrit (activity_events).
  const activity = useActivityEvents("agency");
  const [error, setError] = useState<boolean>(false);
  const live = useLiveKey();

  const creators = useCreators();
  const creatorOptions = creators.map((c) => ({ value: c.name, label: titleCase(c.name), img: c.photo_url }));

  const [formOpen, setFormOpen] = useState(false);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [formCreator, setFormCreator] = useState(""); // "" = idée générale (aucune créatrice)
  const [statusFilter, setStatusFilter] = useStickyState<string>("idees:statut", [ALL_STATUS, ...STATUS_OPTS.map((o) => o.value)], ALL_STATUS);
  const [creatorFilter, setCreatorFilter] = useState<string>(""); // "" = toutes ; "__general__" = non assignées
  // Édition inline du texte d'une idée.
  const [editId, setEditId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  useViser("idea:voir", () => {
    setStatusFilter(ALL_STATUS);
    setCreatorFilter("");
  });

  // Commentaires (agence) stockés dans le blob __app_state__, indexés par id d'idée.
  const { data: notesData } = useAppState<Record<string, string>>(
    (s: AppState) => (s["itemNotes"] as Record<string, string>) ?? {},
  );
  const [notes, setNotes] = useState<Record<string, string>>({});
  useEffect(() => {
    if (notesData) setNotes(notesData);
  }, [notesData]);
  const telephone = useIosPhone();
  // Sous-tâches ouvertes (téléphone : une idée à la fois).
  const [sousId, setSousId] = useState<string | null>(null);
  const [editNoteId, setEditNoteId] = useState<string | null>(null);
  const [editNoteText, setEditNoteText] = useState("");
  // Renvoie true si enregistré ; ne lève jamais (échec de lecture compris).
  const saveNote = async (id: string, value: string): Promise<boolean> => {
    // Relit la map FRAÎCHE avant d'écrire (jamais depuis l'état local : on
    // écraserait les commentaires posés depuis un autre poste / pas encore chargés).
    const before = notes;
    try {
      invalidateAppState();
      const fresh = ((await getAppState())["itemNotes"] as Record<string, string>) ?? {};
      const next = { ...fresh };
      if (value.trim()) next[id] = value.trim();
      else delete next[id];
      setNotes(next);
      // N'envoie QUE ce commentaire (posé ou retiré), fusionné côté base.
      const ok = value.trim()
        ? await mergeAppStateKey("itemNotes", { [id]: value.trim() })
        : await mergeAppStateKey("itemNotes", {}, [id]);
      if (ok) return true;
    } catch {
      /* traité ci-dessous */
    }
    setNotes(before);
    toast("Commentaire non enregistré, réessaie");
    return false;
  };

  // Avant le SQL du 18/12 (origine, echeance, collab_id) : lecture sans ces colonnes, pas de date.
  const [avecDates, setAvecDates] = useState(true);
  useEffect(() => {
    let active = true;
    const lire = (cols: string) => supabase.from("ideas").select(cols).order("sort_order");
    lire(COLS)
      .then(async (r) => {
        if (r.error && /origine|echeance|collab_id/i.test(r.error.message)) {
          if (active) setAvecDates(false);
          return lire(COLS_AVANT);
        }
        return r;
      })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setError(true);
          setRows([]);
          return;
        }
        const list = (data ?? []) as unknown as Row[];
        setCache("ideas", list);
        setRows(list);
      });
    return () => {
      active = false;
    };
  }, [live]);

  const submit = async () => {
    if (!text.trim()) {
      toast("Renseigne l'idée");
      return;
    }
    const row = {
      text: text.trim(),
      creator: formCreator || null,
      status: "À faire",
      source: "agency",
      sort_order: nextOrder(rows ?? []),
    };
    const created = await dbInsert("ideas", row);
    if (!created) {
      toast("Erreur, réessaie");
      return;
    }
    const createdRow = created as unknown as Row;
    const nextRows = [...(rows ?? []), createdRow];
    setRows(nextRows);
    setCache("ideas", nextRows);
    if (note.trim()) await saveNote(createdRow.id, note);
    if (formCreator) notifyCreator("idea", formCreator, `Nouvelle idée : ${row.text.slice(0, 80)}`, createdRow.id);
    toast(formCreator ? `Idée envoyée à ${titleCase(formCreator)} ✓` : "Idée ajoutée ✓");
    setFormOpen(false);
    setText("");
    setNote("");
    setFormCreator("");
  };

  const startEdit = (row: Row) => {
    setEditId(row.id);
    setEditText(row.text);
  };
  const saveEdit = async (id: string) => {
    const t = editText.trim();
    if (!t) {
      toast("L'idée ne peut pas être vide");
      return;
    }
    const prev = rows;
    const next = (rows ?? []).map((r) => (r.id === id ? { ...r, text: t } : r));
    setRows(next);
    setCache("ideas", next);
    setEditId(null);
    if (await dbUpdate("ideas", id, { text: t })) {
      toast("Idée modifiée ✓");
      const c = (prev ?? []).find((r) => r.id === id)?.creator;
      if (c) notifyCreatorsChange("idea", [c], "text", t, id);
    } else {
      // Échec : retour à l'ancien texte, et le champ d'édition se rouvre.
      setRows(prev);
      if (prev) setCache("ideas", prev);
      setEditId(id);
      toast("Erreur, réessaie");
    }
  };

  const updateStatus = async (id: string, status: string) => {
    const prev = rows;
    const next = (rows ?? []).map((r) => (r.id === id ? { ...r, status } : r));
    setRows(next);
    setCache("ideas", next);
    if (!(await dbUpdate("ideas", id, { status }))) {
      // Échec : on restaure l'état ET le cache pour ne pas afficher un faux statut.
      setRows(prev);
      if (prev) setCache("ideas", prev);
      toast("Erreur, réessaie");
      return;
    }
    // En cours sans date : la date choisie ira au Planning (demande de Marc, 18/12/2026).
    const r = (prev ?? []).find((x) => x.id === id);
    if (status === "En cours" && avecDates && r && !r.echeance) toast("Choisis une date : elle ira au Planning");
  };

  // Date d'une idée : enregistrée sur l'idée, puis deadline « Idée : … » dans le Planning.
  const updateEcheance = async (id: string, jour: string) => {
    const prev = rows;
    const cur = (prev ?? []).find((r) => r.id === id);
    if (!cur) return;
    const echeance = jour || null;
    const next = (prev ?? []).map((r) => (r.id === id ? { ...r, echeance } : r));
    setRows(next);
    setCache("ideas", next);
    if (!(await dbUpdate("ideas", id, { echeance }))) {
      setRows(prev);
      if (prev) setCache("ideas", prev);
      toast("Erreur, réessaie");
      return;
    }
    const planning = await dateIdeeAuPlanning(cur, echeance);
    toast(!planning ? "Date enregistrée, Planning pas mis à jour" : echeance ? `Au Planning le ${fmtDay(echeance)} ✓` : "Date retirée du Planning ✓");
  };

  // Sous-tâches (checklist interne à l'idée) — persiste base + cache.
  // Même principe que Todo (todoQueue) : affichage optimiste depuis la DERNIÈRE version de
  // la ligne (ref à jour sans attendre le rendu), écritures d'une même idée sérialisées, et
  // retour arrière seulement si rien n'a bougé depuis → deux coches rapides ne se contredisent plus.
  const rowsRef = useRef<Row[] | null>(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  const subtaskQueue = useRef<Record<string, Promise<boolean>>>({});
  const saveSubtasks = (id: string, subtasks: Subtask[]): Promise<boolean> => {
    const cur = (rowsRef.current ?? []).find((r) => r.id === id);
    if (!cur) return Promise.resolve(false);
    const back = cur.subtasks ?? null;
    const apply = (fn: (r: Row) => Row) => {
      const next = (rowsRef.current ?? []).map((r) => (r.id === id ? fn(r) : r));
      rowsRef.current = next;
      setRows(next);
      setCache("ideas", next);
    };
    apply((r) => ({ ...r, subtasks }));
    // Une sous-tâche AJOUTÉE (pas une coche) : le créateur de l'idée est prévenu.
    const added = subtasks.length > (back?.length ?? 0);
    const run = async () => {
      if (await dbUpdate("ideas", id, { subtasks })) {
        if (added && cur.creator) notifyCreatorsChange("idea", [cur.creator], "subtask", cur.text, id);
        return true;
      }
      // Échec : retour arrière seulement si aucune coche plus récente n'a remplacé celle-ci
      apply((r) => (r.subtasks === subtasks ? { ...r, subtasks: back } : r));
      toast("Sous-tâche non enregistrée, réessaie");
      return false;
    };
    const p = (subtaskQueue.current[id] ?? Promise.resolve(true)).then(run, run);
    subtaskQueue.current[id] = p;
    return p;
  };

  const removeRow = async (id: string) => {
    const r = (rows ?? []).find((x) => x.id === id);
    if (await dbTrash("ideas", id, r?.text ?? "Idée", r?.creator ?? undefined)) {
      const next = (rows ?? []).filter((x) => x.id !== id);
      setRows(next);
      setCache("ideas", next);
      if (r) toastTrashed("ideas", id, () => setRows((prev) => [r, ...(prev ?? []).filter((x) => x.id !== r.id)]), "Déplacée dans la corbeille");
      else toast("Déplacée dans la corbeille");
    } else toast("Erreur, réessaie");
  };

  // Base : filtre créatrice seul → sert aussi aux compteurs des pastilles de statut.
  const creatorBase =
    rows === null
      ? null
      : rows.filter((r) =>
          creatorFilter === ""
            ? true
            : creatorFilter === "__general__"
              ? !r.creator
              : (r.creator ?? "").toLowerCase() === creatorFilter.toLowerCase(),
        );
  const filtered =
    creatorBase === null
      ? null
      : creatorBase.filter((r) => statusFilter === ALL_STATUS || (r.status ?? "À faire") === statusFilter);

  return (
    <div>
      <PageHeaderRow>
        <div className="text-sm text-muted-foreground iphone:hidden">
          {rows === null
            ? <LoadingBar className="inline-block h-3 w-24 align-middle" />
            : `${rows.length} idée${rows.length > 1 ? "s" : ""}`}
        </div>
        <AddButton label="Idée" onClick={() => setFormOpen(true)} />
      </PageHeaderRow>

      {/* Synthèse (bento) */}
      {rows !== null && rows.length > 0 && (() => {
        const cnt = (s: string) => rows.filter((r) => (r.status ?? "À faire") === s).length;
        const explorer = cnt("À explorer"), aFaire = cnt("À faire"), enCours = cnt("En cours"), publiee = cnt("Publiée");
        return (
          <StatsBento phoneStrip
            className="mb-5"
            primary={{ eyebrow: "Idées publiées", value: String(publiee), caption: `sur ${rows.length} idée${rows.length > 1 ? "s" : ""} au total.` }}
            bars={{ label: telephone ? "À faire" : "Par statut", value: telephone ? String(aFaire) : `${aFaire} à faire`, series: [explorer, aFaire, enCours, publiee] }}
            small={{ value: String(enCours), label: "En cours" }}
            accent={{ value: String(explorer), label: "À explorer", icon: Sparkles }}
          />
        );
      })()}

      {/* Panneau de filtres */}
      {rows !== null && rows.length > 0 && (() => {
        const activeCount =
          (statusFilter !== ALL_STATUS ? 1 : 0) + (creatorFilter !== "" ? 1 : 0);
        const groups: FilterGroup[] = [
          {
            id: "statut",
            label: "Statut",
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: ALL_STATUS, label: "Tous", count: (creatorBase ?? []).length },
              ...STATUS_FILTERS.map((s) => ({
                value: s,
                label: s,
                count: (creatorBase ?? []).filter((r) => (r.status ?? "À faire") === s).length,
              })),
            ],
          },
        ];
        return (
          <FilterPanel
            className="mb-4"
            activeCount={activeCount}
            groups={groups}
            onClear={() => { setStatusFilter(ALL_STATUS); setCreatorFilter(""); }}
            extra={creators.length > 0 ? (
              <Field label="Créateur" forme="ligne">
                <Picker ariaLabel="Filtrer par créateur" value={creatorFilter} onChange={setCreatorFilter} className="min-w-[220px]"
                  options={[{ value: "", label: "Tous" }, { value: "__general__", label: "Idées générales" }, ...creatorOptions]} />
              </Field>
            ) : undefined}
          />
        );
      })()}

      <InlineForm
        open={formOpen}
        title="Nouvelle idée"
        onClose={() => setFormOpen(false)}
        onSubmit={submit}
      >
        <AutoGrowTextField nu label="Idée" value={text} onChange={setText} placeholder="Décris ton idée" className="min-w-full" mentions={creators} />
        <CreatorPickerField label="Créateur" value={formCreator} onChange={setFormCreator} creators={creators} emptyLabel="Idée générale" />
        <TextField label="Commentaire" value={note} onChange={setNote} placeholder="Infos, lien" />
      </InlineForm>

      {rows === null ? (
        <LoadingRows label="Chargement" />
      ) : filtered !== null && filtered.length === 0 ? (
        <div className="rounded-[24px] bg-card px-4 py-6 text-sm text-muted-foreground">
          {error
            ? "Impossible de charger les idées."
            : rows.length > 0
              ? "Aucune idée pour ce filtre."
              : "Aucune idée"}
        </div>
      ) : (
        <div className={telephone ? cn(GROUPE_LIGNES, "iphone:[--retrait:1rem]") : "flex flex-col gap-3"}>
          {(filtered ?? []).map((row) => {
            const e = etatEcheance(row, todayISO());
            const date = avecDates && (row.echeance || row.status === "En cours") && (
              <label
                className={cn(
                  "relative flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 font-medium transition-colors",
                  telephone ? "h-[34px] bg-field text-[13px]" : "h-9 border border-border bg-surface text-[12px] hover:bg-rowhover",
                  e?.retard ? "text-wait" : row.echeance ? "text-foreground" : telephone ? "text-primary" : "text-faint",
                )}
                title={e ? `Date de l'idée, ${e.texte}` : "Date de l'idée, ajoutée au Planning"}
              >
                {telephone && <CalendarDays className="h-4 w-4 shrink-0" />}
                {row.echeance ? fmtDay(row.echeance) : "Date"}
                <input
                  type="date"
                  aria-label="Date de l'idée"
                  value={row.echeance ?? ""}
                  onChange={(ev) => void updateEcheance(row.id, ev.target.value)}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
              </label>
            );
            const statut = <StatusSelect pastille={telephone} value={row.status ?? "À faire"} options={STATUS_OPTS} onChange={(v) => updateStatus(row.id, v)} />;
            const menu = (
              <ActionMenu
                buttonClassName={telephone ? "-mr-2 -mt-2.5 h-10 w-10" : undefined}
                items={[
                  { key: "edit", label: "Modifier l'idée", icon: Pencil, onClick: () => startEdit(row) },
                  ...(telephone
                    ? [
                        { key: "note", label: notes[row.id] ? "Modifier le commentaire" : "Commenter", icon: MessageSquarePlus, onClick: () => { setEditNoteId(row.id); setEditNoteText(notes[row.id] ?? ""); } },
                        { key: "sous", label: "Sous-tâches", icon: ListChecks, onClick: () => setSousId(sousId === row.id ? null : row.id) },
                      ]
                    : []),
                  { key: "delete", label: "Mettre à la corbeille", icon: Trash2, danger: true, onClick: () => removeRow(row.id) },
                ]}
              />
            );
            const subs = row.subtasks ?? [];
            const sousOuverte = sousId === row.id;
            return (
            <SwipeRow key={row.id} className={telephone ? undefined : "rounded-[24px]"} actions={[{ key: "delete", label: "Supprimer", icon: Trash2, tone: "red", onClick: () => void removeRow(row.id) }]}>
              <div
                data-objet={row.id}
                // Un clic sur l'idée efface son repère « nouveau ».
                onClickCapture={() => activity.keys.has(`idea:${row.id}`) && void markActivityRead("idea", row.id)}
                className={cn("relative overflow-hidden bg-card p-4", !telephone && "rounded-[24px] transition-colors hover:bg-rowhover md:pl-5")}
              >
                {editId === row.id ? (
                  <div className="flex flex-col gap-2">
                    <span className="text-[11px] font-medium text-muted-foreground"><TitreChamp>Modifier l'idée</TitreChamp></span>
                    <textarea
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      rows={3}
                      autoFocus
                      placeholder="Ton idée de contenu…"
                      className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2 text-sm leading-relaxed outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => saveEdit(row.id)}
                        className="flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
                      >
                        <Check className="h-3.5 w-3.5" /> Enregistrer
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditId(null)}
                        className="grid h-8 w-8 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
                        title="Annuler"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <TexteRepliable className="text-sm font-medium leading-relaxed text-foreground max-md:text-[15px] max-md:leading-snug">
                        {activity.keys.has(`idea:${row.id}`) && <NewDot label="Du nouveau d'un créateur" className="mr-1.5 align-middle" />}
                        {row.text}
                      </TexteRepliable>
                      <div className="mt-0.5 text-xs text-muted-foreground max-md:mt-1 max-md:text-[13px]">
                        {row.creator ? titleCase(row.creator) : "Idée générale"} ·{" "}
                        {row.source === "creator" ? "Proposée par le créateur" : "Ajoutée par l'agence"}
                        {(() => {
                          const o = lireOrigine(row.origine);
                          return o && o !== "agence" ? ` · ${ORIGINE_LABEL[o]}` : "";
                        })()}
                      </div>
                    </div>
                    {telephone ? menu : <div className="flex shrink-0 items-center gap-2">
                      {date}
                      <div className="w-[160px]">{statut}</div>
                      {menu}
                    </div>}
                  </div>
                )}

                {/* Commentaire (agence) */}
                {editNoteId === row.id ? (
                  <div className="mt-3 flex flex-col gap-2 rounded-xl border border-border bg-panel p-3">
                    <span className="text-[11px] font-medium text-muted-foreground"><TitreChamp>Commentaire</TitreChamp></span>
                    <textarea
                      value={editNoteText}
                      onChange={(e) => setEditNoteText(e.target.value)}
                      rows={2}
                      autoFocus
                      placeholder="Infos, rappel, lien…"
                      className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!(await saveNote(row.id, editNoteText))) return;
                          setEditNoteId(null);
                          toast("Commentaire enregistré ✓");
                        }}
                        className="flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
                      >
                        <Check className="h-3.5 w-3.5" /> Enregistrer
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditNoteId(null)}
                        className="grid h-8 w-8 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
                        title="Annuler"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : notes[row.id] ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditNoteId(row.id);
                      setEditNoteText(notes[row.id]);
                    }}
                    className="mt-2 flex w-full items-start gap-2 rounded-xl bg-panel px-3 py-2 text-left transition-colors hover:bg-rowhover"
                    title="Modifier le commentaire"
                  >
                    <MessageSquarePlus className="mt-0.5 h-3.5 w-3.5 shrink-0 text-faint" />
                    <span className="line-clamp-3 whitespace-pre-wrap text-[13px] leading-relaxed text-muted-foreground">{notes[row.id]}</span>
                  </button>
                ) : telephone ? null : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditNoteId(row.id);
                      setEditNoteText("");
                    }}
                    className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-faint transition-colors hover:text-foreground"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" /> Ajouter un commentaire
                  </button>
                )}

                {/* Téléphone : tout ce qu'on peut faire de l'idée tient sur une rangée (Marc, 30/12/2026 : des
                    mots gris perdus et une boîte pâle « faisaient vide »). */}
                {telephone && editId !== row.id && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {statut}
                    {date}
                    <span className="flex-1" />
                    {(subs.length > 0 || sousOuverte) && <button type="button" aria-label="Sous-tâches" aria-expanded={sousOuverte} onClick={() => setSousId(sousOuverte ? null : row.id)}
                      className={cn("relative after:absolute after:-inset-1.5 after:content-[''] flex h-[34px] min-w-[34px] shrink-0 items-center justify-center gap-1.5 rounded-full text-[13px] font-medium tabular-nums active:opacity-60", subs.length > 0 && "px-3", sousOuverte ? "bg-primary/12 text-primary" : "bg-field text-foreground")}>
                      <ListChecks className="h-[18px] w-[18px]" />
                      {subs.length > 0 && `${subs.filter((x) => x.done).length}/${subs.length}`}
                    </button>}
                  </div>
                )}

                {/* Sous-tâches (checklist repliable) */}
                <SubtaskChecklist
                  className="mt-3"
                  ouvert={telephone ? sousOuverte : undefined}
                  value={row.subtasks ?? []}
                  onChange={(next) => saveSubtasks(row.id, next)}
                />
              </div>
            </SwipeRow>
            );
          })}
        </div>
      )}
    </div>
  );
}

