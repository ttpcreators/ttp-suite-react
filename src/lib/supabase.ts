import { createClient } from "@supabase/supabase-js";
import { brancherAttente, fetchAttente } from "./attenteDb";
import { finDuGeste } from "./defilement";
import { creerLectures, type Compteurs } from "./lectures";
import { lireSessionGardee, requeteBloquee } from "./sessionHorsLigne";

// Nouveau projet Supabase (migration egress). La clé anon est publique par
// design (sécurité via les policies RLS). Ne jamais mettre la clé service_role ici.
export const SUPABASE_URL = "https://zizvggziggswhrbuyhuo.supabase.co";
export const SUPABASE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InppenZnZ3ppZ2dzd2hyYnV5aHVvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI5Mzk2NjcsImV4cCI6MjA5ODUxNTY2N30.5nB-lhwwasTyKKYAyO0m79gcu6xAg5b0oH2uobUcvQU";

// « Se souvenir » (écran de connexion) : coché → la session vit en localStorage
// (persistante entre les visites) ; décoché → sessionStorage (effacée à la
// fermeture). Le choix est posé par setRemember() juste avant la connexion.
// Défaut = se souvenir. Tout est défensif : en cas d'erreur de stockage, on ne
// casse jamais l'auth (au pire, pas de persistance).
const REMEMBER_KEY = "ttp:remember";

function authStore(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(REMEMBER_KEY) === "0"
      ? window.sessionStorage
      : window.localStorage;
  } catch {
    return null;
  }
}

const authStorage = {
  getItem: (key: string): string | null => {
    try {
      return authStore()?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  setItem: (key: string, value: string): void => {
    try {
      authStore()?.setItem(key, value);
    } catch {
      /* stockage indisponible → session non persistée, mais pas de crash */
    }
  },
  removeItem: (key: string): void => {
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      /* rien */
    }
  },
};

/** Mémorise le choix « Se souvenir » AVANT la connexion (routera le stockage). */
export function setRemember(remember: boolean): void {
  try {
    window.localStorage.setItem(REMEMBER_KEY, remember ? "1" : "0");
  } catch {
    /* rien */
  }
}

// Clé de la session gardée (la valeur par défaut de supabase-js, écrite ici pour la relire).
export const AUTH_STORAGE_KEY = `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`;

/** Session gardée sur l'appareil, texte brut (src/lib/sessionHorsLigne.ts la lit). */
export function storedSessionRaw(): string | null {
  return authStorage.getItem(AUTH_STORAGE_KEY);
}

/** Oublie la session gardée sur l'appareil (déconnexion hors connexion, où signOut échoue). */
export function forgetStoredSession(): void {
  for (const k of [AUTH_STORAGE_KEY, `${AUTH_STORAGE_KEY}-user`, `${AUTH_STORAGE_KEY}-code-verifier`]) authStorage.removeItem(k);
}

// Mode lecture hors connexion sans session (src/App.tsx) : aucune requête de données ne part,
// seule Supabase Auth reste joignable pour que la session revienne (requeteBloquee).
let dataBlocked = false;
export function setDataBlocked(on: boolean): void {
  dataBlocked = on;
}
export const isDataBlocked = (): boolean => dataBlocked;
const guardedFetch: typeof fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  // Même message qu'une vraie coupure : les pages gardent la copie (isNetworkFailure).
  if (requeteBloquee(url, dataBlocked)) return Promise.reject(new TypeError("Failed to fetch (hors connexion, session à rafraîchir)"));
  return fetch(input, init);
};

/**
 * Une liste qui n'a pas changé n'est pas relue (src/lib/lectures.ts). Les compteurs viennent de la
 * fonction SQL `compteurs_tables` (sql/2026-12-30-app-plus-rapide.sql) ; tant qu'elle n'est pas en
 * place, l'app relit comme avant.
 */
export const lectures = creerLectures({
  envoyer: guardedFetch,
  compteurs: async () => {
    if (!storedSessionRaw()) return null; // page de connexion : la base refuserait
    const { data, error } = await supabase.rpc("compteurs_tables");
    return !error && data && typeof data === "object" && !Array.isArray(data) ? (data as Compteurs) : null;
  },
});

