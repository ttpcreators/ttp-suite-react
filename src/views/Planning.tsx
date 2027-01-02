import { sponsosRapproches } from "@/lib/conformite";
import { guessEventKind } from "@/lib/eventKind";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { EventCalendar, type Ev } from "@/components/ui/event-calendar";
import { linkNewToCollab } from "@/components/collab-links";
import { GoogleConnect } from "@/components/ui/google-connect";
import { dbInsert, dbUpdate, dbDelete } from "@/lib/db";
import { toast } from "@/components/ui/toast";
import { useCreators } from "@/lib/useCreators";
import { useLiveKey } from "@/lib/useLive";
import { getCache, setCache } from "@/lib/viewCache";
import { toISODate, todayISO } from "@/lib/dates";
import { notifyCreator } from "@/lib/push";
import { prevenirRdv } from "@/lib/rdvNotifDb";
import { evenementInterne } from "@/lib/todoVisibility";
import { FolderTabs, type FolderTabItem } from "@/components/ui/folder-tabs";
import { useVisitedTabs } from "@/lib/useVisitedTabs";
import { useNavSub, useSetNavSub } from "@/lib/navSub";
import { requestIntent, useIntent } from "@/lib/openIntent";
import { CreneauxVisio } from "@/components/creneaux-visio";
import { IgPlanner } from "@/components/IgPlanner";
import { KIND_LABEL, type PlanKind } from "@/lib/igPlanner";
import { useAppState, type AppState } from "@/lib/appState";
import { useExclusivites } from "@/lib/useExclusivites";
import { useStickyState } from "@/lib/useStickyState";
import type { AujDeadline } from "@/lib/aujourdhui";
import { ChevronDown } from "@/components/icons";
import { titleCase } from "@/lib/utils";
import { fmtDay } from "@/lib/dates";
import { useIsPhone } from "@/lib/iosUi";
import { birthdayEcheances, contractEcheances, excluEcheances, joursDeMarque, publicationEcheances, type BirthCreator, type PubliCollab } from "@/lib/planningEcheances";
import { LoadingRows } from "@/components/ui/loading";
import { Accordeon } from "@/components/ui/accordeon";

/**
 * PLANNING = 3 onglets : l'AGENDA (rendez-vous, échéances de briefs / to-do /
 * factures, fins de contrat et d'exclusivité, anniversaires, posts Instagram programmés), les CRÉNEAUX de visio (réservation en ligne) et les POSTS INSTAGRAM du compte TTP
 * (programmation, publiés tout seuls à l'heure). Un clic sur un post de l'agenda
 * ouvre ce post dans l'onglet Posts Instagram.
 */
/**
 * Téléphone : « Sponsos trop rapprochés », une ligne à ouvrir. L'alerte arrive après le calendrier : sa
 * place est gardée quand elle était là la dernière fois, et la journée ne descend plus toute seule.
 */
function AlerteProches({ proches, prete }: { proches: ReturnType<typeof sponsosRapproches>; prete: boolean }) {
  const [avant, setAvant] = useStickyState<"oui" | "non">("planning:alerte", ["oui", "non"], "non");
  const la = proches.length > 0 ? "oui" : "non";
  useEffect(() => {
    if (prete) setAvant(la);
  }, [prete, la, setAvant]);
  if (!proches.length) return !prete && avant === "oui" ? <div aria-hidden className="h-[52px] rounded-[20px] bg-surface" /> : null;
  return (
    <Accordeon
      lignes={[{
        cle: "sponsos",
        titre: <span className="flex items-center gap-2.5"><span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-[var(--pill-wait)]" />Sponsos trop rapprochés</span>,
        droite: proches.length > 1 ? proches.length : undefined,
        contenu: proches.map((p) => (
          <p key={p.creator + p.days.join()}>
            {titleCase(p.creator)} : {p.brands.join(" et ")} ({p.days.map((d) => fmtDay(d)).join(" puis ")}). Espace-les d'au moins 2 jours.
          </p>
        )),
      }]}
    />
  );
}

