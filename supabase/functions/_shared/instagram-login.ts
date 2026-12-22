// ============================================================================
// _shared/instagram-login.ts : statistiques PRIVÉES d'une créatrice, avec SON
// accord. Elle connecte son compte Instagram pro une fois (depuis l'app ou par le
// lien WhatsApp) ; on garde un jeton. Donne ce que business discovery ne donne pas :
// couverture, vues, audience (âge, genre, villes, pays) et stats de chaque post.
//
// DEUX façons de se connecter, choisies par les secrets :
// 1. « Connexion unifiée » (Instagram API with Unified Login, recommandée par Meta) :
//    active dès que IG_CONFIG_ID est posé. Page de connexion de Facebook Login for
//    Business (www.facebook.com/dialog/oauth + config_id), où la créatrice choisit
//    « Instagram » ou « Facebook ». Code échangé sur graph.facebook.com avec l'ID et
//    la clé secrète de l'APP META (META_APP_ID, META_APP_SECRET). Depuis le 1er décembre
//    2026, la configuration donne un jeton « utilisateur » : jeton longue durée, puis
//    /me/accounts (Pages de la personne et leur compte Instagram pro), jeton de la Page
//    gardé (echangeUtilisateur). Ancien cas, jeton « utilisateur système » : compte lu par
//    /me/assigned_instagram_accounts. Pas de prolongation (jetons sans fin).
//    Appels sur graph.facebook.com avec l'id du compte Instagram.
// 2. « Connexion Instagram » (Business Login, ancienne, obsolète d'après Meta) :
//    IG_APP_ID + IG_APP_SECRET, www.instagram.com/oauth/authorize, jeton IGAA… de
//    60 jours prolongé par ig-sync, appels sur graph.instagram.com. Elle n'a jamais
//    marché sur l'app « TTP Suite Scouting » (25/11/2026 : « Error validating
//    verification code » à chaque échange). Meta : « You can only add one setup per
//    app » ; or l'app a déjà la configuration « connexion Facebook » (webhooks, DM).
//
// IG_REDIRECT_URI (= URL de ig-callback) sert aux deux. Le type de jeton (EAA… ou
// non) dit sur quel serveur appeler : les comptes déjà reliés ne cassent pas.
// Jetons rangés dans la table ig_accounts (aucune lecture possible depuis l'app).
// Avant la validation de Meta (App Review), seuls les comptes qui ont un rôle sur
// l'app ou sont « testeurs Instagram » peuvent se connecter. Chaque tentative
// (réussie ou non) est notée dans ig_connexions par ig-callback ; règles pures
// dans _shared/igConnexion.ts.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { getJson, GRAPH_VERSION, postImage, tidySecret } from "./instagram.ts";
import { choisirCompte, comptePages, comptesDesPages, notePages, estComptePro, idUtilisateurDebug, messageBrut, resumeJeton, typeJeton } from "./igConnexion.ts";

const IG_APP_ID = tidySecret(Deno.env.get("IG_APP_ID"));
const IG_APP_SECRET = tidySecret(Deno.env.get("IG_APP_SECRET"));
export const IG_REDIRECT_URI = tidySecret(Deno.env.get("IG_REDIRECT_URI"));
// Connexion unifiée : l'app Meta « TTP Suite Scouting » (son ID n'est pas un secret).
const META_APP_ID = tidySecret(Deno.env.get("META_APP_ID")) || "1085983370893343";
const META_APP_SECRET = tidySecret(Deno.env.get("META_APP_SECRET"));
const IG_CONFIG_ID = tidySecret(Deno.env.get("IG_CONFIG_ID"));
const IG_GRAPH = `https://graph.instagram.com/${GRAPH_VERSION}`;
const FB_GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

/** Connexion unifiée active (configuration Facebook Login for Business posée). */
export const unifiee = () => !!IG_CONFIG_ID && !!META_APP_SECRET;
// Autorisations de la configuration (unifiée) ou demandées à Instagram (ancienne).
export const SCOPES = unifiee() ? "instagram_basic,instagram_manage_insights" : "instagram_business_basic,instagram_business_manage_insights";
export const loginReady = () => !!IG_REDIRECT_URI && (unifiee() || (!!IG_APP_ID && !!IG_APP_SECRET));

