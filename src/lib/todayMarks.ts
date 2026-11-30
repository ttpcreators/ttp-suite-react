import type { HandledMap, SnoozeMap } from "./aujourdhui";

/**
 * « C'est fait » et « Demain » des pages Aujourd'hui (agence et créateur), gardés par compte
 * (logique PURE, testée par todayMarks.test.ts). La vérité est la table `today_marks`
 * (SQL 2026-11-30, une liste par compte et par page) ; l'appareil en garde une copie
 * (localStorage) avec les écritures que la base n'a pas encore confirmées (`pending`) :
 * elles survivent à une coupure réseau et repartent à la synchro suivante. Tant que la
 * table n'existe pas, tout reste sur l'appareil, comme avant.
 *   - « fait »   : caché le jour `day` seulement (et compté dans « déjà faites ») ;
 *   - « demain » : caché jusqu'à la veille de `day` (jour où la ligne revient).
 */

export type TodayPage = "agence" | "createur";
export type MarkKind = "fait" | "demain";
export type Mark = { kind: MarkKind; item: string; day: string; label: string };
export type MarkOp = "put" | "del";
export type MarksState = { marks: Record<string, Mark>; pending: Record<string, MarkOp> };
/** Une écriture envoyée à la base (pour ne retirer de la file que ce qui n'a pas changé depuis). */
export type SentOp = { key: string; op: MarkOp; day?: string; label?: string };

export const EMPTY_MARKS: MarksState = { marks: {}, pending: {} };
/** Mêmes bornes que la table (item 300 caractères, label 300). */
export const MAX_ITEM = 300;
export const MAX_LABEL = 300;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const KINDS: MarkKind[] = ["fait", "demain"];

export const markKey = (kind: MarkKind, item: string) => `${kind}|${item}`;

/** Encore utile ce jour-là ? « fait » : le jour même ; « demain » : jusqu'à la veille du retour. */
export function markAlive(m: Pick<Mark, "kind" | "day">, today: string): boolean {
  return m.kind === "fait" ? m.day >= today : m.day > today;
}

/** Une marque lisible (ligne de la base ou du stockage), sinon null. */
export function toMark(v: unknown): Mark | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { kind?: unknown; item?: unknown; day?: unknown; label?: unknown };
  if (!KINDS.includes(o.kind as MarkKind)) return null;
  if (typeof o.item !== "string" || !o.item || o.item.length > MAX_ITEM) return null;
  const day = typeof o.day === "string" ? o.day.slice(0, 10) : "";
  if (!ISO.test(day)) return null;
  const label = typeof o.label === "string" ? o.label.slice(0, MAX_LABEL) : "";
  return { kind: o.kind as MarkKind, item: o.item, day, label };
}

/** Oublie les marques échues, et leurs écritures en attente (plus rien à cacher). */
export function pruneMarks(s: MarksState, today: string): MarksState {
  const marks: Record<string, Mark> = {};
  for (const [k, m] of Object.entries(s.marks)) if (markAlive(m, today)) marks[k] = m;
  const pending: Record<string, MarkOp> = {};
  for (const [k, op] of Object.entries(s.pending)) if (op === "del" || marks[k]) pending[k] = op;
  return { marks, pending };
}

/** Pose une marque (elle remplace la précédente du même type) et la met dans la file d'envoi. */
export function putMark(s: MarksState, mark: Mark, today: string): MarksState {
  const m = { ...mark, label: mark.label.slice(0, MAX_LABEL) };
  const key = markKey(m.kind, m.item);
  return pruneMarks({ marks: { ...s.marks, [key]: m }, pending: { ...s.pending, [key]: "put" } }, today);
}

/** Retire une marque (« Annuler ») et met la suppression dans la file d'envoi. */
export function delMark(s: MarksState, kind: MarkKind, item: string, today: string): MarksState {
  const key = markKey(kind, item);
  const marks = { ...s.marks };
  delete marks[key];
  return pruneMarks({ marks, pending: { ...s.pending, [key]: "del" } }, today);
}

/**
 * Fusionne la lecture de la base : elle fait foi (une marque retirée sur un autre appareil
 * disparaît ici aussi), sauf pour les écritures de cet appareil pas encore confirmées.
 */
