// ============================================================================
// _shared/depuisDb.ts : lit ce qui a bougé depuis une heure donnée (règles : depuis.ts). Lecture seule.
// Utilisé par l'outil a_faire et par le retour après une absence (alfred-pont/retour.ts).
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { FicheVue, MailVu } from "./dealOuvert.ts";
import { resumerDepuis, type CreateurVu, type Depuis } from "./depuis.ts";
import { envoisDe, type ConnexionAgent, type EnvoiEnAttente } from "./envoisAValider.ts";

type Json = Record<string, unknown>;
/** Une lecture ratée lève une erreur : un « rien de neuf » ou « aucune carte » faux serait pire que pas de résumé. */
const lignes = (r: { data: unknown; error?: { message: string } | null }) => {
  if (r.error) throw new Error(r.error.message);
  return (r.data as Json[] | null) ?? [];
};
const DOMAINE = (Deno.env.get("AGENCY_MAIL_DOMAIN") ?? "ttpcreators.pro").trim().toLowerCase();
/** Au delà, ce n'est plus une absence d'une journée : on ne relit pas des mois de mails. */
const MAX_JOURS = 21;

export async function lireDepuis(sb: SupabaseClient, o: { depuis: string; compte: string }): Promise<Depuis> {
  const de = new Date(Math.max(Date.parse(o.depuis) || 0, Date.now() - MAX_JOURS * 86_400_000)).toISOString();
  const agent = sb.schema("agent");
  const [mails, roster, dms, cartes, partis, liens] = await Promise.all([
    sb.from("email_activity").select("contact_email, contact_name, subject, snippet, thread_id, box, created_at").eq("direction", "in").eq("source", "inbox-verifie").gte("created_at", de).order("created_at", { ascending: false }).limit(600),
    sb.from("creators").select("name, email, email_pro, instagram").limit(300),
    sb.from("ig_threads").select("username").eq("hidden", false).eq("last_from_me", false).gte("updated_at", de).limit(200),
    agent.from("actions").select("id, statut, grant_id, contexte, cree_le").eq("statut", "a_valider").gte("cree_le", new Date(Date.now() - 30 * 86_400_000).toISOString()).limit(500),
    agent.from("actions").select("id", { count: "exact", head: true }).eq("statut", "envoye").eq("type", "brouillon_mail").gte("traite_le", de),
    sb.from("mcp_grants").select("id, user_id, agent, valideur, revoked_at").eq("agent", true).limit(200),
  ]);
  const recus = lignes(mails) as unknown as MailVu[];
  // Les fiches de ces adresses seulement : une marque connue, ou quelqu'un qu'on recrute.
  const adresses = [...new Set(recus.flatMap((m) => [String(m.contact_email ?? "").trim(), String(m.contact_email ?? "").trim().toLowerCase()]))].filter(Boolean);
  const lots = Array.from({ length: Math.ceil(adresses.length / 100) }, (_, i) => adresses.slice(i * 100, i * 100 + 100));
  const par = async (table: string, colonnes: string) => (await Promise.all(lots.map((l) => sb.from(table).select(colonnes).in("email", l)))).flatMap(lignes);
  const [fiches, pool, sportifs] = await Promise.all([par("contacts", "email, brand, tag"), par("creator_pool", "email"), par("athlete_pool", "email")]);

  const connexions = new Map(lignes(liens).map((g): [string, ConnexionAgent] => [String(g.id), { id: String(g.id), compte: String(g.user_id), agent: g.agent === true, valideur: (g.valideur as string | null) ?? null, coupeeLe: (g.revoked_at as string | null) ?? null }]));
  const attendent = envoisDe(lignes(cartes) as unknown as EnvoiEnAttente[], connexions, o.compte);
  return resumerDepuis({
    mails: recus, fiches: fiches as unknown as FicheVue[], roster: lignes(roster) as unknown as CreateurVu[],
    candidats: [...pool, ...sportifs].map((p) => String(p.email ?? "")), dms: lignes(dms).map((d) => String(d.username ?? "")),
    oui: attendent.length, nouveaux: attendent.filter((a) => a.cree_le >= de).length, partis: partis.count ?? 0, domaine: DOMAINE,
  });
}
