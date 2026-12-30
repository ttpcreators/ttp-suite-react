/**
 * Copie des écrans du matin gardée sur l'appareil : les règles (logique pure, sans React ni
 * Supabase). Le rangement (IndexedDB, sinon localStorage) vit dans `viewCopyStore.ts`, le
 * branchement sur le cache des pages dans `viewCache.ts`.
 *
 * - Liste blanche : seules les clés de `COPY_KEYS` vont sur l'appareil (Accueil, To-do,
 *   Planning, Collabs, liste des Mails ; depuis le 13/12, Créateurs sans leur chiffre
 *   d'affaires, Pipeline et Briefs). Jamais l'argent réservé aux fondateurs (Facturation,
 *   Compta, Reversements, Relances, chiffre d'affaires), jamais le texte des mails ni les
 *   brouillons, ni le Répertoire (trop lourd) : une clé absente de la liste
 *   n'est jamais écrite.
 * - Chaque copie est rangée par compte (`uid`), porte sa version de format et sa date ;
 *   au-delà de 7 jours, elle est ignorée puis effacée.
 * - Le rôle agence du compte est retenu aussi (`PROFILE_KEY`) : sans lui, l'app hors ligne
 *   n'irait jamais jusqu'aux pages (le profil se lit sur le réseau).
 */
import { fmtDay } from "./dates";

/** Version du format des enregistrements : la changer rend toutes les copies illisibles. */
export const COPY_VERSION = 1;
/** Durée de vie d'une copie. */
export const COPY_MAX_AGE_MS = 7 * 24 * 3600_000;
/** Tolérance d'horloge : une copie datée de plus loin dans le futur est ignorée. */
const CLOCK_SKEW_MS = 5 * 60_000;
/** Taille maximale d'une copie (caractères JSON) : au-delà, elle n'est pas gardée. */
export const COPY_MAX_CHARS = 2_000_000;
/** Liste des mails : seuls les fils les plus récents sont gardés. */
export const MAIL_LIST_MAX = 60;
/** Clé interne du rôle retenu (jamais lue ni écrite par une page). */
export const PROFILE_KEY = "__profil__";
/** Attente maximale de la lecture de la copie avant d'afficher la coque (src/App.tsx). */
export const COPY_READ_WAIT_MS = 600;
/** Profil sans réponse du réseau au bout de ce délai : le rôle retenu ouvre la coque (src/App.tsx). */
export const PROFILE_COPY_WAIT_MS = 6000;

type Rule = {
  /** Forme des données de la clé : l'augmenter quand la page change la forme de ce qu'elle range. */
  shape: number;
  /** Nettoyage avant d'écrire sur l'appareil (null = ne rien garder). */
  clean?: (v: unknown) => unknown;
};

/**
 * Liste des mails : les fils (expéditeur, objet, date, non lu) sans l'extrait du texte, réduite
 * à la première page. L'extrait est remplacé par une espace insécable pour garder la hauteur
 * des lignes, jusqu'à ce que la liste fraîche arrive.
 */
function cleanMailList(v: unknown): unknown {
  if (!v || typeof v !== "object") return null;
  const s = v as { threads?: unknown };
  if (!Array.isArray(s.threads)) return null;
  const threads = s.threads
    .slice(0, MAIL_LIST_MAX)
    .filter((t): t is Record<string, unknown> => !!t && typeof t === "object")
    .map((t) => ({ ...t, snippet: " " }));
  return { ...s, threads, next: null, pages: 1 };
}

/**
 * Créateurs : la liste telle que la page la range (src/views/Roster.tsx), sans le chiffre
 * d'affaires de chacun, qui ne va jamais sur l'appareil (remplacé par le vide de la page).
 */
function cleanRoster(v: unknown): unknown {
  if (!Array.isArray(v)) return null;
  return v.filter((c): c is Record<string, unknown> => !!c && typeof c === "object").map((c) => ({ ...c, ca: "—" }));
}

