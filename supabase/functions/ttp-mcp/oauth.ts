// ============================================================================
// ttp-mcp/oauth.ts : connexion d'un assistant IA à TTP Suite (OAuth 2.1 + PKCE S256).
// ----------------------------------------------------------------------------
//   • L'assistant s'enregistre tout seul (/register, enregistrement dynamique RFC 7591),
//     uniquement avec des adresses de retour connues : Claude (claude.ai / claude.com),
//     ChatGPT (ses deux rappels officiels de connecteur seulement, depuis le 2026-11-27) ou
//     locales (Claude Code, agents sur l'ordinateur) : _shared/oauthRetour.ts. Chaque membre
//     de l'agence se connecte avec SON compte : ses droits s'appliquent (fondateur = accès complet).
//   • La page « Autoriser Claude » (app.ttpcreators.pro/connecteur/) envoie le compte
//     TTP Suite connecté (/authorize/approve) : on crée une connexion (mcp_grants) et un
//     code à usage unique (10 min). La page montre l'adresse de retour réelle, pas
//     seulement le nom que l'application se donne.
//   • Connexion « agent autonome » (case cochée sur la page, colonne mcp_grants.agent,
//     SQL 2026-11-27-securite-alfred) : ses envois et ses actions irréversibles attendent une
//     validation faite dans l'app (verrou.ts). Les autres connexions ne changent pas.
//   • /token échange le code (vérification PKCE) contre un jeton d'accès (1 h) et un
//     jeton de renouvellement (60 j, remplacé à chaque usage). Tout est stocké haché.
//   • Une connexion coupée dans Paramètres (revoked_at) invalide tous ses jetons.
//   • Depuis le 2026-11-28 : chaque nouvelle connexion prévient les fondateurs (push et
//     Telegram) ; un jeton de renouvellement déjà remplacé, présenté de nouveau, coupe toute
//     la connexion ; les enregistrements jamais utilisés partent au bout d'1 h, 20 au plus
//     par heure et par adresse IP (si l'appelant donne l'IP, colonne mcp_clients.ip_hash du
//     SQL 2026-11-28-comptes-connexions-claude) ; les jetons expirés sont effacés au passage.
//     Un changement de mot de passe ou une récupération coupe les connexions du compte
//     (déclencheur du même SQL, et l'app le fait aussi).
//   • Depuis le 2026-12-30 : un assistant sans page d'accord (Muse) entre avec une clé créée par un
//     fondateur (/cle, creerCle) : toujours une connexion d'agent, avec les mêmes verrous et la
//     même coupure (_shared/cleAgent.ts).
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { CLE_JOURS, clientDeCle, idClientDeCle, nomDeCle, PREFIXE_CLE, prolongation } from "../_shared/cleAgent.ts";
import { adresseRetourAutorisee, alerteNouvelleCle, alerteNouvelleConnexion, reutilisationSuspecte } from "../_shared/oauthRetour.ts";
import { makePayload, pushReady, sendTo } from "../_shared/push.ts";
import { couper } from "../_shared/texteSur.ts";

export const FN_URL = "https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/ttp-mcp";
export const ISSUER = "https://app.ttpcreators.pro";
export const AUTHORIZE_URL = `${ISSUER}/connecteur/`;
const ACCESS_TTL = 3600; // s
const REFRESH_TTL = 60 * 86400; // s
const CODE_TTL = 10 * 60; // s
/** Enregistrement jamais utilisé (aucune connexion) : effacé au bout d'1 h. */
const CLIENT_SANS_CONNEXION_MS = 3600_000;
/** Enregistrements par heure et par adresse IP. */
const INSCRIPTIONS_PAR_IP = 20;

