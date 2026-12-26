import { normaliserChamps } from "./argsAlias.ts";
// ============================================================================
// _shared/mcpAdmin.ts : « accès complet » de Claude à l'app (connecteur ttp-mcp, outils
// réservés aux fondateurs). Règles PURES, testées par mcpAdmin.test.ts :
//   • tables lisibles / modifiables, colonnes interdites (jetons, synchro Google…) ;
//   • suppression = Corbeille de l'app (blob trashBin), restaurable 30 jours ;
//   • facture : mêmes calculs que la page Facturation (lignes, TVA, numéro « AAAA-NNN »).
// ============================================================================

export type TableRule = {
  /** Libellé lisible (Corbeille, réponses de Claude). */
  label: string;
  /** Colonnes de recherche (texte). */
  search: string[];
  /** Clé de la ligne (« id » par défaut). */
  key?: string;
  /** Suppression possible : « corbeille » (blob trashBin) ou « tombstone » (events, synchro Google). */
  remove?: "corbeille" | "tombstone";
  /** Création refusée (ex. documents : il faut un fichier). */
  noCreate?: boolean;
  /** Colonnes modifiables seulement (sinon : toutes sauf les interdites). */
  only?: string[];
  /** Colonnes de plus, à la création seulement (documents : le fichier déjà déposé). */
  onlyCreate?: string[];
  /** Colonnes JSON qui contiennent toujours un objet ou une liste : du texte y est relu en JSON, ou refusé. */
  json?: string[];
};

// `json` : relevé sur la base le 27/11/2026. La proposition d'un prospect (`prospects.proposal`) est du
// texte rangé dans une colonne JSON : elle n'est pas dans la liste.
export const TABLES: Record<string, TableRule> = {
  contacts: { label: "Contact", search: ["brand", "person", "email", "instagram"], remove: "corbeille", json: ["email_check", "ig", "sequence", "touches"] },
  creators: { label: "Créateur", search: ["name", "handle", "email", "email_pro"], remove: "corbeille", json: ["mediakit", "stats", "stats_history", "followers_history", "ig", "tt", "yt"] },
  collabs: { label: "Collab", search: ["brand", "creator", "title"], remove: "corbeille", json: ["ig", "tt", "yt"] },
  collab_steps: { label: "Étape de collab", search: ["step", "note"] },
  briefs: { label: "Brief", search: ["brand", "creator", "consignes"], remove: "corbeille", json: ["pdf", "resume"] },
  invoices: { label: "Facture", search: ["ref", "party", "creator"], remove: "corbeille", noCreate: true, only: ["status", "date", "creator", "collab_id"] },
  todos: { label: "À faire", search: ["text", "descr", "creator", "tag"], remove: "corbeille", json: ["subtasks", "attachments"] },
  todo_routines: { label: "Routine", search: ["text"], json: ["done_log"] },
  events: { label: "Rendez-vous", search: ["title", "who", "description"], remove: "tombstone" },
  gifting: { label: "Gifting", search: ["brand", "creator", "product"], remove: "corbeille" },
  documents: { label: "Document", search: ["name", "creator"], only: ["name", "type", "creator"], onlyCreate: ["path", "size", "collab_id"] },
  ideas: { label: "Idée", search: ["text", "creator"], remove: "corbeille", json: ["subtasks"] },
  prospects: { label: "Prospect", search: ["brand", "contact", "creator"], remove: "corbeille" },
  creator_pool: { label: "Scouting créateur", search: ["name", "handle", "email", "note"], remove: "corbeille" },
  athlete_pool: { label: "Scouting sportif", search: ["name", "handle", "email", "club"], remove: "corbeille" },
  creator_roadmap: { label: "Feuille de route", search: ["creator"], key: "creator", json: ["roadmap", "self_cadence"] },
  creator_mail_settings: { label: "Réglage Mails du créateur", search: ["creator", "alias"], key: "creator" },
  ig_threads: { label: "Conversation Instagram", search: ["username", "name", "last_text"], noCreate: true, only: ["hidden", "contact_id"] },
  email_sequences: { label: "Séquence d'emails", search: ["name"], json: ["steps"] },
  agency_mediakit: { label: "Media kit agence", search: [], json: ["data"] },
};

/** Jamais écrites par Claude : clés, horodatages techniques, synchro Google / Meta. */
const SYSTEM = new Set(["id", "created_at", "updated_at", "google_event_id", "google_etag", "last_synced_at", "sync_source", "synced_at", "igsid"]);
const SECRET = /token|secret|password|passwd|mdp|cred|iban|bic/i;

