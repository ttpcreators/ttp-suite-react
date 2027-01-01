// ============================================================================
// gmail-send/index.ts
// ----------------------------------------------------------------------------
// Envoie un email depuis la VRAIE boîte Gmail de l'agence (OAuth), via l'API
// Gmail (scope gmail.send). Réservé à l'AGENCE (verify_jwt=true + rôle agence).
// Réutilise getAccessToken() (refresh auto du token, comme la sync Agenda).
//
// Entrée : { to, cc?, bcc?, subject, html, threadId?, inReplyTo?, references?, source?, contactName?, box?,
//           attachments?, forward? }.
//  - cc / bcc = adresses en copie / copie cachée (10 max chacune).
//  - attachments = fichiers joints [{ filename, mimeType, contentBase64 }].
//  - forward = { box, messageId } : joint les pièces jointes d'origine de ce
//    message (lues côté serveur dans sa boîte, jamais renvoyées au navigateur).
//  - Taille totale des pièces jointes : 18 Mo bruts max (→ pieces_trop_lourdes, 413).
//  - box = "partnerships" (défaut, connexion de l'app) | "talent" (compte de service).
//  - threadId + inReplyTo (+ references = chaîne de Message-ID du fil) : pour threader
//    une réponse dans le même fil (en-têtes In-Reply-To / References).
//  - Corps HTML encodé en base64 (lignes de 76 caractères).
//  - reaction = { emoji, name? } (2026-10-23) : RÉACTION emoji au format Gmail au message
//    `inReplyTo` (obligatoire) ; `html` n'est PAS envoyé par l'app (une ancienne version de
//    cette fonction répond alors `contenu_requis` au lieu d'envoyer un mail texte) ; le corps
//    (texte + JSON de réaction + HTML de repli) est construit ici (_shared/emailReaction.ts).
//    Pas de pièce jointe ni de transfert. Sortie : { ok, id, threadId, box, reaction: emoji }
//    (l'écho prouve que la version déployée sait réagir).
//  - from (2026-11-18) : adresse « Envoyer en tant que » choisie dans le menu « De : » (alias
//    d'une créatrice). Revérifiée ici dans la liste Gmail de la boîte (_shared/sendAs.ts) :
//    absente → alias_refuse (400, rien ne part) ; adresse principale ou vide → envoi normal.
//    Alias → en-tête From avec son nom affiché (la signature de l'alias est mise par l'app).
//  - action « sendas » (2026-11-18) : { action: "sendas", box } → { ok, box, list: SendAs[] },
//    les adresses de la boîte pour le menu « De : » (principale en premier, alias validés).
// Sortie : { ok, id, threadId, box, from? } (from = alias utilisé, absent pour la boîte).
// Erreurs : limite_gmail (429), pieces_trop_lourdes (413), google_non_connecte (401 /
//           invalid_grant), gmail_scope_manquant (403), envoi_echoue.
// Journalise dans email_activity (best-effort).
// ============================================================================

import { getServiceClient, corsHeaders } from "../_shared/google.ts";
import { boxToken, boxError, parseBox } from "../_shared/gmailBox.ts";
import { gfetch, classifyGmail, gmailMessage, GfetchError } from "../_shared/gfetch.ts";
import { envoiEnDouble, FENETRE_DOUBLE_MS } from "../_shared/envoiDouble.ts";
import { isSingleEmoji, reactionBody, reactionFallback, reactionSubject } from "../_shared/emailReaction.ts";
import { fromHeader, pickSender, usableSendAs, type RawSendAs, type SendAs } from "../_shared/sendAs.ts";
import { colonneAuteurAbsente, nomAuteur } from "../_shared/auteurEnvoi.ts";
import { couper, texteSur } from "../_shared/texteSur.ts";
import { pagesCitees, codeDansHtml } from "../_shared/suiviLiens.ts";
import { codeSuivi, noterSuivi } from "../_shared/suiviLiensDb.ts";

