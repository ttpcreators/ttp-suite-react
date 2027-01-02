// ============================================================================
// ttp-mcp/nomProche.ts : les noms vus récemment par l'app, pour retrouver un nom mal entendu
// (demande de Marc, 1er janvier 2027). Lecture seule ; règles : _shared/rechercheNom.ts.
// Appelé quand `rechercher`, `rechercher_mails` ou `dossier` ne trouvent rien à la lettre.
// ============================================================================
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { lireTransferts } from "./gmail.ts";
import { lettresDeDepart, pistesPour, textePistes, type Trace } from "../_shared/rechercheNom.ts";
import { str } from "../_shared/texteSur.ts";

type Json = Record<string, unknown>;
const jours = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

/** Les lignes d'une table, par pages de 1 000 ; une table en panne n'empêche pas les autres de répondre, mais elle est dite. */
async function lire(quoi: string, pannes: string[], requete: (de: number, fin: number) => PromiseLike<{ data: unknown; error: unknown }>, pages = 1): Promise<Json[]> {
  const out: Json[] = [];
  for (let i = 0; i < pages; i++) {
    const { data, error } = await requete(i * 1000, i * 1000 + 999);
    if (error) pannes.push(quoi);
    const lues = error ? [] : ((data as Json[] | null) ?? []);
    out.push(...lues);
    if (lues.length < 1000) break;
  }
  return out;
}

/**
 * Ce que l'app a vu passer : deux mois de mails reçus et de tâches, les mails transférés lus en entier,
 * les rendez-vous autour d'aujourd'hui, et tous les carnets.
 */
async function traces(sb: SupabaseClient, fondateur: boolean, nom: string, pannes: string[]): Promise<Trace[]> {
  const lettres = lettresDeDepart(nom);
  if (!lettres.length) return [];
  const commence = (cols: string[]) => lettres.flatMap((l) => cols.flatMap((c) => [`${c}.ilike.${l}%`, `${c}.ilike.% ${l}%`])).join(",");
  const [transferts, mails, contacts, pool, prospects, collabs, createurs, taches, rdv] = await Promise.all([
    lireTransferts(sb, 20, pannes),
    lire("les mails reçus", pannes, (de, fin) => {
      const q = sb.from("email_activity").select("contact_name, contact_email, subject, snippet, thread_id, box, created_at").eq("direction", "in").gte("created_at", jours(-60));
      return (fondateur ? q : q.or("box.is.null,box.in.(partnerships,talent)")).order("created_at", { ascending: false }).range(de, fin);
    }, 3),
    lire("les contacts", pannes, (de, fin) => sb.from("contacts").select("id, brand, person, email, last_contacted").or(commence(["brand", "person"])).order("last_contacted", { ascending: false, nullsFirst: false }).range(de, fin), 2),
    lire("le scouting", pannes, (de, fin) => sb.from("creator_pool").select("id, name, handle, created_at").or(commence(["name"])).order("created_at", { ascending: false }).range(de, fin)),
    lire("le pipeline", pannes, (de, fin) => sb.from("prospects").select("brand, contact, stage").range(de, fin)),
    lire("les collabs", pannes, (de, fin) => sb.from("collabs").select("id, brand, creator, title, updated_at").range(de, fin)),
    lire("le roster", pannes, (de, fin) => sb.from("creators").select("name, status").range(de, fin)),
    lire("les tâches", pannes, (de, fin) => sb.from("todos").select("id, text, done, created_at").gte("created_at", jours(-60)).order("created_at", { ascending: false }).range(de, fin), 2),
    lire("l'agenda", pannes, (de, fin) => sb.from("events").select("date, title, who").eq("deleted", false).gte("date", jours(-45).slice(0, 10)).lte("date", jours(45).slice(0, 10)).range(de, fin)),
  ]);
  const s = (v: unknown, n = 120) => str(v, n);
  return [
    ...transferts.map((m) => ({
      source: "mail transféré", nom: s(m.de).replace(/\s*<[^>]*>/, "").replace(/"/g, "") || s(m.de), texte: `${m.objet} · ${m.texte}`, montre: m.objet,
      le: m.ts ? new Date(m.ts).toISOString() : null, ref: `fil ${m.fil} · boîte ${m.box}`,
    })),
    ...mails.map((m) => ({
      source: "mail reçu", nom: s(m.contact_name) || s(m.contact_email).split("@")[1] || "", texte: [s(m.subject), s(m.snippet, 200)].filter(Boolean).join(" · "),
      le: s(m.created_at, 30), ref: s(m.thread_id) ? `fil ${s(m.thread_id)} · boîte ${s(m.box) || "partnerships"}` : undefined,
    })),
    ...contacts.map((c) => ({ source: "contact", nom: [s(c.brand), s(c.person)].filter(Boolean).join(" · "), le: s(c.last_contacted, 30) || null, ref: `contact ${s(c.id, 40)}` })),
    ...pool.map((c) => ({ source: "scouting", nom: s(c.name), le: s(c.created_at, 30), ref: `scouting ${s(c.id, 40)}` })),
    ...prospects.map((p) => ({ source: `pipeline (${s(p.stage, 30)})`, nom: [s(p.brand), s(p.contact)].filter(Boolean).join(" · "), le: null })),
    ...collabs.map((c) => ({ source: "collab", nom: s(c.brand), texte: s(c.title), le: s(c.updated_at, 30), ref: `collab ${s(c.id, 40)}` })),
    ...createurs.map((c) => ({ source: "créateur", nom: s(c.name), le: null })),
    ...taches.map((t) => ({ source: t.done ? "tâche faite" : "tâche ouverte", nom: "", texte: s(t.text, 200), le: s(t.created_at, 30), ref: `tâche ${s(t.id, 8)}` })),
    ...rdv.map((e) => ({ source: "rendez-vous", nom: s(e.who), texte: s(e.title, 160), le: s(e.date, 10) })),
  ];
}

/** Ce qui n'a pas répondu : « rien trouvé » serait faux. "" si tout a été lu. */
export const pasLu = (pannes: readonly string[]): string => (pannes.length ? `⚠ Recherche incomplète, pas lu cette fois : ${[...new Set(pannes)].sort((x, y) => x.localeCompare(y, "fr")).join(", ")}. Réessaie avant de dire que ça n'existe pas.` : "");

/** Les pistes pour un nom introuvable, prêtes à lire, et ce qui n'a pas pu être lu ; "" si rien ne ressemble. */
export async function pistesDuNom(sb: SupabaseClient, fondateur: boolean, nom: string): Promise<string> {
  const pannes: string[] = [];
  const pistes = await traces(sb, fondateur, nom, pannes).then((t) => textePistes(nom, pistesPour(nom, t)), () => (pannes.push("l'app"), ""));
  return [pistes, pasLu(pannes)].filter(Boolean).join("\n");
}
