/**
 * Rangement sur l'appareil de la copie des écrans (règles dans `viewCopy.ts`).
 *
 * - IndexedDB de préférence (base `ttp-copies`) ; sinon localStorage, plafonné à
 *   `LS_CAP_CHARS` caractères pour toute la copie ; sinon rien (l'app marche comme avant).
 * - Le compte propriétaire est noté à part (`ttp:copie-compte`) : à l'ouverture par un autre
 *   compte, ou si personne n'est noté (après une déconnexion), tout est effacé avant de lire.
 * - Les écritures sont regroupées (une par clé et par seconde au plus) et toujours précédées de
 *   la vérification du propriétaire. Un effacement annule les écritures en cours.
 *
 * Aucune dépendance au DOM au chargement : le module s'importe sous Node (tests).
 */
import {
  PROFILE_KEY,
  copyIdOf,
  copyRecordId,
  isCopyKey,
  makeCopyRecord,
  mustWipe,
  readCopyRecord,
  readProfileCopy,
  type CopyEntry,
  type CopyRecord,
  type ProfileCopy,
} from "./viewCopy";

export interface CopyBackend {
  all(): Promise<unknown[]>;
  put(rec: CopyRecord): Promise<void>;
  remove(ids: string[]): Promise<void>;
  clear(): Promise<void>;
}

/** Compte propriétaire de la copie (noté hors de la copie elle-même). */
export interface OwnerStore {
  get(): string | null;
  set(uid: string): void;
  clear(): void;
}

export type Staged = { uid: string; entries: CopyEntry[]; profile: ProfileCopy | null };

/** Préfixe des enregistrements en localStorage (repli sans IndexedDB). */
export const LS_PREFIX = "ttp:copie:";
/** Clé du compte propriétaire (hors préfixe : jamais prise pour un enregistrement). */
export const OWNER_KEY = "ttp:copie-compte";
/** Plafond de la copie en localStorage (caractères, toutes clés comprises). */
export const LS_CAP_CHARS = 1_500_000;

type KV = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

/** Copie en mémoire (tests). */
export function memoryBackend(): CopyBackend & { rows: Map<string, CopyRecord> } {
  const rows = new Map<string, CopyRecord>();
  return {
    rows,
    all: async () => [...rows.values()],
    put: async (rec) => {
      rows.set(rec.id, rec);
    },
    remove: async (ids) => {
      for (const id of ids) rows.delete(id);
    },
    clear: async () => {
      rows.clear();
    },
  };
}

function prefixedKeys(storage: KV): string[] {
  const out: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && k.startsWith(LS_PREFIX)) out.push(k);
  }
  return out;
}

/** Efface les enregistrements du repli localStorage (sans toucher au reste du stockage). */
export function clearStorageCopies(storage: KV): void {
  for (const k of prefixedKeys(storage)) storage.removeItem(k);
}

/** Repli localStorage : un enregistrement par clé, plafond `cap` pour l'ensemble. */
export function storageBackend(storage: KV, cap = LS_CAP_CHARS): CopyBackend {
  return {
    all: async () =>
      prefixedKeys(storage).map((k) => {
        try {
          return JSON.parse(storage.getItem(k) ?? "null") as unknown;
        } catch {
          return null;
        }
      }),
    put: async (rec) => {
      const key = LS_PREFIX + rec.id;
      const text = JSON.stringify(rec);
      let used = 0;
      for (const k of prefixedKeys(storage)) if (k !== key) used += storage.getItem(k)?.length ?? 0;
      // Trop lourd : l'ancienne copie de cette clé part aussi (jamais de copie périmée gardée à la place).
      if (used + text.length > cap) {
        storage.removeItem(key);
        return;
      }
      try {
        storage.setItem(key, text);
      } catch {
        storage.removeItem(key);
      }
    },
    remove: async (ids) => {
      for (const id of ids) storage.removeItem(LS_PREFIX + id);
    },
    clear: async () => clearStorageCopies(storage),
  };
}

/** Propriétaire noté dans un stockage clé-valeur (localStorage). */
export function storageOwner(storage: () => KV | null): OwnerStore {
  return {
    get: () => {
      try {
        return storage()?.getItem(OWNER_KEY) ?? null;
      } catch {
        return null;
      }
    },
    set: (uid) => {
      try {
        storage()?.setItem(OWNER_KEY, uid);
      } catch {
        /* stockage plein ou bloqué : la copie sera effacée au prochain démarrage */
      }
    },
    clear: () => {
      try {
        storage()?.removeItem(OWNER_KEY);
      } catch {
        /* stockage bloqué */
      }
    },
  };
}

