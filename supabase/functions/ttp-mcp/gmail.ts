// ============================================================================
// ttp-mcp/gmail.ts : les deux boîtes de l'agence pour Claude (recherche, lecture,
// brouillon, envoi). partnerships@ = connexion Google de l'app ; talent@ = compte de service.
// Envoi (sendMail) : fondateurs seulement, et Claude demande l'accord avant (outil envoyer_mail).
// Boîtes des créateurs (creator_mail_boxes) : réservées aux fondateurs, comme creator-box-mail.
// Les fonctions qui choisissent une boîte reçoivent `founder` (ctx.founder de l'appel) ; sans
// lui, elles gardent l'ancien comportement (true). Les outils de tools.ts et d'admin.ts passent
// ctx.founder ; le verrou et la file d'envoi (outils déjà réservés aux fondateurs) ne le passent pas.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { getAccessToken } from "../_shared/google.ts";
import { boxToken, talentAddress } from "../_shared/gmailBox.ts";
import { connectedCreatorBox, creatorBoxToken, isCreatorBox, listCreatorBoxes, normEmail } from "../_shared/creatorBox.ts";
import { gfetch, decodeGmailBody, charsetOf, mapPool } from "../_shared/gfetch.ts";
import { enAvance } from "../_shared/enAvance.ts";
import { mailAMontrer, mailLisible, objetTransfere, partsDuBudget, sansCitation } from "../_shared/mailFil.ts";
import { neutraliser } from "../_shared/contenuExterne.ts";
import { reperesDuFil } from "../_shared/cciLecture.ts";
import { isAutoReply } from "../_shared/mailKind.ts";
import { estReponseAuto } from "../_shared/sequence.ts";
import { construireRaw, nomPropre, type Piece } from "../_shared/piecesJointes.ts";
import { placePiece } from "../_shared/nomPiece.ts";
import { fichiersDuMessage, imagesEnLigne, liensDeFichiers, type FichierMail } from "../_shared/fichiersMail.ts";
import { pagesCitees, pagesDuBrut, suivreBrut, codeDansHtml } from "../_shared/suiviLiens.ts";
import { codeSuivi, noterSuivi } from "../_shared/suiviLiensDb.ts";
import { addressOf, findSendAs, fromHeader, refusSendAs, usableSendAs, type RawSendAs, type SendAs } from "../_shared/sendAs.ts";

const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
/** « partnerships », « talent », ou l'adresse d'une boîte de créateur connectée (creator_mail_boxes). */
export type MailBox = string;
type Hdr = { name: string; value: string };
type Part = { mimeType?: string; filename?: string; headers?: Hdr[]; body?: { data?: string; size?: number; attachmentId?: string }; parts?: Part[] };
type Msg = { id: string; threadId: string; labelIds?: string[]; snippet?: string; internalDate?: string; payload?: Part };

export function boxesFor(box: string | undefined): MailBox[] {
  if (box && isCreatorBox(box)) return normEmail(box) ? [normEmail(box) as string] : [];
  if (box === "partnerships") return ["partnerships"];
  if (box === "talent") return talentAddress() ? ["talent"] : [];
  return talentAddress() ? ["partnerships", "talent"] : ["partnerships"];
}

async function tokenFor(sb: SupabaseClient, box: MailBox, mode: "read" | "modify"): Promise<string> {
  if (isCreatorBox(box)) return await creatorBoxToken(sb, box);
  return box === "talent" ? await boxToken(sb, "talent", mode) : await getAccessToken(sb);
}

async function gjson(token: string, url: string, init: RequestInit = {}, timeoutMs = 12_000): Promise<Record<string, unknown>> {
  const res = await gfetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } }, { timeoutMs });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const m = (body.error as { message?: string } | undefined)?.message ?? String(res.status);
    throw new Error(`gmail_${res.status}: ${m}`);
  }
  return body;
}

const header = (h: Hdr[] | undefined, n: string) => h?.find((x) => x.name.toLowerCase() === n)?.value ?? "";
const frDate = (ms: number) => new Date(ms).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export type ThreadSummary = { box: MailBox; threadId: string; subject: string; from: string; date: string; ts: number; messages: number; unread: boolean; snippet: string };

/** La même lecture dans plusieurs boîtes en même temps. Une boîte en panne est nommée et n'arrête pas les autres. */
async function enMemeTemps<T>(boxes: MailBox[], lire: (b: MailBox) => Promise<T[]>): Promise<{ lus: T[]; errors: string[] }> {
  const r = await Promise.all(boxes.map((b) => lire(b).then((lus) => ({ lus, erreur: "" }), (e) => ({ lus: [] as T[], erreur: `${isCreatorBox(b) ? b : `${b}@`} : ${(e as Error).message}` }))));
  return { lus: r.flatMap((x) => x.lus), errors: r.map((x) => x.erreur).filter(Boolean) };
}

/** Recherche Gmail (même syntaxe que la barre Gmail) dans une ou deux boîtes. */
/** « partout » : les boîtes de l'agence ET les boîtes de créateurs connectées. Pour vérifier qu'une
 *  chose n'a pas déjà été faite : Marc envoie souvent depuis la boîte du créateur (cas du
 *  17 novembre 2026 : facture déjà partagée depuis la boîte d'un créateur, Alfred ne l'a pas vue). */
export const PARTOUT = "partout";

/** Refus d'une boîte de créateur pour un compte qui n'est pas fondateur. */
export const REFUS_BOITE_CREATEUR = "Les boîtes des créateurs sont réservées aux fondateurs de l'agence.";