export type Ctx = {
  userId: string; grantId: string; founder: boolean; name: string;
  /** Connexion d'un agent autonome (Alfred) : envois et actions irréversibles validés dans l'app (verrou.ts). */
  agent: boolean;
  /** Le nom d'un second agent, entré avec une clé (Muse) ; absent pour Alfred et pour Claude. */
  nomAgent?: string | null;
  /**
   * Seul compte dont la validation compte pour cette connexion (mcp_grants.valideur, réglé dans
   * Paramètres › Connexions Claude, SQL 2026-11-27-verrou-connexions) ; null = tout compte agence.
   */
  valideur?: string | null;
  /** Pour un agent : brouillon → date de sa validation dans la page Agents (posé par verrou.ts). */
  validations?: Record<string, string>;
  /** Pour un agent : brouillon → id de la proposition validée (posé par verrou.ts, relu avant l'envoi de la file). */
  propositions?: Record<string, string>;
  /** Pour un agent : brouillon → id du message Gmail relu par le verrou (l'envoi s'arrête s'il a changé depuis). */
  messages?: Record<string, string>;
  /** Pour un agent : cet appel exact a été validé dans la page Agents (validation consommée par verrou.ts). */
  appelValide?: boolean;
  /** Pour un agent : le compte qui a validé cet appel (posé par verrou.ts ; signer_document prend SA signature). */
  validePar?: string;
  /** L'appel validé est fait par le serveur lui même (envoisValides.ts) : rien à relire ni à recommencer côté agent. */
  parServeur?: boolean;
};

const enc = new TextEncoder();
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export async function sha256hex(s: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)));
  return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256b64url(s: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s))));
}
const randomToken = (prefix: string) => prefix + b64url(crypto.getRandomValues(new Uint8Array(32)));
const inSeconds = (s: number) => new Date(Date.now() + s * 1000).toISOString();

/** Adresses de retour acceptées : Claude (web, ordinateur, téléphone), ChatGPT (rappels officiels), et les agents en local. */
export const allowedRedirect = adresseRetourAutorisee;