const DB_NAME = "ttp-copies";
const DB_STORE = "copies";
/** Safari peut laisser l'ouverture d'IndexedDB sans réponse : au-delà, on passe au repli. */
const IDB_OPEN_TIMEOUT_MS = 1500;

function idbDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** Copie dans IndexedDB, ou null si indisponible (navigateur, mode privé, ouverture bloquée). */
export function openIdbBackend(): Promise<CopyBackend | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (b: CopyBackend | null) => {
      if (settled) return;
      settled = true;
      resolve(b);
    };
    const timer = setTimeout(() => finish(null), IDB_OPEN_TIMEOUT_MS);
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, 1);
    } catch {
      clearTimeout(timer);
      finish(null);
      return;
    }
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(DB_STORE)) req.result.createObjectStore(DB_STORE, { keyPath: "id" });
    };
    req.onerror = () => {
      clearTimeout(timer);
      finish(null);
    };
    req.onblocked = () => {
      clearTimeout(timer);
      finish(null);
    };
    req.onsuccess = () => {
      clearTimeout(timer);
      const db = req.result;
      // Arrivée trop tard (repli déjà choisi) : on referme.
      if (settled) {
        db.close();
        return;
      }
      db.onversionchange = () => db.close();
      // Chaque opération crée sa transaction tout de suite (dans l'appel) : l'ordre des appels
      // est l'ordre d'exécution, un effacement demandé après une écriture passe après elle.
      finish({
        all: () => {
          const tx = db.transaction(DB_STORE, "readonly");
          const r = tx.objectStore(DB_STORE).getAll();
          return idbDone(tx).then(() => (r.result as unknown[]) ?? []);
        },
        put: (rec) => {
          const tx = db.transaction(DB_STORE, "readwrite");
          tx.objectStore(DB_STORE).put(rec);
          return idbDone(tx);
        },
        remove: (ids) => {
          const tx = db.transaction(DB_STORE, "readwrite");
          const st = tx.objectStore(DB_STORE);
          for (const id of ids) st.delete(id);
          return idbDone(tx);
        },
        clear: () => {
          const tx = db.transaction(DB_STORE, "readwrite");
          tx.objectStore(DB_STORE).clear();
          return idbDone(tx);
        },
      });
    };
  });
}

function browserStorage(): KV | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** IndexedDB, sinon localStorage plafonné, sinon rien. Avec IndexedDB, un ancien repli localStorage est effacé. */
export async function openCopyBackend(): Promise<CopyBackend | null> {
  const idb = await openIdbBackend().catch(() => null);
  const ls = browserStorage();
  if (idb) {
    if (ls) {
      try {
        clearStorageCopies(ls);
      } catch {
        /* stockage bloqué */
      }
    }
    return idb;
  }
  return ls ? storageBackend(ls) : null;
}

export const browserOwner = (): OwnerStore => storageOwner(browserStorage);

/** Efface le repli localStorage du navigateur (en plus de la copie ouverte). */
export function clearBrowserStorageCopies(): void {
  const ls = browserStorage();
  if (!ls) return;
  try {
    clearStorageCopies(ls);
  } catch {
    /* stockage bloqué */
  }
}

type StoreOptions = {
  open: () => Promise<CopyBackend | null>;
  owner: OwnerStore;
  now?: () => number;
  debounceMs?: number;
  maxChars?: number;
  /** Effacement en plus de la copie ouverte (le repli localStorage). */
  clearExtra?: () => void;
};

/** La copie d'un appareil : lecture pour un compte, écritures regroupées, effacement. */
export class CopyStore {
  private backendP: Promise<CopyBackend | null> | null = null;
  private prepared: { uid: string; p: Promise<Staged> } | null = null;
  private ready: Staged | null = null;
  private writeUid: string | null = null;
  private pending = new Map<string, unknown>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Augmente à chaque effacement : une écriture partie avant ne se pose jamais après. */
  private epoch = 0;
  private readonly opts: StoreOptions;

  constructor(opts: StoreOptions) {
    this.opts = opts;
  }

  private now(): number {
    return (this.opts.now ?? Date.now)();
  }

  private backend(): Promise<CopyBackend | null> {
    this.backendP ??= this.opts.open().catch(() => null);
    return this.backendP;
  }