export function Planning() {
  const [tab, setTab] = useState<Onglet>("agenda");
  const [focus, setFocus] = useState<string | null>(null);
  const [rdv, setRdv] = useState<string | null>(null);
  const sub = useNavSub();
  const setNavSub = useSetNavSub();
  useEffect(() => {
    if (estOnglet(sub)) setTab(sub);
  }, [sub]);
  const go = (v: Onglet) => {
    setTab(v);
    setNavSub(v);
  };
  useIntent("event:open", (id) => {
    if (!id) return;
    go("agenda");
    setRdv(id);
  });
  // Onglet ouvert une fois = gardé monté (masqué) : une légende de post en cours n'est pas perdue.
  const visited = useVisitedTabs(tab);
  return (
    // Sous-pages en onglets « dossier » (comme Agents), synchronisées avec la sidebar.
    <FolderTabs label="Sous-pages Planning" items={PLANNING_TABS} value={tab} onValueChange={(v) => go(estOnglet(v) ? v : "agenda")}>
      {visited.includes("agenda") && (
        <div hidden={tab !== "agenda"}>
          <Agenda
            rdv={rdv}
            onRdvOuvert={() => setRdv(null)}
            onOpenPost={(id) => {
              setFocus(id);
              go("instagram");
            }}
          />
        </div>
      )}
      {visited.includes("creneaux") && (
        <div hidden={tab !== "creneaux"}>
          <CreneauxVisio />
        </div>
      )}
      {visited.includes("instagram") && (
        <div hidden={tab !== "instagram"}>
          <IgPlanner focusId={focus} onFocused={() => setFocus(null)} />
        </div>
      )}
    </FolderTabs>
  );
}

type Onglet = "agenda" | "creneaux" | "instagram";
const estOnglet = (v: unknown): v is Onglet => v === "agenda" || v === "creneaux" || v === "instagram";
const PLANNING_TABS: FolderTabItem[] = [
  { value: "agenda", label: "Agenda" },
  { value: "creneaux", label: "Créneaux" },
  { value: "instagram", label: "Posts Instagram", short: "Posts" },
];

const CREATOR_FILTER_KEY = "ttp:planning-createur";
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase() && !!a.trim();

/** Date locale « YYYY-MM-DD » et heure « HH:mm » d'un horodatage. */
function localDay(iso: string): { date: string; time: string } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` };
}

/** « Lundi 22 décembre » (date du jour, en toutes lettres). */
function dateDuJour(): string {
  const s = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** « 2 rendez-vous, 1 échéance et 1 post Instagram aujourd'hui » à partir des puces du jour. */
function resumeDuJour(evs: Ev[]): string {
  let rdv = 0;
  let ech = 0;
  let posts = 0;
  let publi = 0;
  let anniv = 0;
  for (const e of evs) {
    if (!e.kind || e.kind === "event") rdv++;
    else if (e.kind === "post") posts++;
    else if (e.kind === "publication") publi++;
    else if (e.kind === "anniv") anniv++;
    else ech++;
  }
  const parts = [
    rdv && `${rdv} rendez-vous`,
    ech && `${ech} échéance${ech > 1 ? "s" : ""}`,
    publi && `${publi} publication${publi > 1 ? "s" : ""}`,
    posts && `${posts} post${posts > 1 ? "s" : ""} Instagram`,
    anniv && `${anniv} anniversaire${anniv > 1 ? "s" : ""}`,
  ].filter((p): p is string => !!p);
  if (!parts.length) return "rien de prévu aujourd’hui";
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} et ${parts[parts.length - 1]}` : parts[0];
  return `${list} aujourd’hui`;
}

