// ============================================================================
// _shared/igConnexion.ts : règles PURES de la connexion Instagram des créatrices
// (« Connecter mon Instagram », Instagram API with Instagram Login).
// ----------------------------------------------------------------------------
// • raisonEchec(étape, message de Meta) → raison courte (refus, pas_pro, expire…).
// • MESSAGES_RAISON : ce que voit la créatrice (titre, quoi faire) ; RAISON_AGENCE :
//   la même raison en une ligne pour la fiche (vue agence) ; actionAgence : ce que
//   l'agence doit faire (ajouter son @ comme testeur, renvoyer le lien…).
// • choisirCompte : plusieurs comptes Instagram partagés → celui du créateur.
// • etatConnexion(…) : connecté, bientôt expiré, expiré, échec, jamais tenté.
// • signerLien / lireLien : lien de connexion envoyé par WhatsApp (7 jours, une
//   créatrice), signé HMAC-SHA256 avec le secret du serveur (STATE_SIGNING_SECRET).
// Sans réseau ni API Deno : lu par ig-callback, ig-connect, ttp-mcp ET par l'app
// (src/lib/instagram.ts) ; testé par igConnexion.test.ts.
// ============================================================================

import { couper } from "./texteSur.ts";

/** Où la tentative s'est arrêtée (colonne ig_connexions.etape). */
export type Etape =
  | "lien" // lien WhatsApp illisible, expiré ou créatrice inconnue
  | "etat" // retour d'Instagram avec un state expiré ou invalide
  | "configuration" // secrets Instagram absents côté serveur
  | "autorisation" // la page d'accord d'Instagram a renvoyé une erreur (refus…)
  | "echange" // code → jeton court refusé par Meta
  | "jeton_long" // jeton court → jeton 60 jours refusé
  | "profil" // lecture du compte (id, @, type) impossible
  | "compte_pas_pro" // compte personnel
  | "enregistrement" // écriture en base ratée
  | "ok";

/** Raison affichée (paramètre `raison` du retour, colonne ig_connexions.raison). */
export type Raison = "refus" | "sans_compte" | "pas_pro" | "pas_autorise" | "expire" | "lien_invalide" | "agence";
export const RAISONS: readonly Raison[] = ["refus", "sans_compte", "pas_pro", "pas_autorise", "expire", "lien_invalide", "agence"];

/** Lit un paramètre d'adresse : une raison connue, sinon « agence » (jamais un texte libre). */
export function lireRaison(v: string | null | undefined): Raison {
  return (RAISONS as readonly string[]).includes(String(v ?? "")) ? (v as Raison) : "agence";
}

/** Meta a refusé l'échange parce que ce code a DÉJÀ servi (souvent : le même retour reçu deux fois). */
export const codeDejaUtilise = (message: string | null | undefined): boolean =>
  /authorization code has been used|code (?:was|has been) already used|already been used/i.test(String(message ?? ""));

/**
 * Raison d'un échec, à partir de l'étape et du message brut de Meta. Tout ce qui
 * n'est pas du fait de la créatrice (adresse de retour, clé secrète, réseau, base)
 * donne « agence » : ce n'est pas à elle de le régler.
 * « sans_compte » : le code est bon, mais aucun compte Instagram n'est arrivé avec. Parcours
 * actuel (jeton « utilisateur », 1er décembre 2026) : le compte Instagram pro vient de la
 * page Facebook choisie pendant la connexion. Causes : aucune page Facebook reliée à son
 * Instagram pro, page ou compte décoché, ou compte sans rôle sur l'app tant que Meta n'a pas
 * validé l'accès avancé (relevé le 30/11/2026 : « (#100) Requires instagram_basic permission
 * to manage the object »).
 */