export function asMetadata() {
  return {
    issuer: ISSUER,
    authorization_endpoint: AUTHORIZE_URL,
    token_endpoint: `${FN_URL}/token`,
    registration_endpoint: `${FN_URL}/register`,
    revocation_endpoint: `${FN_URL}/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    scopes_supported: ["ttp"],
    service_documentation: `${ISSUER}/`,
  };
}

export function resourceMetadata() {
  return {
    resource: FN_URL,
    authorization_servers: [ISSUER],
    scopes_supported: ["ttp"],
    bearer_methods_supported: ["header"],
    resource_name: "TTP Suite",
  };
}

type Json = Record<string, unknown>;
type Out = { status: number; body: Json };
const oauthErr = (error: string, description: string, status = 400): Out => ({ status, body: { error, error_description: description } });

/** Colonne absente (SQL pas encore lancé) : on fait sans. */
const colonneAbsente = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === "42703" || e.code === "PGRST204" || /ip_hash/.test(String(e.message ?? "")));

/** Empreinte de l'adresse IP (jamais l'adresse elle même), salée par un secret du serveur. */
async function empreinteIp(ip: string): Promise<string | null> {
  const v = ip.trim();
  if (!v) return null;
  return (await sha256hex(`${Deno.env.get("STATE_SIGNING_SECRET") ?? ""}|mcp-register|${v}`)).slice(0, 32);
}

// ── Enregistrement dynamique ────────────────────────────────────────────────
/** `ip` : adresse de l'appelant (en-tête x-forwarded-for, premier élément), quand index.ts la donne. */
export async function register(sb: SupabaseClient, body: Json, ip = ""): Promise<Out> {
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(String) : [];
  if (!uris.length || uris.length > 10 || !uris.every(allowedRedirect)) {
    return oauthErr("invalid_redirect_uri", "Adresse de retour non autorisée (Claude, rappel officiel de ChatGPT ou agent sur l'ordinateur uniquement).");
  }
  // Ménage : les enregistrements de plus d'1 h jamais utilisés (aucune connexion)
  // ne doivent pas remplir le plafond et bloquer les vraies connexions.
  const { data: used } = await sb.from("mcp_grants").select("client_id").not("client_id", "is", null);
  const keep = [...new Set(((used as { client_id: string }[] | null) ?? []).map((g) => g.client_id))];
  let purge = sb.from("mcp_clients").delete().lt("created_at", new Date(Date.now() - CLIENT_SANS_CONNEXION_MS).toISOString());
  if (keep.length) purge = purge.not("client_id", "in", `(${keep.map((k) => JSON.stringify(k)).join(",")})`);
  await purge.then(() => {}, () => {});
  const { count } = await sb.from("mcp_clients").select("client_id", { count: "exact", head: true });
  if ((count ?? 0) > 1000) return oauthErr("temporarily_unavailable", "Trop d'enregistrements.", 429);
  // 20 enregistrements par heure et par adresse IP (colonne absente : plafond global seul).
  const ipHash = await empreinteIp(ip);
  let avecIp = !!ipHash;
  if (ipHash) {
    const { count: parIp, error: ipErr } = await sb.from("mcp_clients").select("client_id", { count: "exact", head: true })
      .eq("ip_hash", ipHash).gt("created_at", new Date(Date.now() - 3600_000).toISOString());
    if (colonneAbsente(ipErr)) avecIp = false;
    else if ((parIp ?? 0) >= INSCRIPTIONS_PAR_IP) return oauthErr("temporarily_unavailable", "Trop d'enregistrements depuis cette adresse, réessaie dans une heure.", 429);
  }
  const method = ["client_secret_post", "client_secret_basic"].includes(String(body.token_endpoint_auth_method)) ? String(body.token_endpoint_auth_method) : "none";
  const clientId = "ttpc_" + b64url(crypto.getRandomValues(new Uint8Array(16)));
  const secret = method === "none" ? null : randomToken("ttps_");
  // Coupé sans casser d'emoji : une moitié seule ferait refuser l'inscription (_shared/texteSur.ts).
  const name = couper(String(body.client_name ?? "Claude"), 80);
  const ligne = { client_id: clientId, client_name: name, redirect_uris: uris, secret_hash: secret ? await sha256hex(secret) : null };
  let { error } = await sb.from("mcp_clients").insert(avecIp ? { ...ligne, ip_hash: ipHash } : ligne);
  if (avecIp && colonneAbsente(error)) ({ error } = await sb.from("mcp_clients").insert(ligne));
  if (error) return oauthErr("server_error", "Enregistrement impossible.", 500);
  return {
    status: 201,
    body: {
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name,
      redirect_uris: uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: method,
      ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
    },
  };
}

type ClientRow = { client_id: string; client_name: string | null; redirect_uris: string[]; secret_hash: string | null };
async function clientOf(sb: SupabaseClient, id: string): Promise<ClientRow | null> {
  if (!id) return null;
  const { data } = await sb.from("mcp_clients").select("client_id, client_name, redirect_uris, secret_hash").eq("client_id", id).maybeSingle<ClientRow>();
  return data ?? null;
}

/** La colonne mcp_grants.agent existe (SQL 2026-11-27-securite-alfred lancé). */
async function agentPossible(sb: SupabaseClient): Promise<boolean> {
  const { error } = await sb.from("mcp_grants").select("agent").limit(1);
  return !error;
}

/**
 * Page « Autoriser » : le client et son adresse de retour sont-ils valides ? L'adresse est
 * revérifiée avec les règles du jour (un client enregistré avant un durcissement n'y échappe pas).
 * `client_name` est le nom que l'application s'est donné : la page affiche aussi l'adresse de retour.
 */
export async function check(sb: SupabaseClient, body: Json): Promise<Out> {
  const c = await clientOf(sb, String(body.client_id ?? ""));
  if (!c) return oauthErr("invalid_client", "Connexion inconnue : relance la connexion depuis Claude.");
  const redirect = String(body.redirect_uri ?? "");
  if (!c.redirect_uris.includes(redirect) || !allowedRedirect(redirect)) return oauthErr("invalid_request", "Adresse de retour inattendue.");
  return { status: 200, body: { ok: true, client_name: c.client_name ?? "Claude", agent_possible: await agentPossible(sb) } };
}

/** Accord donné par un compte agence connecté (jeton de session Supabase). */
export async function approve(sb: SupabaseClient, jwt: string, body: Json): Promise<Out> {
  const { data: u, error: ue } = await sb.auth.getUser(jwt);
  if (ue || !u?.user) return oauthErr("access_denied", "Session expirée : reconnecte-toi.", 401);
  const { data: prof } = await sb.from("profiles").select("role").eq("user_id", u.user.id).maybeSingle<{ role: string }>();
  if (prof?.role !== "agency") return oauthErr("access_denied", "Réservé aux comptes de l'agence.", 403);
  const c = await clientOf(sb, String(body.client_id ?? ""));
  const redirect = String(body.redirect_uri ?? "");
  if (!c) return oauthErr("invalid_client", "Connexion inconnue : relance la connexion depuis Claude.");
  if (!c.redirect_uris.includes(redirect) || !allowedRedirect(redirect)) return oauthErr("invalid_request", "Adresse de retour inattendue.");
  const challenge = String(body.code_challenge ?? "");
  if (String(body.code_challenge_method ?? "") !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) {
    return oauthErr("invalid_request", "PKCE S256 obligatoire.");
  }
  // Connexion d'un agent autonome (case cochée sur la page d'accord) : jamais créée sans la
  // colonne qui la marque, sinon l'agent aurait un accès sans verrou en croyant en avoir un.
  const agent = body.agent === true;
  const { data: grant, error: ge } = await sb.from("mcp_grants").insert({ user_id: u.user.id, client_id: c.client_id, client_name: c.client_name ?? "Claude", ...(agent ? { agent: true } : {}) }).select("id").single<{ id: string }>();
  if (ge || !grant) {
    return agent
      ? oauthErr("server_error", "Connexion d'agent impossible pour l'instant (SQL 2026-11-27-securite-alfred pas encore lancé) : rien n'a été créé.", 500)
      : oauthErr("server_error", "Connexion impossible, réessaie.", 500);
  }
  const code = randomToken("ttpcode_");
  const { error: ce } = await sb.from("mcp_codes").insert({
    code_hash: await sha256hex(code), grant_id: grant.id, client_id: c.client_id, redirect_uri: redirect, code_challenge: challenge, expires_at: inSeconds(CODE_TTL),
  });
  if (ce) return oauthErr("server_error", "Connexion impossible, réessaie.", 500);
  await prevenirFondateurs(sb, u.user.id, (nom) => alerteNouvelleConnexion(nom, redirect, agent));
  const url = new URL(redirect);
  url.searchParams.set("code", code);
  if (body.state) url.searchParams.set("state", String(body.state));
  url.searchParams.set("iss", ISSUER);
  return { status: 200, body: { redirect: url.toString(), agent } };
}

/**
 * Nouvelle connexion : push aux fondateurs et message Telegram (bot d'Alfred, secrets
 * ALFRED_BOT_TOKEN et TELEGRAM_CHAT_ID, comme agent-watchdog). Au mieux : un échec
 * n'empêche jamais la connexion, et l'attente est bornée.
 */
async function prevenirFondateurs(sb: SupabaseClient, userId: string, alerte: (nom: string) => { titre: string; texte: string }): Promise<void> {
  try {
    const { data: p } = await sb.from("profiles").select("display_name").eq("user_id", userId).maybeSingle<{ display_name: string | null }>();
    const a = alerte(p?.display_name ?? "");
    const envois: Promise<unknown>[] = [];
    if (pushReady()) {
      envois.push(sendTo(sb as unknown as Parameters<typeof sendTo>[0], { agency: true, audience: "founders" }, makePayload({ kind: "digest", title: a.titre, body: a.texte, tag: "connexion-claude", url: "/?open=view&view=parametres" })));
    }
    const bot = Deno.env.get("ALFRED_BOT_TOKEN") ?? "";
    const chat = Deno.env.get("TELEGRAM_CHAT_ID") ?? "";
    if (bot && chat) {
      envois.push(fetch(`https://api.telegram.org/bot${bot}/sendMessage`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chat, text: `🔐 ${a.titre} : ${a.texte}` }), signal: AbortSignal.timeout(4000),
      }));
    }
    await Promise.race([Promise.allSettled(envois), new Promise((r) => setTimeout(r, 5000))]);
  } catch (e) {
    console.warn("ttp-mcp: alerte de nouvelle connexion non envoyée", e);
  }
}