  /**
   * Lit la copie de ce compte (une seule fois par compte). Appareil d'un autre compte ou sans
   * propriétaire : tout est effacé et rien n'est lu. Ce qui est expiré ou illisible est effacé.
   */
  prepare(uid: string): Promise<Staged> {
    if (this.prepared?.uid === uid) return this.prepared.p;
    this.ready = null;
    const epoch = this.epoch;
    const p = (async (): Promise<Staged> => {
      const empty: Staged = { uid, entries: [], profile: null };
      const b = await this.backend();
      if (!b || epoch !== this.epoch) return empty;
      try {
        if (mustWipe(this.opts.owner.get(), uid)) {
          await b.clear();
          if (epoch !== this.epoch) return empty;
          this.opts.owner.set(uid);
          return empty;
        }
        const now = this.now();
        const rows = await b.all();
        if (epoch !== this.epoch) return empty;
        const entries: CopyEntry[] = [];
        let profile: ProfileCopy | null = null;
        const drop: string[] = [];
        for (const rec of rows) {
          const e = readCopyRecord(rec, uid, now);
          if (!e) {
            const id = copyIdOf(rec);
            if (id) drop.push(id);
          } else if (e.key === PROFILE_KEY) profile = readProfileCopy(e.value);
          else entries.push(e);
        }
        if (drop.length) void b.remove(drop).catch(() => undefined);
        return { uid, entries, profile };
      } catch {
        return empty;
      }
    })().then((s) => {
      if (this.prepared?.p === p && epoch === this.epoch) this.ready = s;
      return s;
    });
    this.prepared = { uid, p };
    return p;
  }

  /** Copie déjà lue pour ce compte (null si la lecture n'est pas finie). */
  stagedFor(uid: string): Staged | null {
    return this.ready?.uid === uid ? this.ready : null;
  }

  /** À partir d'ici, les données de ce compte s'écrivent sur l'appareil. */
  enable(uid: string): void {
    this.writeUid = uid;
  }

  /** Note une valeur à écrire (clés de la liste blanche, compte activé seulement). */
  write(uid: string, key: string, value: unknown): void {
    if (!uid || uid !== this.writeUid || !isCopyKey(key) || value == null) return;
    this.pending.set(key, value);
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.opts.debounceMs ?? 1000);
  }

  /** Écrit tout de suite ce qui attend (passage en arrière-plan, tests). */
  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const uid = this.writeUid;
    if (!uid || !this.pending.size) return;
    const batch = [...this.pending];
    this.pending.clear();
    const epoch = this.epoch;
    await this.prepare(uid);
    const b = await this.backend();
    if (!b) return;
    const now = this.now();
    for (const [key, value] of batch) {
      // Vérifié juste avant l'appel, qui crée sa transaction aussitôt : un effacement
      // demandé entre-temps passe forcément après ou annule l'écriture.
      if (epoch !== this.epoch || uid !== this.writeUid) return;
      const rec = makeCopyRecord(uid, key, value, now, this.opts.maxChars);
      try {
        // Trop lourd ou illisible : l'ancienne copie de la clé est retirée.
        await (rec ? b.put(rec) : b.remove([copyRecordId(uid, key)]));
      } catch {
        /* stockage plein ou fermé : la page marche sans */
      }
    }
  }

  /** Retient le rôle agence du compte ; un autre rôle efface celui retenu. */
  async saveProfile(uid: string, profile: ProfileCopy | null): Promise<void> {
    const epoch = this.epoch;
    await this.prepare(uid);
    const b = await this.backend();
    if (!b || epoch !== this.epoch || this.opts.owner.get() !== uid) return;
    const rec = profile ? makeCopyRecord(uid, PROFILE_KEY, profile, this.now(), this.opts.maxChars) : null;
    try {
      await (rec ? b.put(rec) : b.remove([copyRecordId(uid, PROFILE_KEY)]));
    } catch {
      /* stockage plein ou fermé */
    }
  }

  /** Efface toute la copie de l'appareil (tous comptes) et annule les écritures en cours. */
  async wipe(): Promise<void> {
    this.epoch++;
    this.pending.clear();
    this.writeUid = null;
    this.prepared = null;
    this.ready = null;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.opts.owner.clear();
    try {
      this.opts.clearExtra?.();
    } catch {
      /* stockage bloqué */
    }
    const b = await this.backend();
    try {
      await b?.clear();
    } catch {
      /* stockage fermé : sans propriétaire noté, tout sera effacé au prochain démarrage */
    }
  }
}
