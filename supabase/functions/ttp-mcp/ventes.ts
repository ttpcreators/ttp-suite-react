// ============================================================================
// ttp-mcp/ventes.ts : le pipeline et le carnet de négociation se tiennent à jour tout seuls
// (demande de Marc, 27 décembre 2026). Règles pures : _shared/ventesAJour.ts.
// ----------------------------------------------------------------------------
//   • `apresAccord` : une collab créée ou gagnée par le connecteur ferme sa négo au prix du cachet
//     (admin.ts), sans que personne n'y pense ; `prixDeLaCollab` suit un cachet corrigé ensuite ;
//   • `negosPerdues` : un deal perdu (noter_perte) ferme aussi sa négo ;
//   • `ranger_ventes` : le rattrapage de chaque passage, pour ce qui se fait dans l'app (elle n'a
//     pas accès au carnet) et pour les lignes « Contact » muettes depuis 45 jours.
// Rien n'est envoyé ni supprimé : tout se corrige dans l'app. Un raté ne bloque jamais l'action
// principale (la collab est créée quand même) ; `ranger_ventes` le reprend au passage suivant.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import { titleCase } from "../_shared/controle.ts";
import { euros, marqueProche, type LignePipeline } from "../_shared/dealOuvert.ts";
import { foldName } from "../_shared/exclusivites.ts";
import { ilikeContient, ilikeExact } from "../_shared/ilikeExact.ts";
import { OUVERTE_OU_SUIVIE } from "../_shared/suiviClaude.ts";
import { toutLire } from "../_shared/toutLire.ts";
import {
  citeMarque, collabDeLaNego, issueDeLaCollab, lignesAnciennes, livrablesSansPrix, motifsMarque, MUETTE_JOURS, negosDe, prixObtenu, ventesARanger,
  type CollabVue, type NegoVue,
} from "../_shared/ventesAJour.ts";

type Json = Record<string, unknown>;
const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const lignesDe = (v: unknown) => (v as Json[] | null) ?? [];
const JOUR_MS = 86_400_000;
const COLS_NEGO = "id, marque, createur, livrables, issue, collab_id, prix_demande, prix_obtenu, cree_le, maj_le";
const carnet = (sb: SupabaseClient) => sb.schema("agent").from("negociations");
const lireNegos = async (sb: SupabaseClient): Promise<NegoVue[] | null> => {
  const { data, error } = await carnet(sb).select(COLS_NEGO).order("cree_le", { ascending: false }).limit(1000);
  return error ? null : (lignesDe(data) as unknown as NegoVue[]);
};
const qui = (marque: unknown, createur: unknown) => `${String(marque ?? "").trim()}${foldName(String(createur ?? "")) ? ` × ${titleCase(String(createur))}` : ""}`;
const ligneGagnee = (n: NegoVue, patch: Json) =>
  `${qui(n.marque, n.createur)} : ${patch.issue === "perdue" ? "négo perdue" : "négo gagnée"}${patch.prix_obtenu ? ` à ${euros(Number(patch.prix_obtenu))} HT${Number(n.prix_demande) ? ` (${euros(Number(n.prix_demande))} demandés)` : ""}` : ""}`;

/** Une collab vient d'être créée ou gagnée : sa négo se ferme au prix du cachet. "" si rien à faire. */
export async function apresAccord(sb: SupabaseClient, collabId: string): Promise<string> {
  try {
    const [{ data: c }, negos] = await Promise.all([sb.from("collabs").select("id, brand, creator, cachet, status, created_at").eq("id", collabId).maybeSingle(), lireNegos(sb)]);
    if (!c || !negos || negos.some((n) => n.collab_id === collabId && n.issue !== "en_cours")) return "";
    const collab = c as unknown as CollabVue;
    const n = negosDe(negos, collab.brand, collab.creator).find((x) => collabDeLaNego(x, [collab]));
    const patch = n ? issueDeLaCollab(n, collab) : null;
    if (!n || !patch) return "";
    const { error } = await carnet(sb).update(patch).eq("id", n.id);
    return error ? "" : `Carnet : ${ligneGagnee(n, patch)}.`;
  } catch {
    return "";
  }
}

/** Le cachet d'une collab a changé : le prix obtenu de sa négo suit. */
export async function prixDeLaCollab(sb: SupabaseClient, collabId: string, cachet: unknown): Promise<string> {
  const prix = prixObtenu(cachet);
  if (prix === null) return "";
  try {
    const { data, error } = await carnet(sb).update({ prix_obtenu: prix }).eq("collab_id", collabId).eq("issue", "gagnee").select("id, marque");
    return !error && lignesDe(data).length ? `Carnet : prix obtenu ${euros(prix)} HT.` : "";
  } catch {
    return "";
  }
}

