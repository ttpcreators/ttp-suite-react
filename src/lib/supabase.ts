import { createClient } from "@supabase/supabase-js";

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
  const res = await fetch(input, init);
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

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  global: { fetch: watchedFetch },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: authStorage,
  },
});
