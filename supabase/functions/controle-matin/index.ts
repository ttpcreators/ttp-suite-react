// ============================================================================
// controle-matin/index.ts : chaque matin vers 8 h, le serveur vérifie que tout répond.
// Demande de Marc du 13 décembre 2026 (idée 6).
// ----------------------------------------------------------------------------
// Vérifié, en parallèle, 10 secondes au plus par service :
//   • l'app : app.ttpcreators.pro/version.json ;
//   • Alfred : son connecteur (ttp-mcp) répond, et l'iMac donne son pouls (agent.agents.vu_le) ;
//   • Telegram : les bots TTP Validation et Alfred répondent (getMe) ;
//   • Instagram : le compte de l'agence se lit chez Meta (un seul appel), plus le nombre de
//     connexions de créateurs expirées, noté sans alerte ;
//   • Gmail : partnerships@ (connexion Google de l'app) et talent@ (compte de service) ;
//   • la sauvegarde du mois (monthly-backup) : pas faite, elle est relancée ici (cron seulement).
// Marc n'a un message que si l'un d'eux est en panne : alerte du groupe TTP Validation
// (_shared/validationBot.ts), sinon notification aux fondateurs. Rien n'est dit si tout va bien.
// Le dernier passage est rangé dans le blob agence (clé `controleMatin`, page Diagnostic).
// Logique pure : _shared/controleMatin.ts.
//
// Appels :
//   • pg_cron, 6 h et 7 h UTC : Authorization: Bearer <CRON_SECRET> ; seul le passage de 8 h à
//     Paris travaille (été comme hiver) ;
//   • bouton « Vérifier » de Diagnostic : JWT d'un FONDATEUR, tout de suite, sans message.
// verify_jwt = false (config.toml) : l'appel du cron n'est pas un JWT.
// ============================================================================

import { CRON_SECRET, corsHeaders, getServiceClient, timingSafeEqualStr, waitUntil } from "../_shared/google.ts";
import { readAppState } from "../_shared/appState.ts";
import { boxError, boxToken, type Box } from "../_shared/gmailBox.ts";
import { GRAPH, META_IG_ID, META_TOKEN, metaReady } from "../_shared/instagram.ts";
import { asBackupStatus, BACKUP_STATUS_KEY, derniereReussie } from "../_shared/backupStatus.ts";
import { makePayload, pushReady, sendTo } from "../_shared/push.ts";
import { envoyerAlerte } from "../_shared/validationBot.ts";
import {
  CONTROLE_MATIN_KEY, type ControleMatin, heureDuControle, messageControle, poulsAlfred, sauvegardeDuMois, type Service, verif, type Verif,
} from "../_shared/controleMatin.ts";

type Sb = ReturnType<typeof getServiceClient>;
const DELAI = 10_000;
const APP_URL = "https://app.ttpcreators.pro";

async function authorize(req: Request, sb: Sb): Promise<"cron" | "founder" | null> {
  const authz = req.headers.get("Authorization") ?? "";
  const token = authz.startsWith("Bearer ") ? authz.slice(7).trim() : "";
  if (!token) return null;
  if (timingSafeEqualStr(token, CRON_SECRET)) return "cron";
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data?.user) return null;
  const { data: prof } = await sb.from("profiles").select("role, agency_role").eq("user_id", data.user.id).maybeSingle<{ role: string; agency_role: string | null }>();
  return prof?.role === "agency" && prof.agency_role === "founder" ? "founder" : null;
}

/** Une vérification qui ne lève jamais : une erreur inattendue devient une panne. */
async function sur(service: Service, f: () => Promise<Verif>): Promise<Verif> {
  try {
    return await f();
  } catch (e) {
    const m = String((e as Error)?.message ?? e);
    return verif(service, "panne", /timeout|aborted/i.test(m) ? "pas de réponse en 10 secondes" : "injoignable");
  }
}

async function app(): Promise<Verif> {
  const r = await fetch(`${APP_URL}/version.json?t=${Date.now()}`, { signal: AbortSignal.timeout(DELAI), headers: { "cache-control": "no-cache" } });
  if (!r.ok) return verif("app", "panne", `la page répond ${r.status}`);
  const v = (await r.json().catch(() => null)) as { v?: unknown } | null;
  return typeof v?.v === "string" ? verif("app", "ok", `version ${v.v.slice(0, 7)}`) : verif("app", "panne", "réponse illisible");
}

async function alfred(sb: Sb): Promise<Verif> {
  const base = Deno.env.get("SUPABASE_URL") ?? "";
  const [connecteur, agents] = await Promise.all([
    fetch(`${base}/functions/v1/ttp-mcp/.well-known/oauth-protected-resource`, { signal: AbortSignal.timeout(DELAI) }).then((r) => r.status, () => 0),
    sb.schema("agent").from("agents").select("vu_le").or("slug.eq.talent-manager,nom.ilike.Alfred").limit(1),
  ]);
  const vu = ((agents.data as { vu_le: string | null }[] | null) ?? [])[0]?.vu_le ?? null;
  const pouls = poulsAlfred(vu, new Date());
  if (connecteur !== 200) return verif("alfred", "panne", connecteur ? `son connecteur répond ${connecteur}` : "son connecteur ne répond pas");
  return verif("alfred", pouls.ok ? "ok" : "panne", pouls.ok ? "connecteur et iMac répondent" : pouls.detail);
}

async function getMe(token: string): Promise<boolean> {
  const r = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(DELAI) });
  const j = (await r.json().catch(() => null)) as { ok?: boolean } | null;
  return r.ok && j?.ok === true;
}

