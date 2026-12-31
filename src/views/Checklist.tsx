import { glisser } from "@/lib/glisser";
import { EmptyState } from "@/components/ui/empty-state";
import { RetourFiche } from "@/components/mobile/retour-fiche";
import { useStickyState } from "@/lib/useStickyState";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Pencil, LayoutGrid, List, Table2, ListChecks, Trash2 } from "@/components/icons";
import { Progress } from "@/components/ui/progress";
import { useAppState, updateAppStateKey, getAppState, invalidateAppState, type AppState } from "@/lib/appState";
import { AddButton, InlineForm, TextField, DeleteButton } from "@/components/ui/form";
import { ConfirmDialog } from "@/components/ui/action-menu";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { PageHeaderRow } from "@/components/ui/page-header";
import { SwipeRow } from "@/components/mobile/swipe-row";
import { GroupeChiffres, LigneChiffre } from "@/components/ui/lignes-chiffres";
import { LogoMarque } from "@/components/ui/logo-marque";
import { Accordeon } from "@/components/ui/accordeon";
import { StatusPill } from "@/components/ui/status-pill";
import { useIsPhone } from "@/lib/iosUi";
import { Tabs } from "@/components/ui/animated-tabs";
import { supabase } from "@/lib/supabase";
import { useLiveKey } from "@/lib/useLive";
import { stepDef } from "@/lib/collabs";
import { isChecked, mergeChecklists, toSaved, type CollabLite, type ShownChecklist } from "@/lib/checklistCollab";
import { LoadingRows } from "@/components/ui/loading";

/**
 * Une checklist nommée : `done` mappe { stepId: true } pour les étapes cochées à la main ;
 * `collabId` : collab reliée, dont l'étape coche le reste toute seule (src/lib/checklistCollab.ts).
 */
export type Checklist = {
  id: string;
  name: string;
  done: Record<string, boolean>;
  collabId?: string;
};

/** Étape d'une phase : id STABLE (persisté dans `done`). */
type Step = { id: string; label: string; who: "Agence" | "Créateur" };
type Phase = { title: string; steps: Step[] };

/**
 * Phases & étapes par défaut d'une collaboration (template partagé).
 * Chaque étape porte un id stable (`prefixe-index`) pour survivre aux réordonnancements.
 */
const PHASES: Phase[] = [
  {
    title: "Brief & cadrage",
    steps: [
      { id: "brief-1", label: "Recevoir le brief marque", who: "Agence" },
      { id: "brief-2", label: "Valider les livrables", who: "Agence" },
      { id: "brief-3", label: "Fixer les deadlines", who: "Agence" },
    ],
  },
  {
    title: "Production",
    steps: [
      { id: "prod-1", label: "Tournage / shooting", who: "Créateur" },
      { id: "prod-2", label: "Montage / retouche", who: "Créateur" },
      { id: "prod-3", label: "Validation interne", who: "Agence" },
    ],
  },
  {
    title: "Validation marque",
    steps: [
      { id: "valid-1", label: "Envoyer pour validation", who: "Agence" },
      { id: "valid-2", label: "Intégrer les retours", who: "Créateur" },
    ],
  },
  {
    title: "Publication",
    steps: [
      { id: "pub-1", label: "Programmer la publication", who: "Agence" },
      { id: "pub-2", label: "Publier", who: "Créateur" },
      { id: "pub-3", label: "Story / repost", who: "Créateur" },
    ],
  },
  {
    title: "Facturation",
    steps: [
      { id: "fact-1", label: "Émettre la facture", who: "Agence" },
      { id: "fact-2", label: "Encaisser", who: "Agence" },
      { id: "fact-3", label: "Reverser au créateur", who: "Agence" },
    ],
  },
];

const TOTAL_STEPS = PHASES.reduce((n, p) => n + p.steps.length, 0);

/** Nombre d'étapes cochées (à la main ou par la collab), bornées au template. */
function doneCountOf(ck: ShownChecklist): number {
  return PHASES.reduce((n, p) => n + p.steps.filter((st) => isChecked(ck, st.id)).length, 0);
}
/** Sous le nom : l'étape de la collab reliée, puis l'avancement. */
const subLine = (ck: ShownChecklist, dc: number) =>
  `${ck.collab ? `${stepDef(ck.collab.step).short} · ` : ""}${dc} / ${TOTAL_STEPS} étapes`;

const DEFAULT_CHECKLISTS: Checklist[] = [
  { id: "default", name: "Collaboration type", done: {} },
];

