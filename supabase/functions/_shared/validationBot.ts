// ============================================================================
// _shared/validationBot.ts : parler par le bot « TTP Validation » (voir validationTelegram.ts).
// Le jeton (VALIDATION_BOT_TOKEN) et le groupe (VALIDATION_CHAT_ID) sont des secrets Supabase :
// sans eux, rien n'est posté (la proposition reste dans la page Agents, comme avant).
// ============================================================================
import { CRON_SECRET, waitUntil } from "./google.ts";
import { mapPool } from "./gfetch.ts";
import { enCours, GRACE_MS, misDeCote } from "./envoisValides.ts";
import { habiller } from "./miseEnPageTelegram.ts";
import { VALIDATION_JOURS } from "./verrouAgent.ts";
import { alerteHtml, lotDe, messageDecide, messageLot, messageProposition, type ActionGroupe, type Proposition } from "./validationTelegram.ts";

const jeton = () => Deno.env.get("VALIDATION_BOT_TOKEN") ?? "";
export const groupeValidation = () => Deno.env.get("VALIDATION_CHAT_ID") ?? "";

/** Telegram refuse au delà de 20 messages par minute dans un groupe, et dit combien attendre : jusqu'à 15 secondes, on attend. */
const PATIENCE_S = 15;

/**
 * Un appel à l'API du bot ; jamais d'exception (le jeton n'apparaît dans aucun message d'erreur). Tout texte
 * mis en forme prend ici sa dernière main (miseEnPageTelegram.ts) : le @ d'un créateur ouvre son profil.
 */
