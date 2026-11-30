import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { supabase } from "./supabase";
import { HANDLED_KEY, SNOOZE_KEY, localISO, parseHandled, parseSnooze, type HandledMap, type SnoozeMap } from "./aujourdhui";
import { CT_HANDLED_KEY, CT_SNOOZE_KEY } from "./creatorToday";
import {
  EMPTY_MARKS,
  ackMarks,
  delMark,
  fromLegacy,
  handledOf,
  markKey,
  mergeRemote,
  parseMarks,
  pendingOps,
  pruneMarks,
  putMark,
  snoozedOf,
  type MarksState,
  type SentOp,
  type TodayPage,
} from "./todayMarks";
import { delTodayMark, putTodayMarks, readTodayMarks } from "./todayMarksDb";

/*
 * « C'est fait » et « Demain » des pages Aujourd'hui, pour le compte connecté (agence :
 * src/views/Aujourdhui.tsx ; créateur : src/components/CreatorToday.tsx). Modèle : navSeen.
 *   - L'appareil garde sa copie (localStorage, une clé par compte : sur un appareil
 *     partagé, les gestes de Marc ne se mélangent pas à ceux de Gianni) : la page s'affiche
 *     tout de suite et marche hors ligne.
 *   - La table today_marks (SQL 2026-11-30) est lue à l'ouverture de la page et au retour
 *     sur l'app (au plus toutes les 30 s) ; chaque geste y est écrit aussitôt. Une écriture
 *     ratée (réseau) reste en file et repart à la synchro suivante.
 *   - Table absente (SQL pas encore lancé) : appareil seulement, sans erreur visible.
 *   - Aperçu de l'espace d'un créateur par l'agence : appareil seulement, jamais écrit
 *     dans la liste du compte.
 * Logique pure (fusion, file d'envoi) : src/lib/todayMarks.ts.
 */

type StoreId = TodayPage | "apercu";
/** `rev` : compteur des gestes faits ici et des envois confirmés (une lecture partie avant eux ne les efface pas). */
type Store = { uid: string; state: MarksState; rev: number; flushing: boolean; again: boolean; lastSync: number; subs: Set<() => void> };

const PAGE_OF: Record<StoreId, TodayPage> = { agence: "agence", createur: "createur", apercu: "createur" };
/** Anciennes clés par appareil (avant le 30/11), reprises une fois au nom du compte connecté. */
const LEGACY: Partial<Record<StoreId, { handled: string; snoozed: string }>> = {
  agence: { handled: HANDLED_KEY, snoozed: SNOOZE_KEY },
  createur: { handled: CT_HANDLED_KEY, snoozed: CT_SNOOZE_KEY },
};
const LAST_UID = "ttp:aujourdhui:gestes:compte";
const SYNC_GAP = 30_000;
const keyOf = (id: StoreId, uid: string) => `ttp:aujourdhui:gestes:${id}:${uid || "_"}`;

let remote = true; // table today_marks disponible (sinon : appareil seulement, pour la session)
const stores = new Map<StoreId, Store>();

const today = () => localISO(new Date());
function lsGet(k: string): string | null {
  try {
    return globalThis.localStorage?.getItem(k) ?? null;
  } catch {
    return null;
  }
}
function lsSet(k: string, v: string) {
  try {
    globalThis.localStorage?.setItem(k, v);
  } catch {
    /* stockage indisponible : mémoire de la session seulement */
  }
}
function lsDel(k: string) {
  try {
    globalThis.localStorage?.removeItem(k);
  } catch {
    /* rien à faire */
  }
}

function load(id: StoreId, uid: string): MarksState {
  const raw = lsGet(keyOf(id, uid));
  if (raw != null) return pruneMarks(parseMarks(raw), today());
  const legacy = LEGACY[id];
  if (!legacy) return EMPTY_MARKS;
  const s = fromLegacy(parseHandled(lsGet(legacy.handled)), parseSnooze(lsGet(legacy.snoozed)), today());
  if (uid) {
    lsSet(keyOf(id, uid), JSON.stringify(s));
    lsDel(legacy.handled);
    lsDel(legacy.snoozed);
  }
  return s;
}

function getStore(id: StoreId): Store {
  let s = stores.get(id);
  if (!s) {
    const uid = lsGet(LAST_UID) ?? "";
    s = { uid, state: load(id, uid), rev: 0, flushing: false, again: false, lastSync: 0, subs: new Set() };
    stores.set(id, s);
  }
  return s;
}

function commit(id: StoreId, s: Store, next: MarksState) {
  s.state = next;
  lsSet(keyOf(id, s.uid), JSON.stringify(next));
  s.subs.forEach((f) => f());
}

