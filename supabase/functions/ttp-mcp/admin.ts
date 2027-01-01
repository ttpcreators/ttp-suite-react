// ============================================================================
// ttp-mcp/admin.ts : « accès complet » de Claude à TTP Suite (fondateurs seulement).
// Demandé par Marc le 2026-10-28 : Claude peut lire, créer, modifier et supprimer
// (vers la Corbeille de l'app, restaurable 30 jours) presque tout, régler l'app,
// préparer les factures, et ENVOYER mails et DM Instagram quand on le lui demande.
// Claude demande l'accord avant chaque écriture (consignes du serveur) ; chaque appel
// est noté dans le journal (Paramètres → Assistants IA) ; une modification renvoie l'avant /
// l'après, pour pouvoir revenir en arrière.
// Jamais : coffre des mots de passe, IBAN, jetons de connexion (_shared/mcpAdmin.ts).
// ============================================================================

import { DEFAULT_MAIL_MODELS } from "../_shared/mailModels.ts";
import { readTarifGrid } from "../_shared/tarif.ts";
import { alerteDealMinimum } from "../_shared/strategie.ts";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { readAppState } from "../_shared/appState.ts";
import { pageAccess, postGraph } from "../_shared/instagram.ts";
import { cleanDm, sendWhy } from "../_shared/igSend.ts";
import {
  INVOICE_STATUSES, TABLES, addressList, blockedSetting, defaultFranchise, euro2, invoiceParty, lockedInvoiceChange, invoiceTotals, mailHtml, nextQuoteRef, pct, readableRow, writableFields, type InvoiceLine,
} from "../_shared/mcpAdmin.ts";
import { eurRateOf } from "../_shared/reversements.ts";
import { estUuid, plageUuid } from "../_shared/idCourt.ts";
import { verifierCachet } from "../_shared/cachet.ts";
import { verifierDatePublication } from "../_shared/publication.ts";
import { normaliserTag } from "../_shared/contactTags.ts";
import { apresCollabSignee, apresFacturePayee } from "../_shared/collabAutoDb.ts";
import { gagneeHorsBilan, ligneAvance, ligneProspectSigne } from "../_shared/collabAuto.ts";
import { apresAccord, prixDeLaCollab } from "./ventes.ts";
import { listSendAs, parseMailBox, resolveSender, sendDraft, sendMail, type MailBox } from "./gmail.ts";
import { LIEN_TTL_MS, PROJECT_URL, creatorBoxReady, listCreatorBoxes, normEmail } from "../_shared/creatorBox.ts";
import { creerLien } from "../_shared/lienCourtDb.ts";
import { genNonce, signState } from "../_shared/state.ts";
import { etatConnexion, LIEN_IG_TTL_MS, MESSAGES_RAISON, essaisRates, lireRaison, RAISON_AGENCE, signerLien, urlLien, type EssaiIg } from "../_shared/igConnexion.ts";
import { loginReady, unifiee } from "../_shared/instagram-login.ts";
import type { Ctx } from "./oauth.ts";
import { PROSPECTION_TOOLS, adressesDe, adressesInvalides, suiviApresEnvoi } from "./prospection.ts";
import { verifierKitsDuMail } from "./kitGarde.ts";
import { bloquant, journaliserEnvoi, verifierAvantEnvoi } from "./envois.ts";
import { nomAuteur } from "../_shared/auteurEnvoi.ts";
import { tacheEnDouble, texteDejaLa, type TacheOuverte } from "../_shared/todoDoublon.ts";
import { CHAMPS_INTERNE, alerteTache, nomsEcrits, phraseAVoir, phraseInterne, tacheAgenceLue, verdictModification } from "../_shared/tacheDiscrete.ts";
import { nomsDuRoster } from "../_shared/tacheDiscreteDb.ts";
import { nomDuRoster } from "../_shared/nomRoster.ts";
import { couper, str } from "../_shared/texteSur.ts";
import { triggerSync } from "../_shared/google.ts";
import { lireLignes, problemeTaux, problemeTotalHt } from "../_shared/lignesFacture.ts";
import { dejaEmise, estStatutEmis, numeroDe, passeEmise, prochainNumeroFacture, retourBrouillonInterdit } from "../_shared/factureNumero.ts";
import { nomTable } from "../_shared/argsAlias.ts";
import { fichierAlfred } from "../_shared/verrouAgent.ts";

type Json = Record<string, unknown>;
type Args = Record<string, unknown>;
type Result = { text: string; isError?: boolean };
export type AdminTool = {
  name: string; title: string; description: string; inputSchema: Json;
  write?: boolean; founder?: boolean; destructive?: boolean;
  run: (sb: SupabaseClient, ctx: Ctx, a: Args) => Promise<Result>;
};

const ok = (text: string): Result => ({ text });

/** Tables où `creator` doit être un nom du roster (le créateur y lit l'élément, ses chiffres s'y rattachent). */
const TABLES_CREATEUR = new Set(["collabs", "briefs", "gifting", "ideas"]);
/**
 * Lot 1 de docs/DONNEES-ET-ALFRED.md : `creator` d'une collab, d'un brief, d'un gifting ou
 * d'une idée ramené au nom du roster ; un nom provisoire, inconnu ou ambigu est refusé (la
 * collab « … × À » venait d'un « À choisir » écrit ici). Vide : null, permis. Renvoie le refus.
 */
async function createurDuRoster(sb: SupabaseClient, table: string, fields: Json): Promise<string | null> {
  if (!TABLES_CREATEUR.has(table) || !("creator" in fields)) return null;
  const brut = typeof fields.creator === "string" ? fields.creator.trim() : "";
  if (!brut) {
    fields.creator = null;
    return null;
  }
  const roster = await nomsDuRoster(sb);
  if (!roster.length) return null; // roster illisible : on ne bloque pas
  const r = nomDuRoster(brut, roster);
  if (r && "erreur" in r) return `Créateur refusé : ${r.erreur}`;
  if (r) fields.creator = r.nom;
  return null;
}
const fail = (text: string): Result => ({ text, isError: true });
const obj = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null);
const json = (v: unknown) => JSON.stringify(v, null, 1);
const TABLE_ENUM = Object.keys(TABLES);
// Tri des lignes lues : created_at, sauf les tables qui n'ont pas cette colonne
// (ig_threads : « column ig_threads.created_at does not exist », corrigé le 2026-11-24).
const ORDER: Record<string, string | null> = { collab_steps: "reached_at", creator_roadmap: "updated_at", creator_mail_settings: "updated_at", agency_mediakit: "updated_at", ig_threads: "updated_at" };
const like = (s: string) => `%${s.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
const keyOf = (table: string) => TABLES[table]?.key ?? "id";
/**
 * Rendez-vous écrit (créé, modifié, mis à la Corbeille) : la synchro Google Agenda part tout de suite,
 * comme après creer_evenement (tools.ts). Sinon il attendrait le passage horaire (jusqu'à 1 h).
 */
function relancerAgenda(table: string): void {
  if (table !== "events") return;
  try {
    triggerSync("cron");
  } catch {
    /* la synchro horaire le poussera vers Google */
  }
}
/*
 * Numéro d'une facture qui vient d'être émise (règles : _shared/factureNumero.ts). Avec le
 * SQL du 1er décembre, la base l'a déjà donné, sous verrou (déclencheur
 * invoices_numero_emission). Sans lui, il est donné ici : le plus grand numéro de l'année + 1,
 * écrit seulement si la facture n'en a toujours pas (le numéro unique en base empêche un
 * doublon ; on réessaie alors). "" : numéro illisible.
 */
async function numeroApresEmission(sb: SupabaseClient, id: string): Promise<string> {
  const lire = async () => ((await sb.from("invoices").select("ref, status").eq("id", id).maybeSingle()).data as Json | null) ?? null;
  const lu = await lire();
  if (!lu) return "";
  if (numeroDe(lu.ref) || !estStatutEmis(lu.status)) return numeroDe(lu.ref);
  for (let essai = 0; essai < 3; essai++) {
    const { data: refs, error } = await sb.from("invoices").select("ref");
    if (error) return "";
    const next = prochainNumeroFacture(((refs as Json[] | null) ?? []).map((x) => x.ref));
    const { data: pose } = await sb.from("invoices").update({ ref: next }).eq("id", id).or("ref.is.null,ref.eq.").select("ref");
    const posee = numeroDe(((pose as Json[] | null) ?? [])[0]?.ref);
    if (posee) return posee;
    const relu = await lire();
    if (relu && numeroDe(relu.ref)) return numeroDe(relu.ref);
  }
  return "";
}

/** Échéance d'une facture qu'on met en attente : une vraie date, pas encore passée (même règle que l'app). */
const echeanceKo = (statut: string, due: string): string | null =>
  statut !== "attente" || (/^\d{4}-\d{2}-\d{2}$/.test(due) && due >= todayIso()) ? null : `Facture non émise : son échéance (${due || "absente"}) est passée ou illisible. Donne une nouvelle échéance avec preparer_facture (echeance), puis émets-la.`;

/**
 * Brouillon sur le point d'être émis par un simple changement de statut : ses détails (ce que le document
 * imprime) sont datés du jour et prennent l'échéance de sa ligne. Renvoie ce qui empêche l'émission.
 */
async function avantEmission(sb: SupabaseClient, id: string, statut: string, due: unknown): Promise<string | null> {
  const prev = (((await readAppState(sb)).invoiceDetails as Record<string, Json> | undefined) ?? {})[id];
  if (!prev || !Array.isArray(prev.items) || !prev.items.length) return "Facture non émise : elle n'a pas encore de lignes. Complète-la avec preparer_facture, puis émets-la.";
  const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(due ?? "")) ? String(due) : String(prev.dueDate ?? "");
  const ko = echeanceKo(statut, dueDate);
  if (ko) return ko;
  const { error } = await sb.rpc("app_state_merge", { p_key: "invoiceDetails", p_set: { [id]: { ...prev, issueDate: todayIso(), dueDate } }, p_remove: [] });
  return error ? `Facture non émise : ${error.message}` : null;
}

/** Facture émise : son numéro, puis sa copie gardée telle quelle (sql/2026-12-30-factures-figees.sql). Copie pas faite : l'app la reprend à sa prochaine ouverture. */
async function apresEmission(sb: SupabaseClient, id: string): Promise<string> {
  const ref = await numeroApresEmission(sb, id);
  await sb.rpc("facture_figer", { p_invoice: id });
  return ref;
}

/** Ce qui se change encore sur une facture émise, et comment la corriger. */
const FACTURE_EMISE = (ref: unknown) =>
  `La facture ${numeroDe(ref)} est émise : elle ne change plus. Ici, seuls son statut et sa collab se modifient. Pour la corriger : Facturation, menu de la facture, « Corriger » (un avoir, puis une nouvelle facture) ; si seul son numéro est faux, « Changer le numéro ». Sa commission se change sur sa fiche, dans l'app.`;
