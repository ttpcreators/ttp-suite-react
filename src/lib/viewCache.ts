/**
 * Cache mémoire (par vue) pour éviter le flash « Chargement… » au changement de
 * page. À la 1ʳᵉ visite, la vue charge normalement puis stocke le résultat ici.
 * Aux visites suivantes, les données s'affichent INSTANTANÉMENT (plus d'état
 * vide/loading qui clignote), pendant que la vue re-fetch en arrière-plan
 * (voir `useLive` pour la resynchro multi-appareils).
 *
 * Copie sur l'appareil (30/11) : pour un compte agence, les écrans du matin (liste blanche
 * `COPY_KEYS` de `viewCopy.ts` : Accueil, To-do, Planning, Collabs, liste des Mails ; depuis
 * le 13/12, Créateurs sans leur chiffre d'affaires, Pipeline et Briefs) sont
 * aussi gardés sur l'appareil (`viewCopyStore.ts`). À l'ouverture suivante, ils remplissent
 * ce cache avant l'affichage des pages ; chaque page les montre tout de suite avec la mention
 * « À jour à … » (`useCopyAge`), puis les remplace par les données fraîches du réseau.
 * Toutes les autres clés restent en mémoire seulement (perdues au rechargement).
 * Effacée à la déconnexion et au changement de compte (src/App.tsx).
 */
import { superposer, type Ligne } from "./attente";
import { fileAttente, retenirCopies } from "./attenteDb";
import { effacerWidgets } from "./natif";
import { retirerRaccourcis } from "./raccourcis";
import { pageCopyAt, profileForCopy, type ProfileCopy } from "./viewCopy";
import { CopyStore, browserOwner, clearBrowserStorageCopies, openCopyBackend } from "./viewCopyStore";

const store = new Map<string, unknown>();

/** Clés dont la valeur vient encore de la copie de l'appareil (date de la copie, valeur posée). */
const copies = new Map<string, { at: number; ref: unknown }>();
/** Clés de la copie qu'une page a lues (seules celles-là comptent pour la mention « À jour à … »). */
const copiesRead = new Set<string>();
const listeners = new Set<() => void>();
/** Compte dont les nouvelles données s'écrivent sur l'appareil (agence confirmée). */
let liveUid: string | null = null;
let appliedUid: string | null = null;
let flushHooked = false;

const disk = new CopyStore({ open: openCopyBackend, owner: browserOwner(), clearExtra: clearBrowserStorageCopies });

function changed() {
  listeners.forEach((l) => {
    try {
      l();
    } catch {
      /* un abonné en erreur ne casse pas les autres */
    }
  });
}
// getCache est lu pendant le rendu des pages : on prévient les abonnés juste après.
const changedSoon = () => queueMicrotask(changed);

/** Les clés qui portent les lignes d'une table telles quelles : ce qui attend le réseau s'y ajoute (attente.ts). */
const TABLE_DE: Readonly<Record<string, string>> = {
  todos: "todos",
  ideas: "ideas",
  events: "events",
  "aujourdhui:events": "events",
  contacts: "contacts",
  prospects: "prospects",
  collabs: "collabs",
  "aujourdhui:collabs": "collabs",
  briefs: "briefs",
  "aujourdhui:briefs": "briefs",
  gifting: "gifting",
};

export function getCache<T>(key: string): T | null {
  if (!store.has(key)) return null;
  if (copies.has(key) && !copiesRead.has(key)) {
    copiesRead.add(key);
    changedSoon();
  }
  const v = store.get(key);
  const table = TABLE_DE[key];
  return (table && Array.isArray(v) ? superposer(table, v as Ligne[], fileAttente()) : v) as T;
}

export function setCache<T>(key: string, value: T): void {
  const had = store.get(key) != null;
  store.set(key, value);
  const c = copies.get(key);
  // Première donnée fraîche d'une clé sans copie : la mention d'une page peut tomber.
  if (!had && value != null && copies.size) changedSoon();
  if (c) {
    // La page range à nouveau la copie telle quelle (Mails le fait à chaque rendu) : rien de frais.
    if (c.ref === value) return;
    copies.delete(key);
    copiesRead.delete(key);
    changedSoon();
  }
  if (liveUid) disk.write(liveUid, key, value);
}

