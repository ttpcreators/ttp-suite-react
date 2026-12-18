import { supabase } from "./supabase";
import { dbDelete, dbInsert, dbUpdate } from "./db";
import { titrePlanning } from "../../supabase/functions/_shared/idees.ts";

/**
 * La date d'une idée dans le Planning (demande de Marc, 18/12/2026) : une deadline « Idée : … »
 * reliée à l'idée (events.idea_id, SQL 2026-12-18), déplacée si elle existe, créée sinon,
 * retirée quand la date est effacée. Même règle que l'outil suivre_idee d'Alfred.
 * Sans la colonne idea_id (SQL pas encore lancé), l'évènement se retrouve par son titre.
 */
export type IdeeDatee = { id: string; text: string; creator: string | null; collab_id?: string | null };

async function evenementDe(idee: IdeeDatee): Promise<{ id: string; date: string } | null> {
  const parLien = await supabase.from("events").select("id, date").eq("idea_id", idee.id).eq("deleted", false).limit(1);
  if (!parLien.error) return ((parLien.data as { id: string; date: string }[] | null) ?? [])[0] ?? null;
  const parTitre = await supabase.from("events").select("id, date").eq("title", titrePlanning(idee.text)).eq("deleted", false).limit(1);
  return ((parTitre.data as { id: string; date: string }[] | null) ?? [])[0] ?? null;
}

export async function dateIdeeAuPlanning(idee: IdeeDatee, jour: string | null): Promise<boolean> {
  const ev = await evenementDe(idee);
  if (!jour) return ev ? dbDelete("events", ev.id) : true;
  if (ev) return ev.date === jour ? true : dbUpdate("events", ev.id, { date: jour });
  const ligne = {
    date: jour,
    time: "",
    title: titrePlanning(idee.text),
    type: "deadline",
    who: idee.creator,
    description: idee.text.slice(0, 2000),
    source: "agency",
    ...(idee.collab_id ? { collab_id: idee.collab_id } : {}),
  };
  return !!((await dbInsert("events", { ...ligne, idea_id: idee.id })) ?? (await dbInsert("events", ligne)));
}