export function mergeRemote(s: MarksState, rows: readonly unknown[], today: string): MarksState {
  const marks: Record<string, Mark> = {};
  for (const r of rows) {
    const m = toMark(r);
    if (m) marks[markKey(m.kind, m.item)] = m;
  }
  for (const [k, op] of Object.entries(s.pending)) {
    if (op === "del") delete marks[k];
    else if (s.marks[k]) marks[k] = s.marks[k];
  }
  return pruneMarks({ marks, pending: { ...s.pending } }, today);
}

/** Écritures en attente, prêtes à partir (avec ce qui a été envoyé, pour `ackMarks`). */
export function pendingOps(s: MarksState): { puts: Mark[]; dels: { kind: MarkKind; item: string }[]; sent: SentOp[] } {
  const puts: Mark[] = [];
  const dels: { kind: MarkKind; item: string }[] = [];
  const sent: SentOp[] = [];
  for (const [key, op] of Object.entries(s.pending)) {
    const cut = key.indexOf("|");
    const kind = key.slice(0, cut) as MarkKind;
    const item = key.slice(cut + 1);
    if (!KINDS.includes(kind) || !item) continue;
    if (op === "put") {
      const m = s.marks[key];
      // Id trop long pour la table : la marque reste sur l'appareil (jamais un envoi qui échoue en boucle).
      if (!m || m.item.length > MAX_ITEM) continue;
      puts.push(m);
      sent.push({ key, op, day: m.day, label: m.label });
    } else {
      dels.push({ kind, item });
      sent.push({ key, op });
    }
  }
  return { puts, dels, sent };
}

/** Envois confirmés par la base : retirés de la file, sauf si la marque a changé entre-temps. */
export function ackMarks(s: MarksState, done: readonly SentOp[]): MarksState {
  const pending = { ...s.pending };
  for (const d of done) {
    if (pending[d.key] !== d.op) continue;
    if (d.op === "put") {
      const m = s.marks[d.key];
      if (!m || m.day !== d.day || m.label !== d.label) continue;
    }
    delete pending[d.key];
  }
  return { marks: s.marks, pending };
}

/** Vue « C'est fait » pour les pages (même forme qu'avant : id → jour et titre). */
export function handledOf(s: MarksState): HandledMap {
  const out: HandledMap = {};
  for (const m of Object.values(s.marks)) if (m.kind === "fait") out[m.item] = { day: m.day, label: m.label };
  return out;
}

/** Vue « Demain » pour les pages (id → jour de retour). */
export function snoozedOf(s: MarksState): SnoozeMap {
  const out: SnoozeMap = {};
  for (const m of Object.values(s.marks)) if (m.kind === "demain") out[m.item] = m.day;
  return out;
}

/** Lecture du stockage de l'appareil (valeur illisible → vide). */
export function parseMarks(raw: string | null): MarksState {
  try {
    const v = JSON.parse(raw ?? "null") as { marks?: unknown; pending?: unknown } | null;
    if (!v || typeof v !== "object") return EMPTY_MARKS;
    const marks: Record<string, Mark> = {};
    if (v.marks && typeof v.marks === "object") {
      for (const e of Object.values(v.marks as Record<string, unknown>)) {
        const m = toMark(e);
        if (m) marks[markKey(m.kind, m.item)] = m;
      }
    }
    const pending: Record<string, MarkOp> = {};
    if (v.pending && typeof v.pending === "object") {
      for (const [k, op] of Object.entries(v.pending as Record<string, unknown>)) {
        if ((op === "put" && marks[k]) || op === "del") pending[k] = op;
      }
    }
    return { marks, pending };
  } catch {
    return EMPTY_MARKS;
  }
}

/**
 * Reprise des anciennes clés par appareil (avant le 30/11) : les marques encore utiles sont
 * gardées et mises dans la file d'envoi, pour suivre la personne dès la première synchro.
 */
export function fromLegacy(handled: HandledMap, snoozed: SnoozeMap, today: string): MarksState {
  let s: MarksState = EMPTY_MARKS;
  for (const [item, e] of Object.entries(handled)) {
    if (item && item.length <= MAX_ITEM && e.day === today) s = putMark(s, { kind: "fait", item, day: e.day, label: e.label }, today);
  }
  for (const [item, day] of Object.entries(snoozed)) {
    if (item && item.length <= MAX_ITEM && day > today) s = putMark(s, { kind: "demain", item, day, label: "" }, today);
  }
  return s;
}
