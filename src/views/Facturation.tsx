import { LogoMarque } from "@/components/ui/logo-marque";
import { TitreFeuille } from "@/components/ui/titre-feuille";
import { EmptyState } from "@/components/ui/empty-state";
import { FeuilleA4 } from "@/components/ui/feuille-a4";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { ActionsFiche } from "@/components/ui/actions-fiche";
import { CarteTotal } from "@/components/ui/carte-total";
import { HelpTip } from "@/components/ui/help-tip";
import { peekInvoicePrefill, putInvoicePrefill, takeInvoicePrefill } from "@/lib/invoicePrefill";
import { addDaysISO, collabAProposer, collabDepuisDevis, nextQuoteRef, quoteShownStatus, QUOTE_STATUS_LABEL, QUOTE_STATUS_OPTIONS, QUOTE_VALIDITY_DAYS, type QuoteShownStatus, type QuoteStatus } from "@/lib/quotes";
import { requestIntent, useIntent } from "@/lib/openIntent";
import { DELAI_PAIEMENT_JOURS, erreurEcheance, nouvelleEcheance } from "@/lib/factureEchue";
import { useSetNavSub } from "@/lib/navSub";
import { setCollabLink } from "@/lib/collabLinksDb";
import { CollabField, ObjectCollabLink } from "@/components/collab-links";
import { fmtDay, toISODate } from "@/lib/dates";
import { useStickyState } from "@/lib/useStickyState";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  FileText,
  Eye,
  Download,
  Pencil,
  Send,
  Plus,
  Trash2,
  Ban,
  Undo2,
  Settings2,
  Landmark,
  X,
  EyeOff,
  ChevronRight,
  Check,
  FileSignature,
  Handshake,
  BadgeCheck,
  Copy,
  Lock,
  Hash,
  Search,
} from "@/components/icons";
import { StatsBento } from "@/components/ui/stats-bento";
import { brouillonsLegende, encaisserLegende, encaisserResume } from "@/lib/facturationResume";
import { supabase } from "@/lib/supabase";
import { useSearch, matchQuery } from "@/lib/search";
import { cn, titleCase } from "@/lib/utils";
import { parseDecimal, parseFxRate } from "@/lib/money";
import { parseAmount, formatEuro, useAppState, saveAppStateKeyIf, updateAppStateKey, cachedAppStateValue, mergeAppStateKey, listAppStateKey, getAppState, invalidateAppState, type AppState } from "@/lib/appState";
import { AnimatedBadge } from "@/components/ui/be-ui-animated-badge";
import { actionDrive } from "@/components/voir-drive";
import { ChangerNumero } from "@/components/changer-numero";
import { useDrive } from "@/lib/driveDb";
import type { AnimatedBadgeStatus } from "@/components/ui/be-ui-animated-badge";
import { dbInsert, dbUpdate, nextOrder } from "@/lib/db";
import { dbTrash } from "@/lib/trash";
import { toast } from "@/components/ui/toast";
import { AddButton, TextField, Field, Picker } from "@/components/ui/form";
import { Loader, Spin } from "@/components/ui/loader";
import { InvoiceSheet, EditorCard, EditorSection, ClientChip } from "@/components/invoice-editor";
import { ActionMenu, askConfirm, type ActionItem } from "@/components/ui/action-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FilterBar } from "@/components/ui/filter-bar";
import { PeriodFilter, periodsFrom, inPeriod, periodToRange, periodLabel } from "@/components/ui/period-filter";
import { FilterPanel } from "@/components/ui/filter-panel";
import { fullMonthOf, rangeLabel } from "@/lib/dateRange";
import { useCreators } from "@/lib/useCreators";
import { ACOMPTE_DEFAUT, acompte as acompteMontants, acomptesDuDevis, alertePrix, baseHorsOptions, devisOptions, lignesAcompte, marqueNouvelle, OPTION_PREFIX, relancesAFaire } from "@/lib/devisPlus";
import { creatorFloor, readTarifGrid } from "@/lib/pricingTTP";
import { commissionMap, rateFor } from "@/lib/commission";
import { useLiveKey } from "@/lib/useLive";
import { getCache, setCache } from "@/lib/viewCache";
import { CURRENCIES, eurRateOf, invoiceHT, invoiceTotals, totalsOf, type LineItem, type Totals } from "@/lib/invoice";
import { parisDay, readSettings } from "@/lib/compta";
import { printHtml } from "@/lib/printPdf";
import { partyBrand } from "@/lib/brandRecord";
import { changerNumeroFacture, changerStatutFacture, lireFacture } from "@/lib/factureStatutDb";
import { cite } from "@/lib/changerNumero";
import { estFigee, figerFacture, lirePdf, loadFigees, rangerPdf } from "@/lib/factureFigeeDb";
import { detailsDepuis, docAvoir, docFigee, htmlAvoir, htmlFigee, type DocEmis, type FactureFigee } from "@/lib/factureFigee";
import { FactureSuivi } from "@/components/facture-suivi";
import { dejaEmise, numeroAffiche, numeroDe, passeEmise, retourBrouillonInterdit } from "../../supabase/functions/_shared/factureNumero.ts";
import { EtatEnvoi } from "@/components/etat-envoi";
import { avecLien, ligneLien } from "@/lib/envois";
import { envoisPrets, preparerEnvoi, useEnvois } from "@/lib/envoisDb";
import { avoirPossible, creerAvoir, loadAvoirs, type Avoir } from "@/lib/avoir";
import { mentionsManquantes, REGLEMENTS } from "@/lib/factureMentions";
import { DEFAULT_ISSUER, euro2, fmtQty, fmtRate, frDate, invoiceHTML, money, type AvoirContenu, type BankAccount, type Details, type Issuer } from "@/lib/factureHtml";
import { PageHeaderRow } from "@/components/ui/page-header";
import { PhoneMenu } from "@/components/ui/phone-bar";
import { IosSheet, Overlay } from "@/components/mobile/ios-sheet";
import { useIsPhone } from "@/lib/iosUi";
import { CreatorPicker } from "@/components/ui/creator-picker";
import { isOverdueInvoice } from "@/lib/relance";
import { NewMailDialog, type MailPrefill } from "@/components/mail-tools";
import { htmlToPdfAttachment } from "@/lib/htmlPdf";
import { telechargerFichier } from "@/lib/fichierNavigateur";
import { readAttachment } from "@/lib/mailSend";
import { brandNames, docMailKey, docMailText, firstEmail } from "@/lib/docMail";
import { brandContactEmail, markQuoteSent as markQuoteSentInBlob } from "@/lib/docMailDb";
import { LoadingRows } from "@/components/ui/loading";

// ─── Types ───────────────────────────────────────────────────────────────────

type InvoiceStatus = "payee" | "attente" | "retard" | "brouillon" | "annulee";

type Row = {
  id: string;
  ref: string;
  party: string;
  amount: string;
  date: string;
  status: InvoiceStatus;
  creator: string | null;
  sort_order: number | null;
  /** Jour du passage en « Payée » (SQL 2026-11-01-factures-garde-fous.sql), sinon absent. */
  paid_at?: string | null;
  /** Collab de la facture (lecture `select *`) : dit qui encaisse (page Compta). */
  collab_id?: string | null;
};

type Draft = Details & {
  id: string | null;
  ref: string;
  brand: string;
  creator: string;
  status: InvoiceStatus;
  /** Nouvelle facture : collab à relier à l'enregistrement (« Créer la facture » d'une collab, champ « Collab »). */
  collabId?: string;
  /** « devis » : l'éditeur travaille sur un devis (onglet Devis), pas une facture. */
  doc?: "devis";
  /** Statut du devis (le champ `status` reste celui d'une facture). */
  quoteStatus?: QuoteStatus;
  /** Facture créée depuis ce devis : il passe « Accepté » et pointe vers elle à l'enregistrement. */
  fromQuote?: string;
  /** Saisie brute des champs numériques (clé « id:qty », « id:unit », « commission ») :
   *  garde « 1250, » tel quel pendant la frappe, sinon la virgule disparaît. */
  raw?: Record<string, string>;
};

/** Devis enregistré (blob agence, clé `quotes`). `dueDate` y est la date de validité. */
type Quote = Details & {
  id: string;
  ref: string;
  brand: string;
  creator: string;
  status: QuoteStatus;
  createdAt: string;
  collabId?: string;
  /** Jour où le devis est passé à « Envoyé » (relances J+2, J+5, J+10). */
  sentAt?: string;
  /** Facture créée depuis ce devis (son numéro se lit sur elle : il n'arrive qu'à l'émission). */
  invoiceId?: string;
  /** Relances déjà faites (« J+2 », « J+5 », « J+10 ») : elles sortent de « À relancer ». */
  relances?: string[];
};

// ─── Constantes ──────────────────────────────────────────────────────────────

const STATUS_META: Record<InvoiceStatus, { badge: AnimatedBadgeStatus; label: string }> = {
  payee: { badge: "success", label: "Payée" },
  attente: { badge: "warning", label: "En attente" },
  retard: { badge: "danger", label: "En retard" },
  brouillon: { badge: "neutral", label: "Brouillon" },
  annulee: { badge: "neutral", label: "Annulée" },
};

/** Accès SÛR au badge/libellé d'un statut. `invoices.status` n'a pas de contrainte
 *  CHECK en base → une valeur inconnue (legacy, import, saisie libre) est possible.
 *  Indexer STATUS_META en direct planterait alors le rendu de toute la page (le badge
 *  serait `undefined`). Repli neutre, comme les helpers défensifs d'Aperçu/CreatorSpace. */
function metaOf(status: string): { badge: AnimatedBadgeStatus; label: string } {
  return STATUS_META[status as InvoiceStatus] ?? { badge: "neutral", label: status || "—" };
}

/** Facture en retard : statut « retard », ou « En attente » dont l'échéance est passée.
 *  Règle UNIQUE de src/lib/relance.ts (page Relances, gains du créateur) : badge, filtre, compteur. */
const isLate = (r: { status: string; date: string | null }): boolean => isOverdueInvoice(r);
/** Statut AFFICHÉ (rien n'est enregistré) : « En attente » échue → « retard ». */
function shownStatusOf(r: { status: string; date: string | null }): string {
  return isLate(r) ? "retard" : r.status;
}
/** Badge AFFICHÉ : « En attente » dont l'échéance est passée s'affiche « En retard ». */
function shownMetaOf(r: { status: string; date: string | null }): { badge: AnimatedBadgeStatus; label: string } {
  return metaOf(shownStatusOf(r));
}

const STATUS_OPTIONS: { value: InvoiceStatus; label: string }[] = [
  { value: "brouillon", label: "Brouillon" },
  { value: "attente", label: "En attente" },
  { value: "payee", label: "Payée" },
  { value: "retard", label: "En retard" },
  { value: "annulee", label: "Annulée" },
];
// Pastille de couleur de chaque statut dans les filtres (demande de Marc, 20 décembre 2026).
const STATUS_DOT: Record<InvoiceStatus, string> = { brouillon: "bg-faint/40", attente: "bg-pill-wait", payee: "bg-ok", retard: "bg-late", annulee: "bg-faint/40" };
const QUOTE_DOT: Record<"brouillon" | "envoye" | "accepte" | "refuse" | "expire", string> = { brouillon: "bg-faint/40", envoye: "bg-wait", accepte: "bg-ok", refuse: "bg-danger", expire: "bg-faint" };

/** Statuts proposés : une facture émise ne redevient jamais un brouillon. */
function statusOptionsFor(row: { status: string; ref: string } | null | undefined) {
  return row && dejaEmise(row) ? STATUS_OPTIONS.filter((o) => o.value !== "brouillon") : STATUS_OPTIONS;
}

const VAT_OPTIONS = [
  { value: "franchise", label: "Franchise (art. 293 B)" },
  { value: "20", label: "TVA 20 %" },
  { value: "10", label: "TVA 10 %" },
  { value: "5.5", label: "TVA 5,5 %" },
];

const DEFAULT_COMMISSION = 20;
/** Motif proposé par « Corriger », imprimé sur l'avoir (modifiable). */
const MOTIF_CORRECTION = "Erreur sur la facture";

// ─── Helpers ─────────────────────────────────────────────────────────────────

let _uid = 0;
function uid(): string {
  _uid += 1;
  return `f${Date.now().toString(36)}${_uid}`;
}

/** Saisie numérique (quantité, prix, taux) : même lecture que les montants
 *  (« 1.500 » = 1500, « 1 250,50 » = 1250,5), cf. `parseAmount`. */
function num(s: unknown): number {
  return parseAmount(s);
}
/** Quantité : « 0,125 » reste 0,125 (une virgule = décimale, sans arrondi au centime). */
function qtyNum(s: unknown): number {
  return /^\s*\d+,\d+\s*$/.test(String(s ?? "")) ? (parseDecimal(s) ?? 0) : num(s);
}
/*
 * Numéro de facture : un brouillon n'en a pas. Le numéro suivant de l'année est donné à
 * l'émission (en attente, payée, en retard) par la base, sous verrou
 * (supabase/sql/2026-12-01-factures-numero-a-lemission.sql ; règles :
 * supabase/functions/_shared/factureNumero.ts). Ici, il est seulement relu ; un numéro faux se
 * corrige par « Changer le numéro » (changerNumero.ts).
 */
/** À l'écran : « 922 € » quand le montant est rond, « 184,40 € » sinon. Les documents
 *  (HTML, PDF, mail) et le montant enregistré gardent euro2 (toujours deux décimales). */
function euroUi(n: number): string {
  const v = Number.isFinite(n) ? n : 0;
  return Math.round(v * 100) % 100 === 0 ? euro2(v).replace(/,00(?=\u00a0€$)/, "") : euro2(v);
}


function firstName(name: string): string {
  return titleCase(name).split(" ")[0] ?? name;
}

