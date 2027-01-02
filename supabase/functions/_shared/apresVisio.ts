// ============================================================================
// _shared/apresVisio.ts : une visio finie a une suite (demande de Marc, 27 décembre 2026).
// ----------------------------------------------------------------------------
// Pourquoi : des visios finissaient sans devis ni suite. La question « comment ça s'est
// passé ? » partait une fois ; sans réponse, la visio était oubliée. Ce fichier dit :
//   • quelles visios passées n'ont pas de résultat noté (`noter_visio`, ttp-mcp/visio.ts) ;
//   • lesquelles demander juste après, puis redemander le soir (l'iMac, agents/alfred/alarmes.mjs) :
//     trois soirs de semaine au plus, puis elles attendent le point du lundi, sans insister tous les jours ;
//   • quelles visios « deal » n'ont encore ni devis, ni ligne au pipeline.
// Le résultat vit dans le journal d'Alfred (action ACTION_VISIO, « rdv <id> » à la fin du détail) :
// rien ne s'écrit dans l'agenda, que le créateur peut lire. Ce qui s'est dit va dans la page Appels (appels.ts).
// Règles PURES, testées par apresVisio.test.ts.
// ============================================================================

import { minutesEntre } from "./alfredPont.ts";
import { marqueProche } from "./dealOuvert.ts";
import { couper, texteSur } from "./texteSur.ts";

type Json = Record<string, unknown>;

export const ACTION_VISIO = "visio_notee";
/** Minutes après le début : avant, la visio dure peut-être encore. */
export const DELAI_MIN = 45;
/** Soirs de semaine où l'iMac redemande. */
export const SOIRS_MAX = 3;

export const RESULTATS = {
  deal: "un deal à ouvrir",
  a_suivre: "à suivre",
  non: "pas de suite",
  recrutement: "recrutement",
  point_createur: "point avec un créateur",
  interne: "rien à suivre",
  pas_eu_lieu: "pas eu lieu",
} as const;
export type Resultat = keyof typeof RESULTATS;
export const estResultat = (v: unknown): v is Resultat => typeof v === "string" && Object.hasOwn(RESULTATS, v);

export type VisioPassee = { id: string; jour: string; heure: string; titre: string; avec: string; description: string };
export type LigneJournal = { action?: unknown; detail?: unknown; cree_le?: unknown };

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const DE_VISIO = new RegExp(`\\brdv (${UUID.source})\\s*$`, "i");

/** Le détail au journal : lisible d'abord, l'id du rendez-vous toujours entier à la fin. */
export function detailVisio(v: { rdv: string; resultat: Resultat; marque?: string; createur?: string; resume?: string; suite?: string; date?: string }): string {
  const qui = [v.marque, v.createur].map((x) => String(x ?? "").trim()).filter(Boolean).join(" × ");
  const texte = [RESULTATS[v.resultat], qui, String(v.resume ?? "").replace(/\s+/g, " ").trim(), v.suite ? `suite : ${v.suite}${v.date ? ` (${v.date})` : ""}` : ""].filter(Boolean).join(" · ");
  return `${couper(texte, 440)} · rdv ${v.rdv}`;
}

/** Les visios déjà notées : id du rendez-vous → dernière ligne du journal. */
export function visiosNotees(journal: readonly LigneJournal[]): Map<string, { le: string; detail: string }> {
  const out = new Map<string, { le: string; detail: string }>();
  for (const j of journal) {
    if (j.action !== ACTION_VISIO) continue;
    const id = DE_VISIO.exec(String(j.detail ?? ""))?.[1].toLowerCase();
    const le = String(j.cree_le ?? "");
    if (id && le >= (out.get(id)?.le ?? "")) out.set(id, { le, detail: String(j.detail) });
  }
  return out;
}

const PAS_UN_RDV = /^\s*(t[âa]che|fait|id[ée]e)\s*:|\b(annul|report)[ée]/i;

/**
 * Les visios finies sans résultat noté, les plus récentes d'abord. Deux lignes à la même heure le
 * même jour sont le même rendez-vous (l'invitation Google et celle de l'app) : une seule est
 * montrée, et noter l'une vaut pour l'autre.
 */