export function raisonEchec(etape: Etape, message = ""): Raison {
  const m = message.toLowerCase();
  if (etape === "lien") return "lien_invalide";
  if (etape === "etat") return "expire";
  if (etape === "compte_pas_pro") return "pas_pro";
  if (/requires instagram_basic|requires instagram_manage_insights|aucun compte instagram/.test(m)) return "sans_compte";
  if (/pro_account|professional|business account|creator account|personal account/.test(m)) return "pas_pro";
  if (/insufficient developer role|tester|app role|not authorized for this app|not been approved/.test(m)) return "pas_autorise";
  if (etape === "autorisation") return /denied|cancel/.test(m) ? "refus" : "agence";
  if (etape === "echange" && (codeDejaUtilise(m) || /matching code was not found|expired/.test(m))) return "expire";
  return "agence";
}

/**
 * Ce que voit la créatrice, en français simple (traduit à l'affichage par l'espace).
 * Jamais de texte venu de Meta ici : seulement ces phrases. La page de fin du lien
 * (public/instagram-relie/index.html) a les mêmes, mot pour mot (vérifié par les tests).
 */
export const MESSAGES_RAISON: Record<Raison, { titre: string; texte: string }> = {
  refus: {
    titre: "Meta n'a pas donné l'accès",
    texte: "Réessaie : connecte-toi avec Facebook, choisis la page Facebook reliée à ton Instagram pro, garde tout coché et accepte tout jusqu'au bout. Si Facebook t'affiche une erreur à la place, ton compte n'est pas encore autorisé par Meta : l'agence est prévenue, elle t'ajoute comme testeur et te dit quand réessayer.",
  },
  sans_compte: {
    titre: "Aucun compte Instagram pro trouvé",
    texte: "Ton Instagram pro doit être relié à une page Facebook, et c'est cette page que tu choisis pendant la connexion. Pas encore de page reliée ? Dans Instagram : ton profil › Modifier le profil › Page › Connecter ou créer (selon la version : Paramètres › Centre de comptes). Ou depuis ta page Facebook : Paramètres › Comptes liés › Instagram. Puis réessaie : connecte-toi avec Facebook, choisis cette page, garde ton compte Instagram coché et accepte tout.",
  },
  pas_pro: {
    titre: "Ton compte Instagram n'est pas un compte professionnel",
    texte: "Dans Instagram : ton profil › menu ☰ › Type de compte et outils › Passer à un compte professionnel, choisis « Créateur » (c'est gratuit), puis réessaie.",
  },
  pas_autorise: {
    titre: "Ton compte n'est pas encore autorisé par Meta",
    texte: "L'agence est prévenue : elle t'ajoute comme testeur. Accepte l'invitation de Meta si tu en reçois une, puis réessaie quand l'agence te le dit.",
  },
  expire: {
    titre: "La connexion a expiré",
    texte: "Ça a pris un peu trop de temps. Recommence, ça prend une minute.",
  },
  lien_invalide: {
    titre: "Ce lien n'est plus valable",
    texte: "Il a expiré ou il a été mal copié. Demande un nouveau lien à l'agence, ou connecte ton Instagram depuis ton espace TTP.",
  },
  agence: {
    titre: "Problème de notre côté",
    texte: "Ce n'est pas toi : l'agence est prévenue et règle ça. Tu pourras réessayer ensuite.",
  },
};

/** La même raison en une ligne, pour la fiche de la créatrice (vue agence). */
export const RAISON_AGENCE: Record<Raison, string> = {
  refus: "accès refusé, ou écran d'erreur de Meta (compte sans rôle sur l'app)",
  sans_compte: "aucun compte Instagram pro trouvé (pas de page Facebook reliée, page ou compte décoché, ou instagram_basic pas accordé)",
  pas_pro: "compte personnel, pas professionnel",
  pas_autorise: "compte pas autorisé par Meta (testeur ou validation)",
  expire: "connexion expirée en route",
  lien_invalide: "lien de connexion invalide ou expiré",
  agence: "réglage Meta ou serveur (message de Meta ci-dessous)",
};

