/*
 * Règles pures du journal des bugs (ni React ni Supabase, testées par bugSignal.test.ts).
 *
 * 1. `dbBugMessage` : la base (PostgREST) ne lève jamais d'exception dans l'app, elle renvoie
 *    `{ error }`, que chaque écran transforme en toast. Ces refus n'arrivaient donc jamais au
 *    journal, alors que ce sont les vrais bugs les plus probables (colonne ou fonction
 *    inconnue, valeur refusée, panne du serveur). On garde seulement les refus qui disent
 *    « le code est faux » ; pas les refus normaux (droits, doublon, règle métier, session
 *    expirée) ni les pannes passagères.
 * 2. `reportRole` : le rôle envoyé au journal, pris dans une liste fermée.
 * 3. `testMessage` : l'erreur de test du bouton « Tester l'alerte » (Diagnostic).
 */

/** Refus de la base qui veulent dire « le code de l'app est faux ». */
const BUG_CODES = new Set([
  "42703", // colonne inconnue
  "42P01", // table inconnue
  "42883", // fonction inconnue (ou mauvais types d'arguments)
  "42702", // colonne ambiguë
  "42804", // type incompatible
  "42601", // erreur de syntaxe
  "22P02", // valeur illisible pour son type (uuid, nombre…)
  "22007", // date illisible
  "22008", // date hors limites
  "22023", // valeur de paramètre refusée
  "22001", // texte trop long pour la colonne
  "23502", // valeur obligatoire manquante
  "23514", // valeur refusée par une contrainte
  "PGRST100", // requête mal formée
  "PGRST102", // corps de requête illisible
  "PGRST200", // lien entre tables introuvable
  "PGRST201", // lien entre tables ambigu
  "PGRST202", // fonction introuvable
  "PGRST204", // colonne introuvable
]);

/** Erreurs serveur passagères (connexion, délai, verrou) : du bruit, pas un bug du code. */
const TRANSIENT_CODES = new Set(["57014", "40001", "40P01", "53300", "53400", "PGRST000", "PGRST001", "PGRST002", "PGRST003"]);
const TRANSIENT_STATUS = new Set([502, 503, 504, 520, 521, 522, 523, 524]);

/**
 * Absences prévues : une fonction ou une colonne dont le SQL attend encore l'accord de Marc, et dont l'app se
 * passe. Ce n'est pas un bug, l'alerte se répétait chaque jour. Liste fermée, et pour l'absence seulement :
 * toute autre panne au même endroit est signalée. À retirer d'ici quand le SQL est lancé.
 */
const ABSENCES_PREVUES: { codes: string[]; ressource: string; mot?: string }[] = [
  { codes: ["PGRST202"], ressource: "rpc/nouvelles_vues" }, // sql/2026-12-29-mail-du-soir.sql
  { codes: ["42703", "PGRST204"], ressource: "creators", mot: "mail_du_soir" }, // même fichier
];

/** Fichier de l'app introuvable après une mise en ligne : l'app se recharge, ce n'est pas un bug du code. */
const FICHIER_PERIME =
  /dynamically imported module|Importing a module script failed|module script failed|ChunkLoadError|error loading dynamically|Unable to preload CSS|_result\.default|\._result\b|^Cannot read properties of undefined \(reading 'default'\)$/i;
export const estFichierPerime = (message: string): boolean => FICHIER_PERIME.test(message);

export type DbFailure = { status: number; url: string; method: string; body: unknown };

/** La table ou la fonction visée, sans la requête (les filtres peuvent contenir une adresse). */
function resource(url: string): string | null {
  const m = /\/rest\/v1\/([^?#]*)/.exec(url);
  if (!m) return null;
  return m[1].split("/").filter(Boolean).slice(0, 2).join("/").slice(0, 60) || "?";
}

/**
 * Le message à journaliser pour un refus de la base, ou null si ce n'est pas un bug du code.
 * Sans valeur saisie : pour les erreurs de valeur (22…), la valeur citée après « : » est retirée.
 */
export function dbBugMessage(f: DbFailure): string | null {
  if (!f || f.status < 400) return null;
  const res = resource(f.url);
  if (!res) return null;
  const b = (f.body && typeof f.body === "object" ? f.body : {}) as { code?: unknown; message?: unknown };
  const code = typeof b.code === "string" ? b.code : "";
  if (TRANSIENT_CODES.has(code) || TRANSIENT_STATUS.has(f.status)) return null;
  const isBug = BUG_CODES.has(code) || (f.status >= 500 && code !== "P0001");
  if (!isBug) return null;
  let msg = typeof b.message === "string" ? b.message.trim() : "";
  if (ABSENCES_PREVUES.some((a) => a.ressource === res && a.codes.includes(code) && (!a.mot || new RegExp(`\\b${a.mot}\\b`).test(msg)))) return null;
  if (code.startsWith("22")) msg = msg.replace(/:\s*[\s\S]*$/, "");
  const method = (f.method || "GET").toUpperCase();
  return `${code || `HTTP ${f.status}`}${msg ? ` ${msg.slice(0, 300)}` : ""} · ${method} ${res}`;
}

export type ReportRole = "agency" | "creator" | "";

/** Rôle accepté par le journal : agence, créateur, ou rien. */
export function reportRole(role: unknown): ReportRole {
  return role === "agency" || role === "creator" ? role : "";
}

/** Début du message d'une erreur de test (reconnu par le déclencheur Telegram). */
export const TEST_PREFIX = "[test]";

/** Message de l'erreur de test : unique à chaque clic, pour passer la règle « une fois par message ». */
export function testMessage(now: Date = new Date()): string {
  const quand = now.toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return `${TEST_PREFIX} Alerte de test envoyée depuis Diagnostic (${quand})`;
}