/** Jeton de la connexion unifiée (jeton Meta « EAA… ») : appels sur graph.facebook.com. */
export const jetonMeta = (token: string) => token.startsWith("EAA");
const graphe = (token: string) => (jetonMeta(token) ? FB_GRAPH : IG_GRAPH);

export type IgAccount = { creator_id: string; ig_user_id: string; username: string | null; token: string; expires_at: string | null; refreshed_at: string | null };

/** Page d'accord : Facebook Login for Business (unifiée) ou Instagram (ancienne). */
export function authorizeUrl(state: string): string {
  if (unifiee()) {
    // Meta : client_id = ID de l'app Meta, config_id, redirect_uri identique à celui de
    // la configuration ; prompt=login montre toujours les choix Instagram ET Facebook.
    const u = new URL("https://www.facebook.com/dialog/oauth");
    u.searchParams.set("client_id", META_APP_ID);
    u.searchParams.set("config_id", IG_CONFIG_ID);
    u.searchParams.set("redirect_uri", IG_REDIRECT_URI);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("override_default_response_type", "true");
    u.searchParams.set("prompt", "login");
    u.searchParams.set("state", state);
    return u.toString();
  }
  // Construite comme l'« URL d'intégration » du tableau de bord Meta.
  return "https://www.instagram.com/oauth/authorize" +
    `?force_reauth=true&client_id=${IG_APP_ID}&redirect_uri=${IG_REDIRECT_URI}` +
    `&response_type=code&scope=${SCOPES}&state=${encodeURIComponent(state)}`;
}

export type Echange =
  // fbUserId : identifiant Facebook de la personne pour l'app (connexion unifiée), "" sinon.
  // Meta l'envoie aux rappels ig-deauth et ig-data-deletion : noté par ig-callback.
  | { ok: true; token: string; expiresIn: number | null; userId: string; username: string; accountType: string; fbUserId?: string }
  | { ok: false; etape: "echange" | "jeton_long" | "profil" | "compte_pas_pro"; message: string; username?: string; accountType?: string };

/** Message d'erreur d'une réponse de Meta (formes api.instagram.com et graph.*.com). */
function metaError(b: Record<string, unknown>): string {
  const e = b.error as { message?: string; type?: string; code?: number } | string | undefined;
  if (typeof b.error_message === "string") return messageBrut(`${b.error_type ?? "OAuthException"} ${b.code ?? ""}: ${b.error_message}`);
  if (e && typeof e === "object") return messageBrut(`${e.type ?? "Erreur"} ${e.code ?? ""}: ${e.message ?? ""}`);
  return messageBrut(e ?? b);
}

/**
 * code → jeton + id, @ et type du compte. En cas d'échec : l'étape et le message BRUT
 * de Meta (noté dans ig_connexions par ig-callback). Le code ne sert qu'une fois, même
 * quand l'échange échoue (vérifié le 25/11/2026 : « This authorization code has been
 * used ») : pas de nouvel essai avec le même code.
 */
export async function exchangeCode(code: string, handles: readonly (string | null | undefined)[] = []): Promise<Echange> {
  return unifiee() ? await echangeUnifie(code, handles) : await echangeInstagram(code);
}

/**
 * Connexion unifiée : GET graph.facebook.com/oauth/access_token (ID + clé secrète de
 * l'app Meta, et la même adresse de retour que la page d'accord), puis le compte
 * Instagram partagé par /me/assigned_instagram_accounts (/me = l'utilisateur système
 * de son portefeuille, pas son compte Instagram).
 */
