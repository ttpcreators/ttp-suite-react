/**
 * Ouvrir l'app sans réseau quand la session a expiré (règles pures, sans React ni Supabase).
 *
 * Le jeton d'accès Supabase vit une heure. Au-delà, l'app doit le rafraîchir sur le réseau ;
 * hors connexion, `getSession()` attend ~25 s puis répond « pas de session » (sans effacer la
 * session gardée, qui reste valable). L'app tombait alors sur l'écran de connexion ou sur
 * « Impossible de charger ton espace », au lieu de la copie des écrans gardée sur l'appareil
 * (`viewCopy.ts`).
 *
 * Ici : lire la session gardée sur l'appareil (le compte, et si le code de double
 * authentification avait été tapé), pour ouvrir l'app EN LECTURE sur la copie de CE compte.
 * Garde-fous (branchés dans src/App.tsx et src/lib/supabase.ts) :
 * - seulement si le compte a retenu son rôle agence sur cet appareil (copie à son nom) ;
 * - jamais si un code de double authentification est attendu ;
 * - tant que la session n'est pas revenue, aucune requête de données ne part (`requeteBloquee`) :
 *   ce qu'on fait est gardé sur l'appareil (`attente.ts`), et rien n'est lu avec la clé publique à
 *   la place du compte ;
 * - la déconnexion efface la copie et la session gardée, comme en ligne.
 */
import { codeAttendu } from "./doubleAuth";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SessionGardee = {
  uid: string;
  /** Niveau du jeton gardé (« aal1 » : mot de passe seul, « aal2 » : code tapé). null : illisible. */
  aal: string | null;
  /** Le compte a un facteur de double authentification vérifié. */
  doubleAuth: boolean;
  /** Fin de validité du jeton d'accès (ms). */
  expiresAt: number;
};

/** Marge : Supabase rafraîchit déjà le jeton un peu avant sa fin (et attend le réseau pour ça). */
export const EXPIRY_MARGIN_MS = 2 * 60_000;

/** Charge utile d'un jeton JWT (sans vérifier la signature : elle ne sert qu'à lire le niveau). */
function payloadJwt(jwt: unknown): Record<string, unknown> | null {
  if (typeof jwt !== "string") return null;
  const part = jwt.split(".")[1];
  if (!part) return null;
  try {
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const txt = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    const o = JSON.parse(decodeURIComponent(Array.from(txt, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`).join(""))) as unknown;
    return o && typeof o === "object" ? (o as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Session gardée sur l'appareil (texte brut du stockage de Supabase Auth), ou null : rien de
 * gardé, forme inconnue, pas de jeton de rafraîchissement (la session ne pourrait jamais
 * revenir), identifiant de compte invalide.
 */
export function lireSessionGardee(raw: string | null | undefined): SessionGardee | null {
  if (!raw) return null;
  let s: unknown;
  try {
    s = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!s || typeof s !== "object") return null;
  const o = s as { access_token?: unknown; refresh_token?: unknown; expires_at?: unknown; user?: { id?: unknown; factors?: unknown } | null };
  if (typeof o.refresh_token !== "string" || !o.refresh_token) return null;
  if (typeof o.access_token !== "string" || !o.access_token) return null;
  const uid = o.user?.id;
  if (typeof uid !== "string" || !UUID_RE.test(uid)) return null;
  const p = payloadJwt(o.access_token);
  // Le jeton doit être celui de ce compte.
  if (!p || p.sub !== uid) return null;
  const factors = Array.isArray(o.user?.factors) ? (o.user!.factors as { status?: unknown }[]) : [];
  const exp = typeof o.expires_at === "number" ? o.expires_at : typeof p.exp === "number" ? p.exp : 0;
  return {
    uid,
    aal: typeof p.aal === "string" ? p.aal : null,
    doubleAuth: factors.some((f) => f && f.status === "verified"),
    expiresAt: exp * 1000,
  };
}

/** Un code de double authentification serait demandé (niveau illisible : on le suppose). */
export function codeExigeHorsLigne(s: SessionGardee): boolean {
  if (!s.aal) return true;
  return codeAttendu({ currentLevel: s.aal, nextLevel: s.doubleAuth ? "aal2" : s.aal });
}

/**
 * Jeton d'accès expiré (ou sur le point de l'être) : sans réseau, Supabase ne peut plus rendre la
 * session. Un jeton encore valable passe par le chemin habituel (session lue sur l'appareil).
 */
export function jetonExpire(s: SessionGardee, now: number): boolean {
  return s.expiresAt - now <= EXPIRY_MARGIN_MS;
}

/**
 * Compte à ouvrir en lecture sur la copie de l'appareil, ou null. `profilRetenu` : le rôle que
 * CE compte a retenu sur l'appareil (viewCache.startCopies), null s'il n'en a pas.
 */
export function compteHorsLigne(s: SessionGardee | null, profilRetenu: { role?: string } | null | undefined): string | null {
  if (!s || codeExigeHorsLigne(s)) return null;
  return profilRetenu?.role === "agency" ? s.uid : null;
}

/**
 * Requête à refuser sur l'appareil : en mode lecture sans session, tout ce qui n'est pas
 * Supabase Auth (données, fichiers, fonctions). Auth reste ouvert pour que la session revienne.
 */
export function requeteBloquee(url: string, bloque: boolean): boolean {
  if (!bloque) return false;
  try {
    return !new URL(url, "https://x.invalid").pathname.startsWith("/auth/v1/");
  } catch {
    return true;
  }
}
