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
import { AUTH_STORAGE_KEY, SUPABASE_URL, setRemember, storedSessionRaw } from "../supabase";
import { CLE_DEMO, roleDemo, type RoleDemo } from "./role";

export { roleDemo, type RoleDemo };

export const COMPTE_DEMO: Record<RoleDemo, string> = {
  agency: "a0000000-0000-4000-8000-000000000001",
  creator: "c0000000-0000-4000-8000-000000000001",
};
/** L'autre personne de l'agence, à qui des tâches sont confiées. */
export const ASSOCIE_DEMO = "a0000000-0000-4000-8000-000000000002";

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

/** Le travail pas encore parti du vrai compte (brouillons, mails, hors réseau, signature) : mis de côté pendant la démonstration. */
const A_RENDRE = /^ttp:(attente:|mail-draft:|signature:|mail-failed$)/;
const DE_COTE = "avant-demo:";

/** Ouvre la démonstration : l'app repart de zéro sur les données inventées. */
export function ouvrirDemo(role: RoleDemo): void {
  for (const [k, v] of Object.entries(localStorage)) {
    if (!A_RENDRE.test(k)) continue;
    localStorage.removeItem(k);
    localStorage.setItem(DE_COTE + k, v);
  }
  setRemember(true); // « Rester connecté » décoché : la session serait cherchée ailleurs que là où on l'écrit
  localStorage.setItem(CLE_DEMO, role);
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(sessionDemo(role)));
  window.location.reload();
}

/**
 * Sortie (bouton « Déconnexion ») : plus rien de la démonstration ne reste sur le téléphone. Effacé tout de
 * suite : l'app peut se recharger d'elle-même avant la fin du délai, et la démonstration restait ouverte.
 * Seul le travail du vrai compte, mis de côté à l'entrée, est rendu.
 */
function quitterDemo(): void {
  effacer();
  window.setTimeout(() => window.location.reload(), 50);
}

function effacer(): void {
  if (!roleDemo()) return; // un second toucher effacerait ce qui vient d'être rendu
  try {
    const gardes = Object.entries(localStorage).filter(([k]) => k.startsWith(DE_COTE));
    localStorage.clear();
    for (const [k, v] of gardes) localStorage.setItem(k.slice(DE_COTE.length), v);
  } catch {
    /* stockage indisponible */
  }
}

const HOTE = new URL(SUPABASE_URL).host;

/** À appeler avant le premier rendu : branche le serveur de la démonstration, si elle est ouverte. */
export function initDemo(): void {
  const role = roleDemo();
  if (!role) return;
  // Session de la démonstration partie : on en est sorti. Sans cela, le vrai mot de passe serait reçu par
  // le serveur inventé, et la personne retomberait dans la démonstration (Gianni, 31 déc. 2026).
  if (!storedSessionRaw()) return effacer();
  // Chaque ouverture commence sur l'accueil : c'est là qu'est écrit « Démo ».
  for (const k of ["ttp:view", "ttp:cs-tab"]) localStorage.removeItem(k);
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