async function echangeUnifie(code: string, handles: readonly (string | null | undefined)[]): Promise<Echange> {
  const q = new URLSearchParams({ client_id: META_APP_ID, client_secret: META_APP_SECRET, redirect_uri: IG_REDIRECT_URI, code });
  const t = await getJson(`${FB_GRAPH}/oauth/access_token?${q}`);
  const token = String(t.access_token ?? "");
  if (!token) return { ok: false, etape: "echange", message: metaError(t) || "code_refuse" };
  // Diagnostic (1er décembre 2026) : permissions vraiment accordées par Meta, notées avec
  // chaque essai (jamais le jeton). Sans effet sur la connexion si Meta ne répond pas.
  const debug = await getJson(`${FB_GRAPH}/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(`${META_APP_ID}|${META_APP_SECRET}`)}`);
  const diag = resumeJeton(debug);
  const fbUserId = idUtilisateurDebug(debug);
  console.log("ig-login", diag);
  // Configuration « Token d'accès utilisateur » (1er décembre 2026) : en accès standard, Meta
  // n'accorde instagram_basic et instagram_manage_insights qu'avec ce type de jeton (le jeton
  // « utilisateur système » ne recevait que public_profile, même pour l'administrateur).
  if (typeJeton(debug) === "USER") return await echangeUtilisateur(token, handles, diag, fbUserId);
  const comptes = await getJson(`${FB_GRAPH}/me/assigned_instagram_accounts?fields=id,username&access_token=${encodeURIComponent(token)}`);
  if (comptes.error) return { ok: false, etape: "profil", message: messageBrut(`${metaError(comptes)} · ${diag}`) };
  const liste = (comptes.data as { id?: string; username?: string }[] | undefined) ?? [];
  // Plusieurs comptes partagés (une agence, un compte perso pro…) : celui dont le @ est
  // celui de sa fiche, sinon le premier (_shared/igConnexion.ts, choisirCompte).
  const c = choisirCompte(liste, handles);
  if (!c) return { ok: false, etape: "profil", message: messageBrut(`aucun compte Instagram professionnel partagé avec l'app pendant la connexion · ${diag}`) };
  if (liste.length > 1) console.log("ig-login", `plusieurs comptes partagés (${liste.length}), gardé : @${c.username ?? c.id}`);
  // Seuls les comptes professionnels peuvent être partagés : pas de account_type ici.
  const expiresIn = Number(t.expires_in ?? 0) || null; // absent : n'expire pas (configuration « Jamais »)
  return { ok: true, token, expiresIn, userId: String(c.id), username: String(c.username ?? ""), accountType: "", fbUserId };
}

/**
 * Jeton « utilisateur » : jeton longue durée (60 jours, fb_exchange_token), puis les Pages de
 * la personne et leur compte Instagram pro (/me/accounts). On garde le jeton de la Page reliée
 * au compte choisi : venu d'un jeton longue durée, il n'expire pas, et il lit les statistiques
 * du compte Instagram (graph.facebook.com, comme la connexion unifiée).
 */
async function echangeUtilisateur(court: string, handles: readonly (string | null | undefined)[], diag: string, fbUserId: string): Promise<Echange> {
  const q = new URLSearchParams({ grant_type: "fb_exchange_token", client_id: META_APP_ID, client_secret: META_APP_SECRET, fb_exchange_token: court });
  const l = await getJson(`${FB_GRAPH}/oauth/access_token?${q}`);
  const long = String(l.access_token ?? "");
  if (!long) return { ok: false, etape: "jeton_long", message: messageBrut(`${metaError(l)} · ${diag}`) };
  const pages = await getJson(`${FB_GRAPH}/me/accounts?fields=access_token,instagram_business_account{id,username}&limit=100&access_token=${encodeURIComponent(long)}`);
  if (pages.error) return { ok: false, etape: "profil", message: messageBrut(`${metaError(pages)} · ${diag}`) };
  const liste = comptesDesPages(pages);
  const c = choisirCompte(liste, handles);
  if (!c) return { ok: false, etape: "profil", message: messageBrut(`aucun compte Instagram professionnel relié à une Page partagée pendant la connexion · ${notePages(comptePages(pages))} · ${diag}`) };
  if (liste.length > 1) console.log("ig-login", `plusieurs comptes (${liste.length}), gardé : @${c.username || c.id}`);
  return { ok: true, token: c.pageToken, expiresIn: null, userId: c.id, username: c.username, accountType: "", fbUserId };
}

