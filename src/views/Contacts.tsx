import { AppelsFiche } from "@/components/appels-liste";
import { LiensDuContact } from "@/components/liens-ouverts";
import { glisser } from "@/lib/glisser";
import { estMiseEnPageIphone } from "@/lib/appNative";
import { TtpPlanning } from "@/components/icons/ttp-icons";
import { carreAction } from "@/components/ui/carre-action";
import { telechargerFichier } from "@/lib/fichierNavigateur";
import { contexte, programmer } from "@/lib/programmer";
import { GmailIcon, InstagramGlyph, WhatsAppGlyph } from "@/components/ui/canal-icons";
import { SwipeRow } from "@/components/mobile/swipe-row";
import { useStickyState } from "@/lib/useStickyState";
import { supabase } from "@/lib/supabase";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { Copy, Files, X, Download, Upload, Trash2, Pencil, Mail, Send, ArrowDownLeft, ArrowUpRight, Paperclip, MapPin, MessageCircle, Phone, BriefcaseBusiness, Check, Plus, ChevronDown, ChevronRight, PencilLine, Search, UserPlus, type LucideIcon } from "@/components/icons";
import {
  parseTouches, sortTouches, lastTouch, needsRelance, nextKind, waLink, waHref, touchId, buildTouchesPatch, typeHandle,
  CANAL_LABELS, KIND_LABELS, RELANCE_DAYS, type Touch, type TouchCanal, type TouchKind, type WaMode, type ProspectSettings,
} from "@/lib/touches";
import { relanceInfo, relanceCountdown } from "@/lib/contactRelance";
import { EMPTY, fmtAgoDays, fmtDay } from "@/lib/dates";
import { HelpTip } from "@/components/ui/help-tip";
import { TONE_DOT, TONE_SOFT, TONE_TEXT, type StatusTone } from "@/lib/statusTone";
import { updateTouches, applyTouchChange, type TouchChange } from "@/lib/touchesDb";
import { useAppState, type AppState } from "@/lib/appState";
import { ActionMenu, ConfirmDialog } from "@/components/ui/action-menu";
import { cn, initials, titleCase } from "@/lib/utils";
import { MailAvatar } from "@/components/mail-avatar";
import { brandDomainFrom } from "@/lib/mailAvatar";
import { useSearch, matchQuery, matchWords } from "@/lib/search";
import { PillSearch } from "@/components/ui/pill-search";
import { AnimatedBadge } from "@/components/ui/be-ui-animated-badge";
import { dbInsert, dbUpdate, nextOrder } from "@/lib/db";
import { dbTrash } from "@/lib/trash";
import { toast } from "@/components/ui/toast";
import { toastTrashed } from "@/lib/trashUndo";
import {
  AddButton,
  InlineForm,
  TextField,
  SelectField,
  Picker,
  Field,
} from "@/components/ui/form";
import { Groupe } from "@/components/ui/feuille-contexte";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useLiveKey } from "@/lib/useLive";
import { getCache, setCache } from "@/lib/viewCache";
import { RecipientPicker, type PickContact } from "@/components/ui/recipient-picker";
import { FilterPanel } from "@/components/ui/filter-panel";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { SignaturePicker } from "@/components/ui/signature-picker";
import { renderSignatureHtml, type MailSignature } from "@/lib/useMailSignatures";
import { PageHeaderRow } from "@/components/ui/page-header";
import { PhoneMenu, PhoneStrip } from "@/components/ui/phone-bar";
import { Tabs } from "@/components/ui/animated-tabs";
import { NewMailDialog } from "@/components/mail-tools";
import { FindContactsDialog } from "@/components/find-contacts";
import { useIntent } from "@/lib/openIntent";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { Spin } from "@/components/ui/loader";
import { feEnrich } from "@/lib/fullenrich";
import { contactCard } from "@/lib/contactCard";
import { firstPhone, instagramUrl, telHref } from "@/lib/contactLinks";
import { TelField } from "@/components/tel-field";
import { brandRecord, mergeMailHistory, sameBrand, type BrandMail } from "@/lib/brandRecord";
import { loadBrandData, loadEmailActivity, type BrandData } from "@/lib/brandRecordDb";
import { loadProspects } from "@/lib/prospectsDb";
import { marquesEnAffaire, type ProspectLite } from "@/lib/prospectProposal";
import { FicheMarque } from "@/components/fiche-marque";
import { formatEuro } from "@/lib/money";
import { DEFAULT_TEMPLATES, mailtoHref, readProspectTemplates, suggestedMail, type MailTemplate } from "@/lib/mailTemplates";
import { Overlay } from "@/components/mobile/ios-sheet";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { BrandIgInline, BrandIgPanel } from "@/components/BrandInstagram";
import type { IgBrand } from "@/lib/instagram";
import { lireEmailCheck, lireSequence } from "../../supabase/functions/_shared/sequence.ts";
import { CONTACT_TAGS, SYSTEM_TAGS, normaliserTag, tagHorsListe } from "../../supabase/functions/_shared/contactTags.ts";
import { texteSur } from "../../supabase/functions/_shared/texteSur.ts";
import { ORIGINES, origineLabel, origineTitre } from "../../supabase/functions/_shared/contactOrigine.ts";
import { ecrireParLots } from "../../supabase/functions/_shared/ecritureLot.ts";
import { retirerApostrophe, sansFormule } from "@/lib/fichierSur";
import { QuiEstCe } from "@/components/qui-est-ce";
import { chargerFavoris, chargerNomsEquipe, poserFavori, retirerFavori } from "@/lib/contactFavorisDb";
import { teamUserId } from "@/lib/team";
import {
  FAVORI_TYPES, NOTE_MAX, favorisParContact, grouperFavoris, listeNoms, typeParDefaut,
  type Favori, type FavoriDuContact, type FavoriType,
} from "../../supabase/functions/_shared/contactFavoris.ts";
import { Star } from "@/components/icons";
import { LoadingRows } from "@/components/ui/loading";
import { TitreChamp } from "@/components/ui/titre-champ";
import { ListeLongue } from "@/components/ui/liste-longue";

type Row = {
  id: string;
  brand: string;
  person: string;
  first_name?: string | null;
  last_name?: string | null;
  role: string;
  tone: string;
  tag: string;
  email: string;
  phone: string;
  instagram?: string | null;
  linkedin?: string | null; // profil LinkedIn (FullEnrich), SQL 2026-10-28-contacts-linkedin
  city?: string | null;
  sort_order: number;
  creator?: string | null; // renseigné = contact ajouté par ce créateur
  last_contacted?: string | null; // dernier email SORTANT vers ce contact (ISO)
  touches?: unknown; // journal de contact multi-canal (jsonb, cf. src/lib/touches.ts)
  sequence?: unknown; // séquence de prospection (SQL 2026-11-20-sequences-contacts, _shared/sequence.ts)
  email_check?: unknown; // adresse en erreur (rebond, domaine sans serveur mail)
  ig?: IgBrand | null; // chiffres Instagram de la marque (ig-sync, migration 2026-10-13)
  origine?: string | null; // d'où vient la fiche (SQL 2026-12-14-contacts-origine, _shared/contactOrigine.ts)
  origine_detail?: string | null;
};

/** Séquence de prospection de la fiche : étapes faites, prochaine étape, réponse ; adresse en erreur. */
function SequenceBlock({ sequence, emailCheck }: { sequence: unknown; emailCheck: unknown }) {
  const seq = lireSequence(sequence);
  const check = lireEmailCheck(emailCheck);
  if (!seq && check?.statut !== "erreur") return null;
  const jour = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("fr-FR", { timeZone: "UTC", day: "numeric", month: "short" });
  const etat = !seq
    ? null
    : seq.statut === "en_cours"
      ? `Prochaine étape ${seq.etape} (${seq.canal === "email" ? "mail" : seq.canal === "linkedin" ? "LinkedIn" : seq.canal === "instagram" ? "Instagram" : "WhatsApp"}) le ${jour(seq.prochaine!)}`
      : seq.statut === "finie"
        ? "Séquence terminée sans réponse"
        : seq.reponse === "positive" ? "Réponse positive" : seq.reponse === "negative" ? "Réponse négative" : seq.reponse === "a_repondu" ? "A répondu : visio à caler" : `Arrêtée (${seq.raison ?? "à la main"})`;
  return (
    <section>
      {check?.statut === "erreur" && (
        <p className={cn("mb-2 text-[12px] font-medium leading-snug", TONE_TEXT.late)}>Adresse en erreur : {check.raison}. Les mails ne partent plus vers elle.</p>
      )}
      {seq && (
        <>
          <h3 className="text-[13px] font-semibold text-foreground">Séquence de prospection</h3>
          <p className="mt-1 text-[13px] text-foreground">{etat}</p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Commencée le {jour(seq.debut)} · faites : {seq.faites.join(", ") || "—"}
            {seq.createur ? ` · créateur : ${seq.createur}` : ""}
          </p>
        </>
      )}
    </section>
  );
}

// Suivi du sur-contact : en-deçà de ce seuil (jours), on alerte de ne pas relancer.
const RECENT_DAYS = 30;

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

const clean = (x?: string | null) => {
  const v = (x ?? "").trim();
  return v === "—" ? "" : v;
};
/** Pas de société : marque vide ou simple statut (« Freelance », « Indépendant »). */
const NO_COMPANY = /^(freelance|ind[ée]pendante?|auto[- ]?entrepreneu[rs]e?)$/i;
/**
 * Titre et ligne du dessous d'un contact : « Marque » puis « Personne · rôle » ;
 * sans société, la personne passe en titre : « Camille Renaud » puis « Freelance · rôle ».
 */
function contactTitle(r: { brand?: string | null; person?: string | null; role?: string | null }): { title: string; sub: string } {
  const brand = clean(r.brand);
  const person = clean(r.person);
  const role = clean(r.role);
  if (person && (!brand || NO_COMPANY.test(brand))) return { title: person, sub: [brand, role].filter(Boolean).join(" · ") };
  return { title: brand || person, sub: [person, role].filter(Boolean).join(" · ") };
}
/** Initiales de la tuile : celles du titre. */
function tileInitials(r: { brand?: string | null; person?: string | null; role?: string | null }): string {
  return initials(contactTitle(r).title) || "?";
}

// Couleur d'un échange dans la frise : envoyé (contact, relance) ou réponse reçue.
const KIND_TONE: Record<TouchKind, StatusTone> = { contact: "progress", relance: "progress", reponse: "ok" };

type ContactFilter = "all" | "contacted" | "never" | "relancer";
const CONTACT_FILTER_LABELS: Record<ContactFilter, string> = {
  all: "tous",
  contacted: "déjà contactés",
  never: "jamais contactés",
  relancer: "à relancer",
};