/**
 * Clé d'un second agent (Muse), créée par un fondateur connecté : { nom } → { cle }, montrée une
 * seule fois. Toujours une connexion d'agent. Une nouvelle clé du même nom remplace l'ancienne,
 * coupée seulement une fois la nouvelle enregistrée.
 */
export async function creerCle(sb: SupabaseClient, jwt: string, body: Json): Promise<Out> {
  const { data: u, error: ue } = await sb.auth.getUser(jwt);
  if (ue || !u?.user) return oauthErr("access_denied", "Session expirée : reconnecte-toi.", 401);
  const compte = u.user.id;
  const { data: prof } = await sb.from("profiles").select("role, agency_role").eq("user_id", compte).maybeSingle<{ role: string; agency_role: string | null }>();
  if (prof?.role !== "agency" || prof.agency_role !== "founder") return oauthErr("access_denied", "Réservé aux fondateurs.", 403);
  const nom = nomDeCle(body.nom);
  if (!nom) return oauthErr("invalid_request", "Ce nom n'est pas possible.");
  const rate = oauthErr("server_error", "Clé non créée, réessaie.", 500);
  const clientId = idClientDeCle(b64url(crypto.getRandomValues(new Uint8Array(16))));
  const { error: e1 } = await sb.from("mcp_clients").insert({ client_id: clientId, client_name: nom, redirect_uris: [] });
  if (e1) return rate;
  // agent: true d'office : sans la colonne qui le marque, l'écriture échoue et rien n'est créé.
  const { data: grant, error: e2 } = await sb.from("mcp_grants").insert({ user_id: compte, client_id: clientId, client_name: nom, agent: true }).select("id").single<{ id: string }>();
  if (e2 || !grant) return rate;
  const cle = randomToken(PREFIXE_CLE);
  const { error: e3 } = await sb.from("mcp_tokens").insert({ token_hash: await sha256hex(cle), kind: "access", grant_id: grant.id, client_id: clientId, expires_at: inSeconds(CLE_JOURS * 86400) });
  if (e3) {
    await sb.from("mcp_grants").update({ revoked_at: new Date().toISOString() }).eq("id", grant.id);
    return rate;
  }
  await sb.from("mcp_grants").update({ revoked_at: new Date().toISOString() })
    .eq("user_id", compte).eq("client_name", nom).like("client_id", "cle_%").neq("id", grant.id).is("revoked_at", null);
  // Sa fiche dans la page Agents, à côté d'Alfred : son journal et ses propositions s'y rangent.
  const agents = sb.schema("agent").from("agents");
  const { data: fiches } = await agents.select("nom, sort_order");
  const lues = (fiches as { nom: string; sort_order: number }[] | null) ?? [];
  if (fiches && !lues.some((f) => f.nom.toLowerCase() === nom.toLowerCase())) {
    const { error } = await sb.schema("agent").from("agents").insert({
      slug: nom.toLowerCase().replace(/[^a-z0-9]+/g, "-"), nom, role: "Travaille à côté d'Alfred, avec les mêmes données.", moteur: "externe",
      sort_order: Math.max(0, ...lues.map((f) => f.sort_order)) + 1,
    });
    if (error) console.warn("ttp-mcp: fiche d'agent non créée", nom, error.message);
  }
  await prevenirFondateurs(sb, compte, (qui) => alerteNouvelleCle(qui, nom));
  return { status: 200, body: { cle, nom, jours: CLE_JOURS } };
}

