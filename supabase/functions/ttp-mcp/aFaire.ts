// ============================================================================
// ttp-mcp/aFaire.ts : `a_faire`, ce que Marc doit faire, dans l'ordre et au bon moment (1er janvier 2027).
// ----------------------------------------------------------------------------
// Un seul appel pour « tiens-moi au courant », « débrief », « qu'est-ce que je dois faire ? » et pour
// les points du matin et du soir : ce qui a bougé, ce que lui seul peut faire, ce qui attend son oui, et,
// à part, ce qu'Alfred suit ou prépare lui même. Ce qui est montré est noté (agent.journal, des
// identifiants seulement) : rien ne revient deux fois le même jour, et ce qui traîne devient une question.
// Règles pures : _shared/aFaire.ts et depuis.ts ; lectures : aFaireDb.ts et depuisDb.ts.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import { choisirTaches, estSuivi, raison, type Ligne, type Moment, type Tache } from "../_shared/aFaire.ts";
import { lireTaches, lireVus, noterMontrees } from "../_shared/aFaireDb.ts";
import { externeLigne } from "../_shared/contenuExterne.ts";
import { titleCase } from "../_shared/controle.ts";
import { lignesDepuis } from "../_shared/depuis.ts";
import { lireDepuis } from "../_shared/depuisDb.ts";
import { jourOuvre } from "../_shared/joursFeries.ts";
import { instantParis, paris } from "../_shared/rdv.ts";
import { str } from "../_shared/texteSur.ts";
import { timeOf } from "../_shared/widget.ts";

type Json = Record<string, unknown>;
const MOMENTS = ["demande", "matin", "soir", "a_toi"] as const;
/** Ses tâches à lui qu'Alfred voit en passant, et la liste entière avec moment « a_toi ». */
const APERCU = 8;
const PAGE = 40;

/** « 11:20 » (aujourd'hui), « 2027-01-04 » ou « 2027-01-04 11:20 », à l'heure de Paris. */
export function lireDepuisQuand(v: unknown, maintenant: Date): number | null {
  const m = /^(?:(\d{4}-\d{2}-\d{2})[T ]?)?(?:(\d{1,2})[:h](\d{2})(?::\d{2})?)?$/.exec(str(v, 30));
  if (!m || (!m[1] && !m[2])) return null;
  const t = instantParis(m[1] ?? paris(maintenant).jour, m[2] ? `${m[2].padStart(2, "0")}:${m[3]}` : "00:00");
  return Number.isFinite(t) && t < maintenant.getTime() ? t : null;
}

const jourFr = (j: string) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).replace(/ 1 /, " 1er ");
const s = (n: number) => (n > 1 ? "s" : "");
const pourQui = (c: readonly string[]) => (c.length ? ` (${c.map(titleCase).join(", ")})` : "");
const titre = (l: { texte: string; externe: boolean }) => (l.externe ? externeLigne("tâche tirée d'un mail", l.texte) : l.texte);
const ligneLui = (l: Ligne, i: number) => `${i}. ${titre(l)}${pourQui(l.createurs)} · ${l.raison}${l.ids.length > 1 ? ` [${l.ids.length} tâches : ${l.ids.slice(0, 12).join(" ")}]` : ` [tâche ${l.ids[0]}]`}`;
const ligneTache = (t: Tache, jour: string) => `- ${titre(t)}${pourQui(t.createurs)} · ${raison(t, jour)} [tâche ${t.id}]`;