/** Ancienne connexion Instagram (Business Login) : jeton court → jeton 60 jours. */
async function echangeInstagram(code: string): Promise<Echange> {
  const form = new URLSearchParams({ client_id: IG_APP_ID, client_secret: IG_APP_SECRET, grant_type: "authorization_code", redirect_uri: IG_REDIRECT_URI, code });
  let short: Record<string, unknown> = {};
  try {
    const r = await fetch("https://api.instagram.com/oauth/access_token", { method: "POST", body: form, signal: AbortSignal.timeout(15_000) });
    short = await r.json().catch(() => ({ error_message: `http_${r.status}` }));
  } catch {
    return { ok: false, etape: "echange", message: "reseau (api.instagram.com injoignable)" };
  }
  // Meta renvoie soit { access_token, user_id }, soit { data: [{ … }] }.
  const s = (Array.isArray(short.data) ? short.data[0] : short) as Record<string, unknown> | undefined;
  const shortToken = String(s?.access_token ?? "");
  if (!shortToken) return { ok: false, etape: "echange", message: metaError(short) || "code_refuse" };
  const long = await getJson(`https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(IG_APP_SECRET)}&access_token=${encodeURIComponent(shortToken)}`);
  const token = String(long.access_token ?? "");
  if (!token) return { ok: false, etape: "jeton_long", message: metaError(long) || "jeton_long_refuse" };
  const me = await getJson(`${IG_GRAPH}/me?fields=user_id,username,account_type&access_token=${encodeURIComponent(token)}`);
  const userId = String(me.user_id ?? s?.user_id ?? "");
  const username = String(me.username ?? "");
  const accountType = String(me.account_type ?? "");
  if (!userId) return { ok: false, etape: "profil", message: metaError(me) || "profil_illisible" };
  if (estComptePro(accountType) === false) return { ok: false, etape: "compte_pas_pro", message: `account_type=${accountType}`, username, accountType };
  return { ok: true, token, expiresIn: Number(long.expires_in ?? 5184000) || 5184000, userId, username, accountType };
}

/**
 * Prolonge le jeton s'il expire dans moins de 20 jours (Meta : jeton d'au moins 24 h,
 * pas encore expiré). Renvoie ce qui s'est passé, pour le passage quotidien d'ig-sync.
 * Jeton de la connexion unifiée : rien à prolonger ici (sa durée vient de la configuration).
 */
