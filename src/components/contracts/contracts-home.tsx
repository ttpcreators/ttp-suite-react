import { EtatEnvoi } from "@/components/etat-envoi";
import { EmptyState } from "@/components/ui/empty-state";
import { FeuilleA4 } from "@/components/ui/feuille-a4";
import { useStickyState } from "@/lib/useStickyState";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Eye, FileDown, FileSignature, FileText, Hash, ListFilter, PenLine, Search, Send, Trash2, Upload, UserRound, X } from "@/components/icons";
import { cn, titleCase } from "@/lib/utils";
import { fmtAgoSince, fmtDay } from "@/lib/dates";
import { ETAPES, ETAPE_META, type EtapeContrat } from "@/lib/contratCircuit";
import { cleContrat, htmlDuContrat, type CircuitContrats, type Dossier } from "@/components/contracts/contract-circuit";
import { montrerInfos } from "@/components/contracts/contract-ui";
import { listAppStateKey, useAppState, type AppState } from "@/lib/appState";
import { CONTRACT_DRAFTS_KEY, lireBrouillons, type ContractDraft } from "../../../supabase/functions/_shared/contractDraft.ts";
import { useCreators } from "@/lib/useCreators";
import { printHtml } from "@/lib/printPdf";
import { toast } from "@/components/ui/toast";
import { AddMenuButton, Field, Picker } from "@/components/ui/form";
import { FilterPanel } from "@/components/ui/filter-panel";
import { ActionMenu } from "@/components/ui/action-menu";
import { actionDrive } from "@/components/voir-drive";
import { useDrive } from "@/lib/driveDb";
import { pdfDuContrat } from "../../../supabase/functions/_shared/copieFichiers.ts";
import { PageHeaderRow } from "@/components/ui/page-header";
import { ACoteDesOnglets } from "@/components/ui/folder-tabs";
import { useIsPhone } from "@/lib/iosUi";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { StatusPill } from "@/components/ui/status-pill";
import { MotionTabs, MotionTabsList, MotionTabsTrigger } from "@/components/ui/motion-tabs";
import { IosActionSheet, Overlay, useIosPhone } from "@/components/mobile/ios-sheet";
import { TitreChamp } from "@/components/ui/titre-champ";
import {
  CT_TYPES,
  TYPE_META,
  buildRows,
  countByStatus,
  filterRows,
  fmtDate,
  rowName,
  sortRows,
  type ContractRow,
  type CtType,
  type SortKey,
  type StatusTab,
} from "@/lib/contractRegistry";
import { deleteContractRow } from "@/lib/contractRegistryDb";

/** Titre d'un brouillon : « Nova × Léa », ou « Représentation · Léa ». */
const draftTitle = (d: ContractDraft) => (d.ctType === "repr" ? `Représentation · ${titleCase(d.ctName)}` : `${d.brand} × ${titleCase(d.ctName)}`);

/*
 * Page d'arrivée « Contrats » : tous les contrats enregistrés (Marque × Créateur, UGC,
 * Représentation), où en est chacun, et le bouton de ce qu'il reste à faire : Signer, Envoyer,
 * Relancer (circuit : contract-circuit.tsx). Les générateurs s'ouvrent via « Nouveau contrat »
 * et « Modifier » (callbacks de la page Contrats).
 */

type Raw = Record<string, unknown>;
type Hist = { brand: unknown; repr: unknown };

const outlineBtn =
  "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover";
const primaryBtn =
  "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90";

/** Colonnes de la liste, communes à l'en-tête et aux lignes : tout tombe au même endroit. */
const LINE_COLS =
  "grid grid-cols-1 gap-3 iphone:gap-1.5 md:grid-cols-[minmax(0,2.2fr)_88px_minmax(0,1fr)_minmax(0,1.4fr)_140px] md:items-center md:gap-4";