/** Ménage au passage (1 appel sur 20 environ) : les jetons expirés depuis plus d'un jour. */
async function menageJetons(sb: SupabaseClient): Promise<void> {
  if (Math.random() > 0.05) return;
  await sb.from("mcp_tokens").delete().lt("expires_at", new Date(Date.now() - 86400_000).toISOString()).then(() => {}, () => {});
}

async function issue(sb: SupabaseClient, grantId: string, clientId: string): Promise<Json | null> {
  const access = randomToken("ttp_at_");
  const refresh = randomToken("ttp_rt_");
  // Jetons renvoyés seulement s'ils sont bien enregistrés (sinon 401 au premier appel).
  const { error } = await sb.from("mcp_tokens").insert([
    { token_hash: await sha256hex(access), kind: "access", grant_id: grantId, client_id: clientId, expires_at: inSeconds(ACCESS_TTL) },
    { token_hash: await sha256hex(refresh), kind: "refresh", grant_id: grantId, client_id: clientId, expires_at: inSeconds(REFRESH_TTL) },
  ]);
  if (error) return null;
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL, refresh_token: refresh, scope: "ttp" };
}

async function grantAlive(sb: SupabaseClient, grantId: string): Promise<boolean> {
  const { data } = await sb.from("mcp_grants").select("revoked_at").eq("id", grantId).maybeSingle<{ revoked_at: string | null }>();
  return !!data && !data.revoked_at;
}

