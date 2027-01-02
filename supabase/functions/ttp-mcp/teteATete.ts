// ============================================================================
// ttp-mcp/teteATete.ts : le suivi en tête à tête de chaque créateur (demande de Marc, 1er janvier 2027).
// ----------------------------------------------------------------------------
//   • `suivi_createurs` (lecture) : tout le roster d'un coup, celui qui a le plus besoin de Marc d'abord :
//     le prochain point, ce qui est en retard chez nous ou chez lui, ses collabs, et un fait vrai à lui dire ;
//   • `noter_echange_createur` : une discussion écrite dans son journal d'accompagnement (blob `creatorJournal`,
//     lu sur sa fiche, dans Aujourd'hui et par les alertes de l'app), ou le mot court qu'Alfred propose :
//     refusé s'il est long, passe-partout, s'il donne un conseil ou s'il revient trop vite.
// Rien n'est envoyé d'ici. Règles pures : _shared/teteATete.ts ; écriture : _shared/teteATeteDb.ts. Un appel :
// visio.ts ou appels.ts, ce qui s'y est dit n'est lu que par Marc et Gianni.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import type { PostCourt } from "../_shared/alfredSuivi.ts";
import { readAppState } from "../_shared/appState.ts";
import { titleCase } from "../_shared/controle.ts";
import { paris } from "../_shared/rdv.ts";
import { ACTION_MOT, cleDe, CLE_JOURNAL, createurNomme, motsDuJournal, MOT_JOURS, MOT_MAX, refusMot, suivreCreateurs, texteSuivi, type Mot, type TacheSuivi } from "../_shared/teteATete.ts";
import { noterPoint } from "../_shared/teteATeteDb.ts";
import { refusMessage } from "../_shared/ticsIA.ts";
import { tonFamilier } from "../_shared/tonPro.ts";
import { str } from "../_shared/texteSur.ts";