export async function searchThreads(sb: SupabaseClient, box: string | undefined, q: string, max: number, founder = true): Promise<{ threads: ThreadSummary[]; errors: string[] }> {
  const errors: string[] = [];
  // « partout » pour un membre : les boîtes de l'agence seulement.
  const boxes = box === PARTOUT
    ? [...boxesFor(undefined), ...(founder ? (await listCreatorBoxes(sb)).filter((r) => r.connected && r.refresh_token).map((r) => r.email) : [])]
    : boxesFor(box).filter((b) => founder || !isCreatorBox(b));
  if (!founder && box && box !== PARTOUT && isCreatorBox(box)) errors.push(REFUS_BOITE_CREATEUR);
  const par = await enMemeTemps(boxes, async (b) => {
    const token = await tokenFor(sb, b, "read");
    // « in:spam » ou « in:trash » : Gmail ne les cherche que si on le demande explicitement.
    const spam = /\bin:(spam|trash)\b/i.test(q) ? "&includeSpamTrash=true" : "";
    const list = await gjson(token, `${GMAIL}/threads?maxResults=${max}${spam}${q ? `&q=${encodeURIComponent(q)}` : ""}`);
    const ids = ((list.threads as { id: string }[] | undefined) ?? []).map((t) => t.id);
    const rows = await mapPool(ids, 6, async (id) => {
      try {
        const t = await gjson(token, `${GMAIL}/threads/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`);
        const msgs = (t.messages as Msg[] | undefined) ?? [];
        // Un brouillon pas encore envoyé n'est pas « le dernier mot » du fil (rechercher_mails).
        const envoyes = msgs.filter((m) => !m.labelIds?.includes("DRAFT"));
        const last = envoyes[envoyes.length - 1] ?? msgs[msgs.length - 1];
        const first = msgs[0];
        const ts = Number(last?.internalDate ?? 0);
        return {
          box: b, threadId: id,
          subject: header(first?.payload?.headers, "subject") || "(sans objet)",
          from: header(last?.payload?.headers, "from"),
          date: ts ? frDate(ts) : "", ts,
          messages: msgs.length,
          unread: msgs.some((m) => m.labelIds?.includes("UNREAD")),
          snippet: String(last?.snippet ?? "").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&"),
        } as ThreadSummary;
      } catch {
        return null;
      }
    });
    return rows.filter((r): r is ThreadSummary => !!r);
  });
  const out = par.lus.sort((a, b) => b.ts - a.ts);
  return { threads: out.slice(0, max), errors: [...errors, ...par.errors] };
}

/**
 * Les mails transférés aux boîtes de l'agence ces deux derniers mois, avec ce qu'ils recopient : un
 * créateur transfère la demande d'une marque, et le nom de la marque n'est ni dans l'expéditeur, ni
 * dans l'objet, ni dans l'aperçu (1er janvier 2027). Une boîte en panne n'empêche pas l'autre.
 */
export async function lireTransferts(sb: SupabaseClient, max = 20, pannes: string[] = []): Promise<{ box: MailBox; fil: string; de: string; objet: string; ts: number; texte: string }[]> {
  const q = encodeURIComponent("subject:(fwd OR fw OR tr) newer_than:60d -in:sent");
  const par = await Promise.all(boxesFor(undefined).map(async (box) => {
    try {
      const token = await tokenFor(sb, box, "read");
      const ids = (((await gjson(token, `${GMAIL}/messages?maxResults=${max}&q=${q}`)).messages as { id: string }[] | undefined) ?? []).map((m) => m.id);
      const lus = await mapPool(ids, 6, async (id) => {
        try {
          const m = (await gjson(token, `${GMAIL}/messages/${id}?format=full`)) as unknown as Msg;
          const objet = header(m.payload?.headers, "subject");
          if (!objetTransfere(objet)) return null;
          return { box, fil: m.threadId, de: header(m.payload?.headers, "from"), objet, ts: Number(m.internalDate ?? 0), texte: sansCitation(textOf(m.payload).entier, { transfere: true }).slice(0, 2500) };
        } catch {
          return null;
        }
      });
      return lus.filter((x): x is NonNullable<typeof x> => !!x);
    } catch {
      pannes.push(`les mails transférés (${box})`);
      return [];
    }
  }));
  return par.flat();
}

/** Texte lisible d'un message : la partie texte, sinon le HTML sans balises. */
function textOf(p: Part | undefined): { text: string; files: string[]; html: string; entier: string } {
  const files = fichiersDuMessage(p).filter((f) => !(f.genre === "decor" && f.nom.startsWith("photo-"))).map((f) => f.nom);
  let plain = "";
  let html = "";
  const walk = (x: Part | undefined) => {
    if (!x) return;
    if (x.body?.data && !x.filename) {
      if (x.mimeType === "text/plain" && !plain) plain = decodeGmailBody(x.body.data, charsetOf(x.headers));
      else if (x.mimeType === "text/html" && !html) html = decodeGmailBody(x.body.data, charsetOf(x.headers));
    }
    for (const c of x.parts ?? []) walk(c);
  };
  walk(p);
  let text = plain || html
    .replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
  // Sans la partie citée (« Le … a écrit : » / « On … wrote: »), plus courte à lire.
  const propre = (t: string) => t.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  const entier = propre(text);
  const cut = text.search(/\n\s*(Le .{5,120}a écrit\s*:|On .{5,120}wrote\s*:)/);
  if (cut > 40) text = text.slice(0, cut);
  return { text: propre(text), files, html, entier };
}

/** `auto` : réponse automatique (absence, accusé de réception), pas une vraie réponse. */
export type ThreadMessage = { id: string; from: string; to: string; cc: string; date: string; ts: number; text: string; files: string[]; sent: boolean; auto: boolean };

