/**
 * Démonstration de l'app iPhone : tout l'écran, avec des données inventées, sans compte.
 *
 * Les comptes sont créés par l'agence. Quelqu'un qui doit voir l'app sans en avoir un (l'examinateur
 * d'Apple, une marque à qui on la montre) touche « Voir la démo » sur l'écran de connexion. À partir
 * de là, les requêtes destinées à Supabase sont servies par `serveur.ts`, dans la mémoire du
 * téléphone : rien n'est lu ni écrit chez nous, et tout s'oublie à la sortie.
 *
 * App iPhone seulement (`estAppNative`) : le site ne propose pas la démonstration et n'en charge rien.
 */
import { estAppNative } from "../appNative";
import { AUTH_STORAGE_KEY, SUPABASE_URL } from "../supabase";

export type RoleDemo = "agency" | "creator";
const CLE = "ttp:demo";
export const COMPTE_DEMO: Record<RoleDemo, string> = {
  agency: "a0000000-0000-4000-8000-000000000001",
  creator: "c0000000-0000-4000-8000-000000000001",
};
/** L'autre personne de l'agence, à qui des tâches sont confiées. */
export const ASSOCIE_DEMO = "a0000000-0000-4000-8000-000000000002";

/** Démonstration en cours sur ce téléphone, ou null. */
export function roleDemo(): RoleDemo | null {
  if (!estAppNative()) return null;
  try {
    const r = localStorage.getItem(CLE);
    return r === "agency" || r === "creator" ? r : null;
  } catch {
    return null;
  }
}

const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

/** Session de façade : jamais envoyée à Supabase, qui la refuserait. */
export function sessionDemo(role: RoleDemo, maintenant = Date.now()) {
  const id = COMPTE_DEMO[role];
  const fin = Math.floor(maintenant / 1000) + 365 * 86_400;
  const user = { id, aud: "authenticated", role: "authenticated", email: "demo@exemple.fr", app_metadata: {}, user_metadata: {}, factors: [], created_at: "2026-01-01T00:00:00Z" };
  return {
    access_token: `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: id, exp: fin, role: "authenticated", aal: "aal1", amr: [] })}.demo`,
    refresh_token: "demo",
    token_type: "bearer",
    expires_in: 365 * 86_400,
    expires_at: fin,
    user,
  };
}

/** Ouvre la démonstration : l'app repart de zéro sur les données inventées. */
export function ouvrirDemo(role: RoleDemo): void {
  localStorage.setItem(CLE, role);
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(sessionDemo(role)));
  window.location.reload();
}

/** Sortie (bouton « Déconnexion ») : plus rien de la démonstration ne reste sur le téléphone. */
function quitterDemo(): void {
  window.setTimeout(() => {
    try {
      localStorage.clear();
    } catch {
      /* stockage indisponible */
    }
    window.location.reload();
  }, 50);
}

const HOTE = new URL(SUPABASE_URL).host;

/** À appeler avant le premier rendu : branche le serveur de la démonstration, si elle est ouverte. */
export function initDemo(): void {
  const role = roleDemo();
  if (!role) return;
  const reseau = window.fetch.bind(window);
  const serveur = import("./serveur").then((m) => m.serveurDemo(role));
  window.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (url.host !== HOTE) return reseau(input, init);
    if (url.pathname.startsWith("/auth/v1/logout")) {
      quitterDemo();
      return new Response(null, { status: 204 });
    }
    return (await serveur)(req, url);
  };
  // Le direct (Realtime) n'existe pas ici : une prise qui ne s'ouvre jamais, sans rien envoyer.
  const Reel = window.WebSocket;
  window.WebSocket = new Proxy(Reel, {
    construct: (Cible, args: ConstructorParameters<typeof WebSocket>) => (new URL(String(args[0]), window.location.href).host === HOTE ? priseMuette() : new Cible(...args)),
  });
}

function priseMuette(): WebSocket {
  const e = new EventTarget() as unknown as Record<string, unknown>;
  Object.assign(e, { readyState: 0, bufferedAmount: 0, binaryType: "arraybuffer", protocol: "", extensions: "", url: "", onopen: null, onclose: null, onerror: null, onmessage: null });
  e.send = () => {};
  e.close = () => {};
  return e as unknown as WebSocket;
}