type MenuOpt = { value: string; label: string };
/** Pilule à menu (filtres « Contact : tous », « Toutes les villes »). */
function PillMenu({ label, icon, value, options, onChange, ariaLabel, active }: {
  label: string; icon?: ReactNode; value: string; options: MenuOpt[]; onChange: (v: string) => void; ariaLabel: string; active?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          className={cn(
            "flex h-9 min-w-0 max-w-full shrink-0 items-center gap-1.5 rounded-[14px] border px-3 text-[13px] transition-colors max-sm:h-11",
            active ? "border-primary bg-primary/10 text-foreground" : "border-input bg-surface text-foreground hover:bg-rowhover",
          )}
        >
          {icon}
          <span className="truncate">{label}</span>
          <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 opacity-60 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(16rem,calc(100vw-2rem))] p-1.5">
        <div className="flex flex-col gap-0.5" role="listbox" aria-label={ariaLabel}>
          {options.map((o) => {
            const on = o.value === value;
            return (
              <button
                key={o.value || "__vide"}
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                className={cn("flex w-full items-center gap-2.5 rounded-[14px] px-2.5 py-2 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover", on && "bg-field")}
              >
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {on && <Check className="h-4 w-4 shrink-0 text-primary" />}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Un message Gmail de l'historique avec un contact. */
type MailMsg = { id: string; from: string; to?: string; subject: string; date: string; snippet: string; direction: "in" | "out" };

/** En-tête Date Gmail (RFC 2822) → « 6 juil. » (ou "" si illisible). */
const fmtMailDate = (d: string) => fmtDay(d);

/** Pièce jointe d'un email (contenu en base64). */
type Att = { filename: string; mimeType: string; contentBase64: string; size: number };
const MAX_ATT = 8 * 1024 * 1024; // 8 Mo au total
function fmtSize(b: number): string {
  return b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(b / 1024))} Ko`;
}

// Liste FERMÉE (supabase/functions/_shared/contactTags.ts, partagée avec l'outil Claude) :
// toute saisie est ramenée à l'une de ces valeurs ; « Perso », « Lead site » et « File d'envoi » sont posés par l'app.
const TAG_OPTIONS = CONTACT_TAGS.map((t) => ({ value: t, label: t }));

const ALL_TAGS = "__all__";
const CREATOR_FILTER = "__creator__"; // filtre : contacts ajoutés par un créateur
const FAV_FILTER = "__favoris__"; // filtre : les favoris de l'équipe, rangés par type

// ─── CSV : export + import réels ─────────────────────────────────────────────

// Colonnes ajoutées en fin (Prénom…Ville) : un CSV positionnel ancien reste lisible.
const CSV_HEADERS = ["Marque", "Personne", "Rôle", "Tag", "Mail", "Téléphone", "Prénom", "Nom", "Instagram", "Ville"] as const;
type CsvField = "brand" | "person" | "role" | "tag" | "email" | "phone" | "first_name" | "last_name" | "instagram" | "city";
const CSV_FIELDS: CsvField[] = ["brand", "person", "role", "tag", "email", "phone", "first_name", "last_name", "instagram", "city"];

function normHeader(s: string): string {
  return s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}
const FIELD_ALIASES: Record<CsvField, string[]> = {
  brand: ["marque", "entreprise", "marque / entreprise", "brand", "company", "societe"],
  person: ["personne", "person", "nom complet", "contact", "name", "full name"],
  role: ["role", "poste", "fonction", "title", "titre"],
  tag: ["tag", "type", "categorie", "category"],
  email: ["email", "e-mail", "mail", "courriel"],
  phone: ["telephone", "phone", "tel", "mobile", "numero"],
  first_name: ["prenom", "first name", "firstname", "first_name"],
  last_name: ["nom", "nom de famille", "last name", "lastname", "last_name"],
  instagram: ["instagram", "insta", "ig"],
  city: ["ville", "city", "localite"],
};

/** Échappe une valeur pour une cellule CSV (jamais lue comme une formule par Excel). */
function csvCell(v: string): string {
  const s = sansFormule(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Génère le contenu CSV (avec BOM UTF-8 pour Excel). */
function buildCsv(rows: Row[]): string {
  const lines = [CSV_HEADERS.join(",")];
  for (const r of rows) {
    lines.push([r.brand, r.person, r.role, r.tag, r.email, r.phone, r.first_name, r.last_name, r.instagram, r.city].map((v) => csvCell(v ?? "")).join(","));
  }
  return "﻿" + lines.join("\r\n");
}

/** Parse un CSV en lignes de cellules (gère guillemets, virgules, points-virgules, sauts de ligne). */
function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  // Détection du séparateur sur la 1re ligne (virgule / point-virgule / tabulation).
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const counts: [string, number][] = [
    [",", (firstLine.match(/,/g) || []).length],
    [";", (firstLine.match(/;/g) || []).length],
    ["\t", (firstLine.match(/\t/g) || []).length],
  ];
  const delim = counts.sort((a, b) => b[1] - a[1])[0][1] > 0 ? counts[0][0] : ",";

  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (inQuotes) {
      if (c === '"') {
        if (clean[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === delim) {
      row.push(field); field = "";
    } else if (c === "\n") {
      row.push(field); rows.push(row); row = []; field = "";
    } else if (c !== "\r") {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  // Un export de l'app préfixe d'une apostrophe les cellules lues comme formule (sansFormule).
  return rows.filter((r) => r.some((cell) => cell.trim() !== "")).map((r) => r.map(retirerApostrophe));
}

/** Transforme les lignes CSV en objets contact (mappe l'entête si présent, sinon positionnel). */
function csvToContacts(text: string): Partial<Record<CsvField, string>>[] {
  const rows = parseCsv(text);
  if (rows.length === 0) return [];
  const header = rows[0].map(normHeader);
  // L'entête correspond-il à des champs connus ?
  const colMap: (CsvField | null)[] = header.map((h) => {
    for (const f of CSV_FIELDS) if (FIELD_ALIASES[f].includes(h)) return f;
    return null;
  });
  const hasHeader = colMap.some((c) => c !== null);
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const map = hasHeader ? colMap : CSV_FIELDS.map((f) => f); // positionnel

  return dataRows.map((cells) => {
    const obj: Partial<Record<CsvField, string>> = {};
    cells.forEach((cell, i) => {
      const f = map[i];
      if (f) obj[f] = cell.trim();
    });
    return obj;
  });
}

/** Échappe le HTML — empêche toute injection dans le corps du mail. */
function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}
/** Corps d'email HTML propre depuis un message texte (sauts de ligne préservés + signature). */
function composeEmailHtml(message: string, sig?: MailSignature | null): string {
  const footer = sig
    ? renderSignatureHtml(sig)
    : `<div style="margin-top:28px;padding-top:16px;border-top:1px solid #ececec;color:#8a8a8a;font-size:12px;white-space:normal">TTP Creators · <a href="https://ttpcreators.pro" style="color:#8a8a8a">ttpcreators.pro</a></div>`;
  return (
    `<div style="font-family:system-ui,-apple-system,Arial,sans-serif;color:#111;max-width:560px;font-size:14px;line-height:1.6;white-space:pre-line">` +
    escapeHtml(message) +
    footer +
    `</div>`
  );
}

/**
 * Bloc « Favori » de la fiche : qui l'a mis, le type (choisi par le sien), les notes.
 * Le compte connecté ne change que son favori ; ceux des autres se lisent.
 */
function FavoriBloc({ fav, mien, onType, onNote }: {
  fav: FavoriDuContact; mien: Favori | null; onType: (t: FavoriType) => void; onNote: (n: string) => void;
}) {
  const [note, setNote] = useState(mien?.note ?? "");
  const autres = fav.remarques.filter((n) => !mien || n.note !== (mien.note ?? "").trim());
  const type = (mien?.type as FavoriType | undefined) ?? fav.type;
  return (
    <section aria-label="Favori" className="flex flex-col gap-2 rounded-[20px] bg-panel px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <span className="flex min-w-0 items-start gap-1.5 text-[13px] leading-snug">
          <Star className="mt-[2px] h-3.5 w-3.5 shrink-0 text-brand dark:text-foreground" fill="currentColor" />
          <span className="font-semibold text-foreground">Favori de {listeNoms(fav.qui)}</span>
        </span>
        {mien ? (
          <PillMenu
            ariaLabel="Type du favori"
            label={type}
            value={type}
            onChange={(v) => onType(v as FavoriType)}
            options={FAVORI_TYPES.map((t) => ({ value: t, label: t }))}
          />
        ) : (
          <span className="shrink-0 text-[12px] font-medium text-muted-foreground">{type}</span>
        )}
      </div>
      {autres.map((n, i) => (
        <p key={i} className="text-[12px] leading-snug text-muted-foreground">
          <span className="font-medium text-foreground">{n.qui}</span> · {n.note}
        </p>
      ))}
      {mien && (
        <input
          value={note}
          maxLength={NOTE_MAX}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => {
            if (note.trim() !== (mien.note ?? "").trim()) onNote(note);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
          placeholder="Pourquoi ? On s'entend bien, réactive, paie vite…"
          aria-label="Ta note sur ce favori"
          className="h-9 w-full rounded-[14px] bg-field px-3 text-[13px] text-foreground outline-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-foreground/20"
        />
      )}
    </section>
  );
}

function CopyField({ label, value, href }: { label: string; value: string; /** Lien ouvert d'un toucher (ex. profil Instagram). */ href?: string | null }) {
  // « — » = champ de remplissage en base : affiché comme vide.
  const v = value && value.trim() && value.trim() !== "—" ? value.trim() : "";
  const text = (
    <>
      <div className="text-[11px] font-medium text-muted-foreground"><TitreChamp lecture>{label}</TitreChamp></div>
      <div className={cn("truncate text-[13px]", !v ? "text-faint" : href ? "text-primary" : "text-foreground")}>{v || EMPTY}</div>
    </>
  );
  return (
    <div className="flex items-center justify-between gap-3 rounded-[16px] bg-panel px-3 py-2">
      {v && href ? (
        <a href={href} target="_blank" rel="noreferrer" title={`Ouvrir ${label}`} className="min-w-0 flex-1">
          {text}
        </a>
      ) : (
        <div className="min-w-0">{text}</div>
      )}
      {v && (
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(v);
            toast(`${label} copié ✓`);
          }}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
          title={`Copier ${label.toLowerCase()}`}
        >
          <Copy className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function Contacts() {
  const [rows, setRows] = useState<Row[] | null>(() => getCache<Row[]>("contacts"));
  const [error, setError] = useState(false);
  const { query } = useSearch();
  const [pageQ, setPageQ] = useState("");
  const live = useLiveKey();
  // FullEnrich : « Trouver des contacts » (fenêtre) et email trouvé pour une fiche.
  const [findOpen, setFindOpen] = useState(false);
  // Lien d'Alfred (« ?open=view&view=contacts&chercher=Nova ») : la recherche s'ouvre sur la marque.
  const [findCompany, setFindCompany] = useState("");
  useIntent("contacts:chercher", (marque) => {
    setFindCompany(marque ?? "");
    setFindOpen(true);
  });
  const [reloadTick, setReloadTick] = useState(0);
  // Favoris (SQL 2026-12-21-contacts-favoris) : null = table pas encore là (ni étoile ni onglet).
  const [favoris, setFavoris] = useState<Favori[] | null>(null);
  const [nomsEquipe, setNomsEquipe] = useState<Map<string, string>>(() => new Map());
  const moi = teamUserId();
  const favParContact = useMemo(() => favorisParContact(favoris ?? [], nomsEquipe, moi), [favoris, nomsEquipe, moi]);
  useEffect(() => {
    let alive = true;
    void Promise.all([chargerFavoris(), chargerNomsEquipe()]).then(([f, n]) => {
      if (!alive) return;
      setFavoris(f);
      setNomsEquipe(n);
    });
    return () => {
      alive = false;
    };
  }, [live, reloadTick]);
  const [findingEmail, setFindingEmail] = useState<string | null>(null);

  // Réglages prospection (Paramètres → Prospection) : rythme + mode WhatsApp.
  const { data: prospectCfg } = useAppState<ProspectSettings>((s: AppState) => (s["prospectSettings"] as ProspectSettings) ?? {});
  const { data: storedTemplates } = useAppState<MailTemplate[] | undefined>((s: AppState) => readProspectTemplates(s));
  const relanceDays = Math.max(1, Number(prospectCfg?.relanceDays) || RELANCE_DAYS);
  const waMode: WaMode = prospectCfg?.waMode === "web" ? "web" : "app";

  // Sélection : la fiche à droite (grand écran) ou en feuille (téléphone, tablette).
  const isDesktop = useIsDesktop();
  const [selId, setSelId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false); // volet « Noter un échange » de la fiche
  const [ficheTout, setFicheTout] = useState<string | null>(null); // téléphone : fiche dont tout l'historique est affiché
  // Fiche marque (components/fiche-marque.tsx) : remplace la liste ; une personne s'y ouvre en feuille.
  const [marque, setMarque] = useState<string | null>(null);
  const ouvrirMarque = (nom: string) => glisser("avant", () => {
    setSheetOpen(false);
    setLogOpen(false);
    setMarque(nom);
  });
  useIntent("contacts:marque", (nom) => {
    if (nom?.trim()) ouvrirMarque(nom.trim());
  });
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [brand, setBrand] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [role, setRole] = useState("");
  const [tag, setTag] = useState("Marque");
  // Ancien tag libre du contact modifié (hors de la liste) : rappelé sous le formulaire.
  const [tagOld, setTagOld] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [insta, setInsta] = useState("");
  const [city, setCity] = useState("");
  const [origine, setOrigine] = useState("");
  const [origineDetail, setOrigineDetail] = useState("");
  const resetForm = () => {
    setEditId(null);
    setBrand("");
    setFirstName("");
    setLastName("");
    setRole("");
    setTag("Marque");
    setTagOld("");
    setEmail("");
    setPhone("");
    setInsta("");
    setCity("");
    setOrigine("");
    setOrigineDetail("");
  };
  const openAdd = () => {
    resetForm();
    setFormOpen(true);
  };
  useIntent("contact:new", openAdd);

  const [tagFilter, setTagFilter] = useState<string>(ALL_TAGS);
  const [contactFilter, setContactFilter] = useStickyState("contacts:suivi", ["all", "contacted", "never", "relancer"] as const, "all"); // déjà échangé ?
  const [cityFilter, setCityFilter] = useState<string>(""); // "" = toutes les villes
  const [origineFilter, setOrigineFilter] = useState<string>(""); // "" = toutes les origines
  // Notification sur un contact : sa fiche, à droite ou en feuille. Les filtres se lèvent, sinon un autre s'ouvrirait.
  useIntent("contact:voir", (id) => {
    if (!id) return;
    setMarque(null);
    setTagFilter(ALL_TAGS);
    setContactFilter("all");
    setCityFilter("");
    setOrigineFilter("");
    setPageQ("");
    setSelId(id);
    setSheetOpen(!isDesktop);
  });
  const iosPhone = useIosPhone(); // mode iPhone : filtres rangés dans une feuille « Filtres »
  const [touchDel, setTouchDel] = useState<string | null>(null); // suppression d'une touche en 2 temps
  const [importing, setImporting] = useState(false);
  const csvInputRef = useRef<HTMLInputElement>(null);

  // Composeur d'email (envoi direct via la fonction serveur Resend `send-email`).
  const [mailOpen, setMailOpen] = useState(false);
  // « Écrire » / « Relancer » d'un contact : fenêtre de la page Mails (voir writeTo).
  const [contactMail, setContactMail] = useState<{ key: string; to: string; subject: string; body: string; n: number } | null>(null);
  const lastMail = useRef<{ key: string; to: string; subject: string; body: string; n: number } | null>(null);
  const [mailRecipients, setMailRecipients] = useState<string[]>([]);
  const [mailSubject, setMailSubject] = useState("");
  const [mailBody, setMailBody] = useState("");
  const [mailSig, setMailSig] = useState<MailSignature | null>(null);
  const [mailSeed, setMailSeed] = useState(0); // change → remonte le SignaturePicker (re-présélection du défaut)
  const [sending, setSending] = useState(false);
  const [sendVia, setSendVia] = useState<"gmail" | "resend">("gmail"); // Gmail = ta vraie boîte ; Resend = domaine TTP
  const [confirmSend, setConfirmSend] = useState(false); // confirmation avant envoi (anti-mauvais clic)
  const [attachments, setAttachments] = useState<Att[]>([]);
  const attachRef = useRef<HTMLInputElement>(null);

  // Lit des fichiers en base64 (data URL) et les ajoute (limite de taille totale).
  const addFiles = async (files: FileList) => {
    let total = attachments.reduce((a, x) => a + x.size, 0);
    const next = [...attachments];
    for (const f of Array.from(files)) {
      if (total + f.size > MAX_ATT) {
        toast("Pièces jointes trop lourdes (8 Mo max au total)");
        break;
      }
      const b64 = await new Promise<string>((res) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result).split(",")[1] ?? "");
        r.onerror = () => res("");
        r.readAsDataURL(f);
      });
      if (!b64) continue;
      next.push({ filename: f.name, mimeType: f.type || "application/octet-stream", contentBase64: b64, size: f.size });
      total += f.size;
    }
    setAttachments(next);
  };

  // Historique des mails Gmail avec le contact ouvert (fiche détail).
  // Marque des contacts comme « contactés » (dernier email sortant). Met à jour
  // l'état + la base. Appelé à chaque envoi depuis l'app ET en réconciliation Gmail.
  const markContacted = async (emails: string[], whenISO?: string) => {
    const when = whenISO ?? new Date().toISOString();
    const set = new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean));
    if (!set.size) return;
    setRows((prev) => (prev ? prev.map((r) => (r.email && set.has(r.email.trim().toLowerCase()) ? { ...r, last_contacted: when } : r)) : prev));
    const targets = (rows ?? []).filter((r) => r.email && set.has(r.email.trim().toLowerCase()));
    await Promise.all(targets.map((r) => dbUpdate("contacts", r.id, { last_contacted: when }).catch(() => false)));
  };

  // ── Journal de contact multi-canal (« touches ») : WhatsApp, insta, tél… ──
  // Chaque prise de contact manuelle est datée dans contacts.touches (jsonb) ;
  // last_contacted est synchronisé pour tout l'existant (bento, alerte, Alfred).
  // Écrit via updateTouches (relit la ligne avant) : pas d'écrasement des touches
  // ajoutées ailleurs (autre appareil, cron Gmail). Optimiste puis valeurs serveur.
  const saveTouches = async (row: Row, change: TouchChange) => {
    const prevVals = { touches: row.touches, last_contacted: row.last_contacted };
    const before = parseTouches(row.touches);
    const local = applyTouchChange(before, change);
    const set = (vals: Partial<Row>) => {
      const apply = (r: Row): Row => (r.id === row.id ? ({ ...r, ...vals } as Row) : r);
      setRows((prev) => (prev ? prev.map(apply) : prev));
    };
    set({ touches: local, ...(buildTouchesPatch(local, row.last_contacted, before) as Partial<Row>) });
    const res = await updateTouches(row.id, change);
    if (res) set(res);
    else {
      set(prevVals);
      toast("Erreur, la touche n'a pas été enregistrée");
    }
  };
  const logTouch = (row: Row, canal: TouchCanal, kind?: TouchKind) => {
    const list = parseTouches(row.touches);
    const t: Touch = { id: touchId(), date: new Date().toISOString(), canal, kind: kind ?? nextKind(list, row.last_contacted) };
    void saveTouches(row, { add: t });
    toast(`${KIND_LABELS[t.kind]} · ${CANAL_LABELS[canal]} noté ✓`);
  };
  // Mail pré-rempli (modèle premier contact ou relance) ouvert dans Spark,
  // qu'on peut retoucher avant d'envoyer. La prise de contact est notée.
  const openSpark = (row: Row) => {
    const email = row.email?.trim();
    if (!email) {
      toast("Pas de mail pour ce contact");
      return;
    }
    const contacted = parseTouches(row.touches).length > 0 || Boolean(row.last_contacted);
    const tpls = Array.isArray(storedTemplates) && storedTemplates.length > 0 ? storedTemplates : DEFAULT_TEMPLATES;
    const { subject, body } = suggestedMail(tpls, { brand: row.brand === "—" ? "" : row.brand, person: row.person, first_name: row.first_name }, contacted);
    window.open(mailtoHref(email, subject, body), "_self");
    logTouch(row, "email");
  };
  // Premier numéro seulement (« 06… / 01… ») : comme « Appeler », sinon les chiffres se collent.
  const openWhatsApp = (row: Row) => {
    const url = waHref(firstPhone(row.phone), waMode);
    if (!url) {
      toast("Numéro illisible pour WhatsApp");
      return;
    }
    window.open(url, "_blank", "noopener");
    logTouch(row, "whatsapp");
  };
  // « Appeler » : le numéro se compose dans le clic (iPhone) et l'appel est noté, comme WhatsApp.
  const callRow = (row: Row) => {
    const url = telHref(row.phone);
    if (!url) {
      toast("Numéro illisible");
      return;
    }
    window.open(url, "_self");
    logTouch(row, "tel");
  };

  // Collabs et prospects (fiche marque, et marques en affaire pour les filtres de relance).
  const [brandData, setBrandData] = useState<BrandData | null>(null);
  const [prospects, setProspects] = useState<ProspectLite[]>([]);
  const inDeal = useMemo(() => marquesEnAffaire(brandData?.collabs ?? [], prospects), [brandData, prospects]);

  // Le filtre par tag se combine avec la recherche existante.
  // Placé AVANT les retours anticipés, car la fiche affichée (et donc l'historique Gmail chargé) en dépend.
  // Gardé en mémoire : avec 2 800 contacts, le refaire à chaque affichage bloquait la page.
  const filtered = useMemo(() => (rows ?? []).filter((row) => {
    if (tagFilter === CREATOR_FILTER) {
      if (!(row.creator ?? "").trim()) return false;
    } else if (tagFilter === FAV_FILTER) {
      if (!favParContact.has(row.id)) return false;
    } else {
      const tagOk = tagFilter === ALL_TAGS || (row.tag ?? "").trim() === tagFilter;
      if (!tagOk) return false;
    }
    // Filtre « déjà échangé » (dernier mail suivi OU touche manuelle).
    if (contactFilter !== "all") {
      const list = parseTouches(row.touches);
      const contacted = !!row.last_contacted || list.length > 0 || inDeal(row.brand);
      if (contactFilter === "contacted" && !contacted) return false;
      if (contactFilter === "never" && contacted) return false;
      if (contactFilter === "relancer" && (inDeal(row.brand) || !needsRelance(list, row.last_contacted, relanceDays))) return false;
    }
    // Filtre par ville.
    if (cityFilter && (row.city ?? "").trim().toLowerCase() !== cityFilter.toLowerCase()) return false;
    if (origineFilter && (row.origine ?? "").trim().toLowerCase() !== origineFilter) return false;
    return matchQuery(query, row.brand, row.person, row.role, row.email, row.tag)
      && matchWords(pageQ, row.brand, row.person, row.first_name, row.last_name, row.role, row.email, row.tag, row.city, row.instagram, row.phone, row.creator);
  }), [rows, tagFilter, favParContact, contactFilter, cityFilter, origineFilter, query, pageQ, inDeal, relanceDays]);
  // Synthèse (4 cases).
  const comptes = useMemo(() => {
    const c = { contactes: 0, relancer: 0, avecMail: 0, jamais: 0, categoriesJamais: new Set<string>(), parCreateur: false };
    for (const r of rows ?? []) {
      const touches = parseTouches(r.touches);
      const affaire = inDeal(r.brand);
      // Une marque en collab ou en négociation compte comme « déjà contactée » (on lui parle).
      if (r.last_contacted || touches.length > 0 || affaire) c.contactes += 1;
      else {
        c.jamais += 1;
        const tag = (r.tag ?? "").trim();
        if (tag) c.categoriesJamais.add(tag);
      }
      if (!affaire && needsRelance(touches, r.last_contacted, relanceDays)) c.relancer += 1;
      if ((r.email ?? "").trim()) c.avecMail += 1;
      if ((r.creator ?? "").trim()) c.parCreateur = true;
    }
    return c;
  }, [rows, inDeal, relanceDays]);

  // Fiche affichée : grand écran = le contact choisi (sinon le 1er de la liste) ;
  // téléphone / tablette = le contact touché, dans une feuille.
  const showInspector = isDesktop && !marque && (rows?.length ?? 0) > 0;
  const inspected = showInspector ? filtered.find((r) => r.id === selId) ?? filtered[0] ?? null : null;
  const sheetRow = (!isDesktop || marque) && sheetOpen ? (rows ?? []).find((r) => r.id === selId) ?? null : null;
  const selected = inspected ?? sheetRow;

  const [history, setHistory] = useState<MailMsg[] | null>(null);
  // Journal `email_activity` du contact (fusionné à l'historique Gmail, sans doublon).
  const [activity, setActivity] = useState<Awaited<ReturnType<typeof loadEmailActivity>>>([]);
  const [historyBusy, setHistoryBusy] = useState(false);
  useEffect(() => {
    setHistory(null);
    setHistoryBusy(false);
    setActivity([]);
    const email = selected?.email?.trim().toLowerCase();
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return;
    let alive = true;
    setHistoryBusy(true);
    void loadEmailActivity(email).then((rows) => alive && setActivity(rows));
    (async () => {
      const { data, error } = await supabase.functions.invoke("gmail-history", { body: { contact: email, box: "all" } }); // partnerships@ + talent@
      let res = data as { ok?: boolean; messages?: MailMsg[] } | null;
      if (error && (error as { context?: { json?: () => Promise<unknown> } }).context?.json)
        res = (await (error as { context: { json: () => Promise<unknown> } }).context.json().catch(() => null)) as typeof res;
      if (!alive) return;
      const msgs = res?.ok ? res.messages ?? [] : [];
      setHistory(msgs);
      setHistoryBusy(false);
      // Réconcilie « dernier contact » depuis le dernier message SORTANT réel (Gmail).
      const outs = msgs.filter((m) => m.direction === "out").map((m) => new Date(m.date).getTime()).filter((t) => Number.isFinite(t));
      if (outs.length) {
        const lastOut = Math.max(...outs);
        const stored = selected?.last_contacted ? new Date(selected.last_contacted).getTime() : 0;
        if (lastOut > stored + 1000) markContacted([email], new Date(lastOut).toISOString());
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, selected?.email]);

  useEffect(() => {
    let alive = true;
    void Promise.all([loadBrandData(), loadProspects()]).then(([d, p]) => {
      if (!alive) return;
      setBrandData(d);
      setProspects(p);
    });
    return () => {
      alive = false;
    };
  }, [live]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        // Page par page : la base ne renvoie que 1 000 lignes par requête.
        const { data, error } = await fetchAllRows<Row>((from, to) =>
          supabase.from("contacts").select("*").order("sort_order").order("id").range(from, to),
        );
        if (!active) return;
        // Rafraîchissement raté : on garde les contacts déjà affichés (l'erreur
        // ne s'affiche que si rien n'est encore chargé).
        if (error) {
          setError(true);
          return;
        }
        const list = (data as Row[]) ?? [];
        setError(false);
        setCache("contacts", list);
        setRows(list);
      } catch {
        if (active) setError(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [live, reloadTick]);

  // Liste dynamique des tags réellement présents (préserve l'ordre des TAG_OPTIONS,
  // puis ajoute les tags custom découverts dans les rows).
  const tagList = useMemo(() => {
    const present = new Set(
      (rows ?? [])
        .map((r) => (r.tag ?? "").trim())
        .filter((t) => t.length > 0)
    );
    const ordered: string[] = [];
    for (const opt of TAG_OPTIONS) {
      if (present.has(opt.value)) {
        ordered.push(opt.value);
        present.delete(opt.value);
      }
    }
    for (const extra of present) ordered.push(extra);
    // On ne montre PAS de puce « Perso » dans le filtre : c'est le tag par défaut des
    // contacts ajoutés par les créateurs (cf. CreatorSpace) ; ils restent visibles via
    // « Tous » et le filtre « ↳ Créateurs ». (demande utilisateur)
    return ordered.filter((t) => t.toLowerCase() !== "perso");
  }, [rows]);

  // Villes présentes (pour le filtre par ville) — dédupliquées (insensible à la casse), triées.
  const cityList = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rows ?? []) {
      const c = (r.city ?? "").trim();
      if (c) map.set(c.toLowerCase(), c);
    }
    return [...map.values()].sort((a, b) => a.localeCompare(b, "fr"));
  }, [rows]);

  if (error && rows === null) {
    return (
      <div className="rounded-xl bg-card px-4 py-3">
        <AnimatedBadge status="danger" size="sm">
          Erreur de chargement
        </AnimatedBadge>
      </div>
    );
  }

  if (rows === null) {
    return (
      <LoadingRows label="Chargement" />
    );
  }

  const currentRows = rows;

  // Origines présentes (colonne contacts.origine) : pour le filtre. Calcul simple, sans hook.
  // Tant que le SQL n'est pas appliqué, aucune fiche n'a la colonne : ni filtre ni champ.
  const origineDispo = (rows ?? []).some((r) => "origine" in r);
  const origineCount = new Map<string, number>();
  for (const r of rows ?? []) {
    const k = (r.origine ?? "").trim().toLowerCase();
    if (k) origineCount.set(k, (origineCount.get(k) ?? 0) + 1);
  }
  const origineOptions = [
    { value: "", label: "Toutes les origines" },
    ...ORIGINES.filter((o) => origineCount.has(o.key)).map((o) => ({ value: o.key, label: `${o.label} (${origineCount.get(o.key)})` })),
  ];

  const startEdit = (r: Row) => {
    setMarque(null); // le formulaire est au-dessus de la liste
    setEditId(r.id);
    setBrand(r.brand === "—" ? "" : r.brand);
    const p = r.person && r.person !== "—" ? r.person : "";
    const parts = p.split(" ");
    setFirstName(r.first_name ?? parts[0] ?? "");
    setLastName(r.last_name ?? parts.slice(1).join(" "));
    setRole(r.role ?? "");
    const rawTag = (r.tag ?? "").trim();
    setTag(rawTag ? normaliserTag(rawTag) : "Marque");
    setTagOld(tagHorsListe(rawTag) ? rawTag : "");
    setEmail(r.email ?? "");
    setPhone(r.phone ?? "");
    setInsta(r.instagram ?? "");
    setCity(r.city ?? "");
    setOrigine((r.origine ?? "").trim().toLowerCase());
    setOrigineDetail(r.origine_detail ?? "");
    setFormOpen(true);
  };

  // « Écrire » / « Relancer » sur un contact : la même fenêtre que la page Mails
  // (signature des Réglages Mails, @nom pour mettre en copie). « Écrire » ouvre un message
  // VIDE (demande de Marc 2026-10-22 : pas de « Bonjour Prénom » d'office) ; « Relancer »
  // reprend le modèle de relance. La prise de contact est notée à l'envoi.
  const writeTo = (row: Row, template: boolean) => {
    const email = row.email?.trim().toLowerCase() ?? "";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast("Pas de mail pour ce contact");
    let subject = "";
    let body = "";
    if (template) {
      const contacted = parseTouches(row.touches).length > 0 || Boolean(row.last_contacted);
      const tpls = Array.isArray(storedTemplates) && storedTemplates.length > 0 ? storedTemplates : DEFAULT_TEMPLATES;
      ({ subject, body } = suggestedMail(tpls, { brand: row.brand === "—" ? "" : row.brand, person: row.person, first_name: row.first_name }, contacted));
    }
    const m = { key: email, to: email, subject, body, n: Date.now() };
    lastMail.current = m;
    setContactMail(m);
    setSheetOpen(false); // la feuille (téléphone) laisse place à la fenêtre
  };
  const mailSent = ({ to, cc }: { to: string; cc: string[] }) => {
    const sent = new Set([to, ...cc].map((e) => e.toLowerCase()));
    for (const r of rows ?? []) if (r.email && sent.has(r.email.trim().toLowerCase())) logTouch(r, "email");
  };

  // Ouvre un mail. Avec un contact → fenêtre de la page Mails (writeTo) ; sans contact
  // (bouton global) → composeur d'envoi groupé, destinataires choisis librement.
  const openMail = (r?: Row) => {
    if (r) return writeTo(r, false);
    setMailRecipients([]);
    setMailSubject("");
    setMailBody("Bonjour,\n\n");
    setMailSig(null);
    setAttachments([]);
    setMailSeed((n) => n + 1);
    setMailOpen(true);
    setSheetOpen(false); // la feuille (téléphone) laisse place au composeur ; la fiche du grand écran reste
  };

  // Bascule le mail rédigé vers Spark (destinataires, objet, texte ; les pièces
  // jointes et la signature se remettent dans Spark). Chaque contact connu est noté.
  const sendViaSpark = () => {
    const recipients = [...new Set(mailRecipients.map((e) => e.trim().toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)))];
    if (recipients.length === 0) return toast("Ajoute au moins un destinataire");
    window.open(mailtoHref(recipients.join(","), mailSubject.trim(), mailBody.trim()), "_self");
    for (const r of rows ?? []) if (r.email && recipients.includes(r.email.trim().toLowerCase())) logTouch(r, "email");
    setMailOpen(false);
  };

  // Valide les champs puis ouvre la confirmation (anti-envoi par mégarde).
  const requestSend = () => {
    if (sending) return;
    const recipients = mailRecipients.map((e) => e.trim().toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    if (recipients.length === 0) return toast("Ajoute au moins un destinataire");
    if (!mailSubject.trim()) return toast("Ajoute un objet");
    if (!mailBody.trim()) return toast("Écris un message");
    setConfirmSend(true);
  };

  const sendMail = async () => {
    if (sending) return;
    const recipients = [...new Set(mailRecipients.map((e) => e.trim().toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)))];
    if (recipients.length === 0) {
      toast("Ajoute au moins un destinataire");
      return;
    }
    const subject = mailSubject.trim();
    if (!subject) {
      toast("Ajoute un objet");
      return;
    }
    if (!mailBody.trim()) {
      toast("Écris un message");
      return;
    }
    setSending(true);
    try {
      const html = composeEmailHtml(mailBody.trim(), mailSig);
      const jsonOf = async (error: unknown, data: unknown) => {
        if (error && (error as { context?: { json?: () => Promise<unknown> } }).context?.json)
          return (await (error as { context: { json: () => Promise<unknown> } }).context.json().catch(() => null));
        return data;
      };

      if (sendVia === "gmail") {
        // L'API Gmail envoie 1:1 depuis ta boîte → un appel par destinataire.
        // Parallélisé par lots de 4 pour rester rapide sans saturer le quota Gmail.
        const nameOf = (email: string) => pickContacts.find((c) => c.email.toLowerCase() === email)?.label;
        const attach = attachments.map((a) => ({ filename: a.filename, mimeType: a.mimeType, contentBase64: a.contentBase64 }));
        const okList: string[] = [];
        const failed: string[] = [];
        let firstErr = "";
        const BATCH = 4;
        for (let i = 0; i < recipients.length; i += BATCH) {
          const chunk = recipients.slice(i, i + BATCH);
          const results = await Promise.all(
            chunk.map(async (to) => {
              const { data, error } = await supabase.functions.invoke("gmail-send", {
                body: { to, subject, html, source: "manual", contactName: nameOf(to), attachments: attach },
              });
              return (await jsonOf(error, data)) as { ok?: boolean; error?: string } | null;
            }),
          );
          results.forEach((res, k) => {
            if (res?.ok) okList.push(chunk[k]);
            else {
              failed.push(chunk[k]);
              if (!firstErr) firstErr = res?.error ?? "";
            }
          });
        }
        if (okList.length === 0) {
          if (firstErr === "google_non_connecte" || firstErr === "gmail_scope_manquant")
            toast("Reconnecte Google (avec les droits Gmail) dans l'app.");
          else toast("Envoi Gmail échoué, réessaie");
          return;
        }
        // Seuls les envois réussis comptent comme « contactés ».
        await markContacted(okList);
        if (failed.length > 0) {
          // Envoi partiel : le composeur reste ouvert avec les destinataires en échec.
          setMailRecipients(failed);
          toast(`${okList.length} envoyé${okList.length > 1 ? "s" : ""}, ${failed.length} en échec`);
          return;
        }
        toast(`Envoyé depuis Gmail ✓ (${okList.length}/${recipients.length} destinataire${recipients.length > 1 ? "s" : ""})`);
      } else {
        const { data, error } = await supabase.functions.invoke("send-email", {
          body: { to: recipients, subject, html, attachments: attachments.map((a) => ({ filename: a.filename, contentBase64: a.contentBase64 })) },
        });
        const res = (await jsonOf(error, data)) as { ok?: boolean; sent?: number; total?: number; failed?: number; failedTo?: string[]; detail?: string } | null;
        if (!res?.ok) {
          const d = (res?.detail ?? "").toLowerCase();
          if (d.includes("domain") || d.includes("verif") || d.includes("testing"))
            toast("Pas encore prêt. Envoie avec Gmail en attendant.");
          else toast(res?.detail ? `Échec : ${res.detail}` : "Envoi échoué, réessaie");
          return;
        }
        // Envoi partiel : seuls les mails vraiment partis comptent comme « contactés », et le
        // composeur reste ouvert avec les adresses en échec (comme l'envoi par Gmail).
        const partial = (res.failed ?? 0) > 0 || (res.sent ?? recipients.length) < recipients.length;
        if (partial) {
          const bad = Array.isArray(res.failedTo) ? res.failedTo.map((a) => String(a).toLowerCase()) : null;
          if (!bad) {
            // Ancienne version de la fonction : on ne sait pas lesquels ont échoué, on ne note personne.
            toast(`${res.sent}/${res.total} envoyés. Vérifie lesquels sont partis avant de renvoyer.`);
            return;
          }
          await markContacted(recipients.filter((a) => !bad.includes(a)));
          setMailRecipients(recipients.filter((a) => bad.includes(a)));
          toast(`${res.sent} envoyé${(res.sent ?? 0) > 1 ? "s" : ""}, ${bad.length} en échec`);
          return;
        }
        toast(`Mail envoyé ✓ (${res.sent}/${res.total} destinataire${(res.total ?? 0) > 1 ? "s" : ""})`);
        await markContacted(recipients);
      }
      setMailOpen(false);
      setMailRecipients([]);
      setMailSubject("");
      setMailBody("");
      setMailSig(null);
      setAttachments([]);
    } finally {
      setSending(false);
    }
  };

  // Contacts avec un email valide, pour le sélecteur de destinataires.
  // NB : calcul simple (PAS de useMemo) — on est APRÈS les early returns
  // `if (error)` / `if (rows === null)`, donc un hook ici changerait le nombre
  // de hooks entre deux rendus → React #310. Ne jamais mettre de hook ici.
  // Seulement quand la fenêtre d'envoi est ouverte.
  const pickContacts: PickContact[] = (mailOpen ? rows ?? [] : [])
    .filter((r) => r.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email))
    .map((r) => ({ email: r.email, label: [r.brand, r.person].filter((x) => x && x !== "—").join(" · ") || r.email, tag: r.tag }));

  const submit = async () => {
    if (!brand.trim()) {
      toast("Renseigne la marque / entreprise");
      return;
    }
    const first = firstName.trim();
    const last = lastName.trim();
    const person = [first, last].filter(Boolean).join(" ");
    const payload = {
      brand: brand.trim(),
      person: person || "—",
      first_name: first || null,
      last_name: last || null,
      role: role.trim(),
      tag: normaliserTag(tag, "Marque"),
      email: email.trim(),
      phone: phone.trim(),
      instagram: insta.trim() || null,
      city: city.trim() || null,
      // Origine : seulement si la base a la colonne. Nouvelle fiche sans origine choisie :
      // le déclencheur SQL met « Ajouté dans l'app ».
      ...(origineDispo && (origine || editId) ? { origine: origine || null, origine_detail: (origine && origineDetail.trim()) || null } : {}),
    };
    if (editId) {
      const ok = await dbUpdate("contacts", editId, payload);
      if (!ok) {
        toast("Erreur, réessaie");
        return;
      }
      const next = currentRows.map((r) => (r.id === editId ? ({ ...r, ...payload } as Row) : r));
      setRows(next);
      setCache("contacts", next);
      toast("Contact modifié ✓");
    } else {
      const created = await dbInsert("contacts", { ...payload, tone: "indigo", sort_order: nextOrder(currentRows) });
      if (!created) {
        toast("Erreur, réessaie");
        return;
      }
      const next = [created as unknown as Row, ...currentRows];
      setRows(next);
      setCache("contacts", next);
      toast("Contact ajouté ✓");
    }
    setFormOpen(false);
    resetForm();
  };

  // Export : télécharge un vrai fichier .csv (respecte le filtre/recherche courants).
  const exportCsv = () => {
    // Exporte exactement les lignes filtrées (jamais tout l'annuaire par défaut).
    const toExport = filtered;
    if (toExport.length === 0) {
      toast("Aucun contact à exporter");
      return;
    }
    const csv = buildCsv(toExport);
    telechargerFichier(new File([csv], `contacts-ttp-${new Date().toISOString().slice(0, 10)}.csv`, { type: "text/csv;charset=utf-8" }));
    toast(`${toExport.length} contact${toExport.length > 1 ? "s" : ""} exporté${toExport.length > 1 ? "s" : ""} ✓`);
  };

  // Import : lit un fichier .csv, crée réellement les contacts en base.
  const importCsv = async (file: File) => {
    setImporting(true);
    try {
      const octets = new Uint8Array(await file.arrayBuffer());
      const encodage = octets[0] === 0xff && octets[1] === 0xfe ? "utf-16le" : octets[0] === 0xfe && octets[1] === 0xff ? "utf-16be" : "utf-8";
      // CSV en UTF-16 (Excel « Texte Unicode », Numbers) lu avec le bon décodeur ; texteSur retire ensuite les caractères nuls et les moitiés d'emoji seules, que la base refuse.
      const text = texteSur(new TextDecoder(encodage).decode(octets));
      const parsed = csvToContacts(text).filter((c) => (c.brand ?? "").trim() || (c.person ?? "").trim() || (c.first_name ?? "").trim() || (c.last_name ?? "").trim());
      if (parsed.length === 0) {
        toast("Aucune ligne exploitable dans ce CSV");
        return;
      }
      // Pas de doublon : une adresse déjà dans le carnet (ou deux fois dans le fichier) est ignorée.
      const known = new Set(currentRows.map((r) => (r.email ?? "").trim().toLowerCase()).filter(Boolean));
      const fresh = parsed.filter((c) => {
        const e = (c.email ?? "").trim().toLowerCase();
        if (!e) return true;
        if (known.has(e)) return false;
        known.add(e);
        return true;
      });
      const skipped = parsed.length - fresh.length;
      if (fresh.length === 0) {
        toast(`Rien à importer : ${skipped > 1 ? `ces ${skipped} contacts sont` : "ce contact est"} déjà dans le carnet`);
        return;
      }
      let order = nextOrder(currentRows);
      const payload = fresh.map((c) => {
        const first = (c.first_name ?? "").trim();
        const last = (c.last_name ?? "").trim();
        const person = (c.person ?? "").trim() || [first, last].filter(Boolean).join(" ");
        return {
          brand: (c.brand ?? "").trim() || person || "—",
          person: person || "—",
          first_name: first || null,
          last_name: last || null,
          instagram: (c.instagram ?? "").trim() || null,
          city: (c.city ?? "").trim() || null,
          role: (c.role ?? "").trim(),
          tag: normaliserTag(c.tag), // liste fermée : « presse » → Média, inconnu → Autre
          email: (c.email ?? "").trim(),
          phone: (c.phone ?? "").trim(),
          tone: "indigo",
          sort_order: order++,
        };
      });
      // Tout le fichier en une requête, comme avant. Refusée à cause d'une ligne (valeur trop
      // longue…), elle est refaite ligne par ligne : seules les lignes fautives manquent, et
      // on dit lesquelles (_shared/ecritureLot.ts).
      const inserted: Row[] = [];
      const bilan = await ecrireParLots(payload, payload.length, async (lot) => {
        const r = await supabase.from("contacts").insert(lot).select("*");
        if (!r.error) inserted.push(...((r.data as Row[] | null) ?? []));
        return r;
      });
      if (!inserted.length) {
        toast("Échec de l'import, vérifie le fichier");
        return;
      }
      const merged = [...inserted, ...currentRows];
      setCache("contacts", merged);
      setRows(merged);
      const nRefus = bilan.refusees.length;
      const refus = nRefus ? ` · ${nRefus} refusé${nRefus > 1 ? "s" : ""} : ${bilan.refusees.slice(0, 3).map((c) => c.brand).join(", ")}${nRefus > 3 ? "…" : ""}` : "";
      toast(`${inserted.length} contact${inserted.length > 1 ? "s" : ""} importé${inserted.length > 1 ? "s" : ""} ✓${skipped ? ` · ${skipped} déjà dans le carnet` : ""}${refus}`);
    } catch {
      toast("Fichier illisible");
    } finally {
      setImporting(false);
      if (csvInputRef.current) csvInputRef.current.value = "";
    }
  };

  const hasCreatorContacts = comptes.parCreateur;

  // Choisir un contact : fiche de droite (grand écran) ou feuille (téléphone, tablette).
  const pick = (id: string) => {
    if (id !== selId) {
      setLogOpen(false);
      setTouchDel(null);
    }
    setSelId(id);
    if (!isDesktop || marque) setSheetOpen(true);
  };
  const closeSheet = () => {
    setSheetOpen(false);
    setLogOpen(false);
    setTouchDel(null);
  };
  // Modifier depuis la feuille : on la ferme pour laisser voir le formulaire.
  const editRow = (r: Row) => {
    setSheetOpen(false);
    startEdit(r);
  };
  const trashRow = async (row: Row) => {
    if (await dbTrash("contacts", row.id, row.brand, row.person)) {
      setRows(currentRows.filter((r) => r.id !== row.id));
      if (selId === row.id) closeSheet();
      toastTrashed("contacts", row.id, () => setRows((prev) => [row, ...(prev ?? []).filter((x) => x.id !== row.id)]));
    } else toast("Erreur, réessaie");
  };
  const copyCard = (r: Row) => {
    void navigator.clipboard?.writeText(contactCard(r)).then(
      () => toast("Fiche copiée ✓"),
      () => toast("Copie impossible"),
    );
  };
  const copyEmail = (r: Row) => {
    navigator.clipboard?.writeText(r.email);
    toast("Mail copié ✓");
  };
  /**
   * « Écrire » à un contact (ligne et fiche) : un mail, sinon WhatsApp. Seul le style dit
   * l'urgence : bouton plein quand le contact est à relancer (le mail part alors du modèle de relance).
   */
  const writeAction = (row: Row, due: boolean) =>
    row.email
      ? due
        ? { label: "Écrire", title: "Mail de relance pré-rempli (noté à l'envoi)", run: () => writeTo(row, true), urgent: true }
        : { label: "Écrire", title: "Écrire un mail à ce contact", run: () => openMail(row), urgent: false }
      : waLink(firstPhone(row.phone))
        ? { label: "Écrire", title: "Ouvre WhatsApp et note le contact", run: () => openWhatsApp(row), urgent: due }
        : null;
  // Menu ⋯ : toutes les actions d'un contact (ligne et fiche).
  /** Un rendez-vous avec ce contact : qui, comment le joindre et où on en est, déjà écrits. */
  const planifier = (row: Row) => {
    closeSheet();
    programmer({
      title: `Appel ${row.brand || row.person}`,
      type: "call",
      description: contexte(
        ["Avec", [row.person, row.role].filter(Boolean).join(", ")],
        ["Téléphone", row.phone],
        ["Mail", row.email],
        ["Dernier échange", row.last_contacted ? fmtDay(row.last_contacted) : null],
      ),
    });
  };
  const rowActions = (row: Row, fiche = false) => [
    ...(waLink(firstPhone(row.phone)) ? [{ key: "wa", label: "Ouvrir WhatsApp", icon: WhatsAppGlyph, onClick: () => openWhatsApp(row) }] : []),
    ...(telHref(row.phone) ? [{ key: "tel", label: "Appeler", icon: Phone, onClick: () => callRow(row) }] : []),
    ...(row.email
      ? [
          { key: "email", label: "Écrire", icon: Mail, onClick: () => openMail(row) },
          { key: "spark", label: "Ouvrir Spark", icon: Send, onClick: () => openSpark(row) },
          { key: "copy", label: "Copier le mail", icon: Copy, onClick: () => copyEmail(row) },
        ]
      : []),
    { key: "rdv", label: "Planifier", icon: TtpPlanning, onClick: () => planifier(row) },
    ...(fiche ? [{ key: "card", label: "Copier la fiche", icon: Files, onClick: () => copyCard(row) }] : []),
    { key: "edit", label: "Modifier", icon: Pencil, onClick: () => editRow(row) },
    {
      key: "delete",
      label: "Supprimer",
      icon: Trash2,
      danger: true,
      onClick: () => void trashRow(row),
    },
  ];

  /** Nom de la marque d'un contact, vide pour une personne sans entreprise. */
  const marqueDe = (r: Row) => {
    const b = clean(r.brand);
    return b && !NO_COMPANY.test(b) ? b : "";
  };
  const resumeMarque = (r: Row) => {
    const rec = brandRecord(r.brand, brandData ?? { collabs: [], invoices: null, gifting: [] });
    const n = rec.collabs.length;
    return [n ? `${n} collab${n > 1 ? "s" : ""}` : "Aucune collab", rec.revenue ? `${formatEuro(rec.revenue)} HT encaissés` : ""].filter(Boolean).join(" · ");
  };
  // Les personnes de la marque ouverte, celles à relancer d'abord signalées à la fiche.
  const gensDe = (nom: string) =>
    currentRows.filter((r) => sameBrand(r.brand, nom)).map((r) => {
      const due = !inDeal(r.brand) && relanceInfo(parseTouches(r.touches), r.last_contacted, relanceDays).due;
      return { id: r.id, nom: clean(r.person) || r.email || clean(r.brand), role: clean(r.role), email: (r.email ?? "").trim(), aRelancer: due, verbe: writeAction(r, false)?.label };
    });
  const ecrireA = (id: string, relance: boolean) => {
    const r = currentRows.find((x) => x.id === id);
    if (r) writeAction(r, relance)?.run();
  };

  const total = currentRows.length;
  const contactedCount = comptes.contactes;
  const relancerCount = comptes.relancer;
  const withEmail = comptes.avecMail;
  const neverCount = comptes.jamais;
  const neverCats = comptes.categoriesJamais.size;

  // ── Favoris ──
  // Chacun ses étoiles (la base pose l'auteur) ; la liste montre celles de toute l'équipe.
  const monFavori = (id: string) => (moi ? (favoris ?? []).find((f) => f.contact_id === id && f.user_id === moi) ?? null : null);
  const basculerFavori = async (row: Row) => {
    if (!moi) return toast("Connecte-toi avec un compte de l'agence");
    const mien = monFavori(row.id);
    if (mien) {
      if (!(await retirerFavori(row.id, moi))) return toast("Favori non retiré, réessaie");
      setFavoris((prev) => (prev ?? []).filter((f) => !(f.contact_id === row.id && f.user_id === moi)));
      return toast("Retiré de tes favoris");
    }
    const type = favParContact.get(row.id)?.type ?? typeParDefaut(row);
    const f = await poserFavori(row.id, moi, type);
    if (!f) return toast("Favori non enregistré, réessaie");
    setFavoris((prev) => [...(prev ?? []), f]);
    toast(`Ajouté à tes favoris · ${f.type}`);
  };
  const changerMonFavori = async (row: Row, patch: { type?: FavoriType; note?: string }) => {
    const mien = monFavori(row.id);
    if (!moi || !mien) return;
    const f = await poserFavori(row.id, moi, patch.type ?? (mien.type as FavoriType), patch.note ?? mien.note);
    if (!f) return toast("Favori non enregistré, réessaie");
    setFavoris((prev) => (prev ?? []).map((x) => (x.contact_id === row.id && x.user_id === moi ? f : x)));
  };
  const favCount = favParContact.size;
  const natif = estMiseEnPageIphone();
  const etoile = (row: Row, fav: FavoriDuContact | undefined, size: "sm" | "md") => {
    if (favoris === null) return null;
    const mine = !!fav?.moi;
    const label = mine ? "Retirer de mes favoris" : "Ajouter à mes favoris";
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void basculerFavori(row);
        }}
        aria-pressed={mine}
        aria-label={label}
        title={fav ? `Favori de ${listeNoms(fav.qui)} · ${label.toLowerCase()}` : label}
        className={cn(
          "relative grid shrink-0 place-items-center rounded-full transition-colors hover:bg-rowhover before:absolute before:-inset-1.5 before:content-['']",
          size === "sm" ? "h-8 w-8" : "h-9 w-9",
          mine ? "text-brand dark:text-foreground" : fav ? "text-muted-foreground" : "text-faint hover:text-foreground",
        )}
      >
        <Star className={size === "sm" ? "h-4 w-4" : "h-[18px] w-[18px]"} fill={fav ? "currentColor" : "none"} />
      </button>
    );
  };

  // ── Ligne de la liste ──
  // Largeur suivie par conteneur (@…) : la colonne principale rétrécit quand la fiche est ouverte à droite.
  const renderRow = (row: Row) => {
    const raw = relanceInfo(parseTouches(row.touches), row.last_contacted, relanceDays);
    const info = inDeal(row.brand) ? { ...raw, due: false } : raw;
    const on = showInspector && inspected?.id === row.id;
    const { title, sub } = contactTitle(row);
    const act = writeAction(row, info.due);
    const fav = favParContact.get(row.id);
    // Dernier échange : « 23 j », « 4 mois » ou « — » ; l'orange dit « à relancer ».
    const last =
      info.days == null ? (
        // En collab ou en négociation sans échange daté : on le dit (pas un « jamais contacté »).
        inDeal(row.brand) ? <span className="text-muted-foreground">En cours</span> : <span className="text-faint">{EMPTY}</span>
      ) : (
        <span className={cn("font-semibold tabular-nums", info.due ? TONE_TEXT.wait : "text-foreground")} title={info.due ? "À relancer" : undefined}>
          {info.days < 1 ? "aujourd'hui" : fmtAgoDays(info.days)}
        </span>
      );
    return (
      <li key={row.id}>
        <SwipeRow
          actions={[
            ...(natif && favoris !== null ? [{ key: "fav", label: fav?.moi ? "Retirer" : "Favori", icon: Star, tone: "gray" as const, onClick: () => void basculerFavori(row) }] : []),
            { key: "delete", label: "Supprimer", icon: Trash2, tone: "red", onClick: () => void trashRow(row) },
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
              "flex cursor-pointer items-center gap-3 rounded-[20px] px-2.5 py-2.5 iphone:px-3.5 iphone:py-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 sm:px-3",
              on ? "bg-primary/[0.06] ring-[1.5px] ring-inset ring-primary" : "hover:bg-rowhover",
            )}
          >
            {/* Tuile : logo de la marque (trouvé automatiquement), sinon initiales */}
            <MailAvatar
              name={row.person}
              email={row.email}
              brand={row.brand}
              brandDomain={brandDomainFrom(currentRows, row.brand)}
              className="h-10 w-10 rounded-[14px]"
              fallback={tileInitials(row)}
              fallbackClassName="bg-field text-[12px] font-semibold text-foreground"
            />

            {/* Marque + personne · rôle */}
            <div className="min-w-0 flex-1">
              {marqueDe(row) ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    ouvrirMarque(marqueDe(row));
                  }}
                  title={`Voir ${title}`}
                  className="block max-w-full truncate text-left text-[14px] font-semibold text-foreground underline-offset-4 hover:underline iphone:-my-2.5! iphone:min-h-0!"
                >
                  {title}
                </button>
              ) : (
                <div className="truncate text-[14px] font-semibold text-foreground" title={title}>{title}</div>
              )}
              {(sub || row.tag) && (
                <div className={cn("mt-0.5 truncate text-[12px] text-muted-foreground", !sub && "md:hidden")}>
                  <span className="md:hidden">{[sub?.split(" · ")[0], row.tag].filter(Boolean).join(" · ")}</span>
                  <span className="max-md:hidden">{sub}</span>
                </div>
              )}
              {fav && tagFilter === FAV_FILTER && (
                <div className="mt-0.5 truncate text-[12px] text-foreground" title={fav.remarques.map((n) => `${n.qui} : ${n.note}`).join("\n") || undefined}>
                  <span className="font-medium">{listeNoms(fav.qui)}</span>
                  {fav.remarques[0] && <span className="text-muted-foreground"> · {fav.remarques[0].note}</span>}
                </div>
              )}
              <BrandIgInline ig={row.ig} className="mt-0.5 block truncate text-[11px] text-faint" />
              {/* Colonne étroite : dernier échange et catégorie passent sous le nom. App iPhone : deux lignes, l'échange à droite. */}
              <div className="mt-1 flex iphone:hidden min-w-0 items-center gap-1.5 text-[12px] @2xl:hidden">
                <span className="min-w-0 truncate @lg:hidden">{last}</span>
                {row.tag && <span className="max-w-[45%] shrink-0 truncate rounded-full bg-field px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{row.tag}</span>}
                {origineLabel(row.origine) && (
                  <span className="max-w-[40%] shrink-0 truncate rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground @3xl:hidden" title={origineTitre(row.origine, row.origine_detail) ?? undefined}>
                    {origineLabel(row.origine)}
                  </span>
                )}
              </div>
            </div>

            {/* Attribution : contact ajouté par un créateur */}
            {row.creator && (
              <span
                className="hidden shrink-0 whitespace-nowrap rounded-full bg-signalsoft px-2.5 py-1 text-[11px] font-medium text-signaltext @3xl:inline"
                title={`Ajouté par ${titleCase(row.creator)}`}
              >
                ↳ {titleCase(row.creator)}
              </span>
            )}

            {/* Dernier échange */}
            <div className="hidden w-[68px] shrink-0 whitespace-nowrap text-right text-[12px] iphone:block iphone:w-auto iphone:text-[13px] iphone:[&_span]:font-normal @lg:block">{last}</div>

            {/* Catégorie */}
            {row.tag && (
              <span className="hidden max-w-[120px] shrink-0 truncate whitespace-nowrap rounded-full bg-field px-2.5 py-1 text-[11px] font-medium text-muted-foreground @2xl:inline">
                {row.tag}
              </span>
            )}

            {/* Origine de la fiche (FullEnrich, LinkedIn, recherche web…) */}
            {origineLabel(row.origine) && (
              <span
                className="hidden max-w-[130px] shrink-0 truncate whitespace-nowrap rounded-full border border-border px-2.5 py-1 text-[11px] font-medium text-muted-foreground @3xl:inline"
                title={origineTitre(row.origine, row.origine_detail) ?? undefined}
              >
                {origineLabel(row.origine)}
              </span>
            )}

            {/* Écrire (plein = à relancer) */}
            {act && (
              <button
                type="button"
                title={act.title}
                onClick={(e) => {
                  e.stopPropagation();
                  act.run();
                }}
                className={cn(
                  "hidden h-8 shrink-0 items-center rounded-full px-3.5 text-[12px] font-semibold transition-colors @lg:inline-flex",
                  act.urgent ? "bg-primary text-primary-foreground hover:opacity-90" : "bg-field text-foreground hover:bg-rowhover",
                )}
              >
                {act.label}
              </button>
            )}

            {/* Favori : étoile pleine bordeaux = le mien, grise = celui d'un autre */}
            {natif ? fav && <Star aria-label="Favori" className={cn("h-4 w-4 shrink-0", fav.moi ? "text-brand dark:text-foreground" : "text-muted-foreground")} fill="currentColor" /> : etoile(row, fav, "sm")}

            {/* Toutes les actions (le clic ne sélectionne pas la ligne) */}
            {/* App iPhone : le menu s'ouvre d'un appui long (SwipeRow), la flèche dit que la fiche s'ouvre. */}
            <span className={cn("-mr-1 shrink-0", natif && "sr-only")} onClick={(e) => e.stopPropagation()}>
              <ActionMenu items={rowActions(row)} />
            </span>
            {natif && <ChevronRight aria-hidden className="h-[18px] w-[18px] shrink-0 text-faint" strokeWidth={2} />}
          </div>
        </SwipeRow>
      </li>
    );
  };

  // ── Fiche du contact (colonne de droite ou feuille) ──
  const renderInspector = (row: Row, inSheet: boolean) => {
    const list = sortTouches(parseTouches(row.touches));
    const raw = relanceInfo(list, row.last_contacted, relanceDays);
    const info = inDeal(row.brand) ? { ...raw, due: false } : raw;
    const kindNext = nextKind(list, row.last_contacted);
    const last = lastTouch(list);
    const { title, sub } = contactTitle(row);
    const wa = waLink(firstPhone(row.phone));
    const CANAL_BTNS: { canal: TouchCanal; icon: LucideIcon }[] = [
      { canal: "whatsapp", icon: WhatsAppGlyph },
      { canal: "instagram", icon: InstagramGlyph },
      { canal: "tel", icon: Phone },
      { canal: "linkedin", icon: BriefcaseBusiness },
    ];
    const infoRow = "flex min-h-11 items-center justify-between gap-3 px-3.5 py-2";
    const chip = "flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors";
    // Action principale : « Écrire » (mail, sinon WhatsApp), pleine seulement si le contact est à relancer.
    const write = writeAction(row, info.due);
    const primary = write
      ? { label: write.label, title: write.title, icon: row.email ? Mail : MessageCircle, run: write.run, urgent: write.urgent }
      : { label: "Ajouter le mail", title: "Compléter la fiche", icon: Pencil, run: () => editRow(row), urgent: true };
    // FullEnrich : email pro introuvable sur la fiche → on le cherche (1 crédit s'il est trouvé).
    const parts = (row.person && row.person !== "—" ? row.person : "").trim().split(/\s+/);
    const feFirst = row.first_name || parts[0] || "";
    const feLast = row.last_name || parts.slice(1).join(" ");
    const canFind = !row.email && !!feFirst && !!feLast && !!row.brand && row.brand !== "—";
    const findEmail = async () => {
      setFindingEmail(row.id);
      try {
        const r = await feEnrich({ first: feFirst, last: feLast, company: row.brand });
        if (!r.email) return toast(`Mail de ${feFirst} introuvable chez ${row.brand}`);
        if (!(await dbUpdate("contacts", row.id, { email: r.email }))) return toast("Mail trouvé mais non enregistré, réessaie");
        setRows((prev) => (prev ? prev.map((x) => (x.id === row.id ? { ...x, email: r.email } : x)) : prev));
        toast(`Mail trouvé ✓ ${r.email}`);
      } catch (e) {
        toast((e as Error).message);
      } finally {
        setFindingEmail(null);
      }
    };
    const noter = logOpen && (
        <div className="flex flex-col gap-2 rounded-[20px] bg-panel p-3">
          <span className="text-[12px] font-medium text-muted-foreground">
            Noter {kindNext === "contact" ? "le premier contact" : "une relance"} à aujourd'hui
          </span>
          <div className="flex flex-wrap gap-1.5">
            {row.email && (
              <button
                type="button"
                onClick={() => {
                  setLogOpen(false);
                  openSpark(row);
                }}
                title={`Ouvre un mail pré-rempli (${kindNext === "contact" ? "premier contact" : "relance"}) dans Spark et le note`}
                className={cn(chip, "bg-primary text-primary-foreground hover:opacity-90")}
              >
                <Mail className="h-3.5 w-3.5" /> Spark
              </button>
            )}
            {CANAL_BTNS.map(({ canal, icon: CI }) => (
              <button
                key={canal}
                type="button"
                onClick={() => {
                  setLogOpen(false);
                  if (canal === "whatsapp" && wa) openWhatsApp(row);
                  else logTouch(row, canal);
                }}
                title={`Noter : ${kindNext === "contact" ? "premier contact" : "relance"} via ${CANAL_LABELS[canal]}`}
                className={cn(chip, "bg-surface text-foreground hover:bg-rowhover")}
              >
                <CI className="h-3.5 w-3.5" /> {CANAL_LABELS[canal]}
              </button>
            ))}
            {list.length > 0 && last?.kind !== "reponse" && (
              <button
                type="button"
                onClick={() => {
                  setLogOpen(false);
                  logTouch(row, last?.canal ?? "autre", "reponse");
                }}
                className={cn(chip, "font-semibold", TONE_SOFT.ok)}
              >
                <Check className="h-3.5 w-3.5" /> Réponse reçue
              </button>
            )}
          </div>
          <p className="text-[11px] leading-snug text-faint">Spark ouvre un mail pré-rempli, WhatsApp la conversation.</p>
        </div>
    );
    // Téléphone : les gestes sous le nom, comme dans Contacts d'Apple, et un seul défilement.
    const fiche = inSheet && iosPhone;
    const gestes = [
      ...(row.email ? [{ label: "Écrire", icon: Mail, run: () => openMail(row) }] : []),
      ...(telHref(row.phone) ? [{ label: "Appeler", icon: Phone, run: () => callRow(row) }] : []),
      ...(waLink(firstPhone(row.phone)) ? [{ label: "WhatsApp", icon: WhatsAppGlyph, run: () => openWhatsApp(row) }] : []),
      ...(!row.email ? [{ label: "Ajouter le mail", icon: Pencil, run: () => editRow(row) }] : []),
      ...(canFind ? [{ label: findingEmail === row.id ? "Recherche…" : "Trouver le mail", icon: Search, run: () => void (findingEmail === row.id || findEmail()) }] : []),
      { label: "Planifier", icon: TtpPlanning, run: () => planifier(row) },
      { label: "Noter", icon: PencilLine, run: () => setLogOpen((v) => !v), on: logOpen },
    ].slice(0, 5);
    const echanges = fiche && ficheTout !== row.id ? list.slice(0, 3) : list;
    const mails = history ? mergeMailHistory(history as BrandMail[], activity) : [];
    const mailsVus = fiche && ficheTout !== row.id ? mails.slice(0, 3) : mails;
    return (
      <>
        <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overflow-x-hidden overscroll-contain px-1 [&>*]:shrink-0">
          {/* En-tête : tuile, marque, personne · rôle, menu ⋯ */}
          <div className="flex items-start gap-3">
            <MailAvatar
              name={row.person}
              email={row.email}
              brand={row.brand}
              brandDomain={brandDomainFrom(currentRows, row.brand)}
              className="h-14 w-14 rounded-[20px]"
              fallback={tileInitials(row)}
              fallbackClassName="bg-field text-[18px] font-semibold text-foreground"
            />
            <div className="min-w-0 flex-1 pt-0.5">
              <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-foreground [overflow-wrap:anywhere]">{title}</h2>
              {sub && <p className="mt-0.5 line-clamp-2 text-[13px] text-muted-foreground">{sub}</p>}
              <BrandIgInline ig={row.ig} className="mt-0.5 block truncate text-[12px] text-faint" />
            </div>
            <div className="-mr-1.5 -mt-1 flex shrink-0 items-center">
              {etoile(row, favParContact.get(row.id), "md")}
              <ActionMenu items={rowActions(row, fiche)} />
              {inSheet && (
                <button
                  type="button"
                  onClick={closeSheet}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
                  aria-label="Fermer"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>

          {fiche && (
            <div className="flex flex-col gap-2">
              <div className="grid auto-cols-fr grid-flow-col gap-2">
                {gestes.map((g, i) => (
                  <button
                    key={g.label}
                    type="button"
                    onClick={g.run}
                    aria-pressed={"on" in g ? g.on : undefined}
                    className={carreAction("on" in g && g.on ? "actif" : i === 0 ? "principale" : "verre")}
                  >
                    <g.icon className="h-[22px] w-[22px] shrink-0" />
                    <span className="max-w-full truncate">{g.label}</span>
                  </button>
                ))}
              </div>
              {noter}
            </div>
          )}

          {favParContact.has(row.id) && (
            <FavoriBloc
              key={`${row.id}-${monFavori(row.id)?.note ?? ""}`}
              fav={favParContact.get(row.id)!}
              mien={monFavori(row.id)}
              onType={(t) => void changerMonFavori(row, { type: t })}
              onNote={(n) => void changerMonFavori(row, { note: n })}
            />
          )}

          {marqueDe(row) && <QuiEstCe marque={marqueDe(row)} fond="bg-panel" />}

          {/* Toute l'histoire de la marque : collabs, devis, contrats, factures et mails sur une page */}
          {marqueDe(row) && (
            <button
              type="button"
              onClick={() => ouvrirMarque(marqueDe(row))}
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[20px] bg-panel px-3.5 py-2 text-left transition-colors hover:bg-rowhover"
            >
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-semibold text-foreground">Voir {marqueDe(row)}</span>
                {brandData && <span className="block truncate text-[12px] text-muted-foreground">{resumeMarque(row)}</span>}
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-faint" />
            </button>
          )}

          {/* L'essentiel */}
          <div className="divide-y divide-border rounded-[20px] bg-panel text-[13px]">
            <div className={infoRow}>
              <span className="shrink-0 text-muted-foreground"><TitreChamp lecture>Mail</TitreChamp></span>
              {row.email ? (
                <span className="flex min-w-0 items-center gap-1">
                  <span className="truncate font-medium text-foreground" title={row.email}>{row.email}</span>
                  <button
                    type="button"
                    onClick={() => copyEmail(row)}
                    aria-label="Copier le mail"
                    title="Copier le mail"
                    className="-mr-1.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </span>
              ) : (
                <span className="text-faint">{EMPTY}</span>
              )}
            </div>
            <div className={infoRow}>
              <span className="shrink-0 text-muted-foreground"><TitreChamp lecture>Catégorie</TitreChamp></span>
              <span className="truncate font-medium text-foreground">{row.tag || EMPTY}</span>
            </div>
            {origineLabel(row.origine) && (
              <div className={infoRow}>
                <span className="shrink-0 text-muted-foreground"><TitreChamp lecture>Origine</TitreChamp></span>
                <span className="truncate font-medium text-foreground" title={origineTitre(row.origine, row.origine_detail) ?? undefined}>
                  {origineTitre(row.origine, row.origine_detail)}
                </span>
              </div>
            )}
            <div className={infoRow}>
              <span className="shrink-0 text-muted-foreground"><TitreChamp lecture>Dernier échange</TitreChamp></span>
              <span className={cn("truncate font-medium tabular-nums", info.days == null ? "text-faint" : info.due ? TONE_TEXT.wait : "text-foreground")}>
                {info.days == null ? EMPTY : info.days < 1 ? "aujourd'hui" : fmtAgoDays(info.days)}
              </span>
            </div>
            {row.creator && (
              <div className={infoRow}>
                <span className="shrink-0 text-muted-foreground"><TitreChamp lecture>Ajouté par</TitreChamp></span>
                <span className="truncate font-medium text-signaltext">{titleCase(row.creator)}</span>
              </div>
            )}
          </div>

          {/* Séquence de prospection (Alfred / Gianni) et adresse en erreur */}
          <SequenceBlock sequence={row.sequence} emailCheck={row.email_check} />

          {/* Prochaine relance : avancement du cycle de recontact */}
          <section>
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                Prochaine relance
                <HelpTip title="Prochaine relance">
                  <p>Le contact passe dans « À relancer » après {relanceDays} jours sans échange (réglable dans Paramètres).</p>
                  <p>La barre se remplit depuis le dernier échange. Avant {Math.min(RECENT_DAYS, relanceDays)} jours, évite de relancer trop vite.</p>
                </HelpTip>
              </h3>
              <span className={cn("text-right text-[13px] font-semibold", info.due ? TONE_TEXT.wait : info.daysLeft == null ? "text-faint" : "text-foreground")}>
                {info.daysLeft == null ? EMPTY : info.due ? "À relancer" : relanceCountdown(info.daysLeft)}
              </span>
            </div>
            <div
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-field"
              role="progressbar"
              aria-label="Cycle de relance"
              aria-valuemin={0}
              aria-valuemax={relanceDays}
              aria-valuenow={Math.min(relanceDays, info.days ?? 0)}
            >
              <div
                className={cn("h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none", info.due ? TONE_DOT.wait : "bg-[var(--progres)]")}
                style={{ width: `${Math.round(info.progress * 100)}%` }}
              />
            </div>
          </section>

          {/* Échanges : journal multi-canal, du plus récent au plus ancien */}
          <section>
            <h3 className="mb-2.5 text-[13px] font-semibold text-foreground">Échanges</h3>
            {list.length === 0 ? (
              <p className="text-[12px] text-muted-foreground">Aucun échange noté pour l'instant.</p>
            ) : (
              <ol className="flex flex-col">
                {echanges.map((t, i) => (
                  <li key={t.id} className="relative flex items-start gap-3 pb-3 last:pb-0">
                    {i < echanges.length - 1 && <span aria-hidden className="absolute bottom-0 left-[4px] top-4 w-px bg-border" />}
                    <span aria-hidden className={cn("relative mt-[5px] h-[9px] w-[9px] shrink-0 rounded-full", TONE_DOT[KIND_TONE[t.kind]])} />
                    <div className="min-w-0 flex-1 text-[13px] leading-snug">
                      <span className="font-medium text-foreground">{KIND_LABELS[t.kind]}</span>
                      <span className="text-muted-foreground"> · {CANAL_LABELS[t.canal]}</span>
                      {t.note && <div className="text-[12px] text-muted-foreground [overflow-wrap:anywhere]">{t.note}</div>}
                    </div>
                    <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{fmtMailDate(t.date)}</span>
                    {touchDel === t.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          setTouchDel(null);
                          void saveTouches(row, { remove: t.id });
                        }}
                        className="shrink-0 rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-semibold text-dangertext"
                      >
                        Supprimer ?
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setTouchDel(t.id)}
                        className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-faint transition-colors hover:text-dangertext iphone:-my-1.5 iphone:h-8 iphone:w-8"
                        aria-label="Supprimer cet échange"
                        title="Supprimer cet échange"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>

          {/* Media kits et pages de vente envoyés : ouverts ou non */}
          <LiensDuContact email={row.email} />

          {/* Les appels de Marc avec ce contact ou sa marque : Marc et Gianni seulement */}
          <AppelsFiche marque={{ nom: row.brand, contacts: [row.id] }} />

          {/* Historique Gmail */}
          {row.email && (
            <section>
              <h3 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-foreground">Historique des mails</h3>
              {historyBusy ? (
                <p className="text-[12px] text-muted-foreground">Chargement des mails…</p>
              ) : !history ? null : mails.length === 0 ? (
                <p className="text-[12px] text-muted-foreground">Aucun échange trouvé.</p>
              ) : (
                <div className={cn("pile-groupee flex flex-col gap-1.5", !fiche && "max-h-52 overflow-y-auto pr-1")}>
                  {mailsVus.map((m) => (
                    <div key={m.id} className="rounded-[16px] bg-panel px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className={cn("inline-flex items-center gap-1 text-[11px] font-semibold", m.direction === "in" ? "text-signaltext" : "text-primary")}>
                          {m.direction === "in" ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                          {m.direction === "in" ? "Reçu" : "Envoyé"}
                        </span>
                        <span className="shrink-0 text-[11px] text-faint">{fmtMailDate(m.date)}</span>
                      </div>
                      <div className="mt-0.5 truncate text-[12px] font-medium text-foreground">{m.subject || "(sans objet)"}</div>
                      <div className="truncate text-[11px] text-faint">{m.snippet}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {fiche && ficheTout !== row.id && (list.length > 3 || mails.length > 3) && (
            <button type="button" onClick={() => setFicheTout(row.id)} className="-mt-3 flex h-10 items-center self-start text-[14px] font-medium text-primary">
              Tout voir
            </button>
          )}

          {/* Instagram de la marque */}
          {row.instagram?.trim() && !row.creator && (
            <BrandIgPanel
              contactId={row.id}
              ig={row.ig}
              onChange={(ig) => setRows((prev) => (prev ? prev.map((r) => (r.id === row.id ? { ...r, ig } : r)) : prev))}
            />
          )}

          {/* Coordonnées (copiables) */}
          <section>
            <h3 className="mb-2 text-[13px] font-semibold text-foreground">Coordonnées</h3>
            <div className="pile-groupee flex flex-col gap-1.5">
              <CopyField label="Marque / Entreprise" value={row.brand} />
              {row.first_name || row.last_name ? (
                <>
                  {row.first_name && <CopyField label="Prénom" value={row.first_name} />}
                  {row.last_name && <CopyField label="Nom de famille" value={row.last_name} />}
                </>
              ) : (
                <CopyField label="Personne" value={row.person} />
              )}
              <CopyField label="Rôle" value={row.role} />
              <CopyField label="Mail" value={row.email} />
              <TelField
                value={row.phone}
                onCall={() => callRow(row)}
                onWhatsApp={() => openWhatsApp(row)}
                className="flex items-center justify-between gap-3 rounded-[16px] bg-panel px-3 py-2"
                valueClassName="text-[13px]"
              />
              {row.instagram && <CopyField label="Instagram" value={row.instagram} href={instagramUrl(row.instagram)} />}
              {row.linkedin && (
                <a href={row.linkedin} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 rounded-[20px] bg-field px-3.5 py-3 text-[14px] font-medium text-foreground transition-colors hover:bg-rowhover">
                  <PlatformIcon platform="linkedin" className="h-4 w-4 text-[#0a66c2]" />
                  <span className="min-w-0 flex-1 truncate">Profil LinkedIn</span>
                  <span className="text-[12px] text-muted-foreground">Ouvrir</span>
                </a>
              )}
              {row.city && <CopyField label="Ville" value={row.city} />}
            </div>
          </section>
        </div>

        {/* Actions, collées en bas de la fiche (ordinateur) */}
        {!fiche && (
        <div className="mt-4 flex shrink-0 flex-col gap-2 border-t border-border pt-4">
          {noter}
          <button
            type="button"
            onClick={primary.run}
            title={primary.title}
            className={cn(
              "flex h-11 w-full items-center justify-center gap-2 rounded-full px-4 text-[14px] font-semibold transition-colors",
              primary.urgent ? "bg-primary text-primary-foreground hover:opacity-90" : "bg-field text-foreground hover:bg-rowhover",
            )}
          >
            <primary.icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{primary.label}</span>
          </button>
          {canFind && (
            <button
              type="button"
              onClick={() => void findEmail()}
              disabled={findingEmail === row.id}
              title="Cherche son mail pro avec FullEnrich (1 crédit s'il est trouvé)"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-field px-4 text-[14px] font-semibold text-foreground transition-colors hover:bg-rowhover disabled:opacity-60"
            >
              {findingEmail === row.id ? <Spin size={15} /> : <Search className="h-4 w-4 shrink-0" />}
              {findingEmail === row.id ? "Recherche du mail…" : "Trouver son mail"}
            </button>
          )}
          {/* Copie nom, rôle, marque, email et téléphone d'un coup. */}
          <button
            type="button"
            onClick={() => copyCard(row)}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-field px-4 text-[14px] font-semibold text-foreground transition-colors hover:bg-rowhover"
            title="Copie le nom, le rôle, la marque, le mail et le téléphone"
          >
            <Copy className="h-4 w-4 shrink-0" /> Copier la fiche
          </button>
          <button
            type="button"
            onClick={() => setLogOpen((v) => !v)}
            aria-expanded={logOpen}
            className={cn(
              "flex h-11 w-full items-center justify-center gap-2 rounded-full px-4 text-[14px] font-semibold transition-colors",
              logOpen ? "bg-primary text-primary-foreground" : "bg-field text-foreground hover:bg-rowhover",
            )}
          >
            <PencilLine className="h-4 w-4 shrink-0" /> Noter l'échange
          </button>
        </div>
        )}
      </>
    );
  };

  const kpiCell = "flex min-w-0 flex-col gap-1.5 p-2";
  const kpiLabel = "text-[12.5px] text-muted-foreground";
  const kpiValue = "text-[30px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-foreground sm:text-[38px]";
  const contactedPct = total ? Math.round((contactedCount / total) * 100) : 0;

  return (
    <>
      {marque ? (
        <FicheMarque
          key={marque}
          brand={marque}
          data={brandData}
          contacts={gensDe(marque)}
          prospects={prospects}
          onRetour={() => {
            setMarque(null);
            closeSheet();
          }}
          onContact={pick}
          onEcrire={ecrireA}
        />
      ) : (
      <>
      <PageHeaderRow>
        {/* Le total est dans « Répertoire » : ici, seulement le nombre affiché quand un filtre est actif. */}
        <div className="text-sm text-muted-foreground">
          {(tagFilter !== ALL_TAGS || contactFilter !== "all" || cityFilter || origineFilter || query.trim() || pageQ.trim()) && (
            <>
              {filtered.length} affiché{filtered.length > 1 ? "s" : ""}
              <span className="text-faint"> / {currentRows.length}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) importCsv(f);
            }}
          />
          {/* Téléphone : « Écrire » et Importer / Exporter passent dans le « ⋯ » de la barre de titre. */}
          <PhoneMenu
            items={[
              { key: "find", label: "Trouver des contacts", icon: UserPlus, onClick: () => setFindOpen(true) },
              { key: "write", label: "Écrire", icon: Mail, onClick: () => openMail() },
              { key: "import", label: importing ? "Import…" : "Importer un CSV", icon: Upload, onClick: () => { if (!importing) csvInputRef.current?.click(); } },
              { key: "export", label: "Exporter en CSV", icon: Download, onClick: exportCsv },
            ]}
          />
          <button
            type="button"
            onClick={() => setFindOpen(true)}
            className="ios-phone-hide flex h-10 items-center gap-1.5 rounded-full bg-surface px-4 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover"
            title="Les bonnes personnes d'une marque, avec leur mail pro (FullEnrich)"
          >
            <UserPlus className="h-4 w-4" />
            <span>Trouver des contacts</span>
          </button>
          <button
            type="button"
            onClick={() => openMail()}
            className="ios-phone-hide flex h-10 items-center gap-1.5 rounded-full bg-surface px-4 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover"
            title="Écrire un mail (choisir les destinataires)"
          >
            <Mail className="h-4 w-4" />
            <span>Écrire</span>
          </button>
          {/* Importer / Exporter (CSV) */}
          <span className="ios-phone-hide">
          <ActionMenu
            buttonClassName="h-10 w-10 bg-surface text-foreground hover:bg-rowhover"
            items={[
              {
                key: "import",
                label: importing ? "Import…" : "Importer un CSV",
                icon: Upload,
                onClick: () => {
                  if (!importing) csvInputRef.current?.click();
                },
              },
              { key: "export", label: "Exporter en CSV", icon: Download, onClick: exportCsv },
            ]}
          />
          </span>
          {iosPhone ? (
            <AddButton label="Contact" onClick={openAdd} />
          ) : (
            <button
              type="button"
              onClick={openAdd}
              aria-label="Ajouter un contact"
              title="Ajouter un contact"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90"
            >
              <Plus className="h-5 w-5" />
            </button>
          )}
        </div>
      </PageHeaderRow>

      <div className={cn(showInspector && "grid grid-cols-[minmax(0,1fr)_320px] items-start gap-5")}>
        {/* Colonne principale */}
        <div className="@container min-w-0">
          {/* Synthèse : quatre cases dans un seul panneau (téléphone : bande compacte qui défile) */}
          {total > 0 && iosPhone && (relancerCount > 0 || neverCount > 0 || contactFilter !== "all") && (
            <PhoneStrip
              className="mb-3"
              items={[
                { label: `À relancer, ${relanceDays} j+`, value: String(relancerCount), tone: TONE_TEXT.wait, active: contactFilter === "relancer", onClick: () => setContactFilter(contactFilter === "relancer" ? "all" : "relancer") },
                { label: "Jamais contactés", value: String(neverCount) },
              ]}
            />
          )}
          {total > 0 && !iosPhone && (
            <div className="tuiles mb-5 grid grid-cols-2 gap-x-4 gap-y-4 rounded-[24px] bg-surface p-4 sm:p-5 @2xl:grid-cols-4">
              <div className={kpiCell}>
                <span className={kpiLabel}>Répertoire</span>
                <span className={kpiValue}>{total}</span>
                <span className="text-[12px] text-muted-foreground">{withEmail} avec mail</span>
              </div>
              <div className={kpiCell}>
                <span className={kpiLabel}>Déjà contactés</span>
                <span className={kpiValue}>{contactedCount}</span>
                <div
                  className="mt-1 h-1 overflow-hidden rounded-full bg-field"
                  role="progressbar"
                  aria-label="Part du répertoire déjà contactée"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={contactedPct}
                >
                  <div className="h-full rounded-full bg-foreground transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${contactedPct}%` }} />
                </div>
                <span className="text-[12px] text-muted-foreground">{contactedPct} % du répertoire</span>
              </div>
              {/* Même case que les autres (pas d'aplat) : le chiffre en couleur et le lien
                  « Afficher » suffisent à la faire ressortir. */}
              <div className={kpiCell}>
                <span className={kpiLabel}>À relancer, {relanceDays} j et plus</span>
                <span className={cn(kpiValue, relancerCount > 0 && TONE_TEXT.wait)}>{relancerCount}</span>
                <button
                  type="button"
                  onClick={() => setContactFilter(contactFilter === "relancer" ? "all" : "relancer")}
                  aria-pressed={contactFilter === "relancer"}
                  className={cn("self-start text-[12px] font-semibold underline-offset-2 hover:underline", relancerCount > 0 ? TONE_TEXT.wait : "text-muted-foreground")}
                >
                  {contactFilter === "relancer" ? "Tout afficher" : "Afficher"}
                </button>
              </div>
              <div className={kpiCell}>
                <span className={kpiLabel}>Jamais contactés</span>
                <span className={kpiValue}>{neverCount}</span>
                <span className="text-[12px] text-muted-foreground">
                  {neverCats > 0 ? `dans ${neverCats} catégorie${neverCats > 1 ? "s" : ""}` : `${tagList.length} catégorie${tagList.length > 1 ? "s" : ""}`}
                </span>
              </div>
            </div>
          )}

          {/* Mode iPhone : les trois filtres dans une feuille « Filtres » */}
          {iosPhone ? (
            <div className="mb-4 flex items-center gap-2">
            <PillSearch className="sm:max-w-none" value={pageQ} onChange={setPageQ} placeholder="Rechercher" />
            {favoris !== null && (
              <button
                type="button"
                aria-pressed={tagFilter === FAV_FILTER}
                aria-label="Favoris"
                onClick={() => setTagFilter(tagFilter === FAV_FILTER ? ALL_TAGS : FAV_FILTER)}
                className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors", tagFilter === FAV_FILTER ? "bg-primary text-primary-foreground" : "bg-surface text-foreground active:opacity-60")}
              >
                <Star className="h-5 w-5" fill={tagFilter === FAV_FILTER ? "currentColor" : "none"} />
              </button>
            )}
            <FilterPanel
              activeCount={(contactFilter !== "all" ? 1 : 0) + (tagFilter !== ALL_TAGS ? 1 : 0) + (cityFilter ? 1 : 0) + (origineFilter ? 1 : 0)}
              onClear={() => {
                setContactFilter("all");
                setTagFilter(ALL_TAGS);
                setCityFilter("");
                setOrigineFilter("");
              }}
              groups={[
                {
                  id: "suivi",
                  label: "Suivi",
                  value: contactFilter,
                  onChange: (v) => setContactFilter(v as ContactFilter),
                  options: [
                    { value: "all", label: "Tous" },
                    { value: "relancer", label: "À relancer", count: relancerCount },
                    { value: "never", label: "Jamais contactés" },
                    { value: "contacted", label: "Déjà contactés" },
                  ],
                },
                {
                  id: "tag",
                  label: "Catégorie",
                  value: tagFilter,
                  onChange: setTagFilter,
                  options: [
                    { value: ALL_TAGS, label: "Tous" },
                    ...(favoris !== null ? [{ value: FAV_FILTER, label: favCount ? `Favoris · ${favCount}` : "Favoris" }] : []),
                    ...tagList.map((t) => ({ value: t, label: t })),
                    ...(hasCreatorContacts ? [{ value: CREATOR_FILTER, label: "Ajoutés par les créateurs" }] : []),
                  ],
                },
              ]}
              extra={cityList.length > 0 || origineOptions.length > 1 ? (
                <>
                  {cityList.length > 0 && (
                    <Field label="Ville" forme="ligne">
                      <Picker ariaLabel="Filtrer par ville" className="w-full" value={cityFilter} onChange={setCityFilter}
                        options={[{ value: "", label: "Toutes" }, ...cityList.map((c) => ({ value: c, label: c }))]} />
                    </Field>
                  )}
                  {origineOptions.length > 1 && (
                    <Field label="Origine" forme="ligne">
                      <Picker ariaLabel="Filtrer par origine" className="w-full" value={origineFilter} onChange={setOrigineFilter} options={origineOptions} />
                    </Field>
                  )}
                </>
              ) : undefined}
            />
            </div>
          ) : (
            /* Catégorie (segments) + suivi de contact + ville */
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <PillSearch value={pageQ} onChange={setPageQ} placeholder="Rechercher un contact, un mail…" />
              <Tabs
                className="min-w-0 max-w-full"
                label="Filtrer par catégorie"
                items={[
                  { value: ALL_TAGS, label: "Tous" },
                  ...(favoris !== null ? [{ value: FAV_FILTER, label: favCount ? `Favoris · ${favCount}` : "Favoris" }] : []),
                  ...(hasCreatorContacts ? [{ value: CREATOR_FILTER, label: "Ajoutés par les créateurs" }] : []),
                ]}
                // Une catégorie choisie dans le menu n'allume aucun segment.
                value={tagList.includes(tagFilter) ? "" : tagFilter}
                onValueChange={setTagFilter}
              />
              {/* Les catégories (Marque, Agence, Média…) : un menu, au lieu de dix segments qui débordaient. */}
              {tagList.length > 0 && (
                <PillMenu
                  ariaLabel="Filtrer par catégorie"
                  label={tagList.includes(tagFilter) ? tagFilter : "Toutes les catégories"}
                  value={tagList.includes(tagFilter) ? tagFilter : ALL_TAGS}
                  active={tagList.includes(tagFilter)}
                  onChange={setTagFilter}
                  options={[{ value: ALL_TAGS, label: "Toutes les catégories" }, ...tagList.map((t) => ({ value: t, label: t }))]}
                />
              )}
              <PillMenu
                ariaLabel="Filtrer par suivi de contact"
                label={`Contact : ${CONTACT_FILTER_LABELS[contactFilter]}`}
                value={contactFilter}
                active={contactFilter !== "all"}
                onChange={(v) => setContactFilter(v as ContactFilter)}
                options={[
                  { value: "all", label: "Tous" },
                  { value: "contacted", label: "Déjà contactés" },
                  { value: "never", label: "Jamais contactés" },
                  { value: "relancer", label: "À relancer" },
                ]}
              />
              {cityList.length > 0 && (
                <PillMenu
                  ariaLabel="Filtrer par ville"
                  icon={<MapPin className="h-3.5 w-3.5 shrink-0 opacity-70" />}
                  label={cityFilter || "Toutes les villes"}
                  value={cityFilter}
                  active={!!cityFilter}
                  onChange={setCityFilter}
                  options={[{ value: "", label: "Toutes les villes" }, ...cityList.map((c) => ({ value: c, label: c }))]}
                />
              )}
              {origineOptions.length > 1 && (
                <PillMenu
                  ariaLabel="Filtrer par origine"
                  label={origineFilter ? `Origine : ${origineLabel(origineFilter)}` : "Toutes les origines"}
                  value={origineFilter}
                  active={!!origineFilter}
                  onChange={setOrigineFilter}
                  options={origineOptions}
                />
              )}
            </div>
          )}

          <InlineForm
            open={formOpen}
            title={editId ? "Modifier le contact" : "Nouveau contact"}
            onClose={() => {
              setFormOpen(false);
              setEditId(null);
            }}
            onSubmit={submit}
            submitLabel={editId ? "Enregistrer" : "Ajouter"}
          >
            <Groupe>
            <TextField
              label="Entreprise"
              value={brand}
              onChange={setBrand}
              placeholder="Marque ou agence"
            />
            <TextField label="Prénom" value={firstName} onChange={setFirstName} className="sm:min-w-[130px]" />
            <TextField label="Nom de famille" value={lastName} onChange={setLastName} className="sm:min-w-[130px]" />
            <TextField label="Rôle" value={role} onChange={setRole} />
            </Groupe>
            <Groupe>
            <TextField label="Mail" value={email} onChange={setEmail} type="email" />
            <TextField label="Téléphone" value={phone} onChange={setPhone} type="tel" />
            <TextField label="Instagram" value={insta} onChange={(v) => setInsta(typeHandle(v))} placeholder="@lamarque" className="sm:min-w-[150px]" keyboard="handle" />
            </Groupe>
            <SelectField
              label="Catégorie"
              value={tag}
              onChange={setTag}
              options={(SYSTEM_TAGS as readonly string[]).includes(tag) ? [...TAG_OPTIONS, { value: tag, label: tag }] : TAG_OPTIONS}
            />
            <TextField label="Ville" value={city} onChange={setCity} placeholder="Paris" className="sm:min-w-[130px]" />
            {origineDispo && (
              <SelectField
                label="Origine"
                value={origine || "aucune"}
                onChange={(v) => setOrigine(v === "aucune" ? "" : v)}
                options={[{ value: "aucune", label: EMPTY }, ...ORIGINES.map((o) => ({ value: o.key, label: o.label }))]}
              />
            )}
            {origineDispo && origine && (
              <TextField label="Précision" value={origineDetail} onChange={setOrigineDetail} placeholder="Recommandé par…, liste…" className="sm:min-w-[180px]" />
            )}
            {tagOld && (
              <span className="basis-full text-[11px] text-muted-foreground">
                Ancienne catégorie « {tagOld} » : enregistrée en « {tag} ».
              </span>
            )}
          </InlineForm>

          {currentRows.length === 0 ? (
            <div className="rounded-[24px] bg-surface p-6 text-center text-sm text-muted-foreground">
              Aucun contact.
            </div>
          ) : tagFilter === FAV_FILTER && favCount === 0 ? (
            <div className="rounded-[24px] bg-surface p-6 text-center text-sm text-muted-foreground">
              Aucun favori. Touche l'étoile d'un contact pour l'ajouter.
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-[24px] bg-surface p-6 text-center text-sm text-muted-foreground">
              {query.trim() ? `Aucun résultat pour « ${query} »` : "Aucun contact pour ce filtre"}
            </div>
          ) : tagFilter === FAV_FILTER ? (
            <div className="flex flex-col gap-4">
              {grouperFavoris(filtered, favParContact).map((g) => (
                <section key={g.type} aria-label={g.type}>
                  <h3 className="mb-1.5 flex items-baseline gap-2 px-1 text-[13px] font-semibold text-foreground">
                    {g.type}
                    <span className="text-[12px] font-normal tabular-nums text-muted-foreground">{g.items.length}</span>
                  </h3>
                  <ul className="lignes flex flex-col gap-0.5 rounded-[24px] bg-surface p-1.5"><ListeLongue id={`contacts:favoris:${g.type}`} paquet="flex flex-col gap-0.5" lignes={g.items} rendre={(i) => renderRow(i.contact)} /></ul>
                </section>
              ))}
            </div>
          ) : (
            <ul className="lignes flex flex-col gap-0.5 rounded-[24px] bg-surface p-1.5"><ListeLongue id="contacts" paquet="flex flex-col gap-0.5" lignes={filtered} rendre={renderRow} /></ul>
          )}
        </div>

        {/* Fiche du contact sélectionné (grand écran) */}
        {showInspector && (
          <aside aria-label="Fiche du contact" className="sticky top-5 flex h-[calc(100dvh-4.5rem)] flex-col rounded-[24px] bg-surface p-5">
            {inspected ? (
              renderInspector(inspected, false)
            ) : (
              <p className="m-auto text-center text-[13px] text-muted-foreground">Aucun contact pour ce filtre.</p>
            )}
          </aside>
        )}
      </div>

      </>
      )}

      {/* Fiche en feuille : téléphone, tablette, et depuis la fiche marque */}
      {sheetRow && (
        <Overlay className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" label={sheetRow.brand} onClose={closeSheet}>
          <div
            role="dialog"
            aria-label={`Fiche ${sheetRow.brand}`}
            className="feuille-groupee flex max-h-[88vh] w-full max-w-md flex-col rounded-[24px] bg-surface p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {renderInspector(sheetRow, true)}
          </div>
        </Overlay>
      )}

      {/* Composeur d'email (envoi direct via Resend) */}
      {findOpen && (
        <FindContactsDialog
          knownEmails={new Set((rows ?? []).map((r) => (r.email ?? "").trim().toLowerCase()).filter(Boolean))}
          knownPeople={new Set((rows ?? []).filter((r) => r.person && r.person !== "—").map((r) => `${r.person.trim().toLowerCase()}|${(r.brand ?? "").trim().toLowerCase()}`))}
          initialCompany={findCompany}
          onClose={() => {
            setFindOpen(false);
            setFindCompany("");
          }}
          onAdded={() => setReloadTick((n) => n + 1)}
        />
      )}
      <NewMailDialog
        open={!!contactMail}
        floating
        expandKey={contactMail?.n}
        defaultBox="partnerships"
        prefill={contactMail}
        onClose={() => setContactMail(null)}
        onReopen={() => lastMail.current && setContactMail({ ...lastMail.current, n: Date.now() })}
        onSent={mailSent}
      />
      {mailOpen && (
        <Overlay className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 p-4" onClose={() => !sending && setMailOpen(false)}>
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="text-sm font-semibold">Envoyer un mail</div>
              <button
                type="button"
                onClick={() => setMailOpen(false)}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-faint hover:bg-rowhover hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-4">
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-muted-foreground"><TitreChamp>Destinataires</TitreChamp></div>
                <RecipientPicker value={mailRecipients} onChange={setMailRecipients} contacts={pickContacts} />
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-muted-foreground"><TitreChamp>Objet</TitreChamp></span>
                <input
                  value={mailSubject}
                  onChange={(e) => setMailSubject(e.target.value)}
                  placeholder="Ex : Proposition de collaboration avec TTP Creators"
                  className="rounded-md border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-muted-foreground"><TitreChamp>Message</TitreChamp></span>
                <textarea
                  value={mailBody}
                  onChange={(e) => setMailBody(e.target.value)}
                  rows={8}
                  className="resize-y rounded-md border border-border bg-surface px-3 py-2 text-sm leading-relaxed outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                />
              </label>

              <div>
                <div className="mb-1.5 text-[11px] font-medium text-muted-foreground"><TitreChamp>Signature</TitreChamp></div>
                <SignaturePicker key={mailSeed} value={mailSig} onChange={setMailSig} />
              </div>

              {/* Pièces jointes */}
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-muted-foreground">Pièces jointes</div>
                <div className="flex flex-wrap items-center gap-2">
                  {attachments.map((a, i) => (
                    <span key={`${a.filename}-${i}`} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-panel px-2.5 py-1 text-[11px] text-foreground">
                      <Paperclip className="h-3 w-3 text-faint" />
                      <span className="max-w-[160px] truncate">{a.filename}</span>
                      <span className="text-faint">{fmtSize(a.size)}</span>
                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((_, j) => j !== i))}
                        className="text-faint transition-colors hover:text-destructive"
                        aria-label={`Retirer ${a.filename}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={() => attachRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-border px-3 py-1.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
                  >
                    <Paperclip className="h-3.5 w-3.5" /> Joindre un fichier
                  </button>
                  <input
                    ref={attachRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.length) addFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-col gap-1">
                <Tabs
                  size="sm"
                  label="Envoyer via"
                  items={[
                    { value: "gmail", label: "Gmail", icon: <GmailIcon className="h-3.5 w-3.5" /> },
                    {
                      value: "resend",
                      label: "Envoi automatique TTP",
                      icon: (
                        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
                          <path d="M4 3h8.6c3 0 5 1.8 5 4.6 0 2-1 3.4-2.8 4.1L18.9 21h-4.3l-2.7-7.7H8.1V21H4V3zm4.1 3.3v4.1h4c1.3 0 2.2-.8 2.2-2s-.9-2.1-2.2-2.1H8.1z" />
                        </svg>
                      ),
                    },
                  ]}
                  value={sendVia}
                  onValueChange={(v) => setSendVia(v as "gmail" | "resend")}
                />
                <span className="text-[10px] text-faint">
                  {sendVia === "gmail" ? "Depuis ta boîte Gmail : réponses dans tes fils" : "Les réponses n'apparaîtront pas dans Mails."}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMailOpen(false)}
                  disabled={sending}
                  className="rounded-full border border-border px-4 py-2 text-[12px] font-medium text-muted-foreground hover:bg-rowhover disabled:opacity-50"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={sendViaSpark}
                  disabled={sending}
                  title="Ouvre ce mail dans Spark pour l'envoyer de là (pièces jointes à remettre dans Spark)"
                  className="flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-[12px] font-medium text-foreground transition-colors hover:bg-rowhover disabled:opacity-50"
                >
                  <Mail className="h-3.5 w-3.5" /> Spark
                </button>
                <button
                  type="button"
                  onClick={requestSend}
                  disabled={sending}
                  className="flex items-center gap-1.5 rounded-full bg-primary px-5 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" /> {sending ? "Envoi…" : "Envoyer"}
                </button>
              </div>
            </div>
          </div>
        </Overlay>
      )}

      {confirmSend && (
        <ConfirmDialog
          title="Confirmer l'envoi"
          message={`Envoyer à ${[...new Set(mailRecipients.map((e) => e.trim().toLowerCase()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)))].length} destinataire(s) via ${sendVia === "gmail" ? "ta boîte Gmail" : "l'envoi automatique TTP"} ? Objet : « ${mailSubject.trim()} ».`}
          confirmLabel="Envoyer"
          cancelLabel="Revenir"
          onCancel={() => setConfirmSend(false)}
          onConfirm={() => {
            setConfirmSend(false);
            sendMail();
          }}
        />
      )}
    </>
  );
}