/** Un deal perdu : ses négos en cours aussi. Renvoie combien. */
export async function negosPerdues(sb: SupabaseClient, marque: unknown, createur: unknown, raison: string): Promise<number> {
  try {
    const ids = negosDe((await lireNegos(sb)) ?? [], marque, createur).map((n) => n.id);
    if (!ids.length) return 0;
    const { error } = await carnet(sb).update({ issue: "perdue", deblocage: `Perdu : ${raison}` }).in("id", ids);
    return error ? 0 : ids.length;
  } catch {
    return 0;
  }
}

/** La marque a-t-elle donné signe de vie depuis `depuis` ? Mails (les deux sens), fiche contact, tâche ouverte ou suivi, rendez-vous. En panne : oui (on ne ferme rien). */
async function vivante(sb: SupabaseClient, l: LignePipeline, depuis: string, o: { contacts: Json[]; taches: Json[]; rdvs: Json[] }): Promise<boolean> {
  if (o.taches.some((t) => citeMarque(`${t.text ?? ""} ${t.descr ?? ""}`, l.brand)) || o.rdvs.some((r) => citeMarque(`${r.title ?? ""} ${r.description ?? ""}`, l.brand))) return true;
  const fiches = o.contacts.filter((c) => c.id === l.contact_id || marqueProche(c.brand, l.brand));
  if (fiches.some((c) => String(c.last_contacted ?? "") >= depuis)) return true;
  const { objet, adresse } = motifsMarque(l.brand);
  if (!objet && !adresse) return true;
  const mails = () => sb.from("email_activity").select("id").gte("created_at", depuis).limit(1);
  const cherches = [
    ...(ilikeContient(objet) && objet ? [mails().ilike("subject", ilikeContient(objet)!)] : []),
    ...(ilikeContient(objet) && objet ? [mails().ilike("contact_name", ilikeContient(objet)!)] : []),
    ...(adresse ? [mails().ilike("contact_email", ilikeContient(adresse)!)] : []),
    ...[...new Set(fiches.map((c) => ilikeExact(String(c.email ?? ""))).filter((x): x is string => !!x))].slice(0, 5).map((m) => mails().ilike("contact_email", m)),
  ];
  const lus = await Promise.all(cherches);
  return lus.some((r) => !!r.error || lignesDe(r.data).length > 0);
}