/** Lit la copie gardée sur l'appareil pour ce compte (sans rien afficher) ; renvoie le rôle retenu. */
export function startCopies(uid: string): Promise<ProfileCopy | null> {
  return disk.prepare(uid).then(
    (s) => s.profile,
    () => null,
  );
}

/**
 * Compte agence confirmé (profil lu, ou rôle retenu hors ligne) : la copie déjà lue remplit les
 * clés encore vides, puis les nouvelles données s'écrivent sur l'appareil. À appeler AVANT
 * d'afficher les pages (elles lisent le cache à leur premier rendu). Une copie lue trop tard
 * n'est pas utilisée.
 * `write` faux (app ouverte en lecture, session expirée hors connexion : sessionHorsLigne.ts) :
 * la copie est montrée mais rien n'est écrit sur l'appareil ; un appel suivant avec `write`
 * vrai (la session est revenue) ouvre les écritures.
 */
export function applyCopies(uid: string, write = true): void {
  if (write && liveUid !== uid) {
    liveUid = uid;
    disk.enable(uid);
  }
  if (appliedUid === uid) return;
  appliedUid = uid;
  const staged = disk.stagedFor(uid);
  if (staged?.entries.length) {
    // Ce que la base disait à la dernière ouverture : sert à voir si un autre a changé la même chose.
    retenirCopies(Object.fromEntries(staged.entries.filter((e) => TABLE_DE[e.key] === e.key && Array.isArray(e.value)).map((e) => [e.key, e.value as Ligne[]])));
    for (const e of staged.entries) {
      if (store.has(e.key)) continue;
      store.set(e.key, e.value);
      copies.set(e.key, { at: e.at, ref: e.value });
    }
    // Appelée pendant le rendu de la coque : les abonnés sont prévenus juste après.
    changedSoon();
  }
  if (!flushHooked && typeof window !== "undefined") {
    flushHooked = true;
    // iPhone : l'app peut être fermée dès qu'elle passe en arrière-plan.
    const flush = () => void disk.flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush();
    });
  }
}

/** Retient (ou oublie) le rôle du compte pour pouvoir ouvrir l'app sans réseau. */
export function saveProfileCopy(uid: string, row: { role?: string | null; agency_role?: string | null } | null): Promise<void> {
  return disk.saveProfile(uid, profileForCopy(row));
}

/**
 * Efface la copie de l'appareil (déconnexion, autre compte, rôle changé). Rend la main au plus
 * tard après `maxMs` : sans compte noté, ce qui resterait est effacé au démarrage suivant.
 */
export function wipeCopies(maxMs = 1500): Promise<void> {
  liveUid = null;
  appliedUid = null;
  retirerRaccourcis(); // app iPhone : le menu de l'icône
  void effacerWidgets(); // app iPhone : l'écran d'accueil non plus ne garde rien
  for (const k of copies.keys()) store.delete(k);
  copies.clear();
  copiesRead.clear();
  changed();
  return Promise.race([disk.wipe().catch(() => undefined), new Promise<void>((r) => setTimeout(r, maxMs))]);
}

/** Vrai tant que la valeur de `key` vient de la copie de l'appareil. */
export function isFromCopy(key: string): boolean {
  return copies.has(key);
}

/** Donnée reçue du réseau pendant cette ouverture (une valeur vide ne compte pas). */
const isFresh = (key: string) => store.get(key) != null && !copies.has(key);

/** Date de la copie encore affichée par une page de clés `keys` (null : le réseau a répondu). */
export function copyAgeFor(keys: readonly string[]): number | null {
  return pageCopyAt(keys, { copies, read: copiesRead, isFresh });
}

export function subscribeCopies(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
