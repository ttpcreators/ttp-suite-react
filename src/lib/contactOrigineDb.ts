// Créer une fiche contact en notant d'où elle vient (colonne contacts.origine,
// SQL 2026-12-14-contacts-origine). Tant que le SQL n'est pas appliqué, la base
// refuse la colonne : on recommence alors sans elle (le déclencheur la remplira
// une fois le SQL passé, pour les fiches suivantes).
import { dbInsert } from "@/lib/db";
import type { Origine } from "../../supabase/functions/_shared/contactOrigine.ts";

export async function insererContactAvecOrigine<T extends Record<string, unknown>>(
  row: T,
  origine: Origine,
  detail?: string | null,
): Promise<(T & { id: string }) | null> {
  const avec = await dbInsert("contacts", { ...row, origine, origine_detail: detail?.trim() || null });
  if (avec) return avec as T & { id: string };
  return dbInsert("contacts", row);
}