export function visiosSansSuite(rdvs: readonly Json[], journal: readonly LigneJournal[], ici: { jour: string; heure: string }): VisioPassee[] {
  const notees = visiosNotees(journal);
  const groupes = new Map<string, { v: VisioPassee; note: boolean }>();
  for (const e of rdvs) {
    const id = String(e.id ?? "").toLowerCase();
    const jour = String(e.date ?? "").slice(0, 10);
    const heure = String(e.time ?? "").slice(0, 5);
    const titre = couper(texteSur(String(e.title ?? "")).replace(/\s+/g, " ").trim(), 120);
    if (!UUID.test(id) || !titre || e.deleted === true || !["call", "reunion"].includes(String(e.type ?? "")) || PAS_UN_RDV.test(titre)) continue;
    const lisible = /^([01]\d|2[0-3]):[0-5]\d$/.test(heure);
    const finie = jour < ici.jour || (jour === ici.jour && lisible && minutesEntre(heure, ici.heure) >= DELAI_MIN);
    if (!finie) continue;
    const cle = lisible ? `${jour} ${heure}` : id;
    const g = groupes.get(cle);
    const v = { id, jour, heure: lisible ? heure : "", titre, avec: String(e.who ?? "").trim(), description: String(e.description ?? "") };
    groupes.set(cle, { v: g && g.v.description.length >= v.description.length ? g.v : v, note: (g?.note ?? false) || notees.has(id) });
  }
  return [...groupes.values()].filter((g) => !g.note).map((g) => g.v)
    .sort((a, b) => `${b.jour} ${b.heure}`.localeCompare(`${a.jour} ${a.heure}`));
}

/** Jours de semaine passés depuis `de` (0 le jour même ; du vendredi au lundi : 1). */
export function joursOuvres(de: string, a: string): number {
  let n = 0;
  for (let t = Date.parse(`${de}T12:00:00Z`) + 86_400_000; t <= Date.parse(`${a}T12:00:00Z`); t += 86_400_000) if (![0, 6].includes(new Date(t).getUTCDay())) n++;
  return n;
}

/** Les appels d'aujourd'hui, finis et pas racontés : la première question, dès que Marc est libre (alarmes.mjs). */
export const finiesDuJour = (visios: readonly VisioPassee[], jour: string): { id: string; jour: string; heure: string; titre: string }[] =>
  visios.filter((v) => v.jour === jour && v.heure).reverse().slice(0, 8).map(({ id, jour: j, heure, titre }) => ({ id, jour: j, heure, titre }));

/** Ce que l'iMac redemande ce soir : jamais le week-end, trois soirs au plus par visio. */
export function aRedemander(visios: readonly VisioPassee[], jour: string): { id: string; jour: string; heure: string; titre: string }[] {
  if ([0, 6].includes(new Date(`${jour}T12:00:00Z`).getUTCDay())) return [];
  return visios.filter((v) => joursOuvres(v.jour, jour) < SOIRS_MAX).slice(0, 5).map(({ id, jour: j, heure, titre }) => ({ id, jour: j, heure, titre }));
}

/** Les visios notées « deal » dont le deal n'est pas ouvert depuis (ouvrir_deal, même marque). */
export function dealsPasOuverts(journal: readonly LigneJournal[]): { marque: string; le: string; detail: string }[] {
  const ouverts = journal.filter((j) => j.action === "deal_ouvert").map((j) => ({ marque: String(j.detail ?? "").split(" · ")[0].split(" × ")[0], le: String(j.cree_le ?? "") }));
  return [...visiosNotees(journal).values()].flatMap(({ le, detail }) => {
    const [resultat, qui] = detail.split(" · ");
    const marque = resultat === RESULTATS.deal ? String(qui ?? "").split(" × ")[0].trim() : "";
    return marque && !ouverts.some((o) => o.le.slice(0, 10) >= le.slice(0, 10) && marqueProche(o.marque, marque)) ? [{ marque, le, detail: detail.replace(DE_VISIO, "").replace(/ · $/, "") }] : [];
  });
}