const ANNULEE_SANS_AVOIR = "Facture annulée sans avoir : si elle a été envoyée au client, crée l'avoir dans Facturation (menu de la facture, « Créer l'avoir »).";

const todayIso = () => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

function tableOf(a: Args): { table: string } | { error: string } {
  const table = nomTable(str(a.table, 40));
  return TABLES[table] ? { table } : { error: `Table inconnue « ${table} ». Tables : ${TABLE_ENUM.join(", ")}.` };
}

// ── 1. Lire ─────────────────────────────────────────────────────────────────
const lireDonnees: AdminTool = {
  name: "lire_donnees",
  title: "Lire les données de l'app",
  description:
    "Accès complet en lecture (fondateurs) à toutes les données de TTP Suite : contacts, creators (roster), collabs, collab_steps, briefs, invoices, todos, todo_routines, events (planning), gifting, documents, ideas, prospects (pipeline), creator_pool / athlete_pool (scouting), creator_roadmap, creator_mail_settings, ig_threads (DM), email_sequences, agency_mediakit. Par id, par recherche texte ou par filtres « colonne = valeur ». Renvoie les lignes complètes en JSON avec leur id : à appeler avant modifier_element ou supprimer_element.",
  inputSchema: {
    type: "object",
    properties: {
      table: { type: "string", enum: TABLE_ENUM },
      id: { type: "string", description: "Id de la ligne (ou nom du créateur pour creator_roadmap / creator_mail_settings)" },
      recherche: { type: "string", description: "Texte cherché dans les colonnes principales (nom, marque, email…)" },
      filtres: { type: "object", description: "Égalités exactes, ex. { \"status\": \"en_cours\", \"creator\": \"Jeanne Exemple\" }" },
      limite: { type: "integer", minimum: 1, maximum: 100 },
    },
    required: ["table"],
    additionalProperties: false,
  },
  founder: true,
  run: async (sb, _c, a) => {
    const t = tableOf(a);
    if ("error" in t) return fail(t.error);
    const rule = TABLES[t.table];
    let q = sb.from(t.table).select("*");
    if (str(a.id)) {
      const p = keyOf(t.table) === "id" && !estUuid(str(a.id)) ? plageUuid(str(a.id)) : null;
      q = p ? q.gte("id", p.de).lte("id", p.a) : q.eq(keyOf(t.table), str(a.id));
    }
    const s = str(a.recherche, 120);
    if (s && rule.search.length) q = q.or(rule.search.map((c) => `${c}.ilike.${JSON.stringify(like(s))}`).join(","));
    for (const [k, v] of Object.entries(obj(a.filtres) ?? {})) {
      if (!/^[a-z_][a-z0-9_]{0,40}$/.test(k)) return fail(`Filtre invalide : ${k}`);
      // Un début d'id (8 caractères, comme dans les boutons d'Alfred) dans les filtres aussi.
      const court = k === "id" && keyOf(t.table) === "id" && typeof v === "string" && !estUuid(v) ? plageUuid(v) : null;
      q = v === null ? q.is(k, null) : court ? q.gte("id", court.de).lte("id", court.a) : q.eq(k, v as string);
    }
    if (t.table === "events" && !obj(a.filtres)?.deleted) q = q.or("deleted.is.null,deleted.eq.false");
    const order = t.table in ORDER ? ORDER[t.table] : "created_at";
    if (order) q = q.order(order, { ascending: false, nullsFirst: false });
    const { data, error } = await q.limit(Math.min(100, Math.max(1, Number(a.limite) || 20)));
    if (error) return fail(`Lecture impossible : ${error.message}`);
    const rows = ((data as Json[] | null) ?? []).map((r) => readableRow(r));
    return ok(rows.length ? `# ${rule.label} · ${rows.length} ligne${rows.length > 1 ? "s" : ""}\n${json(rows)}` : "Aucune ligne ne correspond.");
  },
};

// Exclusivité d'un créateur avec l'agence : l'app lit la colonne creators.exclu OU la clé de
// blob creatorExclusive. Quand Claude écrit `exclu`, la clé du blob reçoit la même valeur.
async function copierExclu(sb: SupabaseClient, row: Json | null | undefined): Promise<string> {
  if (!row || typeof row.exclu !== "boolean" || !String(row.name ?? "").trim()) return "";
  const { error } = await sb.rpc("app_state_merge", { p_key: "creatorExclusive", p_set: { [String(row.name).trim().toLowerCase()]: row.exclu }, p_remove: [] });
  return error ? `\n⚠ Copie de l'exclusivité (réglage creatorExclusive) non faite : ${error.message}` : "";
}

// Une tâche créée par creer_element suit les règles de creer_tache (tools.ts) : étiquette
// « Claude · nom » si aucune n'est donnée, visible par le créateur cité sauf visible_createur
// false (choix de Marc du 24/11/2026), et pas de doublon d'une tâche ouverte. Renvoie le texte « déjà là », ou null.
async function reglesTache(sb: SupabaseClient, ctx: Ctx, f: Json): Promise<string | null> {
  const texte = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  if (!texte(f.tag)) f.tag = ctx.name ? `Claude · ${ctx.name}` : "Claude";
  const noms = [texte(f.creator), ...(Array.isArray(f.creators) ? f.creators.map(texte) : [])].filter(Boolean);
  if (typeof f.visible_createur !== "boolean" && noms.length) f.visible_createur = true;
  if (f.done === true) return null; // tâche notée déjà faite : rien à comparer
  const lire = (cols: string) => sb.from("todos").select(cols).eq("done", false).limit(500);
  let lu = await lire("id, text, creator, creators, due");
  if (lu.error && /creators/i.test(lu.error.message)) lu = await lire("id, text, creator, due");
  const double = tacheEnDouble(texte(f.text), noms, (lu.data as unknown as TacheOuverte[] | null) ?? [], await nomsDuRoster(sb).catch(() => []));
  return double ? texteDejaLa(double, texte(f.due) || null) : null;
}

/** « zoé fictive » → « Zoé Fictive » (noms des créateurs dans les résultats). */
const casse = (s: string) => s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase());

/**
 * Tâche que creer_element rendrait visible (case cochée, ou demandée au créateur) avec un
 * passage que le créateur ne doit pas lire (_shared/tacheDiscrete.ts) : écrite en interne.
 * Renvoie de quoi écrire la phrase du résultat (après la création, avec l'id), sinon null.
 */
async function tacheCreeeDiscrete(sb: SupabaseClient, f: Json): Promise<((id?: string) => string) | null> {
  const t = { source: "agency", ...f } as Json;
  if (t.source !== "agency" || !tacheAgenceLue(t)) return null;
  const alerte = alerteTache(t, await nomsDuRoster(sb), casse);
  if (!alerte) return null;
  f.visible_createur = CHAMPS_INTERNE.visible_createur;
  if ("pour_createur" in f) f.pour_createur = CHAMPS_INTERNE.pour_createur;
  const noms = nomsEcrits(t);
  return (id) => phraseInterne(alerte, noms, casse, id);
}

/** Qui voit la tâche créée (même règle que la base, todos_read). */
function vueTache(r: Json): string {
  const cites = (Array.isArray(r.creators) && r.creators.length > 0) || !!r.creator;
  if (!cites) return "";
  return r.source !== "agency" || r.visible_createur === true ? "\nVisible dans l'espace du créateur (titre et détails)." : "\nInterne : le créateur ne la voit pas.";
}

/**
 * Un document ne se range que si son fichier est déjà déposé (« node telegram.mjs deposer », dossier
 * alfred/) : une ligne sans fichier s'ouvrait dans le vide (3 essais refusés le 17 décembre 2026,
 * après la validation de Marc). Complète le nom et le type. Renvoie le refus, ou null.
 */
async function documentDepose(sb: SupabaseClient, f: Json): Promise<string | null> {
  const path = String(f.path ?? "").trim();
  if (!fichierAlfred(path)) return "Document non rangé : donne `path`, le chemin d'un fichier que tu viens de déposer (node telegram.mjs deposer, il commence par alfred/). Un autre fichier se range dans l'app.";
  const i = path.lastIndexOf("/");
  const nomFichier = path.slice(i + 1);
  const { data, error } = await sb.storage.from("documents").list(path.slice(0, i), { limit: 100, search: nomFichier });
  if (error || !(data ?? []).some((x) => x.name === nomFichier)) return `Document non rangé : aucun fichier à ${path}. Dépose-le d'abord (node telegram.mjs deposer).`;
  const { data: deja } = await sb.from("documents").select("id, name").eq("path", path).limit(1);
  const d = ((deja as Json[] | null) ?? [])[0];
  if (d) return `Ce fichier est déjà rangé dans Documents : « ${d.name} » (id ${d.id}).`;
  f.path = path;
  if (!String(f.name ?? "").trim()) f.name = nomFichier.replace(/^[0-9a-f]{8}-/, "");
  if (!["contract", "brief", "stats", "mediakit", "autre"].includes(String(f.type ?? ""))) f.type = "autre";
  return null;
}