/** Champs autorisés pour une écriture, et ceux refusés (pour le dire à Claude). */
export function writableFields(table: string, fields: Record<string, unknown>, creation = false): { ok: Record<string, unknown>; refused: string[] } {
  const rule = TABLES[table];
  const ok: Record<string, unknown> = {};
  const refused: string[] = [];
  // Un champ sous un autre nom (`title` pour `text` d'une tâche) : rangé sous son vrai nom.
  for (const [k, v] of Object.entries(normaliserChamps(table, fields ?? {}).champs)) {
    const bad = !/^[a-z_][a-z0-9_]{0,40}$/.test(k) || SYSTEM.has(k) || SECRET.test(k) || (rule?.only && !rule.only.includes(k) && !(creation && rule.onlyCreate?.includes(k)));
    if (bad) refused.push(k);
    else if (typeof v === "string" && rule?.json?.includes(k)) {
      // Un objet envoyé en texte (media kit créé le 20/11/2026) : relu en JSON. Jamais rangé en texte,
      // car le site et l'app ne savent lire qu'un objet.
      const lu = objetJson(v);
      if (lu === undefined) refused.push(`${k} (objet JSON attendu)`);
      else ok[k] = lu;
    } else ok[k] = v;
  }
  return { ok, refused };
}

/** Texte qui contient un objet ou une liste JSON : cet objet. Sinon undefined. */
function objetJson(s: string): unknown {
  try {
    const v: unknown = JSON.parse(s);
    return v !== null && typeof v === "object" ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Ligne lisible par Claude : sans colonnes sensibles, valeurs très longues raccourcies. */
export function readableRow(row: Record<string, unknown>, max = 1500): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (SECRET.test(k)) continue;
    const s = typeof v === "string" ? v : v == null ? v : JSON.stringify(v);
    if (typeof s !== "string" || s.length <= max) out[k] = v;
    // Un objet raccourci le dit : sinon Claude le prend pour du texte et le réécrit en texte.
    else out[k] = typeof v === "string" ? `${s.slice(0, max)}… (${s.length} caractères)` : `${s.slice(0, max)}… (objet JSON de ${s.length} caractères, raccourci)`;
  }
  return out;
}

/** Clés du blob agence jamais lues ni écrites par Claude. */
const BLOCKED_SETTINGS = new Set(["credVault", "trashBin", "invoiceBankAccounts", "invoiceIssuer", "backupRecipients"]);
export function blockedSetting(key: string): boolean {
  return BLOCKED_SETTINGS.has(key) || SECRET.test(key);
}

/** Statuts d'une facture (les mêmes que la page Facturation). */
export const INVOICE_STATUSES = ["brouillon", "attente", "retard", "payee", "annulee"];

/**
 * Franchise de TVA d'une facture ou d'un devis préparé par Claude : ce qui est demandé,
 * sinon ce que le document avait déjà, sinon le régime réglé dans Compta (franchise par
 * défaut), comme la page Facturation. Un taux de TVA donné sans autre précision = avec TVA.
 */
export function defaultFranchise(given: unknown, givenVat: unknown, prev: unknown, comptaSettings: unknown): boolean {
  if (typeof given === "boolean") return given;
  if (typeof givenVat === "number" && givenVat > 0) return false;
  if (typeof prev === "boolean") return prev;
  return (comptaSettings as { vatRegime?: string } | null | undefined)?.vatRegime !== "assujetti";
}

/** Une facture émise (tout sauf brouillon) : Claude ne touche plus à ses lignes ni à ses taux. */
export function lockedInvoiceChange(status: unknown, a: Record<string, unknown>): boolean {
  if (String(status ?? "brouillon") === "brouillon") return false;
  return Array.isArray(a.lignes) || typeof a.tva === "number" || typeof a.franchise === "boolean" || typeof a.commission === "number";
}

// ── Factures (mêmes règles que la page Facturation et src/lib/invoice.ts) ─────
export type InvoiceLine = { id: string; label: string; qty: number; unit: number };
export const cents = (n: number): number => (Number.isFinite(n) ? Math.round(n * 100) / 100 || 0 : 0);
const COMMISSION_FLOOR_EUR = 100;