/** « léa martin » → « Léa Martin » (les noms sont parfois saisis en minuscules ou en capitales). */
function nameCase(v: string): string {
  return v.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

const TAB_LABEL: Record<StatusTab, string> = { all: "Tous", signed: "Signés", pending: "En cours", changes: "Modifs demandées" };
const SORT_OPTS: { value: SortKey; label: string }[] = [
  { value: "recent", label: "Plus récents" },
  { value: "name", label: "Nom A→Z" },
];

export function ContractsHome({
  active = true,
  circuit,
  onNew,
  onEdit,
  onOpenDraft,
  resume,
  onCount,
}: {
  /** Page affichée (sinon gardée montée et masquée : recherche, onglet et filtres restent). */
  active?: boolean;
  /** Signer, envoyer, relancer, classer : monté par la page Contrats. */
  circuit: CircuitContrats;
  onNew: (type: CtType) => void;
  onEdit: (row: ContractRow, raw: Raw) => void;
  /** « Ouvrir » sur un brouillon préparé par Claude (Alfred) : le générateur se charge avec. */
  onOpenDraft?: (d: ContractDraft) => void;
  /** Un générateur a été ouvert pendant la session : on peut y revenir sans perdre la saisie. */
  resume?: { label: string; onClick: () => void } | null;
  /** Nombre de contrats enregistrés (compteur de l'onglet « Tous » de la page Contrats). */
  onCount?: (n: number) => void;
}) {
  const drive = useDrive();
  const creators = useCreators();
  const { data, loading } = useAppState<Hist>((s: AppState) => ({ brand: s["brandContractHistory"], repr: s["contractHistory"] }));
  // Brouillons préparés par Claude (outil `preparer_contrat` du connecteur), à relire avant de générer.
  const { data: draftsRaw } = useAppState<unknown>((s: AppState) => s[CONTRACT_DRAFTS_KEY]);
  const [draftsGone, setDraftsGone] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    setDraftsGone(new Set());
  }, [draftsRaw]);
  const drafts = useMemo(() => lireBrouillons(draftsRaw).filter((d) => !draftsGone.has(d.id)), [draftsRaw, draftsGone]);
  const removeDraft = async (d: ContractDraft) => {
    if (!(await listAppStateKey(CONTRACT_DRAFTS_KEY, [], [d.id]))) return toast("Erreur, réessaie");
    setDraftsGone((s) => new Set(s).add(d.id));
    toast("Brouillon supprimé");
  };
  // Écritures réussies appliquées tout de suite ; le blob live redevient la source dès qu'il change.
  const { locales, oublier, completer } = circuit;
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    oublier();
    setRemoved(new Set());
  }, [data, oublier]);

  const { rows, bruts } = useMemo(() => {
    const m = new Map<string, Raw>();
    const lire = (key: string, list: unknown) =>
      (Array.isArray(list) ? list : []).map((e) => {
        if (!e || typeof e !== "object" || typeof (e as Raw).id !== "string") return e;
        const cle = `${key}:${(e as Raw).id}`;
        const brut = { ...(e as Raw), ...locales[cle] };
        m.set(cle, brut);
        return brut;
      });
    return { rows: buildRows(lire("brandContractHistory", data?.brand), lire("contractHistory", data?.repr)).filter((r) => !removed.has(cleContrat(r))), bruts: m };
  }, [data, removed, locales]);
  const dossier = (r: ContractRow): Dossier => ({ r, raw: bruts.get(cleContrat(r)) ?? {} });
  // Une représentation que le créateur vient de signer dans son espace passe « Signé ».
  useEffect(() => {
    if (active) completer(rows.map(dossier));
  });
  useEffect(() => {
    onCount?.(rows.length);
  }, [onCount, rows.length]);

  const [tab, setTab] = useStickyState<StatusTab>("contrats:statut", ["all", "signed", "pending", "changes"], "all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("recent");
  const [fCreator, setFCreator] = useState("");
  const [fType, setFType] = useState<"" | CtType>("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [preview, setPreview] = useState<{ d: Dossier; title: string; html: string } | null>(null);

  const counts = countByStatus(rows);
  const visible = sortRows(filterRows(rows, { tab, q, creator: fCreator, type: fType }), sort);
  const photoOf = (name: string) => creators.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase())?.photo_url ?? null;
  const activeFilters = (fCreator ? 1 : 0) + (fType ? 1 : 0);
  const creatorOpts = useMemo(() => {
    const names: string[] = [];
    for (const r of rows) {
      if (r.type === "apporteur") continue; // pas un créateur
      const n = r.creator ?? r.creatorLabel;
      if (n && !names.some((x) => x.toLowerCase() === n.toLowerCase())) names.push(n);
    }
    return names.sort((a, b) => a.localeCompare(b, "fr"));
  }, [rows]);

  /** Le PDF signé s'il existe, sinon l'aperçu du contrat. */
  const view = (d: Dossier) => {
    if (circuit.pdfSigne(d)) return circuit.ouvrir(d);
    const html = htmlDuContrat(d);
    if (html) setPreview({ d, title: rowName(d.r), html });
    else toast("Contrat introuvable, actualise la page");
  };
  const remove = async (r: ContractRow) => {
    const res = await deleteContractRow(r);
    if (res === "error") return toast("Erreur, réessaie");
    setRemoved((s) => new Set(s).add(cleContrat(r)));
    toast(res === "partial" ? "Contrat retiré, mais toujours visible dans Documents. Supprime-le là-bas" : "Contrat supprimé");
  };

  const pending = counts.pending;
  const telephone = useIsPhone();
  const optionsCreateur = (tous: string) => [{ value: "", label: tous }, ...creatorOpts.map((n) => ({ value: n, label: rows.find((r) => (r.creator ?? r.creatorLabel) === n)?.creatorLabel ?? n, img: photoOf(n) }))];

  const recherche = (
    <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-surface px-3.5 iphone:h-11 transition-shadow focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15 sm:w-64 sm:flex-none">
      <Search className="h-4 w-4 shrink-0 text-faint" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher…" aria-label="Rechercher un contrat (marque, créateur, référence)" className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-faint" />
      {q && (
        <button type="button" onClick={() => setQ("")} aria-label="Effacer la recherche" className="grid h-5 w-5 place-items-center rounded-full text-faint hover:text-foreground">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </label>
  );

  return (
    <>
      {telephone && <ACoteDesOnglets actif={active}>{recherche}</ACoteDesOnglets>}
      {active && (
        <PageHeaderRow>
          <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
            {!telephone && recherche}
            <AddMenuButton
              label="Nouveau contrat"
              items={CT_TYPES.map((t) => ({ key: t, label: TYPE_META[t].label, hint: TYPE_META[t].hint, icon: FileText, onClick: () => onNew(t) }))}
            />
          </div>
        </PageHeaderRow>
      )}

      {resume && (
        <button type="button" onClick={resume.onClick} className="mb-3 flex items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground transition-colors hover:text-foreground">
          <PenLine className="h-3.5 w-3.5" /> Reprendre le contrat en cours ({resume.label})
        </button>
      )}

      {/* Brouillons préparés par Claude : à ouvrir, vérifier, puis générer */}
      {drafts.length > 0 && (
        <section className="mb-5 rounded-[24px] bg-surface px-4 py-2 md:rounded-2xl md:border md:border-border sm:px-5" aria-label="Brouillons à relire">
          <h2 className="pt-1.5 text-[14px] font-titre text-foreground">Brouillons à relire</h2>
          <ul className="divide-y divide-border">
            {drafts.map((d) => (
              <li key={d.id} className="flex items-center gap-3 py-2.5">
                <CreatorAvatar name={d.ctName} photoUrl={photoOf(d.ctName)} className="h-8 w-8 shrink-0 rounded-full text-[10px]" />
                <div
                  className="min-w-0 flex-1 max-md:cursor-pointer"
                  // Téléphone : toute la ligne ouvre le brouillon (pas de gros bouton qui écrase le titre).
                  onClick={onOpenDraft ? () => window.matchMedia("(max-width: 767px)").matches && onOpenDraft(d) : undefined}
                >
                  <div className="text-[14px] font-titre text-foreground max-md:line-clamp-2 md:truncate">{draftTitle(d)}</div>
                  <div className="truncate text-[12px] text-muted-foreground">{[`Préparé par ${d.by}`, fmtDay(d.ts), d.form?.value].filter(Boolean).join(" · ")}</div>
                  {d.note && <p className="mt-0.5 line-clamp-2 text-[12.5px] text-muted-foreground">{d.note}</p>}
                </div>
                {onOpenDraft && (
                  <button type="button" onClick={() => onOpenDraft(d)} className={cn(primaryBtn, "max-md:hidden")}>
                    Ouvrir
                  </button>
                )}
                <button type="button" onClick={() => void removeDraft(d)} aria-label={`Supprimer le brouillon ${draftTitle(d)}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Onglets de statut (soulignés) */}
      <div className="relative max-md:hidden">
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-border" />
        <MotionTabs variant="underline" value={tab} onValueChange={(v) => setTab(v as StatusTab)}>
          <MotionTabsList aria-label="Statut des contrats">
            {(["all", "signed", "pending", "changes"] as StatusTab[]).map((t) => (
              <MotionTabsTrigger key={t} value={t} indicatorClassName="h-0.5">
                {TAB_LABEL[t]}
                {t === "pending" && pending > 0 && <span className="ml-1.5 text-[12px] tabular-nums text-muted-foreground">{pending}</span>}
              </MotionTabsTrigger>
            ))}
          </MotionTabsList>
        </MotionTabs>
      </div>

      {/* ── Tes contrats ── */}
      <section className="-mt-4 iphone:mt-0 md:mt-8">
        {/* Téléphone : tout est dans la feuille du bouton « Filtres », en haut à côté du titre. */}
        {telephone && active && (
          <FilterPanel
            activeCount={activeFilters + (tab !== "all" ? 1 : 0)}
            onClear={() => { setTab("all"); setFCreator(""); setFType(""); }}
            groups={[
              {
                id: "statut", label: "Statut", value: tab, onChange: (v) => setTab(v as StatusTab),
                options: (["all", "signed", "pending", "changes"] as StatusTab[]).map((t) => ({ value: t, label: TAB_LABEL[t], count: t === "all" ? undefined : counts[t] || undefined })),
              },
              { id: "type", label: "Type", value: fType, onChange: (v) => setFType(v as "" | CtType), options: [{ value: "", label: "Tous" }, ...CT_TYPES.map((t) => ({ value: t, label: TYPE_META[t].label }))] },
              { id: "tri", label: "Trier par", value: sort, onChange: (v) => setSort(v as SortKey), options: SORT_OPTS },
            ]}
            extra={
              <Field label="Créateur" forme="ligne">
                <Picker ariaLabel="Filtrer par créateur" value={fCreator} onChange={setFCreator} options={optionsCreateur("Tous")} />
              </Field>
            }
          />
        )}
        <div className="mb-3 flex flex-wrap items-center gap-2 max-md:hidden">
          <h2 className="text-[16px] font-titre text-foreground">Tes contrats</h2>
          <span className="text-[12.5px] tabular-nums text-muted-foreground">{visible.length}</span>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={() => setFilterOpen((o) => !o)} aria-expanded={filterOpen} className={cn(outlineBtn, "h-8 px-3", activeFilters > 0 && "border-foreground")}>
              <ListFilter className="h-3.5 w-3.5" /> Filtres
              {activeFilters > 0 && <span className="text-[12px] tabular-nums text-muted-foreground">{activeFilters}</span>}
            </button>
            <Picker size="sm" className="w-36 max-md:hidden" ariaLabel="Trier par" value={sort} onChange={(v) => setSort(v as SortKey)} options={SORT_OPTS} />
          </div>
        </div>
        {filterOpen && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-3 max-md:hidden">
            <Picker
              size="sm"
              className="w-full sm:w-56"
              ariaLabel="Filtrer par créateur"
              value={fCreator}
              onChange={setFCreator}
              options={optionsCreateur("Tous les créateurs")}
            />
            <Picker
              size="sm"
              className="w-full sm:w-56"
              ariaLabel="Filtrer par type"
              value={fType}
              onChange={(v) => setFType(v as "" | CtType)}
              options={[{ value: "", label: "Tous les types" }, ...CT_TYPES.map((t) => ({ value: t, label: TYPE_META[t].label }))]}
            />
            {activeFilters > 0 && (
              <button type="button" onClick={() => { setFCreator(""); setFType(""); }} className="px-2 text-[12.5px] font-medium text-muted-foreground hover:text-foreground">
                Tout effacer
              </button>
            )}
          </div>
        )}

        <div className="overflow-hidden rounded-[20px] border border-border bg-card">
          {loading && !data ? (
            <div className="px-5 py-10 text-center text-[13px] text-faint">Chargement des contrats…</div>
          ) : visible.length === 0 ? (
            <EmptyState bare icon={FileText} title={rows.length === 0 ? "Aucun contrat" : "Aucun résultat"} />
          ) : (
            <div role="table" aria-label="Tes contrats">
              <div role="row" className={cn(LINE_COLS, "border-b border-border px-5 py-2.5 text-[12px] text-muted-foreground max-md:hidden")}>
                <span role="columnheader">Contrat</span>
                <span role="columnheader">Créé le</span>
                <span role="columnheader">Créateur ou apporteur</span>
                <span role="columnheader">Statut</span>
                <span role="columnheader" className="sr-only">Actions</span>
              </div>
              <div className="divide-y divide-border">
            {visible.map((r) => {
              const d = dossier(r);
              return <ContractLine key={cleContrat(r)} d={d} circuit={circuit} lienDrive={drive.lien} onView={() => view(d)} onEdit={() => onEdit(r, d.raw)} onDelete={() => void remove(r)} />;
            })}
              </div>
            </div>
          )}
        </div>
      </section>

      {preview && (
        <Overlay className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-6" onClose={() => setPreview(null)} label={preview.title}>
          <div className="my-2 w-full max-w-3xl rounded-2xl border border-border bg-card shadow-lg" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <div className="truncate text-sm font-medium text-foreground">{preview.title}</div>
              <button type="button" onClick={() => setPreview(null)} aria-label="Fermer" className="grid h-8 w-8 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="px-5 py-4">
              <FeuilleA4 title={preview.title} html={preview.html} className="h-[70vh] rounded-lg border border-border" />
            </div>
            <div className="pied-fiche flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">
              <button type="button" className={cn(outlineBtn, "max-sm:hidden")} onClick={() => setPreview(null)}>Fermer</button>
              <button type="button" className={circuit.fondateur && preview.d.r.etape === "signer" ? outlineBtn : primaryBtn} onClick={() => printHtml(preview.html)}>
                <FileDown className="h-3.5 w-3.5" /> Enregistrer en PDF
              </button>
              {circuit.fondateur && preview.d.r.etape === "signer" && (
                <button type="button" className={primaryBtn} onClick={() => { setPreview(null); circuit.signer(preview.d, { completer: () => { onEdit(preview.d.r, preview.d.raw); montrerInfos(preview.d.r.type); } }); }}>
                  <FileSignature className="h-3.5 w-3.5" /> Signer
                </button>
              )}
            </div>
          </div>
        </Overlay>
      )}
    </>
  );
}

/** Une ligne « Tes contrats » : empilée sur téléphone, en colonnes dès md. */
function ContractLine({ d, circuit, lienDrive, onView, onEdit, onDelete }: { d: Dossier; circuit: CircuitContrats; lienDrive: ReturnType<typeof useDrive>["lien"]; onView: () => void; onEdit: () => void; onDelete: () => void }) {
  const row = d.r, etape = row.etape;
  // Le créateur a signé dans son espace : c'est cette version qu'on ouvre, qu'on signe et qu'on envoie.
  const recu = circuit.recu(d);
  const actions = {
    signer: { label: "Signer", icon: FileSignature, onClick: () => circuit.signer(d, { completer: () => { onEdit(); montrerInfos(row.type); } }) },
    envoyer: { label: "Envoyer", icon: Send, onClick: () => circuit.envoyer(d) },
    relancer: { label: "Relancer", icon: Send, onClick: () => circuit.relancer(d) },
    modifier: { label: "Modifier", icon: PenLine, onClick: onEdit },
    voir: { label: "Voir", icon: Eye, onClick: onView },
  };
  type Cle = keyof typeof actions;
  const principale: Cle = etape === "signer" ? (circuit.fondateur ? "signer" : "voir") : etape === "envoyer" ? "envoyer" : etape === "attente" ? "relancer" : etape === "modifs" ? "modifier" : "voir";
  const A = actions[principale];
  // Déjà signé par l'agence : « Signer » ne revient que si on le remet « À signer », ou s'il a changé.
  const menu: Cle[] = ["voir", ...(etape !== "signe" && etape !== "modifs" && !row.signeLe && circuit.fondateur ? (["signer"] as const) : []), "envoyer", ...(etape === "attente" || etape === "modifs" ? (["relancer"] as const) : []), "modifier"];
  const statut = <StatusButton value={etape} depuis={etape === "attente" ? row.relanceLe || row.envoyeLe : 0} onChange={(s) => circuit.changer(d, s)} />;
  const signePar = recu ? `Signé par ${titleCase(row.creatorLabel.split(" ")[0])}` : "";
  return (
    <div role="row" className={cn(LINE_COLS, "px-4 py-3 transition-colors hover:bg-rowhover/60 md:px-5")}>
      {/* Téléphone : le titre nomme déjà le créateur, la date suit la référence, et un appui ouvre le contrat. */}
      <div role="cell" className="min-w-0 max-md:cursor-pointer" onClick={() => window.matchMedia("(max-width: 767px)").matches && onView()}>
        <div className="truncate text-[14px] font-titre text-foreground">{rowName(row)}</div>
        <div className="mt-0.5 truncate text-[12px] tabular-nums text-muted-foreground">
          {/* Le plus utile d'abord : la fin de la ligne peut être coupée. */}
          <span className="max-md:hidden">{[signePar, row.ref, TYPE_META[row.type].label].filter(Boolean).join(" · ")}</span>
          <span className="md:hidden">{[signePar || (row.type === "repr" ? "" : row.ref), TYPE_META[row.type].label, fmtDate(row.ts)].filter(Boolean).join(" · ")}</span>
        </div>
        {/* La pastille dit déjà « Envoyé » : seule la confirmation s'ajoute. */}
        <EtatEnvoi envoi={circuit.envoiDe(d)} recuSeul className="mt-1" />
      </div>
      <div className="hidden md:contents">
        <Cell label="Créé le">
          <span className="text-[13px] tabular-nums text-foreground">{fmtDate(row.ts)}</span>
        </Cell>
        <Cell label={row.type === "apporteur" ? "Apporteur" : "Créateur"}>
          <span className="block truncate text-[13px] text-foreground">{nameCase(row.creatorLabel)}</span>
        </Cell>
        <Cell label="Statut">{statut}</Cell>
      </div>
      <div role="cell" className="flex items-center justify-end gap-1">
        <div className="min-w-0 flex-1 md:hidden">{statut}</div>
        {/* iPhone : un appui sur la ligne ouvre déjà le contrat, « Voir » ne se répète pas. */}
        <button type="button" onClick={A.onClick} className={cn(principale === "signer" || principale === "envoyer" ? primaryBtn : outlineBtn, principale === "voir" ? "iphone:hidden" : "iphone:h-9! iphone:min-h-9!")}>
          <A.icon className="h-3.5 w-3.5 max-md:hidden" /> {A.label}
        </button>
        <ActionMenu
          items={[
            ...menu.filter((k) => k !== principale).map((k) => ({ key: k, ...actions[k] })),
            ...(circuit.numeroCorrigeable(d) ? [{ key: "numero", label: "Changer le numéro", icon: Hash, onClick: () => circuit.changerNumero(d) }] : []),
            ...(etape !== "signe" || !row.docFinal ? [{ key: "ajouter", label: "Ajouter le signé", icon: Upload, onClick: () => circuit.ajouter(d) }] : []),
            ...(row.docSigne && row.creator && row.type !== "repr" && etape !== "signe" && !recu ? [{ key: "partager", label: `Partager avec ${titleCase(row.creatorLabel.split(" ")[0])}`, icon: UserRound, onClick: () => circuit.partager(d) }] : []),
            { key: "pdf", label: "Enregistrer en PDF", icon: FileDown, onClick: () => circuit.enregistrer(d) },
            ...actionDrive(lienDrive(row.docFinal, recu?.id, row.docSigne, pdfDuContrat(row.id))),
            {
              key: "del",
              label: "Supprimer",
              icon: Trash2,
              danger: true,
              onClick: onDelete,
              confirm: {
                title: "Supprimer définitivement",
                message: `Retirer « ${rowName(row)} » des contrats enregistrés ?${row.type === "repr" && row.creator ? " Il sera aussi retiré de l'espace du créateur." : row.docSigne || row.docFinal ? " Le PDF signé reste dans Documents." : ""} Cette action est irréversible.`,
                confirmLabel: "Supprimer définitivement",
              },
            },
          ]}
        />
      </div>
    </div>
  );
}

function Cell({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div role="cell" className={cn("min-w-0", className)}>
      <div className="mb-0.5 text-[12px] text-muted-foreground md:hidden"><TitreChamp lecture>{label}</TitreChamp></div>
      {children}
    </div>
  );
}

/** Statut cliquable : la même pastille que les factures, petit menu pour le changer. */
function StatusButton({ value, depuis = 0, onChange }: { value: EtapeContrat; /** Envoyé depuis (heure) : « 3 j » à côté du statut. */ depuis?: number; onChange: (s: EtapeContrat) => void }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  // Téléphone : feuille d'actions iOS (lignes de 57 px), comme ActionMenu / StatusSelect.
  const ios = useIosPhone();
  const meta = ETAPE_META[value];
  const attente = depuis && Date.now() - depuis > 86_400_000 ? fmtAgoSince(depuis) : "";
  const W = 200;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const up = !!rect && vh - rect.bottom < 220;
  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!rect}
        title="Changer le statut"
        onClick={() => setRect(rect ? null : (btn.current?.getBoundingClientRect() ?? null))}
        aria-label={`Statut : ${[meta.label, attente].filter(Boolean).join(", ")}. Changer`}
        className="flex max-w-full items-center gap-1.5 rounded-full transition-opacity hover:opacity-80"
      >
        <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
        {attente && <span className="truncate text-[12px] tabular-nums text-muted-foreground">{attente}</span>}
      </button>
      {rect && ios && (
        <span className="contents" onClick={(e) => e.stopPropagation()}>
          <IosActionSheet
            title="Changer le statut"
            actions={ETAPES.map((s) => ({
              key: s,
              label: ETAPE_META[s].label,
              dot: ETAPE_META[s].dot,
              selected: s === value,
              onClick: () => {
                setRect(null);
                onChange(s);
              },
            }))}
            onCancel={() => setRect(null)}
          />
        </span>
      )}
      {rect &&
        !ios &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[70]" onClick={() => setRect(null)} />
            <div
              role="menu"
              className="fixed z-[71] rounded-xl border border-border bg-surface p-1 shadow-xl"
              style={{ ...(up ? { bottom: vh - rect.top + 6 } : { top: rect.bottom + 6 }), left: Math.min(Math.max(8, rect.left), vw - W - 8), width: W }}
            >
              {ETAPES.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setRect(null);
                    onChange(s);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-rowhover"
                >
                  <span className={cn("h-2 w-2 shrink-0 rounded-full", ETAPE_META[s].dot)} />
                  <span className="flex-1">{ETAPE_META[s].label}</span>
                  {s === value && <Check className="h-3.5 w-3.5 text-primary" />}
                </button>
              ))}
            </div>
          </>,
          document.body,
        )}
    </>
  );
}