/** Clés du cache des pages (src/lib/viewCache.ts) gardées sur l'appareil. */
export const COPY_KEYS: Readonly<Record<string, Rule>> = {
  // Accueil (src/views/Aujourdhui.tsx) ; « todos » est partagée avec To-do.
  todos: { shape: 1 },
  "aujourdhui:events": { shape: 1 },
  "aujourdhui:briefs": { shape: 1 },
  "aujourdhui:collabs": { shape: 2 },
  "aujourdhui:collabSteps": { shape: 1 },
  "aujourdhui:statsCreators": { shape: 1 },
  "aujourdhui:depots": { shape: 1 },
  "aujourdhui:publications": { shape: 1 },
  // Le prénom de son assistant (src/lib/useAssistant.ts) : là dès l'ouverture.
  assistant: { shape: 1 },
  // Planning (src/views/Planning.tsx, agenda).
  events: { shape: 1 },
  // Collabs (src/views/Collabs.tsx) et collabs en cours lues par Mails pour ses étiquettes.
  collabs: { shape: 1 },
  "mails:collabs": { shape: 1 },
  // Liste des Mails (src/views/Mails.tsx), sans le texte.
  "mails:list:inbox": { shape: 1, clean: cleanMailList },
  "mails:list:sent": { shape: 1, clean: cleanMailList },
  // Créateurs (src/views/Roster.tsx), sans leur chiffre d'affaires.
  roster: { shape: 1, clean: cleanRoster },
  // Pipeline (src/views/Prospection.tsx) et Briefs (src/views/Briefs.tsx).
  prospects: { shape: 1 },
  briefs: { shape: 1 },
};

/** Clés lues par chaque page : la mention « À jour à … » s'affiche tant que l'une d'elles vient de la copie. */
export const PAGE_COPY_KEYS: Readonly<Record<string, readonly string[]>> = {
  aujourdhui: ["todos", "aujourdhui:events", "aujourdhui:briefs"],
  todo: ["todos"],
  planning: ["events"],
  collabs: ["collabs"],
  mails: ["mails:list:inbox", "mails:list:sent"],
  roster: ["roster"],
  prospection: ["prospects"],
  briefs: ["briefs"],
};

export type CopyRecord = { id: string; uid: string; key: string; v: string; at: number; json: string };
export type CopyEntry = { key: string; value: unknown; at: number };
export type ProfileCopy = { role: "agency"; agency_role: "founder" | "member" };

export function isCopyKey(key: string): boolean {
  return Object.prototype.hasOwnProperty.call(COPY_KEYS, key);
}

/** Version attendue d'un enregistrement (null : clé jamais gardée). */
export function copyVersionOf(key: string): string | null {
  if (key === PROFILE_KEY) return `${COPY_VERSION}.p1`;
  return isCopyKey(key) ? `${COPY_VERSION}.${COPY_KEYS[key].shape}` : null;
}

/** Identifiant d'un enregistrement : le compte, puis la clé. */
export function copyRecordId(uid: string, key: string): string {
  return `${uid}|${key}`;
}

/** Copie encore valable à `now` (ni trop vieille, ni datée du futur). */
export function copyFresh(at: number, now: number): boolean {
  return Number.isFinite(at) && at <= now + CLOCK_SKEW_MS && now - at <= COPY_MAX_AGE_MS;
}

/**
 * Enregistrement prêt à ranger, ou null : clé hors liste blanche, rien à garder, données
 * illisibles ou trop lourdes. Le JSON fige les données (plus de référence partagée avec la page).
 */
export function makeCopyRecord(uid: string, key: string, value: unknown, now: number, maxChars = COPY_MAX_CHARS): CopyRecord | null {
  const v = copyVersionOf(key);
  if (!uid || !v || value == null) return null;
  const rule = key === PROFILE_KEY ? undefined : COPY_KEYS[key];
  let json: string;
  try {
    const cleaned = rule?.clean ? rule.clean(value) : value;
    if (cleaned == null) return null;
    json = JSON.stringify(cleaned);
  } catch {
    return null;
  }
  if (typeof json !== "string" || json.length > maxChars) return null;
  return { id: copyRecordId(uid, key), uid, key, v, at: now, json };
}