export function invoiceTotals(items: InvoiceLine[], franchise: boolean, vatRate: number, commissionRate: number) {
  const ht = cents(items.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.unit) || 0), 0));
  const tva = franchise ? 0 : cents(ht * ((Number(vatRate) || 0) / 100));
  const ttc = cents(ht + tva);
  const commission = ht < COMMISSION_FLOOR_EUR ? 0 : cents(ht * ((Number(commissionRate) || 0) / 100));
  return { ht, tva, ttc, commission, reversal: cents(ht - commission) };
}

/** Prochain numéro « AAAA-NNN » (comme Facturation : le plus grand numéro + 1, à partir de 181). */
export function nextInvoiceRef(refs: string[], year = new Date().getFullYear()): string {
  const max = refs.reduce((m, ref) => Math.max(m, Number(String(ref).split("-").pop()) || 0), 180);
  return `${year}-${String(max + 1).padStart(3, "0")}`;
}

/** Prochain numéro de devis « D-AAAA-NNN » (comme l'onglet Devis : la suite de l'année, à partir de 001). */
export function nextQuoteRef(refs: string[], year = new Date().getFullYear()): string {
  const prefix = `D-${year}-`;
  const max = refs.reduce((m, ref) => (String(ref).startsWith(prefix) ? Math.max(m, Number(String(ref).slice(prefix.length)) || 0) : m), 0);
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}

/**
 * Lien Spark (application mail de Marc) qui ouvre un message ou un brouillon précis :
 * « A:<compte>;ID:<Message-ID sans chevrons>;gID:<id Gmail en décimal> » en base64.
 * Format relevé sur un lien « Copier le lien » de Spark ; Spark l'ouvre sans le dernier champ.
 */
export function sparkLink(account: string, rfcMessageId: string, gmailMessageId: string): string {
  const acc = account.trim().toLowerCase();
  const rfc = rfcMessageId.trim().replace(/^<|>$/g, "");
  if (!acc || !rfc || !/^[0-9a-f]{6,20}$/i.test(gmailMessageId)) return "";
  const raw = `A:${acc};ID:${rfc};gID:${BigInt(`0x${gmailMessageId}`).toString()}`;
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(raw)));
  return `https://sparkmailapp.com/dpl/bl?token=${encodeURIComponent(b64)}`;
}

/** « 1 273,00 € » (espaces insécables), le format du montant enregistré. */
export function euro2(n: number): string {
  return new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true })
    .format(Number.isFinite(n) ? n : 0).replace(/[ \s]/g, " ") + " €";
}

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
/** Libellé de la facture : « Marque × Prénom » (comme Facturation). */
export function invoiceParty(brand: string, creator?: string | null): string {
  const b = brand.trim();
  return creator?.trim() ? `${b} × ${titleCase(creator.trim()).split(" ")[0]}` : b;
}

/** « 25 % », « 25,5 » → 25,5 ; null si illisible. */
export function pct(v: unknown): number | null {
  const m = /(\d+(?:[.,]\d+)?)/.exec(String(v ?? ""));
  return m ? parseFloat(m[1].replace(",", ".")) : null;
}

// ── Mails envoyés par Claude ─────────────────────────────────────────────────
const escHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
/** Texte → HTML (retours à la ligne, liens cliquables) + signature de l'agence (Réglages Mails). */
export function mailHtml(text: string, signatureHtml = ""): string {
  const body = escHtml(text.trim().replace(/\r\n?/g, "\n"))
    .replace(/\b(?:https?:\/\/|www\.)[^\s<>"']+[^\s<>"'.,;:!?)]/gi, (u) => `<a href="${/^www\./i.test(u) ? "https://" + u : u}">${u}</a>`)
    // Retours à la ligne en <br> (comme buildHtml de l'app) : Gmail et Spark ignorent
    // « white-space:pre-line », le mail arrivait en un seul bloc.
    .replace(/\n/g, "<br>");
  const sig = signatureHtml.trim() ? `<br><div class="ttp-signature">${signatureHtml}</div>` : "";
  return `<div style="font-family:system-ui,Arial,sans-serif;font-size:14px;line-height:1.6">${body}</div>${sig}`;
}

/** Liste d'adresses (« a@b.fr, c@d.com ») ; null si l'une est invalide. */
export function addressList(v: unknown): string[] | null {
  const list = (Array.isArray(v) ? v : String(v ?? "").split(/[,;\s]+/)).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  return list.every((x) => /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/.test(x)) ? [...new Set(list)] : null;
}
