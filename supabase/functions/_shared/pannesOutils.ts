// ============================================================================
// _shared/pannesOutils.ts : les outils du connecteur d'Alfred tombés en panne et pas revenus.
// ----------------------------------------------------------------------------
// 1er janvier 2027 : la recherche des marques chaudes échouait presque chaque matin depuis des jours,
// et personne ne le disait à Marc. Le pont (action « pannes ») lit le journal des appels (mcp_log), et
// l'iMac le rappelle chaque jour tant que ça dure (agents/alfred/pannes.mjs).
// En panne : deux échecs techniques ou plus (la base, pas une question mal posée) sur la période, et
// le DERNIER appel du même genre a échoué. Règles PURES, testées par pannesOutils.test.ts.
// ============================================================================

export type AppelJournal = { tool: string; summary: string | null; ok: boolean; error: string | null; at: string };
export type PanneOutil = { cle: string; nom: string; depuis: string; fois: number };

/** Jours de journal relus : assez pour un outil qui ne sert qu'aux jours ouvrés. */
export const PANNES_JOURS = 5;
/** Un échec qui vient de la base. Une fiche introuvable ou un site injoignable n'est pas une panne. */
export const TECHNIQUE = /statement timeout|canceling statement|schema cache|permission denied for/i;
/** Le même filtre, pour la requête (PostgREST) : rien d'autre à relire que ces outils là. */
export const TECHNIQUE_OR = ["statement timeout", "schema cache", "permission denied for"].map((t) => `error.ilike.*${t}*`).join(",");

const NOMS: Record<string, string> = {
  "sourcing:chaudes": "La recherche des marques qui paient déjà des créateurs",
  sourcing: "Le radar à marques",
};

/** Le genre d'appel : `sourcing` avec `chaudes` n'est pas la même lecture que `sourcing` tout court. */
export function genreAppel(a: Pick<AppelJournal, "tool" | "summary">): string {
  return a.tool === "sourcing" && /"chaudes":\s*true/.test(a.summary ?? "") ? "sourcing:chaudes" : a.tool;
}

/** Les pannes en cours, la plus ancienne d'abord. `depuis` : le premier échec depuis le dernier succès. */
export function pannesOutils(appels: AppelJournal[]): PanneOutil[] {
  const parGenre = new Map<string, AppelJournal[]>();
  for (const a of [...appels].sort((x, y) => Date.parse(x.at) - Date.parse(y.at))) {
    const g = genreAppel(a);
    parGenre.set(g, [...(parGenre.get(g) ?? []), a]);
  }
  const out: PanneOutil[] = [];
  for (const [cle, liste] of parGenre) {
    const rates = liste.filter((a) => !a.ok && TECHNIQUE.test(a.error ?? ""));
    const suite = liste.slice(liste.findLastIndex((a) => a.ok) + 1).filter((a) => rates.includes(a));
    if (rates.length < 2 || !suite.length) continue;
    out.push({ cle, nom: NOMS[cle] ?? `L'outil ${cle.replace(/_/g, " ")}`, depuis: suite[0].at, fois: rates.length });
  }
  return out.sort((a, b) => Date.parse(a.depuis) - Date.parse(b.depuis));
}