/** Le compte connecté ; s'il a changé, la copie de l'appareil de CE compte est rechargée. */
async function adoptUid(id: StoreId): Promise<string> {
  let uid = "";
  try {
    const { data } = await supabase.auth.getSession();
    uid = data.session?.user.id ?? "";
  } catch {
    uid = "";
  }
  const s = getStore(id);
  if (uid && uid !== s.uid) {
    lsSet(LAST_UID, uid);
    s.uid = uid;
    s.lastSync = 0;
    commit(id, s, load(id, uid));
  }
  return uid;
}

/** Envoie la file d'attente (poses et retraits) ; ce qui échoue reste pour la fois suivante. */
async function flush(id: StoreId): Promise<void> {
  const s = getStore(id);
  if (id === "apercu" || !remote || !s.uid) return;
  if (s.flushing) {
    s.again = true;
    return;
  }
  const { puts, dels, sent } = pendingOps(s.state);
  if (!sent.length) return;
  s.flushing = true;
  const uid = s.uid;
  const page = PAGE_OF[id];
  const done: SentOp[] = [];
  try {
    const p = await putTodayMarks(page, uid, puts);
    if (p === "missing") {
      remote = false;
      return;
    }
    if (p === "ok") done.push(...sent.filter((o) => o.op === "put"));
    for (const d of dels) {
      const r = await delTodayMark(page, d.kind, d.item);
      if (r === "missing") {
        remote = false;
        return;
      }
      if (r === "ok") done.push({ key: markKey(d.kind, d.item), op: "del" });
    }
  } finally {
    s.flushing = false;
    if (s.uid === uid && done.length) {
      s.rev += 1;
      commit(id, s, ackMarks(s.state, done));
    }
  }
  if (s.again) {
    s.again = false;
    await flush(id);
  }
}

/** Synchro : la file part d'abord, puis la liste du compte est relue et fusionnée. */
async function sync(id: StoreId, force: boolean): Promise<void> {
  const uid = await adoptUid(id);
  const s = getStore(id);
  if (!uid || id === "apercu" || !remote) return;
  if (!force && Date.now() - s.lastSync < SYNC_GAP) return;
  s.lastSync = Date.now();
  await flush(id);
  if (!remote) return;
  const rev = s.rev;
  const r = await readTodayMarks(PAGE_OF[id]);
  if (!r.ok) {
    if (r.missing) remote = false;
    return;
  }
  // Un geste ou un envoi confirmé pendant la lecture : elle est peut-être d'avant lui, la suivante fusionnera.
  if (s.uid === uid && s.rev === rev) commit(id, s, mergeRemote(s.state, r.rows, today()));
  else s.lastSync = 0;
}

function change(id: StoreId, fn: (s: MarksState, day: string) => MarksState) {
  const s = getStore(id);
  s.rev += 1;
  let next = fn(s.state, today());
  // Rien ne partira (aperçu) ou la table manque : pas de retrait à garder en file. Les poses
  // restent en file (elles expirent avec leur jour) pour suivre le compte une fois le SQL lancé.
  if (id === "apercu" || !remote) {
    const pending: MarksState["pending"] = {};
    if (id !== "apercu") for (const [k, op] of Object.entries(next.pending)) if (op === "put") pending[k] = op;
    next = { marks: next.marks, pending };
  }
  commit(id, s, next);
  void flush(id);
}

export type TodayMarks = {
  /** « C'est fait » : id → jour et titre (même forme qu'avant). */
  handled: HandledMap;
  /** « Demain » : id → jour de retour. */
  snoozed: SnoozeMap;
  markDone: (item: string, label: string) => void;
  unmarkDone: (item: string) => void;
  snoozeUntil: (item: string, day: string) => void;
};

/** Les gestes de la page Aujourd'hui (`apercu` : espace d'un créateur vu par l'agence, appareil seulement). */
export function useTodayMarks(page: TodayPage, opts: { apercu?: boolean } = {}): TodayMarks {
  const id: StoreId = opts.apercu ? "apercu" : page;
  const subscribe = useCallback(
    (f: () => void) => {
      const s = getStore(id);
      s.subs.add(f);
      return () => {
        s.subs.delete(f);
      };
    },
    [id],
  );
  const state = useSyncExternalStore(subscribe, () => getStore(id).state, () => EMPTY_MARKS);

  useEffect(() => {
    void sync(id, true);
    const back = () => {
      if (document.visibilityState === "visible") void sync(id, false);
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [id]);

  const handled = useMemo(() => handledOf(state), [state]);
  const snoozed = useMemo(() => snoozedOf(state), [state]);
  const markDone = useCallback((item: string, label: string) => change(id, (s, d) => putMark(s, { kind: "fait", item, day: d, label }, d)), [id]);
  const unmarkDone = useCallback((item: string) => change(id, (s, d) => delMark(s, "fait", item, d)), [id]);
  const snoozeUntil = useCallback((item: string, day: string) => change(id, (s, d) => putMark(s, { kind: "demain", item, day, label: "" }, d)), [id]);
  return { handled, snoozed, markDone, unmarkDone, snoozeUntil };
}