/** Les messages d'un fil, structurés (page Mails de l'app, boîtes des créateurs). */
export async function readThreadMessages(sb: SupabaseClient, box: MailBox, threadId: string): Promise<{ subject: string; messages: ThreadMessage[] }> {
  const token = await tokenFor(sb, box, "read");
  const t = await gjson(token, `${GMAIL}/threads/${encodeURIComponent(threadId)}?format=full`);
  const msgs = (t.messages as Msg[] | undefined) ?? [];
  const subject = header(msgs[0]?.payload?.headers, "subject") || "(sans objet)";
  return {
    subject,
    messages: msgs.filter((m) => !m.labelIds?.includes("DRAFT")).map((m) => {
      const h = m.payload?.headers;
      const { text, files } = textOf(m.payload);
      const ts = Number(m.internalDate ?? 0);
      return { id: m.id, from: header(h, "from"), to: header(h, "to"), cc: header(h, "cc"), date: ts ? frDate(ts) : "", ts, text: text.slice(0, 20000), files, sent: !!m.labelIds?.includes("SENT"), auto: isAutoReply({ headers: h ?? [] }) || estReponseAuto("", header(h, "from"), text.slice(0, 300)) };
    }),
  };
}

/**
 * Marque un fil comme lu (boîte zéro, demande de Marc le 18 novembre 2026) : partnerships@ et
 * talent@ seulement (droit « modify », comme le bouton de l'app). Les boîtes des créateurs n'ont
 * que la lecture et les brouillons : refus.
 */
