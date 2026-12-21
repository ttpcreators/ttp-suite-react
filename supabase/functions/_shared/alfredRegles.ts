// ============================================================================
// _shared/alfredRegles.ts : les règles d'Alfred, visibles et réglables (idée 11 du 13 décembre
// 2026). Chaque passage automatique d'agents/alfred/alfred.sh a son interrupteur dans l'app (page
// Agents › Alfred › Ses règles), rangé dans agent.agents.reglages.regles : { <cle>: false } = coupé,
// une clé absente = allumé. Le pouls (alfred-pont) le donne à l'iMac dans etat/reglages.json, et
// alfred.sh ne lance plus tout seul un passage coupé. Un passage demandé (/point sur Telegram, par
// exemple), une réponse à Marc et l'urgent partent toujours.
// Logique pure, testée par alfredRegles.test.ts. Les clés sont celles qu'alfred.sh lit : ne jamais
// en renommer une.
// ============================================================================

export type HeuresAlfred = { matin: number; soir: number; veille: number[]; vigie: number; contenu: number; bilan_soir: number };

export type RegleAlfred = { cle: string; titre: string; quand: (h: HeuresAlfred) => string };

const lv = "Du lundi au vendredi";

/** Les passages automatiques d'Alfred, dans l'ordre d'une semaine. */
export const REGLES_ALFRED: readonly RegleAlfred[] = [
  { cle: "vigie", titre: "Vigie des réseaux", quand: (h) => `Chaque jour à ${h.vigie} h` },
  { cle: "matin", titre: "Point du matin", quand: (h) => `${lv} à ${h.matin} h` },
  { cle: "prospection_jour", titre: "Prospection du jour", quand: () => `${lv} à 10 h` },
  { cle: "veille", titre: "Veilles de la journée", quand: (h) => (h.veille.length ? `${lv} à ${h.veille.map((x) => `${x} h`).join(", ")}` : "Aucune heure réglée") },
  { cle: "soir", titre: "Point du soir et liste à valider", quand: (h) => `${lv} à ${h.soir} h` },
  { cle: "bilan_soir", titre: "Bilan du soir", quand: (h) => `${lv} à ${h.bilan_soir} h` },
  { cle: "taches", titre: "Ménage des tâches", quand: () => "Chaque jour à 19 h" },
  { cle: "minuit", titre: "Tour de minuit", quand: () => "Chaque jour à minuit" },
  { cle: "nuit", titre: "Préparation de nuit", quand: () => "Du dimanche au jeudi à 22 h" },
  { cle: "contenu", titre: "Point contenu des créateurs", quand: (h) => `Mardi et vendredi à ${h.contenu} h` },
  { cle: "controle", titre: "Contrôle des données", quand: () => "Le lundi à 8 h" },
  { cle: "prospection_semaine", titre: "Prospection de la semaine", quand: () => "Le lundi à 11 h" },
  { cle: "pubs", titre: "Veille des pubs", quand: () => "Le mardi à 11 h" },
  { cle: "recrutement", titre: "Recrutement", quand: () => "Le mercredi à 11 h" },
  { cle: "creative", titre: "Veille créative", quand: () => "Le jeudi à 11 h" },
  { cle: "tarifs", titre: "Revue des tarifs", quand: () => "Le 1er du mois à 14 h" },
];

const CLES = new Set(REGLES_ALFRED.map((r) => r.cle));

/** Les règles coupées, lues sans faire confiance à leur forme : seulement les clés connues à false. */
export function reglesPropres(v: unknown): Record<string, false> {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const out: Record<string, false> = {};
  for (const [k, x] of Object.entries(o)) if (CLES.has(k) && x === false) out[k] = false;
  return out;
}

/** Cette règle est-elle allumée ? (oui par défaut) */
export function regleAllumee(regles: unknown, cle: string): boolean {
  return reglesPropres(regles)[cle] !== false;
}