/** Barre d'avancement : grise pendant le travail, verte seulement une fois finie (vert = validé). */
const barTone = (pct: number) => (pct >= 100 ? "bg-pill-ok" : "bg-[var(--progres)]");

type ChecklistView = "cards" | "list" | "table";

export function Checklist() {
  const { data, loading } = useAppState<Checklist[]>(
    (s: AppState) => (s["checklists"] as Checklist[]) ?? DEFAULT_CHECKLISTS
  );
  const [lists, setLists] = useState<Checklist[]>(DEFAULT_CHECKLISTS);
  const telephone = useIsPhone();
  const [view, setView] = useStickyState<ChecklistView>("checklist:vue", ["cards", "list", "table"], "cards");
  // Les checklists finies (100 %) : repliées en bas, pour ne voir que celles en cours.
  const [doneOpen, setDoneOpen] = useStickyState<"0" | "1">("checklist:terminees", ["0", "1"], "0");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [pendingDel, setPendingDel] = useState<null | { message: string; run: () => void }>(null);
  // Collabs : chacune a sa checklist (créée d'office), cochée selon son étape.
  const [collabs, setCollabs] = useState<CollabLite[]>([]);
  const live = useLiveKey();
  useEffect(() => {
    let alive = true;
    void supabase
      .from("collabs")
      .select("id, brand, creator, step, status")
      .order("sort_order")
      .then(({ data: rows, error }) => {
        if (alive && !error && rows) setCollabs(rows as CollabLite[]);
      });
    return () => {
      alive = false;
    };
  }, [live]);

  const all = mergeChecklists(lists, collabs);
  const isDone = (ck: (typeof all)[number]) => TOTAL_STEPS > 0 && doneCountOf(ck) >= TOTAL_STEPS;
  const shown = all.filter((ck) => !isDone(ck));
  const finished = all.filter(isDone);

  // Synchronise l'état local dès que le blob est chargé.
  useEffect(() => {
    if (data) setLists(data);
  }, [data]);

  // Écritures appliquées sur l'état FRAIS du blob, et réappliquées si l'autre compte agence
  // a écrit entre-temps (updateAppStateKey) : sa checklist ou sa coche n'est pas effacée.
  // Sérialisées : deux clics rapides ne lisent pas le même état.
  const chainRef = useRef<Promise<unknown>>(Promise.resolve());
  const persistFresh = (mutate: (fresh: Checklist[]) => Checklist[]): Promise<boolean> => {
    const run = chainRef.current.then(async () => {
      const r = await updateAppStateKey<Checklist[]>("checklists", (cur) => mutate((cur as Checklist[] | undefined) ?? DEFAULT_CHECKLISTS));
      if (r.etat === "ok") {
        setLists(r.valeur);
        return true;
      }
      if (r.etat === "erreur") toast("Erreur, réessaie");
      // Retour à l'état de la base (une coche optimiste est annulée).
      try {
        invalidateAppState();
        setLists(((await getAppState())["checklists"] as Checklist[]) ?? DEFAULT_CHECKLISTS);
      } catch {
        /* hors ligne : l'écran se recale au prochain rafraîchissement */
      }
      return false;
    });
    chainRef.current = run.catch(() => {});
    return run;
  };

  const addChecklist = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast("Donne un nom à la checklist");
      return;
    }
    const ck: Checklist = { id: "ck" + Date.now(), name: trimmed, done: {} };
    const ok = await persistFresh((fresh) => [...fresh, ck]);
    if (!ok) return; // formulaire conservé
    setName("");
    setFormOpen(false);
    toast("Checklist créée");
  };

  const removeChecklist = async (id: string) => {
    // `persistFresh` prévient déjà en cas d'échec : ne pas annoncer une suppression
    // qui n'a pas été enregistrée.
    const ok = await persistFresh((fresh) => fresh.filter((c) => c.id !== id));
    if (!ok) return;
    if (selectedId === id) setSelectedId(null);
    toast("Checklist supprimée");
  };

  const askRemove = (ck: Checklist) =>
    setPendingDel({
      message: `Supprimer la checklist « ${ck.name} » ? Cette action est irréversible.`,
      run: () => removeChecklist(ck.id),
    });

  const startEdit = (ck: Checklist) => {
    setEditingId(ck.id);
    setEditName(ck.name);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditName("");
  };

  // Garde anti double envoi (Entrée puis blur déclenchent tous deux saveEdit).
  const savingEditRef = useRef(false);
  const saveEdit = async (id: string, fromBlur = false) => {
    if (savingEditRef.current) return;
    const trimmed = editName.trim();
    if (!trimmed) {
      if (fromBlur) cancelEdit();
      else toast("Le titre ne peut pas être vide");
      return;
    }
    savingEditRef.current = true;
    const ok = await persistFresh((fresh) => fresh.map((c) => (c.id === id ? { ...c, name: trimmed } : c)));
    savingEditRef.current = false;
    if (!ok) return;
    cancelEdit();
    toast("Titre modifié");
  };

  const toggleStep = async (id: string) => {
    const ckId = selectedId;
    const cur = all.find((c) => c.id === ckId);
    if (!cur) return;
    // Reliée à une collab : c'est l'étape de la collab qui coche (une seule source d'avancement).
    if (cur.collab) return toast("Cette checklist suit l'étape de la collab : fais avancer la collab");
    // Valeur CIBLE (pas une inversion) : appliquée telle quelle sur l'état frais.
    const target = !cur.done[id];
    // Checklist créée d'office (pas encore enregistrée) ou reliée par son nom : on l'enregistre
    // avec sa collab au premier changement.
    const apply = (arr: Checklist[]) =>
      (arr.some((c) => c.id === ckId) ? arr : [...arr, toSaved({ ...cur, done: {} })]).map((c) => {
        if (c.id !== ckId) return c;
        const done = { ...c.done };
        if (target) done[id] = true;
        else delete done[id];
        return { ...c, done, ...(cur.collab ? { collabId: cur.collab.id } : {}) };
      });
    setLists(apply(lists)); // optimiste
    await persistFresh(apply);
  };

  const resetSelected = async () => {
    const ckId = selectedId;
    const ok = await persistFresh((fresh) => fresh.map((c) => (c.id === ckId ? { ...c, done: {} } : c)));
    if (ok) toast("Checklist réinitialisée");
  };

  if (loading) {
    return (
      <LoadingRows label="Chargement" />
    );
  }

  const selected = all.find((c) => c.id === selectedId) ?? null;

  /* La boîte de confirmation est rendue dans les DEUX vues : la vue liste sortait en
     `return` avant de l'atteindre, donc le bouton supprimer armait `pendingDel` sans
     que rien ne l'affiche — la suppression n'était jamais confirmée, donc jamais faite. */
  const confirmDialog = pendingDel && (
    <ConfirmDialog
      title="Supprimer la checklist"
      message={pendingDel.message}
      confirmLabel="Supprimer"
      danger
      onCancel={() => setPendingDel(null)}
      onConfirm={() => {
        pendingDel.run();
        setPendingDel(null);
      }}
    />
  );

  /* ─────────────────────────── VUE LISTE ─────────────────────────── */
  if (!selected) {
    return (
      <div>
        <PageHeaderRow>
          <div className="text-sm text-muted-foreground iphone:hidden">
            {shown.length} en cours
          </div>
          <div className="flex items-center gap-2">
            {all.length > 0 && !telephone && (
              <Tabs
                label="Affichage des checklists"
                items={[
                  { value: "cards", label: "Cartes", icon: <LayoutGrid className="h-4 w-4" />, hideLabel: "mobile" },
                  { value: "list", label: "Liste", icon: <List className="h-4 w-4" />, hideLabel: "mobile" },
                  { value: "table", label: "Tableau", icon: <Table2 className="h-4 w-4" />, hideLabel: "mobile" },
                ]}
                value={view}
                onValueChange={(v) => setView(v as ChecklistView)}
              />
            )}
            <AddButton label="Nouvelle checklist" onClick={() => setFormOpen(true)} />
          </div>
        </PageHeaderRow>

        <InlineForm
          open={formOpen}
          title="Nouvelle checklist"
          submitLabel="Créer"
          onClose={() => {
            setFormOpen(false);
            setName("");
          }}
          onSubmit={addChecklist}
        >
          <TextField
            label="Nom"
            value={name}
            onChange={setName}
            placeholder="Nom de la checklist"
          />
        </InlineForm>

        {shown.length === 0 ? (
          <EmptyState icon={ListChecks} title={finished.length ? "Aucune en cours" : "Aucune checklist"} />
        ) : telephone ? (
          <GroupeChiffres retrait="68px">
            {shown.map((ck) => {
              const dc = doneCountOf(ck);
              const pct = TOTAL_STEPS ? Math.round((dc / TOTAL_STEPS) * 100) : 0;
              return (
                <SwipeRow key={ck.id} actions={ck.collab ? [] : [{ key: "delete", label: "Supprimer", icon: Trash2, tone: "red", onClick: () => askRemove(ck) }]}>
                  <LigneChiffre
                    avant={<LogoMarque marque={ck.collab?.brand ?? ck.name} className="h-10 w-10 shrink-0 rounded-[12px]" />}
                    titre={ck.name}
                    detail={ck.collab ? stepDef(ck.collab.step).short : `${TOTAL_STEPS} étapes`}
                    sous={`${dc} / ${TOTAL_STEPS}`}
                    part={pct}
                    onClick={() => glisser("avant", () => setSelectedId(ck.id))}
                  />
                </SwipeRow>
              );
            })}
          </GroupeChiffres>
        ) : view === "cards" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {shown.map((ck) => {
              const dc = doneCountOf(ck);
              const pct = TOTAL_STEPS ? Math.round((dc / TOTAL_STEPS) * 100) : 0;
              return (
                <div
                  key={ck.id}
                  className="group flex flex-col gap-3 rounded-[24px] bg-surface p-5 transition-colors hover:bg-rowhover"
                >
                  <div className="flex items-start justify-between gap-3 max-md:-my-2.5 max-md:items-center">
                    <button
                      type="button"
                      onClick={() => glisser("avant", () => setSelectedId(ck.id))}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-sm font-semibold text-foreground">
                        {ck.name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-faint tabular-nums">
                        {subLine(ck, dc)}
                      </div>
                    </button>
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-light tabular-nums text-foreground">
                        {pct}%
                      </span>
                      {!ck.collab && <DeleteButton onClick={() => askRemove(ck)} />}
                    </div>
                  </div>
                  <button type="button" onClick={() => glisser("avant", () => setSelectedId(ck.id))} aria-label={`Ouvrir ${ck.name}`} className="-my-2 py-2">
                    <Progress value={pct} className="h-2 bg-field" indicatorClassName={barTone(pct)} />
                  </button>
                </div>
              );
            })}
          </div>
        ) : view === "list" ? (
          <div className="overflow-hidden rounded-[24px] bg-surface">
            {shown.map((ck) => {
              const dc = doneCountOf(ck);
              const pct = TOTAL_STEPS ? Math.round((dc / TOTAL_STEPS) * 100) : 0;
              return (
                <div
                  key={ck.id}
                  className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0 hover:bg-rowhover"
                >
                  <button type="button" onClick={() => glisser("avant", () => setSelectedId(ck.id))} className="min-w-0 flex-1 text-left">
                    <div className="truncate text-[13px] font-semibold text-foreground">{ck.name}</div>
                    <div className="mt-0.5 text-[11px] text-faint tabular-nums">{subLine(ck, dc)}</div>
                  </button>
                  <div className="hidden w-40 shrink-0 sm:block">
                    <Progress value={pct} className="h-1.5 bg-field" indicatorClassName={barTone(pct)} />
                  </div>
                  <span className="w-12 shrink-0 text-right text-sm font-medium tabular-nums text-foreground">{pct}%</span>
                  {!ck.collab && <DeleteButton onClick={() => askRemove(ck)} />}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-[24px] bg-surface">
            <table className="w-full min-w-[480px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border text-[12px] font-medium text-muted-foreground">
                  <th className="px-4 py-3">Checklist</th>
                  <th className="px-4 py-3 text-right">Étapes</th>
                  <th className="px-4 py-3 text-right">Avancement</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((ck) => {
                  const dc = doneCountOf(ck);
                  const pct = TOTAL_STEPS ? Math.round((dc / TOTAL_STEPS) * 100) : 0;
                  return (
                    <tr key={ck.id} className="border-b border-border last:border-b-0 hover:bg-rowhover">
                      <td className="px-4 py-3">
                        <button type="button" onClick={() => glisser("avant", () => setSelectedId(ck.id))} className="text-left text-[13px] font-semibold text-foreground hover:text-primary">
                          {ck.name}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right text-[12px] tabular-nums text-muted-foreground">{ck.collab ? `${stepDef(ck.collab.step).short} · ` : ""}{dc} / {TOTAL_STEPS}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <div className="hidden w-24 sm:block"><Progress value={pct} className="h-1.5 bg-field" indicatorClassName={barTone(pct)} /></div>
                          <span className="w-10 text-right text-[13px] font-medium tabular-nums text-foreground">{pct}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end">{!ck.collab && <DeleteButton onClick={() => askRemove(ck)} />}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {finished.length > 0 && (
          <section className="mt-5">
            <button
              type="button"
              onClick={() => setDoneOpen(doneOpen === "1" ? "0" : "1")}
              aria-expanded={doneOpen === "1"}
              className="flex items-center gap-1.5 rounded-lg px-1 py-1 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
            >
              <ChevronRight className={cn("h-4 w-4 transition-transform duration-200", doneOpen === "1" && "rotate-90")} />
              Terminées ({finished.length})
            </button>
            {doneOpen === "1" && (
              <div className="mt-2 overflow-hidden rounded-[24px] bg-surface">
                {finished.map((ck) => (
                  <div key={ck.id} className="flex items-center gap-3 border-b border-border px-4 py-2.5 last:border-b-0 hover:bg-rowhover">
                    <Check className="h-4 w-4 shrink-0 text-[var(--st-ok)]" />
                    <button type="button" onClick={() => glisser("avant", () => setSelectedId(ck.id))} className="min-w-0 flex-1 truncate text-left text-[13px] text-foreground">{ck.name}</button>
                    {ck.collab && <span className="shrink-0 text-[11px] text-faint">{stepDef(ck.collab.step).short}</span>}
                    {!ck.collab && <DeleteButton onClick={() => askRemove(ck)} />}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        {confirmDialog}
      </div>
    );
  }

  /* ─────────────────────────── VUE DÉTAIL ─────────────────────────── */
  const doneCount = doneCountOf(selected);
  const pct = TOTAL_STEPS ? Math.round((doneCount / TOTAL_STEPS) * 100) : 0;

  // Téléphone : ce qui reste à faire est ouvert, le reste tient sur une ligne par étape.
  if (telephone && editingId !== selected.id) {
    const auto = !!selected.collab;
    const faites = (p: Phase) => p.steps.filter((st) => isChecked(selected, st.id)).length;
    return (
      <div className="flex flex-col gap-5">
        <RetourFiche label="Toutes les checklists" onClick={() => setSelectedId(null)}><button type="button" onClick={() => setSelectedId(null)} className="-ml-1 flex min-h-11 items-center gap-0.5 self-start pr-3 text-[15px] font-medium text-primary"><ChevronLeft className="h-5 w-5" /> Checklist</button></RetourFiche>
        <div className="flex items-center gap-3.5">
          <LogoMarque marque={selected.collab?.brand ?? selected.name} className="h-14 w-14 shrink-0 rounded-[16px] text-[19px]" />
          <div className="min-w-0 flex-1">
            <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-foreground [overflow-wrap:anywhere]">{selected.name}</h2>
            <p className="mt-0.5 text-[15px] tabular-nums text-muted-foreground">{doneCount === TOTAL_STEPS ? "Tout est fait" : `${doneCount} étapes faites sur ${TOTAL_STEPS}`}</p>
          </div>
          {!selected.virtual && <button type="button" onClick={() => startEdit(selected)} aria-label="Modifier le titre" className="grid h-11 w-11 shrink-0 place-items-center text-muted-foreground"><Pencil className="h-5 w-5" /></button>}
        </div>
        <Accordeon
          ouvrir={PHASES.find((p) => faites(p) < p.steps.length)?.title ?? null}
          lignes={PHASES.map((p) => ({
            cle: p.title,
            titre: p.title,
            droite: faites(p) === p.steps.length ? <StatusPill tone="ok" size="xs">Fait</StatusPill> : `${faites(p)} sur ${p.steps.length}`,
            contenu: (
              <ul className="-mt-1 flex flex-col">
                {p.steps.map((st) => {
                  const fait = isChecked(selected, st.id);
                  return (
                    <li key={st.id}>
                      <button type="button" disabled={auto} aria-pressed={fait} onClick={() => toggleStep(st.id)} className="flex min-h-[44px] w-full items-center gap-3 text-left">
                        <span aria-hidden className={cn("grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border-[1.5px] transition-colors", fait ? "coche border-primary bg-primary text-primary-foreground" : "border-faint text-transparent")}><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>
                        <span className={cn("min-w-0 flex-1 text-[15px]", fait ? "text-muted-foreground" : "text-foreground")}>{st.label}</span>
                        {st.who === "Créateur" && <span className="shrink-0 text-[13px] text-muted-foreground">Créateur</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ),
          }))}
        />
        {auto && <p className="px-1 text-[13px] text-muted-foreground">Les cases suivent l'étape de la collab.</p>}
        {!auto && doneCount > 0 && <button type="button" onClick={resetSelected} className="h-11 self-center rounded-full bg-field px-5 text-[15px] font-medium text-foreground">Tout décocher</button>}
        {confirmDialog}
      </div>
    );
  }

  return (
    <div>
      <RetourFiche label="Toutes les checklists" onClick={() => setSelectedId(null)}><button
        type="button"
        onClick={() => setSelectedId(null)}
        className="mb-4 inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="h-3.5 w-3.5" /> Toutes les checklists
      </button></RetourFiche>

      {/* Barre d'avancement globale */}
      <div className="mb-5 rounded-[24px] bg-surface p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            {editingId === selected.id ? (
              <input
                autoFocus
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveEdit(selected.id);
                  if (e.key === "Escape") cancelEdit();
                }}
                onBlur={() => saveEdit(selected.id, true)}
                className="w-full rounded-md border border-border bg-panel px-2 py-1 text-sm font-semibold text-foreground outline-none focus:border-primary"
              />
            ) : (
              <div className="flex items-center gap-1.5">
                <div className="truncate text-sm font-semibold text-foreground">
                  {selected.name}
                </div>
                {!selected.virtual && <button
                  type="button"
                  onClick={() => startEdit(selected)}
                  className="shrink-0 rounded-md p-1 text-faint transition-colors hover:bg-rowhover hover:text-foreground"
                  aria-label="Modifier le titre"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>}
              </div>
            )}
            <div className="mt-0.5 text-[11px] text-faint">
              {selected.collab ? `Collab : ${stepDef(selected.collab.step).label} · ` : ""}
              {doneCount} / {TOTAL_STEPS} étapes faites
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-3xl font-semibold tracking-tight tabular-nums text-foreground">
              {pct}%
            </div>
            {Object.keys(selected.done).length > 0 && (
              <button
                type="button"
                onClick={resetSelected}
                className="rounded-full border border-border px-3 py-2 text-[10px] font-semibold text-muted-foreground transition-colors hover:bg-rowhover"
              >
                Réinitialiser
              </button>
            )}
          </div>
        </div>
        <Progress value={pct} className="h-2.5 bg-field" indicatorClassName={barTone(pct)} />
      </div>

      {/* Phases */}
      <div className="space-y-4">
        {PHASES.map((phase) => {
          const phaseDone = phase.steps.filter((st) => isChecked(selected, st.id)).length;
          return (
            <div
              key={phase.title}
              className="rounded-[24px] bg-surface p-5"
            >
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="text-sm font-semibold text-foreground">
                  {phase.title}
                </div>
                <span className="text-[10px] font-semibold text-faint tabular-nums">
                  {phaseDone} / {phase.steps.length}
                </span>
              </div>

              <ul className="space-y-1">
                {phase.steps.map((step) => {
                  const auto = !!selected.collab;
                  const checked = isChecked(selected, step.id);
                  return (
                    <li key={step.id}>
                      <button
                        type="button"
                        onClick={() => toggleStep(step.id)}
                        disabled={auto}
                        title={auto ? "Suit l'étape de la collab" : undefined}
                        className="group flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-rowhover disabled:cursor-default disabled:hover:bg-transparent"
                      >
                        {/* Case animée */}
                        <span
                          className={cn(
                            "flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md border-[1.5px] transition-all duration-200",
                            checked
                              ? "coche scale-100 border-primary bg-primary text-primary-foreground"
                              : "border-faint text-transparent group-hover:border-primary"
                          )}
                        >
                          <Check
                            className={cn(
                              "h-3 w-3 transition-transform duration-200",
                              checked ? "scale-100" : "scale-0"
                            )}
                            strokeWidth={3}
                          />
                        </span>

                        {/* Libellé */}
                        <span
                          className={cn(
                            "min-w-0 flex-1 truncate text-[13px] font-medium transition-colors",
                            checked ? "text-faint line-through iphone:no-underline" : "text-foreground"
                          )}
                        >
                          {step.label}
                        </span>

                        {/* Côté responsable */}
                        <span
                          className={cn(
                            "hidden shrink-0 rounded-full px-2.5 py-1 text-[10px] font-mediumr sm:inline",
                            step.who === "Créateur"
                              ? "bg-indigo/10 text-indigo"
                              : "bg-signalsoft text-signaltext"
                          )}
                        >
                          {step.who}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      {confirmDialog}
    </div>
  );
}