export async function markThreadRead(sb: SupabaseClient, box: MailBox, threadId: string): Promise<void> {
  if (isCreatorBox(box)) throw new Error("boite_createur_sans_droit_lu");
  const token = await tokenFor(sb, box, "modify");
  await gjson(token, `${GMAIL}/threads/${encodeURIComponent(threadId)}/modify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ removeLabelIds: ["UNREAD"] }),
  });
}

/**
 * Une pièce jointe d'un mail reçu, retrouvée par son nom dans le fil (le plus récent d'abord),
 * pour la joindre à un autre mail : un contrat, un brief, une facture envoyés par quelqu'un.
 */
export async function attachmentFromThread(sb: SupabaseClient, box: MailBox, threadId: string, nom: string): Promise<Piece> {
  const token = await tokenFor(sb, box, "read");
  const t = await gjson(token, `${GMAIL}/threads/${encodeURIComponent(threadId)}?format=full`);
  const msgs = [...((t.messages as Msg[] | undefined) ?? [])].reverse();
  const pieces = msgs.flatMap((m) => fichiersDuMessage(m.payload).map((f) => ({ m, f })));
  const noms = pieces.map(({ f }) => f.nom);
  const choix = pieces[placePiece(noms, nom)];
  if (choix) {
    const { m, f } = choix;
    const brut = f.data ?? (await gjson(token, `${GMAIL}/messages/${encodeURIComponent(m.id)}/attachments/${encodeURIComponent(String(f.piece))}`, {}, 60_000)).data;
    return { nom: nomPropre(f.nom), type: f.type, base64: String(brut ?? "").replace(/-/g, "+").replace(/_/g, "/") };
  }
  // Les vrais noms du fil : l'appelant se corrige tout seul au lieu d'abandonner.
  const dispo = [...new Set(noms)].slice(0, 8).map((n) => `« ${n.slice(0, 80)} »`).join(", ");
  throw new Error(`piece_introuvable: ${nom.slice(0, 80)}. ${dispo ? `Fichiers de ce fil : ${dispo}` : "Aucun fichier joint dans ce fil"}`);
}

export type FichierDuFil = FichierMail & { message: string; de: string; date: string };
/** Tout ce qui peut sortir d'un fil, le plus récent d'abord : fichiers, photos du texte, liens, images en ligne. */
export async function fichiersDuFil(sb: SupabaseClient, box: MailBox, threadId: string): Promise<{ fichiers: FichierDuFil[]; liens: { nom: string; url: string }[]; images: string[] }> {
  const token = await tokenFor(sb, box, "read");
  const t = await gjson(token, `${GMAIL}/threads/${encodeURIComponent(threadId)}?format=full`);
  const msgs = ((t.messages as Msg[] | undefined) ?? []).filter((m) => !m.labelIds?.includes("DRAFT")).reverse();
  const fichiers = new Map<string, FichierDuFil>(), liens = new Map<string, string>(), images = new Set<string>();
  for (const m of msgs) {
    const meta = { message: m.id, de: header(m.payload?.headers, "from"), date: m.internalDate ? frDate(Number(m.internalDate)) : "" };
    // La même photo recopiée à chaque réponse ne compte qu'une fois.
    for (const f of fichiersDuMessage(m.payload)) if (!fichiers.has(`${f.nom}|${f.octets}`)) fichiers.set(`${f.nom}|${f.octets}`, { ...f, ...meta });
    const { text, html } = textOf(m.payload);
    for (const l of liensDeFichiers(html, text)) if (!liens.has(l.url)) liens.set(l.url, l.nom);
    for (const u of imagesEnLigne(html)) images.add(u);
  }
  return { fichiers: [...fichiers.values()].slice(0, 60), liens: [...liens].slice(0, 12).map(([url, nom]) => ({ nom, url })), images: [...images].slice(0, 8) };
}

/** Le contenu d'une pièce, tel que Gmail l'envoie ({ data }), sans le garder en mémoire : 25 Mo et plus passent. */
export async function ouvrirPiece(sb: SupabaseClient, box: MailBox, message: string, piece: string): Promise<Response> {
  const token = await tokenFor(sb, box, "read");
  return await gfetch(`${GMAIL}/messages/${encodeURIComponent(message)}/attachments/${encodeURIComponent(piece)}?fields=data`, { headers: { Authorization: `Bearer ${token}` } }, { timeoutMs: 80_000 });
}

export async function readThread(sb: SupabaseClient, box: MailBox, demande: string): Promise<string> {
  const token = await tokenFor(sb, box, "read");
  const lire = (fil: string) => gjson(token, `${GMAIL}/threads/${encodeURIComponent(fil)}?format=full`);
  // L'identifiant d'un message à la place de celui de son fil : Gmail répond 404, mais le message dit son fil.
  const t = await lire(demande).catch(async (e) => {
    if (!/gmail_404/.test(String((e as Error)?.message))) throw e;
    return await lire(String((await gjson(token, `${GMAIL}/messages/${encodeURIComponent(demande)}?format=minimal&fields=threadId`)).threadId));
  });
  const threadId = String(t.id ?? demande);
  const msgs = (t.messages as Msg[] | undefined) ?? [];
  if (!msgs.length) return "Fil vide.";
  const subject = header(msgs[0].payload?.headers, "subject") || "(sans objet)";
  // Les plus récents d'abord dans le budget, citations retirées, aucun message sauté (voir mailFil.ts).
  // Un mail transféré, et ce que cite le premier message du fil, restent lisibles (1er janvier 2027).
  const lus = msgs.map((m, i) => {
    const { text, files, html, entier } = textOf(m.payload);
    return { m, files, liens: liensDeFichiers(html, text), text: sansCitation(entier, { transfere: objetTransfere(header(m.payload?.headers, "subject")), premier: i === 0 }) };
  });
  const budgets = partsDuBudget(lus.map((x) => x.text.length));
  const parts: string[] = [`# ${subject}`, `Boîte : ${box.includes("@") ? box : `${box}@`} · ${msgs.length} message(s), du plus ancien au plus récent · fil ${threadId}`];
  // Un brouillon du fil est marqué comme tel, avec son Cci (jamais celui d'un mail parti ou reçu).
  const reperes = reperesDuFil(msgs.map((m) => !!m.labelIds?.includes("DRAFT")));
  lus.forEach(({ m, files, liens, text }, i) => {
    const h = m.payload?.headers;
    const cci = m.labelIds?.includes("DRAFT") ? `\nCci : ${header(h, "bcc") || "aucun"}` : "";
    // Corps neutralisé : une ligne qui imite « --- », « De : » ou « DERNIER MESSAGE » est préfixée (contenuExterne.ts).
    const body = neutraliser(text.slice(0, budgets[i]));
    parts.push(
      `\n---\n${reperes[i] ? `${reperes[i]}\n` : ""}De : ${header(h, "from")}\nÀ : ${header(h, "to")}${header(h, "cc") ? `\nCc : ${header(h, "cc")}` : ""}${cci}\nDate : ${frDate(Number(m.internalDate ?? 0))}` +
        (files.length ? `\nPièces jointes : ${files.join(", ")}` : "") +
        (liens.length ? `\nLiens vers des fichiers : ${liens.slice(0, 5).map((l) => neutraliser(`${l.nom} ${l.url.slice(0, 300)}`).replace(/\s+/g, " ")).join(" · ")}` : "") +
        `\n\n${body || "(message vide)"}${text.length > budgets[i] ? "\n[…raccourci : message ancien]" : ""}`,
    );
  });
  return parts.join("\n");
}

/**
 * Le vrai mail, tel que Marc le lirait (demande de Marc, 1er janvier 2027 : « un drop-down qui m'affiche
 * tout le texte »). Le dernier reçu du fil, sinon le dernier envoyé ; `rang` en choisit un autre (1 = le
 * premier). Jamais recopié par Alfred : c'est le programme qui le met sous sa réponse.
 */
export type MailEntier = { de: string; a: string; ts: number; objet: string; texte: string; pieces: string[]; rang: number; total: number; rfcId: string; messageId: string };
export async function lireMailEntier(sb: SupabaseClient, box: MailBox, threadId: string, rang = 0, nous: (de: string) => boolean = () => false): Promise<MailEntier | null> {
  const token = await tokenFor(sb, box, "read");
  const t = await gjson(token, `${GMAIL}/threads/${encodeURIComponent(threadId)}?format=full`);
  const msgs = ((t.messages as Msg[] | undefined) ?? []).filter((m) => !m.labelIds?.includes("DRAFT"));
  const de = (m: Msg) => header(m.payload?.headers, "from");
  const i = mailAMontrer(msgs.map((m) => m.labelIds?.includes("SENT") || nous(de(m))), rang);
  const m = msgs[i];
  if (!m) return null;
  const h = m.payload?.headers;
  const { files, entier } = textOf(m.payload);
  const objet = header(h, "subject") || "(sans objet)";
  return {
    de: de(m), a: header(h, "to"), ts: Number(m.internalDate ?? 0), objet, pieces: files, rang: i + 1, total: msgs.length, rfcId: header(h, "message-id"), messageId: m.id,
    texte: mailLisible(sansCitation(entier, { transfere: objetTransfere(objet), premier: i === 0 })),
  };
}

const b64urlUtf8 = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const b64Utf8 = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const encWord = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64Utf8(s)}?=`);
const clean = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

/** Brouillon Gmail (nouveau mail, ou réponse dans un fil existant). Rien n'est envoyé. */
/** Adresses e-mail d'un en-tête, en minuscules et triées (pour comparer deux « À »). */
function addrKey(v: string): string {
  return [...new Set((v.match(/[^\s<>,;"']+@[^\s<>,;"']+\.[^\s<>,;"']+/g) ?? []).map((a) => a.toLowerCase()))].sort().join(",");
}
/** Objet comparable : sans « Re: », espaces et casse normalisés. */
const subjKey = (s: string) => s.replace(/^\s*(re|tr|fwd?)\s*:\s*/i, "").replace(/\s+/g, " ").trim().toLowerCase();

type DraftRes = { id: string; message?: Msg };

/**
 * Brouillons DÉJÀ préparés par Claude pour la même personne, avec le même objet (et dans
 * le même fil pour une réponse), du plus récent au plus ancien. Sert à remplacer au lieu
 * d'empiler : une conversation relancée plusieurs fois ne crée plus de doublons.
 */
async function claudeTwins(token: string, to: string, subject: string, threadId?: string): Promise<DraftRes[]> {
  const first = addrKey(to).split(",")[0];
  if (!first) return [];
  const list = await gjson(token, `${GMAIL}/drafts?maxResults=50&q=${encodeURIComponent(`to:${first}`)}`);
  const ids = ((list.drafts as { id: string }[] | undefined) ?? []).map((d) => d.id).slice(0, 30);
  const wantTo = addrKey(to);
  const wantSubj = subjKey(subject);
  const found = await mapPool(ids, 6, async (id) => {
    try {
      const d = (await gjson(token, `${GMAIL}/drafts/${encodeURIComponent(id)}?format=metadata`)) as DraftRes;
      const h = d.message?.payload?.headers;
      if (header(h, "x-ttp-source").toLowerCase() !== "claude") return null; // jamais toucher à un brouillon écrit à la main
      if (addrKey(header(h, "to")) !== wantTo || subjKey(header(h, "subject")) !== wantSubj) return null;
      if (threadId && d.message?.threadId !== threadId) return null;
      return d;
    } catch {
      return null;
    }
  });
  return found.filter((d): d is DraftRes => !!d).sort((a, b) => Number(b.message?.internalDate ?? 0) - Number(a.message?.internalDate ?? 0));
}

/**
 * Prépare un brouillon Gmail (jamais envoyé), en texte seul ou, avec `html`, en texte + HTML
 * (signature de l'agence). Si Claude a déjà préparé un brouillon pour
 * la même personne et le même objet, il est MIS À JOUR au lieu d'en créer un nouveau, et
 * ses éventuels doublons plus anciens (copies du même brouillon) sont supprimés.
 * `bcc` peut être une fonction : elle reçoit l'id du brouillon qui va être remplacé (ou null) et
 * rend le Cci à écrire, pour qu'une mise à jour ne perde pas une copie cachée (cciApresMaj).
 */
export async function createDraft(sb: SupabaseClient, box: MailBox, to: string, subject: string, message: string, threadId?: string, html?: string, bcc: string[] | ((ancien: string | null) => Promise<string[]>) = [], from?: SendAs, pieces: Piece[] = [], extraHeaders: string[] = []): Promise<{ id: string; replaced: boolean; removed: number }> {
  const token = await tokenFor(sb, box, "modify");
  // X-TTP-Source : la page Mails de l'app affiche « par Claude » sur ce brouillon.
  // Bcc : copie cachée (un créateur qui suit la prospection faite pour lui) ; Gmail la retire à l'envoi.
  // From : alias d'une créatrice (« Envoyer en tant que » vérifié avant), sinon la boîte.
  // Réponse : le fil se lit pendant la recherche des jumeaux.
  const leFil = threadId ? enAvance(gjson(token, `${GMAIL}/threads/${encodeURIComponent(threadId)}?format=metadata&metadataHeaders=Message-ID&metadataHeaders=References`)) : null;
  // Recherche des jumeaux : si elle échoue, on crée simplement le brouillon (comme avant).
  let twins: DraftRes[] = [];
  try {
    twins = await claudeTwins(token, to, subject, threadId);
  } catch {
    twins = [];
  }
  const cachees = typeof bcc === "function" ? await bcc(twins[0]?.id ?? null) : bcc;
  const headers: string[] = [...(from ? [fromHeader(from)] : []), `To: ${clean(to)}`, ...(cachees.length ? [`Bcc: ${clean(cachees.join(", "))}`] : []), `Subject: ${encWord(clean(subject))}`, "X-TTP-Source: claude", ...extraHeaders.map(clean), "MIME-Version: 1.0"];
  if (leFil) {
    // Réponse : rattachée au dernier message du fil (le fil reste groupé chez la marque).
    const t = await leFil;
    const msgs = (t.messages as Msg[] | undefined) ?? [];
    const last = msgs[msgs.length - 1];
    const mid = header(last?.payload?.headers, "message-id");
    const refs = header(last?.payload?.headers, "references");
    if (mid) headers.push(`In-Reply-To: ${clean(mid)}`, `References: ${clean(`${refs} ${mid}`).slice(0, 1900)}`);
  }
  const b64 = (v: string) => b64Utf8(v).replace(/.{76}/g, "$&\r\n");
  // Texte seul, ou texte + HTML (signature de l'agence avec son GIF) ; avec les pièces jointes
  // (PDF…) autour, en multipart/mixed (demande de Marc, 19 novembre 2026).
  const raw = construireRaw(headers, { texte: message, html }, pieces, b64, () => crypto.randomUUID().replace(/-/g, ""));
  const msg = { raw: b64urlUtf8(raw), ...(threadId ? { threadId } : {}) };

  if (twins.length) {
    const keep = twins[0];
    const res = await gjson(token, `${GMAIL}/drafts/${encodeURIComponent(keep.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: keep.id, message: msg }),
    });
    let removed = 0;
    for (const d of twins.slice(1)) {
      try {
        // Même suppression que le bouton « Supprimer » d'un brouillon dans l'app (gmail-thread).
        const r = await gfetch(`${GMAIL}/drafts/${encodeURIComponent(d.id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }, { timeoutMs: 12_000 });
        if (r.ok || r.status === 404) removed++;
      } catch {
        /* doublon laissé en place : il sera retiré au prochain passage */
      }
    }
    return { id: String(res.id ?? keep.id), replaced: true, removed };
  }
  const res = await gjson(token, `${GMAIL}/drafts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: msg }),
  });
  return { id: String(res.id ?? ""), replaced: false, removed: 0 };
}