/** /token : code d'autorisation (PKCE) ou renouvellement (avec rotation). */
export async function token(sb: SupabaseClient, form: URLSearchParams, basic: string | null): Promise<Out> {
  let clientId = form.get("client_id") ?? "";
  let secret = form.get("client_secret") ?? "";
  if (basic) {
    try {
      const [id, s] = atob(basic).split(":");
      clientId = decodeURIComponent(id ?? "");
      secret = decodeURIComponent(s ?? "");
    } catch {
      return oauthErr("invalid_client", "Identification illisible.", 401);
    }
  }
  const c = await clientOf(sb, clientId);
  if (!c) return oauthErr("invalid_client", "Client inconnu.", 401);
  if (c.secret_hash && (!secret || (await sha256hex(secret)) !== c.secret_hash)) return oauthErr("invalid_client", "Secret invalide.", 401);

  const grantType = form.get("grant_type");
  if (grantType === "authorization_code") {
    const code = form.get("code") ?? "";
    const verifier = form.get("code_verifier") ?? "";
    // Marque le code utilisé en une seule instruction : un même code ne sert jamais deux fois.
    const { data: rows } = await sb.from("mcp_codes").update({ used_at: new Date().toISOString() })
      .eq("code_hash", await sha256hex(code)).is("used_at", null).gt("expires_at", new Date().toISOString())
      .select("grant_id, client_id, redirect_uri, code_challenge");
    const row = (rows as { grant_id: string; client_id: string; redirect_uri: string; code_challenge: string }[] | null)?.[0];
    if (!row || row.client_id !== c.client_id) return oauthErr("invalid_grant", "Code invalide ou expiré.");
    if (form.get("redirect_uri") && form.get("redirect_uri") !== row.redirect_uri) return oauthErr("invalid_grant", "Adresse de retour différente.");
    if (!verifier || (await sha256b64url(verifier)) !== row.code_challenge) return oauthErr("invalid_grant", "Vérification PKCE échouée.");
    if (!(await grantAlive(sb, row.grant_id))) return oauthErr("invalid_grant", "Connexion coupée.");
    const out = await issue(sb, row.grant_id, c.client_id);
    return out ? { status: 200, body: out } : oauthErr("server_error", "Jetons non enregistrés, réessaie.", 500);
  }
  if (grantType === "refresh_token") {
    const rt = form.get("refresh_token") ?? "";
    const { data: rows } = await sb.from("mcp_tokens").update({ revoked_at: new Date().toISOString() })
      .eq("token_hash", await sha256hex(rt)).eq("kind", "refresh").is("revoked_at", null).gt("expires_at", new Date().toISOString())
      .select("grant_id, client_id");
    const row = (rows as { grant_id: string; client_id: string }[] | null)?.[0];
    if (!row) {
      // Jeton déjà remplacé présenté de nouveau : le voleur ou Claude garde l'ancien, on coupe tout.
      const { data: vieux } = await sb.from("mcp_tokens").select("grant_id, client_id, revoked_at")
        .eq("token_hash", await sha256hex(rt)).eq("kind", "refresh").maybeSingle<{ grant_id: string; client_id: string; revoked_at: string | null }>();
      if (vieux && vieux.client_id === c.client_id && reutilisationSuspecte(vieux.revoked_at)) {
        await sb.from("mcp_grants").update({ revoked_at: new Date().toISOString() }).eq("id", vieux.grant_id).is("revoked_at", null).then(() => {}, () => {});
        console.warn("ttp-mcp: jeton de renouvellement réutilisé, connexion coupée", vieux.grant_id);
      }
      return oauthErr("invalid_grant", "Jeton de renouvellement invalide.");
    }
    if (row.client_id !== c.client_id) return oauthErr("invalid_grant", "Jeton de renouvellement invalide.");
    if (!(await grantAlive(sb, row.grant_id))) return oauthErr("invalid_grant", "Connexion coupée.");
    const out = await issue(sb, row.grant_id, c.client_id);
    if (!out) {
      // Le renouvellement a échoué : on rend l'ancien jeton utilisable pour réessayer.
      await sb.from("mcp_tokens").update({ revoked_at: null }).eq("token_hash", await sha256hex(rt)).then(() => {}, () => {});
      return oauthErr("server_error", "Jetons non enregistrés, réessaie.", 500);
    }
    await menageJetons(sb);
    return { status: 200, body: out };
  }
  return oauthErr("unsupported_grant_type", "Type de demande non pris en charge.");
}

