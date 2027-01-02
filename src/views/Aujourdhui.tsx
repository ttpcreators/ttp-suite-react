import { RepereDemo } from "@/components/repere-demo";
import { useIsPhone } from "@/lib/iosUi";
import { BouleGrains } from "@/components/boule-grains";
import { texteAccords, vientDeLui } from "@/lib/assistant";
import { useAssistant } from "@/lib/useAssistant";
import { fmtDay } from "@/lib/dates";
import { traitRdv } from "@/lib/couleurRdv";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { TtpMail, TtpSpark } from "@/components/icons/ttp-icons";
import { createPortal } from "react-dom";
import { ArrowUpRight, Banknote, CalendarDays, Check, ChevronRight, Mail, Pencil, Plus, Sun, X } from "@/components/icons";
import { supabase } from "@/lib/supabase";
import { dbUpdate } from "@/lib/db";
import { TitreChamp } from "@/components/ui/titre-champ";
import { cn, titleCase } from "@/lib/utils";
import { useAppState, type AppState } from "@/lib/appState";
import { useLiveKey } from "@/lib/useLive";
import { getCache, isFromCopy, setCache } from "@/lib/viewCache";
import { useStickyState } from "@/lib/useStickyState";
import { useSearch } from "@/lib/search";
import { useCreators } from "@/lib/useCreators";
import { commissionMap } from "@/lib/commission";
import { notifyCreator } from "@/lib/push";
import { pushFinTache } from "@/lib/todoDemande";
import { proposerPrevenir } from "@/lib/prevenirCreateurEvent";
import { markActivityRead, useActivityEvents } from "@/lib/useActivityEvents";
import { cachetAmount, collabIdMissing } from "@/lib/collabLinks";
import { openLater } from "@/lib/openLater";
import { depotsEnAttente, type Depot } from "../../supabase/functions/_shared/depots.ts";
import { useAccords } from "@/components/equipe-accueil";
import { RangeePublications } from "@/components/publications-accueil";
import { requestIntent } from "@/lib/openIntent";
import { MesTaches, sousTitre, type TacheCarte } from "@/components/mes-taches";
import { aLaColonne, libelleResponsable, mesTaches, nomDe, type AvecResponsable, type Personne } from "@/lib/todoResponsable";
import { chargerPersonnes, prendre } from "@/lib/todoResponsableDb";
import { teamUserId } from "@/lib/team";
import { openCommandPalette } from "@/lib/commandPalette";
import { useRestrictedViews } from "@/lib/restrictedViews";
import { parseDueDate, rappelEcheanceEmail, relanceEmail, type RelanceInvoice, type Reminders } from "@/lib/relance";
import { useRelanceInvoices } from "@/lib/useRelanceInvoices";
import { useComptaDeclarations } from "@/lib/useComptaDeclarations";
import { setDeclared } from "@/lib/comptaDb";
import { useTodayMarks } from "@/lib/useTodayMarks";
import { LIEN_DEPOT, lienDuDepot } from "@/lib/contenuEnvoye";
import { ecouterRelanceNotee, ouvrirRelanceFacture } from "@/lib/factureRelance";
import { changerStatutFacture, lireFacture } from "@/lib/factureStatutDb";
import { writeTodoStatus } from "@/lib/todoStatus";
import { useMailUnread } from "@/lib/useMailUnread";
import { TONE_TEXT } from "@/lib/statusTone";
import {
  addDaysISO,
  buildToday,
  commissionRateFor,
  creatorShare,
  depotItems,
  explainDepot,
  eventISO,
  eventTypeLabel,
  parseTime,
  pointItems,
  firstActionable,
  needsAction,
  localISO,
  isHandled,
  handledToday,
  sectionsOf,
  type AujBrief,
  type AujCollab,
  type AujCollabStep,
  type AujDeadline,
  type AujEvent,
  type AujStatsCreator,
  type AujTodo,
  type InvDetailsLite,
  type SectionId,
  type TodayItem,
} from "@/lib/aujourdhui";
import { JOURNAL_KEY, type JournalEntry } from "@/lib/creatorTracking";
import { lireAvecPublication } from "../../supabase/functions/_shared/publication.ts";
import { buildAnticipation, collapseItems, contractTypeLabel, declarationDetail, groupSteps, inDays } from "@/lib/anticipation";
import { explainItem } from "@/lib/todayExplain";
import { ControleSection } from "@/components/controle-section";
import { CheminPaiement, PhraseDuJour } from "@/components/chemin-paiement";
import { AgendaDuJour, ChiffresCles, CollabsParEtape, type ChiffreCle, type RdvDuJour } from "@/components/accueil-blocs";
import { AlfredMark } from "@/components/ui/alfred-mark";
import { estMiseEnPageIphone } from "@/lib/appNative";
import { collabsParEtape, ETAPES_REFONTE, isInProgress } from "@/lib/collabs";
import { QuiAttend } from "@/components/qui-attend";
import { NouvellesEquipe } from "@/components/nouvelles";
import { EnvoisDuJour } from "@/components/envois-du-jour";
import type { MailPrefill } from "@/components/mail-tools";
import { PageHeaderRow } from "@/components/ui/page-header";
import { IconTile } from "@/components/ui/icon-tile";
import { StatusPill } from "@/components/ui/status-pill";
import { Kbd } from "@/components/ui/kbd";
import { Overlay } from "@/components/mobile/ios-sheet";
import { toast } from "@/components/ui/toast";
import { DessinRelief } from "@/components/ui/dessin-relief";
import { BlocAccueil, CarteCollabs, CarteObjectif, CarteRdv, TuileDuo } from "@/components/accueil-iphone";
import { parlerAlfred } from "@/components/parler-alfred";
import { formatEuro } from "@/lib/money";
import { resultatsMois } from "@/lib/apporteurs";
import { cheminPaiement, marquesDuJour, phraseCourte, phraseDuJour, type MarqueDevis, type Palier } from "@/lib/marquesDuJour";
import { useMarquesDuJour } from "@/lib/useMarquesDuJour";
import { useSetNavSub } from "@/lib/navSub";
import { haptic } from "@/lib/haptics";
import { LoadingFigures, LoadingPhrase, LoadingRows } from "@/components/ui/loading";

/**
 * « Aujourd'hui » : la journée de l'agence en une phrase, puis une liste d'actions triées par
 * urgence (marques à relancer : lib/marquesDuJour.ts, argent en retard, agenda, tâches, mails, demain), puis l'anticipation (« Cette semaine »,
 * « À anticiper » : lib/anticipation.ts). À droite (sous la liste sur mobile), « Du contact au
 * paiement », remplacé par l'inspecteur quand une ligne est choisie (feuille du bas sur mobile) et le clavier (J / K / E / R). Toutes les lignes viennent
 * des tables déjà lues par l'app, avec les mêmes requêtes ; la logique est dans
 * lib/aujourdhui.ts (testée), cette page ne fait qu'afficher et déclencher.
 */

/** Chargée au premier « Relancer » : l'accueil reste léger. */
const NewMailDialog = lazy(() => import("@/components/mail-tools").then((m) => ({ default: m.NewMailDialog })));

const go = (id: string) => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: id }));

/** Écran large (lg) : inspecteur à droite ; sinon feuille du bas. */
const lgMq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(min-width: 1024px)") : null;
function useIsLg(): boolean {
  return useSyncExternalStore(
    (fn) => {
      lgMq?.addEventListener("change", fn);
      return () => lgMq?.removeEventListener("change", fn);
    },
    () => !!lgMq?.matches,
    () => true,
  );
}

const longDate = (d: Date) => fmtDay(d);
const shortDate = (d: Date) => fmtDay(d);
const isoToDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** Sections repliables (« Voir les N autres »), état gardé sur l'appareil. */
const FOLDABLE: SectionId[] = ["marques", "week", "later"];
const FOLD = ["ouvert", "ferme"] as const;

/** Libellé du bouton principal de l'inspecteur. */
function primaryLabel(it: TodayItem): string {
  switch (it.kind) {
    case "relance":
      return "Envoyer la relance";
    case "todo":
      return "Terminer la tâche";
    case "event":
      return "Préparer dans le Planning";
    case "brief":
      return "Ouvrir le brief";
    case "mails":
      return "Trier les mails";
    case "echeance":
      // Pas encore échue : rien à relancer, la relance n'est qu'une action discrète.
      return "Ouvrir la facture";
    case "contrat":
      return "Voir dans Échéances";
    case "collab":
    case "publication":
      return "Ouvrir la collab";
    case "stats":
      return "Ouvrir le roster";
    case "depot":
      return (it.depot?.ids.length ?? 0) > 1 ? "Voir dans Documents" : "Ouvrir le fichier";
    case "declaration":
      return "Ouvrir la compta";
    case "tempsfort":
      return "Ouvrir le pipeline";
    case "point":
      return "Ouvrir sa fiche";
    case "marque":
      if (it.verb === "Classer") return "Classer en perdue";
      return it.marque?.raison === "immobile" ? (it.marque.email ? "Écrire à la marque" : "Ouvrir le pipeline") : it.marque?.raison === "devis" ? "Ouvrir les devis" : "Ouvrir les relances";
  }
}

// ─── Ligne ───────────────────────────────────────────────────────────────────

/** Ce qui se lit à droite sur ordinateur (heure, montant, retard), et devant le sous-titre sur téléphone. */
function Meta({ it, main }: { it: TodayItem; main: string }) {
  return (
    <>
      {/* Refonte : tout retard en rouge. */}
      {main && <span className={cn("font-medium tabular-nums", (it.lateDays ?? 0) > 0 ? "text-late" : it.metaMainTone ? TONE_TEXT[it.metaMainTone] : "text-foreground")}>{main}</span>}
      {main && it.metaSub ? " · " : null}
      {it.metaSub && <span className={cn("tabular-nums", it.metaTone ? TONE_TEXT[it.metaTone] : "text-muted-foreground")}>{it.metaSub}</span>}
    </>
  );
}

