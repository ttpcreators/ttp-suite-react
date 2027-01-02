// ============================================================================
// _shared/candidatureDb.ts : les candidatures dans la base (règles : candidature.ts).
// ----------------------------------------------------------------------------
// Lues et décidées par le connecteur (ttp-mcp/candidatures.ts) et par le pont de l'iMac
// (alfred-pont/candidatures.ts). Une lecture ratée lève une erreur : jamais prise pour « aucune
// candidature », et jamais un suivi réécrit à partir de rien.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { readAppState } from "./appState.ts";
import { candDeLaNote, jourPlusTard, lireCand, rouvrirCand, type Canal, type Candidat, type SuiviCand } from "./candidature.ts";
import { ilikeExact } from "./ilikeExact.ts";
import { CANDIDATURE_TACHE, compteNettoye, jourParis, lireCompte } from "./siteLead.ts";
import { couper } from "./texteSur.ts";

type Json = Record<string, unknown>;
type Lu = { data: unknown; error: { message: string } | null };
export const COLONNES_FICHE = "id, name, handle, email, tag, note, created_at";

const lignes = (r: Lu): Json[] => {
  if (r.error) throw new Error(r.error.message);
  return (r.data as Json[] | null) ?? [];
};

export const lireSuivis = async (sb: SupabaseClient): Promise<Record<string, Json>> => ((await readAppState(sb, ["poolTracking"])).poolTracking ?? {}) as Record<string, Json>;

const candDe = (r: Json, t: Json): SuiviCand | null => lireCand(t.cand) ?? candDeLaNote(r.note, String(r.created_at ?? ""), jourParis(new Date()));

/** Le @ d'une fiche du Scouting (un @compte ou un lien), et la page de ce compte. Un autre texte (« voir mon site ») : vides, son @ manque. */
export function compteDeFiche(handle: unknown): { compte: string; lien: string } {
  const brut = String(handle ?? "").trim();
  const c = lireCompte(brut);
  if (!c) return /^https:\/\/\S+$/.test(brut) ? { compte: brut, lien: brut } : { compte: "", lien: "" };
  return { compte: `@${c.compte}`, lien: c.reseau === "tiktok" ? `https://www.tiktok.com/@${c.compte}` : `https://www.instagram.com/${c.compte}/` };
}

/** Un nom tapé dans le formulaire public : sur une ligne, sans signe qui imite un autre champ d'une carte ou d'un outil, ni un @ (il ouvrirait le profil d'un autre). */
const nomPublic = (v: unknown) => couper(String(v ?? "").replace(/@/g, "").replace(/[\u0000-\u001f\u007f<>[\]|·«»]/g, " ").replace(/\s+/g, " ").trim(), 60) || "Sans nom";

/**
 * Le créateur du Scouting qui écrit de cette adresse, son @ seulement s'il en a un vrai ; null si personne, ou si
 * c'est l'adresse d'un agent qui écrit pour plusieurs (jamais le @ d'un autre). Une lecture ratée ne bloque rien :
 * null aussi.
 */
export async function createurDuScouting(sb: SupabaseClient, email: string): Promise<{ nom: string; compte: string; lien: string } | null> {
  const exact = email ? ilikeExact(email) : null;
  if (!exact) return null;
  const { data, error } = await sb.from("creator_pool").select("name, handle").ilike("email", exact).limit(5);
  const fiches = error ? [] : ((data as Json[] | null) ?? []);
  if (!fiches.length || new Set(fiches.map((r) => compteNettoye(r.handle) || nomPublic(r.name).toLowerCase())).size > 1) return null;
  return { nom: nomPublic(fiches[0].name), ...compteDeFiche(fiches[0].handle) };
}