export async function apiValidation(methode: string, corps: Record<string, unknown>, reessai = true): Promise<{ ok: boolean; result?: unknown; description?: string }> {
  const t = jeton();
  if (!t) return { ok: false, description: "bot de validation non réglé" };
  try {
    const r = await fetch(`https://api.telegram.org/bot${t}/${methode}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corps.parse_mode === "HTML" && typeof corps.text === "string" ? { ...corps, text: habiller(corps.text) } : corps),
      signal: AbortSignal.timeout(8000),
    });
    const j = (await r.json().catch(() => null)) as { ok?: boolean; result?: unknown; description?: string; parameters?: { retry_after?: number } } | null;
    const attente = Number(j?.parameters?.retry_after ?? 0);
    if (r.status === 429 && reessai && attente > 0 && attente <= PATIENCE_S) {
      await new Promise((f) => setTimeout(f, attente * 1000 + 300));
      return await apiValidation(methode, corps, false);
    }
    return { ok: !!j?.ok, result: j?.result, description: j?.description ? String(j.description).slice(0, 200) : `réponse ${r.status}` };
  } catch (e) {
    return { ok: false, description: String((e as Error)?.name ?? "erreur") };
  }
}

type Sb = { schema: (s: string) => { from: (t: string) => any; rpc: (f: string, a: Record<string, unknown>) => any } };
export type LigneGroupe = ActionGroupe & { statut: string; cree_le: string; grant_id: string | null; telegram_message_id: number | null; traite_le?: string | null; valide_le?: string | null; outil?: unknown };
const COLONNES = "id, type, cible, contexte, contenu, statut, lien_spark, reporte_jusqu, traite_le, valide_le, cree_le, grant_id, telegram_message_id";
const ATTENDENT = ["a_valider", "reporte"];
const seuls = (rows: LigneGroupe[]) => rows.filter((a) => rows.filter((b) => b.telegram_message_id === a.telegram_message_id).length === 1);

/**
 * Poste une proposition dans le groupe, avec ses boutons. Renvoie l'identifiant du message
 * Telegram (gardé dans agent.actions.telegram_message_id, histoire 3), ou null s'il n'est pas parti.
 */
async function posterProposition(a: Proposition, lot: ReturnType<typeof lotDe> | null, silencieux: boolean): Promise<number | null> {
  const groupe = groupeValidation();
  if (!jeton() || !groupe) return null;
  const m = messageProposition(a, lot);
  const r = await apiValidation("sendMessage", { chat_id: groupe, text: m.text, parse_mode: "HTML", disable_web_page_preview: true, ...(silencieux ? { disable_notification: true } : {}), reply_markup: { inline_keyboard: m.boutons } });
  const id = r.ok ? Number((r.result as { message_id?: unknown } | undefined)?.message_id) : NaN;
  return Number.isFinite(id) && id > 0 ? id : null;
}

/**
 * Les mails encore à confirmer que Marc voit dans le groupe (moins de 7 jours), du plus ancien au plus
 * récent. `actions` : les autres cartes qu'il peut valider aussi, avec leur appel (`outil`).
 */
export async function mailsAConfirmer(sb: Sb, { jusqua = 0, actions = false } = {}): Promise<LigneGroupe[]> {
  let q = sb.schema("agent").from("actions").select(actions ? `${COLONNES}, outil` : COLONNES).eq("statut", "a_valider")
    .not("grant_id", "is", null).not("telegram_message_id", "is", null)
    .gte("cree_le", new Date(Date.now() - VALIDATION_JOURS * 86_400_000).toISOString());
  if (!actions) q = q.eq("type", "brouillon_mail");
  if (jusqua) q = q.lte("cree_le", new Date(jusqua).toISOString());
  const { data, error } = await q.order("cree_le").limit(100);
  return error ? [] : (data as LigneGroupe[] | null) ?? [];
}

/** Des cartes qui se suivent ne font sonner le téléphone qu'une fois (26 mails préparés d'un coup : une sonnerie). */
const SERIE_MS = 3 * 60_000;

/**
 * Montre une proposition dans le groupe et garde le numéro de son message. Sous la dernière carte
 * d'une série de mails, et sous elle seule, « Tout envoyer (N) » ; le bouton quitte la précédente.
 */
export async function annoncerProposition(sb: Sb, a: Proposition, { silencieux = false } = {}): Promise<number | null> {
  const mail = a.type === "brouillon_mail";
  const autres = mail ? (await mailsAConfirmer(sb)).filter((x) => x.id !== a.id) : [];
  const derniere = autres.at(-1);
  const suite = !!derniere && Date.now() - Date.parse(derniere.cree_le) < SERIE_MS;
  const id = await posterProposition(a, mail ? lotDe([...autres.map((x) => x.contenu), a.contenu], Date.now()) : null, silencieux || suite);
  if (!id) return null;
  await noterMessage(sb, a.id, id);
  const avant = autres.length >= 2 ? seuls(autres).at(-1) : null; // à deux, la première n'a jamais porté le bouton
  if (avant) await apiValidation("editMessageReplyMarkup", { chat_id: groupeValidation(), message_id: avant.telegram_message_id, reply_markup: { inline_keyboard: messageProposition(avant).boutons } });
  return id;
}

/** Après une décision : la dernière carte en attente annonce le bon nombre de mails (« Tout envoyer (4) »), ou plus rien. */
export async function rafraichirTout(sb: Sb): Promise<void> {
  const groupe = groupeValidation();
  if (!jeton() || !groupe) return;
  const rows = await mailsAConfirmer(sb);
  const a = seuls(rows).at(-1);
  if (!a || a.id !== rows.at(-1)?.id) return;
  await apiValidation("editMessageReplyMarkup", { chat_id: groupe, message_id: a.telegram_message_id, reply_markup: { inline_keyboard: messageProposition(a, lotDe(rows.map((x) => x.contenu), Date.now())).boutons } });
}

/** Enlève des messages du groupe. Trop vieux pour Telegram (48 h) : ils restent, sans boutons. */
export async function effacerMessages(ids: (number | null | undefined)[]): Promise<void> {
  const groupe = groupeValidation();
  const l = [...new Set(ids.filter((x): x is number => !!x))];
  if (!jeton() || !groupe || !l.length) return;
  if ((await apiValidation("deleteMessages", { chat_id: groupe, message_ids: l.slice(0, 100) })).ok) return;
  // Un par un, c'est long : en tâche de fond, Marc a déjà sa réponse.
  waitUntil((async () => {
    for (const id of l.slice(0, 60)) {
      if (!(await apiValidation("deleteMessage", { chat_id: groupe, message_id: id })).ok) {
        await apiValidation("editMessageReplyMarkup", { chat_id: groupe, message_id: id, reply_markup: { inline_keyboard: [] } });
      }
    }
  })());
}

/** Les messages que ces lignes viennent de quitter : effacés s'ils ne montrent plus rien, sinon remis à jour. */
async function rangerMessages(sb: Sb, ids: (number | null)[]): Promise<void> {
  const l = [...new Set(ids.filter((x): x is number => !!x))];
  if (!l.length) return;
  const { data } = await sb.schema("agent").from("actions").select("telegram_message_id").in("telegram_message_id", l).limit(300);
  const encore = new Set(((data as { telegram_message_id: number }[] | null) ?? []).map((r) => Number(r.telegram_message_id)));
  await effacerMessages(l.filter((x) => !encore.has(x)));
  // Un récapitulatif qui n'a plus qu'un mail en attente redevient sa carte, avec tous ses boutons.
  for (const m of encore) await majMessageGroupe(sb, m, { complet: true });
}

/** Ces mails passent dans un même message du groupe (récapitulatif ou envoi groupé) ; les anciens messages sont rangés. */
export async function regrouper(sb: Sb, rows: Pick<LigneGroupe, "id" | "telegram_message_id">[], messageId: number): Promise<void> {
  await sb.schema("agent").from("actions").update({ telegram_message_id: messageId }).in("id", rows.map((r) => r.id));
  await rangerMessages(sb, rows.map((r) => r.telegram_message_id).filter((x) => x !== messageId));
}

/**
 * « 5 mails à confirmer », une ligne chacun, avec « Tout envoyer (5) » : un seul message à la place des
 * cartes qui ont glissé dans la discussion. Renvoie son numéro, ou null s'il n'est pas parti.
 */
export async function posterRecap(sb: Sb, rows: LigneGroupe[], { silencieux = false } = {}): Promise<number | null> {
  const groupe = groupeValidation();
  if (!jeton() || !groupe || rows.length < 2) return null;
  const m = messageLot(rows);
  const r = await apiValidation("sendMessage", { chat_id: groupe, text: m.text, parse_mode: "HTML", disable_web_page_preview: true, ...(silencieux ? { disable_notification: true } : {}), reply_markup: { inline_keyboard: m.boutons } });
  const id = r.ok ? Number((r.result as { message_id?: unknown } | undefined)?.message_id) : NaN;
  if (!Number.isFinite(id) || id <= 0) return null;
  await regrouper(sb, rows, id);
  return id;
}

/** Ce que montre un message du groupe et qui attend encore Marc (pas ce qu'il a remis à plus tard). */
export async function enAttenteDans(sb: Sb, messageId: number): Promise<LigneGroupe[]> {
  const { data } = await sb.schema("agent").from("actions").select(COLONNES).eq("telegram_message_id", messageId).in("statut", ATTENDENT).order("cree_le").limit(100);
  return ((data as LigneGroupe[] | null) ?? []).filter((a) => !misDeCote(a, Date.now()));
}

/** « Les relire une par une » : ces mails quittent le récapitulatif et reprennent chacun leur carte (8 à la fois, sans sonner). */
export async function deplier(sb: Sb, messageId: number, max = 8): Promise<number> {
  let n = 0;
  for (const a of (await enAttenteDans(sb, messageId)).slice(0, max)) {
    const id = await posterProposition(a, null, true);
    if (!id) break; // Telegram refuse : le récapitulatif garde le reste
    await noterMessage(sb, a.id, id);
    n++;
  }
  if (n) {
    await rangerMessages(sb, [messageId]);
    await rafraichirTout(sb);
  }
  return n;
}

// ── La décision de Marc, et ce qu'elle déclenche ────────────────────────────────────────────

export type Reponse = { ok?: boolean; statut?: string; raison?: string } | null;

/** La décision de Marc, écrite par la base, qui refait tous ses contrôles (agent.valider_par_telegram). null : erreur. */
export async function decider(sb: Sb, action: string, valider: boolean): Promise<Reponse> {
  const { data, error } = await sb.schema("agent").rpc("valider_par_telegram", { p_action: action, p_valider: valider, p_compte: Deno.env.get("VALIDATION_COMPTE_ID") ?? "" });
  if (error) console.error(`validation : ${String(error.message).slice(0, 160)}`);
  return error ? null : (data as Reponse);
}

/**
 * Marc valide plusieurs mails d'un coup (« Tout envoyer », ou son ordre en vocal) : chacun passe par la
 * même fonction de la base que « Confirmer ». Ils se retrouvent dans un seul message, `messageId` (celui
 * du bouton touché) ou un nouveau, et les autres cartes quittent le groupe. `jusqua` : l'heure choisie.
 */
export async function validerPlusieurs(sb: Sb, rows: LigneGroupe[], messageId: number | null = null, jusqua: string | null = null): Promise<{ valides: LigneGroupe[]; refus: number }> {
  if (!rows.length) return { valides: [], refus: 0 };
  const actions = () => sb.schema("agent").from("actions");
  const rendre = async (l: LigneGroupe[]) => {
    for (const r of l) if (r.telegram_message_id) await actions().update({ telegram_message_id: r.telegram_message_id }).eq("id", r.id).is("telegram_message_id", null);
  };
  // Leur numéro de message est retiré d'abord : la base réveille /maj à chaque décision, et 26 cartes
  // corrigées une à une, Telegram les refuse. Une vieille heure de report ne retarde pas l'envoi.
  const { error } = await actions().update({ telegram_message_id: null, reporte_jusqu: jusqua }).in("id", rows.map((r) => r.id)).in("statut", ATTENDENT);
  // « Demain 9 h » pas écrit : validés quand même, ils partiraient tout de suite.
  if (error && jusqua) {
    await rendre(rows);
    return { valides: [], refus: rows.length };
  }
  const reponses = await mapPool(rows, 6, (r) => decider(sb, r.id, true));
  const valides = rows.filter((_, i) => reponses[i]?.ok).map((r) => ({ ...r, statut: "valide", reporte_jusqu: jusqua }));
  const refusees = rows.filter((_, i) => !reponses[i]?.ok);
  if (jusqua && refusees.length) await actions().update({ reporte_jusqu: null }).in("id", refusees.map((r) => r.id)).in("statut", ATTENDENT);
  await rendre(refusees);
  if (messageId && valides.length) await regrouper(sb, valides, messageId);
  else if (valides.length && !(await posterRecap(sb, valides, { silencieux: true }))) await rendre(valides); // un seul mail, ou Telegram muet : chacun garde sa carte
  for (const m of new Set([messageId, ...(messageId ? [] : valides.length === 1 ? [valides[0].telegram_message_id] : [])])) if (m) await majMessageGroupe(sb, m);
  return { valides, refus: rows.length - valides.length };
}

const PARTENT = ["valide", "envoye"];

/**
 * « Annuler », ou « stop » : ce qui est validé et pas encore parti attend de nouveau sa décision, avec ses
 * boutons. Ce qui part à cet instant (la ligne est prise) ne se rattrape plus : compté dans `tropTard`.
 * La prospection validée attend dans sa file (programmer_envoi a déjà servi sa validation) : elle en sort.
 * `viser` : ce que son « stop » désigne, parmi tout ce qu'il vient de valider.
 */
export async function annulerValidations(sb: Sb, ou: { message: number } | { action: string } | { depuis: number }, viser: (l: LigneGroupe[]) => LigneGroupe[] = (l) => l): Promise<{ annules: LigneGroupe[]; tropTard: number }> {
  const actions = () => sb.schema("agent").from("actions"), file = () => sb.schema("public").from("envoi_file");
  const q = actions().select(`${COLONNES}, outil`).in("statut", PARTENT);
  const { data } = await ("message" in ou ? q.eq("telegram_message_id", ou.message) : "action" in ou ? q.eq("id", ou.action) : q.not("grant_id", "is", null).gte("valide_le", new Date(ou.depuis).toISOString())).limit(100);
  const rows = viser((data as LigneGroupe[] | null) ?? []);
  const parties = rows.filter((r) => r.statut === "envoye").map((r) => r.id);
  const { data: prevus } = parties.length ? await file().select("id, proposition").in("proposition", parties).eq("statut", "en_attente").limit(200) : { data: [] };
  const attente = new Map(((prevus as { id: string; proposition: string }[] | null) ?? []).map((l) => [l.proposition, l.id]));
  const annules: LigneGroupe[] = [];
  for (const r of rows) {
    const prevu = attente.get(r.id);
    if (r.statut === "envoye" ? !prevu : enCours(r, Date.now())) continue;
    if (prevu) {
      const { data: retiree } = await file().update({ statut: "annule", erreur: "arrêté par Marc" }).eq("id", prevu).eq("statut", "en_attente").select("id");
      if (!(retiree as unknown[] | null)?.length) continue;
    }
    // La ligne telle qu'on vient de la lire : prise entre temps par l'envoi, elle n'est plus à nous.
    const maj = actions().update({ statut: "a_valider", reporte_jusqu: null }).eq("id", r.id).eq("statut", r.statut);
    const { data: reprise } = await (prevu ? maj : r.traite_le ? maj.eq("traite_le", r.traite_le) : maj.is("traite_le", null)).select("id");
    if (prevu || (reprise as unknown[] | null)?.length) annules.push(r);
  }
  for (const m of new Set(annules.length ? rows.map((r) => Number(r.telegram_message_id) || 0) : [])) if (m) await majMessageGroupe(sb, m, { complet: true });
  if (annules.length) await rafraichirTout(sb);
  return { annules, tropTard: rows.length - annules.length };
}

/**
 * Réveille l'envoi (ttp-mcp, /envois-valides) une fois passées les 20 secondes d'« Annuler ». Raté : le
 * passage de chaque minute (/file-envoi) s'en charge.
 */
export function reveillerEnvois(): void {
  waitUntil((async () => {
    await new Promise((f) => setTimeout(f, GRACE_MS + 500));
    await fetch(`${Deno.env.get("SUPABASE_URL") ?? ""}/functions/v1/ttp-mcp/envois-valides`, {
      method: "POST", headers: { Authorization: `Bearer ${CRON_SECRET}` }, signal: AbortSignal.timeout(10_000),
    }).catch(() => {});
  })());
}

// ---------------------------------------------------------------------------------------------
// Histoire 3 : le message du groupe suit l'état de la proposition, par n'importe quel chemin.
// La base garde l'identifiant du message (SQL 2026-12-05-validation-message-id) et réveille la
// route /maj quand le statut quitte « a_valider ». Depuis le 1er janvier 2027, le message garde son
// numéro après la décision : le même passe de « Envoi en cours » à « Envoyé », et plusieurs mails
// peuvent partager un seul message (récapitulatif, envoi groupé). Sans la colonne (SQL pas encore
// lancé), toutes ces fonctions ne font rien et ne cassent rien.
// ---------------------------------------------------------------------------------------------

/**
 * Remontre une carte qui attend toujours : le nouveau message d'abord, puis l'ancien effacé (deux
 * messages pour une même carte, c'est un bouton de trop). Vrai si la carte est repartie.
 */
export async function remontrerCarte(sb: Sb, a: LigneGroupe, o: { silencieux?: boolean } = {}): Promise<boolean> {
  if (!(await annoncerProposition(sb, a, o))) return false;
  await rangerMessages(sb, [a.telegram_message_id]);
  return true;
}

/**
 * Des cartes qu'Alfred retire lui même (statut déjà « écarté »). Remplacées par une nouvelle version, elles
 * quittent le groupe : jamais deux cartes pour le même mail. Sinon, une ligne dit pourquoi.
 */
export async function retirerCartes(sb: Sb, ids: string[], raison = ""): Promise<void> {
  const groupe = groupeValidation();
  if (!jeton() || !groupe || !ids.length) return;
  const { data } = await sb.schema("agent").from("actions").select(COLONNES).in("id", ids).not("telegram_message_id", "is", null);
  const rows = (data as LigneGroupe[] | null) ?? [];
  if (!rows.length) return;
  await sb.schema("agent").from("actions").update({ telegram_message_id: null }).in("id", rows.map((r) => r.id));
  const { data: reste } = await sb.schema("agent").from("actions").select("telegram_message_id").in("telegram_message_id", rows.map((r) => r.telegram_message_id)).limit(300);
  const partages = new Set(((reste as { telegram_message_id: number }[] | null) ?? []).map((r) => Number(r.telegram_message_id)));
  for (const r of rows) {
    if (!raison || partages.has(Number(r.telegram_message_id))) continue;
    const m = messageDecide(r, { retire: raison });
    if (m) await apiValidation("editMessageText", { chat_id: groupe, message_id: r.telegram_message_id, text: m.text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: { inline_keyboard: [] } });
  }
  await rangerMessages(sb, rows.map((r) => r.telegram_message_id).filter((m) => !raison || partages.has(Number(m))));
  await rafraichirTout(sb);
}

/** Garde l'identifiant du message posté pour une proposition. */
export async function noterMessage(sb: Sb, action: string, messageId: number | null): Promise<void> {
  if (!messageId) return;
  try {
    await sb.schema("agent").from("actions").update({ telegram_message_id: messageId }).eq("id", action);
  } catch { /* colonne absente : rien */ }
}

/**
 * Prend en charge le message d'une proposition (un clic qui met son message à jour lui même) :
 * renvoie son identifiant et l'efface, pour que /maj ne repasse pas derrière. Null sinon.
 */
export async function prendreMessage(sb: Sb, action: string): Promise<number | null> {
  try {
    const db = sb.schema("agent").from("actions");
    const { data, error } = await db.select("telegram_message_id").eq("id", action).maybeSingle();
    const id = error ? null : Number((data as { telegram_message_id?: unknown } | null)?.telegram_message_id) || null;
    if (!id) return null;
    await sb.schema("agent").from("actions").update({ telegram_message_id: null }).eq("id", action).eq("telegram_message_id", id);
    return id;
  } catch {
    return null;
  }
}

/** Rend l'identifiant pris par prendreMessage quand le clic n'a rien changé (la proposition attend encore). */
export async function rendreMessage(sb: Sb, action: string, messageId: number | null): Promise<void> {
  if (!messageId) return;
  try {
    await sb.schema("agent").from("actions").update({ telegram_message_id: messageId }).eq("id", action).eq("statut", "a_valider").is("telegram_message_id", null);
  } catch { /* rien */ }
}

/**
 * Remet un message du groupe à jour depuis la base : une carte (une proposition), ou un message qui en
 * montre plusieurs. `raisons` : pourquoi un mail validé n'est pas encore parti. `complet` : une carte
 * redevenue « à confirmer » (envoi annulé) reprend son texte et tous ses boutons. Telegram refuse, ou
 * le texte n'a pas changé : on ignore, l'état reste juste dans l'app.
 */
export async function majMessageGroupe(sb: Sb, messageId: number | null, { raisons = new Map<string, string>(), complet = false } = {}): Promise<"modifie" | "refuse" | "rien"> {
  const groupe = groupeValidation();
  if (!jeton() || !groupe || !messageId) return "rien";
  const { data, error } = await sb.schema("agent").from("actions").select(COLONNES).eq("telegram_message_id", messageId).order("cree_le").limit(100);
  const rows = error ? [] : (data as LigneGroupe[] | null) ?? [];
  if (!rows.length) return "rien";
  const attend = complet && rows.length === 1 && ["a_valider", "reporte"].includes(rows[0].statut);
  const m = rows.length > 1 ? messageLot(rows, { raisons }) : attend ? messageProposition(rows[0]) : messageDecide(rows[0], { raison: raisons.get(rows[0].id) ?? "" });
  if (!m) return "rien"; // la carte attend encore : ses boutons restent
  const r = await apiValidation("editMessageText", { chat_id: groupe, message_id: messageId, text: m.text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: { inline_keyboard: m.boutons } });
  return r.ok || /not modified/i.test(r.description ?? "") ? "modifie" : "refuse";
}

/** Route /maj : le message du groupe de cette proposition, remis à jour. */
export async function majMessage(sb: Sb, action: string): Promise<"modifie" | "refuse" | "rien"> {
  const { data, error } = await sb.schema("agent").from("actions").select("telegram_message_id").eq("id", action).maybeSingle();
  return error ? "rien" : await majMessageGroupe(sb, Number((data as { telegram_message_id?: unknown } | null)?.telegram_message_id) || null);
}

/**
 * Une alerte du serveur pour Marc (paiement, deal signé, mail en erreur, Alfred hors ligne,
 * réservation) : dans le groupe par TTP Validation, sinon (bot pas réglé) dans la discussion
 * privée avec le bot d'Alfred, comme avant. Une icône, le titre en gras, tout échappé (alerteHtml).
 * `muette` : elle arrive sans sonner, pour ce qui part en pleine nuit et peut attendre le réveil.
 * Vrai si elle est partie.
 */
export async function envoyerAlerte(texte: string, o: { muette?: boolean } = {}): Promise<boolean> {
  const t = alerteHtml(String(texte ?? "").slice(0, 3500));
  if (!t.trim()) return false;
  const groupe = groupeValidation();
  if (jeton() && groupe) {
    const r = await apiValidation("sendMessage", { chat_id: groupe, text: t, parse_mode: "HTML", disable_web_page_preview: true, disable_notification: !!o.muette });
    if (r.ok) return true;
  }
  const bot = Deno.env.get("ALFRED_BOT_TOKEN") ?? "";
  const chat = Deno.env.get("TELEGRAM_CHAT_ID") ?? "";
  if (!bot || !chat) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${bot}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: habiller(t), parse_mode: "HTML", disable_web_page_preview: true, disable_notification: !!o.muette }),
      signal: AbortSignal.timeout(6000),
    });
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * Vide le carnet des alertes (agent.alertes_telegram, SQL 2026-11-29-alertes-telegram) : chaque
 * alerte est prise une seule fois (envoye_le posé avant l'envoi), et remise en attente si
 * Telegram échoue (5 essais au plus, alertes de moins d'un jour). Renvoie le nombre envoyé.
 */
export async function viderAlertes(sb: Sb, max = 20): Promise<number> {
  const db = sb.schema("agent");
  const depuis = new Date(Date.now() - 86_400_000).toISOString();
  const { data, error } = await db.from("alertes_telegram").select("id, texte, essais").is("envoye_le", null).lt("essais", 5).gte("cree_le", depuis).order("cree_le").limit(max);
  if (error || !Array.isArray(data)) return 0;
  let n = 0;
  for (const a of data as { id: string; texte: string; essais: number }[]) {
    const { data: pris } = await db.from("alertes_telegram").update({ envoye_le: new Date().toISOString() }).eq("id", a.id).is("envoye_le", null).select("id");
    if (!Array.isArray(pris) || !pris.length) continue; // prise par un autre appel
    if (await envoyerAlerte(a.texte)) n++;
    else await db.from("alertes_telegram").update({ envoye_le: null, essais: (a.essais ?? 0) + 1 }).eq("id", a.id);
  }
  return n;
}
