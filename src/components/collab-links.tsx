import { useEffect, useMemo, useState } from "react";
import { Link2, Mail, Plus } from "@/components/icons";
import { Field, SelectField, Picker } from "@/components/ui/form";
import { useDansFeuille } from "@/components/ui/feuille-contexte";
import { StatusPill } from "@/components/ui/status-pill";
import { HelpTip } from "@/components/ui/help-tip";
import { toast } from "@/components/ui/toast";
import { TitreChamp } from "@/components/ui/titre-champ";
import { cn } from "@/lib/utils";
import { fmtDayAny } from "@/lib/dates";
import { useLiveKey } from "@/lib/useLive";
import { useRestrictedViews } from "@/lib/restrictedViews";
import { formatEuro, parseAmount, saveAppStateKeyIf, useAppState } from "@/lib/appState";
import { collabChoices, collabLabel, linkGroups, type CollabLite, type LinkData, type LinkTable } from "@/lib/collabLinks";
import { collabIdReady, getCollabLink, loadCollabsLite, loadLinkData, openCollab, setCollabLink } from "@/lib/collabLinksDb";
import { requestIntent } from "@/lib/openIntent";
import { lienDuFil, nomBoite, type CollabMail } from "@/lib/collabMails";
import { loadCollabMails } from "@/lib/collabMailsDb";
import { LoadingRows } from "@/components/ui/loading";

/*
 * « La collab au centre » côté interface :
 *   • CollabField : champ « Collab » d'un formulaire (collabs du créateur choisi) ;
 *   • ObjectCollabLink : dans la fiche d'un objet existant, le lien vers sa collab ;
 *   • CollabLinkedPanel : dans la fiche collab, tout ce qui la concerne.
 * Avant le SQL 2026-10-23 : les champs et liens ne s'affichent pas, la fiche collab montre
 * seulement des suggestions (marque + créateur), sans bouton « Relier ».
 */

let collabsCache: CollabLite[] | null = null;

/** Collabs (id, marque, créateur, étape) rafraîchies comme le reste de l'app. */
export function useCollabsLite(): CollabLite[] {
  const [list, setList] = useState<CollabLite[]>(() => collabsCache ?? []);
  const live = useLiveKey();
  useEffect(() => {
    let alive = true;
    void loadCollabsLite().then((l) => {
      collabsCache = l;
      if (alive) setList(l);
    });
    return () => {
      alive = false;
    };
  }, [live]);
  return list;
}

/** La colonne `collab_id` existe (SQL lancé). `null` tant qu'on ne sait pas. */
export function useCollabLinkReady(): boolean | null {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void collabIdReady().then((r) => alive && setReady(r));
    return () => {
      alive = false;
    };
  }, []);
  return ready;
}

/**
 * Relie un objet tout juste créé à la collab choisie dans son formulaire. L'objet est déjà
 * enregistré : en cas d'échec, on le dit (sinon le lien se perd sans bruit).
 */
export async function linkNewToCollab(table: LinkTable, id: string, collabId: string): Promise<void> {
  if (!collabId) return;
  if ((await setCollabLink(table, id, collabId)) === "error") toast("Ajouté, mais pas relié à la collab : relie-le depuis sa fiche");
}

/** Champ « Collab » d'un formulaire. Rien avant le SQL. */
export function CollabField({ value, onChange, creator, className }: { value: string; onChange: (v: string) => void; creator?: string | null; className?: string }) {
  const ready = useCollabLinkReady();
  const collabs = useCollabsLite();
  const options = useMemo(() => {
    const list = collabChoices(collabs, creator);
    const cur = value && !list.some((c) => c.id === value) ? collabs.find((c) => c.id === value) : undefined;
    return [{ value: "", label: "Aucune" }, ...[...(cur ? [cur] : []), ...list].map((c) => ({ value: c.id, label: collabLabel(c) }))];
  }, [collabs, creator, value]);
  if (!ready) return null;
  return <SelectField label="Collab" value={value} onChange={onChange} options={options} className={className} />;
}