type Json = Record<string, unknown>;
const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const lignesDe = (v: unknown) => (v as Json[] | null) ?? [];
const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const frJour = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}`;
const PRIVE = /(^|[^\p{L}])(sant[ée]|malad\p{L}*|h[ôo]pital|op[ée]ration|enceinte|grossesse|fausse couche|d[ée]press\p{L}*|divorc\p{L}*|proc[èe]s)(?=$|[^\p{L}])/iu;

async function motsRecents(sb: SupabaseClient): Promise<Mot[]> {
  const { data, error } = await sb.schema("agent").from("journal").select("action, detail, cree_le").eq("action", ACTION_MOT).gte("cree_le", new Date(Date.now() - 60 * 86_400_000).toISOString()).limit(200);
  if (error) throw new Error(error.message);
  return motsDuJournal(lignesDe(data));
}

const suiviCreateurs: AdminTool = {
  name: "suivi_createurs",
  title: "Le suivi en tête à tête des créateurs",
  description:
    "Fondateurs. Tout le roster en UN appel, celui qui a le plus besoin de Marc d'abord : son prochain point et s'il est passé, les tâches du jour ou en retard chez nous et chez lui, ses collabs en cours, le dernier échange noté, puis à qui un mot court peut partir, avec le fait vrai sur lequel il s'appuie et le lien du post. À lire au point du lundi, avant le point contenu, et quand Marc demande « qui je dois appeler ? ». Un seul créateur : dossier_createur.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  founder: true,
  run: async (sb) => {
    const { jour } = paris(new Date());
    try {
      const [cr, td, co, me, mots, etat] = await Promise.all([
        sb.from("creators").select("name, status, ig, tt").limit(300),
        sb.from("todos").select("text, due, creator, creators, pour_createur").eq("done", false).not("due", "is", null).limit(2000),
        sb.from("collabs").select("creator, step, status").lt("step", 11).limit(2000),
        sb.schema("agent").from("memoire_createurs").select("creatrice, categorie, info, date").not("date", "is", null).limit(1000),
        motsRecents(sb),
        readAppState(sb as never),
      ]);
      const err = cr.error ?? td.error ?? co.error ?? me.error;
      if (err) throw new Error(err.message);
      const posts = (v: unknown, champ: string) => { const l = (v as Json | null)?.[champ]; return Array.isArray(l) ? (l as PostCourt[]) : []; };
      const actifs = lignesDe(cr.data).filter((c) => String(c.status ?? "actif").toLowerCase() !== "inactif" && cleDe(c.name));
      return ok(texteSuivi(suivreCreateurs({
        jour,
        createurs: actifs.map((c) => ({ nom: String(c.name), posts: [{ reseau: "Instagram", posts: posts(c.ig, "feed"), reels: (c.ig as Json | null)?.reels }, { reseau: "TikTok", posts: posts(c.tt, "recent") }] })),
        journal: (etat[CLE_JOURNAL] ?? {}) as Json,
        taches: lignesDe(td.data) as TacheSuivi[],
        collabs: lignesDe(co.data).filter((c) => !/perdu|termin|annul|archiv/i.test(String(c.status ?? ""))),
        memoire: lignesDe(me.data) as never,
        mots,
      }), jour, titleCase));
    } catch (e) {
      return fail(`Suivi illisible pour le moment (${(e as Error).message}) : réessaie dans un instant.`);
    }
  },
};

const TYPES = ["message", "mot"] as const;

const noterEchangeCreateur: AdminTool = {
  name: "noter_echange_createur",
  title: "Noter un échange avec un créateur",
  description:
    `\`type\` « message » : une discussion écrite de Marc avec un créateur du roster (WhatsApp, mail) qui décide quelque chose, dans son journal d'accompagnement, lu par l'équipe : ce qui change, les décisions, ce que chacun doit faire, le prochain point. Libre, sans carte. Un appel, une visio, une rencontre : noter_visio ou deposer_appel, qui notent aussi son prochain point, jamais ici. \`type\` « mot » : AVANT de proposer à Marc un mot court pour un créateur (le fait vrai de suivi_createurs), \`resume\` = son texte exact ; l'outil le garde ou dit pourquoi il ne doit pas partir (long, passe-partout, conseil pas demandé, moins de ${MOT_JOURS} jours après le dernier). Rien n'est envoyé.`,
  inputSchema: {
    type: "object",
    properties: {
      createur: { type: "string", description: "Nom du roster" },
      type: { type: "string", enum: [...TYPES] },
      resume: { type: "string", description: `Ce qui change, en deux ou trois phrases ; pour un mot, le texte exact, ${MOT_MAX} caractères au plus` },
      decisions: { type: "string", description: "Ce qui est décidé" },
      actions: { type: "string", description: "Qui fait quoi, et pour quand (chaque promesse de Marc a aussi sa tâche)" },
      prochain_point: { type: "string", description: "AAAA-MM-JJ, quand on se reparle. Pas dit : rien (le point déjà prévu reste, sinon dans 4 semaines)" },
      date: { type: "string", description: "AAAA-MM-JJ, le jour de l'échange (défaut : aujourd'hui)" },
      lien: { type: "string", description: "Mot : le lien du post dont il parle" },
    },
    required: ["createur", "type", "resume"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _ctx, a) => {
    const type = str(a.type, 20) as (typeof TYPES)[number];
    if (!TYPES.includes(type)) return fail("`type` : message ou mot. Un appel ou une rencontre : noter_visio (rendez-vous du Planning) ou deposer_appel, lus par Marc et Gianni seulement.");
    const { data, error } = await sb.from("creators").select("name").limit(300);
    if (error) return fail(`Roster illisible : ${error.message}`);
    const noms = lignesDe(data).map((c) => String(c.name ?? "")).filter(Boolean);
    const nom = createurNomme(noms, a.createur);
    if (!nom) return fail(`« ${str(a.createur, 60)} » ne désigne pas un seul créateur du roster : ${noms.map(titleCase).join(", ")}. Quelqu'un qui veut nous rejoindre : noter_candidature.`);
    const { jour } = paris(new Date());
    const resume = str(a.resume, 800);
    if (!resume) return fail("Donne `resume`.");
    if (type === "mot") {
      const lien = str(a.lien, 300);
      try {
        const refus = refusMessage(resume, tonFamilier)?.replace(/^Proposition non déposée : /, "") ?? refusMot(resume, { cle: cleDe(nom), jour, mots: await motsRecents(sb), lien });
        if (refus) return fail(`Ce mot ne part pas : ${refus}. Rien de mieux à dire : pas de mot, c'est très bien aussi.`);
        const { error: e } = await sb.schema("agent").from("journal").insert({ action: ACTION_MOT, detail: `${cleDe(nom)} · ${resume}` });
        if (e) return fail(`Mot pas gardé (${e.message}) : réessaie avant de le proposer.`);
      } catch (e) {
        return fail(`Mots précédents illisibles (${(e as Error).message}) : réessaie, sinon attends demain.`);
      }
      return ok(`Bon pour ${titleCase(nom)}. Dépose le tel quel en \`-whatsapp.txt\`${lien ? `, avec sous la première ligne « Contexte : <le fait> · ${lien} » pour que Marc voie le post` : ""}. Prochain mot possible dans ${MOT_JOURS} jours.`);
    }
    const date = str(a.date, 10) || jour;
    if (!JOUR.test(date) || Number.isNaN(Date.parse(date)) || date > jour) return fail("`date` : AAAA-MM-JJ, le jour de l'échange, jamais dans le futur.");
    const point = str(a.prochain_point, 10);
    if (point && (!JOUR.test(point) || Number.isNaN(Date.parse(point)) || point < jour)) return fail("`prochain_point` : AAAA-MM-JJ, à partir d'aujourd'hui.");
    const [decisions, actions] = [str(a.decisions, 600), str(a.actions, 600)];
    if (PRIVE.test([resume, decisions, actions].join(" "))) return fail("Santé, famille ou vie privée : jamais dans l'app, toute l'équipe la lit. Garde seulement ce qui change le travail (« indisponible jusqu'au 12 »).");
    // Le même échange renoté remplace sa ligne (un second essai après une coupure, une correction du même début).
    const marque = [...resume.slice(0, 40)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
    const r = await noterPoint(sb, nom, { id: `alfred-${date}-${type}-${marque}`, date, type, resume, decisions, actions, prochainPoint: point }, jour);
    if ("erreur" in r) return fail(`Échange PAS noté (${r.erreur}) : réessaie dans un instant.`);
    return ok(`✓ ${titleCase(nom)} : échange du ${frJour(date)} dans son journal, prochain point le ${frJour(r.prochain)}.\nMaintenant : une tâche datée par promesse de Marc, et ce qui dure dans sa mémoire (memoire_createur).`);
  },
};

export const TETE_A_TETE_TOOLS: AdminTool[] = [suiviCreateurs, noterEchangeCreateur];