/** Refus de la base (réponse ≥ 400 de /rest/v1/), lu par le journal des bugs (`errorReport.ts`). */
export type DbFailureInfo = { status: number; url: string; method: string; body: unknown };
let onDbFailure: ((f: DbFailureInfo) => void) | null = null;
/** Branché une fois au démarrage par `installGlobalErrorReporting` (pas d'import circulaire). */
export function watchDbFailures(fn: (f: DbFailureInfo) => void): void {
  onDbFailure = fn;
}

/**
 * La base ne lève jamais d'exception dans l'app (supabase-js renvoie `{ error }`) : sans ce
 * relais, un refus du code (colonne inconnue, valeur refusée…) finissait en toast, jamais au
 * journal. On lit une copie de la réponse, sans retarder ni modifier celle de l'app.
 */
const watchedFetch: typeof fetch = async (input, init) => {
  const depart = performance.now();
  const res = await lectures.fetch(input, init);
  if (!init?.method || init.method === "GET") await finDuGeste(depart); // la page ne se redessine pas sous le doigt
  const cb = onDbFailure;
  if (cb && res.status >= 400) {
    try {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/rest/v1/")) {
        const method = init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET");
        const report = (body: unknown) => {
          try {
            cb({ status: res.status, url, method, body });
          } catch {
            /* le journal ne doit jamais casser une requête */
          }
        };
        void res.clone().json().then(report, () => report(null));
      }
    } catch {
      /* idem */
    }
  }
  return res;
};

// Requête bloquée hors connexion (guardedFetch), puis refus de la base remonté au journal (watchedFetch).
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  global: { fetch: watchedFetch },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: authStorage,
    storageKey: AUTH_STORAGE_KEY,
  },
});

// Un autre compte ne voit jamais les listes du précédent. « SIGNED_IN » revient à chaque retour dans
// l'app : on ne repart que si la personne a changé.
let quiLit: string | null | undefined;
supabase.auth.onAuthStateChange((_evt, s) => {
  const uid = s?.user.id ?? null;
  if (uid === quiLit) return;
  quiLit = uid;
  lectures.repartir();
});

/*
 * Travailler sans réseau (src/lib/attente.ts) : les requêtes de la base passent d'abord par la file
 * de l'appareil. Placée AVANT la lecture de la session : sans réseau, un jeton expiré ferait attendre
 * vingt-cinq secondes chaque écriture. Le reste (Auth, fichiers, fonctions) n'y passe pas.
 */
// Certains appareils se disent hors connexion à tort : on vérifie une fois par demi-minute, sinon
// plus rien ne partirait.
let hors: { menteur: boolean; vu: number } | null = null;
function horsReseau(): boolean {
  if (dataBlocked) return true;
  if (typeof navigator === "undefined" || navigator.onLine !== false || localStorage.getItem("ttp:demo")) { // la démonstration n'a pas besoin du réseau
    hors = null;
    return false;
  }
  hors ??= { menteur: false, vu: 0 };
  const h = hors;
  if (!h.menteur && Date.now() - h.vu > 30_000) {
    h.vu = Date.now();
    void fetch(`${SUPABASE_URL}/auth/v1/health`, { headers: { apikey: SUPABASE_KEY }, cache: "no-store" }).then(
      () => { h.menteur = true; },
      () => {},
    );
  }
  return !h.menteur;
}
const rest = (supabase as unknown as { rest: { fetch: typeof fetch } }).rest;
brancherAttente({
  envoyer: rest.fetch.bind(rest),
  serveur: SUPABASE_URL,
  uid: () => lireSessionGardee(storedSessionRaw())?.uid ?? null,
  pret: async (uid) => (await supabase.auth.getSession()).data.session?.user.id === uid,
  horsReseau,
  stock: () => (typeof window === "undefined" ? null : window.localStorage),
});
rest.fetch = fetchAttente;