function todayISO(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
/** Date affichée dans l'écran (pas dans la facture) : format commun « 21 oct. ». */
const uiDate = (s: string) => fmtDay(toISODate(s)) || frDate(s);

/** Année + mois d'une date facture (ISO « AAAA-MM-JJ » ou fr « JJ/MM/AAAA »). */
function ymOf(iso: string): { y: number; m: number } | null {
  const t = String(iso ?? "").trim();
  let m = /^(\d{4})-(\d{2})/.exec(t);
  if (m) return { y: +m[1], m: +m[2] };
  m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(t);
  if (m) return { y: +m[3], m: +m[2] };
  return null;
}

/** La marque d'une facture : « Nike × Sarah » → « Nike ». */
const marqueDe = (r: { party: string | null }): string => {
  const party = r.party ?? "";
  return party.includes("×") ? party.split("×")[0].trim() : party;
};

/** Empreinte d'un brouillon d'éditeur, pour savoir s'il reste des modifications non
 *  enregistrées (la saisie brute et l'id attribué à la création n'en font pas partie). */
function draftSnapshot(d: Draft): string {
  return JSON.stringify({ ...d, id: null, raw: undefined });
}


// ─── Petits composants ───────────────────────────────────────────────────────

function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
  fondGris,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** Téléphone : fond gris, pour des cartes blanches posées dessus. */
  fondGris?: boolean;
}) {
  return (
    <Overlay className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm sm:p-6" onClose={onClose}>
      <div
        className={cn(
          "my-2 w-full rounded-2xl border border-border bg-card shadow-2xl",
          fondGris && "iphone:bg-background",
          wide ? "max-w-3xl" : "max-w-lg",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="text-sm font-titre text-foreground">{title}</div>
          <button type="button" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
        {/* Téléphone : boutons de même largeur, 44 px de haut, jamais un libellé sur deux lignes. */}
        {footer && <div className="pied-fiche flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3.5 max-sm:[&>button]:min-h-11 max-sm:[&>button]:flex-1 max-sm:[&>button]:px-3 max-sm:[&>button]:text-[13px] max-sm:[&>button]:whitespace-nowrap">{footer}</div>}
      </div>
    </Overlay>
  );
}

/** Colonnes des listes (ordinateur) : `minmax` garde les mêmes largeurs d'une ligne à l'autre. */
const COLS_FACTURES = "grid-cols-[5rem_minmax(0,3fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(4.875rem,1fr)_9.75rem]";
const COLS_DEVIS = "grid-cols-[5rem_minmax(0,3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(4.875rem,1.1fr)_9.75rem]";

const primaryBtn =
  "rounded-lg bg-primary px-4 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90";
const editorBtn =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover";
const editorPrimaryBtn =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60";
const ghostBtn =
  "rounded-lg border border-border bg-surface px-4 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground";

/**
 * Badge de statut cliquable (liste des factures) : un clic ouvre les 4 statuts. Le badge
 * montre le statut AFFICHÉ (« En retard » si l'échéance est passée) ; la coche, le statut
 * enregistré.
 */
function StatusPicker({ row, onPick }: { row: { status: string; date: string | null; ref: string }; onPick: (s: InvoiceStatus) => void }) {
  const [open, setOpen] = useState(false);
  const meta = shownMetaOf(row);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" onClick={(e) => e.stopPropagation()} title="Changer le statut" aria-label={`Statut : ${meta.label}. Changer`} className="h-[22px] rounded-full transition-opacity hover:opacity-80">
          <AnimatedBadge status={meta.badge} size="sm">{meta.label}</AnimatedBadge>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-44 p-1" onClick={(e) => e.stopPropagation()}>
        {statusOptionsFor(row).map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => {
              setOpen(false);
              if (o.value !== row.status) onPick(o.value);
            }}
            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-rowhover"
          >
            {o.label}
            {o.value === row.status && <Check className="h-3.5 w-3.5 text-primary" />}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

const QUOTE_BADGE: Record<QuoteShownStatus, AnimatedBadgeStatus> = {
  brouillon: "neutral",
  envoye: "info",
  accepte: "success",
  refuse: "neutral",
  expire: "warning",
};

/** Téléphone : une facture ou un devis. La marque à gauche, le montant et son statut à droite. */
function LignePiece({ titre, detail, montant, statut, menu, onOpen, children }: { titre: string; detail: string; montant: string; statut: ReactNode; menu?: ReactNode; onOpen: () => void; children?: ReactNode }) {
  return (
    <div onClick={onOpen} className="cursor-pointer px-4 py-3 iphone:[--retrait:70px] md:hidden">
      <div className="flex items-center gap-3">
        <LogoMarque marque={titre} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-titre leading-snug text-foreground">{titre}</span>
          <span className="block truncate text-[13px] leading-snug text-muted-foreground">{detail}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="text-[15px] font-medium leading-snug tabular-nums text-foreground">{montant} <span className="text-[11px] font-normal text-muted-foreground">HT</span></span>
          {statut}
        </span>
        {menu && <span className="-mr-2 shrink-0" onClick={(e) => e.stopPropagation()}>{menu}</span>}
      </div>
      {children && <div className="mt-2 flex flex-wrap items-center gap-2 pl-[54px]" onClick={(e) => e.stopPropagation()}>{children}</div>}
    </div>
  );
}

/** Badge de statut d'un devis, cliquable comme celui des factures (« Expiré » est calculé, pas choisi). */
function QuoteStatusPicker({ status, shown, onPick }: { status: QuoteStatus; shown: QuoteShownStatus; onPick: (s: QuoteStatus) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" onClick={(e) => e.stopPropagation()} title="Changer le statut" aria-label={`Statut : ${QUOTE_STATUS_LABEL[shown]}. Changer`} className="h-[22px] rounded-full transition-opacity hover:opacity-80">
          <AnimatedBadge status={QUOTE_BADGE[shown]} size="sm">{QUOTE_STATUS_LABEL[shown]}</AnimatedBadge>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-44 p-1" onClick={(e) => e.stopPropagation()}>
        {QUOTE_STATUS_OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => {
              setOpen(false);
              if (o.value !== status) onPick(o.value);
            }}
            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-rowhover"
          >
            {o.label}
            {o.value === status && <Check className="h-3.5 w-3.5 text-primary" />}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/** Détails enregistrés d'une facture ou d'un devis (sans le numéro, la marque ni le statut). */
function detailPartOf(draft: Draft): Details {
  return {
    clientName: draft.clientName,
    clientEmail: draft.clientEmail,
    clientAddress: draft.clientAddress,
    clientSiret: draft.clientSiret,
    clientVat: draft.clientVat,
    tpoRef: draft.tpoRef,
    issueDate: draft.issueDate,
    dueDate: draft.dueDate,
    items: draft.items,
    franchise: draft.franchise,
    vatRate: draft.vatRate,
    commissionRate: draft.commissionRate,
    bankId: draft.bankId,
    notes: draft.notes,
    ...(draft.kind === "commission" ? { kind: "commission" as const } : {}),
    ...(draft.kind !== "commission" && draft.onBehalf !== undefined ? { onBehalf: draft.onBehalf } : {}),
    ...(draft.currency && draft.currency !== "EUR" ? { currency: draft.currency, fxRate: draft.fxRate } : {}),
    ...(draft.doc !== "devis" && draft.serviceDate ? { serviceDate: draft.serviceDate } : {}),
    ...(draft.doc !== "devis" && draft.reglement ? { reglement: draft.reglement } : {}),
    ...(draft.doc === "devis" && draft.acompte ? { acompte: draft.acompte } : {}),
    ...(draft.doc !== "devis" && draft.acompteDevis ? { acompteDevis: draft.acompteDevis } : {}),
  };
}

/**
 * Nouvelle facture vide (brouillon). TVA : le régime de la page Compta (franchise par défaut,
 * modifiable par facture). Échéance : 30 jours après l'émission (DELAI_PAIEMENT_JOURS), jamais le jour même (une
 * facture préparée d'avance passait « en retard » avant même la livraison).
 */
function blankDraft(bankId: string, franchise = true): Draft {
  return {
    id: null,
    ref: "", // numéro donné par la base à l'émission
    brand: "",
    creator: "",
    status: "brouillon",
    clientName: "",
    clientEmail: "",
    clientAddress: "",
    clientSiret: "",
    clientVat: "",
    tpoRef: "",
    issueDate: todayISO(),
    dueDate: addDaysISO(todayISO(), DELAI_PAIEMENT_JOURS),
    items: [{ id: uid(), label: "", qty: 1, unit: 0 }],
    franchise,
    vatRate: 20,
    commissionRate: DEFAULT_COMMISSION,
    bankId,
    notes: "",
    reglement: "Virement",
  };
}

// ─── Vue ─────────────────────────────────────────────────────────────────────

/** Onglet Devis de la page Facturation : même écran, sur les devis. */
export function Devis() {
  return <Facturation mode="devis" />;
}

export function Facturation({ mode = "factures" }: { mode?: "factures" | "devis" } = {}) {
  const quoteMode = mode === "devis";
  const setNavSub = useSetNavSub();
  const [rows, setRows] = useState<Row[] | null>(() => getCache<Row[]>("invoices"));
  const [error, setError] = useState(false);
  const { query } = useSearch();
  const creators = useCreators();
  const live = useLiveKey();
  const { data: appData } = useAppState<AppState>();
  // Identité des créateurs (adresse, SIREN) : vendeur d'une facture faite au nom du créateur (mandat).
  const [creatorLegal, setCreatorLegal] = useState<Record<string, { address: string | null; siren: string | null }>>({});
  useEffect(() => {
    let alive = true;
    void supabase.from("creators").select("name,address,siren").then(({ data }) => {
      if (!alive || !data) return;
      setCreatorLegal(Object.fromEntries((data as { name: string; address: string | null; siren: string | null }[]).map((c) => [c.name.trim().toLowerCase(), { address: c.address, siren: c.siren }])));
    });
    return () => {
      alive = false;
    };
  }, []);
  const legalOf = (creator: string | null | undefined) => (creator ? creatorLegal[creator.trim().toLowerCase()] ?? null : null);

  // Réglages persistés (blob agence)
  const [issuer, setIssuer] = useState<Issuer>(DEFAULT_ISSUER);
  const [banks, setBanks] = useState<BankAccount[]>([]);
  const [details, setDetails] = useState<Record<string, Details>>({});
  const [commissions, setCommissions] = useState<Record<string, number>>({});
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const inited = useRef(false);
  // Onglet Devis : collabs de l'agence, pour proposer « Créer la collab » sur un devis accepté
  // qui n'en a pas encore (constat WC1). Lecture ratée : pas de proposition.
  const [collabsLite, setCollabsLite] = useState<{ brand: string | null; creator: string | null; status: string | null; step: number | null }[] | null>(null);
  useEffect(() => {
    if (!quoteMode) return;
    let alive = true;
    void supabase.from("collabs").select("brand,creator,status,step").then(({ data, error }) => {
      if (alive && !error) setCollabsLite((data as { brand: string | null; creator: string | null; status: string | null; step: number | null }[] | null) ?? []);
    });
    return () => {
      alive = false;
    };
  }, [quoteMode, live]);

  const [statusFilter, setStatusFilter] = useStickyState<InvoiceStatus | "Tous">("facturation:statut", ["Tous", "brouillon", "attente", "payee", "retard", "annulee"], "Tous");
  const [quoteFilter, setQuoteFilter] = useStickyState<QuoteShownStatus | "Tous">("devis:statut", ["Tous", "brouillon", "envoye", "accepte", "refuse", "expire"], "Tous");
  const [period, setPeriod] = useState("");
  // Téléphone : la liste d'abord, la marge de l'agence sur demande.
  const iosPhone = useIosPhone();
  const [margeVue, setMargeVue] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [issuerDraft, setIssuerDraft] = useState<Issuer | null>(null);
  // Émetteur en base à l'ouverture de la fenêtre : l'écriture est refusée s'il a changé depuis.
  const issuerBase = useRef<unknown>(undefined);
  const [banksOpen, setBanksOpen] = useState(false);
  // Brouillon local des comptes : enregistré à la fermeture, pas à chaque frappe
  const [banksDraft, setBanksDraft] = useState<BankAccount[]>([]);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false); // garde synchrone contre le double clic
  // Comptes bancaires : après un échec d'enregistrement, fermer (croix, Échap) annule au lieu de bloquer.
  const banksFailed = useRef(false);
  const [preview, setPreview] = useState<{ html: string; ref: string; emis?: DocEmis } | null>(null);
  const { envois } = useEnvois();
  const envoiDe = (id: string) => envois.find((e) => e.type === "facture" && e.objet_id === id);
  // « Envoyer au client » : mail préparé dans le rédacteur de l'app, PDF joint. `rev` : nouvelle
  // préparation (fenêtre refaite avec le nouveau contenu) ; `n` : nouvelle ouverture (fenêtre
  // ré-agrandie) ; `quoteId` : devis à passer « Envoyé » une fois le mail parti.
  type DocMail = MailPrefill & { n: number; ref: string; quoteId?: string };
  const [docMail, setDocMail] = useState<DocMail | null>(null);
  // Document dont le PDF se prépare (bouton en attente), garde synchrone contre le double clic.
  const [preparing, setPreparing] = useState<string | null>(null);
  const preparingRef = useRef(false);
  // Fiche « marge » ouverte au clic sur une facture (détail HT / TVA / commission).
  const [finView, setFinView] = useState<Row | null>(null);
  /** Avoirs par facture (null : pas encore lus, ou base pas à jour). */
  const [avoirs, setAvoirs] = useState<Record<string, Avoir<AvoirContenu>> | null>(null);
  /** Copies des factures émises (null : pas encore lues, ou base pas à jour) : une facture figée ne se modifie plus. */
  const [figees, setFigees] = useState<Record<string, FactureFigee> | null>(null);
  const drive = useDrive();
  /** `corriger` : l'avoir est suivi d'une nouvelle facture en brouillon, déjà remplie. */
  const [avoirPour, setAvoirPour] = useState<{ row: Row; motif: string; corriger?: boolean } | null>(null);
  const [avoirEnCours, setAvoirEnCours] = useState(false);
  /** « Changer le numéro » : la facture ou le devis dont on corrige le numéro. */
  const [numeroPour, setNumeroPour] = useState<{ row: Row } | { quote: Quote } | null>(null);
  // « Émettre » un brouillon échu : nouvelle échéance proposée (modifiable), puis confirmation.
  const [reemission, setReemission] = useState<{ row: Row; due: string; envoyer?: boolean } | null>(null);
  const [emitting, setEmitting] = useState(false);
  // Lien du contrôle (brouillon échu) : la fiche de cette facture, ouverte dès la liste chargée.
  const [factureAOuvrir, setFactureAOuvrir] = useState<string | null>(null);
  useIntent("facture:open", (id) => {
    if (!id) return;
    // Onglet Devis à l'écran : on passe sur Factures, qui reprend la demande.
    if (quoteMode) {
      setNavSub("factures");
      requestIntent("facture:open", id);
      return;
    }
    setFactureAOuvrir(id);
  });
  useEffect(() => {
    if (!factureAOuvrir || !rows) return;
    const r = rows.find((x) => x.id === factureAOuvrir);
    setFactureAOuvrir(null);
    if (r) setFinView(r);
    else toast("Facture introuvable");
  }, [factureAOuvrir, rows]);
  // Éditeur en page : relecture en cours, empreinte du dernier état enregistré (pour
  // « Modifications non enregistrées »), confirmation de sortie, aperçu affiché ou non.
  const [editorLoading, setEditorLoading] = useState(false);
  const [baseline, setBaseline] = useState("");
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [mobilePreview, setMobilePreview] = useState(false);
  const editorTop = useRef<HTMLDivElement>(null);
  const editing = draft !== null || editorLoading;
  const phone = useIsPhone();
  // Ouvrir l'éditeur (ou revenir à la liste) remonte en haut de la page (pas à l'arrivée sur la page).
  const editingSeen = useRef(editing);
  useEffect(() => {
    if (editingSeen.current === editing) return;
    editingSeen.current = editing;
    editorTop.current?.scrollIntoView({ block: "start" });
  }, [editing]);

  useEffect(() => {
    supabase
      .from("invoices")
      .select("*")
      .order("sort_order")
      .then(({ data, error }) => {
        if (error) setError(true);
        else {
          setError(false);
          // Brouillon : ref vide en base (null) → "" dans l'app.
          const list = ((data as Row[]) ?? []).map((r) => ({ ...r, ref: numeroDe(r.ref) }));
          setCache("invoices", list);
          setRows(list);
        }
      });
    void loadAvoirs<AvoirContenu>().then((l) => l && setAvoirs(Object.fromEntries(l.map((a) => [a.invoice_id, a]))));
    void loadFigees().then((l) => l && setFigees(l));
  }, [live]);

  // Réglages et détails suivis À CHAQUE rafraîchissement : une facture créée sur un autre
  // poste après l'ouverture de la page a ses vrais détails (PDF, aperçu, modification),
  // jamais des valeurs par défaut. Les saisies en cours vivent dans des brouillons à part.
  useEffect(() => {
    if (!appData) return;
    inited.current = true;
    setIssuer((appData.invoiceIssuer as Issuer) ?? DEFAULT_ISSUER);
    setBanks((appData.invoiceBankAccounts as BankAccount[]) ?? []);
    setDetails((appData.invoiceDetails as Record<string, Details>) ?? {});
    setCommissions((appData.creatorCommission as Record<string, number>) ?? {});
    setQuotes(Array.isArray(appData.quotes) ? (appData.quotes as Quote[]) : []);
  }, [appData]);

  // Préparé ailleurs : « Créer le devis » (Tarifs) → nouveau devis ; « Créer la facture » (collab,
  // Compta) ou « Transformer en facture » (devis accepté) → nouvelle facture. Rien n'est encore
  // enregistré (quitter sans enregistrer demande confirmation). Ce qui est préparé pour l'autre
  // onglet (Devis / Factures) y est envoyé sans être lu ici.
  // Le roster doit être lu : le taux de commission vient de la fiche du créateur (sinon la
  // facture partait au taux par défaut, et Reversements suit le taux DE LA FACTURE).
  useEffect(() => {
    if (!rows || !appData || !creators.length) return;
    const peek = peekInvoicePrefill();
    if (!peek) return;
    if ((peek.doc === "devis") !== quoteMode) {
      setNavSub(peek.doc === "devis" ? "devis" : "factures");
      return;
    }
    const p = takeInvoicePrefill();
    if (!p) return;
    const blank = blankDraft(((appData.invoiceBankAccounts as BankAccount[]) ?? [])[0]?.id ?? "", readSettings(appData.comptaSettings).vatRegime !== "assujetti");
    const lines = p.lines.map((l) => ({ id: uid(), label: l.label, qty: 1, unit: l.unit }));
    const commissionRate = p.kind === "commission"
      ? 0 // la commission ne prend pas de commission
      : p.commissionRate != null
        ? p.commissionRate
        : p.creator
        ? rateFor(p.creator, commissionMap(creators), (appData.creatorCommission as Record<string, number>) ?? {}, DEFAULT_COMMISSION)
        : blank.commissionRate;
    const base: Draft = quoteMode
      ? { ...blank, ref: nextQuoteRef(((appData.quotes as Quote[]) ?? []).map((q) => q.ref)), dueDate: addDaysISO(todayISO(), QUOTE_VALIDITY_DAYS), doc: "devis", quoteStatus: "brouillon" }
      : blank;
    const fromQuote = p.details
      ? { ...p.details, items: p.details.items.map((it) => ({ ...it, id: uid() })), ...(p.fromQuote ? { fromQuote: p.fromQuote } : {}) }
      : null;
    // Devis en 3 options (page Tarifs) : un brouillon par option, créés d'un coup, sans
    // ouvrir l'éditeur. Chaque devis garde son option dans les notes.
    if (quoteMode && p.options && p.options.length > 1) {
      const opts = p.options;
      void (async () => {
        const refs: string[] = [];
        for (const [i, o] of opts.entries()) {
          const q = await persistQuote({
            ...base,
            creator: p.creator, brand: p.brand, commissionRate,
            items: o.lines.map((l) => ({ id: uid(), label: l.label, qty: 1, unit: l.unit })),
            notes: `Option ${i + 1} sur ${opts.length} · ${o.titre} : ${o.resume}`,
            ...(p.collabId ? { collabId: p.collabId } : {}),
          });
          if (q) refs.push(`${q.ref} (${o.titre})`);
        }
        toast(refs.length ? `${refs.length} devis en brouillon : ${refs.join(", ")}` : "Devis non créés, réessaie");
      })();
      return;
    }
    setDraft({
      ...base, creator: p.creator, brand: p.brand, commissionRate, items: lines.length ? lines : base.items,
      ...(p.collabId ? { collabId: p.collabId } : {}),
      ...(p.kind === "commission" ? { kind: "commission" as const, clientName: p.brand } : {}),
      ...(p.franchise !== undefined ? { franchise: p.franchise } : {}),
      ...(p.onBehalf !== undefined ? { onBehalf: p.onBehalf } : {}),
      ...(p.currency && p.currency !== "EUR" ? { currency: p.currency } : {}),
      ...(fromQuote ?? {}),
    });
    setBaseline(draftSnapshot(base));
    setConfirmLeave(false);
  }, [rows, appData, creators, quoteMode, setNavSub]);


  // Erreur seulement si rien n'est chargé : un raté de rafraîchissement garde la liste.
  if (error && !rows) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Impossible de charger la facturation.
      </div>
    );
  }
  if (!rows) {
    return (
      <LoadingRows label="Chargement" />
    );
  }

  const invoices = rows; // narrowed: Row[]

  // Taux de commission : la fiche roster (creators.commission) fait foi ; repli
  // sur l'ancien blob puis le défaut. → changer le % sur le roster met à jour les factures.
  const rosterCommission = commissionMap(creators);
  const commissionFor = (creator: string | null) => rateFor(creator, rosterCommission, commissions, DEFAULT_COMMISSION);

  const detailsFor = (r: Row): Details => {
    const existing = details[r.id];
    // Défaut `tpoRef` : les blobs legacy n'ont pas ce champ (ajouté après coup).
    if (existing) return { ...existing, tpoRef: existing.tpoRef ?? "" };
    // Seed depuis une facture "legacy" (montant simple)
    return {
      clientName: r.party,
      clientEmail: "",
      clientAddress: "",
      clientSiret: "",
      clientVat: "",
      tpoRef: "",
      issueDate: todayISO(),
      dueDate: r.date && r.date !== "—" ? r.date : todayISO(),
      items: [{ id: uid(), label: r.party || "Prestation", qty: 1, unit: parseAmount(r.amount) }],
      franchise: true,
      vatRate: 20,
      commissionRate: commissionFor(r.creator),
      bankId: banks[0]?.id ?? "",
      notes: "",
    };
  };

  const periods = periodsFrom(rows.map((r) => r.date));
  const filtered = rows.filter(
    (r) => matchQuery(query, r.ref, r.party, r.creator, r.status) && (statusFilter === "Tous" || shownStatusOf(r) === statusFilter) && inPeriod(r.date, period),
  );
  const statusChips: { value: InvoiceStatus | "Tous"; label: string; dot?: string }[] = [{ value: "Tous", label: "Tous" }, ...STATUS_OPTIONS.map((o) => ({ ...o, dot: STATUS_DOT[o.value] }))];

  // ── Synthèse (bento) : suit le filtre Période (pas le Statut : c'est une ventilation par statut).
  // Sans période : encaissé de l'année + mois courant, impayés sur TOUTES les factures.
  const periodRange = periodToRange(period);
  const focusYm = periodRange ? fullMonthOf(periodRange) : null; // période = un mois entier ?
  const scope = period ? invoices.filter((r) => inPeriod(r.date, period)) : invoices;
  const nowY = new Date().getFullYear();
  const nowM = new Date().getMonth() + 1;
  const bentoY = focusYm ? Number(focusYm.slice(0, 4)) : periodRange ? Number(periodRange.to.slice(0, 4)) : nowY;
  const bentoM = focusYm ? Number(focusYm.slice(5, 7)) : nowM;
  const periodName = periodRange ? rangeLabel(periodRange) : "";
  // Mois de l'encaissement : jour du passage en « Payée » (paid_at) ; anciennes factures sans
  // cette date : l'échéance, et si elle est illisible (« 01/10 » sans année) la date d'émission.
  const ymPaid = (r: Row) => (r.paid_at ? ymOf(parisDay(r.paid_at) ?? "") : null) ?? ymOf(r.date) ?? ymOf(details[r.id]?.issueDate ?? "");
  // Encaissé : classé par jour de paiement (paid_at), pas par échéance (audit 22 nov. 2026).
  const paidDay = (r: Row) => (r.paid_at ? parisDay(r.paid_at) : null) ?? r.date;
  const paidScope = invoices.filter((r) => r.status === "payee" && (period ? inPeriod(paidDay(r), period) : ymPaid(r)?.y === nowY));
  // Chiffre d'affaires en HORS TAXES (choix de Marc, 2026-10-25) : la TVA est due à l'État.
  const htOf = (r: Row) => invoiceHT(parseAmount(r.amount), details[r.id]);
  const encaisse = paidScope.reduce((s, r) => s + htOf(r), 0);
  const monthly = Array.from({ length: 12 }, (_, i) =>
    paidScope.filter((r) => ymPaid(r)?.y === bentoY && ymPaid(r)?.m === i + 1).reduce((s, r) => s + htOf(r), 0),
  );
  // Barre « ce mois » : le mois choisi, sinon le mois courant ; plage libre = total par mois de l'année.
  const barsLabel = focusYm ? `Encaissé HT · ${periodLabel(focusYm).toLowerCase()}` : periodRange ? `Encaissé HT par mois · ${bentoY}` : "Encaissé HT ce mois";
  const barsValue = periodRange && !focusYm ? monthly.reduce((s, v) => s + v, 0) : (monthly[bentoM - 1] ?? 0);
  // ── Marge agence : commission calculée sur le HT (jamais sur la TVA), séparée du TTC.
  // Facture détaillée → lignes + TVA + taux de la facture ; ancienne facture sans
  // détail → montant enregistré considéré HT (franchise), taux du roster. Seuil 100 € inclus.
  const finOf = (r: Row): Totals & { rate: number } => {
    // Même calcul que Reversements et les gains du créateur (src/lib/invoice.ts).
    const t = invoiceTotals(parseAmount(r.amount), details[r.id], commissionFor(r.creator));
    // Facture de commission au créateur : tout le HT revient à l'agence, rien au créateur.
    return details[r.id]?.kind === "commission" ? { ...t, commission: t.ht, reversal: 0 } : t;
  };
  // Synthèse sur la période (brouillons exclus : ce n'est pas encore facturé).
  const billed = scope.filter((r) => r.status !== "brouillon" && r.status !== "annulee");
  const sumFin = (list: Row[]) =>
    list.reduce((a, r) => {
      const f = finOf(r);
      return { ht: a.ht + f.ht, tva: a.tva + f.tva, ttc: a.ttc + f.ttc, commission: a.commission + f.commission, reversal: a.reversal + f.reversal };
    }, { ht: 0, tva: 0, ttc: 0, commission: 0, reversal: 0 });
  const finBilled = sumFin(billed);
  const finPaid = sumFin(billed.filter((r) => r.status === "payee"));
  const margePct = finBilled.ht > 0 ? (finBilled.commission / finBilled.ht) * 100 : 0;
  // À encaisser (TTC), en retard (même règle que le badge) et brouillons : src/lib/facturationResume.ts.
  const resume = encaisserResume(scope);
  // Nombre de factures réglées derrière la case « Encaissé HT ce mois » (ou de la plage).
  const barsCount = paidScope.filter((r) => ymPaid(r)?.y === bentoY && (periodRange && !focusYm ? true : ymPaid(r)?.m === bentoM)).length;

  // ── Éditeur ──
  function openCreate() {
    const compta = readSettings(appData?.comptaSettings);
    const base: Draft = { ...blankDraft(banks[0]?.id ?? "", compta.vatRegime !== "assujetti"), onBehalf: compta.facturation === "mandat" };
    const d: Draft = quoteMode
      ? { ...base, ref: nextQuoteRef(quotes.map((q) => q.ref)), dueDate: addDaysISO(todayISO(), QUOTE_VALIDITY_DAYS), doc: "devis", quoteStatus: "brouillon" }
      : base;
    setDraft(d);
    setBaseline(draftSnapshot(d));
    setConfirmLeave(false);
  }

  /** Une facture enregistrée, telle que l'éditeur la reçoit. */
  function brouillonDe(r: Row, enregistres: Details | undefined): Draft {
    const d = enregistres ? { ...enregistres, tpoRef: enregistres.tpoRef ?? "" } : detailsFor(r);
    return { ...d, id: r.id, ref: r.ref, brand: marqueDe(r), creator: r.creator ?? "", status: r.status };
  }

  // Ouvre la modification sur les détails RELUS à l'instant (jamais sur une copie périmée
  // ou pas encore chargée : enregistrer écraserait les vraies lignes de la facture).
  async function openEdit(r: Row) {
    if (editorLoading) return;
    if (figees?.[r.id]) return toast(`Facture ${r.ref} émise : elle ne change plus`);
    setEditorLoading(true);
    setConfirmLeave(false);
    let fresh: Record<string, Details>;
    try {
      invalidateAppState();
      fresh = ((await getAppState())["invoiceDetails"] as Record<string, Details>) ?? {};
    } catch {
      setEditorLoading(false);
      toast("Lecture impossible : réessaie dans un instant");
      return;
    }
    setDetails(fresh);
    const next = brouillonDe(r, fresh[r.id]);
    setDraft(next);
    setBaseline(draftSnapshot(next));
    setEditorLoading(false);
  }

  /** Retour à la liste. Avec des modifications non enregistrées, on demande d'abord. */
  function closeEditor(force = false) {
    if (!force && draft && draftSnapshot(draft) !== baseline) {
      setConfirmLeave(true);
      return;
    }
    setConfirmLeave(false);
    setMobilePreview(false);
    setDraft(null);
  }

  // ── Devis ──
  /** Ouvre un devis sur sa version RELUE à l'instant (un autre poste a pu le modifier). */
  async function openEditQuote(q: Quote) {
    if (editorLoading) return;
    setEditorLoading(true);
    setConfirmLeave(false);
    let fresh: Quote | undefined;
    try {
      invalidateAppState();
      fresh = ((await getAppState())["quotes"] as Quote[] | undefined)?.find((x) => x.id === q.id);
    } catch {
      setEditorLoading(false);
      toast("Lecture impossible : réessaie dans un instant");
      return;
    }
    const src = fresh ?? q;
    const next: Draft = { ...src, tpoRef: src.tpoRef ?? "", status: "brouillon", doc: "devis", quoteStatus: src.status };
    setDraft(next);
    setBaseline(draftSnapshot(next));
    setEditorLoading(false);
  }

  /**
   * Écrit un devis dans le blob agence (entrée par entrée : un autre poste ne perd pas le
   * sien), numéro recalculé juste avant. null si la lecture ou l'écriture échoue.
   */
  async function persistQuote(draft: Draft): Promise<Quote | null> {
    const isNew = !draft.id;
    invalidateAppState();
    let freshQuotes: Quote[];
    try {
      freshQuotes = ((await getAppState())["quotes"] as Quote[] | undefined) ?? [];
    } catch {
      return null;
    }
    const prev = draft.id ? freshQuotes.find((x) => x.id === draft.id) : undefined;
    const quote: Quote = {
      ...detailPartOf(draft),
      id: draft.id ?? `q${uid()}`,
      ref: isNew ? nextQuoteRef(freshQuotes.map((x) => x.ref)) : draft.ref,
      brand: draft.brand.trim(),
      creator: draft.creator,
      status: draft.quoteStatus ?? "brouillon",
      createdAt: prev?.createdAt ?? todayISO(),
      ...(draft.collabId ? { collabId: draft.collabId } : {}),
      ...(prev?.invoiceId ? { invoiceId: prev.invoiceId } : {}),
    };
    if (!(await listAppStateKey("quotes", [quote], [], true))) return null;
    setQuotes((list) => (list.some((x) => x.id === quote.id) ? list.map((x) => (x.id === quote.id ? quote : x)) : [quote, ...list]));
    return quote;
  }

  /** Enregistre un devis (entrée par entrée dans le blob agence : un autre poste ne perd pas le sien). */
  async function doSaveQuote(draft: Draft) {
    const isNew = !draft.id;
    invalidateAppState();
    let freshQuotes: Quote[];
    try {
      freshQuotes = ((await getAppState())["quotes"] as Quote[] | undefined) ?? [];
    } catch {
      toast("Erreur, réessaie");
      return;
    }
    const prev = draft.id ? freshQuotes.find((x) => x.id === draft.id) : undefined;
    const quote: Quote = {
      ...detailPartOf(draft),
      id: draft.id ?? `q${uid()}`,
      // Numéro recalculé juste avant la création (deux postes en même temps : pas de doublon).
      ref: isNew ? nextQuoteRef(freshQuotes.map((x) => x.ref)) : draft.ref,
      brand: draft.brand.trim(),
      creator: draft.creator,
      status: draft.quoteStatus ?? "brouillon",
      createdAt: prev?.createdAt ?? todayISO(),
      ...(draft.collabId ? { collabId: draft.collabId } : {}),
      ...(prev?.invoiceId ? { invoiceId: prev.invoiceId } : {}),
      // Date d'envoi (relances J+2, J+5, J+10) : gardée, ou posée au passage à « Envoyé » depuis l'éditeur.
      ...(prev?.sentAt ? { sentAt: prev.sentAt } : draft.quoteStatus === "envoye" ? { sentAt: todayISO() } : {}),
      ...(prev?.relances ? { relances: prev.relances } : {}),
    };
    if (!(await listAppStateKey("quotes", [quote], [], true))) {
      toast("Erreur, réessaie");
      return;
    }
    setQuotes((list) => (list.some((x) => x.id === quote.id) ? list.map((x) => (x.id === quote.id ? quote : x)) : [quote, ...list]));
    toast(isNew ? `Devis ${quote.ref} créé ✓` : "Devis modifié ✓");
    setConfirmLeave(false);
    setMobilePreview(false);
    setDraft(null);
  }

  /** Change un seul champ d'un devis enregistré (statut…), affiché tout de suite, annulé si la base refuse. */
  async function patchQuote(q: Quote, patch: Partial<Quote>, okMsg?: string) {
    // Date d'envoi gardée au passage à « Envoyé » : les relances J+2, J+5, J+10 partent d'elle.
    const next = { ...q, ...patch, ...(patch.status === "envoye" && !q.sentAt ? { sentAt: todayISO() } : {}) };
    setQuotes((list) => list.map((x) => (x.id === q.id ? next : x)));
    if (!(await listAppStateKey("quotes", [next]))) {
      setQuotes((list) => list.map((x) => (x.id === q.id ? q : x)));
      toast("Devis non enregistré, réessaie");
      return false;
    }
    if (okMsg) toast(okMsg);
    return true;
  }

  async function deleteQuote(q: Quote) {
    if (!(await listAppStateKey("quotes", [], [q.id]))) return toast("Suppression impossible, réessaie");
    setQuotes((list) => list.filter((x) => x.id !== q.id));
    toast(`Devis ${q.ref} supprimé`);
  }

  function quoteHTML(q: Quote): string {
    const t = totalsOf(q.items ?? [], q.franchise, q.vatRate, q.commissionRate);
    return invoiceHTML({ issuer, bank: null, details: { ...q, tpoRef: q.tpoRef ?? "" }, ref: q.ref, brand: q.brand, creator: q.creator || null, totals: t, creatorLegal: legalOf(q.creator), doc: "devis" });
  }

  /**
   * « Envoyer au client » d'une facture ou d'un devis : le PDF est fabriqué (même rendu que
   * « Enregistrer en PDF », numéro, montants et mentions lus tels quels), l'adresse est celle
   * du document, sinon celle de la marque dans Contacts. Le rédacteur de mails de l'app
   * s'ouvre (partnerships@, délai d'annulation), PDF joint : Marc relit et touche Envoyer.
   * PDF impossible à fabriquer : le rédacteur s'ouvre sans pièce jointe et le dit ;
   * « Enregistrer en PDF » reste le repli.
   */
  async function openDocMail(o: { kind: "facture" | "devis" | "avoir"; factureRef?: string; acompte?: boolean; id: string; ref: string; html: string; emis?: DocEmis; docEmail: string; names: string[]; amount: string; date: string; quoteId?: string; relance?: string; sentOn?: string; createur?: string | null }) {
    if (preparingRef.current) return;
    preparingRef.current = true;
    setPreparing(o.id);
    toast(`Préparation du PDF ${o.kind === "devis" ? "du devis" : o.kind === "avoir" ? "de l'avoir" : "de la facture"} ${o.ref}…`, { variant: "info" });
    void envoisPrets(); // la réponse arrive pendant que le PDF se fabrique
    try {
      const docTo = firstEmail(o.docEmail);
      const [pdf, found] = await Promise.all([
        // Document émis : exactement le fichier rangé.
        (o.emis ? lirePdf(o.emis) : Promise.resolve(null)).then((f) => (f ? readAttachment(f) : htmlToPdfAttachment(o.html))).catch(() => null),
        docTo ? Promise.resolve("") : brandContactEmail(o.names).catch(() => ""),
      ]);
      const to = docTo || found;
      // Le lien qui dit si la marque a bien reçu le document (page « Envois »). Sans lui, le mail part comme avant.
      const envoi = await preparerEnvoi({ type: o.kind, titre: `${o.kind === "devis" ? "Devis" : o.kind === "avoir" ? "Avoir" : "Facture"} ${o.ref}`, ref: o.ref, marque: o.names[0] ?? null, createur: o.createur || null, objet_id: o.id, destinataire: to || null, reprendre: !!o.emis || !!o.relance }, pdf);
      const { subject, body: texte } = docMailText({ kind: o.kind, factureRef: o.factureRef, acompte: o.acompte, ref: o.ref, issuerName: issuer.name, amount: o.amount, date: o.date, relance: o.relance, sentOn: o.sentOn });
      const body = envoi ? avecLien(texte, ligneLien(envoi)) : texte;
      const now = Date.now();
      const m = {
        key: docMailKey(o.kind, o.id), to, subject, body, attachments: pdf ? [pdf] : [], box: "partnerships" as const, rev: now, n: now, ref: o.ref,
        // Adresse devinée (fiche de la marque dans Contacts), pas écrite sur le document.
        ...(found && !docTo ? { toNote: "Adresse prise dans Contacts, pas sur le document : vérifie-la avant d'envoyer." } : {}),
        ...(o.quoteId ? { quoteId: o.quoteId, unconfirmedHint: "S'il est bien dans Envoyés, passe le devis « Envoyé » à la main." } : {}),
      };
      setDocMail(m);
      if (!pdf) toast("PDF non joint : passe par « Enregistrer en PDF », puis joins le fichier", { variant: "warning" });
      else if (!to) toast("Adresse du client introuvable : indique le destinataire", { variant: "warning" });
    } finally {
      preparingRef.current = false;
      setPreparing(null);
    }
  }

  /**
   * Envoi échoué ou annulé : la fenêtre de CE document revient (pas celle du dernier document
   * préparé). Déjà rouverte par un nouveau « Envoyer au client » : la préparation la plus
   * récente est gardée, ré-agrandie.
   */
  function reopenDocMail(m: DocMail) {
    setDocMail((cur) => (cur && cur.key === m.key && (cur.rev ?? 0) > (m.rev ?? 0) ? { ...cur, n: Date.now() } : { ...m, n: Date.now() }));
  }

  /**
   * Mail du devis vraiment parti : un brouillon passe « Envoyé » (`markQuoteSent` de
   * docMailDb.ts, aussi appelé par « Réessayer » des envois échoués).
   */
  async function markQuoteSent(id: string, ref: string) {
    try {
      const next = await markQuoteSentInBlob<Quote>(id);
      if (!next) return;
      setQuotes((list) => list.map((x) => (x.id === id ? next : x)));
      toast(`Devis ${ref} marqué « Envoyé »`);
    } catch {
      toast(`Mail envoyé, mais le devis ${ref} n'est pas passé « Envoyé » : change son statut`, { variant: "warning" });
    }
  }

  /** Devis au client, PDF joint ; il passe « Envoyé » seulement une fois le mail parti. */
  function sendQuote(q: Quote, relance?: string) {
    const t = totalsOf(q.items ?? [], q.franchise, q.vatRate, q.commissionRate);
    const amount = q.franchise ? `${money(t.ht, q.currency)} HT` : `${money(t.ht, q.currency)} HT (${money(t.ttc, q.currency)} TTC)`;
    void openDocMail({ kind: "devis", id: q.id, ref: q.ref, html: quoteHTML(q), docEmail: q.clientEmail, names: brandNames(q.brand, q.clientName), amount, date: frDate(q.dueDate), createur: q.creator, quoteId: q.id, ...(relance ? { relance, sentOn: q.sentAt ? frDate(q.sentAt) : undefined } : {}) });
  }

  /** Relance d'un devis envoyé (J+2, J+5, J+10) : le mail est préparé, la relance sort de « À relancer ». */
  function relanceQuote(q: Quote, relance: string) {
    sendQuote(q, relance);
    if (!(q.relances ?? []).includes(relance)) void patchQuote(q, { relances: [...(q.relances ?? []), relance] });
  }

  /** La facture tirée d'un devis, si elle vaut encore (ni annulée, ni supprimée). */
  const factureDuDevis = (q: Quote) => invoices.find((x) => x.id === q.invoiceId && x.status !== "annulee");
  const acomptesDe = (q: Quote) => acomptesDuDevis(q.id, invoices, details);
  /** « Acompte 2026-014 · Facture 2026-018 » : ce qui a déjà été facturé d'un devis. */
  function facturesDuDevis(q: Quote): string {
    const f = factureDuDevis(q);
    return [...acomptesDe(q).map((a) => `Acompte ${a.ref || "en brouillon"}`), f ? `Facture ${numeroDe(f.ref) || "en brouillon"}` : ""].filter(Boolean).join(" · ");
  }

  /** Devis avec acompte → facture d'acompte (une ligne, % du devis), à vérifier puis enregistrer. */
  function acompteInvoice(q: Quote) {
    if (!q.acompte) return;
    const t = totalsOf(q.items ?? [], q.franchise, q.vatRate, q.commissionRate);
    const m = acompteMontants(q.acompte, t.ht, t.ttc);
    const ok = putInvoicePrefill({
      creator: q.creator,
      brand: q.brand,
      lines: [],
      franchise: q.franchise,
      ...(q.onBehalf !== undefined ? { onBehalf: q.onBehalf } : {}),
      ...(q.collabId ? { collabId: q.collabId } : {}),
      ...(q.currency && q.currency !== "EUR" ? { currency: q.currency } : {}),
      details: {
        clientName: q.clientName,
        clientEmail: q.clientEmail,
        clientAddress: q.clientAddress,
        clientSiret: q.clientSiret,
        clientVat: q.clientVat,
        tpoRef: q.tpoRef ?? "",
        items: [{ id: uid(), label: `Acompte de ${q.acompte} % sur le devis ${q.ref}`, qty: 1, unit: m.ht }],
        vatRate: q.vatRate,
        commissionRate: q.commissionRate,
        notes: `Acompte à régler à la signature du devis ${q.ref}. Le solde sera facturé à la livraison.`,
        acompteDevis: q.id,
      },
    });
    if (!ok) return toast("Impossible de préparer la facture d'acompte");
    setNavSub("factures");
  }

  /** Devis accepté → formulaire de collab prérempli (page Collabs) ; rien n'est créé sans « Créer ». */
  function collabFromQuote(q: Quote) {
    const t = totalsOf(q.items ?? [], q.franchise, q.vatRate, q.commissionRate);
    requestIntent("collab:new", JSON.stringify(collabDepuisDevis(q, t.ht)));
    window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "collabs" }));
  }

  /**
   * Devis accepté → nouvelle facture (onglet Factures) avec tout son contenu, à vérifier puis enregistrer.
   * L'acompte déjà facturé en est retiré.
   */
  function convertQuote(q: Quote) {
    if (factureDuDevis(q)) return toast(`Devis déjà facturé : ${facturesDuDevis(q)}`);
    const acomptes = acomptesDe(q);
    if (acomptes.some((a) => !a.ref)) return toast("La facture d'acompte est en brouillon : émets-la ou supprime-la d'abord", { variant: "warning" });
    const ok = putInvoicePrefill({
      creator: q.creator,
      brand: q.brand,
      lines: [],
      franchise: q.franchise,
      ...(q.onBehalf !== undefined ? { onBehalf: q.onBehalf } : {}),
      ...(q.collabId ? { collabId: q.collabId } : {}),
      // Devis en devise : la facture s'ouvre dans la même devise (taux du jour à saisir).
      ...(q.currency && q.currency !== "EUR" ? { currency: q.currency } : {}),
      fromQuote: q.id,
      details: {
        clientName: q.clientName,
        clientEmail: q.clientEmail,
        clientAddress: q.clientAddress,
        clientSiret: q.clientSiret,
        clientVat: q.clientVat,
        tpoRef: q.tpoRef ?? "",
        items: [...(q.items ?? []), ...lignesAcompte(acomptes)],
        vatRate: q.vatRate,
        commissionRate: q.commissionRate,
        notes: q.notes,
      },
    });
    if (!ok) return toast("Impossible de préparer la facture");
    setNavSub("factures");
  }

  /** Montant TTC d'une facture, dans sa devise. */
  const ttcDe = (d: Details) => money(totalsOf(d.items, d.franchise, d.vatRate, 0).ttc, d.currency);
  const partyDe = (d: Draft) => (d.creator ? `${d.brand.trim()} × ${firstName(d.creator)}` : d.brand.trim());

  /** Émettre est définitif : on demande avant, avec ce qui manque sur la facture. */
  function confirmerEmission(d: Draft, envoyer = false): Promise<boolean> {
    const m = manque(d, d.creator || null);
    return askConfirm({
      title: "Émettre la facture",
      message: `${partyDe(d)} · ${ttcDe(d)}. Elle reçoit son numéro, et son contenu ne change plus. Pour la corriger ensuite, il faudra un avoir.${m.length ? ` Il manque : ${m.join(", ")}.` : ""}`,
      confirmLabel: envoyer ? "Émettre et envoyer" : "Émettre",
    });
  }

  /** Bouton de l'éditeur. `emettre` : le brouillon est enregistré, puis émis (« En attente »). */
  async function saveDraft(emettre = false) {
    if (!draft || savingRef.current) return;
    if (!draft.brand.trim()) {
      toast("Renseigne la marque / campagne");
      return;
    }
    savingRef.current = true;
    try {
      const d: Draft = emettre ? { ...draft, status: "attente" } : draft;
      const mauvaise = emettre ? erreurEcheance(d.dueDate, todayISO()) : null;
      if (mauvaise) return void toast(mauvaise);
      if (emettre && !(await confirmerEmission(d))) return;
      // Facture émise avant le verrou, encore modifiable : l'enregistrer la bloque.
      const emise = d.doc !== "devis" && !!figees && dejaEmise(invoices.find((x) => x.id === d.id) ?? {});
      if (emise && !(await askConfirm({ title: "Enregistrer la facture", message: "Elle est déjà émise. Une fois enregistrée, son contenu ne change plus. Pour la corriger ensuite, il faudra un avoir.", confirmLabel: "Enregistrer" }))) return;
      setSaving(true);
      await (d.doc === "devis" ? doSaveQuote(d) : doSaveDraft(d));
    } catch {
      toast("Erreur, réessaie");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  /** Copie d'une facture émise : affichée tout de suite, puis son PDF est fabriqué et rangé sans bloquer. */
  function retenirFigee(f: FactureFigee) {
    setFigees((m) => ({ ...m, [f.invoice_id]: f }));
    if (f.pdf_path === null) void rangerPdf(docFigee(f)).then((pdf_path) => pdf_path && setFigees((m) => ({ ...m, [f.invoice_id]: { ...f, pdf_path } })));
  }

  type Ecrite = { ok: boolean; draft: Draft; row?: Row; figee?: FactureFigee | null };
  /**
   * Écrit une facture : sa ligne (toujours en brouillon au départ), ses détails, puis son statut.
   * L'émission vient en dernier : si une étape échoue, la facture reste un brouillon, et un nouveau clic
   * reprend sans doublon. Émise, elle reçoit son numéro, la base en garde une copie et son PDF est rangé.
   */
  async function ecrireFacture(draft: Draft): Promise<Ecrite> {
    const saved = draft.id ? invoices.find((x) => x.id === draft.id) : undefined;
    const avant = saved ?? { status: "brouillon", ref: "" };
    const emission = passeEmise(avant, draft.status);
    const echec = (m: string): Ecrite => {
      toast(m, { variant: "warning" });
      return { ok: false, draft };
    };
    if (retourBrouillonInterdit(avant, draft.status)) return echec(`Facture ${numeroDe(avant.ref)} émise : elle ne redevient pas un brouillon`);
    let row = saved;
    if (draft.id) {
      // Relue à l'instant : un autre appareil (ou Alfred) a pu l'émettre ou la marquer payée entre-temps.
      const [lue, figee] = await Promise.all([lireFacture(draft.id), estFigee(draft.id)]);
      if (!lue || figee === null) return echec("Lecture impossible : réessaie dans un instant");
      if (!saved || lue === "absente") return echec("Cette facture n'existe plus : recharge la page");
      row = { ...saved, collab_id: lue.collab_id };
      if (figee || numeroDe(lue.ref) !== numeroDe(avant.ref) || (lue.status || "brouillon") !== (avant.status || "brouillon")) return echec("Cette facture a changé sur un autre appareil : recharge la page");
    }
    // Datée du jour de l'émission : numéros et dates suivent le même ordre.
    if (emission) draft = { ...draft, issueDate: todayISO() };
    const t = totalsOf(draft.items, draft.franchise, draft.vatRate, draft.commissionRate);
    const ligne = {
      party: partyDe(draft),
      // Montant enregistré EN EUROS (facture en devise : convertie au taux de la facture).
      amount: euro2(t.ttc * (eurRateOf(draft) ?? 1)),
      date: draft.dueDate || "—",
      creator: draft.creator || null,
    };
    if (!row) {
      const cree = await dbInsert("invoices", { ...ligne, status: "brouillon", sort_order: nextOrder(invoices) });
      if (!cree) return echec("Erreur, réessaie");
      const nouvelle: Row = { ...(cree as unknown as Row), ref: "" };
      row = nouvelle;
      draft = { ...draft, id: nouvelle.id };
      setRows((l) => [nouvelle, ...(l ?? [])]);
      // La facture existe : un nouveau clic la MODIFIE (jamais de doublon).
      setDraft((d) => (d && !d.id ? { ...d, id: nouvelle.id } : d));
    }
    const id = row.id;
    const detail = detailPartOf(draft);
    // N'envoie QUE la facture concernée : un autre poste qui en enregistre une autre ne perd pas la sienne.
    if (!(await mergeAppStateKey("invoiceDetails", { [id]: detail }))) return echec(emission ? "Facture non émise, réessaie" : "Facture non enregistrée, réessaie");
    setDetails((m) => ({ ...m, [id]: detail }));
    if (saved && !(await dbUpdate("invoices", id, ligne))) return echec("Erreur, réessaie");
    if (draft.collabId && (await setCollabLink("invoices", id, draft.collabId)) === "ok") row = { ...row, collab_id: draft.collabId };
    let ref = numeroDe(row.ref);
    if (draft.status !== row.status) {
      // Numéro à l'émission, créateur prévenu quand la marque a payé, collab qui avance : factureStatutDb.ts.
      const modes = (appData?.collabCashMode as Record<string, string> | undefined) ?? {};
      const r = await changerStatutFacture({ id, ref: row.ref, before: row.status, creator: ligne.creator, party: ligne.party, kind: draft.kind, collabId: row.collab_id }, draft.status, modes, (m) => toast(m));
      if (!r) return echec(emission ? "Facture non émise, réessaie" : "Statut non enregistré, réessaie");
      ref = r.ref;
      if (emission && !ref) toast("Facture émise, mais son numéro n'a pas pu être relu : recharge la page", { variant: "warning" });
    }
    const ecrite: Row = { ...row, ...ligne, status: draft.status, ref };
    draft = { ...draft, ref };
    setRows((l) => l?.map((x) => (x.id === id ? ecrite : x)) ?? l);
    const figee = dejaEmise(ecrite) ? await figerFacture(id) : null;
    if (figee) retenirFigee(figee);

    // Facture tirée d'un devis : le devis passe « Accepté » et garde sa facture.
    if (draft.fromQuote) {
      invalidateAppState();
      const q = ((await getAppState().catch(() => null))?.quotes as Quote[] | undefined)?.find((x) => x.id === draft.fromQuote);
      const done: Quote | null = q ? { ...q, status: "accepte", invoiceId: id } : null;
      if (done && (await listAppStateKey("quotes", [done]))) setQuotes((list) => list.map((x) => (x.id === done.id ? done : x)));
    }
    // Mémorise la commission par créateur (écriture de SA seule entrée).
    if (draft.creator) {
      const { creator, commissionRate } = draft;
      setCommissions((m) => ({ ...m, [creator]: commissionRate }));
      await mergeAppStateKey("creatorCommission", { [creator]: commissionRate });
    }
    return { ok: true, draft, row: ecrite, figee };
  }

  /** Enregistre la facture de l'éditeur, puis le ferme. Émise : sa fiche s'ouvre, avec « Envoyer au client ». */
  async function doSaveDraft(d: Draft) {
    const emission = passeEmise((d.id ? invoices.find((x) => x.id === d.id) : null) ?? { status: "brouillon", ref: "" }, d.status);
    const w = await ecrireFacture(d);
    if (!w.ok || !w.row) return;
    toast(emission ? `Facture ${numeroAffiche(w.row.ref)} émise ✓` : d.id ? "Facture modifiée ✓" : "Facture créée ✓");
    setConfirmLeave(false);
    setMobilePreview(false);
    setDraft(null);
    if (emission) setFinView(w.row);
  }

  /**
   * Émet un brouillon de la liste, sur ses détails relus à l'instant, par le circuit de l'éditeur.
   * `echeance` : choisie dans la fenêtre « Émettre » d'un brouillon échu, qui a déjà demandé confirmation.
   */
  async function emettre(r: Row, o: { statut?: InvoiceStatus; echeance?: string; envoyer?: boolean } = {}): Promise<Ecrite | null> {
    let frais: Details | undefined;
    try {
      invalidateAppState();
      frais = ((await getAppState())["invoiceDetails"] as Record<string, Details> | undefined)?.[r.id];
    } catch {
      toast("Lecture impossible : réessaie dans un instant");
      return null;
    }
    const d: Draft = { ...brouillonDe(r, frais), status: o.statut ?? "attente", ...(o.echeance ? { dueDate: o.echeance } : {}) };
    if (!d.brand.trim()) {
      toast("Renseigne la marque / campagne : ouvre « Modifier »");
      return null;
    }
    // Échéance passée : la fenêtre « Émettre » en propose une nouvelle, puis reprend ici.
    if (d.status === "attente" && erreurEcheance(d.dueDate, todayISO())) {
      setReemission({ row: r, due: nouvelleEcheance(todayISO()), envoyer: o.envoyer });
      return null;
    }
    if (!o.echeance && !(await confirmerEmission(d, o.envoyer))) return null;
    const w = await ecrireFacture(d);
    if (!w.ok || !w.row) return null;
    toast(`Facture ${numeroAffiche(w.row.ref)} émise ✓`);
    return w;
  }

  /** « Dupliquer » : une nouvelle facture, même client et mêmes lignes. Rien n'est écrit avant « Enregistrer ». */
  function dupliquer(r: Row) {
    const jour = todayISO();
    setDraft({ ...detailsDepuis(figees?.[r.id]?.contenu.details ?? detailsFor(r), { jour, echeance: addDaysISO(jour, DELAI_PAIEMENT_JOURS), id: uid }), id: null, ref: "", brand: marqueDe(r), creator: r.creator ?? "", status: "brouillon" });
    setBaseline("");
    setConfirmLeave(false);
  }

  /** Une facture émise s'imprime depuis sa copie figée ; les autres, depuis leurs détails du moment. */
  function buildHTML(r: Row, d: Details = detailsFor(r), g: FactureFigee | undefined = figees?.[r.id]): string {
    if (g) return htmlFigee(g);
    return invoiceHTML({
      issuer, bank: banks.find((b) => b.id === d.bankId) ?? null, details: d, ref: r.ref, brand: marqueDe(r), creator: r.creator,
      totals: totalsOf(d.items, d.franchise, d.vatRate, d.commissionRate), creatorLegal: legalOf(r.creator),
    });
  }
  const emisDe = (r: Row): DocEmis | undefined => (figees?.[r.id] ? docFigee(figees[r.id]) : undefined);

  /** Mentions absentes d'une facture, d'après le vendeur imprimé (l'agence, ou le créateur en mandat). */
  function manque(d: Details, creator: string | null): string[] {
    const mandat = !!d.onBehalf && !!creator && d.kind !== "commission";
    const legal = legalOf(creator);
    return mentionsManquantes({ ...d, vendeur: mandat ? { address: legal?.address, siret: legal?.siren } : issuer });
  }

  const voirAvoir = (a: Avoir<AvoirContenu>) => setPreview({ html: htmlAvoir(a), ref: a.ref, emis: docAvoir(a) });
  function sendAvoir(a: Avoir<AvoirContenu>, r: Row) {
    const d = a.contenu.details;
    void openDocMail({ kind: "avoir", id: a.id, ref: a.ref, html: htmlAvoir(a), emis: docAvoir(a), docEmail: d.clientEmail, names: brandNames(partyBrand(r.party), d.clientName), amount: money(a.ttc, d.currency), date: frDate(a.date_emission), createur: r.creator, factureRef: a.invoice_ref });
  }

  /**
   * Avoir total : la base le numérote et annule la facture d'un seul coup. « Corriger » enchaîne sur une
   * nouvelle facture déjà remplie, enregistrée tout de suite en brouillon.
   */
  async function faireAvoir({ row: r, motif, corriger }: { row: Row; motif: string; corriger?: boolean }) {
    if (avoirEnCours) return;
    setAvoirEnCours(true);
    try {
      const g = figees?.[r.id]?.contenu;
      // Pas encore figée : les détails sont relus frais, l'avoir reprend les vraies lignes de la facture.
      if (!g) invalidateAppState();
      const d = g?.details ?? ((await getAppState())["invoiceDetails"] as Record<string, Details> | undefined)?.[r.id];
      if (!d?.issueDate || !d.items?.length) return void toast("Ouvre « Modifier » et complète la facture (date, lignes) avant l'avoir", { variant: "warning" });
      const t = totalsOf(d.items, d.franchise, d.vatRate, d.commissionRate);
      const contenu: AvoirContenu = g
        ? { issuer: g.issuer ?? DEFAULT_ISSUER, details: d, brand: g.brand, creator: g.creator, creatorLegal: g.creatorLegal }
        : { issuer, details: d, brand: marqueDe(r), creator: r.creator, creatorLegal: legalOf(r.creator) };
      const a = await creerAvoir<AvoirContenu>({ invoiceId: r.id, motif: motif.trim(), ht: t.ht, tva: t.tva, ttc: t.ttc, contenu });
      if ("erreur" in a) return void toast(a.erreur, { variant: "warning" });
      setAvoirs((m) => ({ ...m, [r.id]: a }));
      setRows((list) => list?.map((x) => (x.id === r.id ? { ...x, status: "annulee" as const } : x)) ?? list);
      setAvoirPour(null);
      if (a.pdf_path === null) void rangerPdf(docAvoir(a)).then((pdf_path) => pdf_path && setAvoirs((m) => ({ ...m, [r.id]: { ...a, pdf_path } })));
      if (!corriger) {
        toast(`Avoir ${a.ref} créé, facture ${r.ref} annulée`);
        return voirAvoir(a);
      }
      const jour = todayISO();
      const w = await ecrireFacture({
        ...detailsDepuis(d, { jour, echeance: addDaysISO(jour, DELAI_PAIEMENT_JOURS), id: uid, remplace: { facture: r.ref, avoir: a.ref } }),
        id: null, ref: "", brand: contenu.brand, creator: r.creator ?? "", status: "brouillon", ...(r.collab_id ? { collabId: r.collab_id } : {}),
        // Facture tirée d'un devis : le devis suit la nouvelle.
        fromQuote: quotes.find((q) => q.invoiceId === r.id)?.id,
      });
      setDraft(w.draft);
      setBaseline(w.ok ? draftSnapshot(w.draft) : "");
      setConfirmLeave(false);
      if (w.ok) toast(`Avoir ${a.ref} créé. Corrige la nouvelle facture, puis « Émettre »`);
    } catch {
      toast("Lecture impossible : réessaie dans un instant");
    } finally {
      setAvoirEnCours(false);
    }
  }

  /** Commission et taux de change d'une facture émise : jamais imprimés, ils restent modifiables. */
  async function enregistrerSuivi(r: Row, s: { commissionRate: number; fxRate?: number }): Promise<boolean> {
    try {
      invalidateAppState();
      const frais = ((await getAppState())["invoiceDetails"] as Record<string, Details> | undefined)?.[r.id];
      if (!frais) throw new Error("détails absents");
      const d: Details = { ...frais, commissionRate: s.commissionRate, ...(s.fxRate ? { fxRate: s.fxRate } : {}) };
      if (!(await mergeAppStateKey("invoiceDetails", { [r.id]: d }))) throw new Error("refus");
      setDetails((m) => ({ ...m, [r.id]: d }));
      // Facture en devise : le montant enregistré est en euros, il suit le taux.
      if (d.fxRate !== frais.fxRate) {
        const amount = euro2(totalsOf(d.items, d.franchise, d.vatRate, 0).ttc * (eurRateOf(d) ?? 1));
        if (!(await dbUpdate("invoices", r.id, { amount }))) throw new Error("refus");
        setRows((l) => l?.map((x) => (x.id === r.id ? { ...x, amount } : x)) ?? l);
      }
      toast("Enregistré ✓");
      return true;
    } catch {
      toast("Non enregistré, réessaie");
      return false;
    }
  }

  /**
   * Un document émis donne le fichier rangé à l'émission. Sinon (brouillon, devis, fichier illisible) :
   * l'impression du navigateur, « Enregistrer au format PDF ».
   */
  async function enregistrerPdf(html: string, emis?: DocEmis) {
    if (emis?.chemin === null) toast("Préparation du PDF…", { variant: "info" });
    const f = emis ? await lirePdf(emis) : null;
    if (f) telechargerFichier(f);
    else printHtml(html);
  }

  /** « Émettre » depuis la liste ou la fiche : la fiche de la facture émise s'ouvre, avec « Envoyer au client ». */
  async function emettrePuisVoir(r: Row) {
    const w = await emettre(r);
    if (w?.row) setFinView(w.row);
  }

  /** Facture au client, PDF joint (son statut ne change pas). Un brouillon est d'abord émis, après confirmation. */
  async function sendInvoice(r: Row) {
    if (r.status !== "brouillon") return openInvoiceMail(r, detailsFor(r), figees?.[r.id]);
    const w = await emettre(r, { envoyer: true });
    if (w?.row?.ref) openInvoiceMail(w.row, w.draft, w.figee ?? undefined);
  }

  function openInvoiceMail(r: Row, enregistres: Details, g: FactureFigee | undefined) {
    const d = g?.contenu.details ?? enregistres;
    void openDocMail({ kind: "facture", acompte: !!d.acompteDevis, id: r.id, ref: r.ref, html: buildHTML(r, d, g), emis: g && docFigee(g), docEmail: d.clientEmail, names: brandNames(partyBrand(r.party), d.clientName), amount: ttcDe(d), date: frDate(d.dueDate), createur: r.creator });
  }

  /** Les factures qui citent ce numéro dans leurs lignes ou leurs notes : elles ne se corrigent pas seules. */
  const citantes = (ref: string, sauf?: string): string[] =>
    invoices
      .filter((x) => {
        const d = x.id === sauf ? null : (figees?.[x.id]?.contenu.details ?? details[x.id]);
        return !!d && cite([d.notes, ...(d.items ?? []).map((i) => i.label)].join("\n"), ref);
      })
      .map((x) => (numeroDe(x.ref) ? `La facture ${x.ref} cite l'ancien numéro : elle ne change pas toute seule.` : "Une facture en brouillon cite l'ancien numéro : corrige-la aussi."));

  /** Numéro d'une facture corrigé. Émise et copiée : son PDF est refait. Son mail déjà préparé aussi. */
  async function changerNumero(r: Row, ref: string): Promise<boolean> {
    const w = await changerNumeroFacture(r.id, r.ref, ref);
    if ("erreur" in w) {
      toast(w.erreur, { variant: "warning" });
      return false;
    }
    setRows((list) => list?.map((x) => (x.id === r.id ? { ...x, ref: w.ref } : x)) ?? list);
    toast(`Facture ${r.ref} : son numéro est maintenant ${w.ref} ✓`);
    const copies = figees ? await loadFigees() : null;
    const g = copies?.[r.id];
    if (copies) setFigees(copies);
    if (g && !g.pdf_path) void rangerPdf(docFigee(g)).then((pdf_path) => pdf_path && setFigees((m) => ({ ...m, [r.id]: { ...g, pdf_path } })));
    if (docMail?.key === docMailKey("facture", r.id)) openInvoiceMail({ ...r, ref: w.ref }, detailsFor(r), g);
    return true;
  }

  /** Numéro d'un devis corrigé, sur sa version relue à l'instant. */
  async function changerNumeroDevis(q: Quote, ref: string): Promise<boolean> {
    const rate = (m: string) => {
      toast(m, { variant: "warning" });
      return false;
    };
    try {
      invalidateAppState();
      const lus = ((await getAppState())["quotes"] as Quote[] | undefined) ?? [];
      const lu = lus.find((x) => x.id === q.id);
      if (!lu || lu.ref !== q.ref) return rate("Ce devis a changé sur un autre appareil : recharge la page");
      if (lus.some((x) => x.id !== q.id && x.ref === ref)) return rate(`Le ${ref} est déjà pris par un autre devis`);
      const next = { ...lu, ref };
      if (!(await listAppStateKey("quotes", [next]))) return rate("Numéro non enregistré, réessaie");
      setQuotes((list) => list.map((x) => (x.id === q.id ? next : x)));
      toast(`Devis ${q.ref} : son numéro est maintenant ${ref} ✓`);
      if (docMail?.key === docMailKey("devis", q.id)) sendQuote(next);
      return true;
    } catch {
      return rate("Numéro non enregistré, réessaie");
    }
  }

  function openIssuer() {
    issuerBase.current = cachedAppStateValue("invoiceIssuer");
    setIssuerDraft(issuer);
  }

  async function saveIssuer() {
    if (!issuerDraft) return;
    const r = await saveAppStateKeyIf("invoiceIssuer", issuerDraft, issuerBase.current).catch(() => "erreur" as const);
    // Changé ailleurs entre-temps : rien n'est écrit, la fenêtre se ferme sur l'émetteur à jour.
    if (r === "conflit") {
      setIssuerDraft(null);
      return;
    }
    // Échec : la fenêtre reste ouverte avec la saisie, rien n'est appliqué
    if (r !== "ok") {
      toast("Erreur, réessaie");
      return;
    }
    setIssuer(issuerDraft);
    setIssuerDraft(null);
    toast("Émetteur enregistré ✓");
  }

  function openBanks() {
    setBanksDraft(banks);
    setBanksOpen(true);
  }

  // Enregistre les comptes à la fermeture : relecture FRAÎCHE puis fusion par id
  // (sinon un instantané périmé écrase les comptes saisis sur un autre poste).
  // La fenêtre ne se ferme qu'après écriture réussie (échec : la saisie reste, on peut réessayer).
  function closeBanks() {
    if (!banksFailed.current) return void commitBanks();
    banksFailed.current = false;
    setBanksOpen(false);
    toast("Modifications des comptes annulées");
  }
  async function commitBanks() {
    const draftIds = new Set(banksDraft.map((b) => b.id));
    const removed = new Set(banks.filter((b) => !draftIds.has(b.id)).map((b) => b.id));
    const changed = banksDraft.filter((b) => JSON.stringify(b) !== JSON.stringify(banks.find((x) => x.id === b.id)));
    if (!removed.size && !changed.length) {
      setBanksOpen(false);
      return;
    }
    try {
      const byId = new Map(changed.map((b) => [b.id, b]));
      // Mes changements sur la liste À JOUR, réappliqués si un autre poste a écrit entre-temps.
      const r = await updateAppStateKey<BankAccount[]>("invoiceBankAccounts", (cur) => {
        const fresh = (cur as BankAccount[] | undefined) ?? [];
        const next = fresh.filter((b) => !removed.has(b.id)).map((b) => byId.get(b.id) ?? b);
        for (const b of changed) if (!fresh.some((x) => x.id === b.id)) next.push(b);
        return next;
      });
      if (r.etat !== "ok") throw new Error("save");
      const merged = r.valeur;
      setBanks(merged);
      banksFailed.current = false;
      setBanksOpen(false);
      toast("Comptes enregistrés ✓");
    } catch {
      banksFailed.current = true;
      toast("Erreur, comptes non enregistrés. Réessaie, ou ferme pour annuler");
    }
  }

  const draftTotals = draft ? totalsOf(draft.items, draft.franchise, draft.vatRate, draft.commissionRate) : null;
  // Devis : options chiffrées (barème), alerte de prix (plancher du créateur, minimum de l'agence), marque nouvelle.
  const tarifGrid = readTarifGrid((appData?.pricingRates as Record<string, unknown> | undefined)?.ttp);
  const quoteBase = draft?.doc === "devis" ? baseHorsOptions(draft.items) : 0;
  const quoteOptions = draft?.doc === "devis" ? devisOptions(tarifGrid, quoteBase) : [];
  const quoteCreatorId = draft?.creator ? creators.find((c) => c.name.trim().toLowerCase() === draft.creator.trim().toLowerCase())?.id ?? null : null;
  const quoteFloor = quoteCreatorId ? creatorFloor((appData?.pricingRates as Record<string, unknown> | undefined)?.ttpFloors, quoteCreatorId, tarifGrid).value : null;
  const quoteContents = draft?.doc === "devis" ? draft.items.filter((i) => !i.label.startsWith(OPTION_PREFIX) && i.unit > 0).reduce((n, i) => n + (i.qty || 0), 0) : 0;
  const quotePriceAlert = draft?.doc === "devis" && draftTotals ? alertePrix(draftTotals.ht, { floor: quoteFloor, contents: quoteContents }) : null;
  const quoteNewBrand = draft?.doc === "devis" && draft.brand.trim() ? marqueNouvelle(draft.brand, (rows ?? []).filter((r) => r.status === "payee").map((r) => r.party)) : false;
  const bankOptions = [
    { value: "", label: banks.length ? "Aucun compte" : "Ajoute d'abord un compte" },
    ...banks.map((b) => ({ value: b.id, label: b.label || b.iban || "Compte" })),
  ];
  const vatValue = draft ? (draft.franchise ? "franchise" : String(draft.vatRate)) : "";

  // ── Éditeur en page ──
  // La facture affichée à droite = le HTML EXACT de l'impression (même fonction que
  // « Enregistrer en PDF » depuis la liste), recalculé à chaque frappe.
  const liveHtml =
    draft && draftTotals
      ? invoiceHTML({
          issuer,
          bank: banks.find((b) => b.id === draft.bankId) ?? null,
          details: draft,
          ref: draft.ref,
          brand: draft.brand,
          creator: draft.creator || null,
          totals: draftTotals,
          creatorLegal: legalOf(draft.creator),
          doc: draft.doc,
        })
      : "";
  const dirty = !!draft && draftSnapshot(draft) !== baseline;
  // « Envoyer au client » (mail + PDF) part des détails ENREGISTRÉS : proposé seulement
  // pour une facture déjà enregistrée et sans modification en attente.
  const isQuote = draft?.doc === "devis" || (!draft && quoteMode);
  const docWord = isQuote ? "devis" : "facture";
  const savedRow = draft?.id && !isQuote ? invoices.find((x) => x.id === draft.id) : undefined;
  const savedQuote = draft?.id && isQuote ? quotes.find((x) => x.id === draft.id) : undefined;
  const canSend = (!!savedRow || !!savedQuote) && !dirty;

  function renderEditor() {
    const crumb = draft ? (draft.id ? (draft.ref ? `N° ${draft.ref}` : "Brouillon") : isQuote ? "Nouveau devis" : "Nouvelle facture") : "Ouverture…";
    // Téléphone : l'en-tête des autres feuilles (Annuler, puis l'action), pas un fil d'Ariane.
    const bar = phone ? (
      confirmLeave ? (
        <div role="alert" className="mb-4 flex flex-col gap-3 rounded-[20px] bg-surface p-4">
          <p className="text-[15px] text-foreground">Quitter sans enregistrer ?</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setConfirmLeave(false)} className={cn(editorBtn, "rounded-full")}>Rester</button>
            <button type="button" onClick={() => closeEditor(true)} className={cn(editorPrimaryBtn, "rounded-full")}>Quitter</button>
          </div>
        </div>
      ) : (
        <div className="mb-3 flex min-h-11 items-center justify-between text-[17px] text-foreground">
          <button type="button" onClick={() => closeEditor()} className="min-h-11">Annuler</button>
          {dirty && !saving && <span className="min-w-0 truncate px-2 text-[13px] text-muted-foreground">Modifications non enregistrées</span>}
          {draft && (
            <button type="button" onClick={() => void saveDraft()} disabled={saving} className="min-h-11 font-medium disabled:opacity-40">
              {saving ? "Enregistrement…" : "Enregistrer"}
            </button>
          )}
        </div>
      )
    ) : (
      <div className="mb-5 flex min-h-[46px] flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-border bg-panel px-4 py-2 text-[13px]">
        <nav aria-label="Fil d'Ariane" className="flex min-w-0 items-center gap-1.5">
          <button type="button" onClick={() => closeEditor()} className="shrink-0 text-muted-foreground transition-colors hover:text-foreground">
            {isQuote ? "Devis" : "Factures"}
          </button>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-faint" />
          <span className="truncate font-medium text-foreground">{crumb}</span>
        </nav>
        {confirmLeave ? (
          <div className="flex flex-wrap items-center gap-2" role="alert">
            <span className="text-foreground">Quitter sans enregistrer les modifications ?</span>
            <button type="button" onClick={() => setConfirmLeave(false)} className="rounded-md border border-border bg-surface px-2.5 py-1 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover">
              Rester
            </button>
            <button type="button" onClick={() => closeEditor(true)} className="rounded-md border border-border bg-surface px-2.5 py-1 text-[12px] font-medium text-dangertext transition-colors hover:bg-dangersoft">
              Quitter
            </button>
          </div>
        ) : dirty ? (
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-amber" aria-hidden />
            Modifications non enregistrées
          </span>
        ) : null}
      </div>
    );

    if (!draft || !draftTotals) {
      return (
        <div>
          {bar}
          <div className="grid place-items-center rounded-[20px] bg-surface py-20">
            <Loader variant="dots" size={18} className="text-faint" label={`Ouverture du ${isQuote ? "devis" : "document"}`} />
          </div>
        </div>
      );
    }

    const who = draft.brand.trim() ? (draft.creator ? `${draft.brand.trim()} × ${firstName(draft.creator)}` : draft.brand.trim()) : "";
    const statusLabel = isQuote ? QUOTE_STATUS_LABEL[quoteShownStatus({ status: draft.quoteStatus ?? "brouillon", validUntil: draft.dueDate }, todayISO())] : metaOf(draft.status).label;
    const brouillon = !isQuote && draft.status === "brouillon";
    const subtitle = [who, draft.id || !isQuote ? statusLabel : "Numéro confirmé à l'enregistrement", savedQuote ? facturesDuDevis(savedQuote) : ""].filter(Boolean).join(" · ");
    const setItem = (id: string, patch: Partial<LineItem>, raw?: Record<string, string>) =>
      setDraft({ ...draft, raw: raw ? { ...draft.raw, ...raw } : draft.raw, items: draft.items.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
    const cellCls =
      "h-10 w-full min-w-0 rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none transition-shadow placeholder:text-faint focus:border-primary focus:ring-2 focus:ring-primary/15";
    const linkBtn = "text-[12px] font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline";
    // Facture en devise : montants du document dans la devise, part agence / créateur en euros.
    const foreign = !!draft.currency && draft.currency !== "EUR";
    const draftFx = eurRateOf(draft);
    const inCur = (n: number) => (foreign ? money(n, draft.currency) : euroUi(n));
    const eurOf = (n: number) => (foreign ? (draftFx ? euroUi(n * draftFx) : "—") : euroUi(n));
    const sumRow = (label: string, value: string, cls = "") => (
      <div className={cn("flex items-baseline justify-between gap-4 py-1.5 text-[13px]", cls)}>
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="tabular-nums text-foreground">{value}</dd>
      </div>
    );

    return (
      <div>
        {bar}

        {/* Titre + actions */}
        <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            {phone ? (
              <TitreFeuille>
                {draft.id ? `${isQuote ? "Devis" : "Facture"} ${numeroAffiche(draft.ref, "brouillon")}` : isQuote ? "Nouveau devis" : "Nouvelle facture"}
              </TitreFeuille>
            ) : (
              <h2 className="text-[24px] font-titre leading-tight tracking-[-0.02em] text-foreground md:text-[28px]">
              {draft.id ? `${isQuote ? "Devis" : "Facture"} ${numeroAffiche(draft.ref, "brouillon")}` : isQuote ? "Nouveau devis" : "Nouvelle facture"}
            </h2>
            )}
            <p className="mt-1 text-[14px] text-muted-foreground">{subtitle}</p>
          </div>
          <div className={cn("w-full gap-2 sm:w-auto", phone ? "grid grid-cols-2 [&>button]:h-11 [&>button]:rounded-full [&>button]:text-[15px]" : "flex flex-wrap items-center")}>
            <button type="button" onClick={() => setShowPreview((v) => !v)} className={cn(editorBtn, "hidden xl:inline-flex")}>
              {showPreview ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              {showPreview ? "Masquer l'aperçu" : "Afficher l'aperçu"}
            </button>
            <button type="button" onClick={() => setMobilePreview(true)} className={cn(editorBtn, "xl:hidden")}>
              <Eye className="h-4 w-4" /> Aperçu
            </button>
            {canSend && !brouillon && (savedRow || savedQuote) && (
              <button
                type="button"
                disabled={!!preparing}
                onClick={() => {
                  // Téléphone : l'éditeur (feuille) laisse place au rédacteur de mails.
                  if (phone) closeEditor(true);
                  if (savedQuote) sendQuote(savedQuote);
                  else if (savedRow) void sendInvoice(savedRow);
                }}
                className={cn(editorBtn, "disabled:opacity-60")}
              >
                {preparing && preparing === (savedQuote?.id ?? savedRow?.id) ? <Spin size={15} /> : <Send className="h-4 w-4" />} Envoyer au client
              </button>
            )}
            {canSend && savedQuote && !factureDuDevis(savedQuote) && (
              <button type="button" onClick={() => convertQuote(savedQuote)} className={editorBtn}>
                <FileSignature className="h-4 w-4" /> {phone ? "Facturer" : "Transformer en facture"}
              </button>
            )}
            <button type="button" onClick={() => printHtml(liveHtml)} className={editorBtn}>
              <Download className="h-4 w-4" /> {phone ? "PDF" : "Enregistrer en PDF"}
            </button>
            {!phone && (
              <button type="button" onClick={() => void saveDraft()} disabled={saving} className={cn(brouillon ? editorBtn : editorPrimaryBtn, "disabled:opacity-60 max-sm:flex-1 max-sm:justify-center")}>
                {saving ? <Spin size={15} /> : <Check className="h-4 w-4" />}
                {saving ? "Enregistrement…" : "Enregistrer"}
              </button>
            )}
            {brouillon && (
              <button type="button" onClick={() => void saveDraft(true)} disabled={saving} className={cn(editorPrimaryBtn, "disabled:opacity-60", phone && "col-span-2")}>
                <BadgeCheck className="h-4 w-4" /> Émettre
              </button>
            )}
          </div>
        </div>

        <div className={cn("grid items-start gap-5", showPreview && "xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]")}>
          {/* ── Formulaire ── */}
          <EditorCard className={cn("min-w-0", !showPreview && "xl:max-w-[900px]")}>
            <EditorSection title="Détails" hint="Client et dates." right={phone ? undefined : <ClientChip name={draft.clientName} email={draft.clientEmail} />}>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2">
                <TextField label="Marque / campagne" value={draft.brand} onChange={(v) => setDraft({ ...draft, brand: v })} placeholder="Sorelia" />
                <Field label="Créateur">
                  <CreatorPicker
                    ariaLabel="Créateur"
                    creators={creators}
                    value={draft.creator}
                    onChange={(v) =>
                      // Taux du roster appliqué : la saisie brute de commission est oubliée (sinon l'ancien taux resterait affiché)
                      setDraft({
                        ...draft,
                        creator: v,
                        commissionRate: v ? commissionFor(v) : draft.commissionRate,
                        raw: v ? Object.fromEntries(Object.entries(draft.raw ?? {}).filter(([k]) => k !== "commission")) : draft.raw,
                      })
                    }
                  />
                </Field>
                {draft.id && !isQuote ? (
                  <ObjectCollabLink table="invoices" id={draft.id} creator={draft.creator} withLabel />
                ) : (
                  <CollabField value={draft.collabId ?? ""} onChange={(v) => setDraft({ ...draft, collabId: v || undefined })} creator={draft.creator} />
                )}
                <TextField label="Client (nom ou société)" value={draft.clientName} onChange={(v) => setDraft({ ...draft, clientName: v })} />
                <TextField label="Mail du client" type="email" value={draft.clientEmail} onChange={(v) => setDraft({ ...draft, clientEmail: v })} placeholder="compta@marque.com" />
                <TextField label="Adresse de facturation" value={draft.clientAddress} onChange={(v) => setDraft({ ...draft, clientAddress: v })} className="sm:col-span-2" />
                <TextField label="SIRET du client" value={draft.clientSiret} onChange={(v) => setDraft({ ...draft, clientSiret: v })} keyboard="numeric" />
                <TextField label="N° TVA du client" value={draft.clientVat} onChange={(v) => setDraft({ ...draft, clientVat: v })} />
                <TextField label="Référence TPO" value={draft.tpoRef} onChange={(v) => setDraft({ ...draft, tpoRef: v.trim() })} placeholder="TPO20261470" />
                <Field label={`N° de ${docWord}`}>
                  <div
                    className="flex h-[42px] items-center gap-2 rounded-lg border border-border bg-muted px-3 text-sm tabular-nums text-foreground"
                    title={isQuote || draft.ref ? undefined : "À l'émission, la facture prend le numéro qui suit la dernière et la date du jour."}
                  >
                    <span className="truncate">{isQuote ? draft.ref : draft.ref || "Numéro et date à l'émission"}</span>
                  </div>
                </Field>
                {!brouillon && <TextField label={isQuote ? "Émis le" : "Émise le"} type="date" value={draft.issueDate} onChange={(v) => setDraft({ ...draft, issueDate: v })} />}
                <TextField label={isQuote ? "Valable jusqu'au" : "Échéance"} type="date" value={draft.dueDate} onChange={(v) => setDraft({ ...draft, dueDate: v })} />
                {!brouillon && (
                  <Field label="Statut">
                    {isQuote ? (
                      <Picker ariaLabel="Statut" value={draft.quoteStatus ?? "brouillon"} onChange={(v) => setDraft({ ...draft, quoteStatus: v as QuoteStatus })} options={QUOTE_STATUS_OPTIONS} />
                    ) : (
                      <Picker ariaLabel="Statut" value={draft.status} onChange={(v) => setDraft({ ...draft, status: v as InvoiceStatus })} options={statusOptionsFor(savedRow).filter((x) => x.value !== "annulee" || draft.status === "annulee")} />
                    )}
                  </Field>
                )}
                {!isQuote && (
                  <TextField label="Prestation réalisée le" type="date" value={draft.serviceDate ?? ""} onChange={(v) => setDraft({ ...draft, serviceDate: v || undefined })} />
                )}
                {!isQuote && (
                  <Field label="Règlement">
                    <Picker ariaLabel="Règlement" value={draft.reglement ?? "Virement"} onChange={(v) => setDraft({ ...draft, reglement: v })} options={REGLEMENTS.map((v) => ({ value: v, label: v }))} />
                  </Field>
                )}
                {!isQuote && (
                  <Field label="Compte bancaire">
                    <Picker ariaLabel="Compte bancaire" value={draft.bankId} onChange={(v) => setDraft({ ...draft, bankId: v })} options={bankOptions} />
                  </Field>
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                {!isQuote && <button type="button" onClick={openBanks} className={linkBtn}>Gérer les comptes bancaires</button>}
                <button type="button" onClick={() => openIssuer()} className={linkBtn}>Informations émetteur</button>
              </div>
            </EditorSection>

            <EditorSection title="Prestations" hint={showPreview ? "Modifie les quantités ou les prix, l'aperçu suit." : "Modifie les quantités ou les prix."}>
              {/* Mise en page selon la LARGEUR DU BLOC (pas de l'écran) : à côté de l'aperçu, le
                  formulaire est étroit et la colonne « Livrable » s'écrasait (titres l'un sur l'autre). */}
              <div className="@container rounded-xl bg-panel p-3 sm:p-4">
                <div className="hidden grid-cols-[minmax(0,1fr)_4rem_6.5rem_7rem_2rem] gap-2 px-1 pb-2 text-[12px] text-muted-foreground @min-[34rem]:grid">
                  <span>Livrable</span>
                  <span>Qté</span>
                  <span>Prix HT</span>
                  <span className="text-right">Total</span>
                  <span />
                </div>
                <div className="flex flex-col gap-3 @min-[34rem]:gap-2">
                  {draft.items.map((it, i) => (
                    <div key={it.id} className="grid grid-cols-[4rem_minmax(0,1fr)_minmax(0,1fr)_2rem] items-center gap-2 @min-[34rem]:grid-cols-[minmax(0,1fr)_4rem_6.5rem_7rem_2rem]">
                      <input
                        value={it.label}
                        onChange={(e) => setItem(it.id, { label: e.target.value })}
                        placeholder="Désignation (ex : Reel Instagram)"
                        aria-label={`Livrable, ligne ${i + 1}`}
                        className={cn(cellCls, "col-span-4 @min-[34rem]:col-span-1")}
                      />
                      <input
                        value={draft.raw?.[`${it.id}:qty`] ?? fmtQty(it.qty)}
                        onChange={(e) => setItem(it.id, { qty: qtyNum(e.target.value) }, { [`${it.id}:qty`]: e.target.value })}
                        inputMode="decimal"
                        placeholder="Qté"
                        aria-label={`Quantité, ligne ${i + 1}`}
                        className={cn(cellCls, "px-2 text-center tabular-nums")}
                      />
                      <input
                        value={draft.raw?.[`${it.id}:unit`] ?? fmtQty(it.unit)}
                        onChange={(e) => setItem(it.id, { unit: num(e.target.value) }, { [`${it.id}:unit`]: e.target.value })}
                        inputMode="decimal"
                        placeholder="PU HT"
                        aria-label={`Prix unitaire HT, ligne ${i + 1}`}
                        className={cn(cellCls, "text-right tabular-nums")}
                      />
                      <span className="flex h-10 min-w-0 items-center justify-end truncate rounded-lg bg-muted px-3 text-sm tabular-nums text-muted-foreground">
                        {inCur((it.qty || 0) * (it.unit || 0))}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, items: draft.items.length > 1 ? draft.items.filter((x) => x.id !== it.id) : draft.items })}
                        disabled={draft.items.length <= 1}
                        className="grid h-8 w-8 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-dangertext disabled:pointer-events-none disabled:opacity-40"
                        title="Supprimer la ligne"
                        aria-label={`Supprimer la ligne ${i + 1}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, items: [...draft.items, { id: uid(), label: "", qty: 1, unit: 0 }] })}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border py-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
                >
                  <Plus className="h-4 w-4" /> Ajouter une ligne
                </button>
                {/* Devis : options en plus, chiffrées avec le barème de l'agence (page Tarifs). */}
                {isQuote && quoteOptions.length > 0 && (
                  <div className="mt-3">
                    <div className="mb-1.5 text-[12px] text-muted-foreground">Options en plus (barème de l'agence)</div>
                    <div className="flex flex-wrap gap-1.5">
                      {quoteOptions.map((o) => {
                        const already = draft.items.some((x) => x.label === o.label);
                        return (
                          <button
                            key={o.id}
                            type="button"
                            disabled={already}
                            onClick={() => setDraft({ ...draft, items: [...draft.items.filter((x) => x.label.trim() || x.unit), { id: uid(), label: o.label, qty: 1, unit: o.amount }] })}
                            className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-surface px-3 text-[12px] text-foreground transition-colors hover:bg-rowhover disabled:opacity-40"
                            title={`${o.label.replace(OPTION_PREFIX, "")} : ${o.hint}`}
                          >
                            <Plus className="h-3.5 w-3.5" /> {o.label.replace(OPTION_PREFIX, "")} · {euroUi(o.amount)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
              {isQuote && quotePriceAlert && (
                <div role="status" className="mt-3 rounded-xl border border-amber/40 bg-amber/10 px-3.5 py-2.5 text-[13px] text-foreground">{quotePriceAlert}</div>
              )}

              <div className="mt-4 grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2">
                {draft.kind !== "commission" && (
                  <Field label={isQuote ? "Devis au nom de" : "Facture au nom de"}>
                    <Picker
                      ariaLabel={isQuote ? "Devis au nom de" : "Facture au nom de"}
                      value={draft.onBehalf ? "mandat" : "agence"}
                      onChange={(v) => setDraft({ ...draft, onBehalf: v === "mandat" })}
                      options={[
                        { value: "agence", label: "L'agence" },
                        { value: "mandat", label: draft.creator ? `${titleCase(draft.creator)} (mandat)` : "Le créateur (mandat)" },
                      ]}
                    />
                  </Field>
                )}
                <Field label="TVA">
                  <Picker
                    ariaLabel="TVA"
                    value={vatValue}
                    onChange={(v) => setDraft({ ...draft, franchise: v === "franchise", vatRate: v === "franchise" ? draft.vatRate : num(v) })}
                    options={VAT_OPTIONS}
                  />
                </Field>
                {isQuote && (
                  <Field label="Acompte à la signature">
                    <Picker
                      ariaLabel="Acompte à la signature"
                      value={String(draft.acompte ?? 0)}
                      onChange={(v) => setDraft({ ...draft, acompte: Number(v) || undefined })}
                      options={[
                        { value: "0", label: "Aucun" },
                        { value: "30", label: "30 %" },
                        { value: "50", label: "50 %" },
                      ]}
                    />
                    {!draft.acompte && quoteNewBrand && <span className="mt-1 block text-[12px] text-muted-foreground">Nouvelle marque (aucune facture payée) : un acompte de {ACOMPTE_DEFAUT} % est conseillé.</span>}
                  </Field>
                )}
                <Field label="Devise">
                  <Picker
                    ariaLabel="Devise"
                    value={draft.currency || "EUR"}
                    onChange={(v) => setDraft({ ...draft, currency: v === "EUR" ? undefined : v, fxRate: v === "EUR" ? undefined : draft.fxRate })}
                    options={CURRENCIES.map((c) => ({ value: c, label: c === "EUR" ? "Euro (€)" : c }))}
                  />
                </Field>
                {draft.currency && draft.currency !== "EUR" && (
                  <Field label={`Valeur d'1 ${draft.currency} en euros`}>
                    <input
                      value={draft.raw?.fx ?? (draft.fxRate ? fmtRate(draft.fxRate) : "")}
                      onChange={(e) => setDraft({ ...draft, raw: { ...draft.raw, fx: e.target.value }, fxRate: parseFxRate(e.target.value) ?? undefined })}
                      inputMode="decimal"
                      placeholder="ex. 0,92"
                      aria-label="Taux de conversion"
                      className={cn(cellCls, "h-[42px] tabular-nums", !draft.fxRate && "border-amber")}
                    />
                  </Field>
                )}
                <Field label="Commission agence (%)">
                  <input
                    value={draft.raw?.commission ?? fmtRate(draft.commissionRate)}
                    onChange={(e) => setDraft({ ...draft, raw: { ...draft.raw, commission: e.target.value }, commissionRate: num(e.target.value) })}
                    inputMode="decimal"
                    className={cn(cellCls, "h-[42px] tabular-nums")}
                  />
                </Field>
              </div>

              {/* Totaux (identiques au document) + part agence / créateur (interne, non imprimée) */}
              <div className="mt-5 flex flex-col gap-4 border-t border-border pt-4 sm:flex-row sm:items-start sm:justify-between">
                <dl className="order-2 min-w-0 sm:order-1 sm:max-w-[240px]">
                  <div className="text-[12px] font-medium text-muted-foreground">Interne, non imprimé</div>
                  {sumRow(`Commission TTP · ${fmtRate(draft.commissionRate)} %`, eurOf(draftTotals.commission), "[&_dd]:font-medium")}
                  {draft.creator && sumRow(`Reversé à ${firstName(draft.creator)}`, eurOf(draftTotals.reversal))}
                  {foreign && <div className="pt-1 text-[11.5px] text-muted-foreground">{draftFx ? `En euros, au taux de la facture (1 ${draft.currency} = ${fmtRate(draftFx)} €).` : "Taux de conversion à renseigner : sans lui, rien n'est compté en euros."}</div>}
                </dl>
                <dl className="order-1 w-full sm:order-2 sm:max-w-[300px]">
                  {sumRow("Sous-total HT", inCur(draftTotals.ht))}
                  {sumRow(draft.franchise ? "TVA non applicable" : `TVA ${fmtRate(draft.vatRate)} %`, inCur(draftTotals.tva))}
                  {sumRow("Total TTC", inCur(draftTotals.ttc), "mt-1 border-t border-border pt-2.5 text-[15px] [&_dd]:font-medium [&_dt]:font-medium [&_dt]:text-foreground")}
                </dl>
              </div>
            </EditorSection>

            {!isQuote && manque(draft, draft.creator || null).length > 0 && (
              <p className="px-1 text-[12px] leading-relaxed text-wait">Il manque : {manque(draft, draft.creator || null).join(", ")}.</p>
            )}

            <EditorSection title="Notes" hint={`Facultatif, imprimées sur ${isQuote ? "le devis" : "la facture"}.`}>
              <textarea
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                rows={3}
                aria-label="Notes"
                className="w-full resize-y rounded-lg border border-border bg-surface px-3 py-2.5 text-sm leading-relaxed text-foreground outline-none transition-shadow focus:border-primary focus:ring-2 focus:ring-primary/15"
              />
            </EditorSection>
          </EditorCard>

          {/* ── Aperçu vivant (ordinateur) ── */}
          {showPreview && (
            <div className="sticky top-4 hidden min-w-0 xl:block">
              <InvoiceSheet html={liveHtml} title={`${isQuote ? "Devis" : "Facture"} ${numeroAffiche(draft.ref, "brouillon")}`} className="h-[calc(100dvh-150px)] min-h-[560px]" />
            </div>
          )}
        </div>

        {/* ── Aperçu (téléphone, tablette) ── */}
        {mobilePreview && (
          <Modal
            title={`Aperçu · ${numeroAffiche(draft.ref)}`}
            onClose={() => setMobilePreview(false)}
            wide
            footer={
              <>
                <button type="button" className={ghostBtn} onClick={() => setMobilePreview(false)}>Fermer</button>
                <button type="button" className={cn(ghostBtn, "flex items-center gap-1.5")} onClick={() => printHtml(liveHtml)}>
                  <Download className="h-3.5 w-3.5" /> Enregistrer en PDF
                </button>
              </>
            }
          >
            <InvoiceSheet html={liveHtml} title={`${isQuote ? "Devis" : "Facture"} ${numeroAffiche(draft.ref, "brouillon")}`} className="h-[62vh] p-2 sm:p-3" />
          </Modal>
        )}
      </div>
    );
  }

  // ── Liste des devis (onglet Devis) ──
  function renderQuotes() {
    const today = todayISO();
    const shown = (q: Quote) => quoteShownStatus({ status: q.status, validUntil: q.dueDate }, today);
    const htOfQuote = (q: Quote) => totalsOf(q.items ?? [], q.franchise, q.vatRate, q.commissionRate);
    const list = quotes.filter((q) => matchQuery(query, q.ref, q.brand, q.creator, q.clientName) && (quoteFilter === "Tous" || shown(q) === quoteFilter));
    const pending = quotes.filter((q) => shown(q) === "envoye");
    const accepted = quotes.filter((q) => q.status === "accepte");
    const answered = quotes.filter((q) => ["accepte", "refuse", "expire"].includes(shown(q)));
    const sumHT = (l: Quote[]) => l.reduce((a, q) => a + htOfQuote(q).ht, 0);
    const chips = [{ value: "Tous", label: "Tous" }, ...(["brouillon", "envoye", "accepte", "refuse", "expire"] as const).map((v) => ({ value: v, label: QUOTE_STATUS_LABEL[v], dot: QUOTE_DOT[v] }))];
    const aRelancer = relancesAFaire(quotes, today);
    const tiles = [
      { label: "En attente de réponse", value: euroUi(sumHT(pending)), foot: `${pending.length} devis envoyé${pending.length > 1 ? "s" : ""}, HT` },
      { label: "Acceptés", value: euroUi(sumHT(accepted)), foot: `${accepted.length} devis, HT` },
      { label: "Taux d'acceptation", value: answered.length ? `${Math.round((accepted.length / answered.length) * 100)} %` : "—", foot: "sur les devis acceptés, refusés ou expirés" },
    ];
    return (
      <>
        <PageHeaderRow>
          <div className="text-sm text-muted-foreground iphone:hidden">
            {quotes.length} devis
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => openIssuer()} className={cn(ghostBtn, "ios-phone-hide flex items-center gap-1.5")} title="Tes infos sur les factures">
              <Settings2 className="h-3.5 w-3.5" />
              <span>Mes infos</span>
            </button>
            <AddButton label="Devis" onClick={openCreate} />
          </div>
        </PageHeaderRow>

        {quotes.length > 0 && (
          <div className="mb-5 grid grid-cols-1 gap-x-4 gap-y-5 rounded-[20px] bg-surface p-5 sm:grid-cols-3 sm:p-6">
            {tiles.map((k) => (
              <div key={k.label} className="flex min-w-0 flex-col px-1 py-1">
                <span className="text-[12px] leading-snug text-muted-foreground sm:text-[13px]">{k.label}</span>
                <span className="mt-1.5 truncate text-[26px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-foreground sm:text-[36px]">{k.value}</span>
                <span className="mt-2.5 text-[12px] leading-snug text-muted-foreground">{k.foot}</span>
              </div>
            ))}
          </div>
        )}

        {/* Devis à relancer aujourd'hui (J+2, J+5, J+10 après l'envoi), une seule ligne par devis. */}
        {aRelancer.length > 0 && (
          <section className="mb-5 rounded-[20px] bg-surface p-4">
            <div className="mb-2 text-[14px] font-medium text-foreground">À relancer aujourd'hui · {aRelancer.length}</div>
            <div className="flex flex-col">
              {aRelancer.map((r, i) => {
                const q = quotes.find((x) => x.id === r.id);
                if (!q) return null;
                return (
                  <div key={r.id} className={cn("flex flex-wrap items-center gap-3 py-2.5", i > 0 && "border-t border-border")}>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] font-titre text-foreground">{q.creator ? `${q.brand} × ${firstName(q.creator)}` : q.brand} · {q.ref}</div>
                      <div className="text-[12px] text-muted-foreground">
                        Relance {r.relance} · envoyé le {frDate(r.envoyeLe)} · {euroUi(htOfQuote(q).ht)} HT{r.expire ? " · validité dépassée" : ""}
                      </div>
                    </div>
                    <button type="button" onClick={() => relanceQuote(q, r.relance)} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3.5 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90">
                      <Send className="h-3.5 w-3.5" /> Préparer la relance
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {iosPhone && (
          <FilterPanel
            activeCount={quoteFilter !== "Tous" ? 1 : 0}
            onClear={() => setQuoteFilter("Tous")}
            groups={[{ id: "statut", label: "Statut", value: quoteFilter, onChange: (v) => setQuoteFilter(v as QuoteShownStatus | "Tous"), options: chips }]}
          />
        )}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 max-md:hidden">
          <FilterBar value={quoteFilter} onChange={(v) => setQuoteFilter(v as QuoteShownStatus | "Tous")} options={chips} className="min-w-0 flex-1 md:min-w-auto md:flex-initial" />
        </div>

        <div className="lignes overflow-hidden iphone:mt-4 rounded-[20px] bg-surface">
          <div className={cn(COLS_DEVIS, "hidden gap-3 border-b border-border px-4 py-3 text-[12px] text-muted-foreground md:grid")}>
            <span>Réf.</span>
            <span>Marque × Créateur</span>
            <span className="text-right">Montant HT</span>
            <span className="text-right">TTC</span>
            <span className="text-center">Valable jusqu'au</span>
            <span className="text-right">Statut</span>
          </div>
          {quotes.length === 0 ? (
            <EmptyState bare icon={FileText} title="Aucun devis" text="Touche « + » pour créer le premier." />
          ) : list.length === 0 ? (
            <EmptyState bare icon={Search} title={query.trim() ? `Aucun résultat pour « ${query} »` : "Aucun devis pour ce filtre"} />
          ) : (
            list.map((q) => {
              const t = htOfQuote(q);
              const st = shown(q);
              const party = q.creator ? `${q.brand} × ${firstName(q.creator)}` : q.brand;
              // Devis accepté sans collab en cours pour cette marque et ce créateur : on propose de la créer.
              const proposeCollab = collabAProposer(q, collabsLite);
              const collabBtn = proposeCollab ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    collabFromQuote(q);
                  }}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-primary px-2.5 text-[11px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
                  title="Crée la collab, déjà remplie."
                >
                  <Handshake className="h-3.5 w-3.5" /> Créer la collab
                </button>
              ) : null;
              const items: ActionItem[] = [
                ...(proposeCollab ? [{ key: "collab", label: "Créer la collab", icon: Handshake, onClick: () => collabFromQuote(q) }] : []),
                { key: "edit", label: "Modifier", icon: Pencil, onClick: () => void openEditQuote(q) },
                { key: "numero", label: "Changer le numéro", icon: Hash, onClick: () => setNumeroPour({ quote: q }) },
                { key: "preview", label: "Aperçu", icon: Eye, onClick: () => setPreview({ html: quoteHTML(q), ref: q.ref }) },
                { key: "send", label: "Envoyer au client", icon: Send, onClick: () => sendQuote(q) },
                ...(st === "envoye" ? [{ key: "relance", label: "Relancer la marque", icon: Send, onClick: () => relanceQuote(q, aRelancer.find((x) => x.id === q.id)?.relance ?? "J+5") }] : []),
                ...(q.acompte && !facturesDuDevis(q) ? [{ key: "acompte", label: `Facture d'acompte (${q.acompte} %)`, icon: FileSignature, onClick: () => acompteInvoice(q) }] : []),
                { key: "download", label: "Enregistrer en PDF", icon: Download, onClick: () => printHtml(quoteHTML(q)) },
                ...(factureDuDevis(q) ? [] : [{ key: "invoice", label: "Transformer en facture", icon: FileSignature, onClick: () => convertQuote(q) }]),
                { key: "delete", label: "Supprimer", icon: Trash2, danger: true, onClick: () => void deleteQuote(q), confirm: { title: "Supprimer le devis", message: `Supprimer le devis ${q.ref} (${party}) ?${facturesDuDevis(q) ? ` Ses factures restent : ${facturesDuDevis(q)}.` : ""}`, confirmLabel: "Supprimer" } },
              ];
              const badge = (
                <QuoteStatusPicker
                  status={q.status}
                  shown={st}
                  onPick={(v) => {
                    const collabToo = v === "accepte" && collabAProposer({ ...q, status: v }, collabsLite);
                    void patchQuote(
                      q,
                      { status: v },
                      v === "accepte" && !factureDuDevis(q)
                        ? `Devis ${q.ref} accepté : ${collabToo ? "« Créer la collab » et " : ""}« Transformer en facture » dans son menu`
                        : `Devis ${q.ref} : ${QUOTE_STATUS_LABEL[v]}`,
                    );
                  }}
                />
              );
              const factures = facturesDuDevis(q);
              const linked = factures ? <span className="text-[12px] text-muted-foreground">{factures}</span> : null;
              return (
                <div key={q.id} className="border-b border-border last:border-0">
                  <div onClick={() => void openEditQuote(q)} className={cn(COLS_DEVIS, "hidden cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-rowhover md:grid")}>
                    <span className="whitespace-nowrap text-[11px] font-medium text-faint">#{q.ref}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-titre text-foreground">{party || "—"}</span>
                      {linked}
                    </span>
                    <span className="text-right text-[13px] font-medium tabular-nums text-foreground">{euroUi(t.ht)}</span>
                    <span className="text-right text-[12px] tabular-nums text-muted-foreground">{euroUi(t.ttc)}</span>
                    <span className="text-center text-[11px] font-medium text-muted-foreground">{uiDate(q.dueDate)}</span>
                    <span className="flex items-center justify-end gap-2">
                      {collabBtn}
                      {badge}
                      <span onClick={(e) => e.stopPropagation()}>
                        <ActionMenu items={items} />
                      </span>
                    </span>
                  </div>
                  <LignePiece
                    titre={party || "—"}
                    detail={`${q.ref} · jusqu'au ${uiDate(q.dueDate)}`}
                    montant={euroUi(t.ht)}
                    statut={badge}
                    menu={<ActionMenu items={items} />}
                    onOpen={() => void openEditQuote(q)}
                  >
                    {linked || collabBtn ? <>{linked}{collabBtn}</> : null}
                  </LignePiece>
                </div>
              );
            })
          )}
        </div>
      </>
    );
  }

  /** Les actions d'une facture : menu de la ligne (ordinateur) et de la fiche (téléphone). `avant` ferme la fiche. */
  const actionsFacture = (r: Row, avant?: () => void) => {
    const del = async () => {
      // Seul un brouillon part à la corbeille (dbTrash relit aussi le statut en base).
      if (r.status !== "brouillon") return toast("Une facture émise ne se supprime pas : passe-la en Annulée");
      if (await dbTrash("invoices", r.id, r.party, formatEuro(parseAmount(r.amount)))) {
        setRows(invoices.filter((x) => x.id !== r.id));
        toast("Déplacé dans la corbeille");
      } else {
        toast("Suppression impossible, réessaie");
      }
    };
    // Changement de statut depuis le badge : affiché tout de suite, annulé si la base refuse.
    // Écriture et suites (la marque a payé, constat W15 : « ton versement arrive » au créateur,
    // sans montant ni numéro ; collab à « Paiement marque reçu », jamais bloquant) :
    // changerStatutFacture (lib/factureStatutDb.ts), partagé avec « Payée » d'Aujourd'hui.
    const avoir = avoirs?.[r.id];
    const figee = figees?.[r.id];
    const pickStatus = async (status: InvoiceStatus) => {
      const before = r.status;
      if (status === before) return;
      if (avoir) return toast(`Facture annulée par l'avoir ${avoir.ref} : elle ne change plus`);
      // Une facture émise s'annule par un avoir (document numéroté), jamais d'un simple statut.
      if (status === "annulee" && dejaEmise(r)) {
        if (before === "payee") return toast("Facture payée : repasse-la « En attente » si c'est une erreur. Pour un remboursement, vois d'abord avec ton comptable.", { variant: "warning" });
        return setAvoirPour({ row: r, motif: "" });
      }
      if (retourBrouillonInterdit(r, status)) return toast(`Facture ${r.ref} émise : elle ne redevient pas un brouillon`);
      // Un brouillon qui passe émis : numéro, copie figée et PDF, après confirmation.
      if (passeEmise(r, status)) return void emettre(r, { statut: status });
      setRows((list) => list?.map((x) => (x.id === r.id ? { ...x, status } : x)) ?? list);
      const collabModes = (appData?.collabCashMode as Record<string, string> | undefined) ?? {};
      const facture = { id: r.id, ref: r.ref, before, creator: r.creator, party: r.party, kind: detailsFor(r).kind, collabId: r.collab_id };
      if (!(await changerStatutFacture(facture, status, collabModes, (m) => toast(m)))) {
        setRows((list) => list?.map((x) => (x.id === r.id ? { ...x, status: before } : x)) ?? list);
        return toast("Statut non enregistré, réessaie");
      }
      toast(`Facture ${numeroAffiche(r.ref)} : ${metaOf(status).label}`);
    };
    const menuItems = ([
      r.status === "brouillon" ? { key: "emit", label: "Émettre", icon: BadgeCheck, onClick: () => void emettrePuisVoir(r) } : null,
      !figee ? { key: "edit", label: "Modifier", icon: Pencil, onClick: () => void openEdit(r) } : null,
      figee && avoirPossible(r, !!avoir) && r.status !== "annulee" ? { key: "fix", label: "Corriger", icon: Pencil, onClick: () => setAvoirPour({ row: r, motif: MOTIF_CORRECTION, corriger: true }) } : null,
      // L'avoir cite le numéro de sa facture : après lui, il ne bouge plus.
      r.ref && !avoir ? { key: "numero", label: "Changer le numéro", icon: Hash, onClick: () => setNumeroPour({ row: r }) } : null,
      { key: "preview", label: "Aperçu", icon: Eye, onClick: () => setPreview({ html: buildHTML(r), ref: r.ref, emis: emisDe(r) }) },
      r.status !== "annulee" ? { key: "send", label: "Envoyer au client", icon: Send, onClick: () => void sendInvoice(r) } : null,
      { key: "download", label: "Enregistrer en PDF", icon: Download, onClick: () => void enregistrerPdf(buildHTML(r), emisDe(r)) },
      ...actionDrive(drive.lien(figee?.pdf_path)),
      { key: "copy", label: "Dupliquer", icon: Copy, onClick: () => dupliquer(r) },
      // Une facture émise ne se supprime pas (numérotation continue, obligation légale) :
      // elle s'annule et garde son numéro. Seul un brouillon part à la corbeille.
      r.status === "brouillon"
        ? { key: "delete", label: "Mettre à la corbeille", icon: Trash2, danger: true, onClick: del, confirm: { title: "Mettre à la corbeille", message: `Déplacer ce brouillon (${r.party}) vers la corbeille ?`, confirmLabel: "Mettre à la corbeille" } }
        : avoir
          ? { key: "avoir", label: "Voir l'avoir", icon: FileText, onClick: () => voirAvoir(avoir) }
          : avoirPossible(r, false)
            ? { key: "make-avoir", label: "Créer l'avoir", icon: Ban, danger: true, onClick: () => setAvoirPour({ row: r, motif: "" }) }
            : null,
      r.status === "annulee" && !avoir ? { key: "restore", label: "Réactiver", icon: Undo2, onClick: () => void pickStatus("attente") } : null,
      avoir ? { key: "send-avoir", label: "Envoyer l'avoir", icon: Send, onClick: () => sendAvoir(avoir, r) } : null,
    ] as (ActionItem | null)[]).filter((x): x is ActionItem => x !== null);
    return { pickStatus, menuItems: menuItems.map((it) => ({ ...it, onClick: () => { avant?.(); it.onClick(); } })) };
  };

  return (
    <>
      <div ref={editorTop} className="scroll-mt-4 iphone:-mb-4" />
      {/* Téléphone : la facture s'ouvre en feuille (comme les autres « + »), pas dans la page. */}
      {editing && phone ? (
        <IosSheet onClose={() => closeEditor()} label={draft?.id ? `${isQuote ? "Devis" : "Facture"} ${numeroAffiche(draft.ref, "brouillon")}` : isQuote ? "Nouveau devis" : "Nouvelle facture"}>
          <div className="max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-[24px] bg-background px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-7">{renderEditor()}</div>
        </IosSheet>
      ) : null}
      {editing && !phone ? renderEditor() : quoteMode ? renderQuotes() : (<>
      {/* En-tête */}
      <PageHeaderRow>
        <div className="text-sm text-muted-foreground iphone:hidden">
          {rows.length} facture{rows.length > 1 ? "s" : ""}
        </div>
        <div className="flex items-center gap-2">
          {/* Période : pilote les chiffres ET la liste (téléphone : à côté du filtre, sous la carte) */}
          {periods.length > 0 && !iosPhone && (
            <PeriodFilter value={period} onChange={setPeriod} periods={periods} allLabel="Toutes échéances" forward className="shrink-0" />
          )}
          <PhoneMenu items={[
            { key: "comptes", label: "Comptes bancaires", icon: Landmark, onClick: openBanks },
            { key: "emetteur", label: "Mes infos sur les factures", icon: Settings2, onClick: () => openIssuer() },
          ]} />
          <button type="button" onClick={openBanks} className={cn(ghostBtn, "ios-phone-hide flex items-center gap-1.5")} title="Comptes bancaires">
            <Landmark className="h-3.5 w-3.5" />
            <span>Banque</span>
          </button>
          <button type="button" onClick={() => openIssuer()} className={cn(ghostBtn, "ios-phone-hide flex items-center gap-1.5")} title="Tes infos sur les factures">
            <Settings2 className="h-3.5 w-3.5" />
            <span>Mes infos</span>
          </button>
          <AddButton label="Facture" onClick={openCreate} />
        </div>
      </PageHeaderRow>

      {/* Synthèse (bento) */}
      {rows.length > 0 && (
        <StatsBento phoneStrip
          className="mb-5 iphone:mt-4"
          primary={{
            eyebrow: `Encaissé HT · ${period ? periodName : nowY}`,
            value: formatEuro(encaisse),
            caption: `${paidScope.length} facture${paidScope.length > 1 ? "s" : ""} réglée${paidScope.length > 1 ? "s" : ""} ${period ? "sur la période" : "cette année"}.`,
          }}
          bars={{
            label: barsLabel,
            value: formatEuro(barsValue),
            caption: barsCount === 0 ? "Aucune facture réglée" : `${barsCount} facture${barsCount > 1 ? "s" : ""} réglée${barsCount > 1 ? "s" : ""}`,
          }}
          small={{
            value: formatEuro(resume.aEncaisser),
            label: period ? `À encaisser TTC · ${periodName}` : "À encaisser TTC · toutes périodes",
            caption: encaisserLegende(resume),
          }}
          accent={{
            value: formatEuro(resume.brouillons),
            label: "Brouillons TTC",
            icon: FileText,
            caption: brouillonsLegende(resume.nbBrouillons),
          }}
          telephone={{
            label: period ? `À encaisser TTC · ${periodName}` : "À encaisser TTC",
            valeur: formatEuro(resume.aEncaisser),
            note: encaisserLegende(resume),
            droite: billed.length > 0 ? (
              <button type="button" onClick={() => setMargeVue(!margeVue)} aria-expanded={margeVue} className="vitre h-9 rounded-full px-3.5 text-[13px] text-foreground">Marge</button>
            ) : undefined,
            blocs: [
              { label: barsLabel, valeur: formatEuro(barsValue) },
              { label: `Encaissé HT · ${period ? periodName : nowY}`, valeur: formatEuro(encaisse) },
              ...(resume.nbBrouillons > 0 ? [{ label: "Brouillons TTC", valeur: formatEuro(resume.brouillons) }] : []),
            ],
          }}
        />
      )}

      {/* Marge agence (sur le HT), séparée du TTC */}
      {billed.length > 0 && (!iosPhone || margeVue) && (
        <div className="tuiles mb-5 grid grid-cols-2 gap-x-4 gap-y-5 rounded-[20px] bg-surface p-5 sm:p-6 lg:grid-cols-4">
          {[
            { label: "Facturé HT", value: euroUi(finBilled.ht), foot: `${euroUi(finBilled.ttc)} TTC · TVA ${euroUi(finBilled.tva)}` },
            { label: "Commission TTP (HT)", value: euroUi(finBilled.commission), foot: `${fmtRate(Math.round(margePct * 10) / 10)} % du HT en moyenne` },
            { label: "Commission encaissée", value: euroUi(finPaid.commission), foot: `sur ${euroUi(finPaid.ht)} HT payés` },
            { label: "Part créateurs", value: euroUi(finBilled.reversal), foot: "HT moins la commission" },
          ].map((k) => (
            <div key={k.label} className="flex min-w-0 flex-col px-1 py-1">
              <span className="line-clamp-2 min-h-[2lh] text-[12px] leading-snug text-muted-foreground sm:text-[13px] lg:min-h-0">{k.label}</span>
              <span className="mt-1.5 truncate text-[26px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-foreground sm:text-[36px]">{k.value}</span>
              <span className="mt-2.5 line-clamp-2 text-[12px] leading-snug text-muted-foreground">{k.foot}</span>
            </div>
          ))}
          <div className="col-span-2 border-t border-border px-1 pt-3 text-[12px] text-muted-foreground lg:col-span-4">
            Hors brouillons · commission calculée sur le HT, aucune sous 100 € HT.
          </div>
        </div>
      )}

      {/* Filtres : des pastilles sur ordinateur ; sur téléphone, derrière le bouton du haut. */}
      {iosPhone && (
        <FilterPanel
          activeCount={(statusFilter !== "Tous" ? 1 : 0) + (period ? 1 : 0)}
          onClear={() => { setStatusFilter("Tous"); setPeriod(""); }}
          groups={[{ id: "statut", label: "Statut", value: statusFilter, onChange: (v) => setStatusFilter(v as InvoiceStatus | "Tous"), options: statusChips }]}
          extra={periods.length > 0 ? <Field label="Période" forme="ligne"><PeriodFilter value={period} onChange={setPeriod} periods={periods} allLabel="Toutes dates" forward /></Field> : undefined}
        />
      )}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 max-md:hidden">
        <FilterBar
          value={statusFilter}
          onChange={(v) => setStatusFilter(v as InvoiceStatus | "Tous")}
          options={statusChips}
          className="min-w-0 flex-1 md:min-w-auto md:flex-initial"
        />
      </div>

      {/* Liste */}
      {/* Tableau dans UN panneau blanc (style B) */}
      <div className={cn("lignes overflow-hidden rounded-[20px] bg-surface", rows.length === 0 && "iphone:mt-4")}>
        <div className={cn(COLS_FACTURES, "hidden gap-3 border-b border-border px-4 py-3 text-[12px] text-muted-foreground md:grid")}>
          <span>Réf.</span>
          <span>Marque × Créateur</span>
          <span className="text-right">Montant HT</span>
          <span className="text-right">Commission TTP</span>
          <span className="text-right">TTC</span>
          <span className="text-center">Échéance</span>
          <span className="text-right">Statut</span>
        </div>

        {rows.length === 0 ? (
          <EmptyState bare icon={FileText} title="Aucune facture" text="Touche « + » pour créer la première." />
        ) : filtered.length === 0 ? (
          <EmptyState bare icon={Search} title={query.trim() ? `Aucun résultat pour « ${query} »` : "Aucune facture pour ces filtres"} />
        ) : (
          filtered.map((r) => {
            // Taux de CETTE facture si un taux spécifique a été saisi (invoiceDetails),
            // sinon le taux vivant du roster. Cohérent avec Reversements (paie).
            const fin = finOf(r);
            const rate = fin.rate;
            const avoir = avoirs?.[r.id];
            return (
              <div key={r.id} className="border-b border-border last:border-0">
                {/* Desktop : ligne type tableau */}
                <div
                  onClick={() => setFinView(r)}
                  className={cn(COLS_FACTURES, "hidden cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-rowhover md:grid")}
                >
                  <span className="whitespace-nowrap text-[11px] font-medium text-faint">{r.ref ? `#${r.ref}` : "Brouillon"}{avoir && <span className="block">{avoir.ref}</span>}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-titre text-foreground">{r.party}</span>
                    {r.status !== "payee" && <EtatEnvoi envoi={envoiDe(r.id)} className="mt-0.5" />}
                  </span>
                  <span className="text-right text-[13px] font-medium tabular-nums text-foreground">{euroUi(fin.ht)}</span>
                  <span className="text-right tabular-nums">
                    <span className="block text-[13px] font-medium text-foreground">{euroUi(fin.commission)}</span>
                    <span className="block text-[11px] text-muted-foreground">{fin.commission === 0 && fin.ht > 0 && fin.ht < 100 ? "sous 100 € HT" : `${fmtRate(rate)} %`}</span>
                  </span>
                  <span className="text-right text-[12px] tabular-nums text-muted-foreground">{euroUi(fin.ttc)}</span>
                  <span className="whitespace-nowrap text-center text-[11px] font-medium text-muted-foreground">{uiDate(r.date)}</span>
                  <span className="flex items-center justify-end gap-2">
                    <StatusPicker row={r} onPick={(st) => void actionsFacture(r).pickStatus(st)} />
                    <span onClick={(e) => e.stopPropagation()}>
                      <ActionMenu items={actionsFacture(r).menuItems} />
                    </span>
                  </span>
                </div>

                {/* Téléphone : commission, TVA et actions sont dans la fiche, ouverte d'un appui. */}
                <LignePiece
                  titre={r.party}
                  detail={[numeroAffiche(r.ref), avoir?.ref, uiDate(r.date)].filter(Boolean).join(" · ")}
                  montant={euroUi(fin.ht)}
                  statut={<StatusPicker row={r} onPick={(st) => void actionsFacture(r).pickStatus(st)} />}
                  onOpen={() => setFinView(r)}
                >
                  {r.status !== "payee" && envoiDe(r.id) && <EtatEnvoi envoi={envoiDe(r.id)} className="-mt-1" />}
                </LignePiece>
              </div>
            );
          })
        )}
      </div>

      </>)}

      {/* ── Fiche marge d'une facture (au clic) ── */}
      {finView && (() => {
        const r = invoices.find((x) => x.id === finView.id) ?? finView;
        const f = finOf(r);
        const d = details[r.id];
        const g = figees?.[r.id];
        const underFloor = f.commission === 0 && f.ht > 0 && f.ht < 100;
        const puis = (action: () => void) => () => { setFinView(null); action(); };
        const line = (label: string, value: string, opts?: { strong?: boolean; accent?: boolean; muted?: boolean }) => (
          <div className="flex items-center justify-between gap-3 py-2.5">
            <span className={cn("text-[13px]", opts?.muted ? "text-muted-foreground" : "text-foreground")}>{label}</span>
            <span className={cn("tabular-nums", opts?.strong ? "text-[16px] font-medium" : "text-[13px] font-medium", "text-foreground")}>{value}</span>
          </div>
        );
        const apercu = () => { setFinView(null); setPreview({ html: buildHTML(r), ref: r.ref, emis: emisDe(r) }); };
        const explication = (underFloor
          ? "Pas de commission : la facture est sous 100 € HT (seuil du contrat). "
          : "La commission se calcule sur le HT, jamais sur la TVA (reversée à l'État). ")
          + (d?.items?.length ? "Calcul à partir des lignes de la facture." : "Ancienne facture : montant lu comme HT, sans TVA. Complète-la avec « Modifier ».");
        const { menuItems, pickStatus } = actionsFacture(r, () => setFinView(null));
        // iPhone : l'action qui compte en bas de la fiche, trois carrés, le reste derrière « Plus ».
        const brouillon = r.status === "brouillon";
        const CARRES: Record<string, string> = brouillon ? { preview: "Aperçu", download: "PDF", edit: "Modifier" } : { send: "Envoyer", download: "PDF", fix: "Corriger", edit: "Modifier", avoir: "Avoir" };
        const carres = menuItems.flatMap((it) => (CARRES[it.key ?? ""] && it.icon ? [{ mot: CARRES[it.key ?? ""], nom: String(it.label), icone: it.icon, onClick: it.onClick }] : []));
        const emise = g && (
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" /> Émise le {uiDate(g.contenu.details.issueDate)}
            <HelpTip title="Facture émise">
              <p>Son contenu ne change plus, et son PDF est gardé.</p>
              {!!g.anciens?.length && <p>Numéro changé, avant : {g.anciens.map((a) => a.ref).join(", ")}.</p>}
              {r.status === "payee" ? (
                <p>Pour la corriger, repasse-la d'abord « En attente ».</p>
              ) : (
                r.status !== "annulee" && <p>« Corriger » l'annule par un avoir, puis prépare la nouvelle facture.</p>
              )}
            </HelpTip>
          </span>
        );
        const suivi = g && d && <FactureSuivi key={r.id} id={r.id} creator={r.creator} commissionRate={d.commissionRate} currency={d.currency} fxRate={d.fxRate} onSave={(x) => enregistrerSuivi(r, x)} />;
        return (
          <Modal
            title={`Facture ${r.ref ? `#${r.ref}` : "brouillon"} · ${r.party}`}
            onClose={() => setFinView(null)}
            fondGris
            footer={iosPhone ? (
              brouillon
                ? <button type="button" className={primaryBtn} onClick={puis(() => void emettrePuisVoir(r))}>Émettre</button>
                : <button type="button" className={primaryBtn} onClick={apercu}>Aperçu</button>
            ) :
              <>
                {!g && <button type="button" className={ghostBtn} onClick={puis(() => void openEdit(r))}>Modifier</button>}
                {g && r.status !== "annulee" && avoirPossible(r, !!avoirs?.[r.id]) && (
                  <button type="button" className={ghostBtn} onClick={puis(() => setAvoirPour({ row: r, motif: MOTIF_CORRECTION, corriger: true }))}>Corriger</button>
                )}
                <button type="button" className={ghostBtn} onClick={puis(() => setPreview({ html: buildHTML(r), ref: r.ref, emis: emisDe(r) }))}>Aperçu</button>
                <button type="button" className={ghostBtn} onClick={() => void enregistrerPdf(buildHTML(r), emisDe(r))}>Enregistrer en PDF</button>
                {r.status === "brouillon" && <button type="button" className={cn(primaryBtn, "max-sm:basis-full!")} onClick={puis(() => void emettrePuisVoir(r))}>Émettre</button>}
                {dejaEmise(r) && r.status !== "annulee" && <button type="button" className={cn(primaryBtn, "max-sm:basis-full!")} onClick={puis(() => void sendInvoice(r))}>Envoyer au client</button>}
              </>
            }
          >
            {iosPhone ? (
              <>
                <CarteTotal
                  label="Montant HT"
                  aide={<HelpTip title="Commission">{explication}</HelpTip>}
                  valeur={euroUi(f.ht)}
                  note={[r.creator, `échéance ${uiDate(r.date)}`].filter(Boolean).join(" · ")}
                  droite={<StatusPicker row={r} onPick={(st) => void pickStatus(st)} />}
                  blocs={[
                    { label: `Commission ${fmtRate(f.rate)} %`, valeur: euroUi(f.commission) },
                    { label: "Part créateur", valeur: euroUi(f.reversal) },
                    ...(f.tva > 0 ? [{ label: "Total TTC", valeur: euroUi(f.ttc) }] : []),
                  ]}
                />
                <ActionsFiche className="mt-2.5" actions={carres} plus={menuItems.filter((it) => it.key !== (brouillon ? "emit" : "preview") && !CARRES[it.key ?? ""])} />
                {(emise || envoiDe(r.id)) && <div className="mt-3 grid gap-1.5 px-2 text-[13px] text-muted-foreground">{emise && <div>{emise}</div>}<EtatEnvoi envoi={envoiDe(r.id)} entier /></div>}
                {suivi && <section className="mt-2.5 rounded-[24px] bg-surface px-4 pb-4 pt-px">{suivi}</section>}
              </>
            ) : (<>
            <div className="mb-3 flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
              <AnimatedBadge status={shownMetaOf(r).badge} size="sm">{shownMetaOf(r).label}</AnimatedBadge>
              <span>{[`Échéance ${uiDate(r.date)}`, r.creator].filter(Boolean).join(" · ")}</span>
              {emise}
              <EtatEnvoi envoi={envoiDe(r.id)} entier className="basis-full" />
            </div>
            <div className="divide-y divide-border rounded-xl border border-border px-4">
              {line("Montant HT", euroUi(f.ht))}
              {line(f.tva > 0 ? `TVA ${fmtRate(d?.vatRate ?? 0)} %` : "TVA", f.tva > 0 ? euroUi(f.tva) : "Non applicable", { muted: true })}
              {line("Total TTC (payé par la marque)", euroUi(f.ttc), { muted: true })}
            </div>
            <div className="mt-3 divide-y divide-border rounded-xl border border-border bg-muted/40 px-4">
              {line(`Commission TTP · ${fmtRate(f.rate)} % du HT`, euroUi(f.commission), { strong: true, accent: true })}
              {line("Part créateur (HT − commission)", euroUi(f.reversal))}
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">{explication}</p>
            {suivi}
            </>)}
          </Modal>
        );
      })()}

      {/* ── Émettre un brouillon dont l'échéance est passée ── */}
      {reemission && (() => {
        const { row: r, due, envoyer } = reemission;
        const bad = erreurEcheance(due, todayISO());
        const m = manque(detailsFor(r), r.creator);
        const close = () => { if (!emitting) setReemission(null); };
        const go = async () => {
          if (emitting) return;
          setEmitting(true);
          const w = await emettre(r, { echeance: due });
          setEmitting(false);
          if (!w?.row) return;
          setReemission(null);
          if (envoyer && w.row.ref) openInvoiceMail(w.row, w.draft, w.figee ?? undefined);
          else setFinView(w.row);
        };
        return (
          <Modal
            title="Émettre la facture"
            onClose={close}
            footer={
              <>
                <button type="button" className={ghostBtn} onClick={close} disabled={emitting}>Annuler</button>
                <button type="button" className={cn(primaryBtn, "disabled:opacity-60")} disabled={!!bad || emitting} onClick={() => void go()}>
                  {emitting ? <Spin size={14} /> : envoyer ? "Émettre et envoyer" : "Émettre"}
                </button>
              </>
            }
          >
            <div className="mb-3 text-[13px] font-medium text-foreground">{r.party} · {/\d/.test(r.date ?? "") ? `échue le ${uiDate(r.date)}` : "sans échéance"}</div>
            <TextField label="Nouvelle échéance" type="date" value={due} onChange={(v) => setReemission({ ...reemission, due: v })} />
            {bad && <p className="mt-1.5 text-[12px] text-muted-foreground">{bad}</p>}
            <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
              La facture reçoit son numéro et la date d'aujourd'hui, et son contenu ne change plus. Pour la corriger ensuite, il faudra un avoir.
            </p>
            {m.length > 0 && <p className="mt-2 text-[12px] leading-relaxed text-wait">Il manque : {m.join(", ")}.</p>}
          </Modal>
        );
      })()}

      {/* ── Numéro faux : le corriger ── */}
      {numeroPour && "row" in numeroPour && (
        <ChangerNumero
          quoi="facture"
          nom={numeroPour.row.party}
          actuel={numeroPour.row.ref}
          autres={invoices.filter((x) => x.id !== numeroPour.row.id && numeroDe(x.ref)).map((x) => ({ ref: x.ref, nom: x.party }))}
          notes={[...citantes(numeroPour.row.ref, numeroPour.row.id), ...(dejaEmise(numeroPour.row) ? ["Déjà envoyée au client ? Renvoie-la-lui avec son nouveau numéro."] : [])]}
          aide={
            <>
              <p>Pour une erreur vue à temps : seul le numéro change, et le PDF est refait.</p>
              <p>Si le client a déjà la facture, la règle est de l'annuler par un avoir et d'en refaire une. C'est ce que fait « Corriger ».</p>
            </>
          }
          onChanger={(ref) => changerNumero(numeroPour.row, ref)}
          onClose={() => setNumeroPour(null)}
        />
      )}
      {numeroPour && "quote" in numeroPour && (
        <ChangerNumero
          quoi="devis"
          tete="D-"
          nom={numeroPour.quote.creator ? `${numeroPour.quote.brand} × ${firstName(numeroPour.quote.creator)}` : numeroPour.quote.brand}
          actuel={numeroPour.quote.ref}
          autres={quotes.filter((x) => x.id !== numeroPour.quote.id).map((x) => ({ ref: x.ref, nom: x.brand }))}
          notes={[...citantes(numeroPour.quote.ref), ...(numeroPour.quote.status !== "brouillon" ? ["Déjà envoyé au client ? Renvoie-le-lui avec son nouveau numéro."] : [])]}
          onChanger={(ref) => changerNumeroDevis(numeroPour.quote, ref)}
          onClose={() => setNumeroPour(null)}
        />
      )}

      {/* ── Annuler une facture émise : un avoir ── */}
      {avoirPour && (
        <Modal
          title={avoirPour.corriger ? `Corriger la facture ${avoirPour.row.ref}` : `Avoir · Facture ${avoirPour.row.ref}`}
          onClose={() => { if (!avoirEnCours) setAvoirPour(null); }}
          footer={
            <>
              <button type="button" className={ghostBtn} disabled={avoirEnCours} onClick={() => setAvoirPour(null)}>Fermer</button>
              <button type="button" className={cn(primaryBtn, "disabled:opacity-60")} disabled={avoirEnCours} onClick={() => void faireAvoir(avoirPour)}>
                {avoirEnCours ? <Spin size={14} /> : avoirPour.corriger ? "Corriger" : "Créer l'avoir"}
              </button>
            </>
          }
        >
          <div className="mb-3 text-[13px] font-medium text-foreground">{avoirPour.row.party} · {ttcDe(figees?.[avoirPour.row.id]?.contenu.details ?? detailsFor(avoirPour.row))}</div>
          <TextField label="Motif" value={avoirPour.motif} onChange={(v) => setAvoirPour({ ...avoirPour, motif: v })} placeholder="Campagne annulée" />
          <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
            {avoirPour.corriger
              ? "Un avoir annule cette facture. Une nouvelle s'ouvre, déjà remplie : tu corriges, puis tu l'émets. Rien n'est envoyé au client."
              : "L'avoir annule toute la facture, qui garde son numéro et ne compte plus dans le chiffre d'affaires. C'est définitif. Rien n'est envoyé au client."}
          </p>
        </Modal>
      )}

      {/* ── Émetteur ── */}
      {issuerDraft && (
        <Modal
          title="Informations émetteur"
          onClose={() => setIssuerDraft(null)}
          footer={
            <>
              <button type="button" className={ghostBtn} onClick={() => setIssuerDraft(null)}>Annuler</button>
              <button type="button" className={primaryBtn} onClick={saveIssuer}>Enregistrer</button>
            </>
          }
        >
          <div className="flex flex-wrap items-end gap-3">
            <TextField label="Nom / dénomination" value={issuerDraft.name} onChange={(v) => setIssuerDraft({ ...issuerDraft, name: v })} className="min-w-[180px] flex-[2]" />
            <TextField label="Forme juridique / capital" value={issuerDraft.legalForm} onChange={(v) => setIssuerDraft({ ...issuerDraft, legalForm: v })} className="min-w-[180px] flex-1" />
            <TextField label="Adresse" value={issuerDraft.address} onChange={(v) => setIssuerDraft({ ...issuerDraft, address: v })} className="min-w-full flex-[2]" />
            <TextField label="SIRET" value={issuerDraft.siret} onChange={(v) => setIssuerDraft({ ...issuerDraft, siret: v })} className="min-w-[150px] flex-1" keyboard="numeric" />
            <TextField label="RCS" value={issuerDraft.rcs} onChange={(v) => setIssuerDraft({ ...issuerDraft, rcs: v })} className="min-w-[130px] flex-1" />
            <TextField label="APE / NAF" value={issuerDraft.ape} onChange={(v) => setIssuerDraft({ ...issuerDraft, ape: v })} className="min-w-[120px] flex-1" />
            <TextField label="N° TVA intracom." value={issuerDraft.vat} onChange={(v) => setIssuerDraft({ ...issuerDraft, vat: v })} className="min-w-[150px] flex-1" />
            <TextField label="Mail" type="email" value={issuerDraft.email} onChange={(v) => setIssuerDraft({ ...issuerDraft, email: v })} className="min-w-[170px] flex-1" />
            <TextField label="Téléphone" value={issuerDraft.phone} onChange={(v) => setIssuerDraft({ ...issuerDraft, phone: v })} className="min-w-[150px] flex-1" type="tel" />
          </div>
          <p className="mt-3 text-[11px] text-faint">En haut de chaque facture. La loi les demande.</p>
        </Modal>
      )}

      {/* ── Comptes bancaires ── */}
      {banksOpen && (
        <Modal
          title="Comptes bancaires"
          onClose={closeBanks}
          footer={<button type="button" className={primaryBtn} onClick={commitBanks}>Terminé</button>}
        >
          <div className="flex flex-col gap-3">
            {banksDraft.length === 0 && <p className="text-sm text-muted-foreground">Aucun compte : ajoute-en un pour pouvoir le sélectionner sur une facture.</p>}
            {banksDraft.map((b) => (
              <div key={b.id} className="rounded-xl border border-border bg-surface p-3">
                <div className="flex flex-wrap items-end gap-2">
                  <TextField label="Libellé" value={b.label} onChange={(v) => setBanksDraft(banksDraft.map((x) => (x.id === b.id ? { ...x, label: v } : x)))} className="min-w-[140px] flex-1" />
                  <TextField label="Titulaire" value={b.holder} onChange={(v) => setBanksDraft(banksDraft.map((x) => (x.id === b.id ? { ...x, holder: v } : x)))} className="min-w-[140px] flex-1" />
                  <TextField label="Banque" value={b.bank} onChange={(v) => setBanksDraft(banksDraft.map((x) => (x.id === b.id ? { ...x, bank: v } : x)))} className="min-w-[120px] flex-1" />
                  <TextField label="IBAN" value={b.iban} onChange={(v) => setBanksDraft(banksDraft.map((x) => (x.id === b.id ? { ...x, iban: v } : x)))} className="min-w-full flex-[2]" />
                  <TextField label="BIC" value={b.bic} onChange={(v) => setBanksDraft(banksDraft.map((x) => (x.id === b.id ? { ...x, bic: v } : x)))} className="min-w-[120px] flex-1" />
                  <button
                    type="button"
                    onClick={() => setBanksDraft(banksDraft.filter((x) => x.id !== b.id))}
                    className="grid h-[42px] w-10 shrink-0 place-items-center rounded-lg border border-border text-faint transition-colors hover:bg-rowhover hover:text-dangertext"
                    title="Supprimer le compte"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setBanksDraft([...banksDraft, { id: uid(), label: "", holder: issuer.name, bank: "", iban: "", bic: "" }])}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-border py-2.5 text-[12px] font-medium text-primary transition-colors hover:bg-rowhover"
            >
              <Plus className="h-4 w-4" /> Ajouter un compte
            </button>
          </div>
        </Modal>
      )}

      {/* ── « Envoyer au client » : rédacteur de mails de l'app, PDF joint ── */}
      <NewMailDialog
        open={!!docMail}
        floating
        expandKey={docMail?.n}
        defaultBox="partnerships"
        prefill={docMail}
        onClose={() => setDocMail(null)}
        // Le `docMail` de ce rendu : send() garde les fonctions du moment de l'envoi.
        onReopen={docMail ? () => reopenDocMail(docMail) : undefined}
        onSent={docMail?.quoteId ? () => void markQuoteSent(docMail.quoteId as string, docMail.ref) : undefined}
      />

      {/* ── Aperçu facture ── */}
      {preview && (
        <Modal
          title={`Aperçu · ${numeroAffiche(preview.ref)}`}
          onClose={() => setPreview(null)}
          wide
          footer={
            <>
              <button type="button" className={ghostBtn} onClick={() => setPreview(null)}>Fermer</button>
              <button
                type="button"
                className={cn(ghostBtn, "flex items-center gap-1.5")}
                onClick={() => void enregistrerPdf(preview.html, preview.emis)}
              >
                <Download className="h-3.5 w-3.5" /> Enregistrer en PDF
              </button>
            </>
          }
        >
          <FeuilleA4 title={`Document ${preview.ref}`} html={preview.html} className="h-[62vh] rounded-lg border border-border" />
        </Modal>
      )}
    </>
  );
}