async function telegram(): Promise<Verif> {
  const bots = [
    { nom: "TTP Validation", jeton: Deno.env.get("VALIDATION_BOT_TOKEN") ?? "" },
    { nom: "le bot d'Alfred", jeton: Deno.env.get("ALFRED_BOT_TOKEN") ?? "" },
  ].filter((b) => b.jeton);
  if (!bots.length) return verif("telegram", "non_regle", "aucun bot réglé");
  const muets: string[] = [];
  for (const b of bots) if (!(await getMe(b.jeton).catch(() => false))) muets.push(b.nom);
  return muets.length ? verif("telegram", "panne", `${muets.join(" et ")} ne répond pas`) : verif("telegram", "ok", bots.map((b) => b.nom).join(" et ") + " répondent");
}

async function instagram(sb: Sb): Promise<Verif> {
  const { count } = await sb.from("ig_accounts").select("creator_id", { count: "exact", head: true }).lt("expires_at", new Date().toISOString());
  const expirees = count ?? 0;
  const note = expirees ? ` · ${expirees} connexion${expirees > 1 ? "s" : ""} de créateur à refaire` : "";
  if (!metaReady()) return verif("instagram", "non_regle", `compte de l'agence pas réglé${note}`);
  const r = await fetch(`${GRAPH}/${META_IG_ID}?fields=username&access_token=${encodeURIComponent(META_TOKEN)}`, { signal: AbortSignal.timeout(DELAI) });
  const j = (await r.json().catch(() => null)) as { username?: string; error?: { code?: number } } | null;
  if (r.ok && j?.username) return verif("instagram", "ok", `compte de l'agence lu${note}`);
  const code = j?.error?.code;
  const pourquoi = code === 190 ? "jeton refusé par Meta, à refaire" : code === 4 || code === 17 || code === 32 ? "limite d'appels de Meta atteinte" : `Meta répond ${r.status}`;
  return verif("instagram", "panne", pourquoi + note);
}

async function gmail(sb: Sb, box: Box): Promise<Verif> {
  const service: Service = box === "talent" ? "gmail_talent" : "gmail_partnerships";
  let token = "";
  try {
    token = await boxToken(sb, box, "read");
  } catch (e) {
    const code = boxError(e).error;
    if (code === "talent_non_configure") return verif(service, "non_regle", "boîte pas installée");
    return verif(service, "panne", code === "google_non_connecte" ? "connexion Google à refaire" : code === "talent_droit_manquant" ? "droit de lecture manquant" : "Google refuse l'accès");
  }
  const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(DELAI) });
  return r.ok ? verif(service, "ok", "la boîte se lit") : verif(service, "panne", `Gmail répond ${r.status}`);
}

/** La sauvegarde du mois. Pas faite : relancée en arrière plan au passage du matin, jamais par le bouton. */
async function sauvegarde(sb: Sb, relance: boolean): Promise<Verif> {
  const etat = (await readAppState(sb))[BACKUP_STATUS_KEY];
  const { verif: v, relancer } = sauvegardeDuMois(etat, new Date());
  if (relancer && relance) {
    // La relance se note ici, avant de partir : si monthly-backup ne démarre même pas (mauvais déploiement,
    // secret refusé), le contrôle de demain le voit et prévient Marc au lieu de réessayer sans un mot.
    const okLe = derniereReussie(asBackupStatus(etat));
    const { error } = await sb.rpc("app_state_set", { p_key: BACKUP_STATUS_KEY, p_value: { at: new Date().toISOString(), running: true, source: "relance", ...(okLe ? { okLe } : {}) } });
    if (error) console.error("controle-matin relance", error.message);
    waitUntil(fetch(`${Deno.env.get("SUPABASE_URL") ?? ""}/functions/v1/monthly-backup`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify({ relance: true }),
    }).then((r) => r.body?.cancel()));
  }
  return v;
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("Origin"));
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const sb = getServiceClient();
  const who = await authorize(req, sb);
  if (!who) return json({ error: "unauthorized" }, 401);
  // Le cron passe à 6 h et 7 h UTC : seul celui de 8 h à Paris travaille.
  if (who === "cron" && !heureDuControle(new Date())) return json({ ok: true, saute: "pas_8h" });

  const verifs = await Promise.all([
    sur("app", app),
    sur("alfred", () => alfred(sb)),
    sur("telegram", telegram),
    sur("instagram", () => instagram(sb)),
    sur("gmail_partnerships", () => gmail(sb, "partnerships")),
    sur("gmail_talent", () => gmail(sb, "talent")),
    sur("sauvegarde", () => sauvegarde(sb, who === "cron")),
  ]);
  const resultat: ControleMatin = { at: new Date().toISOString(), source: who === "cron" ? "cron" : "manuel", verifs };
  try {
    const { error } = await sb.rpc("app_state_set", { p_key: CONTROLE_MATIN_KEY, p_value: resultat });
    if (error) console.error("controle-matin app_state_set", error.message);
  } catch (e) {
    console.error("controle-matin app_state_set", String(e).slice(0, 200));
  }

  // Un message seulement en cas de panne, et seulement au passage du matin (le bouton montre
  // le résultat à l'écran).
  const message = messageControle(verifs);
  let prevenu: "telegram" | "push" | "" = "";
  if (message && who === "cron") {
    if (await envoyerAlerte(message).catch(() => false)) prevenu = "telegram";
    else if (pushReady()) {
      const r = await sendTo(sb, { agency: true, audience: "founders" }, makePayload({ kind: "digest", title: "Contrôle du matin", body: message.replace(/^Contrôle du matin : /, ""), tag: "controle-matin", url: "/?open=view&view=diagnostique" }));
      if (r.sent) prevenu = "push";
    }
  }
  return json({ ok: true, ...resultat, prevenu });
});