const GMAIL_SEND = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const GMAIL_UPLOAD = "https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=multipart";
const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
const ATTACH_TOTAL_MAX = 18 * 1024 * 1024; // octets bruts (≈ 24 Mo une fois encodés)
const SEND_TIMEOUT_MS = 30_000;
const EMAIL_RE = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/;

type Att = { filename?: string; mimeType?: string; contentBase64?: string };
type Part = { mimeType?: string; filename?: string; body?: { attachmentId?: string; size?: number }; parts?: Part[] };

/** Liste d'adresses (tableau ou « a, b ») normalisée ; null si une adresse est invalide. */
function addrList(v: unknown): string[] | null {
  const list = (Array.isArray(v) ? v : String(v ?? "").split(/[,;\s]+/)).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  return list.every((x) => EMAIL_RE.test(x)) ? [...new Set(list)] : null;
}

/** Pièces jointes d'un message existant, lues dans sa boîte (transfert). */
async function originalAttachments(token: string, messageId: string): Promise<Att[]> {
  const r = await gfetch(`${GMAIL}/messages/${encodeURIComponent(messageId)}?format=full`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error("original_introuvable");
  const msg = await r.json() as { payload?: Part };
  const found: { filename: string; mimeType: string; attachmentId: string; size: number }[] = [];
  const walk = (p?: Part) => {
    if (!p) return;
    if (p.filename && p.body?.attachmentId) {
      found.push({ filename: p.filename, mimeType: p.mimeType ?? "application/octet-stream", attachmentId: p.body.attachmentId, size: p.body.size ?? 0 });
    }
    for (const c of p.parts ?? []) walk(c);
  };
  walk(msg.payload);
  if (found.reduce((n, a) => n + a.size, 0) > ATTACH_TOTAL_MAX) throw new Error("pieces_trop_lourdes");
  const out: Att[] = [];
  for (const a of found) {
    const ar = await gfetch(`${GMAIL}/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(a.attachmentId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    }, { timeoutMs: 30_000 });
    const d = await ar.json().catch(() => ({})) as { data?: string };
    if (!ar.ok || !d.data) throw new Error("original_introuvable");
    out.push({ filename: a.filename, mimeType: a.mimeType, contentBase64: d.data.replace(/-/g, "+").replace(/_/g, "/") });
  }
  return out;
}

/** Adresses « Envoyer en tant que » de la boîte, lues dans Gmail (jamais celles du client). */
async function boxSendAs(token: string): Promise<SendAs[]> {
  const r = await gfetch(`${GMAIL}/settings/sendAs`, { headers: { Authorization: `Bearer ${token}` } }, { timeoutMs: 12_000 });
  const d = await r.json().catch(() => ({})) as { sendAs?: RawSendAs[] };
  if (!r.ok) throw new Error(`sendas_${r.status}`);
  return usableSendAs(d.sendAs ?? []);
}

/** Compte agence qui appelle (son id), ou null : refus. Sert aussi à la mention « Envoyé par ». */
async function agencyUserId(req: Request, sb: ReturnType<typeof getServiceClient>): Promise<string | null> {
  const authz = req.headers.get("Authorization") ?? "";
  const bearer = authz.startsWith("Bearer ") ? authz.slice(7).trim() : "";
  if (!bearer) return null;
  const { data, error } = await sb.auth.getUser(bearer);
  if (error || !data?.user) return null;
  const { data: prof, error: profErr } = await sb
    .from("profiles").select("role").eq("user_id", data.user.id).maybeSingle<{ role: string }>();
  if (profErr || !prof) return null; // fail-closed
  return prof.role === "agency" ? data.user.id : null;
}

/** Base64url des octets UTF-8 (sans padding) — format attendu par Gmail (raw). */
function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
/** Base64 standard en lignes de 76 caractères (norme MIME). */
function b64Lines(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const flat = btoa(bin);
  const chunks: string[] = [];
  for (let i = 0; i < flat.length; i += 76) chunks.push(flat.slice(i, i + 76));
  return chunks.join("\r\n");
}

/** Identifiants de message « <...> » d'un en-tête (CR/LF retirés), dans l'ordre, sans doublon. */
function msgIds(v: unknown): string[] {
  const s = String(v ?? "").slice(0, 16_384).replace(/[\r\n]+/g, " ");
  const out: string[] = [];
  for (const m of s.matchAll(/<[^<>\s]+>/g)) if (!out.includes(m[0])) out.push(m[0]);
  // Ancien appel : identifiant nu « abc@domaine » → entouré de chevrons.
  if (!out.length) {
    const bare = s.trim();
    if (/^[^<>\s@]+@[^<>\s@]+$/.test(bare)) out.push(`<${bare}>`);
  }
  return out;
}

/** Chaîne References bornée à `max` caractères : on garde la racine du fil + les plus récents. */
function capRefs(ids: string[], max: number): string {
  if (ids.join(" ").length <= max) return ids.join(" ");
  const first = ids[0];
  const tail: string[] = [];
  let len = first.length;
  for (let i = ids.length - 1; i > 0; i--) {
    if (len + 1 + ids[i].length > max) break;
    tail.unshift(ids[i]);
    len += 1 + ids[i].length;
  }
  return first.length <= max ? [first, ...tail].join(" ") : "";
}

/** Identifiants repliés sur plusieurs lignes d'en-tête (≈ 900 caractères max par ligne). */
function foldIds(ids: string[]): string {
  const lines: string[] = [];
  let cur = "";
  for (const id of ids) {
    if (cur && cur.length + 1 + id.length > 900) {
      lines.push(cur);
      cur = id;
    } else cur = cur ? `${cur} ${id}` : id;
  }
  if (cur) lines.push(cur);
  return lines.join("\r\n ");
}

/** Objet encodé RFC 2047 (UTF-8) pour préserver les accents. */
function encSubject(s: string): string {
  const b = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
  return `=?UTF-8?B?${btoa(bin)}?=`;
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("Origin"));
  const jsonRes = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const sb = getServiceClient();
  const userId = await agencyUserId(req, sb);
  if (!userId) return jsonRes({ error: "unauthorized" }, 401);

  let body: {
    to?: string; cc?: string[] | string; bcc?: string[] | string; subject?: string; html?: string;
    threadId?: string; inReplyTo?: string; references?: string; source?: string; contactName?: string; box?: string;
    attachments?: Att[]; forward?: { box?: string; messageId?: string };
    reaction?: { emoji?: unknown; name?: unknown };
    from?: string; action?: string;
  } = {};
  try {
    body = await req.json();
  } catch {
    return jsonRes({ error: "bad_request" }, 400);
  }

  // Menu « De : » de l'app : adresses de la boîte (lecture seule, rien n'est envoyé).
  if (body.action === "sendas") {
    const b = parseBox(body.box);
    try {
      const list = await boxSendAs(await boxToken(sb, b, "read"));
      return jsonRes({ ok: true, box: b, list });
    } catch (e) {
      if (e instanceof GfetchError) return jsonRes({ error: "gmail_injoignable" }, 502);
      const msg = (e as Error)?.message ?? "";
      if (msg.startsWith("sendas_")) return jsonRes({ error: "sendas_illisible", detail: msg }, 502);
      const be = boxError(e);
      return jsonRes({ error: be.error }, be.status);
    }
  }

  const to = String(body.to ?? "").trim().toLowerCase();
  // Réaction emoji : un seul emoji, un message visé (In-Reply-To), corps construit ici.
  const reaction = body.reaction ? (isSingleEmoji(body.reaction.emoji) ? body.reaction.emoji.trim() : "") : null;
  if (reaction === "") return jsonRes({ error: "reaction_invalide" }, 400);
  const reactor = String(body.reaction?.name ?? "").replace(/[\r\n<>]+/g, " ").trim().slice(0, 60);
  const subject = reaction != null ? reactionSubject(String(body.subject ?? "")) : String(body.subject ?? "").trim();
  const html = reaction != null ? `<p>${reactionFallback(reaction, reactor).replace(/[&<>]/g, "")}</p>` : body.html ?? "";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return jsonRes({ error: "destinataire_invalide" }, 400);
  // Copie / copie cachée : adresses validées une par une (jamais de CR/LF ni de séparateur injecté).
  const ccList = addrList(body.cc);
  const bccList = addrList(body.bcc);
  if (!ccList || !bccList) return jsonRes({ error: "copie_invalide" }, 400);
  if (ccList.length > 10 || bccList.length > 10) return jsonRes({ error: "copie_trop_longue" }, 400);
  if (!subject) return jsonRes({ error: "objet_requis" }, 400);
  if (!html.trim()) return jsonRes({ error: "contenu_requis" }, 400);
  if (reaction != null && (!msgIds(body.inReplyTo)[0] || body.attachments?.length || body.forward)) {
    return jsonRes({ error: "reaction_sans_message" }, 400);
  }

  // Jeton de la boîte d'envoi : connexion de l'app (partnerships@) ou compte de service (talent@).
  const box = parseBox(body.box);
  let token: string;
  try {
    token = await boxToken(sb, box, "send");
  } catch (e) {
    const be = boxError(e);
    const detail = be.error === "google_non_connecte" ? "Reconnecte Google (avec les droits Gmail) dans l'app."
      : be.error === "talent_droit_manquant" ? "Autorise l'envoi (gmail.send) pour le compte de service dans admin.google.com." : undefined;
    return jsonRes({ error: be.error, detail }, be.status);
  }

  // Expéditeur choisi (« De : ») : revérifié dans la liste Gmail de la boîte. Fail-closed :
  // si la liste ne peut pas être lue, rien ne part (jamais un alias non vérifié).
  let from: SendAs | null = null;
  if (String(body.from ?? "").trim()) {
    let list: SendAs[];
    try {
      list = await boxSendAs(await boxToken(sb, box, "read"));
    } catch {
      return jsonRes({ error: "alias_verif_impossible", detail: "Adresse d'envoi non vérifiée (Gmail injoignable), rien n'est parti." }, 502);
    }
    const pick = pickSender(list, body.from, box);
    if ("refus" in pick) return jsonRes({ error: "alias_refuse", detail: pick.refus }, 400);
    from = pick.from;
  }

  // Pièces jointes : fichiers envoyés par l'app + celles du message transféré.
  const attachments = (Array.isArray(body.attachments) ? body.attachments : []).filter((a) => a?.contentBase64);
  if (body.forward?.messageId) {
    try {
      const fwdToken = await boxToken(sb, parseBox(body.forward.box), "read");
      attachments.push(...await originalAttachments(fwdToken, String(body.forward.messageId)));
    } catch (e) {
      const msg = (e as Error)?.message ?? "";
      if (msg === "pieces_trop_lourdes") return jsonRes({ error: "pieces_trop_lourdes" }, 413);
      if (msg === "original_introuvable") return jsonRes({ error: "original_introuvable" }, 404);
      if (e instanceof GfetchError) return jsonRes({ error: "envoi_echoue", detail: "Gmail injoignable (pièces du transfert)." }, 502);
      const be = boxError(e);
      return jsonRes({ error: be.error }, be.status);
    }
  }
  // Taille réelle ≈ 3/4 de la longueur base64.
  const attBytes = attachments.reduce((n, a) => n + Math.floor(String(a.contentBase64 ?? "").length * 0.75), 0);
  if (attBytes > ATTACH_TOTAL_MAX) return jsonRes({ error: "pieces_trop_lourdes" }, 413);

  // Un nouveau mail identique à un envoi des 3 dernières minutes ne repart pas (double toucher,
  // même brouillon envoyé deux fois : _shared/envoiDouble.ts). Pas pour une réponse dans un fil
  // ni pour une réaction. Lecture impossible : on n'empêche pas l'envoi.
  if (reaction == null && !body.threadId) {
    try {
      const { data: recents } = await sb.from("email_activity").select("contact_email, subject, created_at")
        .eq("direction", "out").eq("contact_email", to).gte("created_at", new Date(Date.now() - FENETRE_DOUBLE_MS).toISOString()).limit(20);
      if (envoiEnDouble(recents ?? [], to, texteSur(subject))) {
        return jsonRes({ error: "deja_envoye", detail: "Ce mail vient de partir à cette adresse, il n'est pas reparti." }, 409);
      }
    } catch { /* journal illisible : l'envoi continue */ }
  }

  // Construit le message MIME. Entêtes de base + threading éventuel.
  const base = [...(from ? [fromHeader(from)] : []), `To: ${to}`, `Subject: ${encSubject(subject)}`, "MIME-Version: 1.0"];
  if (ccList.length) base.push(`Cc: ${ccList.join(", ")}`);
  // Gmail retire l'entête Bcc du message livré : les destinataires ne la voient pas.
  if (bccList.length) base.push(`Bcc: ${bccList.join(", ")}`);
  // Threading : In-Reply-To = message auquel on répond ; References = chaîne du fil
  // (+ ce message en dernier). Anti-injection : CR/LF retirés, seuls les « <...> » restent.
  const irt = msgIds(body.inReplyTo)[0] ?? "";
  const refIds = msgIds(body.references);
  if (irt && !refIds.includes(irt)) refIds.push(irt);
  const refs = capRefs(refIds, 2048);
  if (irt && irt.length <= 900) base.push(`In-Reply-To: ${irt}`);
  // Lignes d'en-tête ≤ 998 caractères : la chaîne est repliée (CRLF + espace) entre deux identifiants.
  if (refs) base.push(`References: ${foldIds(refs.split(" "))}`);

  // Corps HTML en base64 (lignes de 76) : aucune ligne trop longue, accents préservés.
  // Liens suivis (docs/suivi-liens.md) : le code du destinataire s'ajoute au moment de partir.
  const pages = reaction == null ? pagesCitees(html) : [];
  const code = pages.length ? await codeSuivi(sb, to) : null;
  const htmlB64 = b64Lines(new TextEncoder().encode(code ? codeDansHtml(html, code) : html));
  let mime: string;
  if (reaction != null) {
    const boundary = "ttp_r_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    mime = [...base, reactionBody(reaction, reactor, boundary)].join("\r\n");
  } else if (attachments.length === 0) {
    mime = [...base, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", htmlB64].join("\r\n");
  } else {
    // multipart/mixed : corps HTML + chaque pièce jointe (base64).
    const boundary = "ttp_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    const lines = [
      ...base,
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      "",
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      "Content-Transfer-Encoding: base64",
      "",
      htmlB64,
    ];
    for (const a of attachments) {
      const clean = String(a.filename ?? "piece-jointe").replace(/["\r\n\\]/g, "") || "piece-jointe";
      // Nom avec accents → encodé (RFC 2047), sinon tel quel.
      const fn = /^[\x20-\x7e]*$/.test(clean) ? clean : encSubject(clean);
      const ct = String(a.mimeType || "application/octet-stream").replace(/[^\w.+\-/]/g, "") || "application/octet-stream";
      // Base64 en lignes de 76 caractères (norme MIME).
      const flat = String(a.contentBase64 ?? "").replace(/\s+/g, "");
      const chunks: string[] = [];
      for (let i = 0; i < flat.length; i += 76) chunks.push(flat.slice(i, i + 76));
      const content = chunks.join("\r\n");
      lines.push(
        `--${boundary}`,
        `Content-Type: ${ct}; name="${fn}"`,
        "Content-Transfer-Encoding: base64",
        `Content-Disposition: attachment; filename="${fn}"`,
        "",
        content,
      );
    }
    lines.push(`--${boundary}--`, "");
    mime = lines.join("\r\n");
  }
  // Envoi : 30 s max. Nouvelle tentative UNIQUEMENT sur 429 (refus net de Gmail) :
  // après un délai dépassé ou une 5xx, le mail a pu partir → jamais de doublon.
  const sendOpts = { timeoutMs: SEND_TIMEOUT_MS, retries: 2, retryStatuses: [429], retryNetwork: false };
  let url: string;
  let init: RequestInit;
  // Petit mail sans pièce jointe : envoi JSON (raw). Sinon, ou corps très lourd : envoi « upload ».
  if (attachments.length === 0 && mime.length < 3_000_000) {
    const payload: Record<string, unknown> = { raw: b64url(new TextEncoder().encode(mime)) };
    if (body.threadId) payload.threadId = body.threadId;
    url = GMAIL_SEND;
    init = {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    };
  } else {
    // Avec pièces jointes : point d'envoi « upload » de Gmail (jusqu'à 35 Mo), le mail
    // part tel quel sans être ré-encodé (évite la limite de calcul des fonctions).
    const rel = "ttp_rel_" + Date.now().toString(36);
    const meta = JSON.stringify(body.threadId ? { threadId: body.threadId } : {});
    const upload = [
      `--${rel}`, "Content-Type: application/json; charset=UTF-8", "", meta,
      `--${rel}`, "Content-Type: message/rfc822", "", mime,
      `--${rel}--`, "",
    ].join("\r\n");
    url = GMAIL_UPLOAD;
    init = {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${rel}` },
      body: upload,
    };
  }
  let r: Response;
  try {
    r = await gfetch(url, init, sendOpts);
  } catch (e) {
    const timeout = e instanceof GfetchError && e.kind === "timeout";
    return jsonRes({
      error: "envoi_echoue",
      detail: timeout ? "Délai dépassé : vérifie dans « Envoyés » avant de renvoyer." : "Gmail injoignable.",
    }, timeout ? 504 : 502);
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const detail = gmailMessage(r.status, data);
    if (r.status === 413 || (r.status === 400 && /too large/i.test(detail))) return jsonRes({ error: "pieces_trop_lourdes", detail }, 413);
    // 403 = souvent scope gmail.send absent → reconnecter avec les nouveaux droits ; 429 = quota.
    const c = classifyGmail(r.status, data, "envoi_echoue");
    return jsonRes({ error: c.error, detail }, c.status);
  }

  const id = (data as { id?: string }).id ?? null;
  const threadId = (data as { threadId?: string }).threadId ?? null;
  if (code) await noterSuivi(sb, code, pages);

  // Journal unifié (best-effort : n'échoue pas l'envoi si la table n'existe pas encore).
  // envoye_par / envoye_par_nom : qui de l'équipe a envoyé (mention « Envoyé par » de la page
  // Mails). SQL du 25/11 pas encore lancé : on journalise sans (_shared/auteurEnvoi.ts).
  try {
    // Textes du journal sans caractère nul ni moitié d'emoji seule (_shared/texteSur.ts).
    const row: Record<string, unknown> = {
      contact_email: to,
      contact_name: typeof body.contactName === "string" ? texteSur(body.contactName) : body.contactName ?? null,
      direction: "out",
      subject: texteSur(subject),
      snippet: couper(reaction != null ? `Réaction ${reaction}` : html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), 180),
      source: body.source ?? "manual",
      thread_id: threadId,
      gmail_message_id: id,
    };
    const auteur = await nomAuteur(sb, userId);
    let { error: logError } = await sb.from("email_activity").insert(auteur ? { ...row, envoye_par: auteur.id, envoye_par_nom: auteur.nom } : row);
    if (logError && auteur && colonneAuteurAbsente(logError)) ({ error: logError } = await sb.from("email_activity").insert(row));
    if (logError) console.error("gmail-send journal", logError.message);
  } catch { /* table absente / RLS : on ignore */ }

  return jsonRes({ ok: true, id, threadId, box, ...(from ? { from: from.email } : {}), ...(reaction != null ? { reaction } : {}) });
});
