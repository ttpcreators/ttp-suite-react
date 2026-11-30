import { supabase } from "./supabase";
import type { Mark, MarkKind, TodayPage } from "./todayMarks";

/*
 * Accès à la table today_marks (SQL 2026-11-30) : « C'est fait » et « Demain » des pages
 * Aujourd'hui, une liste par compte (RLS : ses lignes seulement). Table absente (SQL pas
 * encore lancé) : « missing », l'app reste sur l'appareil sans rien afficher.
 */

type DbError = { code?: string; message?: string } | null;

/** Table absente : PostgREST ne la connaît pas, ou Postgres la dit inexistante. */
export function marksTableMissing(e: DbError): boolean {
  if (!e) return false;
  if (e.code === "PGRST205" || e.code === "42P01") return true;
  return /today_marks/.test(e.message ?? "") && /does not exist|schema cache|not find/i.test(e.message ?? "");
}

export type MarksRead = { ok: true; rows: unknown[] } | { ok: false; missing: boolean };

/** Les marques du compte connecté pour cette page. */
export async function readTodayMarks(page: TodayPage): Promise<MarksRead> {
  try {
    const { data, error } = await supabase.from("today_marks").select("kind, item, day, label").eq("page", page).limit(1000);
    if (error) return { ok: false, missing: marksTableMissing(error) };
    return { ok: true, rows: (data ?? []) as unknown[] };
  } catch {
    return { ok: false, missing: false };
  }
}

export type MarksWrite = "ok" | "missing" | "error";

/** Pose (ou remplace) des marques du compte. */
export async function putTodayMarks(page: TodayPage, uid: string, marks: readonly Mark[]): Promise<MarksWrite> {
  if (!marks.length) return "ok";
  try {
    const rows = marks.map((m) => ({ user_id: uid, page, kind: m.kind, item: m.item, day: m.day, label: m.label }));
    const { error } = await supabase.from("today_marks").upsert(rows, { onConflict: "user_id,page,kind,item" });
    return error ? (marksTableMissing(error) ? "missing" : "error") : "ok";
  } catch {
    return "error";
  }
}

/** Retire une marque (« Annuler »). Une par une : un id peut contenir n'importe quel caractère. */
export async function delTodayMark(page: TodayPage, kind: MarkKind, item: string): Promise<MarksWrite> {
  try {
    const { error } = await supabase.from("today_marks").delete().eq("page", page).eq("kind", kind).eq("item", item);
    return error ? (marksTableMissing(error) ? "missing" : "error") : "ok";
  } catch {
    return "error";
  }
}