/** Bouton « Collab Marque × Créateur » qui ouvre la fiche de la collab. */
export function CollabChip({ collab, className }: { collab: CollabLite; className?: string }) {
  return (
    <button
      type="button"
      onClick={() => void openCollab(collab.id)}
      title="Ouvrir la collab"
      className={cn("inline-flex h-7 max-w-full items-center gap-1.5 rounded-full bg-field px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover", className)}
    >
      <Link2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <span className="truncate">Collab {collabLabel(collab)}</span>
    </button>
  );
}

/** Dans la fiche d'un objet : sa collab (lien retour) et le choix de la collab. Rien avant le SQL. */
export function ObjectCollabLink({ table, id, creator, className, withLabel, asRow }: {
  table: LinkTable; id: string; creator?: string | null; className?: string;
  /** Libellé « Collab » au-dessus (formulaire). */
  withLabel?: boolean;
  /** Ligne « Collab » d'une fiche (même mise en page que les autres lignes : dt / dd). */
  asRow?: boolean;
}) {
  const ready = useCollabLinkReady();
  const collabs = useCollabsLite();
  const feuille = useDansFeuille();
  const [collabId, setCollabId] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void getCollabLink(table, id).then((c) => alive && setCollabId(c));
    return () => {
      alive = false;
    };
  }, [table, id]);
  const current = collabId ? collabs.find((c) => c.id === collabId) : undefined;
  const options = useMemo(() => {
    const list = collabChoices(collabs, creator);
    return [{ value: "", label: "Aucune collab" }, ...[...(current && !list.includes(current) ? [current] : []), ...list].map((c) => ({ value: c.id, label: collabLabel(c) }))];
  }, [collabs, creator, current]);
  if (!ready) return null;
  const change = async (v: string) => {
    const prev = collabId;
    setCollabId(v || null);
    const r = await setCollabLink(table, id, v || null);
    if (r !== "ok") {
      setCollabId(prev);
      toast("Lien non enregistré, réessaie");
    }
  };
  // Ligne d'une fiche : la valeur et sa flèche ; reliée, la pastille dit déjà le nom, il ne reste que la flèche.
  if (asRow) {
    return (
      <div className={cn("flex min-h-11 items-center justify-between gap-3 px-3.5 py-2", className)}>
        <dt className="shrink-0 text-[13px] text-muted-foreground"><TitreChamp>Collab</TitreChamp></dt>
        <dd className="flex min-w-0 items-center justify-end gap-2 text-right text-[13px] text-foreground">
          {current && <CollabChip collab={current} />}
          <Picker ariaLabel="Relier à une collab" size="sm" valeur value={collabId ?? ""} onChange={(v) => void change(v)} options={options} className={current ? "shrink-0 [&_button>span]:hidden" : undefined} />
        </dd>
      </div>
    );
  }
  const body = (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-2", !withLabel && className)}>
      {current && <CollabChip collab={current} />}
      <Picker ariaLabel="Relier à une collab" size="sm" value={collabId ?? ""} onChange={(v) => void change(v)} options={options} className="min-w-[10rem]" />
    </div>
  );
  if (!withLabel) return body;
  if (feuille)
    return (
      <Field label="Collab" forme="ligne">
        <Picker ariaLabel="Relier à une collab" value={collabId ?? ""} onChange={(v) => void change(v)} options={options} />
      </Field>
    );
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="text-[12px] font-medium text-muted-foreground"><TitreChamp>Collab</TitreChamp></span>
      {body}
    </div>
  );
}

const SECTIONS: { table: LinkTable; label: string }[] = [
  { table: "briefs", label: "Brief" },
  { table: "todos", label: "Tâches" },
  { table: "events", label: "Rendez-vous" },
  { table: "invoices", label: "Factures" },
  { table: "gifting", label: "Gifting" },
];

/** Réglage d'équipe : une tâche est créée à chaque étape franchie (blob `collabAutoTasks`, activé par défaut). */
export function useCollabAutoTasks(): [boolean, (v: boolean) => Promise<void>] {
  // Valeur brute (null : jamais réglé, donc activé) : écrite seulement si la base a encore
  // celle affichée, sinon rechargée (une ligne prévient).
  const { data } = useAppState<unknown>((s) => s["collabAutoTasks"] ?? null);
  const [local, setLocal] = useState<boolean | null>(null);
  const on = local ?? (data !== false);
  const set = async (v: boolean) => {
    const before = local ?? data;
    setLocal(v);
    const r = await saveAppStateKeyIf("collabAutoTasks", v, before);
    if (r !== "ok") {
      setLocal(null);
      if (r === "erreur") toast("Réglage non enregistré, réessaie");
    }
  };
  return [on, set];
}

