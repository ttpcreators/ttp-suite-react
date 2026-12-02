// Remplir un brief depuis Alfred (demande de Marc, 2 décembre 2026) : mêmes conventions que la
// page Briefs, pour que le brief s'affiche pareil partout (Briefs, fiche de la collab, espace du
// créateur, Planning, Aujourd'hui). Module pur, testé dans remplirBrief.test.ts.

export type ChampsBrief = { deliverables: string; due: string; budget: string; objectif: string; consignes: string; status: string };
export type EntreeBrief = { livrables?: unknown; echeance?: unknown; budget?: unknown; objectif?: unknown; script?: unknown; statut?: unknown };
export type Changement = { champ: string; avant: string; apres: string };

const VIDE = "—";
const NOMS: Record<keyof ChampsBrief, string> = { deliverables: "Livrables", due: "Échéance", budget: "Budget", objectif: "Objectif", consignes: "Script", status: "Statut" };
const LIMITES: Record<keyof ChampsBrief, number> = { deliverables: 500, due: 10, budget: 80, objectif: 600, consignes: 8000, status: 20 };

/** Statuts de la page Briefs. */
export const STATUTS_BRIEF = ["attente", "valider", "cours", "terminé"] as const;

/** « en cours », « à valider », « termine »… → le statut de l'app, sinon null. */
export function statutBrief(v: unknown): string | null {
  const t = String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  if (!t) return null;
  if (/attente|a faire|signature/.test(t)) return "attente";
  if (/valid/.test(t)) return "valider";
  if (/cours/.test(t)) return "cours";
  if (/termin|fini|publie/.test(t)) return "terminé";
  return null;
}

/** Échéance en « AAAA-MM-JJ » (comme le champ date de l'app) ; accepte aussi « 15/12/2026 ». */
export function echeanceBrief(v: unknown): { ok: string } | { erreur: string } {
  const t = String(v ?? "").trim();
  let y = "", m = "", d = "";
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  const fr = /^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})$/.exec(t);
  if (iso) [y, m, d] = [iso[1], iso[2], iso[3]];
  else if (fr) [y, m, d] = [fr[3].length === 2 ? `20${fr[3]}` : fr[3], fr[2], fr[1]];
  else return { erreur: `Échéance « ${t} » illisible : donne-la en AAAA-MM-JJ (ex. 2026-12-15).` };
  const out = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const dt = new Date(`${out}T12:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== out) return { erreur: `Échéance « ${t} » : cette date n'existe pas.` };
  return { ok: out };
}

const propre = (v: unknown, max: number) => String(v ?? "").replace(/\r/g, "").replace(/[ \t]+/g, " ").trim().slice(0, max);
const affiche = (v: string | null | undefined) => (!v || v === VIDE ? "vide" : v);

/**
 * Ce qui change sur le brief : seuls les champs donnés sont écrits. `existant` null = création,
 * avec les valeurs par défaut de la page Briefs (« — » pour ce qui manque, statut « attente »).
 */
export function planBrief(existant: Partial<ChampsBrief> | null, e: EntreeBrief): { patch: Partial<ChampsBrief>; changements: Changement[] } | { erreur: string } {
  const voulu: Partial<ChampsBrief> = {};
  if (e.livrables !== undefined) voulu.deliverables = propre(e.livrables, LIMITES.deliverables);
  if (e.budget !== undefined) voulu.budget = propre(e.budget, LIMITES.budget) || VIDE;
  if (e.objectif !== undefined) voulu.objectif = propre(e.objectif, LIMITES.objectif) || VIDE;
  if (e.script !== undefined) voulu.consignes = String(e.script ?? "").replace(/\r/g, "").trim().slice(0, LIMITES.consignes);
  if (e.echeance !== undefined) {
    if (!String(e.echeance ?? "").trim()) voulu.due = VIDE;
    else {
      const r = echeanceBrief(e.echeance);
      if ("erreur" in r) return r;
      voulu.due = r.ok;
    }
  }
  if (e.statut !== undefined) {
    const s = statutBrief(e.statut);
    if (!s) return { erreur: `Statut « ${String(e.statut)} » inconnu : ${STATUTS_BRIEF.join(", ")}.` };
    voulu.status = s;
  }
  if (!existant) {
    const patch: ChampsBrief = { deliverables: "", due: VIDE, budget: VIDE, objectif: VIDE, consignes: "", status: "attente", ...voulu };
    const changements = (Object.keys(voulu) as (keyof ChampsBrief)[]).map((k) => ({ champ: NOMS[k], avant: "vide", apres: affiche(patch[k]) }));
    return { patch, changements };
  }
  const patch: Partial<ChampsBrief> = {};
  const changements: Changement[] = [];
  for (const k of Object.keys(voulu) as (keyof ChampsBrief)[]) {
    const avant = String(existant[k] ?? "");
    const apres = voulu[k] as string;
    if (avant.trim() === apres.trim() || (affiche(avant) === "vide" && affiche(apres) === "vide")) continue;
    patch[k] = apres;
    changements.push({ champ: NOMS[k], avant: affiche(avant).slice(0, 80), apres: affiche(apres).slice(0, 80) });
  }
  return { patch, changements };
}

/** Le brief d'une collab : celui qu'elle désigne, sinon celui qui la désigne (comme briefForCollab dans l'app). */
export function briefDeCollab<B extends { id: string; collab_id?: string | null }>(collab: { id: string; brief_id?: string | null }, briefs: B[]): B | null {
  return (collab.brief_id ? briefs.find((b) => b.id === collab.brief_id) : undefined) ?? briefs.find((b) => b.collab_id === collab.id) ?? null;
}