export async function refreshIfDue(sb: SupabaseClient, acc: IgAccount): Promise<{ refreshed: boolean; error?: string }> {
  if (jetonMeta(acc.token)) return { refreshed: false };
  const exp = acc.expires_at ? Date.parse(acc.expires_at) : 0;
  const last = Date.parse(acc.refreshed_at ?? "") || 0;
  if (exp && exp - Date.now() > 20 * 86400000) return { refreshed: false };
  if (Date.now() - last < 86400000) return { refreshed: false };
  const r = await getJson(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(acc.token)}`);
  const token = String(r.access_token ?? "");
  if (!token) return { refreshed: false, error: metaError(r) || "prolongation_refusee" };
  const expires_at = new Date(Date.now() + (Number(r.expires_in ?? 5184000) || 5184000) * 1000).toISOString();
  const refreshed_at = new Date().toISOString();
  const { error } = await sb.from("ig_accounts").update({ token, expires_at, refreshed_at }).eq("creator_id", acc.creator_id);
  Object.assign(acc, { token, expires_at, refreshed_at }); // pas de 2e prolongation dans le même passage
  return error ? { refreshed: true, error: `enregistrement : ${error.message}` } : { refreshed: true };
}

/** Jeton à jour (prolongé si besoin) ; garde l'ancien si Meta refuse. */
export async function freshToken(sb: SupabaseClient, acc: IgAccount): Promise<string> {
  await refreshIfDue(sb, acc);
  return acc.token;
}

type Val = { name?: string; total_value?: { value?: number; breakdowns?: { results?: { dimension_values?: string[]; value?: number }[] }[] }; values?: { value?: number }[] };
const valueOf = (v: Val | undefined) => v?.total_value?.value ?? v?.values?.reduce((s, x) => s + (x.value ?? 0), 0) ?? null;

/** Totaux des 28 derniers jours (couverture, vues, interactions, comptes engagés). */
type Totals = { reach: number | null; views: number | null; interactions: number | null; engaged: number | null };
export async function accountTotals(token: string, igId: string): Promise<Totals | { error: string; detail: string }> {
  const until = Math.floor(Date.now() / 1000);
  const since = until - 28 * 86400;
  const r = await getJson(
    `${graphe(token)}/${igId}/insights?metric=reach,views,total_interactions,accounts_engaged&period=day&metric_type=total_value&since=${since}&until=${until}&access_token=${encodeURIComponent(token)}`,
  );
  // error : le message seul (ig-sync y cherche « token », « session »…) ; detail : type, code et
  // message, sans jeton (gardé pour la fiche, vue agence).
  if (r.error) return { error: String((r.error as { message?: string }).message ?? "insights"), detail: metaError(r) };
  const by = new Map(((r.data as Val[] | undefined) ?? []).map((v) => [v.name, v]));
  return { reach: valueOf(by.get("reach")), views: valueOf(by.get("views")), interactions: valueOf(by.get("total_interactions")), engaged: valueOf(by.get("accounts_engaged")) };
}

export type Split = { label: string; pct: number }[];
/** Audience des abonnés (âge, genre, villes, pays), en % ; null si < 100 abonnés. */
export async function audience(token: string, igId: string): Promise<{ age: Split; gender: Split; city: Split; country: Split } | null> {
  const one = async (breakdown: string): Promise<Split> => {
    const r = await getJson(
      `${graphe(token)}/${igId}/insights?metric=follower_demographics&period=lifetime&timeframe=this_month&metric_type=total_value&breakdown=${breakdown}&access_token=${encodeURIComponent(token)}`,
    );
    const results = ((r.data as Val[] | undefined) ?? [])[0]?.total_value?.breakdowns?.[0]?.results ?? [];
    const total = results.reduce((s, x) => s + (x.value ?? 0), 0);
    if (!total) return [];
    return results
      .map((x) => ({ label: String(x.dimension_values?.[0] ?? ""), pct: Math.round(((x.value ?? 0) / total) * 1000) / 10 }))
      .filter((x) => x.label)
      .sort((a, b) => b.pct - a.pct);
  };
  const [age, gender, city, country] = await Promise.all([one("age"), one("gender"), one("city"), one("country")]);
  if (!age.length && !gender.length && !city.length && !country.length) return null;
  return { age, gender, city, country };
}

/** Stats privées d'un post (couverture, enregistrements, partages, vues). */
export async function postInsights(token: string, mediaId: string): Promise<{ reach?: number; saves?: number; shares?: number; views?: number } | null> {
  const ask = (metrics: string) => getJson(`${graphe(token)}/${mediaId}/insights?metric=${metrics}&access_token=${encodeURIComponent(token)}`);
  // Toutes les mesures n'existent pas pour tous les formats : on retente plus court.
  let r = await ask("reach,saved,shares,views");
  if (r.error) r = await ask("reach,saved,shares");
  if (r.error) return null;
  const by = new Map(((r.data as Val[] | undefined) ?? []).map((v) => [v.name, valueOf(v)]));
  const n = (k: string) => (typeof by.get(k) === "number" ? (by.get(k) as number) : undefined);
  return { reach: n("reach"), saves: n("saved"), shares: n("shares"), views: n("views") };
}

/** Images de ses derniers posts (compte connecté) : id du post → adresse de l'image. */
export async function ownMediaImages(token: string, igId: string, limit = 12): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const list = await getJson(`${graphe(token)}/${igId}/media?fields=id,media_type,media_url,thumbnail_url&limit=${limit}&access_token=${encodeURIComponent(token)}`);
  if (list.error) return out;
  for (const m of (list.data as Record<string, unknown>[] | undefined) ?? []) {
    const src = postImage(m);
    if (m.id && src) out.set(String(m.id), src);
  }
  return out;
}

/**
 * Vues et couverture moyennes de ses derniers reels (8 max, 9 demandes) : la vraie
 * base du prix d'un reel (calculateur de prix, ligne Instagram du media kit).
 */
export async function recentReels(token: string, igId: string): Promise<{ reelViews: number | null; reelReach: number | null; reels: number } | null> {
  const list = await getJson(`${graphe(token)}/${igId}/media?fields=id,media_product_type,timestamp&limit=20&access_token=${encodeURIComponent(token)}`);
  if (list.error) return null;
  const reels = ((list.data as { id?: string; media_product_type?: string }[] | undefined) ?? [])
    .filter((m) => m.id && m.media_product_type === "REELS").slice(0, 8);
  const stats = (await Promise.all(reels.map((m) => postInsights(token, String(m.id))))).filter((x): x is NonNullable<typeof x> => !!x);
  const avg = (k: "views" | "reach") => {
    const v = stats.map((x) => x[k]).filter((n): n is number => typeof n === "number" && n > 0);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  };
  return { reelViews: avg("views"), reelReach: avg("reach"), reels: stats.length };
}
