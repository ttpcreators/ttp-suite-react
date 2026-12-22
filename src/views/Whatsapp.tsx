import { fmtAgoDays, fmtAgoSince, fmtDay } from "@/lib/dates";
import { useStickyState } from "@/lib/useStickyState";
import { supabase } from "@/lib/supabase";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { cn, initials, titleCase } from "@/lib/utils";
import { MailAvatar } from "@/components/mail-avatar";
import { brandDomainFrom } from "@/lib/mailAvatar";
import {
  MessageCircle, Mail, Phone, AtSign, Check, Clock, Send, ScrollText, ChevronDown, UserRound, CalendarClock, Plus,
} from "@/components/icons";
import { useEffect, useState } from "react";
import { toast } from "@/components/ui/toast";
import { Tabs } from "@/components/ui/animated-tabs";
import { PageHeaderRow } from "@/components/ui/page-header";
import { PhoneMenu, PhonePills } from "@/components/ui/phone-bar";
import { FilterPanel } from "@/components/ui/filter-panel";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { AnimatedBadge } from "@/components/ui/be-ui-animated-badge";
import { StatsBento } from "@/components/ui/stats-bento";
import { useSearch, matchQuery } from "@/lib/search";
import { useLiveKey } from "@/lib/useLive";
import { getCache, setCache } from "@/lib/viewCache";
import { useAppState, type AppState } from "@/lib/appState";
import { MailComposer, type ComposerContact } from "@/components/mail-composer";
import { updateTouches, applyTouchChange, type TouchChange } from "@/lib/touchesDb";
import { HelpTip } from "@/components/ui/help-tip";
import { haptic } from "@/lib/haptics";
import { TONE_SOFT } from "@/lib/statusTone";
import { claudeUrl } from "@/lib/mailThreadContext";
import { etapeLabel, faitPossible, promptRelance, sequencesDuJour, type RelanceDue } from "@/lib/sequencesDuJour";
import { marquerEtapeFaite } from "@/lib/sequenceDb";
import { jourParis } from "../../supabase/functions/_shared/sequence.ts";
import {
  parseTouches, sortTouches, lastTouch, needsRelance, nextKind, lastActivityMs,
  buildTouchesPatch, derivedStatus, waLink, waHref, touchId, igHandle,
  CANAL_LABELS, KIND_LABELS, RELANCE_DAYS,
  type Touch, type TouchCanal, type WaMode, type ProspectSettings, type DerivedTone,
} from "@/lib/touches";

/**
 * Page « WhatsApp » — le poste de travail prospection : qui contacter
 * aujourd'hui, en un geste, avec un STATUT calculé tout seul depuis le journal
 * (Jamais contacté → Contacté → Relancé ×N → A répondu). Aucune saisie de
 * statut : chaque bouton (WhatsApp, mail, insta, tél) note la prise de contact
 * et le statut suit. Les mails envoyés depuis l'app comptent déjà tout seuls.
 */

type Row = {
  id: string;
  brand: string;
  person: string;
  first_name?: string | null;
  last_name?: string | null;
  role: string;
  tag: string;
  email: string;
  phone: string;
  instagram?: string | null;
  creator?: string | null;
  last_contacted?: string | null;
  touches?: unknown;
  // Séquence de prospection et adresse vérifiée (SQL 2026-11-20-sequences-contacts ; absentes avant).
  sequence?: unknown;
  email_check?: unknown;
};

type View = "all" | "sequences" | "relance" | "jamais" | "encours";

const TONE_CLS: Record<DerivedTone, string> = {
  never: "bg-rowhover text-muted-foreground",
  contacted: "bg-cyan/15 text-cyan",
  relanced: "bg-indigo/15 text-indigo",
  replied: "bg-signalsoft text-signaltext",
};

function daysAgoLabel(ms: number): string {
  return fmtAgoSince(ms);
}