/**
 * La boîte demandée par un outil : « partnerships », « talent », ou l'adresse d'une boîte de
 * créateur connectée. null + message si elle n'est pas utilisable.
 */
export async function parseMailBox(sb: SupabaseClient, v: unknown, founder = true): Promise<{ box: MailBox } | { error: string }> {
  // « partnerships@ », « talent@ » ou leur adresse complète : la même boîte (relevé du 26 décembre 2026).
  const brut = String(v ?? "").trim().toLowerCase();
  const s = brut === boxAddress("partnerships") ? "partnerships" : talentAddress() && brut === talentAddress() ? "talent" : brut.replace(/@$/, "");
  if (s === "partnerships") return { box: "partnerships" };
  if (s === "talent") return talentAddress() ? { box: "talent" } : { error: "Boîte talent@ non configurée." };
  const e = normEmail(s);
  if (e) {
    if (!founder) return { error: REFUS_BOITE_CREATEUR };
    if (await connectedCreatorBox(sb, e)) return { box: e };
    return { error: `La boîte ${e} n'est pas connectée à TTP Suite (boites_createurs ; lien_boite_createur pour la connecter).` };
  }
  // Le début d'une adresse de créateur (« contact.lea ») : la boîte connectée, si une seule commence ainsi.
  if (founder && s.length >= 4 && !/[@\s]/.test(s)) {
    const memes = (await listCreatorBoxes(sb)).filter((b) => b.connected && String(b.email).toLowerCase().split("@")[0] === s);
    if (memes.length === 1) return { box: String(memes[0].email).toLowerCase() };
  }
  return { error: "Boîte : partnerships, talent, ou l'adresse d'une boîte de créateur connectée (boites_createurs)." };
}

