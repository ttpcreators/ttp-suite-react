// ============================================================================
// _shared/agendaOccupe.ts : ce qui occupe l'agenda de Marc, lu une seule fois et de la même façon
// pour la page de réservation (fonction `rdv`) et pour Alfred (ttp-mcp/agendaMarc.ts).
// ----------------------------------------------------------------------------
// Google Agenda dit les durées. Le Planning de l'app dit ce que Google ne sait pas : quelles journées
// entières sont de simples échéances, et les rendez-vous tout juste écrits, pas encore synchronisés.
// Les règles sont dans rdv.ts ; ici, seulement les lectures. Testé par agendaOccupe.test.ts.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { CALENDAR_ID, gcalFetch } from "./google.ts";
import { estEcheance, type EvenementAgenda, type Occupe, occupeDepuisApp, occupeDepuisEvenements, type RdvApp } from "./rdv.ts";
import { aEnvoyer } from "./synchroAgenda.ts";

/** Une ligne du Planning. `duree` : en minutes, d'après Google Agenda (absente : on compte une heure). */
export type LigneAgenda = RdvApp & { id: string; description: string | null; duree?: number };
type LigneBase = LigneAgenda & { google_event_id: string | null; sync_source: string | null; updated_at: string; last_synced_at: string | null };
/** `google` : false quand Google Agenda n'a pas répondu (lecture tolérante : une heure par rendez-vous). */
export type Agenda = { occupe: Occupe[]; lignes: LigneAgenda[]; google: boolean };

const JOUR = 86_400_000;

async function planningApp(sb: SupabaseClient, de: Date, a: Date): Promise<LigneBase[]> {
  const jour = (d: Date, n: number) => new Date(d.getTime() + n * JOUR).toISOString().slice(0, 10);
  const { data, error } = await sb.from("events").select("id,date,time,type,interne,source,who,title,description,google_event_id,sync_source,updated_at,last_synced_at")
    .gte("date", jour(de, -1)).lte("date", jour(a, 1)).or("deleted.is.null,deleted.eq.false").limit(1000);
  if (error) throw new Error(`planning_${error.code ?? "?"}`);
  return (data ?? []) as LigneBase[];
}

async function evenementsGoogle(sb: SupabaseClient, de: Date, a: Date): Promise<EvenementAgenda[]> {
  // La liste des évènements, pas freeBusy : la connexion Google de l'app a le droit
  // `calendar.events`, que freeBusy refuse (403 : la page n'affichait aucun créneau).
  // Les règles de freeBusy sont refaites dans occupeDepuisEvenements.
  const items: EvenementAgenda[] = [];
  let page = "";
  for (let i = 0; i < 6; i++) {
    const q = new URLSearchParams({
      timeMin: de.toISOString(),
      timeMax: a.toISOString(),
      singleEvents: "true",
      maxResults: "250",
      fields: "nextPageToken,items(id,status,transparency,eventType,start,end,attendees(self,responseStatus))",
    });
    if (page) q.set("pageToken", page);
    const res = await gcalFetch(sb, `/calendars/${encodeURIComponent(CALENDAR_ID)}/events?${q.toString()}`, {}, { maxRetries: 2 });
    if (!res.ok) throw new Error(`agenda_${res.status}`);
    const j = await res.json() as { items?: EvenementAgenda[]; nextPageToken?: string };
    items.push(...(j.items ?? []));
    page = j.nextPageToken ?? "";
    if (!page) return items;
  }
  // Agenda lu en partie seulement : mieux vaut ne rien proposer qu'un créneau déjà pris.
  throw new Error("agenda_trop_long");
}

/**
 * L'agenda entre deux instants. Une lecture ratée lève une erreur : la page de réservation ne propose alors
 * rien, plutôt qu'une heure déjà prise. `tolerant` : sans réponse de Google, le Planning de l'app suffit.
 */
export async function lireAgenda(sb: SupabaseClient, de: Date, a: Date, tolerant = false): Promise<Agenda> {
  const [lignes, items] = await Promise.all([
    planningApp(sb, de, a),
    evenementsGoogle(sb, de, a).catch((e) => { if (tolerant) return null; throw e; }),
  ]);
  if (!items) return { occupe: occupeDepuisApp(lignes), lignes, google: false };
  const echeances = new Set(lignes.filter((e) => e.google_event_id && estEcheance(e)).map((e) => e.google_event_id as string));
  const durees = new Map(items.map((e) => [e.id ?? "", Math.round((Date.parse(e.end?.dateTime ?? "") - Date.parse(e.start?.dateTime ?? "")) / 60_000)]));
  return {
    // Déplacé dans l'app depuis la dernière synchro : sa nouvelle heure est prise aussi.
    occupe: [...occupeDepuisEvenements(items, echeances), ...occupeDepuisApp(lignes.filter((e) => !e.google_event_id || aEnvoyer(e)))],
    lignes: lignes.map((e) => ({ ...e, duree: durees.get(e.google_event_id ?? " ") || undefined })),
    google: true,
  };
}
