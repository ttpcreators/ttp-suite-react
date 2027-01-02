// ============================================================================
// ttp-mcp/voirVenir.ts : `voir_venir`, ce qui va coincer dans les trois semaines (1er janvier 2027).
// Un seul appel, lecture seule : collabs et leurs dates, Planning, contrats et droits qui finissent.
// Règles et texte : _shared/voirVenir.ts.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import { lireDroits } from "../_shared/alfredSuivi.ts";
import { readAppState } from "../_shared/appState.ts";
import { paris } from "../_shared/rdv.ts";
import { contractList } from "../_shared/reversements.ts";
import { decale } from "../_shared/tempsForts.ts";
import { avantPublication, HORIZON, texteVoirVenir } from "../_shared/voirVenir.ts";
import { timeOf } from "../_shared/widget.ts";

type Json = Record<string, unknown>;
const lignes = (v: unknown) => (v as Json[] | null) ?? [];
const t = (v: unknown) => String(v ?? "").trim();

const voirVenir: AdminTool = {
  name: "voir_venir",
  title: "Voir venir",
  description:
    "Ce qui va coincer dans les trois semaines, le plus proche d'abord, calculé d'après l'app : le dernier jour pour signer, tourner ou faire valider chaque collab, les dates passées sans publication, un créateur qui part avec des contenus à rendre, deux sorties trop proches, une publication du Planning sans collab, les contrats et les droits qui finissent, les appels collés, et les collabs sans date (celles que personne ne peut voir venir). À appeler une fois par jour dans le point du matin, avant une promesse de date à une marque, et quand Marc demande ce qui l'attend. Lecture seule.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  founder: true,
  run: async (sb: SupabaseClient) => {
    const { jour } = paris(new Date());
    const [co, ev, etat] = await Promise.all([
      // Toutes : une publication du Planning peut être la deuxième vidéo d'une collab déjà publiée.
      sb.from("collabs").select("id, brand, creator, step, status, publication_le, brief_id, updated_at").order("updated_at", { ascending: false }).limit(1000),
      sb.from("events").select("date, time, title, type, who, collab_id").eq("deleted", false).gte("date", jour).lte("date", decale(jour, HORIZON + 9)).limit(1000),
      readAppState(sb as never).catch(() => null),
    ]);
    const erreur = co.error ?? ev.error;
    if (erreur) return { text: `Lecture impossible (${erreur.message}) : réessaie dans un instant.`, isError: true };
    const briefs = lignes(co.data).filter((c) => avantPublication(c as never)).map((c) => t(c.brief_id)).filter(Boolean);
    const br = briefs.length ? await sb.from("briefs").select("id, due").in("id", briefs) : { data: [], error: null };
    const rendu = new Map(lignes(br.data).map((b) => [t(b.id), b.due]));
    const texte = texteVoirVenir({
      jour,
      collabs: lignes(co.data).map((c) => ({ ...c, maj: t(c.updated_at), rendu: rendu.get(t(c.brief_id)) })) as never,
      agenda: lignes(ev.data).map((e) => ({ jour: t(e.date).slice(0, 10), heure: timeOf(e.time), titre: t(e.title), qui: t(e.who) || null, type: t(e.type), collab_id: t(e.collab_id) || null })),
      contrats: contractList(etat?.contractDeadlines).filter((d) => !d.renewed).map((d) => ({ createur: t(d.creator), type: t(d.type), fin: d.end })),
      droits: lireDroits(etat?.usageRights),
    });
    // Une lecture ratée à côté n'est jamais un « rien à signaler ».
    const manque = [...(br.error ? ["les dates de rendu des briefs"] : []), ...(etat ? [] : ["les contrats et les droits"])];
    return { text: manque.length ? `${texte}\nPas lu cette fois : ${manque.join(", ")}.` : texte };
  },
};

export const VOIR_VENIR_TOOLS: AdminTool[] = [voirVenir];