/** Une fiche du Scouting et son suivi, si ce créateur nous a écrit ; null sinon. */
export function versCandidat(r: Json, t: Json = {}): Candidat | null {
  const cand = candDe(r, t);
  if (!cand) return null;
  const snaps = (Array.isArray(t.snaps) ? (t.snaps as { date?: string; value?: number }[]) : []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return {
    id: String(r.id),
    nom: nomPublic(r.name),
    ...compteDeFiche(r.handle),
    email: String(r.email ?? "").trim().toLowerCase(),
    niche: String(r.tag ?? "").trim(),
    note: String(r.note ?? ""),
    status: String(t.status ?? "observation"),
    cand,
    abonnes: cand.abonnes ?? snaps.at(-1)?.value ?? null,
  };
}

/** Toutes les candidatures : la note du Scouting le dit, ou Alfred a ouvert son suivi. */
export async function lireCandidatures(sb: SupabaseClient): Promise<Candidat[]> {
  const [notees, suivis] = await Promise.all([
    sb.from("creator_pool").select(COLONNES_FICHE).ilike("note", "%candidature %").limit(1000),
    lireSuivis(sb),
  ]);
  const rows = lignes(notees as Lu);
  const vus = new Set(rows.map((r) => String(r.id)));
  const autres = Object.keys(suivis).filter((id) => suivis[id]?.cand && !vus.has(id)).slice(0, 300);
  if (autres.length) rows.push(...lignes((await sb.from("creator_pool").select(COLONNES_FICHE).in("id", autres)) as Lu));
  return rows.flatMap((r) => versCandidat(r, suivis[String(r.id)]) ?? []);
}

/** Écrit le suivi de ces fiches seulement, sur une lecture fraîche : leurs autres clés restent. */
export async function ecrireCand(sb: SupabaseClient, maj: readonly { id: string; cand: SuiviCand; status?: string }[]): Promise<void> {
  if (!maj.length) return;
  const suivis = await lireSuivis(sb);
  const p_set = Object.fromEntries(maj.map((m) => [m.id, { ...suivis[m.id], ...(m.status ? { status: m.status } : {}), cand: m.cand }]));
  const { error } = await sb.rpc("app_state_merge", { p_key: "poolTracking", p_set, p_remove: [] });
  if (error) throw new Error(error.message);
}

/** Ce créateur (`fiche` : telle qu'elle était avant son message) nous réécrit après un refus : à trancher de nouveau. Sinon rien ne change. */
export async function rouvrir(sb: SupabaseClient, fiche: Json, recue: string, canal: Canal): Promise<boolean> {
  const id = String(fiche.id);
  const t = (await lireSuivis(sb))[id] ?? {};
  const cand = rouvrirCand(candDe(fiche, t), String(t.status ?? ""), recue, canal);
  if (cand) await ecrireCand(sb, [{ id, cand, status: "observation" }]);
  return !!cand;
}

/** La tâche créée par le formulaire du site : cochée à la décision, ou remise au jour où elle revient. */
async function rangerTacheSite(sb: SupabaseClient, x: Candidat, remise: string | null): Promise<void> {
  if (!x.compte.startsWith("@")) return;
  const ouvertes = lignes((await sb.from("todos").select("id, text").ilike("text", `${CANDIDATURE_TACHE}%`).eq("done", false).limit(200)) as Lu);
  const ids = ouvertes.filter((t) => String(t.text).toLowerCase().includes(`(${x.compte.toLowerCase()},`)).map((t) => String(t.id));
  if (!ids.length) return;
  const { error } = await sb.from("todos").update(remise ? { due: remise } : { done: true, status: "Fait", done_at: new Date().toISOString(), done_by: "Alfred" }).in("id", ids);
  if (error) throw new Error(error.message);
}

export type Geste = "oui" | "non" | "plus_tard";
/** La décision de Marc : le suivi, le statut du Scouting, et la tâche du site. Renvoie le suivi écrit. */
export async function deciderCand(sb: SupabaseClient, x: Candidat, geste: Geste, o: { jour: string; pourquoi?: string; voulu?: string | null; suite?: SuiviCand["suite"] }): Promise<SuiviCand> {
  const { decision: _d, decideLe: _l, suite: _s, ...avant } = x.cand;
  const dit = o.pourquoi ? { pourquoi: o.pourquoi } : {};
  const cand: SuiviCand = geste === "plus_tard"
    ? { ...avant, ...dit, prochain: jourPlusTard(x.cand, o.jour, o.voulu) }
    : { ...avant, ...dit, decision: geste, decideLe: o.jour, ...(geste === "oui" && o.suite ? { suite: o.suite } : {}) };
  const status = geste === "oui" ? (x.status === "signe" ? undefined : "discussion") : geste === "non" ? "ecarte" : ["ecarte", "discussion"].includes(x.status) ? "observation" : undefined;
  await ecrireCand(sb, [{ id: x.id, cand, status }]);
  // La tâche est un confort : sa décision est déjà écrite.
  await rangerTacheSite(sb, x, geste === "plus_tard" ? cand.prochain : null).catch((e) => console.warn("candidature : tâche du site", (e as Error).message));
  return cand;
}

/** Le dernier jour où on lui a écrit (mail parti, ou DM dont le dernier message est de nous), par fiche. */
export async function derniersEcrits(sb: SupabaseClient, xs: readonly Candidat[]): Promise<Map<string, string>> {
  const emails = xs.map((x) => x.email).filter((e) => e.includes("@"));
  const comptes = xs.filter((x) => x.compte.startsWith("@")).map((x) => x.compte.slice(1).toLowerCase());
  const rien = { data: [], error: null };
  const [mails, fils] = await Promise.all([
    emails.length ? sb.from("email_activity").select("contact_email, created_at").eq("direction", "out").in("contact_email", emails).order("created_at", { ascending: false }).limit(500) : rien,
    comptes.length ? sb.from("ig_threads").select("username, updated_at").eq("last_from_me", true).in("username", comptes).limit(50) : rien,
  ]);
  const jourDe = (v: unknown) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(String(v)));
  const out = new Map<string, string>();
  for (const x of xs) {
    const le = [
      ...lignes(mails as Lu).filter((m) => String(m.contact_email).toLowerCase() === x.email).map((m) => jourDe(m.created_at)),
      ...lignes(fils as Lu).filter((f) => `@${String(f.username).toLowerCase()}` === x.compte.toLowerCase()).map((f) => jourDe(f.updated_at)),
    ].sort().at(-1);
    if (le) out.set(x.id, le);
  }
  return out;
}
