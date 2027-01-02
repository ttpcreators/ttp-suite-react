// ============================================================================
// ttp-mcp/agendaMarc.ts : quand Marc est libre, pour les outils qui parlent d'une heure (planning,
// rendez-vous créés ou déplacés, brouillons de mail). Le calcul est dans _shared/visioLibre.ts.
// Une lecture ratée : on ne dit rien, plutôt qu'une heure fausse. Rien n'est jamais bloqué ici.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { type Agenda, lireAgenda } from "../_shared/agendaOccupe.ts";
import { readAppState } from "../_shared/appState.ts";
import { type RdvConfig, reglageRdv } from "../_shared/rdv.ts";
import { heuresProposees, horizonPour, type MailHeures, minutes, noteHeures, pasLibre, texteHeuresLibres } from "../_shared/visioLibre.ts";

type Reglages = Promise<Record<string, unknown>>;
const JOUR = 86_400_000;
const debutDe = (jour: string, n = 0) => new Date(Date.parse(`${jour}T00:00:00Z`) + n * JOUR);

const reglagesVisio = (sb: SupabaseClient, reglages?: Reglages): Promise<RdvConfig | null> => (reglages ?? readAppState(sb)).then(reglageRdv, () => null);
const agendaMarc = (sb: SupabaseClient, de: Date, a: Date): Promise<Agenda | null> => lireAgenda(sb, de, a, true).catch(() => null);

/** Pour l'outil planning : ses heures libres entre deux dates. */
export async function heuresLibres(sb: SupabaseClient, du: string, au: string): Promise<string[]> {
  const now = new Date();
  const c = await reglagesVisio(sb);
  const a = c && await agendaMarc(sb, now, new Date(now.getTime() + (horizonPour(c, now, au) + 1) * JOUR));
  if (!c || !a) return ["Heures libres illisibles pour l'instant : réessaie avant de proposer un créneau.", ""];
  return [...texteHeuresLibres(c, now, a.occupe, du, au), ...(a.google ? [] : ["(Google Agenda ne répond pas : une heure comptée par rendez-vous, même long.)", ""])];
}

/**
 * Un appel posé ou déplacé à une heure où Marc n'est pas libre : une ligne pour le lui dire, ou "".
 * `lui` : le rendez-vous lui même (son id, ou son titre s'il vient d'être écrit), jamais comparé à lui même.
 */
export async function alerteHeure(sb: SupabaseClient, m: { jour: string; heure: string; duree?: number }, lui: { id?: string; titre?: string }): Promise<string> {
  const [c, a] = await Promise.all([reglagesVisio(sb), agendaMarc(sb, debutDe(m.jour, -1), debutDe(m.jour, 2))]);
  const autres = (a?.lignes ?? []).filter((e) => e.id !== lui.id && !(e.title === lui.titre && minutes(e.time) === minutes(m.heure)));
  const raison = c ? pasLibre(c, autres, m) : "";
  return raison ? `\n⚠ Marc n'est pas libre à cette heure (${raison}). Dis-le lui en une phrase, avec une autre heure ; il garde celle là s'il veut.` : "";
}

/** « Même créneau que… » (verifierPlanning), sauf quand l'alerte nomme déjà ce rendez-vous. */
export const memeCreneau = (chevauche: string, alerte: string): string =>
  chevauche && !alerte.includes(chevauche.split(" » le ")[0]) ? `\n⚠ Même créneau que ${chevauche}.` : "";

/** Les heures écrites dans un brouillon où Marc n'est pas libre, ou "". Un mail sans heure ne lit rien. */
export async function alerteMail(sb: SupabaseClient, mail: MailHeures, reglages?: Reglages): Promise<string> {
  const now = new Date();
  const heures = heuresProposees(mail, now);
  const c = heures.length ? await reglagesVisio(sb, reglages) : null;
  if (!c) return "";
  const fin = Math.max(now.getTime() + (c.horizonJours + 1) * JOUR, debutDe(heures.at(-1)!.jour, 2).getTime());
  const a = await agendaMarc(sb, now, new Date(fin));
  const note = a ? noteHeures(c, a, mail, now) : "";
  return note && `\n${note}`;
}