/** Adresses « Envoyer en tant que » réglées dans Gmail pour cette boîte (principale + alias validés). */
export async function listSendAs(sb: SupabaseClient, box: MailBox): Promise<SendAs[]> {
  const token = await tokenFor(sb, box, "read");
  const res = await gjson(token, `${GMAIL}/settings/sendAs`);
  return usableSendAs((res.sendAs as RawSendAs[] | undefined) ?? []);
}

/**
 * Alias d'envoi demandé (`envoyer_en_tant_que`) : accepté seulement s'il est réglé dans
 * Gmail pour `box`. Sinon une erreur `alias_refuse: <message clair>` (et la bonne boîte
 * s'il est réglé dans l'autre).
 */
export async function resolveSender(sb: SupabaseClient, box: MailBox, address: string): Promise<SendAs> {
  const list = await listSendAs(sb, box);
  const hit = findSendAs(list, address);
  if (hit) return hit;
  let other: { box: string; found: boolean } | undefined;
  for (const b of boxesFor("all").filter((x) => x !== box)) {
    const l = await listSendAs(sb, b).catch(() => []);
    if (findSendAs(l, address)) other = { box: b, found: true };
  }
  throw new Error(`alias_refuse: ${refusSendAs(address.trim().toLowerCase(), box, list, other)}`);
}

/** Adresse de la boîte (pour les liens Spark). */
export function boxAddress(box: MailBox): string {
  if (isCreatorBox(box)) return box;
  return box === "talent" ? talentAddress() : "partnerships@ttpcreators.pro";
}

/** Références d'un brouillon : id Gmail du message, son Message-ID et son fil (liens Spark et app). */
export async function draftRefs(sb: SupabaseClient, box: MailBox, draftId: string): Promise<{ messageId: string; rfcId: string; threadId: string }> {
  const token = await tokenFor(sb, box, "read");
  const d = (await gjson(token, `${GMAIL}/drafts/${encodeURIComponent(draftId)}?format=metadata&metadataHeaders=Message-ID`)) as DraftRes;
  return { messageId: String(d.message?.id ?? ""), rfcId: header(d.message?.payload?.headers, "message-id"), threadId: String(d.message?.threadId ?? "") };
}

/**
 * En-têtes d'un brouillon (file d'envoi : vérifier avant de programmer, sans rien envoyer).
 * `date` : création du message Gmail du brouillon (une modification en crée un nouveau), pour le
 * verrou des agents (brouillon changé après sa validation dans la page Agents).
 */
export async function lireEntetesBrouillon(sb: SupabaseClient, box: MailBox, draftId: string): Promise<{ to: string; cc: string; bcc: string; subject: string; claude: boolean; reponse: boolean; date: number }> {
  const token = await tokenFor(sb, box, "read");
  const q = ["To", "Cc", "Bcc", "Subject", "X-TTP-Source", "In-Reply-To"].map((h) => `metadataHeaders=${h}`).join("&");
  const d = (await gjson(token, `${GMAIL}/drafts/${encodeURIComponent(draftId)}?format=metadata&${q}`)) as DraftRes;
  const h = d.message?.payload?.headers;
  return {
    to: header(h, "to"), cc: header(h, "cc"), bcc: header(h, "bcc"), subject: header(h, "subject"),
    claude: header(h, "x-ttp-source").toLowerCase() === "claude", reponse: !!header(h, "in-reply-to"),
    date: Number(d.message?.internalDate ?? 0),
  };
}

export type ClaudeDraft = { box: MailBox; id: string; to: string; cc: string; bcc: string; subject: string; threadId: string; ts: number; answered: boolean; messageId: string; rfcId: string };

/**
 * Brouillons préparés par Claude (X-TTP-Source: claude), avec `answered` = quelqu'un de l'agence
 * a déjà envoyé un message dans le fil APRÈS ce brouillon (Marc a répondu lui même : le
 * brouillon fait doublon). Les brouillons écrits à la main ne sont jamais listés.
 */