// ── 2. Créer ────────────────────────────────────────────────────────────────
const creerElement: AdminTool = {
  name: "creer_element",
  title: "Créer un élément",
  description:
    "Crée une ligne dans une table de l'app (fondateurs) : contact, créateur, collab, brief, tâche, rendez-vous, gifting, idée, prospect, scouting… `champs` = colonnes de la table (lis d'abord une ligne existante avec lire_donnees pour connaître les colonnes et leur format ; une colonne JSON, comme un media kit, s'envoie en objet, pas en texte). Pour une facture, utilise preparer_facture. Cachet d'une collab : « 1 500 € HT », « gifting », « affiliation » ou « 1 500 € HT + affiliation » ; un autre texte est refusé. Date de publication d'une collab : `publication_le`, AAAA-MM-JJ (le jour où le contenu sort ; la date de rendu reste l'échéance du brief). Pour une tâche, préférer creer_tache ; une tâche créée ici suit les mêmes règles (étiquette « Claude », visible par le créateur cité sauf visible_createur false, refus d'un doublon). Demande l'accord de l'utilisateur avant.",
  inputSchema: {
    type: "object",
    properties: { table: { type: "string", enum: TABLE_ENUM }, champs: { type: "object" } },
    required: ["table", "champs"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, ctx, a) => {
    const t = tableOf(a);
    if ("error" in t) return fail(t.error);
    const rule = TABLES[t.table];
    if (rule.noCreate) return fail(t.table === "invoices" ? "Pour une facture : preparer_facture." : `Création impossible ici (${rule.label}) : à faire dans l'app.`);
    const { ok: fields, refused } = writableFields(t.table, obj(a.champs) ?? {}, true);
    if (!Object.keys(fields).length) return fail("Aucun champ à enregistrer.");
    if (t.table === "documents") {
      const ko = await documentDepose(sb, fields);
      if (ko) return fail(ko);
    }
    if (t.table === "events") fields.sync_source = "agence"; // poussé vers Google Agenda
    const refusCreateur = await createurDuRoster(sb, t.table, fields);
    if (refusCreateur) return fail(refusCreateur);
    let discrete: ((id?: string) => string) | null = null;
    if (t.table === "todos") {
      const dejaLa = await reglesTache(sb, ctx, fields);
      if (dejaLa) return ok(dejaLa); // la tâche existe : rien à créer, pas une erreur
      discrete = await tacheCreeeDiscrete(sb, fields);
    }
    // Cachet d'une collab : même forme que l'app (« 1 500 € HT », « gifting », « affiliation »,
    // « 1 500 € HT + affiliation »). Illisible : refusé, avec les formes acceptées.
    if (t.table === "collabs" && "cachet" in fields) {
      const c = verifierCachet(fields.cachet);
      if ("erreur" in c) return fail(c.erreur);
      fields.cachet = c.valeur;
    }
    if (t.table === "collabs" && "publication_le" in fields) {
      const d = verifierDatePublication(fields.publication_le);
      if ("erreur" in d) return fail(d.erreur);
      fields.publication_le = d.valeur;
    }
    if (t.table === "contacts" && typeof fields.tag === "string") fields.tag = normaliserTag(fields.tag); // liste fermée
    // Rangé en dernier, comme dans l'app (si la table a un ordre).
    if (!("sort_order" in fields)) {
      const { data: top, error: e } = await sb.from(t.table).select("sort_order").order("sort_order", { ascending: false, nullsFirst: false }).limit(1);
      if (!e) fields.sort_order = (Number(((top as Json[] | null) ?? [])[0]?.sort_order) || 0) + 1;
    }
    const { data, error } = await sb.from(t.table).insert(fields).select("*").single();
    if (error) return fail(`Création refusée : ${error.message}`);
    relancerAgenda(t.table);
    // Collab créée : le prospect ouvert de la marque passe « Signé » (étapes automatiques), et la
    // négociation se ferme au carnet, au prix du cachet (ventes.ts).
    const accord = t.table === "collabs" && (data as Json).status !== "perdue";
    const signe = accord ? await apresCollabSignee(sb, String((data as Json).id)) : null;
    const nego = accord ? await apresAccord(sb, String((data as Json).id)) : "";
    const exclu = t.table === "creators" && "exclu" in fields ? await copierExclu(sb, data as Json) : "";
    const vue = t.table === "todos" ? (discrete ? `\n${discrete(String((data as Json).id ?? "") || undefined)}` : vueTache(data as Json)) : "";
    return ok(`✓ ${rule.label} créé${refused.length ? ` (champs ignorés : ${refused.join(", ")})` : ""}.${signe ? `\n${ligneProspectSigne(signe.brand)}` : ""}${nego ? `\n${nego}` : ""}${vue}\n${json(readableRow(data as Json))}${exclu}`);
  },
};

// ── 3. Modifier ─────────────────────────────────────────────────────────────
const modifierElement: AdminTool = {
  name: "modifier_element",
  title: "Modifier un élément",
  description:
    "Modifie une ligne de l'app (fondateurs) : n'importe quel champ d'un contact, créateur, collab, brief, tâche, rendez-vous, gifting, prospect, scouting, statut d'une facture… Lis d'abord la ligne (lire_donnees) pour avoir son id et le format des champs ; une colonne JSON, comme un media kit, s'envoie en objet, pas en texte. Cachet d'une collab : « 1 500 € HT », « gifting », « affiliation » ou « 1 500 € HT + affiliation » ; un autre texte est refusé. Date de publication d'une collab : `publication_le`, AAAA-MM-JJ (le jour où le contenu sort ; la date de rendu reste l'échéance du brief). Renvoie l'avant / l'après de chaque champ (pour revenir en arrière si besoin). Demande l'accord de l'utilisateur avant.",
  inputSchema: {
    type: "object",
    properties: { table: { type: "string", enum: TABLE_ENUM }, id: { type: "string" }, champs: { type: "object" } },
    required: ["table", "id", "champs"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const t = tableOf(a);
    if ("error" in t) return fail(t.error);
    const rule = TABLES[t.table];
    const key = keyOf(t.table);
    let id = str(a.id, 200);
    // Le début d'un id (8 caractères, comme dans les boutons d'Alfred) : on retrouve l'id complet.
    if (key === "id" && !estUuid(id) && plageUuid(id)) {
      const p = plageUuid(id)!;
      const { data: trouves } = await sb.from(t.table).select("id").gte("id", p.de).lte("id", p.a).limit(2);
      const l = (trouves as { id: string }[] | null) ?? [];
      if (l.length !== 1) return fail(l.length ? `Plusieurs éléments commencent par ${id} : donne l'id complet.` : `${rule.label} introuvable (${id}).`);
      id = l[0].id;
    }
    const { ok: fields, refused } = writableFields(t.table, obj(a.champs) ?? {});
    if (!Object.keys(fields).length) return fail(`Aucun champ modifiable${refused.length ? ` (refusés : ${refused.join(", ")})` : ""}.`);
    const refusCreateur = await createurDuRoster(sb, t.table, fields);
    if (refusCreateur) return fail(refusCreateur);
    if (t.table === "collabs" && "cachet" in fields) {
      const c = verifierCachet(fields.cachet);
      if ("erreur" in c) return fail(c.erreur);
      fields.cachet = c.valeur;
    }
    if (t.table === "collabs" && "publication_le" in fields) {
      const d = verifierDatePublication(fields.publication_le);
      if ("erreur" in d) return fail(d.erreur);
      fields.publication_le = d.valeur;
    }
    if (t.table === "contacts" && typeof fields.tag === "string") fields.tag = normaliserTag(fields.tag); // liste fermée
    const { data: before, error: e1 } = await sb.from(t.table).select("*").eq(key, id).maybeSingle();
    if (e1) return fail(`Lecture impossible : ${e1.message}`);
    if (!before) return fail(`${rule.label} introuvable (${id}).`);
    // Facture émise : jamais de retour au brouillon (numéro définitif, suite sans trou).
    if (t.table === "invoices" && "status" in fields && retourBrouillonInterdit(before as Json, fields.status)) {
      return fail(`La facture ${numeroDe((before as Json).ref)} est émise : elle ne redevient pas un brouillon. Pour l'arrêter, passe-la en « annulee » (elle garde son numéro).`);
    }
    if (t.table === "invoices" && dejaEmise(before as Json) && ("date" in fields || "creator" in fields)) return fail(FACTURE_EMISE((before as Json).ref));
    const emission = t.table === "invoices" && "status" in fields && passeEmise(before as Json, fields.status);
    const blocage = emission ? await avantEmission(sb, id, String(fields.status), "date" in fields ? fields.date : (before as Json).date) : null;
    if (blocage) return fail(blocage);
    // Tâche qui deviendrait (ou resterait) visible avec un passage que le créateur ne doit pas
    // lire, et dont on touche le texte, les créateurs ou la visibilité : repassée en interne
    // (_shared/tacheDiscrete.ts). Une modification sans rapport (échéance, statut) la laisse
    // visible, avec un avertissement.
    let noteTache = "";
    if (t.table === "todos") {
      const v = verdictModification(before as Json, fields, await nomsDuRoster(sb), casse);
      const noms = nomsEcrits({ ...(before as Json), ...fields });
      if (v.interne && v.alerte) {
        fields.visible_createur = CHAMPS_INTERNE.visible_createur;
        if ("pour_createur" in (before as Json) || "pour_createur" in fields) fields.pour_createur = CHAMPS_INTERNE.pour_createur;
        noteTache = `\n${phraseInterne(v.alerte, noms, casse, id)}`;
      } else if (v.alerte) noteTache = `\n${phraseAVoir(v.alerte, noms, casse)}`;
    }
    const patch = t.table === "events" ? { ...fields, sync_source: "agence" } : fields;
    const { data: after, error } = await sb.from(t.table).update(patch).eq(key, id).select("*").maybeSingle();
    if (error) return fail(`Modification refusée : ${error.message}`);
    relancerAgenda(t.table);
    const changes = Object.keys(fields).map((k) => `- ${k} : ${JSON.stringify((before as Json)[k] ?? null)} → ${JSON.stringify((after as Json | null)?.[k] ?? null)}`);
    // Étapes automatiques : facture passée « payée » → sa collab ; collab gagnée → prospect « Signé ».
    const devient = (v: string) => (after as Json | null)?.status === v && (before as Json).status !== v;
    const auto: string[] = [];
    // Brouillon émis ici : numéro suivant de la suite (donné par la base), daté du jour.
    if (emission && after) {
      const ref = await apresEmission(sb, id);
      auto.push(ref ? `Facture émise : numéro ${ref}, datée d'aujourd'hui.` : "⚠️ Facture émise, mais son numéro n'a pas pu être relu : vérifie dans Facturation.");
    }
    if (t.table === "invoices" && devient("annulee") && numeroDe((before as Json).ref)) {
      auto.push(ANNULEE_SANS_AVOIR);
    }
    if (t.table === "invoices" && devient("payee")) {
      const av = await apresFacturePayee(sb, id);
      if (av) auto.push(ligneAvance(av));
    }
    // Pas une collab gagnée à l'étape 11 (bilan, renouvellement) : ce n'est plus la signature.
    if (t.table === "collabs" && after && gagneeHorsBilan((before as Json).status, (after as Json).status, (after as Json).step)) {
      const signe = await apresCollabSignee(sb, id);
      if (signe) auto.push(ligneProspectSigne(signe.brand));
      const nego = await apresAccord(sb, id);
      if (nego) auto.push(nego);
    }
    if (t.table === "collabs" && after && "cachet" in fields && (before as Json).cachet !== (after as Json).cachet) {
      const prix = await prixDeLaCollab(sb, id, (after as Json).cachet);
      if (prix) auto.push(prix);
    }
    const exclu = t.table === "creators" && "exclu" in fields ? await copierExclu(sb, after as Json | null) : "";
    return ok(`✓ ${rule.label} modifié${refused.length ? ` (champs refusés : ${refused.join(", ")})` : ""}.\n${changes.join("\n")}${auto.length ? `\n${auto.join("\n")}` : ""}${exclu}${noteTache}`);
  },
};

// ── 4. Supprimer (Corbeille) ────────────────────────────────────────────────
/** La tâche a-t-elle été créée par cette connexion (creer_tache, même titre) depuis 7 jours ? */
async function tacheDeCetteConnexion(sb: SupabaseClient, grantId: string, r: Json): Promise<boolean> {
  const cree = Date.parse(String(r.created_at ?? ""));
  if (!Number.isFinite(cree) || Date.now() - cree > 7 * 86400000) return false;
  const titre = String(r.text ?? "").trim();
  if (!titre) return false;
  const { data } = await sb.from("mcp_log").select("summary").eq("grant_id", grantId).eq("tool", "creer_tache").eq("ok", true)
    .gte("at", new Date(cree - 10 * 60000).toISOString()).lte("at", new Date(cree + 10 * 60000).toISOString()).limit(50);
  const cle = JSON.stringify(titre.slice(0, 80)).slice(0, -1);
  return ((data as { summary: string | null }[] | null) ?? []).some((l) => String(l.summary ?? "").includes(`"titre":${cle}`));
}

const supprimerElement: AdminTool = {
  name: "supprimer_element",
  title: "Supprimer (vers la Corbeille)",
  description:
    "Supprime une ligne de l'app (fondateurs) en la mettant dans la Corbeille de TTP Suite (restaurable 30 jours depuis l'app). Un rendez-vous est aussi retiré de Google Agenda. Toujours demander l'accord de l'utilisateur avant, en nommant l'élément.",
  inputSchema: {
    type: "object",
    properties: { table: { type: "string", enum: TABLE_ENUM }, id: { type: "string" } },
    required: ["table", "id"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  destructive: true,
  run: async (sb, ctx, a) => {
    const t = tableOf(a);
    if ("error" in t) return fail(t.error);
    const rule = TABLES[t.table];
    const id = str(a.id, 200);
    if (!rule.remove) return fail(`Suppression impossible ici (${rule.label}) : à faire dans l'app.`);
    const { data: row, error: e1 } = await sb.from(t.table).select("*").eq("id", id).maybeSingle();
    if (e1) return fail(`Lecture impossible : ${e1.message}`);
    if (!row) return fail(`${rule.label} introuvable (${id}).`);
    const r = row as Json;
    // Un agent retire sans validation seulement une tâche qu'il a créée lui même (bouton Annuler du
    // bilan du soir, 1er décembre 2026) : sa connexion l'a créée (creer_tache, même titre) depuis
    // 7 jours au plus. Toute autre suppression d'un agent reste validée (verrouAgent.ts).
    if (ctx.agent && t.table === "todos" && !ctx.validations && !(await tacheDeCetteConnexion(sb, ctx.grantId, r))) {
      return fail("Cette tâche n'a pas été créée par toi ces 7 derniers jours : propose sa suppression à Marc (proposer_action, outil supprimer_element).");
    }
    const name = String(r[rule.search[0]] ?? rule.label);
    // Une facture émise ne se supprime pas (numérotation continue) : elle s'annule (règle de l'app).
    if (t.table === "invoices" && r.status !== "brouillon") {
      return fail(`La facture ${r.ref ?? ""} est émise : elle ne se supprime pas, elle s'annule (numérotation continue). Utilise modifier_element avec status = "annulee". Seul un brouillon part à la Corbeille.`);
    }
    if (rule.remove === "tombstone") {
      const { error } = await sb.from(t.table).update({ deleted: true, deleted_at: new Date().toISOString(), sync_source: "agence" }).eq("id", id);
      if (error) return fail(`Suppression refusée : ${error.message}`);
      relancerAgenda(t.table);
      return ok(`✓ Rendez-vous « ${name} » supprimé (et retiré de Google Agenda).`);
    }
    // Copie complète dans la Corbeille AVANT de supprimer (même règle que l'app : src/lib/trash.ts).
    const entry = { id: `tr${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, table: t.table, label: name, sub: rule.search[1] ? String(r[rule.search[1]] ?? "") || undefined : undefined, data: r, deletedAt: new Date().toISOString() };
    const { error: e2 } = await sb.rpc("app_state_list", { p_key: "trashBin", p_upsert: [entry], p_remove: [], p_prepend: true });
    if (e2) return fail(`Corbeille indisponible, rien n'a été supprimé : ${e2.message}`);
    const { error: e3 } = await sb.from(t.table).delete().eq("id", id);
    if (e3) {
      await sb.rpc("app_state_list", { p_key: "trashBin", p_upsert: [], p_remove: [entry.id], p_prepend: false });
      return fail(`Suppression refusée : ${e3.message}`);
    }
    // Brief supprimé : les collabs qui le désignaient ne pointent plus dans le vide (pas de clé étrangère).
    if (t.table === "briefs") await sb.from("collabs").update({ brief_id: null }).eq("brief_id", id);
    return ok(`✓ ${rule.label} « ${name} » mis à la Corbeille (restaurable 30 jours depuis l'app).`);
  },
};

// ── 5. Réglages de l'app (blob agence) ─────────────────────────────────────
const reglagesApp: AdminTool = {
  name: "reglages_app",
  title: "Réglages de l'app",
  description:
    "Lit ou modifie les réglages partagés de TTP Suite (fondateurs) : barème des tarifs (pricingRates), modèles de mails (customTemplates), réglages mails et signature (mailSettings), notifications (notifPrefs), dossiers des DM (dmLabels), émetteur et détails des factures, etc. `action` : « lire » (sans clé : la liste des clés) ou « modifier ». Pour un objet, `valeur` est fusionnée (et `retirer` enlève des sous-clés) ; sinon elle remplace la valeur. Demande l'accord avant de modifier.",
  inputSchema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["lire", "modifier"] },
      cle: { type: "string" },
      valeur: { description: "Nouvelle valeur (objet fusionné, ou valeur complète)" },
      retirer: { type: "array", items: { type: "string" }, description: "Sous-clés à retirer d'un objet" },
    },
    required: ["action"],
    additionalProperties: false,
  },
  founder: true,
  write: true,
  run: async (sb, _c, a) => {
    const st = await readAppState(sb);
    const key = str(a.cle, 80);
    if (str(a.action) === "lire") {
      if (!key) {
        const keys = Object.keys(st).filter((k) => !blockedSetting(k)).sort();
        return ok(`# Réglages · ${keys.length} clés\n${keys.map((k) => `- ${k} (${Array.isArray(st[k]) ? `liste de ${(st[k] as unknown[]).length}` : typeof st[k]})`).join("\n")}`);
      }
      if (blockedSetting(key)) return fail("Réglage protégé (jamais lu par Claude).");
      // Valeurs fournies d'office par l'app (jamais enregistrées tant qu'on n'y touche pas).
      if (key === "customTemplates") {
        const own = Array.isArray(st.customTemplates) ? (st.customTemplates as { category?: string; title?: string; body?: string }[]) : [];
        const fmt = (t: { category?: string; title?: string; body?: string }) => `## ${t.title ?? "Sans titre"} (${t.category ?? "?"})\n${t.body ?? ""}`;
        return ok([`# Modèles de mails · ${DEFAULT_MAIL_MODELS.length} fournis par l'app + ${own.length} de l'agence`, ...DEFAULT_MAIL_MODELS.map(fmt), own.length ? "\n# Modèles de l'agence" : "", ...own.map(fmt)].filter(Boolean).join("\n\n"));
      }
      if (key === "pricingRates" && st.pricingRates == null) {
        return ok(`# pricingRates\nPas encore réglé dans l'app : le barème utilisé est celui de départ.\n${JSON.stringify({ ttp: readTarifGrid(undefined) }, null, 1)}`);
      }
      const v = JSON.stringify(st[key] ?? null, null, 1);
      return ok(`# ${key}\n${v.length > 12000 ? `${v.slice(0, 12000)}… (coupé, ${v.length} caractères)` : v}`);
    }
    if (!key || blockedSetting(key)) return fail(key ? "Réglage protégé (jamais modifié par Claude)." : "Indique la clé à modifier.");
    if (key === "creatorExclusive") return fail("L'exclusivité d'un créateur se change sur sa fiche : modifier_element, table creators, champ exclu (true / false). Ce réglage est mis à jour en même temps.");
    if (!("valeur" in a) && !Array.isArray(a.retirer)) return fail("Indique la nouvelle valeur.");
    const cur = st[key];
    const v = a.valeur;
    const remove = Array.isArray(a.retirer) ? a.retirer.map(String) : [];
    const merge = (obj(v) || (v === undefined && remove.length)) && (cur === undefined || obj(cur));
    const { error } = merge
      ? await sb.rpc("app_state_merge", { p_key: key, p_set: obj(v) ?? {}, p_remove: remove })
      : await sb.rpc("app_state_set", { p_key: key, p_value: v ?? null });
    if (error) return fail(`Réglage non enregistré : ${error.message}`);
    return ok(`✓ Réglage « ${key} » ${merge ? "mis à jour" : "remplacé"}. Avant : ${JSON.stringify(cur ?? null).slice(0, 1500)}`);
  },
};

// ── 6. Factures (brouillon / mise à jour, comme la page Facturation) ────────
const preparerFacture: AdminTool = {
  name: "preparer_facture",
  title: "Préparer une facture",
  description:
    "Crée ou met à jour une facture dans Facturation (fondateurs), avec les mêmes règles que l'app : lignes HT, TVA selon le régime réglé dans Compta (franchise par défaut ; avec TVA seulement si `tva` ou `franchise: false` est donné), commission du créateur (fiche roster, sinon dernière facture, sinon 20 %), numéro « AAAA-NNN » donné seulement à l'émission (un brouillon n'en a pas ; au passage en attente, payée ou en retard, la facture reçoit le numéro suivant de la suite, sans trou, datée du jour, et ce numéro ne change plus ; une facture émise ne redevient jamais un brouillon), libellé « Marque × Prénom ». Sans `id`/`ref` : nouvelle facture en brouillon. Avec `id` ou `ref` : modifie ce brouillon (seuls les champs donnés changent ; `lignes` remplace toutes les lignes). Une facture émise ne change plus : seuls `statut` et `collab_id` passent ; pour la corriger, un avoir puis une nouvelle facture, dans Facturation (« Corriger »). Rappelle à l'utilisateur de vérifier puis d'envoyer depuis Facturation (le PDF est fait par l'app). Demande l'accord avant.",
  inputSchema: {
    type: "object",
    properties: {
      id: { type: "string" }, ref: { type: "string", description: "Numéro existant, ex. 2026-191" },
      marque: { type: "string" }, createur: { type: "string" },
      statut: { type: "string", enum: ["brouillon", "attente", "retard", "payee", "annulee"] },
      client: { type: "object", properties: { nom: { type: "string" }, email: { type: "string" }, adresse: { type: "string" }, siret: { type: "string" }, tva: { type: "string" }, tpo: { type: "string" } }, additionalProperties: false },
      lignes: { type: "array", items: { type: "object", properties: { libelle: { type: "string" }, quantite: { type: "number" }, prix_ht: { type: "number" } }, required: ["libelle", "prix_ht"], additionalProperties: false } },
      tva: { type: "number" }, franchise: { type: "boolean" }, commission: { type: "number" },
      date_emission: { type: "string", description: "AAAA-MM-JJ (brouillon seulement : une facture émise à l'instant est datée du jour)" }, echeance: { type: "string", description: "AAAA-MM-JJ" },
      notes: { type: "string" }, collab_id: { type: "string" },
    },
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    // Facture existante ?
    let row: Json | null = null;
    if (str(a.id) || str(a.ref)) {
      const q = sb.from("invoices").select("*");
      const { data } = await (str(a.id) ? q.eq("id", str(a.id)) : q.eq("ref", str(a.ref))).maybeSingle();
      row = (data as Json | null) ?? null;
      if (!row) return fail(`Facture introuvable (${str(a.id) || str(a.ref)}).`);
    }
    if (str(a.statut) && !INVOICE_STATUSES.includes(str(a.statut))) return fail(`Statut inconnu (« ${str(a.statut)} »). Choisis parmi : ${INVOICE_STATUSES.join(", ")}.`);
    // Bornes (_shared/lignesFacture.ts) : commission, TVA, quantités et total HT.
    const tauxKo = problemeTaux(a);
    if (tauxKo) return fail(tauxKo);
    const avant: Json = row ?? { status: "brouillon", ref: "" };
    const statutVoulu = str(a.statut) || String(row?.status ?? "brouillon");
    if (retourBrouillonInterdit(avant, statutVoulu)) return fail(`La facture ${numeroDe(avant.ref)} est émise : elle ne redevient pas un brouillon. Pour l'arrêter, passe-la en « annulee » (elle garde son numéro).`);
    if (lockedInvoiceChange(avant, a)) return fail(FACTURE_EMISE(avant.ref));
    if (row && dejaEmise(row)) {
      // Facture émise : ni sa ligne ni ses détails ne sont réécrits.
      const { error } = await sb.from("invoices").update({ status: statutVoulu, ...(str(a.collab_id) ? { collab_id: str(a.collab_id) } : {}) }).eq("id", row.id);
      if (error) return fail(`Facture non modifiée : ${error.message}`);
      const avance = statutVoulu === "payee" && row.status !== "payee" ? await apresFacturePayee(sb, String(row.id), str(a.collab_id) || null) : null;
      return ok([
        `✓ Facture ${numeroDe(row.ref)} mise à jour : statut ${row.status} → ${statutVoulu}${str(a.collab_id) ? ", reliée à sa collab" : ""}.`,
        ...(statutVoulu === "annulee" && row.status !== "annulee" ? [ANNULEE_SANS_AVOIR] : []),
        ...(avance ? [ligneAvance(avance)] : []),
      ].join("\n"));
    }
    // Émission (brouillon → en attente, payée, en retard) : datée du jour, numéro donné par la base.
    const emission = passeEmise(avant, statutVoulu);
    const st = await readAppState(sb);
    const allDetails = (st.invoiceDetails as Record<string, Json> | undefined) ?? {};
    const prev = row ? allDetails[String(row.id)] ?? {} : {};
    const client = obj(a.client) ?? {};
    const creator = "createur" in a ? str(a.createur, 120) : String(row?.creator ?? "");
    const brand = str(a.marque, 200) || (row ? String(row.party ?? "").split(" × ")[0] : "");
    if (!brand) return fail("Indique la marque (ou la campagne).");
    // Commission : donnée, sinon celle de la facture, sinon fiche roster, dernière facture, 20 %.
    let commission = typeof a.commission === "number" ? a.commission : typeof prev.commissionRate === "number" ? prev.commissionRate : null;
    if (commission == null && creator) {
      const { data: c } = await sb.from("creators").select("commission").ilike("name", creator.replace(/[%_\\]/g, (x) => `\\${x}`)).limit(1);
      const saved = (st.creatorCommission as Record<string, number> | undefined) ?? {};
      commission = pct(((c as Json[] | null) ?? [])[0]?.commission) ?? saved[creator] ?? null;
    }
    commission = commission ?? 20;
    const lues = Array.isArray(a.lignes) ? lireLignes(a.lignes as unknown[], `l${Date.now().toString(36)}`, (v) => str(v, 300)) : null;
    if (lues && "error" in lues) return fail(lues.error);
    const items: InvoiceLine[] = lues ? lues.items : ((prev.items as InvoiceLine[] | undefined) ?? []);
    if (!items.length) return fail("Ajoute au moins une ligne (libellé et prix HT).");
    const banks = (st.invoiceBankAccounts as { id?: string }[] | undefined) ?? [];
    const detail = {
      // On repart du détail existant : devise, taux de change, facture « au nom du créateur »
      // et type « commission » ne sont pas gérés ici et ne doivent jamais être perdus.
      ...prev,
      clientName: str(client.nom, 200) || String(prev.clientName ?? ""),
      clientEmail: str(client.email, 200) || String(prev.clientEmail ?? ""),
      clientAddress: str(client.adresse, 500) || String(prev.clientAddress ?? ""),
      clientSiret: str(client.siret, 40) || String(prev.clientSiret ?? ""),
      clientVat: str(client.tva, 40) || String(prev.clientVat ?? ""),
      tpoRef: str(client.tpo, 60) || String(prev.tpoRef ?? ""),
      issueDate: emission ? todayIso() : str(a.date_emission, 10) || String(prev.issueDate ?? "") || todayIso(),
      dueDate: str(a.echeance, 10) || String(prev.dueDate ?? "") || todayIso(),
      items,
      franchise: defaultFranchise(a.franchise, a.tva, prev.franchise, st.comptaSettings),
      vatRate: typeof a.tva === "number" ? a.tva : typeof prev.vatRate === "number" ? prev.vatRate : 20,
      commissionRate: commission,
      bankId: String(prev.bankId ?? "") || banks[0]?.id || "",
      notes: "notes" in a ? str(a.notes, 2000) : String(prev.notes ?? ""),
    };
    const tot = invoiceTotals(items, detail.franchise, detail.vatRate, commission);
    // Nouvelle facture ou nouvelles lignes : total HT positif (une facture déjà là garde ses lignes).
    const totalKo = !row || lues ? problemeTotalHt(tot.ht) : null;
    if (totalKo) return fail(totalKo);
    const dueKo = emission ? echeanceKo(statutVoulu, detail.dueDate) : null;
    if (dueKo) return fail(dueKo);
    const summary: Json = {
      // Montant enregistré = TTC en euros (facture en devise : au taux de la facture, comme l'app).
      party: invoiceParty(brand, creator), amount: euro2(tot.ttc * (eurRateOf(detail) ?? 1)), date: detail.dueDate || "—",
      // L'émission vient en dernier, une fois les détails enregistrés.
      status: emission ? "brouillon" : statutVoulu, creator: creator || null,
      ...(str(a.collab_id) ? { collab_id: str(a.collab_id) } : {}),
    };
    let id = row ? String(row.id) : "";
    let ref = row ? numeroDe(row.ref) : "";
    if (row) {
      const { error } = await sb.from("invoices").update(summary).eq("id", id);
      if (error) return fail(`Facture non modifiée : ${error.message}`);
    } else {
      // Pas de numéro envoyé : la base le donne à l'émission (un brouillon n'en a pas).
      const { data: top } = await sb.from("invoices").select("sort_order").order("sort_order", { ascending: false, nullsFirst: false }).limit(1);
      const { data, error } = await sb.from("invoices").insert({ ...summary, sort_order: (Number(((top as Json[] | null) ?? [])[0]?.sort_order) || 0) + 1 }).select("id, ref").single();
      if (error) return fail(`Facture non créée : ${error.message}`);
      id = String((data as Json).id);
      ref = numeroDe((data as Json).ref);
    }
    const { error: e2 } = await sb.rpc("app_state_merge", { p_key: "invoiceDetails", p_set: { [id]: detail }, p_remove: [] });
    if (emission) {
      const { error } = e2 ? { error: e2 } : await sb.from("invoices").update({ status: statutVoulu }).eq("id", id);
      if (error) return fail(`Facture enregistrée en brouillon (id ${id}), mais pas émise : ${error.message}`);
      ref = await apresEmission(sb, id);
    }
    // Taux par défaut du créateur : seulement une facture qui sort du brouillon (un brouillon ne le change pas).
    if (creator && statutVoulu !== "brouillon") await sb.rpc("app_state_merge", { p_key: "creatorCommission", p_set: { [creator]: commission }, p_remove: [] });
    // Facture passée « payée » : sa collab atteint « Paiement marque reçu » (étapes automatiques).
    const avance = statutVoulu === "payee" && String(row?.status ?? "") !== "payee" ? await apresFacturePayee(sb, id, str(a.collab_id) || null) : null;
    const fmt = (n: number) => euro2(n).replace(/ /g, " ");
    return ok([
      `✓ Facture ${ref || (emission ? "émise (numéro illisible : vérifie dans Facturation)" : "brouillon (numéro donné à l'émission)")} ${row ? "mise à jour" : "créée"} (${statutVoulu}) : ${summary.party}`,
      ...(emission && ref ? [`Émise : numéro définitif ${ref}, datée d'aujourd'hui.`] : []),
      ...items.map((l) => `- ${l.label} : ${l.qty} × ${fmt(l.unit)}`),
      `HT ${fmt(tot.ht)} · TVA ${detail.franchise ? "franchise" : `${detail.vatRate} %`} ${fmt(tot.tva)} · TTC ${fmt(tot.ttc)}`,
      `Commission ${commission} % : ${fmt(tot.commission)} · reversé au créateur ${fmt(tot.reversal)} · échéance ${detail.dueDate}`,
      e2 ? `⚠️ Détails non enregistrés (${e2.message}) : ouvre la facture dans Facturation et enregistre-la.` : "À vérifier puis envoyer depuis Facturation (le PDF est fait par l'app).",
      ...(avance ? [ligneAvance(avance)] : []),
    ].join("\n"));
  },
};

// ── 6 bis. Devis (onglet Devis de Facturation) ──────────────────────────────
// Un devis n'est pas une facture : il vit dans le blob agence (clé `quotes`, écrite entrée
// par entrée avec app_state_list, comme l'app), ne compte ni dans le CA ni dans les relances,
// et devient une facture dans l'app une fois accepté. Toujours créé en brouillon.
const QUOTE_VALIDITY_DAYS = 30;
const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
export type DevisEcrit = { quote: Json; items: InvoiceLine[]; neuf: boolean; tot: ReturnType<typeof invoiceTotals> };
/** Écrit un devis en brouillon (neuf, ou celui de `ref`). Sert à preparer_devis et à ouvrir_deal (deal.ts). */
export async function enregistrerDevis(sb: SupabaseClient, a: Args): Promise<DevisEcrit | { erreur: string }> {
  const st = await readAppState(sb);
  const quotes = Array.isArray(st.quotes) ? (st.quotes as Json[]) : [];
  const prev = str(a.ref) ? quotes.find((q) => String(q.ref) === str(a.ref)) : undefined;
  if (str(a.ref) && !prev) return { erreur: `Devis introuvable (${str(a.ref)}).` };
  const tauxKo = problemeTaux(a);
  if (tauxKo) return { erreur: tauxKo };
  if (prev && prev.status !== "brouillon") return { erreur: `Le devis ${prev.ref} n'est plus en brouillon (${prev.status}) : à modifier dans l'app.` };
  const client = obj(a.client) ?? {};
  const creator = "createur" in a ? str(a.createur, 120) : String(prev?.creator ?? "");
  const brand = str(a.marque, 200) || String(prev?.brand ?? "");
  if (!brand) return { erreur: "Indique la marque." };
  let commission = typeof a.commission === "number" ? a.commission : typeof prev?.commissionRate === "number" ? (prev.commissionRate as number) : null;
  if (commission == null && creator) {
    const { data: c } = await sb.from("creators").select("commission").ilike("name", creator.replace(/[%_\\]/g, (x) => `\\${x}`)).limit(1);
    const saved = (st.creatorCommission as Record<string, number> | undefined) ?? {};
    commission = pct(((c as Json[] | null) ?? [])[0]?.commission) ?? saved[creator] ?? null;
  }
  commission = commission ?? 20;
  const lues = Array.isArray(a.lignes) ? lireLignes(a.lignes as unknown[], `l${Date.now().toString(36)}`, (v) => str(v, 300)) : null;
  if (lues && "error" in lues) return { erreur: lues.error };
  const items: InvoiceLine[] = lues ? lues.items : ((prev?.items as InvoiceLine[] | undefined) ?? []);
  if (!items.length) return { erreur: "Ajoute au moins une ligne (libellé et prix HT)." };
  const banks = (st.invoiceBankAccounts as { id?: string }[] | undefined) ?? [];
  const issueDate = String(prev?.issueDate ?? "") || todayIso();
  // Nouveau devis ou nouvelles lignes : total HT positif (un brouillon déjà là garde ses lignes).
  const totalKo = !prev || lues ? problemeTotalHt(invoiceTotals(items, false, 0, 0).ht) : null;
  if (totalKo) return { erreur: totalKo };
  const quote: Json = {
    ...(prev ?? {}), // devise et taux d'un devis existant : jamais perdus
    clientName: str(client.nom, 200) || String(prev?.clientName ?? ""),
    clientEmail: str(client.email, 200) || String(prev?.clientEmail ?? ""),
    clientAddress: str(client.adresse, 500) || String(prev?.clientAddress ?? ""),
    clientSiret: str(client.siret, 40) || String(prev?.clientSiret ?? ""),
    clientVat: str(client.tva, 40) || String(prev?.clientVat ?? ""),
    tpoRef: String(prev?.tpoRef ?? ""),
    issueDate,
    dueDate: str(a.valable_jusqu_au, 10) || String(prev?.dueDate ?? "") || addDays(todayIso(), QUOTE_VALIDITY_DAYS),
    items,
    franchise: defaultFranchise(a.franchise, a.tva, prev?.franchise, st.comptaSettings),
    vatRate: typeof a.tva === "number" ? a.tva : typeof prev?.vatRate === "number" ? prev.vatRate : 20,
    commissionRate: commission,
    bankId: String(prev?.bankId ?? "") || banks[0]?.id || "",
    notes: "notes" in a ? str(a.notes, 2000) : String(prev?.notes ?? ""),
    id: prev ? String(prev.id) : `q${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    // Numéro recalculé sur la liste relue à l'instant (comme l'app : pas de doublon).
    ref: prev ? String(prev.ref) : nextQuoteRef(quotes.map((q) => String(q.ref))),
    brand,
    creator,
    status: "brouillon",
    createdAt: String(prev?.createdAt ?? "") || todayIso(),
    ...(str(a.collab_id) ? { collabId: str(a.collab_id) } : prev?.collabId ? { collabId: prev.collabId } : {}),
  };
  const { error } = await sb.rpc("app_state_list", { p_key: "quotes", p_upsert: [quote], p_remove: [], p_prepend: true });
  if (error) return { erreur: `Devis non enregistré : ${error.message}` };
  return { quote, items, neuf: !prev, tot: invoiceTotals(items, quote.franchise as boolean, quote.vatRate as number, commission) };
}

const preparerDevis: AdminTool = {
  name: "preparer_devis",
  title: "Préparer un devis",
  description:
    "Crée ou met à jour un DEVIS en brouillon dans Facturation → Devis (fondateurs), mêmes règles que l'app : lignes HT, TVA selon le régime réglé dans Compta (franchise par défaut ; avec TVA seulement si `tva` ou `franchise: false` est donné), commission du créateur (fiche roster, sinon 20 %), numéro « D-AAAA-NNN » automatique, valable 30 jours. Rien n'est envoyé : Marc vérifie le devis, en fait le PDF et l'envoie depuis l'app. Sans `ref` : nouveau devis. Avec `ref` : modifie ce devis (seuls les champs donnés changent ; `lignes` remplace toutes les lignes). Prix : toujours la méthode de l'agence (methode_tarif) et le flag « À vérifier ». Deal minimum 500 € HT (stratégie de l'agence) : en dessous, l'outil le signale.",
  inputSchema: {
    type: "object",
    properties: {
      ref: { type: "string", description: "Numéro d'un devis existant, ex. D-2026-004" },
      marque: { type: "string" }, createur: { type: "string" },
      client: { type: "object", properties: { nom: { type: "string" }, email: { type: "string" }, adresse: { type: "string" }, siret: { type: "string" }, tva: { type: "string" } }, additionalProperties: false },
      lignes: { type: "array", items: { type: "object", properties: { libelle: { type: "string" }, quantite: { type: "number" }, prix_ht: { type: "number" } }, required: ["libelle", "prix_ht"], additionalProperties: false } },
      tva: { type: "number" }, franchise: { type: "boolean" }, commission: { type: "number" },
      valable_jusqu_au: { type: "string", description: "AAAA-MM-JJ (défaut : dans 30 jours)" },
      notes: { type: "string" }, collab_id: { type: "string" },
    },
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const d = await enregistrerDevis(sb, a);
    if ("erreur" in d) return fail(d.erreur);
    const { quote, items, tot } = d;
    const fmt = (n: number) => euro2(n).replace(/\u202f/g, " ");
    return ok([
      `✓ Devis ${quote.ref} ${d.neuf ? "créé" : "mis à jour"} (brouillon) : ${invoiceParty(String(quote.brand), String(quote.creator))}`,
      ...items.map((l) => `- ${l.label} : ${l.qty} × ${fmt(l.unit)}`),
      `HT ${fmt(tot.ht)} · TVA ${quote.franchise ? "franchise" : `${quote.vatRate} %`} ${fmt(tot.tva)} · TTC ${fmt(tot.ttc)} · valable jusqu'au ${quote.dueDate}`,
      ...[alerteDealMinimum(tot.ht)].filter((x): x is string => !!x),
      "À vérifier dans Facturation → Devis, puis à envoyer depuis l'app (le PDF est fait par l'app).",
    ].join("\n"));
  },
};