/** /revoke : coupe le jeton donné (et toute sa connexion). */
export async function revoke(sb: SupabaseClient, form: URLSearchParams): Promise<Out> {
  const t = form.get("token") ?? "";
  if (t) {
    const { data } = await sb.from("mcp_tokens").select("grant_id").eq("token_hash", await sha256hex(t)).maybeSingle<{ grant_id: string }>();
    if (data) await sb.from("mcp_grants").update({ revoked_at: new Date().toISOString() }).eq("id", data.grant_id);
  }
  return { status: 200, body: {} };
}

/** Jeton d'accès → compte agence (null = refusé). */
type Connexion = { user_id: string; client_id: string | null; client_name: string | null; revoked_at: string | null; last_used_at: string | null; agent?: boolean | null; valideur?: string | null };

/** La connexion, son compte et ses droits tels qu'ils sont maintenant. null : coupée, ou plus de l'agence. Lève une erreur si la base ne répond pas. */
async function lireConnexion(sb: SupabaseClient, grantId: string): Promise<{ ctx: Ctx; vueLe: string | null } | null> {
  // « * » : la colonne `agent` n'existe qu'après le SQL 2026-11-27-securite-alfred, `valideur`
  // qu'après le SQL 2026-11-27-verrou-connexions ; avant, rien ne change.
  const { data: g, error } = await sb.from("mcp_grants").select("*").eq("id", grantId).maybeSingle<Connexion>();
  if (error) throw new Error(`connexion illisible : ${String(error.message).slice(0, 120)}`);
  if (!g || g.revoked_at) return null;
  const { data: prof, error: e2 } = await sb.from("profiles").select("role, agency_role, display_name").eq("user_id", g.user_id).maybeSingle<{ role: string; agency_role: string | null; display_name: string | null }>();
  if (e2) throw new Error(`connexion illisible : ${String(e2.message).slice(0, 120)}`);
  if (prof?.role !== "agency") return null;
  const parCle = clientDeCle(g.client_id);
  return {
    vueLe: g.last_used_at,
    ctx: {
      userId: g.user_id, grantId, founder: prof.agency_role === "founder", name: prof.display_name ?? "", agent: g.agent === true || parCle,
      nomAgent: parCle ? g.client_name || "L'autre agent" : null,
      valideur: typeof g.valideur === "string" && g.valideur ? g.valideur : null,
    },
  };
}

/** La connexion qui a déposé une proposition validée, relue juste avant que le serveur la fasse (envoisValides.ts). */
export async function connexionParId(sb: SupabaseClient, grantId: string): Promise<Ctx | null> {
  return (await lireConnexion(sb, grantId))?.ctx ?? null;
}

export async function authenticate(sb: SupabaseClient, bearer: string): Promise<Ctx | null> {
  const parCle = bearer.startsWith(PREFIXE_CLE);
  if (!parCle && !bearer.startsWith("ttp_at_")) return null;
  const { data: tok } = await sb.from("mcp_tokens").select("grant_id, expires_at, revoked_at")
    .eq("token_hash", await sha256hex(bearer)).eq("kind", "access").maybeSingle<{ grant_id: string; expires_at: string; revoked_at: string | null }>();
  if (!tok || tok.revoked_at || Date.parse(tok.expires_at) < Date.now()) return null;
  const c = await lireConnexion(sb, tok.grant_id).catch((e) => (console.error(String((e as Error).message)), null));
  if (!c) return null;
  if (parCle) {
    const fin = prolongation(tok.expires_at);
    if (fin) await sb.from("mcp_tokens").update({ expires_at: fin }).eq("token_hash", await sha256hex(bearer)).then(() => {}, () => {});
  }
  if (!c.vueLe || Date.now() - Date.parse(c.vueLe) > 5 * 60_000) {
    await sb.from("mcp_grants").update({ last_used_at: new Date().toISOString() }).eq("id", tok.grant_id);
  }
  return { ...c.ctx, agent: c.ctx.agent || parCle };
}