export function WhatsappView() {
  const iosPhone = useIosPhone();
  const [rows, setRows] = useState<Row[] | null>(() => getCache<Row[]>("contacts"));
  const [error, setError] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composeFor, setComposeFor] = useState<Row | null>(null);
  const [view, setView] = useStickyState("a-contacter:file", ["all", "sequences", "relance", "jamais", "encours"] as const, "all");
  const [tagFilter, setTagFilter] = useState("__all__");
  // « Fait » en cours d'écriture (id du contact) : un seul à la fois, pas de double clic.
  const [faitEnCours, setFaitEnCours] = useState<string | null>(null);
  const { query } = useSearch();
  const live = useLiveKey();

  const { data: cfg } = useAppState<ProspectSettings>((s: AppState) => (s["prospectSettings"] as ProspectSettings) ?? {});
  const relanceDays = Math.max(1, Number(cfg?.relanceDays) || RELANCE_DAYS);
  const waMode: WaMode = cfg?.waMode === "web" ? "web" : "app";

  useEffect(() => {
    let active = true;
    (async () => {
      const { data, error } = await fetchAllRows((from, to) => supabase.from("contacts").select("*").order("sort_order").order("id").range(from, to));
      if (!active) return;
      if (error) {
        setError(true);
        setRows([]);
        return;
      }
      const list = (data as Row[]) ?? [];
      setCache("contacts", list);
      setRows(list);
    })();
    return () => {
      active = false;
    };
  }, [live]);

  // ── journalisation (même logique que la page Contacts, patch partagé) ──
  // Relit la ligne avant d'écrire (updateTouches) : les touches ajoutées
  // ailleurs (autre appareil, cron Gmail) ne sont pas écrasées.
  const saveTouches = async (row: Row, change: TouchChange) => {
    const prevVals = { touches: row.touches, last_contacted: row.last_contacted };
    const before = parseTouches(row.touches);
    const local = applyTouchChange(before, change);
    const set = (vals: Partial<Row>) =>
      setRows((prev) => (prev ? prev.map((r) => (r.id === row.id ? ({ ...r, ...vals } as Row) : r)) : prev));
    set({ touches: local, ...(buildTouchesPatch(local, row.last_contacted, before) as Partial<Row>) });
    const res = await updateTouches(row.id, change);
    if (res) set(res);
    else {
      set(prevVals);
      toast("Erreur, la touche n'a pas été enregistrée");
    }
  };
  const logTouch = (row: Row, canal: TouchCanal, kind?: Touch["kind"], id?: string) => {
    const list = parseTouches(row.touches);
    const t: Touch = { id: id ?? touchId(), date: new Date().toISOString(), canal, kind: kind ?? nextKind(list, row.last_contacted) };
    void saveTouches(row, { add: t });
    toast(`${KIND_LABELS[t.kind]} · ${CANAL_LABELS[canal]} noté ✓`);
  };
  const act = (row: Row, canal: TouchCanal) => {
    if (canal === "whatsapp") {
      const url = waHref(row.phone, waMode);
      if (!url) return toast("Pas de numéro exploitable");
      window.open(url, "_blank", "noopener");
    } else if (canal === "email") {
      // Composeur avec modèles (prospection/relance) — la touche est notée
      // seulement après un envoi réussi.
      if (!row.email) return toast("Pas d'email");
      setComposeFor(row);
      setComposerOpen(true);
      return;
    } else if (canal === "instagram" && row.instagram) {
      window.open(`https://instagram.com/${igHandle(row.instagram)}`, "_blank", "noopener");
    } else if (canal === "tel" && row.phone) {
      window.open(`tel:${row.phone.replace(/[^\d+]/g, "")}`, "_self");
    }
    logTouch(row, canal);
  };

  if (rows === null) {
    return (
      <div className="rounded-xl bg-card px-4 py-3">
        <AnimatedBadge status="loading" size="sm">Chargement…</AnimatedBadge>
      </div>
    );
  }
  if (error) {
    return <div className="rounded-xl bg-card px-4 py-3 text-sm text-muted-foreground">Erreur de chargement.</div>;
  }

  // Périmètre : le carnet AGENCE (les contacts perso des créatrices restent à elles).
  const agencyPool = rows.filter((r) => !(r.creator ?? "").trim() && matchQuery(query, r.brand, r.person, r.role, r.tag));

  // Types de contact présents (pour le filtre par tag, hors « perso »).
  const tagList = [...new Set(agencyPool.map((r) => (r.tag ?? "").trim()).filter((t) => t && t.toLowerCase() !== "perso"))];

  const pool = agencyPool.filter((r) => tagFilter === "__all__" || (r.tag ?? "").trim() === tagFilter);

  const enrich = (r: Row) => {
    const list = parseTouches(r.touches);
    return { r, list, status: derivedStatus(list, r.last_contacted), lastMs: lastActivityMs(list, r.last_contacted) };
  };
  const all = pool.map(enrich);

  // Séquences de prospection (J+5, J+12) dues aujourd'hui ou en retard : mêmes règles qu'Alfred
  // (src/lib/sequencesDuJour.ts). Sans la colonne `sequence`, la liste est vide et la file cachée.
  const nowMs = Date.now();
  const seqDues = sequencesDuJour(pool, jourParis(nowMs));
  const seqAFaire = seqDues.filter((x) => !x.partie).length;
  const showSeqTab = seqDues.length > 0 || view === "sequences";

  const aRelancer = all
    .filter((x) => needsRelance(x.list, x.r.last_contacted, relanceDays))
    .sort((a, b) => a.lastMs - b.lastMs); // le plus ancien d'abord
  const jamais = all.filter((x) => x.status.tone === "never" && (waLink(x.r.phone) || x.r.email));
  const enCours = all.filter((x) => x.lastMs > 0 && !needsRelance(x.list, x.r.last_contacted, relanceDays));
  // « Tous » = contacts réellement affichés dans les sections (dédoublonnés), pour des compteurs cohérents.
  const shownCount = new Set([...seqDues, ...aRelancer, ...jamais, ...enCours].map((x) => x.r.id)).size;
  // Jamais contactés mais sans téléphone ni email : absents de la section « Jamais contactés ».
  const jamaisSansCoord = all.filter((x) => x.status.tone === "never" && !(waLink(x.r.phone) || x.r.email)).length;

  // Journal global : les 30 dernières touches, tous contacts confondus.
  const journal = all
    .flatMap((x) => sortTouches(x.list).map((t) => ({ t, r: x.r })))
    .sort((a, b) => new Date(b.t.date).getTime() - new Date(a.t.date).getTime())
    .slice(0, 30);

  const weekMs = Date.now() - 7 * 86400e3;
  const monthMs = Date.now() - 30 * 86400e3;
  const faitsSemaine = all.reduce((n, x) => n + x.list.filter((t) => new Date(t.date).getTime() >= weekMs && t.kind !== "reponse").length, 0);
  const reponsesMois = all.reduce((n, x) => n + x.list.filter((t) => t.kind === "reponse" && new Date(t.date).getTime() >= monthMs).length, 0);
  const parCanal = (["whatsapp", "instagram", "tel", "linkedin", "email"] as TouchCanal[]).map(
    // Même périmètre que le chiffre affiché (cette semaine, hors réponses) : 0 → barres vides.
    (c) => all.reduce((n, x) => n + x.list.filter((t) => t.canal === c && t.kind !== "reponse" && new Date(t.date).getTime() >= weekMs).length, 0),
  );

  // ── rangée d'actions d'un contact ──
  const Actions = ({ x }: { x: ReturnType<typeof enrich> }) => (
    <div className="flex shrink-0 items-center gap-1 sm:justify-end">
      {waLink(x.r.phone) && (
        <button
          type="button"
          onClick={() => act(x.r, "whatsapp")}
          title="Ouvrir WhatsApp et noter la prise de contact"
          className="grid h-8 w-8 place-items-center rounded-full max-sm:h-11 max-sm:w-11 bg-signal text-onsignal transition-opacity hover:opacity-90"
        >
          <MessageCircle className="h-4 w-4" />
        </button>
      )}
      {x.r.email && (
        <button type="button" onClick={() => act(x.r, "email")} title="Écrire un mail depuis un modèle (prospection / relance)"
          className="grid h-8 w-8 place-items-center rounded-full max-sm:h-11 max-sm:w-11 border border-border text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
          <Mail className="h-4 w-4" />
        </button>
      )}
      {x.r.instagram && (
        <button type="button" onClick={() => act(x.r, "instagram")} title="Ouvrir Instagram et noter la prise de contact"
          className="grid h-8 w-8 place-items-center rounded-full max-sm:h-11 max-sm:w-11 border border-border text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
          <AtSign className="h-4 w-4" />
        </button>
      )}
      {x.r.phone && !waLink(x.r.phone) && (
        <button type="button" onClick={() => act(x.r, "tel")} title="Appeler et noter la prise de contact"
          className="grid h-8 w-8 place-items-center rounded-full max-sm:h-11 max-sm:w-11 border border-border text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
          <Phone className="h-4 w-4" />
        </button>
      )}
      {x.list.length > 0 && lastTouch(x.list)?.kind !== "reponse" ? (
        <button
          type="button"
          onClick={() => logTouch(x.r, lastTouch(x.list)?.canal ?? "autre", "reponse")}
          title="Il ou elle a répondu"
          className="grid h-8 w-8 place-items-center rounded-full max-sm:h-11 max-sm:w-11 border border-signal/30 bg-signal/[0.08] text-signal transition-colors hover:bg-signal/15"
        >
          <Check className="h-4 w-4" />
        </button>
      ) : (
        // Emplacement réservé : les boutons et le badge restent alignés d'une ligne à l'autre
        <span aria-hidden className="h-8 w-8 shrink-0" />
      )}
    </div>
  );

  const ContactRow = ({ x, showAgo }: { x: ReturnType<typeof enrich>; showAgo?: boolean }) => {
    const lt = lastTouch(x.list);
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 transition-colors hover:bg-rowhover sm:flex-nowrap sm:gap-y-0">
        {/* Photo ou logo de la marque (trouvé automatiquement depuis l'email), sinon initiales */}
        <MailAvatar
          name={x.r.person !== "—" ? x.r.person : x.r.brand}
          email={x.r.email}
          brand={x.r.brand}
          brandDomain={brandDomainFrom(rows ?? [], x.r.brand)}
          className="h-9 w-9 rounded-[9px]"
          fallback={initials(x.r.person !== "—" ? x.r.person : x.r.brand)}
          fallbackClassName="bg-panel text-[11px] font-semibold text-foreground"
        />
        <div className="min-w-0 flex-1 basis-[calc(100%-48px)] sm:basis-auto">
          <div className="truncate text-[13px] font-semibold text-foreground">{x.r.brand}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-faint">
            {x.r.person !== "—" && <span className="truncate">{x.r.person}</span>}
            {showAgo && x.lastMs > 0 && (
              <span className="flex flex-wrap items-center gap-x-1 text-muted-foreground">
                <span className="flex items-center gap-1 whitespace-nowrap"><Clock className="h-3 w-3" /> {daysAgoLabel(x.lastMs)}</span>
                {lt && <span className="whitespace-nowrap text-faint">· {CANAL_LABELS[lt.canal]}</span>}
              </span>
            )}
          </div>
        </div>
        <span className={cn("hidden shrink-0 rounded-full px-2.5 py-1 text-[10px] font-medium sm:inline", TONE_CLS[x.status.tone])}>
          {x.status.label}
        </span>
        {/* Mobile : actions sur une 2e ligne sous le nom (alignées sur le texte) pour ne pas écraser la méta */}
        <div className="w-full pl-12 sm:w-[140px] sm:shrink-0 sm:pl-0">
          <Actions x={x} />
        </div>
      </div>
    );
  };

  // « Préparer » : Claude (connecteur) écrit la relance en brouillon dans le fil du premier mail.
  // Onglet ouvert DANS le clic (iPhone bloque un window.open après un await).
  const prepare = (x: RelanceDue<Row>) => {
    const prompt = promptRelance(x.r, x.seq);
    const { url, full } = claudeUrl(prompt);
    if (!full) void navigator.clipboard?.writeText(prompt).catch(() => {});
    window.open(url, "_blank", "noopener");
    haptic("succes");
    toast("Demande ouverte dans Claude : le brouillon arrivera dans Gmail");
  };

  // « Fait » : la relance notée n'a pas fait avancer la séquence après un passage de la relève
  // (relève pas encore déployée, ou en panne). L'étape avance à la main, sans double avance :
  // écriture seulement si la séquence n'a pas changé depuis sa lecture (src/lib/sequenceDb.ts).
  // L'étape est datée de l'heure du mail noté (partieLe), pas du clic : la relance suivante compte.
  const setSequence = (id: string, sequence: unknown) =>
    setRows((prev) => (prev ? prev.map((r) => (r.id === id ? { ...r, sequence } : r)) : prev));
  const fait = async (x: RelanceDue<Row>) => {
    if (faitEnCours) return;
    haptic("succes"); // avant le premier await (tic d'iOS dans le geste)
    setFaitEnCours(x.r.id);
    const res = await marquerEtapeFaite(x.r.id, x.r.sequence, x.partieLe !== null ? new Date(x.partieLe) : undefined);
    setFaitEnCours(null);
    if (res.ok) {
      setSequence(x.r.id, res.sequence);
      const s = res.sequence;
      toast(s.statut === "finie" || !s.prochaine ? "Séquence terminée" : `Séquence avancée : ${etapeLabel(s.etape)} le ${fmtDay(s.prochaine)}`);
    } else if (res.raison === "change") {
      if (res.sequence !== undefined) setSequence(x.r.id, res.sequence);
      toast("Séquence déjà à jour");
    } else {
      haptic("erreur");
      toast("Erreur, réessaie");
    }
  };

  const SequenceRow = ({ x }: { x: RelanceDue<Row> }) => (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 transition-colors hover:bg-rowhover sm:flex-nowrap sm:gap-y-0">
      <MailAvatar
        name={x.r.person !== "—" ? x.r.person : x.r.brand}
        email={x.r.email}
        brand={x.r.brand}
        brandDomain={brandDomainFrom(rows ?? [], x.r.brand)}
        className="h-9 w-9 rounded-[9px]"
        fallback={initials(x.r.person !== "—" ? x.r.person : x.r.brand)}
        fallbackClassName="bg-panel text-[11px] font-semibold text-foreground"
      />
      <div className="min-w-0 flex-1 basis-[calc(100%-48px)] sm:basis-auto">
        <div className="truncate text-[13px] font-semibold text-foreground">{x.r.brand}</div>
        <div className="mt-0.5 truncate text-[11px] text-faint">
          {[
            etapeLabel(x.seq.etape),
            x.partie ? "mail parti" : x.retard > 0 ? `en retard de ${fmtAgoDays(x.retard)}` : "aujourd'hui",
            x.seq.createur ? titleCase(x.seq.createur) : "",
          ].filter(Boolean).join(" · ")}
        </div>
      </div>
      <div className="flex w-full items-center gap-1.5 pl-12 sm:w-auto sm:shrink-0 sm:justify-end sm:pl-0">
        {x.partie ? (
          <>
            <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-medium", TONE_SOFT.progress)}>Envoyé</span>
            {faitPossible(x, nowMs) && (
              <button
                type="button"
                onClick={() => void fait(x)}
                disabled={faitEnCours !== null}
                title="La relance est partie : passer la séquence à l'étape suivante"
                className="inline-flex h-11 items-center gap-1.5 rounded-full border border-border px-4 text-[13px] font-semibold text-foreground transition-colors hover:bg-rowhover disabled:opacity-50 lg:h-9"
              >
                <Check className="h-4 w-4" /> Fait
              </button>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => prepare(x)}
              title="Claude écrit la relance en brouillon dans Gmail, rien n'est envoyé"
              className="inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 lg:h-9"
            >
              <Plus className="h-4 w-4" /> Préparer
            </button>
            {x.r.email && (
              <button
                type="button"
                onClick={() => act(x.r, "email")}
                aria-label="Écrire depuis un modèle"
                title="Écrire depuis un modèle (relance)"
                className="grid h-11 w-11 place-items-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground lg:h-9 lg:w-9"
              >
                <Mail className="h-4 w-4" />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );

  const fileOptions = [
    { value: "all", label: "Tous", count: shownCount },
    ...(showSeqTab ? [{ value: "sequences", label: "Séquences", count: seqAFaire }] : []),
    { value: "relance", label: "À relancer", count: aRelancer.length },
    { value: "jamais", label: "Jamais contactés", count: jamais.length },
    { value: "encours", label: "En cours", count: enCours.length },
  ];

  const composerContact: ComposerContact | null = composeFor
    ? {
        email: composeFor.email,
        label:
          [composeFor.brand, composeFor.person !== "—" ? composeFor.person : ""].filter(Boolean).join(" · ") ||
          composeFor.email,
        brand: composeFor.brand,
        person: composeFor.person,
        first_name: composeFor.first_name,
        hasBeenContacted: parseTouches(composeFor.touches).length > 0 || Boolean(composeFor.last_contacted),
      }
    : null;

  return (
    <div>
      <PageHeaderRow>
        <div className="text-sm text-muted-foreground">
          {pool.length} contact{pool.length > 1 ? "s" : ""}
        </div>
        <PhoneMenu items={[{ key: "modeles", label: "Modèles de mails", onClick: () => { setComposeFor(null); setComposerOpen(true); } }]} />
        <button
          type="button"
          onClick={() => {
            setComposeFor(null);
            setComposerOpen(true);
          }}
          className="ios-phone-hide shrink-0 rounded-full border border-border px-3 py-1.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
        >
          Modèles de mails
        </button>
      </PageHeaderRow>

      {pool.length > 0 && view === "all" && (
        <StatsBento phoneStrip
          className="mb-5"
          primary={{ eyebrow: "À relancer", value: String(aRelancer.length), caption: `${relanceDays} j sans échange` }}
          bars={{ label: "Prises de contact cette semaine", value: String(faitsSemaine), series: parCanal }}
          small={{ value: String(reponsesMois), label: "Réponses (30 j)" }}
          accent={{ value: String(jamais.length), label: "Jamais contactés", icon: UserRound }}
        />
      )}

      {/* Filtres : quelle file afficher + quel type de contact */}
      {/* Téléphone : UNE rangée de files qui défile ; la catégorie passe dans « Filtres ». */}
      {iosPhone && (
        <PhonePills
          className="mb-4"
          label="Choisir la file à afficher"
          value={view}
          onChange={(v) => setView(v as View)}
          options={fileOptions}
          after={tagList.length > 0 ? (
            <FilterPanel
              activeCount={tagFilter !== "__all__" ? 1 : 0}
              onClear={() => setTagFilter("__all__")}
              groups={[{ id: "cat", label: "Catégorie", value: tagFilter, onChange: setTagFilter, options: [{ value: "__all__", label: "Toutes" }, ...tagList.map((t) => ({ value: t, label: t }))] }]}
            />
          ) : undefined}
        />
      )}
      <div className={iosPhone ? "hidden" : "mb-4 space-y-2"}>
        <Tabs
          size="md"
          label="Choisir la file à afficher"
          wrap
          value={view}
          onValueChange={(v) => setView(v as View)}
          items={fileOptions}
        />
        {tagList.length > 0 && (
          <Tabs
            size="md"
            label="Filtrer par catégorie"
            wrap
            value={tagFilter}
            onValueChange={setTagFilter}
            items={[{ value: "__all__", label: "Toutes les catégories" }, ...tagList.map((t) => ({ value: t, label: t }))]}
          />
        )}
      </div>

      {/* Aucun contact (carnet vide ou catégorie vide) : un seul message, pas de sections vides. */}
      {pool.length === 0 && (
        <div className="mb-5 rounded-2xl border border-dashed border-border px-4 py-6 text-center text-[12px] text-faint">
          {query.trim()
            ? `Aucun résultat pour « ${query} »`
            : "Aucune marque à contacter. Ajoute des contacts dans Contacts, ou trouve des marques dans Sourcing › Radar à marques."}
        </div>
      )}

      {/* 0) Séquences du jour : relances J+5 et J+12 dues ou en retard */}
      {pool.length > 0 && ((view === "all" && seqDues.length > 0) || view === "sequences") && (
        <section className="mb-5">
          <div className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
            <CalendarClock className="h-3 w-3" /> Séquences du jour ({seqAFaire})
            <HelpTip title="Séquences du jour">
              <p>Les relances J+5 et J+12 des séquences de prospection prévues aujourd'hui ou en retard, avec le créateur proposé.</p>
              <p>« Préparer » demande à Claude d'écrire la relance en brouillon dans le fil du premier mail. Rien n'est envoyé.</p>
              <p>Une relance partie à la marque (depuis l'app, depuis Gmail, ou notée à la main dans sa fiche) fait avancer sa séquence à la relève suivante, toutes les heures. En attendant, elle est marquée « Envoyé ». Si elle le reste, « Fait » avance la séquence à la main.</p>
            </HelpTip>
          </div>
          {seqDues.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-[12px] text-faint">Aucune</div>
          ) : (
            <div className="overflow-hidden rounded-[24px] bg-surface divide-y divide-border">{seqDues.map((x) => <SequenceRow key={x.r.id} x={x} />)}</div>
          )}
        </section>
      )}

      {/* 1) À relancer aujourd'hui */}
      {pool.length > 0 && (view === "all" || view === "relance") && (
        <section className="mb-5">
          <div className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
            <Send className="h-3 w-3" /> À relancer ({aRelancer.length})
          </div>
          {aRelancer.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-[12px] text-faint">
              Personne à relancer. Tout ton carnet a été touché il y a moins de {relanceDays} jours 🎯
            </div>
          ) : (
            <div className="overflow-hidden rounded-[24px] bg-surface divide-y divide-border">{aRelancer.map((x) => <ContactRow key={x.r.id} x={x} showAgo />)}</div>
          )}
        </section>
      )}

      {/* 2) Jamais contactés */}
      {pool.length > 0 && (view === "all" || view === "jamais") && (
        <section className="mb-5">
          <div className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
            <UserRound className="h-3 w-3" /> Jamais contactés ({jamais.length})
          </div>
          {jamais.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-[12px] text-faint">
              {jamaisSansCoord > 0
                ? `Aucun contact jamais approché avec téléphone ou email (${jamaisSansCoord} sans coordonnées).`
                : "Tout le carnet a déjà été approché au moins une fois."}
            </div>
          ) : (
            <div className="overflow-hidden rounded-[24px] bg-surface divide-y divide-border">{jamais.map((x) => <ContactRow key={x.r.id} x={x} />)}</div>
          )}
        </section>
      )}

      {/* 3) En cours (cycle pas encore écoulé) */}
      {(view === "all" || view === "encours") && enCours.length > 0 && (
        <section className="mb-5">
          <div className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
            <Clock className="h-3 w-3" /> En cours ({enCours.length})
          </div>
          <div className="overflow-hidden rounded-[24px] bg-surface divide-y divide-border">
            {enCours
              .sort((a, b) => b.lastMs - a.lastMs)
              .map((x) => <ContactRow key={x.r.id} x={x} showAgo />)}
          </div>
        </section>
      )}

      {/* 4) Journal d'activité (replié) */}
      <section className="rounded-[24px] bg-card p-4">
        <button type="button" onClick={() => setJournalOpen(!journalOpen)} className="flex w-full items-center gap-2 text-left">
          <span className="grid size-7 place-items-center rounded-full bg-panel text-muted-foreground"><ScrollText className="h-4 w-4" /></span>
          <span className="text-[13px] font-semibold tracking-tight text-foreground">Journal de prospection</span>
          <span className="rounded-full bg-rowhover px-2 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">{journal.length}</span>
          <ChevronDown className={cn("ml-auto h-4 w-4 text-faint transition-transform", journalOpen && "rotate-180")} />
        </button>
        {journalOpen && (
          <div className="mt-3 flex flex-col gap-0.5">
            {journal.length === 0 ? (
              <div className="px-2 py-3 text-center text-[12px] text-faint">Rien pour le moment. Chaque bouton cliqué laissera une trace ici.</div>
            ) : (
              journal.map(({ t, r }) => (
                <div key={t.id} className="flex items-baseline gap-2.5 rounded-md px-2 py-1.5 text-[11px] hover:bg-rowhover">
                  <span className="shrink-0 tabular-nums text-faint">
                    {fmtDay(t.date)}
                  </span>
                  <span className={cn("shrink-0 font-semibold", t.kind === "reponse" ? "text-signaltext" : "text-foreground")}>{KIND_LABELS[t.kind]}</span>
                  <span className="shrink-0 text-muted-foreground">{CANAL_LABELS[t.canal]}</span>
                  <span className="min-w-0 truncate text-muted-foreground">{r.brand}{r.person !== "—" ? ` · ${titleCase(r.person)}` : ""}</span>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      <MailComposer
        open={composerOpen}
        contact={composerContact}
        onClose={() => setComposerOpen(false)}
        onSent={(gmailId) => {
          if (composeFor) logTouch(composeFor, "email", undefined, gmailId ? `gm${gmailId}` : undefined);
        }}
      />
    </div>
  );
}
