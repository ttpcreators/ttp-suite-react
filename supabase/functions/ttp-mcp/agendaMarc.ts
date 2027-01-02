// ============================================================================
// ttp-mcp/agendaMarc.ts : quand Marc est libre, pour les outils qui parlent d'une heure (planning,
// rendez-vous créés ou déplacés, brouillons de mail). Le calcul est dans _shared/visioLibre.ts.
// Une lecture ratée : on ne dit rien, plutôt qu'une heure fausse. Rien n'est jamais bloqué ici.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { readAppState } from "../_shared/appState.ts";
import { type RdvConfig, reglageRdv } from "../_shared/rdv.ts";
import { heuresProposees, type LignePlanning, type MailHeures, noteHeures, pasLibre, type Sujet, texteHeuresLibres } from "../_shared/visioLibre.ts";

type Reglages = Promise<Record<string, unknown>>;
const jour = (n = 0) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

async function reglagesVisio(sb: SupabaseClient, reglages?: Reglages): Promise<RdvConfig | null> {
  return await (reglages ?? readAppState(sb)).then(reglageRdv, () => null);
}

/** Son Planning des quatre prochains mois (un mail ne propose pas plus loin), sans la ligne `sauf`. */
async function planningAVenir(sb: SupabaseClient, sauf = ""): Promise<LignePlanning[] | null> {
  const { data, error } = await sb.from("events").select("id, date, time, type, interne, source, who, title, description")
    .eq("deleted", false).gte("date", jour()).lte("date", jour(121)).limit(1000);
  return error ? null : ((data as (LignePlanning & { id: string })[] | null) ?? []).filter((e) => e.id !== sauf);
}

/** Pour l'outil planning : ses heures libres entre deux dates. */
export async function heuresLibres(sb: SupabaseClient, du: string, au: string): Promise<string[]> {
  const [c, agenda] = await Promise.all([reglagesVisio(sb), planningAVenir(sb)]);
  return c && agenda ? texteHeuresLibres(c, new Date(), agenda, du, au) : ["Heures libres illisibles pour l'instant : réessaie avant de proposer un créneau.", ""];
}

/**
 * Un appel posé ou déplacé à une heure où Marc n'est pas libre : une ligne pour le lui dire, ou "".
 * `deplace` : l'id du rendez-vous modifié, comparé alors aux autres (à la création, verifierPlanning le fait déjà).
 */
export async function alerteHeure(sb: SupabaseClient, m: { jour: string; heure: string }, sujet: Sujet, deplace = ""): Promise<string> {
  const [c, agenda] = await Promise.all([reglagesVisio(sb), deplace ? planningAVenir(sb, deplace) : []]);
  const raison = c ? pasLibre(c, agenda ?? [], m, sujet) : "";
  return raison ? `\n⚠ Marc n'est pas libre à cette heure (${raison}). Dis-le lui en une phrase, avec une autre heure ; il garde celle là s'il veut.` : "";
}

/** Les heures écrites dans un brouillon où Marc n'est pas libre, ou "". Un mail sans heure ne lit rien. */
export async function alerteMail(sb: SupabaseClient, mail: MailHeures, reglages?: Reglages): Promise<string> {
  const now = new Date();
  if (!heuresProposees(mail, now).length) return "";
  const [c, agenda] = await Promise.all([reglagesVisio(sb, reglages), planningAVenir(sb)]);
  const note = c && agenda ? noteHeures(c, agenda, mail, now) : "";
  return note && `\n${note}`;
}