// ── 7. Envoyer un mail ──────────────────────────────────────────────────────
const envoyerMail: AdminTool = {
  name: "envoyer_mail",
  title: "Envoyer un mail",
  description:
    "ENVOIE un mail depuis une boîte de l'agence (partnerships@ ou talent@) ou la boîte connectée d'un créateur (boites_createurs : sa signature Gmail), signature des Réglages Mails ajoutée. Avec `envoyer_en_tant_que` (alias d'un créateur), le mail part DE cet alias, avec son nom affiché et la signature Gmail de l'alias (pas celle de l'agence). `fil` (id d'un fil, via rechercher_mails) : réponse dans ce fil. Toujours montrer le texte final, les destinataires (À, Cc, Cci), la boîte ET l'adresse d'envoi (« De »), et attendre un « oui » explicite de l'utilisateur avant d'appeler cet outil. Pour préparer sans envoyer : creer_brouillon_mail.",
  inputSchema: {
    type: "object",
    properties: {
      boite: { type: "string", description: "partnerships, talent, ou l'adresse d'une boîte de créateur connectée (voir boites_createurs)" },
      a: { type: "string", description: "Destinataire(s), séparés par des virgules" },
      cc: { type: "string" }, cci: { type: "string" },
      objet: { type: "string", description: "Facultatif pour une réponse dans un fil" },
      message: { type: "string", description: "Texte du mail (sans signature)" },
      fil: { type: "string", description: "Id du fil Gmail pour répondre dedans" },
      signature: { type: "boolean", description: "false pour ne pas ajouter la signature (par défaut : ajoutée)" },
      envoyer_en_tant_que: { type: "string", description: "Facultatif : alias mail d'un créateur (ex. prenomnom@ttpcreators.pro, via alias_createurs ou fiche_createur) pour envoyer EN SON NOM. Accepté seulement s'il est réglé dans « Envoyer en tant que » de la boîte dans Gmail ; les réponses de la marque reviennent sur l'alias." },
      demarrer_sequence: { type: "boolean", description: "true : premier mail de prospection, la séquence du contact commence (J0). Sinon, la séquence avance toute seule si sa prochaine étape est un mail." },
      createur: { type: "string", description: "Le créateur proposé dans ce mail de prospection (son media kit est comparé aux chiffres réels ; un kit faux bloque l'envoi). Sert aussi à demarrer_sequence." },
    },
    required: ["boite", "a", "message"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, ctx, a) => {
    const pb = await parseMailBox(sb, a.boite, ctx.founder);
    if ("error" in pb) return fail(pb.error);
    const box: MailBox = pb.box;
    const to = addressList(a.a);
    const cc = addressList(a.cc ?? "");
    const bcc = addressList(a.cci ?? "");
    if (!to?.length) return fail("Destinataire invalide.");
    if (!cc || !bcc) return fail("Adresse en copie invalide.");
    const text = str(a.message, 20000);
    if (!text) return fail("Message vide.");
    if (!str(a.objet) && !str(a.fil)) return fail("Indique l'objet du mail.");
    const alias = str(a.envoyer_en_tant_que, 200);
    // Domaine du destinataire vérifié (MX) : une adresse impossible ne part pas, la fiche est marquée.
    const invalide = await adressesInvalides(sb, to);
    if (invalide) return fail(invalide);
    const npc = await bloquant(sb, [...to, ...cc], !!str(a.fil));
    if (npc) return fail(`Rien n'est parti : ${npc}.`);
    // Media kit faux : un mail de prospection ne part pas (kitGarde.ts).
    const kit = await verifierKitsDuMail(sb, { createur: str(a.createur, 80), alias, a: to, copies: [...cc, ...bcc], objet: str(a.objet, 300), texte: text, reponse: !!str(a.fil), pieces: [] });
    if (kit.refus) return fail(kit.refus.replace("Rien n'est préparé ni envoyé", "Rien n'est envoyé"));
    try {
      // Alias : vérifié dans les « Envoyer en tant que » de la boîte AVANT tout envoi.
      const from = alias ? await resolveSender(sb, box, alias) : undefined;
      let sig = "";
      if (a.signature !== false) {
        if (from) sig = from.signature; // comme Gmail : la signature de l'alias choisi
        // Boîte d'un créateur : SA signature Gmail, jamais celle de l'agence.
        else if (box.includes("@")) sig = (await listSendAs(sb, box).catch(() => [])).find((x) => x.primary)?.signature ?? "";
        else {
          const ms = ((await readAppState(sb)).mailSettings as Json | undefined) ?? {};
          sig = ms.signatureOn !== false ? String(ms.signatureHtml ?? "") : "";
        }
      }
      const r = await sendMail(sb, box, { to, cc, bcc, subject: str(a.objet, 300), html: mailHtml(text, sig), threadId: str(a.fil, 64) || undefined, from });
      await journaliserEnvoi(sb, { box: String(box), to: to.join(", "), subject: r.subject, threadId: r.threadId, source: "claude", messageId: r.id, auteur: await nomAuteur(sb, ctx.userId) });
      const suivi = await suiviApresEnvoi(sb, to, { demarrer: a.demarrer_sequence === true, createur: str(a.createur, 80) || undefined }).catch(() => "");
      return ok(`✓ Mail envoyé ${from ? `de ${from.email}${from.name ? ` (${from.name})` : ""} via ${box}` : `depuis ${box.includes("@") ? box : `${box}@`}`} à ${to.join(", ")}${cc.length ? ` (cc ${cc.join(", ")})` : ""} · objet « ${r.subject} ».` + suivi + kit.note);
    } catch (e) {
      const m = (e as Error).message ?? "";
      if (m.startsWith("alias_refuse: ")) return fail(m.slice(14));
      return fail(/not_connected|invalid_grant/.test(m) ? "La boîte n'est pas connectée à l'app (Planning → Google Agenda → Connecter)." : /403|insufficient/i.test(m) ? "Gmail refuse l'envoi : le droit d'envoi manque pour cette boîte." : `Envoi impossible : ${m}`);
    }
  },
};

// ── 7 bis. Envoyer un brouillon préparé par Claude ─────────────────────────
// Pour Alfred et les assistants : l'utilisateur lit le brouillon, répond « oui » pour CE brouillon,
// et il part tel quel (pas de mail retapé, pas de brouillon oublié qui ferait doublon).
const envoyerBrouillon: AdminTool = {
  name: "envoyer_brouillon",
  title: "Envoyer un brouillon",
  description:
    "ENVOIE un brouillon Gmail préparé par Claude (creer_brouillon_mail donne son id), exactement tel qu'il est dans Gmail, puis il quitte les brouillons. Un brouillon écrit à la main est refusé. Il part de l'adresse choisie à sa création ; `envoyer_en_tant_que` (facultatif) vérifie qu'il part bien de cet alias, sinon rien n'est envoyé. N'appeler qu'après un « oui » explicite de l'utilisateur pour CE brouillon précis (destinataire, objet et adresse d'envoi montrés avant).",
  inputSchema: {
    type: "object",
    properties: {
      boite: { type: "string", description: "partnerships, talent, ou l'adresse d'une boîte de créateur connectée (voir boites_createurs)" },
      brouillon: { type: "string", description: "Id du brouillon Gmail (donné par creer_brouillon_mail)" },
      envoyer_en_tant_que: { type: "string", description: "Facultatif : alias mail d'un créateur (ex. prenomnom@ttpcreators.pro, via alias_createurs ou fiche_createur) pour envoyer EN SON NOM. Accepté seulement s'il est réglé dans « Envoyer en tant que » de la boîte dans Gmail ; les réponses de la marque reviennent sur l'alias." },
      demarrer_sequence: { type: "boolean", description: "true : premier mail de prospection, la séquence du contact commence (J0). Sinon, la séquence avance toute seule si sa prochaine étape est un mail." },
      createur: { type: "string", description: "Le créateur proposé (son media kit est revérifié avant l'envoi). Sert aussi à demarrer_sequence." },
    },
    required: ["boite", "brouillon"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, ctx, a) => {
    const pb = await parseMailBox(sb, a.boite, ctx.founder);
    if ("error" in pb) return fail(pb.error);
    const box: MailBox = pb.box;
    const id = str(a.brouillon, 64);
    if (!/^[A-Za-z0-9_-]+$/.test(id)) return fail("Id de brouillon invalide.");
    const alias = str(a.envoyer_en_tant_que, 200);
    try {
      if (alias) await resolveSender(sb, box, alias);
      const r = await sendDraft(sb, box, id, alias || undefined, verifierAvantEnvoi(sb, str(a.createur, 80) || undefined), ctx.messages?.[id]);
      await journaliserEnvoi(sb, { box: String(box), to: r.to, subject: r.subject, threadId: r.threadId, source: "claude", messageId: r.id, auteur: await nomAuteur(sb, ctx.userId) });
      const suivi = await suiviApresEnvoi(sb, adressesDe(r.to), { demarrer: a.demarrer_sequence === true, createur: str(a.createur, 80) || undefined }).catch(() => "");
      return ok(`✓ Brouillon envoyé de ${r.from || `${box}@`} à ${r.to} · objet « ${r.subject} ».${suivi}`);
    } catch (e) {
      const m = (e as Error).message ?? "";
      if (m.startsWith("alias_refuse: ")) return fail(m.slice(14));
      if (m.startsWith("kit_refuse: ")) return fail(m.slice(12));
      if (m.startsWith("from_mismatch: ")) return fail(`Ce brouillon part de ${m.slice(15)}, pas de ${alias} : rien n'est envoyé. Refais le brouillon avec envoyer_en_tant_que.`);
      if (m === "not_claude") return fail("Ce brouillon n'a pas été préparé par Claude : à envoyer depuis Gmail ou l'app.");
      if (m === "draft_changed") return fail("Brouillon modifié entre le contrôle et l'envoi : rien n'est envoyé, à reproposer.");
      if (/gmail_404/.test(m)) return fail("Brouillon introuvable : déjà envoyé ou supprimé.");
      return fail(/not_connected|invalid_grant/.test(m) ? "La boîte n'est pas connectée à l'app (Planning → Google Agenda → Connecter)." : /403|insufficient/i.test(m) ? "Gmail refuse l'envoi : le droit d'envoi manque pour cette boîte." : `Envoi impossible : ${m}`);
    }
  },
};

// ── 7 bis. Envoi par lots (liste de Gianni, point 3) ─────────────────────────
// L'utilisateur relit les brouillons préparés et répond « oui » pour une liste précise : elle
// part en une fois, avec un compte rendu par brouillon. Même règle que envoyer_brouillon.
// Jamais pour un lot de prospection : programmer_envoi (file étalée, plafond, 30 jours par société).
const envoyerBrouillonsValides: AdminTool = {
  name: "envoyer_brouillons_valides",
  title: "Envoyer des brouillons validés",
  description:
    "ENVOIE en une fois une liste de brouillons Gmail préparés par Claude (ids de creer_brouillon_mail), chacun exactement tel qu'il est dans Gmail. Jamais pour un lot de prospection : programmer_envoi (envoi étalé, plafonné, revérifié). À n'appeler qu'après le « oui » explicite de l'utilisateur pour CETTE liste d'ids (jamais « tout », jamais un id qu'il n'a pas vu). Un brouillon écrit à la main, introuvable ou refusé est sauté, les autres partent. La séquence de chaque destinataire avance si elle existe déjà. Compte rendu brouillon par brouillon. 25 au plus.",
  inputSchema: {
    type: "object",
    properties: {
      boite: { type: "string", description: "partnerships, talent, ou l'adresse d'une boîte de créateur connectée" },
      brouillons: { type: "array", items: { type: "string" }, description: "Ids des brouillons validés par l'utilisateur" },
      envoyer_en_tant_que: { type: "string", description: "Facultatif : alias d'un créateur, commun à toute la liste (vérifié dans « Envoyer en tant que »)" },
      demarrer_sequence: { type: "boolean", description: "true : la séquence de chaque destinataire commence (J0). Jamais pour des premiers mails de prospection en lot : programmer_envoi, qui a aussi demarrer_sequence." },
    },
    required: ["boite", "brouillons"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, ctx, a) => {
    const pb = await parseMailBox(sb, a.boite, ctx.founder);
    if ("error" in pb) return fail(pb.error);
    const box: MailBox = pb.box;
    const ids = [...new Set((Array.isArray(a.brouillons) ? a.brouillons : []).map((x) => str(x, 64)).filter((x) => /^[A-Za-z0-9_-]+$/.test(x)))];
    if (!ids.length) return fail("Aucun id de brouillon valable.");
    if (ids.length > 25) return fail("25 brouillons au plus par envoi : coupe la liste en deux.");
    const alias = str(a.envoyer_en_tant_que, 200);
    if (alias) {
      try {
        await resolveSender(sb, box, alias);
      } catch (e) {
        const m = (e as Error).message ?? "";
        return fail(m.startsWith("alias_refuse: ") ? m.slice(14) : `Alias impossible à vérifier : ${m.slice(0, 120)}`);
      }
    }
    const lignes: string[] = [];
    let partis = 0;
    for (const id of ids) {
      try {
        const r = await sendDraft(sb, box, id, alias || undefined, verifierAvantEnvoi(sb), ctx.messages?.[id]);
        partis++;
        await journaliserEnvoi(sb, { box: String(box), to: r.to, subject: r.subject, threadId: r.threadId, source: "claude", messageId: r.id, auteur: await nomAuteur(sb, ctx.userId) });
        const suivi = await suiviApresEnvoi(sb, adressesDe(r.to), { demarrer: a.demarrer_sequence === true }).catch(() => "");
        lignes.push(`✓ ${id} → ${r.to} · « ${r.subject} »${suivi.replace(/^\nSuivi : /, " · ")}`);
      } catch (e) {
        const m = (e as Error).message ?? "";
        const why = m.startsWith("kit_refuse: ") ? m.slice(12).replace(/^Rien n'est envoyé : /, "").replace(/\n/g, " ") : m === "not_claude" ? "pas préparé par Claude" : m === "draft_changed" ? "modifié entre le contrôle et l'envoi" : /gmail_404/.test(m) ? "introuvable (déjà envoyé ou supprimé)" : m.startsWith("from_mismatch: ") ? `part de ${m.slice(15)}, pas de ${alias}` : /not_connected|invalid_grant/.test(m) ? "boîte non connectée" : m.slice(0, 120);
        lignes.push(`✗ ${id} : ${why}, rien n'est parti`);
      }
    }
    return ok([`${partis} envoyé(s) sur ${ids.length} depuis ${box.includes("@") ? box : `${box}@`}${alias ? ` en tant que ${alias}` : ""} :`, ...lignes].join("\n"));
  },
};

// ── 7 ter. Les boîtes Gmail des créateurs (demande de Marc, 16 novembre 2026) ──
const lienBoiteCreateur: AdminTool = {
  name: "lien_boite_createur",
  title: "Lien pour connecter la boîte d'un créateur",
  description:
    "Donne le lien (valable 7 jours) qui permet de relier la boîte Gmail d'un créateur à TTP Suite : la personne qui l'ouvre se connecte elle même à Google et accepte (Google affiche « application non validée » : Paramètres avancés, puis Accéder à TTP Creators). Ensuite, creer_brouillon_mail, envoyer_brouillon, rechercher_mails et lire_mail acceptent son adresse comme boîte. Ne jamais demander ni taper le mot de passe du créateur.",
  inputSchema: {
    type: "object",
    properties: {
      createur: { type: "string", description: "Nom du créateur, tel qu'au roster" },
      email: { type: "string", description: "Adresse Gmail de sa boîte pro" },
    },
    required: ["createur", "email"],
    additionalProperties: false,
  },
  founder: true,
  run: async (sb, _c, a) => {
    if (!creatorBoxReady()) return fail("La connexion des boîtes n'est pas réglée : secrets YT_CLIENT_ID et YT_CLIENT_SECRET manquants.");
    const email = normEmail(a.email);
    if (!email) return fail("Adresse invalide.");
    const nom = str(a.createur, 80);
    const { data } = await sb.from("creators").select("name").ilike("name", nom.replace(/[\\%_]/g, (m) => `\\${m}`)).limit(1);
    const creator = String(data?.[0]?.name ?? "");
    if (!creator) return fail(`« ${nom} » n'est pas au roster (nom exact de sa fiche).`);
    const t = await signState({ origin: "lien-boite", nonce: genNonce(), sub: `${email}|${creator}` });
    const jours = Math.round(LIEN_TTL_MS / 86_400_000);
    const lien = await creerLien(sb, { type: "gmail", titre: creator, cible: t, jours, secours: `${PROJECT_URL}/functions/v1/creator-box-callback?t=${encodeURIComponent(t)}` });
    return ok(`Lien pour relier ${email} (${creator}), valable ${jours} jours :\n${lien}\nLa personne qui l'ouvre se connecte à Google avec ${email}, passe l'écran « application non validée » (Paramètres avancés, puis Accéder à TTP Creators) et coche les deux autorisations Gmail.`);
  },
};

// ── 7 quater. Lien de connexion Instagram d'une créatrice (demande de Marc, 25 novembre 2026) ──
const lienConnexionInstagram: AdminTool = {
  name: "lien_connexion_instagram",
  title: "Lien pour connecter l'Instagram d'un créateur",
  // Connexion unifiée (Facebook Login for Business, IG_CONFIG_ID posé) ou, en secours, l'ancienne
  // connexion Instagram : le texte suit celle qui tourne (_shared/instagram-login.ts).
  description:
    `Seulement si Marc le demande lui-même : depuis le 27 décembre 2026, les stats viennent des captures envoyées sur Telegram, pas de cette connexion. Donne le lien (valable 7 jours, pour ce créateur seulement) qui connecte son compte Instagram pro à TTP Suite sans passer par l'app : le créateur l'ouvre sur son téléphone (WhatsApp, Safari), ${unifiee() ? "se connecte avec Facebook, choisit la page Facebook reliée à son Instagram pro et accepte tout" : "se connecte à Instagram et touche « Autoriser »"} ; ses stats privées (vues, couverture, audience) arrivent ensuite toutes seules. Avant la validation de Meta (App Review), son compte doit avoir un rôle sur l'app ou être testeur. Donne aussi l'état actuel (connecté, échecs et leur raison). Le lien ne part jamais tout seul : il va à Marc, qui l'envoie.`,
  inputSchema: {
    type: "object",
    properties: { createur: { type: "string", description: "Nom du créateur, tel qu'au roster" } },
    required: ["createur"],
    additionalProperties: false,
  },
  founder: true,
  run: async (sb, _c, a) => {
    const secret = Deno.env.get("STATE_SIGNING_SECRET") ?? "";
    if (!loginReady() || !secret) return fail("La connexion Instagram n'est pas réglée : secrets IG_REDIRECT_URI, IG_CONFIG_ID + META_APP_SECRET (connexion unifiée) ou IG_APP_ID + IG_APP_SECRET, ou STATE_SIGNING_SECRET manquants.");
    const nom = str(a.createur, 80);
    const { data } = await sb.from("creators").select("id, name, status, ig").ilike("name", nom.replace(/[\\%_]/g, (m) => `\\${m}`)).limit(1);
    const c = (data as Json[] | null)?.[0];
    if (!c?.id) return fail(`« ${nom} » n'est pas au roster (nom exact de sa fiche).`);
    if (String(c.status ?? "").toLowerCase() === "inactif") return fail(`${c.name} est inactive : le lien serait refusé.`);
    const ig = obj(c.ig) ?? {};
    const { data: essais } = await sb.from("ig_connexions").select("at, ok, etape, raison, message").eq("creator_id", c.id).order("at", { ascending: false }).limit(20);
    const liste = (essais as EssaiIg[] | null) ?? [];
    const link = obj(ig.link) as { username?: string; expires?: string } | null;
    const { etat, joursRestants } = etatConnexion({ link, jetonInvalide: ig.insightsWhy === "jeton", dernier: liste[0] ?? null });
    const dernier = liste[0];
    const ligneEtat =
      etat === "connecte" ? `Déjà connectée${link?.username ? ` (@${link.username})` : ""}${joursRestants != null ? `, jeton valable encore ${joursRestants} j` : ""} : le lien sert seulement à reconnecter.`
      : etat === "bientot_expire" ? `Connectée mais le jeton expire dans ${joursRestants} j sans avoir pu être prolongé : à reconnecter avec ce lien.`
      : etat === "expire" ? "Connexion expirée : à reconnecter avec ce lien."
      : etat === "echec" && dernier ? `${essaisRates(liste)} essai(s) raté(s), le dernier le ${String(dernier.at).slice(0, 10)} : ${RAISON_AGENCE[lireRaison(dernier.raison)]}${dernier.message ? ` (Meta : ${String(dernier.message).slice(0, 160)})` : ""}.`
      : "Jamais tenté.";
    const jeton = await signerLien(secret, String(c.id));
    const jours = Math.round(LIEN_IG_TTL_MS / 86_400_000);
    return ok([
      `Lien de connexion Instagram de ${c.name}, valable ${jours} jours :`,
      await creerLien(sb, { type: "instagram", titre: String(c.name), cible: jeton, jours, secours: urlLien(jeton) }),
      `État : ${ligneEtat}`,
      (unifiee()
        ? "Sur son téléphone, le créateur ouvre le lien, se connecte avec Facebook, choisit la page Facebook reliée à son Instagram pro (ou créateur) et accepte tout. Sans page reliée : Instagram › Modifier le profil › Page, ou page Facebook › Paramètres › Comptes liés."
        : "Sur son téléphone, le créateur ouvre le lien, se connecte à Instagram avec son compte pro (ou créateur) et touche « Autoriser ».") +
        " Si ça coince, la page lui dit quoi faire (par exemple : " + MESSAGES_RAISON.pas_pro.texte + ")",
    ].join("\n"));
  },
};

const boitesCreateurs: AdminTool = {
  name: "boites_createurs",
  title: "Boîtes Gmail des créateurs",
  description: "Liste les boîtes Gmail de créateurs reliées à TTP Suite : adresse, créateur, connectée ou non, depuis quand. Une boîte connectée s'utilise comme « boite » dans creer_brouillon_mail, envoyer_brouillon, envoyer_mail, rechercher_mails, lire_mail, brouillons_claude et supprimer_brouillon.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  founder: true,
  run: async (sb) => {
    const rows = await listCreatorBoxes(sb);
    if (!rows.length) return ok("Aucune boîte de créateur reliée. Pour en relier une : lien_boite_createur.");
    return ok(["# Boîtes des créateurs", ...rows.map((r) => `- ${r.email} · ${r.creator} · ${r.connected ? `connectée depuis le ${String(r.connected_at ?? "").slice(0, 10)}` : `DÉCONNECTÉE${r.last_error ? ` (${r.last_error})` : ""} : refaire le lien`}`)].join("\n"));
  },
};

// ── 8. Envoyer un DM Instagram ─────────────────────────────────────────────
const envoyerDm: AdminTool = {
  name: "envoyer_dm",
  title: "Envoyer un DM Instagram",
  description:
    "ENVOIE un DM depuis le compte Instagram de TTP, dans une conversation existante (id ou @ du compte, via dm_instagram). Règle de Meta : seulement dans les 24 h qui suivent le dernier message de la personne. Toujours montrer le texte final et attendre un « oui » explicite avant d'appeler cet outil.",
  inputSchema: {
    type: "object",
    properties: { conversation: { type: "string", description: "Id de la conversation ou @ du compte" }, message: { type: "string" } },
    required: ["conversation", "message"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const text = cleanDm(a.message);
    if (!text) return fail("Message vide ou trop long (1 000 caractères max).");
    const who = str(a.conversation, 120).replace(/^@/, "");
    const q = sb.from("ig_threads").select("id, igsid, username");
    const { data } = await (/^[a-z0-9._]{1,30}$/i.test(who) && !/^\d{10,}$/.test(who) && who.length < 31 ? q.ilike("username", who.replace(/[%_\\]/g, (x) => `\\${x}`)) : q.eq("id", who)).limit(2);
    // « _ » était lu comme « n'importe quel caractère » : marie_dupont pouvait tomber sur marie.dupont.
    if (((data as Json[] | null) ?? []).length > 1) return fail("Plusieurs conversations portent ce nom : donne l'id de la conversation (outil dm_instagram).");
    const th = ((data as Json[] | null) ?? [])[0];
    if (!th?.igsid) return fail("Conversation introuvable ou pas encore synchronisée (page DM Instagram → Actualiser).");
    const page = await pageAccess();
    if (!page.ok) return fail(`Instagram indisponible : ${page.why}`);
    const r = await postGraph(`${page.pageId}/messages`, { recipient: JSON.stringify({ id: th.igsid }), message: JSON.stringify({ text }) }, page.token);
    if (r.error) {
      const why = sendWhy(r.error as { code?: number; error_subcode?: number; message?: string });
      return fail(why === "hors_fenetre" ? "Plus de 24 h depuis son dernier message : Instagram oblige à répondre depuis l'app Instagram." : `DM non envoyé (${why}).`);
    }
    const at = new Date().toISOString();
    // Le DM est parti : une écriture refusée n'est que notée (ig-inbox relira la conversation).
    const { error: msgErr } = await sb.from("ig_messages").upsert({ id: `sent:${String(r.message_id ?? crypto.randomUUID())}`, thread_id: th.id, at, me: true, text });
    if (msgErr) console.warn("ttp-mcp envoyer_dm message refusé", th.id, msgErr.message);
    const { error: thErr } = await sb.from("ig_threads").update({ updated_at: at, last_text: couper(text, 300), last_from_me: true }).eq("id", th.id);
    if (thErr) console.warn("ttp-mcp envoyer_dm conversation refusée", th.id, thErr.message);
    return ok(`✓ DM envoyé à @${th.username ?? who}.`);
  },
};

export const ADMIN_TOOLS: AdminTool[] = [lireDonnees, creerElement, modifierElement, supprimerElement, reglagesApp, preparerFacture, preparerDevis, envoyerMail, envoyerBrouillon, envoyerBrouillonsValides, ...PROSPECTION_TOOLS, lienBoiteCreateur, lienConnexionInstagram, boitesCreateurs, envoyerDm];
