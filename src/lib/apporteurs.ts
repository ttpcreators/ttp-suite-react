/**
 * Qui a apporté chaque collab, et les résultats commerciaux du mois (lot 4 de la feuille de
 * route, 2026-12-01 : Gianni à l'acquisition, Marc au closing). Logique PURE, testée.
 * L'apporteur d'une collab est noté dans le blob agence `collabApporteur` (clé = id).
 * La cible du mois vient de la stratégie (`_shared/strategie.ts`, CIBLES_MENSUELLES).
 */
import { CIBLES_MENSUELLES, DEAL_MINIMUM_HT } from "../../supabase/functions/_shared/strategie.ts";

export type Apporteur = "gianni" | "marc" | "alfred" | "entrant" | "createur";
export const APPORTEURS: { value: Apporteur; label: string }[] = [
  { value: "gianni", label: "Gianni" },
  { value: "marc", label: "Marc" },
  { value: "alfred", label: "Alfred" },
  { value: "entrant", label: "Demande entrante" },
  { value: "createur", label: "Le créateur" },
];
export const apporteurLabel = (a: Apporteur | null | undefined) => APPORTEURS.find((x) => x.value === a)?.label ?? "Pas noté";

export type CollabSigne = { id: string; brand: string | null; ht: number; created_at: string | null; status: string | null };

/** Cible HT du mois « AAAA-MM » : la dernière cible connue à cette date (null avant la première). */
export function cibleDuMois(mois: string): number | null {
  const passees = CIBLES_MENSUELLES.filter((c) => c.mois <= mois).sort((a, b) => a.mois.localeCompare(b.mois));
  return passees.length ? passees[passees.length - 1].montantHT : null;
}

export type Resultats = {
  mois: string;
  cible: number | null;
  signeHt: number;
  /** % de la cible (null sans cible). */
  avancement: number | null;
  deals: number;
  panierMoyen: number;
  sousMinimum: number;
  parApporteur: { apporteur: Apporteur | null; label: string; deals: number; ht: number }[];
};

/** Collabs signées (créées) dans le mois, hors perdues, réparties par apporteur. */
export function resultatsMois(collabs: CollabSigne[], apporteurs: Record<string, Apporteur> | null | undefined, mois: string): Resultats {
  const du = collabs.filter((c) => (c.created_at ?? "").slice(0, 7) === mois && c.status !== "perdue");
  const signeHt = Math.round(du.reduce((s, c) => s + (c.ht > 0 ? c.ht : 0), 0));
  const cible = cibleDuMois(mois);
  const groups = new Map<string, { apporteur: Apporteur | null; deals: number; ht: number }>();
  for (const c of du) {
    const a = apporteurs?.[c.id] ?? null;
    const g = groups.get(a ?? "") ?? { apporteur: a, deals: 0, ht: 0 };
    g.deals += 1;
    g.ht += c.ht > 0 ? c.ht : 0;
    groups.set(a ?? "", g);
  }
  return {
    mois,
    cible,
    signeHt,
    avancement: cible ? Math.round((signeHt / cible) * 100) : null,
    deals: du.length,
    panierMoyen: du.length ? Math.round(signeHt / du.length) : 0,
    sousMinimum: du.filter((c) => c.ht > 0 && c.ht < DEAL_MINIMUM_HT).length,
    parApporteur: [...groups.values()].map((g) => ({ ...g, ht: Math.round(g.ht), label: apporteurLabel(g.apporteur) })).sort((a, b) => b.ht - a.ht),
  };
}