export async function listClaudeDrafts(sb: SupabaseClient, box: string | undefined, founder = true): Promise<{ drafts: ClaudeDraft[]; errors: string[] }> {
  const errors: string[] = [];
  if (!founder && box && isCreatorBox(box)) errors.push(REFUS_BOITE_CREATEUR);
  const par = await enMemeTemps(boxesFor(box).filter((x) => founder || !isCreatorBox(x)), async (b) => {
    const token = await tokenFor(sb, b, "read");
    const list = await gjson(token, `${GMAIL}/drafts?maxResults=100`);
    const ids = ((list.drafts as { id: string }[] | undefined) ?? []).map((d) => d.id);
    const rows = await mapPool(ids, 6, async (id) => {
      try {
        const d = (await gjson(token, `${GMAIL}/drafts/${encodeURIComponent(id)}?format=metadata`)) as DraftRes;
        const h = d.message?.payload?.headers;
        if (header(h, "x-ttp-source").toLowerCase() !== "claude") return null;
        const ts = Number(d.message?.internalDate ?? 0);
        const threadId = String(d.message?.threadId ?? "");
        let answered = false;
        if (threadId) {
          const t = await gjson(token, `${GMAIL}/threads/${encodeURIComponent(threadId)}?format=minimal`);
          answered = ((t.messages as Msg[] | undefined) ?? []).some((m) =>
            m.labelIds?.includes("SENT") && !m.labelIds?.includes("DRAFT") && Number(m.internalDate ?? 0) > ts);
        }
        return { box: b, id, to: header(h, "to"), cc: header(h, "cc"), bcc: header(h, "bcc"), subject: header(h, "subject") || "(sans objet)", threadId, ts, answered, messageId: String(d.message?.id ?? ""), rfcId: header(h, "message-id") } as ClaudeDraft;
      } catch {
        return null;
      }
    });
    return rows.filter((r): r is ClaudeDraft => !!r);
  });
  return { drafts: par.lus.sort((a, z) => z.ts - a.ts), errors: [...errors, ...par.errors] };
}