const aFaire: AdminTool = {
  name: "a_faire",
  title: "À faire, dans l'ordre",
  description:
    "Ce que Marc doit faire, dans l'ordre, séparé de ce que toi tu suis ou prépares. À appeler dès qu'il veut un débrief (« tiens-moi au courant », « qu'est-ce que je dois faire ? », « où j'en suis ? », retour après une absence) et dans le point du matin (moment matin) et du soir (moment soir) : trois lignes au plus, jamais deux fois la même le même jour, et ce que tu montres est noté. Dans cet ordre : ce qui a bougé (depuis), à lui, ce qui traîne en une seule question, ce qui attend son oui. « Ta part » n'est pas à lui dire : prépare la. moment a_toi : toute ta part, rien n'est montré à Marc.",
  inputSchema: {
    type: "object",
    properties: {
      moment: { type: "string", enum: [...MOMENTS], description: "demande (il te le demande, par défaut), matin, soir, a_toi" },
      depuis: { type: "string", description: "Sa dernière activité, heure de Paris : « 11:20 », ou « 2027-01-04 18:10 »" },
      suite: { type: "integer", minimum: 0, description: "« la suite » : combien de lignes il a déjà vues" },
    },
    additionalProperties: false,
  },
  founder: true,
  run: async (sb: SupabaseClient, ctx, a) => {
    const maintenant = new Date();
    const { jour, heure } = paris(maintenant);
    const moment = (MOMENTS as readonly string[]).includes(str(a.moment)) ? str(a.moment) as typeof MOMENTS[number] : "demande";
    const saut = Math.max(0, Math.floor(Number(a.suite)) || 0);
    const depuis = lireDepuisQuand(a.depuis, maintenant);
    if (str(a.depuis) && !depuis) return { text: "depuis illisible : « 11:20 », « 2027-01-04 » ou « 2027-01-04 18:10 », déjà passé.", isError: true };
    try {
      const taches = await lireTaches(sb, ctx.userId);
      if (moment === "a_toi") {
        const c = choisirTaches({ taches, vus: new Map(), jour, moment: "demande" });
        const toutes = [...c.alfred, ...c.suivis];
        const page = toutes.slice(saut, saut + PAGE);
        // Encore sur sa liste à lui, dans l'app : une attente ou une relance se prend, le reste se prépare sans l'enlever.
        const aPrendre = (t: Tache) => !t.aAlfred && estSuivi(t.texte);
        const prendre = page.filter(aPrendre);
        return { text: [
          `# Ta part · ${jourFr(jour)} · ${c.alfred.length} pour aujourd'hui ou en retard, ${c.suivis.length} plus tard`,
          "Pour chacune : la réponse est elle arrivée ? Faite, coche la. Sinon prépare la carte, ou change sa date avec une vraie raison. Impossible sans Marc : rends la lui (assigner_tache, pour « moi »), et écris pourquoi.",
          ...page.map((t) => `${ligneTache(t, jour)}${t.aAlfred ? "" : aPrendre(t) ? " · à prendre" : " · aussi sur sa liste"}`),
          ...(toutes.length > saut + page.length ? [`(et ${toutes.length - saut - page.length} autres : suite ${saut + page.length})`] : []),
          ...(prendre.length ? [`${prendre.length} à prendre, une attente ou une relance encore sur la liste de Marc : relis les titres, puis assigner_tache d'un coup (taches, pour « alfred »).`] : []),
          ...(page.some((t) => !t.aAlfred && !aPrendre(t)) ? ["« Aussi sur sa liste » : tu la prépares, elle y reste jusqu'à ce que ce soit fait."] : []),
        ].join("\n") };
      }
      const [vus, bouge, ev] = await Promise.all([
        lireVus(sb),
        // Sans heure de départ : seulement le nombre de cartes qui l'attendent.
        lireDepuis(sb, { depuis: new Date(depuis ?? maintenant.getTime()).toISOString(), compte: ctx.userId }).catch(() => null),
        saut ? Promise.resolve({ data: [], error: null }) : sb.from("events").select("time, title, type").eq("date", jour).eq("deleted", false).order("time").limit(40),
      ]);
      const c = choisirTaches({ taches, vus, jour, moment: moment as Moment, saut });
      const rdvs = ((ev.data as Json[] | null) ?? []).filter((e) => e.type !== "deadline" && timeOf(e.time) >= heure && timeOf(e.time));
      await noterMontrees(sb, jour, [...c.lui.flatMap((l) => l.ids), ...c.traine.map((t) => t.id)]);
      const quand = depuis ? paris(new Date(depuis)) : null;
      const neuf = depuis && bouge ? lignesDepuis(bouge) : [];
      const pasLus = [...(bouge || quand ? [] : ["les cartes qui attendent son oui"]), ...(ev.error ? ["ses rendez-vous d'aujourd'hui"] : [])];
      return { text: [
        `# À faire · ${jourFr(jour)}, ${heure.replace(":", " h ")}`,
        ...(jourOuvre(jour) ? [] : ["Jour de repos : ne presse que ce qui est daté d'aujourd'hui. Le reste, en une phrase, pour la reprise."]),
        ...(quand ? [`## Ce qui a bougé depuis ${quand.jour === jour ? "" : `${jourFr(quand.jour)} `}${quand.heure.replace(":", " h ")}`, ...(neuf.length ? neuf : [bouge ? "- Rien qui le concerne." : "- Illisible pour le moment : dis lui, ne dis pas « rien de neuf »."])] : []),
        ...(rdvs.length ? ["## Ses rendez-vous encore à venir aujourd'hui", ...rdvs.slice(0, 6).map((e) => `- ${timeOf(e.time).replace(":", " h ")} · ${externeLigne("agenda", String(e.title ?? "").slice(0, 120))}`)] : []),
        `## À lui, dans cet ordre${c.lui.length ? "" : " : rien"}`,
        ...c.lui.map((l, i) => ligneLui(l, saut + i + 1)),
        ...(c.reste ? [`(et ${c.reste} autre${s(c.reste)} : dis le en une ligne ; « la suite » = suite ${saut + c.lui.length})`] : []),
        ...(c.traine.length && !saut ? [`## Ça traîne (déjà vue${s(c.traine.length)} quatre fois) : une seule question pour toutes, « fait, on reporte, ou on laisse tomber ? »`, ...c.traine.map((t) => ligneTache(t, jour)), ...(c.traineReste ? [`(et ${c.traineReste} autre${s(c.traineReste)} qui traîne${c.traineReste > 1 ? "nt" : ""} aussi)`] : [])] : []),
        ...(bouge?.oui ? [`## Attendent son oui : ${bouge.oui} carte${s(bouge.oui)} (a_valider)`] : []),
        ...(saut ? [] : [
          `## Ta part, pas la sienne : ${c.alfred.length} pour aujourd'hui ou en retard, ${c.suivis.length} plus tard`,
          ...c.alfred.slice(0, APERCU).map((t) => ligneTache(t, jour)),
          ...(c.alfred.length > APERCU ? [`(et ${c.alfred.length - APERCU} autres : moment a_toi)`] : []),
        ]),
        ...(pasLus.length ? [`Pas lu cette fois : ${pasLus.join(", ")}. Ne dis pas qu'il n'y en a pas.`] : []),
      ].join("\n") };
    } catch (e) {
      return { text: `Lecture des tâches impossible (${(e as Error).message}) : réessaie dans un instant.`, isError: true };
    }
  },
};

export const A_FAIRE_TOOLS: AdminTool[] = [aFaire];