/** Fiche collab : brief, tâches, rendez-vous, factures et gifting reliés (et suggérés). */
export function CollabLinkedPanel({ collab, onCreateInvoice, onPrepareRecap }: { collab: CollabLite; onCreateInvoice?: () => void; onPrepareRecap?: () => void }) {
  const ready = useCollabLinkReady();
  const live = useLiveKey();
  const [data, setData] = useState<LinkData | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    void loadLinkData().then((d) => alive && setData(d));
    return () => {
      alive = false;
    };
  }, [live, tick, collab.id]);
  const groups = useMemo(() => (data ? linkGroups(collab, data, (v) => fmtDayAny(v)) : null), [data, collab]);
  // Les fils de mail reliés à la collab (par Alfred ou l'équipe) : vide tant que le SQL n'est pas lancé.
  const [mails, setMails] = useState<CollabMail[]>([]);
  useEffect(() => {
    let alive = true;
    void loadCollabMails(collab.id).then((m) => alive && setMails(m));
    return () => {
      alive = false;
    };
  }, [live, collab.id]);
  const [autoTasks, setAutoTasks] = useCollabAutoTasks();

  const link = async (table: LinkTable, id: string) => {
    const r = await setCollabLink(table, id, collab.id);
    if (r === "ok") {
      toast("Relié ✓");
      setTick((t) => t + 1);
    } else toast(r === "missing" ? "Pas encore disponible" : "Erreur, réessaie");
  };

  // Membre (Facturation réservée aux fondateurs) : ni bouton facture (il mènerait à « Accès
  // réservé ») ni montants des factures reliées.
  const money = !useRestrictedViews().includes("facturation");
  const showInvoice = money && !!onCreateInvoice && collab.step >= 7;
  // Bilan pour la marque : proposé à l'étape 10, bouton principal à l'étape 11 « Bilan ».
  const showRecap = !!onPrepareRecap && collab.step >= 10;
  // Pas encore de brief relié (ni suggéré) : « Créer le brief » ouvre le formulaire des Briefs
  // déjà rempli (marque, créateur) et relié à cette collab.
  const briefs = groups?.briefs;
  const showBrief = ready && !!groups && !!briefs && briefs.linked.length + briefs.suggested.length === 0;
  const createBrief = () => {
    requestIntent("brief:new", JSON.stringify({ collabId: collab.id, brand: collab.brand, creator: collab.creator ?? "" }));
    window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "briefs" }));
  };
  return (
    <div className="rounded-[20px] bg-surface p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[17px] font-semibold text-foreground">
          Liés à la collab
          <HelpTip title="Liés à la collab">
            <p>Tout ce qui concerne cette collab, au même endroit.</p>
            <p>« Suggéré » : même marque et même créateur, pas encore relié.</p>
          </HelpTip>
        </h3>
        <div className="flex flex-wrap items-center justify-end gap-2">
        {showRecap && (
          <button
            type="button"
            onClick={onPrepareRecap}
            title="Le bilan pour la marque, déjà rempli"
            className={cn(
              "flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors",
              collab.step >= 11 ? "bg-primary text-primary-foreground hover:opacity-90" : "bg-field text-foreground hover:bg-rowhover",
            )}
          >
            <Plus className="h-4 w-4" /> Préparer le bilan
          </button>
        )}
        {showBrief && (
          <button
            type="button"
            onClick={createBrief}
            title="Ouvre un nouveau brief déjà rempli et relié à cette collab"
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-field px-3.5 text-[13px] font-semibold text-foreground transition-colors hover:bg-rowhover"
          >
            <Plus className="h-4 w-4" /> Créer le brief
          </button>
        )}
        {showInvoice && (
          <button
            type="button"
            onClick={onCreateInvoice}
            className={cn(
              "flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors",
              collab.step >= 8 ? "bg-primary text-primary-foreground hover:opacity-90" : "bg-field text-foreground hover:bg-rowhover",
            )}
          >
            <Plus className="h-4 w-4" /> Créer la facture
          </button>
        )}
        </div>
      </div>
      {!groups ? (
        <LoadingRows bare rows={3} label="Chargement des éléments liés" />
      ) : (
        <div className="flex flex-col gap-3">
          {SECTIONS.filter((s) => money || s.table !== "invoices").map(({ table, label }) => {
            const g = groups[table];
            const total = g.linked.length + g.suggested.length;
            // Rubrique vide : rien d'affiché (plus de liste de « Aucun ») ; les tâches gardent leur réglage.
            if (total === 0 && table !== "todos") return null;
            return (
              <div key={table}>
                {total > 0 && (
                  <div className="mb-1 flex items-baseline justify-between text-[12px] font-medium text-muted-foreground">
                    <span>{label}</span>
                    <span className="tabular-nums">{g.linked.length}</span>
                  </div>
                )}
                {table === "todos" && (
                  <label className="mb-1.5 flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-[14px] bg-panel px-3 py-1.5 text-[13px] text-foreground">
                    <span className="flex items-center gap-1.5">
                      Tâche à chaque étape
                      <HelpTip title="Tâche à chaque étape">
                        <p>Quand la collab avance, l'app crée la tâche suivante toute seule.</p>
                        <p>Réglage commun à toute l'équipe.</p>
                      </HelpTip>
                    </span>
                    <input type="checkbox" role="switch" checked={autoTasks} onChange={(e) => void setAutoTasks(e.target.checked)} className="h-5 w-5 accent-[var(--primary)]" />
                  </label>
                )}
                {total === 0 ? null : (
                  <ul className="flex flex-col gap-1">
                    {[...g.linked.map((i) => ({ ...i, sug: false })), ...g.suggested.map((i) => ({ ...i, sug: true }))].map((i) => (
                      <li key={`${i.table}:${i.id}`} className="flex min-h-11 items-center gap-2 rounded-[14px] bg-panel px-3 py-1.5">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-medium text-foreground" title={i.title}>{i.title}</div>
                          <div className="truncate text-[12px] text-muted-foreground">{i.meta}</div>
                        </div>
                        {i.amount && <span className="shrink-0 text-[13px] font-semibold tabular-nums text-foreground">{formatEuro(parseAmount(i.amount))}</span>}
                        {i.late && <StatusPill tone="late" size="xs">En retard</StatusPill>}
                        {i.sug && <StatusPill tone="closed" size="xs">Suggéré</StatusPill>}
                        {i.sug && ready && (
                          <button
                            type="button"
                            onClick={() => void link(i.table, i.id)}
                            className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-field px-2.5 text-[12px] font-semibold text-foreground transition-colors hover:bg-rowhover"
                          >
                            <Link2 className="h-3.5 w-3.5" /> Relier
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          {mails.length === 0 && SECTIONS.every(({ table }) => groups[table].linked.length + groups[table].suggested.length === 0) && (
            <p className="text-[13px] text-muted-foreground">Rien de lié pour l'instant.</p>
          )}
          {mails.length > 0 && (
            <div>
              <div className="mb-1 flex items-baseline justify-between text-[12px] font-medium text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  Mails
                  <HelpTip title="Mails">
                    <p>Les mails de cette collab.</p>
                  </HelpTip>
                </span>
                <span className="tabular-nums">{mails.length}</span>
              </div>
              <ul className="flex flex-col gap-1">
                {mails.map((m) => {
                  const lien = lienDuFil(m);
                  const contenu = (
                    <>
                      <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium text-foreground" title={m.objet ?? ""}>{m.objet || "Sans objet"}</div>
                        <div className="truncate text-[12px] text-muted-foreground">{[nomBoite(m.boite), fmtDayAny(m.cree_le)].filter(Boolean).join(" · ")}</div>
                      </div>
                    </>
                  );
                  return (
                    <li key={m.id}>
                      {lien ? (
                        <a href={lien} className="flex min-h-11 items-center gap-2 rounded-[14px] bg-panel px-3 py-1.5 transition-colors hover:bg-rowhover">{contenu}</a>
                      ) : (
                        <div className="flex min-h-11 items-center gap-2 rounded-[14px] bg-panel px-3 py-1.5">{contenu}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