/** Supprime un brouillon préparé par Claude (jamais un brouillon écrit à la main). */
export async function deleteClaudeDraft(sb: SupabaseClient, box: MailBox, draftId: string): Promise<{ to: string; subject: string }> {
  const token = await tokenFor(sb, box, "modify");
  const d = (await gjson(token, `${GMAIL}/drafts/${encodeURIComponent(draftId)}?format=metadata`)) as DraftRes;
  const h = d.message?.payload?.headers;
  if (header(h, "x-ttp-source").toLowerCase() !== "claude") throw new Error("not_claude");
  const r = await gfetch(`${GMAIL}/drafts/${encodeURIComponent(draftId)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }, { timeoutMs: 12_000 });
  if (!r.ok && r.status !== 404) throw new Error(`gmail_${r.status}`);
  return { to: header(h, "to"), subject: header(h, "subject") };
}

/**
 * ENVOI d'un brouillon déjà préparé par Claude (outil envoyer_brouillon, fondateurs) : part
 * EXACTEMENT tel qu'il est dans Gmail (relu, éventuellement retouché par Marc), puis Gmail le
 * retire des brouillons. Un brouillon écrit à la main n'est jamais envoyé par ici.
 */
/**
 * Le mail du brouillon avec ses liens suivis, ou null : il part tel quel (aucun lien suivi, personne à
 * suivre, brouillon changé entre-temps, mail trop lourd, moindre erreur). Le suivi ne bloque jamais un envoi.
 */
async function avecSuivi(sb: SupabaseClient, token: string, draftId: string, messageId: string, a: string): Promise<{ raw: string; code: string; pages: string[] } | null> {
  try {
    const b = (await gjson(token, `${GMAIL}/drafts/${encodeURIComponent(draftId)}?format=raw`)) as { message?: { id?: string; raw?: string } };
    const raw = String(b.message?.raw ?? "");
    if (!raw || raw.length > 4_000_000 || String(b.message?.id ?? "") !== messageId || !pagesDuBrut(raw).length) return null;
    const code = await codeSuivi(sb, a);
    const r = code ? suivreBrut(raw, code) : null;
    return r && code ? { ...r, code } : null;
  } catch {
    return null;
  }
}

/** Un brouillon tel qu'il partira (pour le garde-fou des media kits avant l'envoi). */
export type BrouillonLu = { from: string; to: string; cc: string; bcc: string; subject: string; text: string; files: string[]; reponse: boolean; kit: string };

export async function sendDraft(sb: SupabaseClient, box: MailBox, draftId: string, expectFrom?: string, verifier?: (b: BrouillonLu) => Promise<string | null>, expectMessage?: string): Promise<{ to: string; subject: string; threadId: string; from: string; id: string }> {
  const token = await tokenFor(sb, box, "modify");
  const d = (await gjson(token, `${GMAIL}/drafts/${encodeURIComponent(draftId)}?format=${verifier ? "full" : "metadata"}`)) as DraftRes;
  // Verrou des agents : le brouillon doit être encore le message contrôlé (une modification crée un nouveau message).
  if (expectMessage && String(d.message?.id ?? "") !== expectMessage) throw new Error("draft_changed");
  const h = d.message?.payload?.headers;
  if (header(h, "x-ttp-source").toLowerCase() !== "claude") throw new Error("not_claude");
  // Alias demandé : le brouillon doit déjà partir de cette adresse (rien n'est réécrit à l'envoi).
  const from = addressOf(header(h, "from")) || boxAddress(box);
  if (expectFrom && from !== expectFrom.trim().toLowerCase()) throw new Error(`from_mismatch: ${from}`);
  // Media kit faux (ou joint sans vérification) : rien ne part (_shared/mediakitControle.ts).
  if (verifier) {
    const { text, files } = textOf(d.message?.payload);
    const refus = await verifier({
      from, to: header(h, "to"), cc: header(h, "cc"), bcc: header(h, "bcc"), subject: header(h, "subject"), text, files,
      reponse: !!header(h, "in-reply-to"), kit: header(h, "x-ttp-kit"),
    });
    if (refus) throw new Error(`kit_refuse: ${refus}`);
  }
  const envoyer = (message?: { raw: string; threadId?: string }) => gjson(token, `${GMAIL}/drafts/send`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: draftId, ...(message ? { message } : {}) }),
  });
  // Liens suivis (docs/suivi-liens.md) : le code du destinataire s'ajoute ici, au moment de partir.
  const suivi = await avecSuivi(sb, token, draftId, String(d.message?.id ?? ""), header(h, "to"));
  let res: Record<string, unknown>;
  try {
    res = await envoyer(suivi ? { raw: suivi.raw, ...(d.message?.threadId ? { threadId: String(d.message.threadId) } : {}) } : undefined);
  } catch (e) {
    // Gmail refuse net le mail réécrit (400, 413) : rien n'est parti, il repart tel quel. Jamais après
    // un délai ou une panne, où il a pu partir.
    if (!suivi || !/^gmail_(400|413)\b/.test((e as Error).message ?? "")) throw e;
    res = await envoyer();
    return { to: header(h, "to"), subject: header(h, "subject"), threadId: String(res.threadId ?? d.message?.threadId ?? ""), from, id: String(res.id ?? "") };
  }
  if (suivi) await noterSuivi(sb, suivi.code, suivi.pages);
  return { to: header(h, "to"), subject: header(h, "subject"), threadId: String(res.threadId ?? d.message?.threadId ?? ""), from, id: String(res.id ?? "") };
}

/**
 * ENVOI d'un mail (outil envoyer_mail, fondateurs). `threadId` : réponse dans ce fil
 * (In-Reply-To / References du dernier message, objet « Re: » repris s'il manque).
 */
export async function sendMail(sb: SupabaseClient, box: MailBox, m: {
  to: string[]; cc: string[]; bcc: string[]; subject: string; html: string; threadId?: string; from?: SendAs;
}): Promise<{ id: string; threadId: string; subject: string }> {
  const token = isCreatorBox(box) ? await creatorBoxToken(sb, box) : box === "talent" ? await boxToken(sb, "talent", "send") : await getAccessToken(sb);
  let subject = clean(m.subject);
  const extra: string[] = [];
  if (m.threadId) {
    const t = await gjson(token, `${GMAIL}/threads/${encodeURIComponent(m.threadId)}?format=metadata&metadataHeaders=Message-ID&metadataHeaders=References&metadataHeaders=Subject`);
    const msgs = (t.messages as Msg[] | undefined) ?? [];
    const last = msgs[msgs.length - 1];
    const mid = header(last?.payload?.headers, "message-id");
    const refs = header(last?.payload?.headers, "references");
    if (mid) extra.push(`In-Reply-To: ${clean(mid)}`, `References: ${clean(`${refs} ${mid}`).slice(0, 1900)}`);
    if (!subject) {
      const s0 = header(msgs[0]?.payload?.headers, "subject");
      subject = /^\s*re\s*:/i.test(s0) ? s0 : `Re: ${s0}`;
    }
  }
  const head = [
    // Alias d'une créatrice (vérifié avant) : les réponses de la marque reviennent dessus.
    ...(m.from ? [fromHeader(m.from)] : []),
    `To: ${m.to.join(", ")}`,
    ...(m.cc.length ? [`Cc: ${m.cc.join(", ")}`] : []),
    ...(m.bcc.length ? [`Bcc: ${m.bcc.join(", ")}`] : []),
    `Subject: ${encWord(subject || "(sans objet)")}`,
    ...extra,
    "X-TTP-Source: claude",
    "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
  ];
  // Liens suivis (docs/suivi-liens.md) : le code du destinataire s'ajoute au moment de partir.
  const pages = pagesCitees(m.html);
  const code = pages.length ? await codeSuivi(sb, m.to.join(", ")) : null;
  const raw = `${head.join("\r\n")}\r\n\r\n${b64Utf8(code ? codeDansHtml(m.html, code) : m.html).replace(/.{76}/g, "$&\r\n")}`;
  const res = await gjson(token, `${GMAIL}/messages/send`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ raw: b64urlUtf8(raw), ...(m.threadId ? { threadId: m.threadId } : {}) }),
  });
  if (code) await noterSuivi(sb, code, pages);
  return { id: String(res.id ?? ""), threadId: String(res.threadId ?? m.threadId ?? ""), subject };
}

/** Non lus de la boîte de réception (léger, pour le point du jour). */
export async function unreadCounts(sb: SupabaseClient): Promise<string[]> {
  return await Promise.all(boxesFor("all").map(async (b) => {
    try {
      const token = await tokenFor(sb, b, "read");
      // Même compte que l'app (widget « Aujourd'hui », gmail-history) : fils non lus de la
      // boîte de réception, hors Promotions et Réseaux sociaux.
      const q = encodeURIComponent("in:inbox is:unread -category:promotions -category:social");
      const l = await gjson(token, `${GMAIL}/threads?q=${q}&maxResults=100&fields=threads/id`);
      const n = Array.isArray(l.threads) ? (l.threads as unknown[]).length : 0;
      return `${b}@ : ${n >= 100 ? "100+" : n} fil(s) non lu(s)`;
    } catch {
      return `${b}@ : lecture impossible`;
    }
  }));
}