const rangerVentes: AdminTool = {
  name: "ranger_ventes",
  title: "Ranger le pipeline et les prix",
  description:
    `Fondateurs. À lancer à chaque point et au tour de minuit, sans rien demander : remet le pipeline et le carnet de négociation d'accord avec la réalité. Une négo dont la collab existe est gagnée, au prix du cachet ; un deal perdu ferme sa négo ; une négo en cours a sa ligne à « Négociation » ; une ligne « Contact » sans aucun signe depuis ${MUETTE_JOURS} jours (mail, échange, tâche, rendez-vous) passe « Perdu », raison « Pas de réponse ». Rien n'est envoyé ni supprimé. La réponse dit ce qui a changé : une ligne pour Marc seulement si des marques ont été classées sans réponse.`,
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  write: true,
  founder: true,
  run: async (sb) => {
    const maintenant = Date.now();
    const depuis = new Date(maintenant - MUETTE_JOURS * JOUR_MS).toISOString();
    const [negos, pipeline, collabs] = await Promise.all([
      lireNegos(sb),
      sb.from("prospects").select("*").limit(3000),
      sb.from("collabs").select("id, brand, creator, cachet, status, created_at").order("created_at", { ascending: false }).limit(1000),
    ]);
    if (!negos || pipeline.error || collabs.error) return fail("Carnet, pipeline ou collabs illisibles pour le moment : rien n'est changé, réessaie au prochain passage.");
    const lignes = lignesDe(pipeline.data) as unknown as LignePipeline[];
    const r = ventesARanger({ negos, lignes, collabs: lignesDe(collabs.data) as unknown as CollabVue[], maintenant });
    const faits: string[] = [];
    const rates: string[] = [];

    for (const f of r.fermees) {
      const { error } = await carnet(sb).update(f.patch).eq("id", f.nego.id);
      if (error) rates.push(`${qui(f.nego.marque, f.nego.createur)} : carnet non mis à jour`);
      else faits.push(ligneGagnee(f.nego, f.patch));
    }
    const champs = (n: NegoVue, l: LignePipeline | null): Json => {
      const livrables = livrablesSansPrix(n.livrables);
      const vide = (v: unknown) => !String(v ?? "").trim() || /^(—|0\s?€?)$/.test(String(v).trim());
      return {
        stage: "Négociation",
        ...(foldName(String(n.createur ?? "")) && !foldName(String(l?.creator ?? "")) ? { creator: n.createur } : {}),
        ...(Number(n.prix_demande) && vide(l?.value) ? { value: `${euros(Number(n.prix_demande))} HT` } : {}),
        ...(livrables && !String(l?.deliverables ?? "").trim() ? { deliverables: livrables } : {}),
      };
    };
    for (const { ligne, nego } of r.avancees) {
      const { error } = await sb.from("prospects").update(champs(nego, ligne)).eq("id", ligne.id);
      if (error) rates.push(`${qui(nego.marque, nego.createur)} : étape non changée`);
      else faits.push(`${qui(nego.marque, nego.createur)} : ${ligne.stage} → Négociation`);
    }
    let ordre = Math.max(0, ...lignesDe(pipeline.data).map((l) => Number(l.sort_order) || 0));
    for (const n of r.neuves) {
      const { error } = await sb.from("prospects").insert({ brand: n.marque, value: "—", tone: "neutral", sort_order: ++ordre, ...champs(n, null) });
      if (error) rates.push(`${qui(n.marque, n.createur)} : ligne non créée`);
      else faits.push(`${qui(n.marque, n.createur)} : ajoutée au pipeline, en négociation`);
    }

    // Les lignes muettes : dix au plus par passage, chacune vérifiée dans les mails.
    const avancees = new Set(r.avancees.map((x) => x.ligne.id));
    const vieilles = lignesAnciennes(lignes, maintenant).filter((l) => !avancees.has(l.id)).slice(0, 10);
    const muettes: LignePipeline[] = [];
    if (vieilles.length) {
      const [contacts, taches, rdvs] = await Promise.all([
        toutLire<Json>((de, a) => sb.from("contacts").select("id, brand, email, last_contacted").order("id").range(de, a)),
        toutLire<Json>((de, a) => sb.from("todos").select("id, text, descr").or(OUVERTE_OU_SUIVIE).order("id").range(de, a)),
        toutLire<Json>((de, a) => sb.from("events").select("id, title, description").eq("deleted", false).gte("date", depuis.slice(0, 10)).order("id").range(de, a)),
      ]);
      if (!contacts.error && !taches.error && !rdvs.error) {
        const o = { contacts: contacts.data, taches: taches.data, rdvs: rdvs.data };
        const v = await Promise.all(vieilles.map((l) => vivante(sb, l, depuis, o).catch(() => true)));
        for (const l of vieilles.filter((_, i) => !v[i])) {
          // Seulement si elle est encore à « Contact » : quelqu'un vient peut-être de l'avancer.
          const { data, error } = await sb.from("prospects").update({ stage: "Perdu" }).eq("id", l.id).eq("stage", l.stage).select("id");
          if (error || !lignesDe(data).length) continue;
          await sb.rpc("app_state_merge", { p_key: "prospectPerte", p_set: { [l.id]: "Pas de réponse" }, p_remove: [] });
          muettes.push(l);
        }
      }
    }
    if (!faits.length && !rates.length && !muettes.length) return ok("Pipeline et carnet déjà à jour. Rien à dire à Marc.");
    const nomsMuettes = muettes.map((l) => qui(l.brand, l.creator)).join(", ");
    await sb.schema("agent").from("journal").insert({ action: "ventes_rangees", detail: [...faits, ...(muettes.length ? [`Sans réponse depuis ${MUETTE_JOURS} jours : ${nomsMuettes}`] : [])].join(" · ").slice(0, 500) }).then(() => {}, () => {});
    return ok([
      ...(faits.length ? [`# Mis à jour · ${faits.length}`, ...faits.map((x) => `- ${x}`), ""] : []),
      ...(muettes.length ? [`# Classées « Perdu », sans réponse depuis ${MUETTE_JOURS} jours · ${muettes.length}`, ...muettes.map((l) => `- ${qui(l.brand, l.creator)} [prospect ${l.id}]`), `À dire à Marc, en une ligne : « J'ai classé ${muettes.length} marque${muettes.length > 1 ? "s" : ""} sans réponse (${nomsMuettes}). Une à garder ? » S'il en garde une : modifier_element (prospects, stage « Contact »).`, ""] : []),
      ...(rates.length ? [`# Pas passé · ${rates.length}`, ...rates.map((x) => `- ${x}`), "Le prochain passage réessaie."] : []),
    ].join("\n").trim());
  },
};

export const VENTES_TOOLS: AdminTool[] = [rangerVentes];