/** `principal` : la première ligne à faire, seule à porter le bouton bleu. */
function Row({ it, selected, principal, onSelect, onVerb }: { it: TodayItem; selected: boolean; principal: boolean; onSelect: () => void; onVerb: () => void }) {
  // « Aujourd'hui » et « Demain » sont déjà le titre de leur section.
  const main = (it.section === "today" && it.meta === "Aujourd'hui") || (it.section === "tomorrow" && it.meta === "Demain") ? "" : it.meta;
  const meta = !!(main || it.metaSub);
  return (
    <div
      role="option"
      aria-selected={selected}
      data-id={it.id}
      onClick={onSelect}
      className={cn("flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors sm:gap-4 sm:px-5", selected ? "bg-field" : "hover:bg-rowhover")}
    >
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-start gap-1.5">
          {it.priority && <span aria-label="Priorité haute" title="Priorité haute" className="mt-[7px] h-2 w-2 shrink-0 rounded-full bg-priority" />}
          {/* Deux lignes avant les « … » : le titre se lit en entier la plupart du temps. */}
          <span className="line-clamp-2 min-w-0 text-[14px] font-medium leading-snug text-foreground [overflow-wrap:anywhere]">{it.title}</span>
        </div>
        <div className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-muted-foreground sm:line-clamp-1 sm:text-[13px]">
          {meta && (
            <span className="sm:hidden">
              <Meta it={it} main={main} />
              {it.sub ? " · " : ""}
            </span>
          )}
          {it.sub}
        </div>
      </div>
      {meta && (
        <div className="hidden max-w-[40%] shrink-0 text-right text-[13px] leading-snug sm:block">
          <Meta it={it} main={main} />
        </div>
      )}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onVerb();
        }}
        className={cn(
          "inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-[12px] px-3 text-[13px] transition-colors max-sm:h-11",
          principal ? "bg-primary font-medium text-primary-foreground hover:opacity-90" : "border border-input bg-surface text-foreground hover:bg-rowhover",
        )}
      >
        {it.verb}
      </button>
    </div>
  );
}

// ─── Inspecteur ──────────────────────────────────────────────────────────────