/** @ propre (lettres, chiffres, « . » et « _ », 30 au plus) tiré d'un @, d'un nom ou d'une adresse instagram.com ; "" sinon. */
export function handleIg(v: unknown): string {
  let s = String(v ?? "").trim();
  const url = s.match(/instagram\.com\/([^/?#\s]+)/i);
  if (url) s = url[1];
  s = s.replace(/^@+/, "").trim();
  return /^[A-Za-z0-9._]{1,30}$/.test(s) ? s.toLowerCase() : "";
}

/**
 * Pages vues au retour d'une connexion par Facebook (/me/accounts) : combien la personne en a
 * partagé, et combien ont un compte Instagram pro relié. Noté dans le message de l'essai
 * (`notePages`) pour que l'agence sache quoi dire (relevé le 22/12/2026 : 3 essais
 * « sans_compte » sans savoir s'il manquait la page ou le lien page ↔ Instagram).
 */
export function comptePages(reponse: unknown): { pages: number; avecIg: number } {
  const data = (reponse as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return { pages: 0, avecIg: 0 };
  const avecIg = (data as { instagram_business_account?: { id?: unknown } }[]).filter((p) => typeof p?.instagram_business_account?.id === "string" && !!p.instagram_business_account.id).length;
  return { pages: data.length, avecIg };
}
export const notePages = (p: { pages: number; avecIg: number }): string => `pages vues : ${p.pages}, avec Instagram : ${p.avecIg}`;

/** Ce qui manque, d'après la note `notePages` du message de l'essai ; null si la note est absente. */
export function precisionSansCompte(message: string | null | undefined): string | null {
  const m = /pages vues : (\d+), avec Instagram : (\d+)/.exec(String(message ?? ""));
  if (!m) return null;
  const pages = Number(m[1]);
  if (pages === 0) return "aucune page Facebook partagée : il n'a pas de page, ou il ne l'a pas cochée sur l'écran de Meta";
  if (Number(m[2]) === 0) return `${pages} page${pages > 1 ? "s" : ""} Facebook partagée${pages > 1 ? "s" : ""}, mais aucune reliée à son Instagram pro : il relie son Instagram à sa page (Instagram › Modifier le profil › Page)`;
  return null;
}

/**
 * Ce que l'agence doit faire, selon la raison (push aux fondateurs, carte Instagram de la
 * fiche, tâche « Aider … »). `handle` : le @ connu du créateur, sinon « son compte ».
 * `message` : message de l'essai (précise « sans_compte » grâce à `notePages`).
 */
export function actionAgence(raison: Raison, handle?: string | null, message?: string | null): string {
  const h = handleIg(handle);
  const qui = h ? `@${h}` : "son compte";
  // Connexion par Facebook : le rôle se donne au compte FACEBOOK de la personne (pas à son @).
  const testeur = `ajoute ${h ? `le compte Facebook de ${qui}` : "son compte Facebook"} comme testeur dans l'app Meta (Rôles de l'application › Testeurs) tant que Meta n'a pas validé l'accès avancé`;
  switch (raison) {
    case "refus":
      return `s'il a vu une erreur au lieu du bouton « Autoriser » : ${testeur} ; sinon, renvoie le lien et dis-lui de tout accepter`;
    case "sans_compte": {
      // Accès avancé validé par Meta le 20/12/2026 : plus de testeur à ajouter ici.
      const precis = precisionSansCompte(message);
      return precis
        ? `${qui} : ${precis} ; puis renvoie-lui le lien et dis-lui de cocher cette page et son compte Instagram`
        : `vérifie avec ${qui} : Instagram professionnel, relié à une page Facebook (Instagram › Modifier le profil › Page), cette page choisie et son compte coché pendant la connexion`;
    }
    case "pas_pro":
      return "dis-lui de passer en compte professionnel (Créateur), puis renvoie le lien";
    case "pas_autorise":
      return `${testeur}, attends qu'il accepte l'invitation, puis renvoie le lien`;
    case "expire":
      return "renvoie-lui le lien : il a 30 minutes pour aller au bout";
    case "lien_invalide":
      return "envoie-lui un nouveau lien (fiche › carte Instagram › Copier le lien de connexion)";
    default:
      return "lis le message de Meta sur sa fiche (réglage Meta ou serveur) ; ce n'est pas à lui de le régler";
  }
}

/**
 * Compte gardé quand plusieurs comptes Instagram sont partagés pendant la connexion :
 * celui dont le @ est celui connu du créateur, sinon le premier.
 */
export function choisirCompte<T extends { id?: string | null; username?: string | null }>(
  liste: readonly T[],
  handles: readonly (string | null | undefined)[] = [],
): T | null {
  const avecId = liste.filter((x) => !!x.id);
  const connus = new Set(handles.map(handleIg).filter(Boolean));
  return avecId.find((x) => connus.has(handleIg(x.username))) ?? avecId[0] ?? null;
}

/** Compte pro ? true / false ; null si Meta n'a pas donné le type (on ne bloque pas). */
export function estComptePro(accountType: unknown): boolean | null {
  const t = String(accountType ?? "").trim().toUpperCase();
  if (!t) return null;
  return t === "BUSINESS" || t === "MEDIA_CREATOR" || t === "CREATOR";
}

// ── État de la connexion (fiche agence, bandeau de l'espace créatrice) ───────
export const JOUR_MS = 86_400_000;
/** En dessous, le jeton « expire bientôt » : bandeau « Reconnecte ton Instagram ». */
export const ALERTE_EXPIRATION_MS = 7 * JOUR_MS;

export type EtatConnexion = "connecte" | "bientot_expire" | "expire" | "echec" | "jamais";
export type EssaiIg = { at: string; ok: boolean; raison?: string | null; etape?: string | null; message?: string | null };

export function etatConnexion(
  x: { link?: { expires?: string | null } | null; jetonInvalide?: boolean; dernier?: EssaiIg | null },
  now = Date.now(),
): { etat: EtatConnexion; joursRestants: number | null } {
  if (x.link) {
    const exp = x.link.expires ? Date.parse(x.link.expires) : NaN;
    const reste = Number.isFinite(exp) ? exp - now : null;
    const jours = reste == null ? null : Math.max(0, Math.ceil(reste / JOUR_MS));
    if (x.jetonInvalide || (reste != null && reste <= 0)) return { etat: "expire", joursRestants: 0 };
    if (reste != null && reste < ALERTE_EXPIRATION_MS) return { etat: "bientot_expire", joursRestants: jours };
    return { etat: "connecte", joursRestants: jours };
  }
  if (x.dernier && !x.dernier.ok) return { etat: "echec", joursRestants: null };
  return { etat: "jamais", joursRestants: null };
}

const jourParis = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "?" : d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

export type CompteRelie = { username: string | null; connected_at: string | null; expires_at: string | null };

/**
 * creators.ig.link d'après ig_accounts, seule source sûre. ig-sync réécrit creators.ig en entier : une fiche
 * lue avant la connexion et écrite après effaçait le lien, et la fiche disait « pas connecté » alors que le
 * compte était relié (constaté le 21/12/2026 sur les deux comptes reliés le 26/11).
 */
export function lienDuCompte(prev: unknown, compte: CompteRelie | null): Record<string, unknown> | null {
  if (!compte) return null;
  const avant = prev && typeof prev === "object" && !Array.isArray(prev) ? (prev as Record<string, unknown>) : {};
  return { ...avant, username: compte.username ?? avant.username ?? null, at: compte.connected_at ?? avant.at ?? null, expires: compte.expires_at };
}

/**
 * L'état de la connexion en une ligne, pour fiche_createur : lu sans créer de lien. Un compte relié dont Meta
 * refuse les statistiques (« (#10) » : jeton d'avant l'accès avancé du 20/12/2026) est à reconnecter aussi.
 * `dernier` : le dernier essai noté (ig_connexions) ; raté, la ligne dit pourquoi et quoi faire.
 */
export function ligneConnexionIg(ig: Record<string, unknown> | null | undefined, now = Date.now(), dernier: EssaiIg | null = null): string {
  const link = (ig?.link && typeof ig.link === "object" ? ig.link : null) as { expires?: string | null } | null;
  const { etat, joursRestants } = etatConnexion({ link, jetonInvalide: ig?.insightsWhy === "jeton" }, now);
  if (etat === "expire") return "Connexion Instagram : expirée, à reconnecter avec un lien neuf";
  if (etat === "bientot_expire") return `Connexion Instagram : expire dans ${joursRestants} j, à reconnecter avec un lien neuf`;
  if (etat !== "connecte") {
    if (!dernier || dernier.ok) return "Connexion Instagram : pas connecté";
    const raison = lireRaison(dernier.raison);
    return `Connexion Instagram : pas connecté, dernier essai raté le ${jourParis(dernier.at)} : ${RAISON_AGENCE[raison]}. À faire : ${actionAgence(raison, null, dernier.message)}`;
  }
  if (ig?.insightsWhy) return "Connexion Instagram : reliée, mais Meta refuse les statistiques, à reconnecter avec un lien neuf";
  return "Connexion Instagram : connecté";
}

/** Essais ratés depuis la dernière réussite (liste du plus récent au plus ancien). */
export function essaisRates(liste: EssaiIg[]): number {
  let n = 0;
  for (const e of liste) {
    if (e.ok) break;
    n++;
  }
  return n;
}

// ── Lien de connexion signé (WhatsApp) ───────────────────────────────────────
export const LIEN_IG_TTL_MS = 7 * JOUR_MS;
const LIEN_KIND = "ig-lien";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const IG_CALLBACK_URL = "https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/ig-callback";
/** Page de fin du lien (statique, sans compte TTP) : public/instagram-relie/index.html. */
export const PAGE_FIN_IG = "https://app.ttpcreators.pro/instagram-relie/";
/** Adresse à envoyer à la créatrice. */
export const urlLien = (jeton: string) => `${IG_CALLBACK_URL}?lien=${encodeURIComponent(jeton)}`;

const b64url = (bytes: Uint8Array) => {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64url = (s: string) => {
  let b = s.replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const bin = atob(b);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
async function hmac(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
}
function memes(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

/** Jeton du lien : base64url({ k, c: id créatrice, iat }) + "." + signature. */
export async function signerLien(secret: string, creatorId: string, now = Date.now()): Promise<string> {
  if (!secret) throw new Error("secret_manquant");
  if (!UUID.test(creatorId)) throw new Error("createur_invalide");
  const p = b64url(new TextEncoder().encode(JSON.stringify({ k: LIEN_KIND, c: creatorId.toLowerCase(), iat: now })));
  return `${p}.${b64url(await hmac(secret, p))}`;
}

export type LienLu = { ok: true; creatorId: string; iat: number } | { ok: false; raison: "forme" | "signature" | "expire"; creatorId?: string };

/**
 * Vérifie un lien : forme, signature, type (un state OAuth ou un lien de boîte Gmail,
 * signés avec le même secret, sont refusés), créatrice (uuid), date (7 jours, pas dans
 * le futur). La créatrice doit ENCORE exister au roster : vérifié par l'appelant.
 */
export async function lireLien(secret: string, jeton: string, now = Date.now()): Promise<LienLu> {
  const parts = String(jeton ?? "").split(".");
  if (!secret || parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]+$/.test(parts[1])) return { ok: false, raison: "forme" };
  let sig: Uint8Array;
  try {
    sig = fromB64url(parts[1]);
  } catch {
    return { ok: false, raison: "forme" };
  }
  if (!memes(await hmac(secret, parts[0]), sig)) return { ok: false, raison: "signature" };
  let p: { k?: unknown; c?: unknown; iat?: unknown };
  try {
    p = JSON.parse(new TextDecoder().decode(fromB64url(parts[0])));
  } catch {
    return { ok: false, raison: "forme" };
  }
  if (p?.k !== LIEN_KIND || typeof p.c !== "string" || !UUID.test(p.c) || typeof p.iat !== "number") return { ok: false, raison: "forme" };
  if (p.iat > now + 5 * 60_000 || now - p.iat > LIEN_IG_TTL_MS) return { ok: false, raison: "expire", creatorId: p.c };
  return { ok: true, creatorId: p.c, iat: p.iat };
}

/**
 * Message brut de Meta, sur une ligne, sans jeton ni clé (400 caractères au plus, coupé sans
 * casser d'emoji : il est gardé dans ig_connexions, voir _shared/texteSur.ts).
 */
export function messageBrut(v: unknown): string {
  const s = typeof v === "string" ? v : (() => {
    try {
      return JSON.stringify(v);
    } catch {
      return String(v);
    }
  })();
  return couper(
    s
      .replace(/(access_token|client_secret|code)=([^&\s"]+)/gi, "$1=…")
      .replace(/\s+/g, " ")
      .trim(),
    400,
  );
}

/**
 * Diagnostic d'une connexion (1er décembre 2026) : résumé d'une réponse de
 * `debug_token` de Meta, sans le jeton. Dit quelles permissions Meta a vraiment
 * accordées, et sur combien d'objets (comptes Instagram, entreprises) chacune porte.
 * Exemple : « jeton SYSTEM_USER valide · instagram_basic (0 objet), business_management (1) ».
 * Une permission listée avec 0 objet : accordée, mais sur aucun compte (cause classique de
 * « Requires instagram_basic permission to manage the object »).
 */
export function resumeJeton(debug: unknown): string {
  const d = (debug as { data?: Record<string, unknown> } | null)?.data;
  if (!d || typeof d !== "object") return "debug_token illisible";
  const type = typeof d.type === "string" ? d.type : "?";
  const valide = d.is_valid === true ? "valide" : "INVALIDE";
  const granulaires = Array.isArray(d.granular_scopes) ? (d.granular_scopes as { scope?: unknown; target_ids?: unknown }[]) : [];
  const parScope = new Map<string, number | null>();
  for (const g of granulaires) {
    if (typeof g?.scope !== "string") continue;
    parScope.set(g.scope, Array.isArray(g.target_ids) ? g.target_ids.length : null);
  }
  const scopes = Array.isArray(d.scopes) ? (d.scopes as unknown[]).filter((s): s is string => typeof s === "string") : [];
  for (const s of scopes) if (!parScope.has(s)) parScope.set(s, null);
  const liste = [...parScope.entries()].map(([s, n]) => (n == null ? s : `${s} (${n} objet${n > 1 ? "s" : ""})`));
  return messageBrut(`jeton ${type} ${valide} · ${liste.length ? liste.join(", ") : "aucune permission"}`);
}

/** Type du jeton selon `debug_token` (« USER », « SYSTEM_USER »…), "" si illisible. */
export function typeJeton(debug: unknown): string {
  const t = (debug as { data?: { type?: unknown } } | null)?.data?.type;
  return typeof t === "string" ? t.toUpperCase() : "";
}

/**
 * Comptes Instagram pro lus par un jeton « utilisateur » (configuration Facebook Login for
 * Business avec « Token d'accès utilisateur », 1er décembre 2026) : réponse de
 * /me/accounts?fields=access_token,instagram_business_account{id,username}. Chaque Page
 * reliée à un compte Instagram pro donne ce compte et le jeton de la Page (qui n'expire pas
 * quand il vient d'un jeton utilisateur longue durée). Pages sans Instagram ignorées.
 */
export function comptesDesPages(reponse: unknown): { id: string; username: string; pageToken: string }[] {
  const data = (reponse as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const out: { id: string; username: string; pageToken: string }[] = [];
  for (const p of data as { access_token?: unknown; instagram_business_account?: { id?: unknown; username?: unknown } }[]) {
    const ig = p?.instagram_business_account;
    if (!ig || typeof ig.id !== "string" || !ig.id) continue;
    if (typeof p.access_token !== "string" || !p.access_token) continue;
    out.push({ id: ig.id, username: typeof ig.username === "string" ? ig.username : "", pageToken: p.access_token });
  }
  return out;
}

/**
 * Identifiant Facebook de la personne pour cette app (`data.user_id` de `debug_token`), "" si
 * absent. C'est lui que Meta envoie dans le `signed_request` des rappels « annulation » et
 * « suppression des données » (ig-deauth, ig-data-deletion) : ig-callback le note dans la
 * ligne « ok » de ig_connexions (format : _shared/igSuppression.ts, noteFbUserId).
 */
export function idUtilisateurDebug(debug: unknown): string {
  const id = (debug as { data?: { user_id?: unknown } } | null)?.data?.user_id;
  const s = typeof id === "string" || typeof id === "number" ? String(id).trim() : "";
  return /^\d{1,30}$/.test(s) ? s : "";
}