/** Lit un enregistrement rangé : ses données seulement s'il appartient à ce compte, est à jour de format et pas expiré. */
export function readCopyRecord(rec: unknown, uid: string, now: number): CopyEntry | null {
  if (!rec || typeof rec !== "object") return null;
  const r = rec as Partial<CopyRecord>;
  if (typeof r.key !== "string" || !uid || r.uid !== uid || r.id !== copyRecordId(uid, r.key)) return null;
  if (r.v !== copyVersionOf(r.key)) return null;
  if (typeof r.at !== "number" || !copyFresh(r.at, now)) return null;
  if (typeof r.json !== "string") return null;
  try {
    return { key: r.key, value: JSON.parse(r.json) as unknown, at: r.at };
  } catch {
    return null;
  }
}

/** Identifiant d'un enregistrement quelconque (pour effacer ce qui est illisible). */
export function copyIdOf(rec: unknown): string | null {
  return rec && typeof rec === "object" && typeof (rec as { id?: unknown }).id === "string" ? (rec as { id: string }).id : null;
}

/** Tout effacer avant de lire : l'appareil a servi à un autre compte, ou personne n'est noté. */
export function mustWipe(owner: string | null, uid: string): boolean {
  return !owner || owner !== uid;
}

/** Rôle à retenir : un compte agence seulement (un créateur ou un compte non rattaché ne garde rien). */
export function profileForCopy(row: { role?: string | null; agency_role?: string | null } | null | undefined): ProfileCopy | null {
  if (!row || row.role !== "agency") return null;
  return { role: "agency", agency_role: row.agency_role === "founder" ? "founder" : "member" };
}

/** Relit un rôle retenu (null si la forme ne va pas). */
export function readProfileCopy(v: unknown): ProfileCopy | null {
  if (!v || typeof v !== "object") return null;
  const p = v as { role?: unknown; agency_role?: unknown };
  if (p.role !== "agency" || (p.agency_role !== "founder" && p.agency_role !== "member")) return null;
  return { role: "agency", agency_role: p.agency_role };
}

/**
 * Date à afficher pour une page (« À jour à … ») d'après ses clés `keys`, ou null :
 * - null dès qu'une de ses clés a reçu des données fraîches (le réseau a répondu pour elle) ;
 * - sinon la plus ancienne copie qu'elle affiche (clé venue de l'appareil et lue par une page).
 */
export function pageCopyAt(
  keys: readonly string[],
  s: { copies: ReadonlyMap<string, { at: number }>; read: ReadonlySet<string>; isFresh: (key: string) => boolean },
): number | null {
  let out: number | null = null;
  for (const k of keys) {
    if (s.isFresh(k)) return null;
    const c = s.copies.get(k);
    if (!c || !s.read.has(k)) continue;
    if (out === null || c.at < out) out = c.at;
  }
  return out;
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Mention discrète : « À jour à 14:32 », « À jour hier à 14:32 », « À jour le 28 nov. à 14:32 ». */
export function copyAgeLabel(at: number, now: Date = new Date()): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (sameDay(d, now)) return `À jour à ${time}`;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (sameDay(d, yesterday)) return `À jour hier à ${time}`;
  return `À jour le ${fmtDay(d, "fr-FR", now)} à ${time}`;
}

/** Échec de lecture dû au réseau (pas une réponse du serveur) : hors ligne, ou requête sans réponse. */
export function isNetworkFailure(message: string | null | undefined, onLine?: boolean): boolean {
  if (onLine === false) return true;
  return /failed to fetch|load failed|networkerror|network request failed|fetch failed|network connection was lost/i.test(message ?? "");
}