function InfoRows({ rows }: { rows: [string, ReactNode][] }) {
  if (!rows.length) return null;
  return (
    <dl className="divide-y divide-border overflow-hidden rounded-[20px] bg-panel">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-center justify-between gap-3 px-4 py-3 text-[14px]">
          <dt className="shrink-0 text-muted-foreground"><TitreChamp>{k}</TitreChamp></dt>
          <dd className="min-w-0 truncate text-right font-medium tabular-nums text-foreground">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const secondaryBtn = "flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full bg-field px-3 text-[14px] font-medium text-foreground transition-colors hover:bg-rowhover";

type InspectorProps = {
  it: TodayItem;
  reminders: Reminders;
  details: Record<string, InvDetailsLite & { clientEmail?: string }>;
  rateFor: (creator: string | null) => number;
  draft: string | undefined;
  setDraft: (v: string | undefined) => void;
  busy: boolean;
  onPrimary: () => void;
  /** « Plus tard » : la ligne revient ce jour-là (« AAAA-MM-JJ »). */
  onSnooze: (until: string) => void;
  /** Marque du pipeline : la passer en Perdue (elle sort de la liste). */
  onClasser?: () => void;
  /** Marque à classer : écrire quand même (le bouton principal classe). */
  onEcrire?: () => void;
  /** « C'est fait » : pour tout ce que le bouton principal ne termine pas lui-même. */
  onHandled?: () => void;
  /** Déclaration URSSAF : « C'est déclaré », enregistré comme dans la page Compta (à la place de « C'est fait »). */
  onDeclared?: () => void;
  /** Facture pas encore échue : rappel en douceur, action discrète (lien sous les boutons). */
  onRappel?: () => void;
  /** « Payée » (facture en retard ou à échéance), après une confirmation légère : comme le badge de Facturation. */
  onPaid?: () => void;
  onClose: () => void;
  onOpenSource: () => void;
  /** Dépôt d'un créateur : ouvre un de ses fichiers (et le marque vu). */
  onOpenFile?: (id: string) => void;
};

function Inspector({ it, reminders, details, rateFor, draft, setDraft, busy, onPrimary, onSnooze, onClasser, onEcrire, onHandled, onDeclared, onRappel, onPaid, onClose, onOpenSource, onOpenFile }: InspectorProps) {
  const [editing, setEditing] = useState(false);
  // « Payée » demande une confirmation (c'est de l'argent) : la question remplace les boutons.
  const [askPaid, setAskPaid] = useState(false);
  // « Plus tard » : le choix du jour de retour remplace les boutons, comme « Payée ».
  const [askLater, setAskLater] = useState(false);
  const [laterDay, setLaterDay] = useState("");
  useEffect(() => {
    setEditing(false);
    setAskPaid(false);
    setAskLater(false);
    setLaterDay("");
  }, [it.id]);
  const today = localISO(new Date());
  const later = (until: string) => {
    setAskLater(false);
    onSnooze(until);
  };
  const iv = it.invoice;
  // Le brouillon de relance ne concerne que l'argent en retard (pas une échéance à venir).
  const mail = iv && it.kind === "relance" ? relanceEmail(iv, reminders[iv.id]?.count ?? 0) : null;

  // Ce que veut dire la ligne et quoi faire, en deux phrases (src/lib/todayExplain.ts).
  const explain = it.depot ? explainDepot(it.depot) : explainItem(it);
  let eyebrow = "";
  let rows: [string, ReactNode][] = [];
  let pill: ReactNode = null;
  if (iv) {
    eyebrow = `Facture #${iv.ref}`;
    const due = parseDueDate(iv.date);
    const rem = reminders[iv.id];
    const share = iv.creator ? creatorShare(iv.amount, details[iv.id], rateFor(iv.creator)) : null;
    rows = [
      ...(due ? [["Échéance", longDate(due)] as [string, ReactNode]] : []),
      ...(rem ? [["Dernière relance", `${shortDate(parseDueDate(rem.last) ?? new Date())} · ${rem.count} fois`] as [string, ReactNode]] : []),
      ...(share ? [[`Part de ${titleCase(iv.creator).split(" ")[0]}`, formatEuro(share.reversal)] as [string, ReactNode]] : []),
    ];
    if (it.lateDays) pill = <StatusPill tone="late" size="md">En retard de {it.lateDays} jour{it.lateDays > 1 ? "s" : ""}</StatusPill>;
    if (it.kind === "echeance" && it.daysLeft != null) pill = <StatusPill tone="progress" size="md">Échéance {inDays(it.daysLeft)}</StatusPill>;
  } else if (it.contract) {
    const c = it.contract;
    eyebrow = "Contrat à renouveler";
    rows = [
      ["Créateur", titleCase(c.creator)],
      ["Type", contractTypeLabel(c.type)],
      ...(parseDueDate(c.start) ? [["Début", longDate(parseDueDate(c.start)!)] as [string, ReactNode]] : []),
      ["Fin", longDate(isoToDate(c.end))],
      ["Durée", `${c.months} mois`],
    ];
    pill = <StatusPill tone="wait" size="md">{(it.daysLeft ?? 0) < 0 ? `Expiré depuis ${-(it.daysLeft ?? 0)} j` : `Expire ${inDays(it.daysLeft ?? 0)}`}</StatusPill>;
  } else if (it.collab) {
    const c = it.collab;
    eyebrow = "Collab à faire avancer";
    rows = [
      ...(c.brand ? [["Marque", c.brand] as [string, ReactNode]] : []),
      ...(c.creator ? [["Créateur", titleCase(c.creator)] as [string, ReactNode]] : []),
      ["Étape", c.stepLabel],
      ["Sur cette étape depuis", `${c.staleDays} j`],
    ];
    pill = <StatusPill tone="wait" size="md">Sans changement depuis {c.staleDays} j</StatusPill>;
  } else if (it.publication) {
    const c = it.publication;
    eyebrow = "Publication";
    rows = [
      ...(c.brand ? [["Marque", c.brand] as [string, ReactNode]] : []),
      ...(c.creator ? [["Créateur", titleCase(c.creator)] as [string, ReactNode]] : []),
      ["Date", longDate(isoToDate(c.le))],
      ["Étape", c.stepLabel],
    ];
    pill = <StatusPill tone={it.metaTone ?? "progress"} size="md">{(it.daysLeft ?? 0) < 0 ? `Prévue il y a ${-(it.daysLeft ?? 0)} j` : `À publier ${inDays(it.daysLeft ?? 0)}`}</StatusPill>;
  } else if (it.marque) {
    const m = it.marque;
    eyebrow = it.verb === "Classer" ? "Marque sans réponse" : "Marque à relancer";
    rows = [
      ...(m.personne ? [["Contact", m.personne] as [string, ReactNode]] : []),
      ...(m.email ? [["Mail", m.email] as [string, ReactNode]] : []),
      ...(m.createur ? [["Créateur proposé", m.createur] as [string, ReactNode]] : []),
    ];
    pill = <StatusPill tone="wait" size="md">{it.sub}</StatusPill>;
  } else if (it.tempsFort) {
    const t = it.tempsFort;
    eyebrow = "Temps fort de l'année";
    rows = [
      ["Date", t.date ? longDate(isoToDate(t.date)) : "À vérifier"],
      ["À proposer", `${shortDate(isoToDate(t.du))} au ${shortDate(isoToDate(t.au))}`],
      ["Marques", t.marques],
    ];
  } else if (it.declaration) {
    const d = declarationDetail(it.declaration, it.daysLeft ?? 0);
    eyebrow = d.eyebrow;
    rows = d.rows;
    pill = <StatusPill tone={d.pill.tone} size="md">{d.pill.text}</StatusPill>;
  } else if (it.kind === "stats") {
    const names = it.staleCreators ?? [];
    eyebrow = "Stats du mois";
    rows = names.map((n) => [n, "à mettre à jour"] as [string, ReactNode]);
    pill = <StatusPill tone="wait" size="md">Avant la fin du mois</StatusPill>;
  } else if (it.todo) {
    const t = it.todo;
    eyebrow = "Tâche";
    const subs = t.subtasks ?? [];
    rows = [
      ["Échéance", parseDueDate(t.due) ? longDate(parseDueDate(t.due)!) : "Aujourd'hui"],
      ["Pour", t.creator ? titleCase(t.creator) : "Agence"],
      ...(t.priority ? [["Priorité", titleCase(t.priority)] as [string, ReactNode]] : []),
      ...(subs.length ? [["Sous-tâches", `${subs.filter((s) => s.done).length} / ${subs.length}`] as [string, ReactNode]] : []),
    ];
    pill = it.lateDays ? (
      <StatusPill tone="wait" size="md">{it.lateDays} j de retard</StatusPill>
    ) : it.daysLeft != null && it.daysLeft > 0 ? (
      <StatusPill tone="progress" size="md">Pour {it.daysLeft === 1 ? "demain" : `le ${shortDate(isoToDate(it.dateISO ?? ""))}`}</StatusPill>
    ) : (
      <StatusPill tone="progress" size="md">Pour aujourd'hui</StatusPill>
    );
  } else if (it.event) {
    const e = it.event;
    eyebrow = eventTypeLabel(e.type);
    const iso = eventISO(e, new Date());
    rows = [
      ...(iso ? [["Date", longDate(isoToDate(iso))] as [string, ReactNode]] : []),
      ...(e.time && e.time !== "—" ? [["Heure", e.time] as [string, ReactNode]] : []),
      ...(e.who ? [["Avec", titleCase(e.who)] as [string, ReactNode]] : []),
    ];
    if (it.metaSub && it.section === "today") pill = <StatusPill tone="progress" size="md">{it.metaSub}</StatusPill>;
  } else if (it.brief) {
    const b = it.brief;
    eyebrow = "Brief";
    rows = [
      ...(b.brand ? [["Marque", b.brand] as [string, ReactNode]] : []),
      ...(b.creator ? [["Créateur", titleCase(b.creator)] as [string, ReactNode]] : []),
      ...(b.deliverables ? [["Livrables", b.deliverables] as [string, ReactNode]] : []),
      ...(parseDueDate(b.due) ? [["Échéance", longDate(parseDueDate(b.due)!)] as [string, ReactNode]] : []),
    ];
    pill = <StatusPill tone="info" size="md">Échéance {it.metaSub}</StatusPill>;
  } else if (it.depot) {
    const g = it.depot;
    eyebrow = "Envoyé par le créateur";
    rows = [
      ["Créateur", titleCase(g.creator) || "Créateur"],
      ...(g.brand ? [["Collab", g.brand] as [string, ReactNode]] : []),
      ["Envoyé le", longDate(new Date(g.dernier))],
    ];
    if ((it.lateDays ?? 0) >= 3) pill = <StatusPill tone="wait" size="md">Sans suite depuis {it.lateDays} j</StatusPill>;
  } else if (it.kind === "mails") {
    eyebrow = "Boîte de réception";
    rows = it.sub.split(" · ").map((s) => {
      const i = s.lastIndexOf(" ");
      return [s.slice(0, i), s.slice(i + 1)] as [string, ReactNode];
    });
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1">
        <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-muted-foreground">{eyebrow}</span>
        <button type="button" onClick={onOpenSource} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground" aria-label="Ouvrir la page" title="Ouvrir la page">
          <ArrowUpRight className="h-4 w-4" />
        </button>
        <button type="button" onClick={onClose} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-field text-muted-foreground transition-colors hover:text-foreground" aria-label="Fermer" title="Fermer">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        <h2 className="mt-3 text-[22px] font-medium leading-tight tracking-[-0.01em] text-foreground [overflow-wrap:anywhere]">{it.title}</h2>
        {it.amount != null && <div className="mt-1 text-[38px] font-normal leading-none tracking-num tabular-nums text-foreground">{formatEuro(it.amount)}</div>}
        {pill && <div className="mt-3">{pill}</div>}
        {explain && (
          <div className="mt-4 space-y-3 rounded-[20px] bg-field p-4 text-[14px] leading-relaxed">
            <div>
              <div className="text-[12.5px] font-medium text-muted-foreground">Ce que ça veut dire</div>
              <p className="mt-0.5 text-foreground">{explain.meaning}</p>
            </div>
            <div>
              <div className="text-[12.5px] font-medium text-muted-foreground">À faire</div>
              <p className="mt-0.5 text-foreground">{explain.action}</p>
            </div>
          </div>
        )}
        {rows.length > 0 && <div className="mt-5"><InfoRows rows={rows} /></div>}
        {it.depot && onOpenFile && (
          <ul className="mt-4 divide-y divide-border overflow-hidden rounded-[20px] bg-panel">
            {it.depot.ids.map((id, i) => (
              <li key={id}>
                <button type="button" onClick={() => onOpenFile(id)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-[14px] transition-colors hover:bg-rowhover">
                  <span className="min-w-0 truncate font-medium text-foreground">{it.depot?.noms[i] ?? "Fichier"}</span>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {mail && (
          <div className="mt-4 rounded-[20px] border border-border p-4">
            <div className="flex items-center gap-1.5">
              <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[13.5px] font-medium text-primary">
                <TtpSpark className="h-3.5 w-3.5 shrink-0" /> Relance préparée
              </span>
              {/* « Modifier » vit ici, avec le texte qu'il change (la rangée du bas garde Payée, C'est fait, Demain). */}
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="-my-2 -mr-2 flex h-11 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground sm:h-8"
              >
                {editing ? <><Check className="h-3.5 w-3.5" /> Terminé</> : <><Pencil className="h-3.5 w-3.5" /> Modifier</>}
              </button>
            </div>
            <div className="mt-1 truncate text-[13px] text-muted-foreground">Objet : {mail.subject}</div>
            {editing ? (
              <textarea
                value={draft ?? mail.body}
                onChange={(e) => setDraft(e.target.value)}
                rows={10}
                aria-label="Texte de la relance"
                className="mt-2 w-full resize-y rounded-[16px] bg-field p-3 text-[14px] leading-relaxed text-foreground outline-none focus:ring-2 focus:ring-ring/30"
              />
            ) : (
              <p className="mt-2 whitespace-pre-line text-[14px] leading-relaxed text-foreground">{draft ?? mail.body}</p>
            )}
          </div>
        )}
      </div>

      {askPaid && onPaid && iv ? (
        <div className="shrink-0 pt-3">
          <div className="rounded-[20px] bg-field p-4">
            <p className="text-[15px] font-medium text-foreground">La marque a payé ?</p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">
              La facture #{iv.ref} passe en payée, comme dans Facturation.{iv.creator ? " Le créateur est prévenu si un versement lui revient." : ""}
            </p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => setAskPaid(false)} className={cn(secondaryBtn, "bg-surface")}>
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  setAskPaid(false);
                  onPaid();
                }}
                disabled={busy}
                className="flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary px-3 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                <Check className="h-4 w-4 shrink-0" /> Confirmer
              </button>
            </div>
          </div>
        </div>
      ) : askLater ? (
        <div className="shrink-0 pt-3">
          <div className="rounded-[20px] bg-field p-4">
            <p className="text-[15px] font-medium text-foreground">Elle revient quand ?</p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">La ligne sort de la liste jusqu'à ce jour-là.</p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {(
                [
                  ["Demain", 1],
                  ["1 semaine", 7],
                  ["1 mois", 30],
                ] as const
              ).map(([label, n]) => (
                <button key={label} type="button" onClick={() => later(addDaysISO(today, n))} className={cn(secondaryBtn, "bg-surface px-1")}>
                  <span className="whitespace-nowrap">{label}</span>
                </button>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                type="date"
                aria-label="Autre jour"
                min={addDaysISO(today, 1)}
                value={laterDay}
                onChange={(e) => setLaterDay(e.target.value)}
                className="h-11 min-w-0 flex-1 rounded-full bg-surface px-4 text-[14px] text-foreground"
              />
              <button
                type="button"
                disabled={!(laterDay > today)}
                onClick={() => later(laterDay)}
                className="flex h-11 shrink-0 items-center justify-center rounded-full bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                OK
              </button>
            </div>
            <button type="button" onClick={() => setAskLater(false)} className="mx-auto mt-2 flex rounded-full px-3 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground">
              Annuler
            </button>
          </div>
        </div>
      ) : (
      <div className="shrink-0 space-y-2 pt-3">
        <button
          type="button"
          onClick={onPrimary}
          disabled={busy}
          className="flex h-12 w-full items-center justify-center rounded-full bg-primary px-4 text-[15px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {primaryLabel(it)}
        </button>
        <div className="flex gap-2">
          {onPaid && iv && (
            <button type="button" onClick={() => setAskPaid(true)} disabled={busy} className={cn(secondaryBtn, "disabled:opacity-60")}>
              <Banknote className="h-4 w-4 shrink-0" /> <span className="whitespace-nowrap">Payée</span>
            </button>
          )}
          {onHandled && (
            <button type="button" onClick={onHandled} className={secondaryBtn}>
              <Check className="h-4 w-4 shrink-0" /> <span className="whitespace-nowrap">C'est fait</span>
            </button>
          )}
          {onDeclared && (
            <button type="button" onClick={onDeclared} disabled={busy} className={`${secondaryBtn} disabled:opacity-60`}>
              <Check className="h-4 w-4 shrink-0" /> <span className="whitespace-nowrap">C'est déclaré</span>
            </button>
          )}
          {onClasser && it.verb !== "Classer" && (
            <button type="button" onClick={onClasser} disabled={busy} className={cn(secondaryBtn, "disabled:opacity-60")}>
              <span className="whitespace-nowrap">Classer</span>
            </button>
          )}
          <button type="button" onClick={() => setAskLater(true)} className={secondaryBtn}>
            <span className="whitespace-nowrap">Plus tard</span>
          </button>
        </div>
        {onEcrire && (
          <button type="button" onClick={onEcrire} className="mx-auto flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground">
            <TtpMail className="h-3.5 w-3.5" /> Écrire quand même
          </button>
        )}
        {mail && <p className="text-center text-[12.5px] text-muted-foreground">Tu la relis avant l'envoi. Elle est notée une fois partie.</p>}
        {onRappel && (
          <button type="button" onClick={onRappel} className="mx-auto flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground">
            <TtpMail className="h-3.5 w-3.5" /> Écrire un rappel
          </button>
        )}
      </div>
      )}
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export function Aujourdhui() {
  const restricted = useRestrictedViews();
  const money = !restricted.includes("relances");
  // « Payée » : seulement pour qui peut changer le statut d'une facture dans Facturation.
  const canPay = !restricted.includes("facturation");
  const canAgent = !restricted.includes("agent");
  const canPipeline = !restricted.includes("prospection");
  const setNavSub = useSetNavSub();
  const live = useLiveKey();
  const { setQuery } = useSearch();
  const creators = useCreators();
  const { data: app } = useAppState<AppState>();
  const { invoices: readInvoices } = useRelanceInvoices(money);
  // Factures passées « Payée » ici : sorties de la liste tout de suite, sans attendre la relecture.
  const [paidHere, setPaidHere] = useState<ReadonlySet<string>>(() => new Set());
  const invoices = useMemo(
    () => (readInvoices && paidHere.size ? readInvoices.map((iv) => (paidHere.has(iv.id) ? { ...iv, status: "payee" } : iv)) : readInvoices),
    [readInvoices, paidHere],
  );
  // Déclarations URSSAF à faire (mêmes chiffres que la page Compta), pour ceux qui voient Compta.
  const pendingDeclarations = useComptaDeclarations(money && !restricted.includes("compta"));
  // « C'est déclaré » touchés ici, pas encore relus dans le blob : la ligne part tout de suite.
  // Un nouveau `comptaSettings` relu porte déjà la déclaration (ou son annulation dans Compta).
  const [declaredNow, setDeclaredNow] = useState<Record<string, true>>({});
  const rawCompta = app?.comptaSettings;
  useEffect(() => setDeclaredNow({}), [rawCompta]);
  const declarations = useMemo(
    () => pendingDeclarations?.filter((d) => !declaredNow[`${d.kind}:${d.period}`]) ?? null,
    [pendingDeclarations, declaredNow],
  );
  const mails = useMailUnread();
  const accords = useAccords(canAgent && estMiseEnPageIphone());
  const assistant = useAssistant();

  // Mêmes requêtes que To-do, Planning (agenda) et Aperçu (briefs).
  const [todos, setTodos] = useState<AujTodo[] | null>(() => getCache<AujTodo[]>("todos"));
  const [personnes, setPersonnes] = useState<Personne[]>([]);
  useEffect(() => {
    void chargerPersonnes().then(setPersonnes);
  }, []);
  const [events, setEvents] = useState<AujEvent[] | null>(() => getCache<AujEvent[]>("aujourdhui:events"));
  const [briefs, setBriefs] = useState<AujBrief[] | null>(() => getCache<AujBrief[]>("aujourdhui:briefs"));
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    let alive = true;
    Promise.all([
      supabase.from("todos").select("*").order("sort_order"),
      supabase.from("events").select("id,day,date,time,title,type,who,description").or("deleted.is.null,deleted.eq.false").order("sort_order"),
      supabase.from("briefs").select("id,brand,creator,deliverables,due,status").order("sort_order"),
    ])
      .then(([td, ev, br]) => {
        if (!alive) return;
        // Rafraîchissement raté : on garde ce qui est affiché.
        if (td.error || ev.error || br.error) {
          setLoadError(true);
          return;
        }
        setLoadError(false);
        const t = (td.data as AujTodo[]) ?? [];
        const e = (ev.data as AujEvent[]) ?? [];
        const b = (br.data as AujBrief[]) ?? [];
        setCache("todos", t);
        setCache("aujourdhui:events", e);
        setCache("aujourdhui:briefs", b);
        setTodos(t);
        setEvents(e);
        setBriefs(b);
      })
      .catch(() => alive && setLoadError(true));
    return () => {
      alive = false;
    };
  }, [live]);

  // Anticipation (à part, sans bloquer la journée) : mêmes requêtes que Collabs (collabs +
  // historique `collab_steps`) et Roster (`creators.stats_month`). Une lecture ratée garde
  // ce qui est affiché ; rien de lu = pas de ligne, jamais d'erreur à l'écran.
  const [collabs, setCollabs] = useState<AujCollab[] | null>(() => getCache<AujCollab[]>("aujourdhui:collabs"));
  const [collabSteps, setCollabSteps] = useState<AujCollabStep[] | null>(() => getCache<AujCollabStep[]>("aujourdhui:collabSteps"));
  const [statsCreators, setStatsCreators] = useState<AujStatsCreator[] | null>(() => getCache<AujStatsCreator[]>("aujourdhui:statsCreators"));
  useEffect(() => {
    let alive = true;
    Promise.all([
      lireAvecPublication("id,brand,creator,step,status,updated_at,cachet,created_at", (cols) => supabase.from("collabs").select(cols).order("sort_order")),
      supabase.from("collab_steps").select("collab_id,step,reached_at").order("reached_at"),
      supabase.from("creators").select("name,status,stats_month").order("sort_order"),
    ])
      .then(([co, st, cr]) => {
        if (!alive) return;
        if (!co.error) {
          const list = (co.data as unknown as AujCollab[]) ?? [];
          setCache("aujourdhui:collabs", list);
          setCollabs(list);
        }
        if (!st.error) {
          const list = (st.data as AujCollabStep[]) ?? [];
          setCache("aujourdhui:collabSteps", list);
          setCollabSteps(list);
        }
        if (!cr.error) {
          const list = (cr.data as AujStatsCreator[]) ?? [];
          setCache("aujourdhui:statsCreators", list);
          setStatsCreators(list);
        }
      })
      .catch(() => {
        /* réseau : on garde l'anticipation déjà affichée */
      });
    return () => {
      alive = false;
    };
  }, [live]);
  const stepsByCollab = useMemo(() => groupSteps(collabSteps), [collabSteps]);

  // « Les créateurs attendent » (constat W5) : dépôts des créateurs (contenu, facture, stats)
  // dont le repère « document » n'est pas lu et que la collab n'a pas suivis
  // (supabase/functions/_shared/depots.ts). Avec `collab_id` si la colonne existe (SQL 2026-11-27).
  const [depots, setDepots] = useState<Depot[] | null>(() => getCache<Depot[]>("aujourdhui:depots"));
  useEffect(() => {
    let alive = true;
    const cols = "id,name,type,creator,path,created_at";
    const read = (c: string) =>
      supabase.from("documents").select(c).like("path", "creator-uploads/%").in("type", ["contenu", "facture", "stats"]).order("created_at", { ascending: false }).limit(200);
    void (async () => {
      let r = await read(`${cols},collab_id`);
      if (r.error && collabIdMissing(r.error)) r = await read(cols);
      if (!alive || r.error) return;
      const list = (r.data as unknown as Depot[]) ?? [];
      setCache("aujourdhui:depots", list);
      setDepots(list);
    })();
    return () => {
      alive = false;
    };
  }, [live]);
  const activity = useActivityEvents("agency");
  const docsNonLus = useMemo(() => new Set(activity.events.filter((e) => e.object_type === "document").map((e) => e.object_id)), [activity.events]);

  // Relances : copie locale après une relance, jusqu'au prochain blob live.
  const [localRem, setLocalRem] = useState<Reminders | null>(null);
  const liveRem = app?.invoiceReminders;
  useEffect(() => setLocalRem(null), [liveRem]);
  // Relance envoyée depuis la fenêtre de relance (components/facture-relance.tsx) : comptée tout de suite ici.
  useEffect(() => ecouterRelanceNotee(setLocalRem), []);
  const reminders: Reminders = useMemo(() => localRem ?? ((liveRem as Reminders | undefined) ?? {}), [localRem, liveRem]);
  const details = (app?.invoiceDetails as Record<string, InvDetailsLite & { clientEmail?: string }> | undefined) ?? {};
  const legacyRates = (app?.creatorCommission as Record<string, number> | undefined) ?? {};
  const roster = useMemo(() => commissionMap(creators), [creators]);
  const rateFor = (creator: string | null) => commissionRateFor(creator, roster, legacyRates);

  // « Demain » et « C'est fait » : gardés pour le compte connecté, sur tous ses appareils
  // (table today_marks, copie sur l'appareil en repli : lib/useTodayMarks.ts). Chacun sa liste.
  const marks = useTodayMarks("agence");
  const { snoozed, handled } = marks;
  // L'heure courante, rafraîchie à chaque tick (le « dans 5 h » reste juste).
  const [now, setNow] = useState(() => new Date());
  useEffect(() => setNow(new Date()), [live, snoozed, localRem]);

  const built = useMemo(
    () => buildToday({ invoices, reminders, todos, events, briefs, mails, snoozed, money, now }),
    [invoices, reminders, todos, events, briefs, mails, snoozed, money, now],
  );
  // « C'est fait » : caché pour la journée, compté dans « déjà faites ».
  const todayISO = localISO(now);
  const items = useMemo(() => built.items.filter((it) => !isHandled(handled, it.id, todayISO)), [built.items, handled, todayISO]);
  const done = useMemo(() => [...built.done, ...handledToday(handled, todayISO)], [built.done, handled, todayISO]);

  // Échéances de contrats : blob agence, seulement si la page Échéances est ouverte à ce profil.
  const canContracts = !restricted.includes("echeances");
  const contracts = canContracts ? ((app?.contractDeadlines as AujDeadline[] | undefined) ?? null) : null;
  const aheadAll = useMemo(
    () =>
      buildAnticipation({
        todos,
        events,
        briefs,
        invoices: money ? invoices : null,
        contracts: Array.isArray(contracts) ? contracts : null,
        collabs,
        collabSteps: stepsByCollab,
        statsCreators,
        declarations,
        tempsForts: canPipeline,
        snoozed,
        now,
      }),
    [todos, events, briefs, money, invoices, contracts, collabs, stepsByCollab, statsCreators, declarations, canPipeline, snoozed, now],
  );
  // « C'est fait » retire aussi une ligne d'anticipation (contrat, collab, stats, rendez-vous…)
  // pour la journée, comme les lignes du jour : sinon le bouton ne fait rien de visible.
  const ahead = useMemo(() => aheadAll.filter((it) => !isHandled(handled, it.id, todayISO)), [aheadAll, handled, todayISO]);

  // « À corriger » ne répète pas une collab déjà dans « Collabs à faire avancer » (même cachée par « C'est fait »).
  const stuckCollabs = useMemo(() => new Set(aheadAll.flatMap((i) => (i.kind === "collab" && i.collab ? [i.collab.id] : []))), [aheadAll]);

  const waiting = useMemo(
    () =>
      depotItems(
        depotsEnAttente({
          depots: depots ?? [],
          nonLus: docsNonLus,
          collabs,
          steps: collabSteps,
          payouts: money ? ((app?.creatorPayouts as Record<string, unknown> | undefined) ?? null) : null,
        }),
        snoozed,
        now,
      ),
    [depots, docsNonLus, collabs, collabSteps, money, app, snoozed, now],
  );

  // Points prévus avec un créateur (journal d'accompagnement de sa fiche) : le jour dit, puis tant
  // qu'aucun échange n'est noté. « C'est fait » cache la ligne pour la journée, comme les autres.
  const points = useMemo(
    () => pointItems(creators, (app?.[JOURNAL_KEY] as Record<string, JournalEntry[]> | undefined) ?? {}, snoozed, now).filter((it) => !isHandled(handled, it.id, todayISO)),
    [creators, app, snoozed, now, handled, todayISO],
  );

  // Marques classées perdues ici, pas encore relues : sorties de la liste tout de suite.
  const [classees, setClassees] = useState<ReadonlySet<string>>(() => new Set());
  // Marques à relancer (lib/marquesDuJour.ts) : devis sans réponse, relances de prospection, pipeline immobile.
  const { prospects, contacts: fichesMarques, sequences } = useMarquesDuJour(canPipeline);
  const marques = useMemo(
    () =>
      marquesDuJour({
        prospects,
        contacts: fichesMarques,
        sequences,
        devis: canPay && Array.isArray(app?.quotes) ? (app.quotes as MarqueDevis[]) : null,
        snoozed,
        today: todayISO,
        now: now.getTime(),
      }).filter((it) => !isHandled(handled, it.id, todayISO) && !(it.marque?.prospectId && classees.has(it.marque.prospectId))),
    [prospects, fichesMarques, sequences, canPay, app, snoozed, todayISO, now, handled, classees],
  );

  // Les tâches déjà dans « Mes tâches › À faire » ne sont pas relistées dessous (tour visuel du 22/12).
  const dansMesTaches = useMemo(() => {
    const rows = (todos ?? []) as (AujTodo & AvecResponsable)[];
    if (!rows.some(aLaColonne)) return null;
    return new Set(mesTaches(rows, teamUserId()).aFaire.map((t) => `todo:${t.id}`));
  }, [todos]);
  const complet = useMemo(() => [...marques, ...items, ...points, ...waiting, ...ahead], [marques, items, points, waiting, ahead]);
  const all = useMemo(() => complet.filter((it) => !dansMesTaches?.has(it.id)), [complet, dansMesTaches]);
  const sections = useMemo(() => sectionsOf(all, now), [all, now]);
  // Marques, « Cette semaine » et « À anticiper » : repliées par défaut quand elles sont longues.
  const [marquesFold, setMarquesFold] = useStickyState("aujourdhui:marques", FOLD, "ferme");
  const [weekFold, setWeekFold] = useStickyState("aujourdhui:semaine", FOLD, "ferme");
  const [laterFold, setLaterFold] = useStickyState("aujourdhui:anticiper", FOLD, "ferme");
  const foldOf = useCallback((id: SectionId) => (id === "marques" ? marquesFold : id === "week" ? weekFold : laterFold), [marquesFold, weekFold, laterFold]);
  const toggleFold = (id: SectionId) => (id === "marques" ? setMarquesFold : id === "week" ? setWeekFold : setLaterFold)(foldOf(id) === "ouvert" ? "ferme" : "ouvert");
  const shownSections = useMemo(
    () =>
      sections.map((s) => {
        const { shown, hidden } = FOLDABLE.includes(s.id) ? collapseItems(s.items, foldOf(s.id) === "ouvert") : { shown: s.items, hidden: 0 };
        return { ...s, shown, hidden };
      }),
    [sections, foldOf],
  );
  // J / K parcourent les lignes affichées (une section repliée cache les suivantes).
  const flat = useMemo(() => shownSections.flatMap((s) => s.shown), [shownSections]);
  const [raccourcis, setRaccourcis] = useState(false);

  // Sélection (inspecteur) + feuille du bas sur mobile.
  const isLg = useIsLg();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const lastIndex = useRef(0);
  const selected = flat.find((i) => i.id === selectedId) ?? null;
  // Vrai dès que l'utilisateur a choisi une ligne lui-même (clic, J/K).
  const pickedByUser = useRef(false);
  // La fiche ne s'ouvre plus d'office (5 déc. 2026) : sans ligne choisie, la colonne de droite
  // montre « Du contact au paiement » ; un clic sur une ligne ouvre sa fiche.
  useEffect(() => {
    const i = flat.findIndex((x) => x.id === selectedId);
    if (i >= 0) {
      lastIndex.current = i;
      return;
    }
    // La ligne traitée disparaît : on passe à la suivante qui demande un geste (comme une boîte
    // mail), sinon le panneau se ferme (jamais sur une facture pas encore échue).
    if (selectedId) setSelectedId(firstActionable(flat.slice(lastIndex.current))?.id ?? null);
  }, [flat, selectedId]);
  useEffect(() => {
    if (!selected) setSheetOpen(false);
  }, [selected]);

  const listRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const select = useCallback(
    (id: string, openSheet: boolean) => {
      pickedByUser.current = true;
      setSelectedId(id);
      if (openSheet && !isLg) setSheetOpen(true);
      // Garde la ligne visible pendant la navigation au clavier.
      requestAnimationFrame(() => listRef.current?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" }));
    },
    [isLg],
  );

  // Brouillons de relance modifiés (par facture).
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const doHandled = (it: TodayItem) => {
    marks.markDone(it.id, it.title);
    toast("C'est fait ✓");
  };
  const undoHandled = (id: string) => {
    marks.unmarkDone(id);
    toast("Remis dans la liste");
  };

  // « C'est déclaré » : même geste que la page Compta (entrée de `comptaSettings`, pour tous les
  // appareils et pour Alfred). La ligne part tout de suite ; elle revient si l'écriture échoue.
  // « Annuler » reste dans la page Compta.
  const declare = async (it: TodayItem) => {
    const d = it.declaration;
    if (!d || busy) return;
    haptic("succes"); // avant le premier await (iPhone)
    const key = `${d.kind}:${d.period}`;
    setBusy(true);
    setDeclaredNow((m) => ({ ...m, [key]: true }));
    const ok = await setDeclared(d.kind, d.period, true);
    setBusy(false);
    if (!ok) {
      setDeclaredNow(({ [key]: _drop, ...rest }) => rest);
      haptic("erreur");
      toast("Erreur, déclaration non enregistrée. Réessaie");
      return;
    }
    toast("Déclaration enregistrée ✓");
  };

  const doSnooze = (it: TodayItem, until: string) => {
    marks.snoozeUntil(it.id, until);
    toast(until === addDaysISO(localISO(new Date()), 1) ? "Reporté à demain" : `Reportée au ${shortDate(isoToDate(until))}`);
  };

  // « Classer » : la marque passe en Perdue dans le pipeline, comme dans Collabs › Négociations.
  // La ligne part tout de suite ; elle revient si l'écriture échoue. « Annuler » remet l'étape.
  const remettre = (id: string) =>
    setClassees((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });
  const classer = async (it: TodayItem) => {
    const m = it.marque;
    if (!m?.prospectId || busy) return;
    const id = m.prospectId;
    const avant = m.stage ?? "Contact";
    haptic("succes"); // avant le premier await (iPhone)
    setBusy(true);
    setClassees((s) => new Set(s).add(id));
    const ok = await dbUpdate("prospects", id, { stage: "Perdu" });
    setBusy(false);
    if (!ok) {
      remettre(id);
      haptic("erreur");
      return toast("Non enregistré, réessaie");
    }
    toast(`${m.brand} : classée perdue`, {
      action: {
        label: "Annuler",
        onClick: () =>
          void dbUpdate("prospects", id, { stage: avant }).then((back) => {
            if (back) remettre(id);
            toast(back ? `${m.brand} : remise dans le pipeline` : "Non enregistré, réessaie");
          }),
      },
    });
  };

  // Même fenêtre que Relances et la palette : la relance part de la boîte de l'agence (délai
  // « Annuler l'envoi ») et n'est comptée qu'une fois partie (components/facture-relance.tsx).
  const sendRelance = (it: TodayItem) => {
    const iv = it.invoice;
    if (!iv) return;
    const { subject, body } = relanceEmail(iv, reminders[iv.id]?.count ?? 0);
    ouvrirRelanceFacture({ invoice: iv, genre: "relance", subject, body: drafts[iv.id] || body });
  };

  // Facture pas encore échue : rappel doux, même fenêtre (rien n'est noté comme relance).
  const sendRappel = (it: TodayItem) => {
    const iv = it.invoice;
    if (!iv) return;
    const due = parseDueDate(iv.date);
    const { subject, body } = rappelEcheanceEmail(iv, due ? fmtDay(due) : "prévue");
    ouvrirRelanceFacture({ invoice: iv, genre: "rappel", subject, body });
  };

  // « Payée » : exactement le badge de statut de Facturation (changerStatutFacture : statut,
  // « ton versement arrive » au créateur, collab à « Paiement marque reçu »). Le statut est
  // relu en base juste avant : une facture déjà payée, annulée ou redevenue brouillon ne bouge pas.
  const markPaid = async (it: TodayItem) => {
    const iv = it.invoice;
    if (!iv || busy || !canPay) return;
    haptic("succes");
    setBusy(true);
    const f = await lireFacture(iv.id);
    const hide = () => {
      setPaidHere((prev) => new Set(prev).add(iv.id));
      const cached = getCache<RelanceInvoice[]>("relanceInvoices");
      if (cached) setCache("relanceInvoices", cached.map((x) => (x.id === iv.id ? { ...x, status: "payee" } : x)));
    };
    if (!f) {
      setBusy(false);
      return toast("Lecture impossible, réessaie");
    }
    if (f === "absente") {
      setBusy(false);
      return toast(`Facture ${iv.ref} introuvable : rien n'a changé`);
    }
    if (f.status === "payee") {
      setBusy(false);
      hide();
      return toast(`Facture ${iv.ref} déjà payée`);
    }
    if (f.status === "annulee" || f.status === "brouillon") {
      setBusy(false);
      return toast(`Facture ${iv.ref} ${f.status === "annulee" ? "annulée" : "en brouillon"} : rien n'a changé`);
    }
    const collabModes = (app?.collabCashMode as Record<string, string> | undefined) ?? {};
    const facture = { id: iv.id, ref: f.ref, before: f.status, creator: f.creator, party: f.party, kind: details[iv.id]?.kind, collabId: f.collab_id };
    const ok = await changerStatutFacture(facture, "payee", collabModes, (m) => toast(m));
    setBusy(false);
    if (!ok) return toast("Statut non enregistré, réessaie");
    hide();
    toast(`Facture ${iv.ref} : Payée`);
  };

  const finishTodo = async (it: Pick<TodayItem, "todo">) => {
    const t = it.todo;
    if (!t || busy) return;
    haptic("succes");
    setBusy(true);
    const saved = await writeTodoStatus(t.id, "Fait");
    setBusy(false);
    if (!saved) {
      toast("Statut non enregistré, réessaie");
      return;
    }
    // Comme la page To-do (lib/todoDemande.ts) : « Ta demande est faite » pour SA tâche, « Tâche
    // terminée » pour une tâche que l'agence lui demandait, rien pour une tâche interne ou
    // suivie par l'agence. Tous les créateurs de la tâche sont prévenus.
    const push = pushFinTache(t);
    for (const name of push?.to ?? []) {
      if (push?.kind === "task-done") notifyCreator("task-done", name, `« ${t.text} »`, t.id);
      else notifyCreator("task-closed", name, `Tâche terminée : « ${t.text} »`, t.id, t.text);
    }
    setTodos((prev) => (prev ?? []).map((x) => (x.id === t.id ? { ...x, ...saved } : x)));
    // Cochée ou balayée par erreur : un geste la remet (même règle que la corbeille).
    toast("Tâche terminée ✓", {
      action: {
        label: "Annuler",
        onClick: () => void writeTodoStatus(t.id, t.status || "À faire").then((avant) => {
          if (avant) setTodos((prev) => (prev ?? []).map((x) => (x.id === t.id ? { ...x, ...avant } : x)));
          else toast("Statut non enregistré, réessaie");
        }),
      },
    });
    // « Contacter Nova pour Léa » : le petit message pour Léa, proposé tout de suite.
    proposerPrevenir(t, (creators ?? []).map((c) => c.name));
  };

  // Dépôt d'un créateur : ouvrir le fichier le marque vu (repère « document » lu), comme dans
  // Documents ; « C'est vu » marque tout le groupe. L'onglet s'ouvre dans le clic (iPhone).
  // Lien collé par le créateur (« C'est fait » sur un contenu, lib/contenuEnvoye.ts) : le
  // lien WeTransfer ou Drive s'ouvre directement ; s'il est illisible, le petit fichier texte.
  const openDepotFile = (id: string) => {
    const path = (depots ?? []).find((d) => d.id === id)?.path;
    if (!path) return toast("Fichier indisponible");
    void openLater(async () => {
      if (LIEN_DEPOT.test(path)) {
        const file = await supabase.storage.from("documents").download(path);
        const url = file.data ? lienDuDepot(await file.data.text()) : null;
        if (url) return url;
      }
      const { data, error } = await supabase.storage.from("documents").createSignedUrl(path, 3600);
      return error || !data?.signedUrl ? null : data.signedUrl;
    }).then((ok) => {
      if (!ok) toast("Lien indisponible, réessaie");
      else void markActivityRead("document", id);
    });
  };
  const depotSeen = async (it: TodayItem) => {
    const ids = it.depot?.ids ?? [];
    await Promise.all(ids.map((id) => markActivityRead("document", id)));
    toast("C'est vu ✓");
  };

  // Mail à une marque du pipeline : la fenêtre « Nouveau mail » de l'app. Parti, la ligne est faite.
  const [mail, setMail] = useState<{ it: TodayItem; prefill: MailPrefill } | null>(null);
  const [mailCharge, setMailCharge] = useState(false);
  const openDevis = () => {
    go("facturation");
    setNavSub("devis");
  };

  /** Écrire à une marque immobile (fenêtre « Nouveau mail ») ; sinon la page qui fait la relance. */
  const ecrire = (it: TodayItem) => {
    const m = it.marque;
    if (!m || m.raison !== "immobile" || !m.email) return openSource(it);
    setMailCharge(true);
    setMail({ it, prefill: { key: `nego:${it.id.slice("mq:nego:".length)}`, to: m.email, subject: `${m.brand}${m.createur ? ` × ${m.createur}` : ""}`, body: "" } });
  };

  /** Le verbe de la ligne : fait l'action, ou ouvre la page qui la fait. */
  const act = (it: TodayItem) => {
    if (it.kind === "depot" && it.depot) {
      if (it.depot.ids.length === 1) return openDepotFile(it.depot.ids[0]);
      setQuery(it.depot.creator);
      return go("documents");
    }
    if (it.marque) {
      if (it.verb === "Classer") return void classer(it);
      return ecrire(it);
    }
    if (it.kind === "point") return openSource(it);
    if (it.kind === "relance") return void sendRelance(it);
    if (it.kind === "todo") return void finishTodo(it);
    if (it.kind === "mails") return go("mails");
    if (it.kind === "brief") return go("briefs");
    if (it.kind === "declaration") return go("compta");
    if (it.kind === "echeance" || it.kind === "contrat" || it.kind === "collab" || it.kind === "publication" || it.kind === "stats" || it.kind === "tempsfort") return openSource(it);
    return go("planning");
  };
  const openSource = (it: TodayItem) => {
    if (it.kind === "depot") {
      if (it.depot?.collabId) {
        requestIntent("collab:open", it.depot.collabId);
        return go("collabs");
      }
      setQuery(it.depot?.creator ?? "");
      return go("documents");
    }
    if (it.marque) return it.marque.raison === "devis" ? openDevis() : go(it.marque.raison === "sequence" ? "whatsapp" : "prospection");
    // Point prévu avec un créateur : sa fiche, où se trouve le journal d'accompagnement.
    if (it.kind === "point") return go(it.creatorName ? `creator:${it.creatorName}` : "roster");
    if (it.kind === "contrat") return go("echeances");
    if (it.kind === "stats") return go("roster");
    if (it.kind === "tempsfort") return go("prospection");
    if (it.kind === "declaration") return go("compta");
    const collab = it.collab ?? it.publication;
    if (collab) {
      requestIntent("collab:open", collab.id); // la page Collabs ouvre sa fiche
      return go("collabs");
    }
    if (it.invoice) {
      setQuery(it.invoice.ref); // Facturation filtre sur la référence
      go("facturation");
    } else go(it.kind === "todo" ? "todo" : it.kind === "mails" ? "mails" : it.kind === "brief" ? "briefs" : "planning");
  };

  // Clavier : J suivant, K précédent, E traiter, R relancer (jamais pendant une saisie).
  const keyState = useRef({ flat, selected, act });
  keyState.current = { flat, selected, act };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const tgt = e.target as HTMLElement | null;
      if (tgt && (tgt.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tgt.tagName))) return;
      // Page masquée (onglet en arrière-plan) ou fenêtre ouverte par-dessus : on ne fait rien.
      if (!rootRef.current?.getClientRects().length || document.querySelector('[role="dialog"]')) return;
      const { flat: list, selected: cur, act: run } = keyState.current;
      const k = e.key.toLowerCase();
      if (k === "j" || k === "k") {
        if (!list.length) return;
        e.preventDefault();
        const i = cur ? list.findIndex((x) => x.id === cur.id) : -1;
        const next = k === "j" ? Math.min(list.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1);
        select(list[next].id, false);
      } else if ((k === "e" || k === "r") && !pickedByUser.current) {
        // Rien choisi par l'utilisateur (ligne sélectionnée d'office) : une touche tapée par
        // erreur ne termine pas une tâche et ne compte pas une relance.
        return;
      } else if (k === "e" && cur) {
        e.preventDefault();
        run(cur);
      } else if (k === "r" && cur?.kind === "relance") {
        e.preventDefault();
        run(cur);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [select]);

  // En-tête : Alfred, « + » (nouvelle tâche).
  const telephone = useIsPhone();
  const newTask = () => {
    requestIntent("todo:new");
    go("todo");
  };
  const header = (
    <PageHeaderRow>
      {/* Téléphone : les boutons remontent à droite du titre, pour que la phrase vienne tout de suite. */}
      <div className="flex min-w-0 items-center gap-2 max-sm:-mt-[37px] max-sm:ml-auto">
        {/* App iPhone : « Demander à Alfred » est dans le « + » de la barre du bas. */}
        {canAgent && !estMiseEnPageIphone() && (
          <button
            type="button"
            onClick={() => (assistant.alfred === false ? parlerAlfred() : go("agent"))}
            className="flex h-10 shrink-0 items-center gap-2 rounded-[14px] border border-border bg-surface px-3 text-[14px] text-foreground transition-colors hover:bg-rowhover max-sm:w-10 max-sm:justify-center max-sm:px-0"
            aria-label={`Demander à ${assistant.nom}`}
            title={`Demander à ${assistant.nom}`}
          >
            <AlfredMark />
            <span className="max-sm:hidden">Demander à {assistant.nom}</span>
          </button>
        )}
        {/* Téléphone : « Tâche » est dans le « + » de la barre du bas. */}
        {!telephone && (
          <button
            type="button"
            onClick={newTask}
            className="flex h-10 shrink-0 items-center gap-1.5 rounded-[14px] bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 max-sm:h-11 max-sm:w-11 max-sm:justify-center max-sm:px-0"
            aria-label="Nouvelle tâche"
            title="Nouvelle tâche"
          >
            <Plus className="h-4 w-4" />
            <span className="max-sm:hidden">Nouvelle tâche</span>
          </button>
        )}
      </div>
    </PageHeaderRow>
  );

  const [doneOpen, setDoneOpen] = useState(false);
  // Ouverture sur la copie de l'appareil (src/lib/viewCache.ts) : la journée s'affiche sans
  // attendre les factures (jamais gardées sur l'appareil), qui la complètent en arrivant.
  const [openedOnCopy] = useState(() => isFromCopy("todos"));
  const loading = todos === null || events === null || briefs === null || (money && invoices === null && !openedOnCopy);
  if (loading) {
    return (
      <div ref={rootRef}>
        {header}
        {loadError ? (
          <div className="rounded-[20px] bg-surface p-6 text-sm text-muted-foreground">Impossible de charger ta journée.</div>
        ) : (
          // La forme de la journée : la phrase (deux lignes), les chiffres, puis la liste et l'agenda.
          <div role="status" aria-label="Chargement de ta journée" className="flex flex-col gap-5">
            <LoadingPhrase lines={estMiseEnPageIphone() ? 2 : 3} desk={2} />
            {estMiseEnPageIphone() ? <div aria-hidden className="h-[142px] rounded-[24px] bg-surface motion-safe:animate-pulse" /> : <LoadingFigures />}
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
              <LoadingRows rows={4} />
              <LoadingRows rows={3} className="max-lg:hidden" />
            </div>
          </div>
        )}
      </div>
    );
  }

  const morning = now.getHours() < 12;
  // Une déclaration n'a pas de « C'est fait » (il ne l'enregistrerait pas) : « C'est déclaré » à la place.
  const inspector = selected ? (
    <Inspector
      it={selected}
      reminders={reminders}
      details={details}
      rateFor={rateFor}
      draft={selected.invoice ? drafts[selected.invoice.id] : undefined}
      setDraft={(v) => {
        const id = selected.invoice?.id;
        if (id) setDrafts((d) => ({ ...d, [id]: v ?? "" }));
      }}
      busy={busy}
      onPrimary={() => act(selected)}
      onSnooze={(until) => doSnooze(selected, until)}
      onClasser={canPipeline && selected.marque?.prospectId ? () => void classer(selected) : undefined}
      onEcrire={selected.verb === "Classer" && selected.marque?.email ? () => ecrire(selected) : undefined}
      onHandled={selected.kind === "todo" || selected.kind === "declaration" ? undefined : selected.kind === "depot" ? () => void depotSeen(selected) : () => doHandled(selected)}
      onDeclared={selected.kind === "declaration" && selected.declaration?.ended ? () => void declare(selected) : undefined}
      onRappel={selected.kind === "echeance" && selected.invoice ? () => sendRappel(selected) : undefined}
      onPaid={canPay && selected.invoice && (selected.kind === "relance" || selected.kind === "echeance") ? () => void markPaid(selected) : undefined}
      onClose={() => {
        setSelectedId(null);
        setSheetOpen(false);
      }}
      onOpenSource={() => openSource(selected)}
      onOpenFile={selected.kind === "depot" ? openDepotFile : undefined}
    />
  ) : null;

  // La phrase du haut : ce qui demande un geste, les marques à relancer, le signé du mois face à
  // la cible de la stratégie (même calcul que la page Objectifs).
  // Compte tout, « Mes tâches » comprises (elles ne sont juste pas relistées dessous).
  const aFaire = complet.filter(needsAction);
  const mois = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(now).slice(0, 7);
  const resultats = collabs && !restricted.includes("objectifs") ? resultatsMois(collabs.map((c) => ({ id: c.id, brand: c.brand, ht: cachetAmount(c.cachet), created_at: c.created_at ?? null, status: c.status })), null, mois) : null;
  const nomDuMois = new Intl.DateTimeFormat("fr-FR", { month: "long" }).format(new Date(`${mois}-15T12:00:00`));
  const natif = estMiseEnPageIphone();
  const aTraiter = { choses: aFaire.length, marques: marques.length, retard: aFaire.filter((i) => (i.lateDays ?? 0) > 0).length };
  const phrase = phraseDuJour({
    ...aTraiter,
    mois: resultats?.cible ? { nom: nomDuMois, signe: resultats.signeHt, cible: resultats.cible } : null,
  });
  const nonLus = (mails ?? []).reduce((n, b) => n + b.count, 0);
  const paliers = cheminPaiement({ prospects: canPipeline ? prospects : null, collabs, factures: money ? invoices : null });
  const ouvrirPalier = (id: Palier["id"]) => {
    if (id === "contactees" || id === "negociation") return go("prospection");
    if (id === "encaisser") return go("facturation");
    requestIntent("collabs:tab", "payees");
    go("collabs");
  };
  const premier = firstActionable(flat);

  // Refonte (lot 2) : chiffres clés, collabs par grande étape, rendez-vous du jour.
  const enCours = (collabs ?? []).filter((c) => isInProgress(c.status, c.step));
  const parEtape = collabsParEtape(collabs ?? []);
  const rdvDuJour: RdvDuJour[] = (events ?? [])
    .filter((e) => eventISO(e, now) === todayISO)
    .map((e) => ({ id: e.id, heure: (e.time ?? "").trim(), titre: e.title?.trim() || eventTypeLabel(e.type), detail: [eventTypeLabel(e.type), e.who].filter(Boolean).join(" · ") || undefined, type: e.type }))
    .sort((a, b) => a.heure.localeCompare(b.heure));
  // « Prochain à 12:00 » : le premier rendez-vous à heure pas encore passé (heures « HH:MM » / « 9h »).
  const minutesNow = now.getHours() * 60 + now.getMinutes();
  const prochain = rdvDuJour.find((r) => {
    const m = parseTime(r.heure);
    return m != null && m >= minutesNow;
  });
  const noteRdv = prochain ? `Prochain à ${prochain.heure}` : rdvDuJour.length ? "Plus rien à heure fixe" : undefined;
  // Seulement ce que la phrase du haut ne dit pas (elle donne déjà le « à faire », le retard et le mois).
  const chiffres: ChiffreCle[] = [
    { label: "Collabs en cours", valeur: enCours.length, onClick: () => go("collabs") },
    { label: "Rendez-vous du jour", valeur: rdvDuJour.length, note: noteRdv, onClick: () => go("planning") },
    ...(resultats?.cible ? [] : [{ label: "Marques à relancer", valeur: marques.length, onClick: () => go("prospection") }]),
  ];

  // « Mes tâches » (SQL 2026-12-20) : à faire, données, libres. Rien avant le SQL.
  const moi = teamUserId();
  const respRows = (todos ?? []) as (AujTodo & AvecResponsable)[];
  const mesCartes = respRows.some(aLaColonne) ? cartesMesTaches(respRows, moi, personnes) : null;
  const ouvrirTache = (id: string) => {
    requestIntent("todo:open", id);
    go("todo");
  };
  /** Le rond devant une tâche (app iPhone) : la même fin de tâche que « C'est fait ». */
  const cocherTache = async (id: string) => {
    const todo = (todos ?? []).find((x) => x.id === id);
    if (todo) await finishTodo({ todo });
  };
  const prendreTache = async (id: string) => {
    if (!moi) return;
    const err = await prendre(id, moi);
    toast(err ?? "Tu t'en charges ✓");
    if (!err) setTodos((prev) => (prev ?? []).map((t) => (t.id === id ? ({ ...t, assignee: moi, assigned_by: moi } as AujTodo) : t)));
  };

  return (
    <div ref={rootRef}>
      {header}
      <RepereDemo />
      {natif ? (
        <>
          {/* Ce qui marche chez les créateurs, à la place des visages (Marc, 30/12/2026), puis la phrase. */}
          <RangeePublications className="mb-6 mt-1" />
          <PhraseDuJour className="text-wrap" morceaux={phraseCourte({ ...aTraiter, rdv: rdvDuJour.length })} />
          <div className="mt-4 flex flex-col gap-2.5">
            {resultats && <CarteObjectif mois={nomDuMois} signe={resultats.signeHt} cible={resultats.cible} onOpen={() => go("objectifs")} />}
            <div className="grid grid-cols-2 gap-2.5">
              {canAgent ? (
                <TuileDuo cote="gauche" titre="À valider" nombre={accords?.n ?? 0} texte={texteAccords(accords?.n ?? 0, !!accords?.propositions.some((x) => vientDeLui(x, assistant)), assistant)} dessin={<BouleGrains taille={128} vive={!!accords?.n} className="-mb-11 -mr-12" repli={<AlfredMark className="h-11 w-11 rounded-full" />} />} onOpen={() => {
                  if (accords?.n) requestIntent("agents:valider");
                  go("agent");
                }} />
              ) : (
                <TuileDuo cote="gauche" titre="Agenda" nombre={rdvDuJour.length} texte={noteRdv ?? "Rien de prévu"} dessin={<DessinRelief nom="calendrier"><CalendarDays className="h-8 w-8" /></DessinRelief>} onOpen={() => go("planning")} />
              )}
              <TuileDuo cote="droite" titre="Mails" nombre={nonLus} texte={nonLus ? "à lire dans les deux boîtes" : "Tout est lu"} dessin={<DessinRelief nom="mail"><Mail className="h-8 w-8" /></DessinRelief>} onOpen={() => go("mails")} />
            </div>
          </div>
        </>
      ) : (
        <>
          <PhraseDuJour morceaux={phrase} />
          <ChiffresCles items={chiffres} />
        </>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {/* Sections */}
          {/* « Mes tâches » d'abord : ses lignes viennent du cache et s'affichent tout de suite. « Qui attend
              une réponse » arrive une à deux secondes plus tard ; placé au-dessus, il poussait « Mes tâches »
              hors de l'écran (Marc, 22/12 : « Mes tâches disparaît »). Puis les envois du jour (fondateurs). */}
          {mesCartes && <MesTaches {...mesCartes} onOpen={ouvrirTache} onPrendre={(id) => void prendreTache(id)} onCocher={cocherTache} />}
          {natif && (
            <BlocAccueil titre="Rendez-vous" compte={rdvDuJour.length}>
              <div className="lignes iphone:[--retrait:30px]">
                {rdvDuJour.length === 0 && <CarteRdv titre="Rien de prévu aujourd'hui" quand="" fait onClick={() => go("planning")} />}
                {rdvDuJour.map((r) => {
                  const m = parseTime(r.heure);
                  return <CarteRdv key={r.id} titre={r.titre} detail={r.detail} quand={r.heure} trait={traitRdv(r.type)} fait={m != null && m < minutesNow} onClick={() => go("planning")} />;
                })}
              </div>
            </BlocAccueil>
          )}
          {natif && <div className="mt-6"><CarteCollabs etapes={ETAPES_REFONTE.map((e) => ({ label: e.key === "publication" ? "Publié" : e.label, n: parEtape[e.key] }))} onOpen={() => go("collabs")} /></div>}
          <NouvellesEquipe creators={creators} />
          <QuiAttend voitAgent={canAgent} />
          {canAgent && <EnvoisDuJour />}
          <div ref={listRef} tabIndex={-1} role="listbox" aria-label="Actions à traiter" className="outline-none">
            {sections.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-[20px] border border-border bg-surface px-6 py-12 text-center shadow-card">
                <IconTile tone="ok" size="lg">
                  <Check />
                </IconTile>
                <p className="text-[15px] font-medium text-foreground">Rien à traiter. Belle journée.</p>
              </div>
            ) : (
              shownSections.map((s) => (
                <section key={s.id} className="mb-6">
                  <div className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface shadow-card">
                    <div data-titre className="flex items-baseline justify-between gap-3 px-4 py-3 sm:px-5">
                      <h2 className="flex items-center gap-2 text-[17px] font-medium leading-tight text-foreground">
                        {/* Un soleil à côté de « Aujourd'hui » (Marc, 22/12). */}
                        {s.id === "today" && <Sun className="h-[18px] w-[18px] text-foreground" aria-hidden />}
                        {s.title}
                      </h2>
                      <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{s.right}</span>
                    </div>
                    {s.shown.map((it) => (
                      <Row key={it.id} it={it} selected={it.id === selectedId} principal={it.id === premier?.id} onSelect={() => select(it.id, true)} onVerb={() => { select(it.id, false); act(it); }} />
                    ))}
                  </div>
                  {(s.hidden > 0 || (FOLDABLE.includes(s.id) && foldOf(s.id) === "ouvert" && collapseItems(s.items, false).hidden > 0)) && (
                    <button
                      type="button"
                      onClick={() => toggleFold(s.id)}
                      aria-expanded={s.hidden === 0}
                      className="mt-1 flex items-center gap-2 rounded-full px-3 py-1.5 text-[14px] text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <ChevronRight className={cn("h-4 w-4 transition-transform", s.hidden === 0 && "-rotate-90", s.hidden > 0 && "rotate-90")} />
                      {s.hidden > 0 ? `Voir ${s.hidden > 1 ? `les ${s.hidden} autres` : "l'autre"}` : "Réduire"}
                    </button>
                  )}
                </section>
              ))
            )}

            {done.length > 0 && (
              <div className="mt-2">
                <button
                  type="button"
                  onClick={() => setDoneOpen((v) => !v)}
                  aria-expanded={doneOpen}
                  className="flex items-center gap-2 rounded-full px-1 py-1.5 text-[14px] text-muted-foreground transition-colors hover:text-foreground"
                >
                  <ChevronRight className={cn("h-4 w-4 transition-transform", doneOpen && "rotate-90")} />
                  {done.length} action{done.length > 1 ? "s" : ""} traitée{done.length > 1 ? "s" : ""} {morning ? "ce matin" : "aujourd'hui"}
                </button>
                {doneOpen && (
                  <ul className="mt-1 space-y-1 pl-1">
                    {done.map((d) => (
                      <li key={d.id} className="flex items-center gap-3 rounded-[20px] px-2 py-1.5">
                        <IconTile tone="ok" size="sm">
                          <Check />
                        </IconTile>
                        <span className="min-w-0 flex-1 truncate text-[14px] text-muted-foreground line-through iphone:no-underline decoration-faint">{d.label}</span>
                        {d.kind === "fait" && (
                          <button type="button" onClick={() => undoHandled(d.id)} className="shrink-0 rounded-full px-2.5 py-1 text-[12.5px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
                            Annuler
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Mobile et tablette : le chemin passe sous la liste */}
          {!isLg && (
            <div className="mb-6 mt-4 flex flex-col gap-5">
              {!natif && <AgendaDuJour rdv={rdvDuJour} onOpen={() => go("planning")} />}
              {!natif && <CollabsParEtape compte={parEtape} onOpen={() => go("collabs")} />}
              <CheminPaiement paliers={paliers} onOpen={ouvrirPalier} />
            </div>
          )}

          {/* Contrôle qualité des données (fondateurs) : src/components/controle-section.tsx. */}
          {money && <ControleSection exclureCollabs={stuckCollabs} />}

          {/* Raccourcis clavier (ordinateur) : rangés derrière un petit lien, la liste reste dégagée. */}
          {flat.length > 0 && !raccourcis && (
            <button type="button" onClick={() => setRaccourcis(true)} className="mt-4 hidden text-[13px] text-muted-foreground transition-colors hover:text-foreground lg:block">
              Raccourcis clavier
            </button>
          )}
          {flat.length > 0 && raccourcis && (
            <div className="mt-4 hidden flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-muted-foreground lg:flex">
              <span className="flex items-center gap-1.5"><Kbd>J</Kbd> Suivant</span>
              <span className="flex items-center gap-1.5"><Kbd>K</Kbd> Précédent</span>
              <span className="flex items-center gap-1.5"><Kbd>E</Kbd> Traiter</span>
              {money && <span className="flex items-center gap-1.5"><Kbd>R</Kbd> Relancer</span>}
              <button type="button" onClick={openCommandPalette} className="flex items-center gap-1.5 transition-colors hover:text-foreground">
                <Kbd>⌘K</Kbd> Tout faire
              </button>
            </div>
          )}
        </div>

        {/* Inspecteur : à droite sur grand écran */}
        {isLg && (
          <aside className="min-w-0">
            {inspector ? (
              <div className="sticky top-4 flex h-[calc(100dvh-9rem)] min-h-[480px] flex-col rounded-[20px] border border-border bg-surface p-5 shadow-card">{inspector}</div>
            ) : (
              <div className="flex flex-col gap-6">
                <AgendaDuJour rdv={rdvDuJour} onOpen={() => go("planning")} />
                <CollabsParEtape compte={parEtape} onOpen={() => go("collabs")} />
                <CheminPaiement paliers={paliers} onOpen={ouvrirPalier} />
              </div>
            )}
          </aside>
        )}
      </div>

      {mailCharge && (
        <Suspense fallback={null}>
          <NewMailDialog open={!!mail} floating defaultBox="partnerships" prefill={mail?.prefill ?? null} onClose={() => setMail(null)} onSent={mail ? () => marks.markDone(mail.it.id, mail.it.title) : undefined} />
        </Suspense>
      )}

      {/* Mobile et tablette : l'inspecteur s'ouvre en feuille du bas */}
      {!isLg && sheetOpen && inspector &&
        createPortal(
          <Overlay
            label={selected?.title}
            onClose={() => setSheetOpen(false)}
            className="fixed inset-0 z-[1100] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[88dvh] w-full flex-col rounded-t-[24px] bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-7 sm:max-w-[480px] sm:rounded-[20px] sm:pt-5"
            >
              {inspector}
            </div>
          </Overlay>,
          document.body,
        )}
    </div>
  );
}

/** Les trois listes de « Mes tâches » (ouvertes seulement), avec leur ligne grise. */
function cartesMesTaches(rows: (AujTodo & AvecResponsable)[], moi: string | null, personnes: Personne[]) {
  const m = mesTaches(rows, moi);
  const carte = (t: AujTodo & AvecResponsable, qui: string | null): TacheCarte => {
    const { sous, late } = sousTitre([qui, t.creator], t.due);
    return { id: t.id, text: t.text, sous, late };
  };
  return {
    aFaire: m.aFaire.map((t) => carte(t, libelleResponsable(t, personnes)?.de ? `de ${libelleResponsable(t, personnes)?.de}` : null)),
    donnees: m.donnees.map((t) => carte(t, `pour ${nomDe(t.assignee, personnes)}`)),
    libres: m.libres.map((t) => carte(t, null)),
  };
}