function Agenda({ onOpenPost, rdv, onRdvOuvert }: { onOpenPost: (id: string) => void; rdv: string | null; onRdvOuvert: () => void }) {
  const phone = useIsPhone();
  const [rows, setRows] = useState<Ev[] | null>(() => getCache<Ev[]>("events"));
  // Échéances briefs + to-do datées, superposées en lecture seule.
  const [overlays, setOverlays] = useState<Ev[]>([]);
  const [error, setError] = useState(false);
  const creators = useCreators();
  const live = useLiveKey();
  // Fins de contrat, fins d'exclusivité et anniversaires (lecture seule, clic = page d'origine).
  const { data: deadlines } = useAppState<AujDeadline[]>((s: AppState) => (Array.isArray(s.contractDeadlines) ? (s.contractDeadlines as AujDeadline[]) : []));
  const { list: exclus } = useExclusivites();
  const [births, setBirths] = useState<BirthCreator[]>([]);
  useEffect(() => {
    let alive = true;
    supabase.from("creators").select("name,birth,status").then(({ data }) => {
      if (alive && data) setBirths(data as BirthCreator[]);
    });
    return () => {
      alive = false;
    };
  }, [live]);
  const [publis, setPublis] = useState<PubliCollab[]>([]);
  const [publisLues, setPublisLues] = useState(false);
  useEffect(() => {
    let alive = true;
    // Colonne pas encore créée (SQL 2026-12-30) ou lecture ratée : aucune publication affichée.
    void supabase.from("collabs").select("id,brand,creator,step,status,publication_le").not("publication_le", "is", null).then(({ data }) => {
      if (alive) setPublisLues(true);
      if (alive && data) setPublis(data as PubliCollab[]);
    });
    return () => {
      alive = false;
    };
  }, [live]);
  const echeances = useMemo<Ev[]>(
    () =>
      [...contractEcheances(deadlines ?? []), ...excluEcheances(exclus), ...publicationEcheances(publis), ...birthdayEcheances(births, todayISO())].map(
        ({ label: _label, ...e }): Ev => ({ ...e, time: "", type: "deadline" }),
      ),
    [deadlines, exclus, publis, births],
  );

  useEffect(() => {
    let alive = true;
    // idea_id (SQL 2026-12-18) : relu sans lui tant que le SQL n'est pas lancé.
    const lire = (cols: string) => supabase.from("events").select(cols).or("deleted.is.null,deleted.eq.false").order("sort_order");
    lire("id,day,date,time,title,type,who,description,idea_id")
      .then((r) => (r.error && /idea_id/i.test(r.error.message) ? lire("id,day,date,time,title,type,who,description") : r))
      .then(({ data, error }) => {
        if (!alive) return;
        // Rafraîchissement raté : on garde les événements déjà affichés (l'erreur
        // ne s'affiche que si rien n'est encore chargé).
        if (error) {
          setError(true);
          return;
        }
        setError(false);
        const list = ((data as unknown as Record<string, unknown>[]) ?? []).map((r) => ({
          id: String(r.id),
          date: ((r.date as string) && (r.date as string).trim()) ? (r.date as string) : todayISO(),
          time: (r.time as string) ?? "—",
          title: (r.title as string) ?? "",
          type: (r.type as string) ?? guessEventKind(r.title as string),
          who: (r.who as string | null) ?? null,
          description: (r.description as string | null) ?? null,
          ideaId: (r.idea_id as string | null) ?? null,
        })) as Ev[];
        setCache("events", list);
        setRows(list);
      });
    return () => {
      alive = false;
    };
  }, [live]);

  // Charge les briefs + to-do datés → puces lecture seule (couleur/kind distincts).
  useEffect(() => {
    let alive = true;
    Promise.all([
      supabase.from("briefs").select("id,brand,creator,due"),
      supabase.from("todos").select("id,text,creator,due,done").not("done", "is", true),
      supabase.from("invoices").select("id,ref,party,date,status,creator"),
      supabase.from("ig_planned").select("id,kind,caption,scheduled_at,status").not("scheduled_at", "is", null),
    ]).then(([b, t, iv, ig]) => {
      if (!alive) return;
      const out: Ev[] = [];
      for (const r of (b.data as Record<string, unknown>[] | null) ?? []) {
        const date = toISODate(r.due);
        if (!date) continue;
        out.push({
          id: `brief:${r.id}`,
          date,
          time: "",
          title: String(r.brand ?? "").trim() || "Brief",
          type: "deadline",
          who: (r.creator as string | null) ?? null,
          kind: "brief",
        });
      }
      for (const r of (t.data as Record<string, unknown>[] | null) ?? []) {
        if (r.done === true) continue; // une to-do terminée n'a plus d'échéance à suivre
        const date = toISODate(r.due);
        if (!date) continue;
        out.push({
          id: `todo:${r.id}`,
          date,
          time: "",
          title: String(r.text ?? "").trim() || "To-do",
          type: "deadline",
          who: (r.creator as string | null) ?? null,
          kind: "todo",
        });
      }
      // Échéances de FACTURES (non payées / non brouillon) → puces « Facture ».
      for (const r of (iv.data as Record<string, unknown>[] | null) ?? []) {
        const status = String(r.status ?? "");
        if (status === "payee" || status === "brouillon" || status === "annulee") continue;
        const date = toISODate(r.date);
        if (!date) continue;
        out.push({
          id: `facture:${r.id}`,
          date,
          time: "",
          title: `Facture ${String(r.ref ?? "").trim()}${r.party ? ` · ${r.party}` : ""}`.trim(),
          type: "deadline",
          who: (r.creator as string | null) ?? null,
          kind: "facture",
        });
      }
      // Posts Instagram programmés (table absente avant le SQL : rien, sans erreur).
      for (const r of (ig.data as { id: string; kind: PlanKind; caption: string; scheduled_at: string; status: string }[] | null) ?? []) {
        const at = localDay(r.scheduled_at);
        if (!at) continue;
        const what = r.caption.trim().split("\n")[0].slice(0, 40) || KIND_LABEL[r.kind] || "Post";
        const tag = r.status === "brouillon" ? "Brouillon · " : r.status === "erreur" ? "À corriger · " : r.status === "publie" ? "Publié · " : "";
        out.push({ id: `post:${r.id}`, date: at.date, time: at.time, title: `${tag}${what}`, type: "deadline", who: null, kind: "post" });
      }
      setOverlays(out);
    });
    return () => {
      alive = false;
    };
  }, [live]);

  // Vrais événements + échéances superposées (briefs/to-do).
  // Filtre par créatrice (gardé sur cet appareil) : ses rendez-vous, échéances, factures,
  // contrats, exclus et son anniversaire. « Avec qui » peut lister plusieurs noms (« A, B »).
  const [onlyCreator, setOnlyCreatorState] = useState<string>(() => {
    try {
      return localStorage.getItem(CREATOR_FILTER_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const setOnlyCreator = (v: string) => {
    setOnlyCreatorState(v);
    try {
      if (v) localStorage.setItem(CREATOR_FILTER_KEY, v);
      else localStorage.removeItem(CREATOR_FILTER_KEY);
    } catch {
      /* stockage indisponible : le filtre vaut pour la visite */
    }
  };
  const creatorNames = useMemo(
    () => creators.filter((c) => String(c.status ?? "actif").toLowerCase() !== "inactif").map((c) => c.name.trim()).filter(Boolean),
    [creators],
  );
  // Créatrice retirée du roster depuis : on revient à « Toutes ».
  const filterName = creatorNames.some((n) => sameName(n, onlyCreator)) ? onlyCreator : "";
  const allEvents = useMemo(() => {
    const all = [...(rows ?? []), ...overlays, ...echeances];
    if (!filterName) return all;
    return all.filter((e) => (e.who ?? "").split(",").some((w) => sameName(w, filterName)));
  }, [rows, overlays, echeances, filterName]);
  // Phrase du jour sous le titre : la date et ce qui est prévu aujourd'hui (filtre créatrice compris).
  const today = todayISO();
  const todayLine = useMemo(() => resumeDuJour(allEvents.filter((e) => e.date === today)), [allEvents, today]);

  if (error && !rows)
    return (
      <div className="rounded-[20px] border border-border bg-surface p-6 text-[14px] text-muted-foreground shadow-card">
        Impossible de charger le planning.
      </div>
    );
  if (!rows)
    return (
      <LoadingRows label="Chargement du planning" />
    );

  // Les callbacks renvoient true en cas de succès : le calendrier ne ferme la modale qu'alors.
  const onCreate = async (e: Omit<Ev, "id">): Promise<boolean> => {
    if (!e.title.trim()) {
      toast("Renseigne le titre");
      return false;
    }
    // date par défaut = aujourd'hui (sinon l'événement n'apparaît nulle part)
    const dateVal = e.date && e.date.trim() ? e.date : todayISO();
    const row = {
      day: Number(dateVal.split("-")[2]) || 1,
      date: dateVal,
      time: e.time || "—",
      title: e.title,
      type: e.type,
      who: e.who || null,
      description: e.description ?? null,
      sort_order: rows.length + 1,
    };
    const created = await dbInsert("events", row);
    if (!created) {
      toast("Erreur, réessaie");
      return false;
    }
    if (e.collabId) void linkNewToCollab("events", String((created as { id: string }).id), e.collabId);
    setRows((prev) => [{ ...e, collabId: undefined, date: dateVal, id: String((created as { id: string }).id) }, ...(prev ?? [])]);
    // Push à chaque créateur concerné (who peut être une liste "Nom A, Nom B"), sauf pour un
    // rendez-vous interne (« Tâche : … ») qu'il ne voit pas.
    if (!evenementInterne(e)) (e.who ?? "").split(",").map((c) => c.trim()).filter(Boolean).forEach((c) => notifyCreator("event", c, e.title, String((created as { id: string }).id)));
    toast("Événement ajouté ✓");
    return true;
  };

  const onUpdate = async (id: string, patch: Partial<Ev>): Promise<boolean> => {
    const dbPatch: Record<string, unknown> = { ...patch };
    if (patch.date) dbPatch.day = Number(patch.date.split("-")[2]) || 1;
    const avant = rows?.find((r) => r.id === id);
    if (await dbUpdate("events", id, dbPatch)) {
      if (avant) prevenirRdv(avant, { ...avant, ...patch });
      setRows((prev) => (prev ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r)));
      toast("Événement modifié ✓");
      return true;
    }
    toast("Erreur");
    return false;
  };

  const onDelete = async (id: string): Promise<boolean> => {
    const avant = rows?.find((r) => r.id === id);
    if (await dbDelete("events", id)) {
      prevenirRdv(avant, null);
      setRows((prev) => (prev ?? []).filter((r) => r.id !== id));
      toast("Supprimé définitivement");
      return true;
    }
    toast("Suppression impossible");
    return false;
  };

  // Lot 3 (2026-12-01) : un créateur avec deux marques à moins de 2 jours d'écart (publications, sinon rendus des briefs).
  const proches = sponsosRapproches(
    joursDeMarque(overlays.filter((e) => e.kind === "brief").map((e) => ({ id: e.id, brand: e.title, creator: e.who, due: e.date })), publis),
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()),
  );

  return (
    <div className="space-y-4">
      {/* Téléphone : le calendrier juste dessous le montre déjà. */}
      {!phone && (
        <p className="text-[14px] leading-snug text-muted-foreground md:text-[15px]">
          <span className="text-foreground">{dateDuJour()}</span> · {todayLine}
        </p>
      )}
      {phone && <AlerteProches proches={proches} prete={rows !== null && publisLues} />}
      {proches.length > 0 && !phone && (
        <div role="note" className="relative overflow-hidden rounded-[20px] border border-border bg-surface py-3 pl-5 pr-4 text-[13px] leading-relaxed text-muted-foreground shadow-card">
          <span aria-hidden className="absolute inset-y-3 left-2 w-[3px] rounded-full bg-wait" />
          <div className="mb-0.5 text-[14px] font-medium text-wait">Sponsos trop rapprochés</div>
          {proches.map((p) => (
            <div key={p.creator + p.days.join()}>
              {titleCase(p.creator)} : {p.brands.join(" et ")} ({p.days.map((d) => fmtDay(d)).join(" puis ")}). Espace-les d'au moins 2 jours pour que les deux marques aient leur visibilité.
            </div>
          ))}
        </div>
      )}
      {!phone && <GoogleConnect />}
      <EventCalendar
        events={allEvents}
        onCreate={onCreate}
        onUpdate={onUpdate}
        onDelete={onDelete}
        onNavigate={(kind, ev) => {
          if (kind === "post") return onOpenPost(ev.id.replace(/^post:/, ""));
          if (kind === "publication") requestIntent("collab:open", ev.id.replace(/^publication:/, "")); // la page Collabs ouvre sa fiche
          const page: Record<string, string> = { publication: "collabs", brief: "briefs", facture: "facturation", todo: "todo", contrat: "echeances", exclu: "exclusivites" };
          // Anniversaire : la fiche du créateur.
          const detail = kind === "anniv" ? `creator:${ev.who ?? ""}` : page[kind] ?? "todo";
          window.dispatchEvent(new CustomEvent("ttp-navigate", { detail }));
        }}
        creators={creators}
        focusId={rdv}
        onFocusDone={onRdvOuvert}
        navAdd
        collabLinks
        toolbarExtra={
          creatorNames.length > 1 && (
            <label className="relative mr-2 flex items-center">
              <span className="sr-only">Créateur affiché</span>
              <select
                value={filterName}
                onChange={(e) => setOnlyCreator(e.target.value)}
                className={`${phone ? "h-11 text-[14px]" : "h-9 text-[13px]"} appearance-none rounded-[14px] border bg-surface pl-3 pr-8 text-foreground outline-none transition-colors hover:bg-rowhover focus-visible:border-primary ${filterName ? "border-primary" : "border-input"}`}
              >
                <option value="">Tous les créateurs</option>
                {creatorNames.map((n) => (
                  <option key={n} value={n}>
                    {titleCase(n)}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-muted-foreground" />
            </label>
          )
        }
      />
      {phone && <GoogleConnect />}
    </div>
  );
}
