// ============================================================================
// alfred-pont/candidatures.ts : les candidatures, présentées à Marc par le programme de l'iMac
// (1er janvier 2027 : « tant que j'ai pas mis non ou oui, que ça me le remette »).
//   { action: "candidatures", sansAttendre? } → { jour, aMontrer, aLire, reste } : trois au plus,
//       jamais le week-end ni un jour férié ; aLire : les profils qu'Alfred doit d'abord lire
//   { action: "candidature", geste: "montree", ids } → vues par Marc : la prochaine date est posée
//   { action: "candidature", geste: "oui" | "non" | "plus_tard", id } → son toucher, noté tout de suite
// L'iMac choisit l'heure (agents/alfred/candidatures.mjs). Rien ne part chez le créateur d'ici.
// ============================================================================

import { choisirCand, etatCand, jourPlusTard, montree } from "../_shared/candidature.ts";
import { deciderCand, derniersEcrits, ecrireCand, lireCandidatures, type Geste } from "../_shared/candidatureDb.ts";
import { paris } from "../_shared/rdv.ts";

type Sb = Parameters<typeof lireCandidatures>[0];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GESTES: Record<Geste, string> = { oui: "intéressé", non: "pas intéressé", plus_tard: "à revoir plus tard" };

export async function candidaturesDuMoment(sb: Sb, corps: Record<string, unknown>, maintenant = new Date()) {
  const { jour } = paris(maintenant);
  const toutes = await lireCandidatures(sb);
  const { aMontrer, aLire } = choisirCand(toutes, jour, corps.sansAttendre === true);
  const ecrits = aMontrer.length ? await derniersEcrits(sb, aMontrer) : new Map<string, string>();
  return {
    ok: true,
    jour,
    aMontrer: aMontrer.map(({ id, nom, compte, lien, niche, abonnes, note, cand }) => ({
      id, nom, compte, lien, niche, abonnes,
      recue: cand.recue, canal: cand.canal, montrees: cand.montrees, avis: cand.avis, raison: cand.raison,
      lecture: cand.lecture, avant: cand.avant,
      // Pas encore de lecture : ce que la fiche dit, pour qu'il puisse déjà répondre.
      ...(cand.lecture ? {} : { note: note.slice(0, 600) }),
      ecrit: ecrits.get(id) ?? null,
      revient: jourPlusTard(cand, jour),
    })),
    aLire: aLire.map((x) => x.id),
    reste: Math.max(0, toutes.filter((x) => etatCand(x.status, x.cand) === "a_decider").length - aMontrer.length),
  };
}

export async function candidatureTouchee(sb: Sb, corps: Record<string, unknown>, maintenant = new Date()) {
  const { jour } = paris(maintenant);
  const geste = String(corps.geste ?? "");
  if (geste === "montree") {
    const ids = new Set((Array.isArray(corps.ids) ? corps.ids : []).map(String).filter((x) => UUID.test(x)).slice(0, 10));
    const vues = ids.size ? (await lireCandidatures(sb)).filter((x) => ids.has(x.id)) : [];
    await ecrireCand(sb, vues.map((x) => ({ id: x.id, cand: montree(x.cand, jour) })));
    return { ok: true, n: vues.length };
  }
  if (!(geste in GESTES) || !UUID.test(String(corps.id ?? ""))) return { error: "geste ou fiche illisible" };
  const x = (await lireCandidatures(sb)).find((c) => c.id === corps.id);
  if (!x) return { error: "candidature introuvable" };
  const cand = await deciderCand(sb, x, geste as Geste, { jour });
  const ecrit = (await derniersEcrits(sb, [x]).catch(() => null))?.get(x.id) ?? null;
  // Une trace pour Gianni et pour Alfred : ce toucher ne passe pas par le connecteur.
  await sb.schema("agent").from("journal").insert({ action: "candidature", detail: `${x.nom}${x.compte ? ` (${x.compte})` : ""} : ${GESTES[geste as Geste]} (Marc, Telegram)`.slice(0, 300) }).then(() => {}, () => {});
  return { ok: true, geste, ecrit, ...(geste === "plus_tard" ? { revient: cand.prochain } : {}) };
}
