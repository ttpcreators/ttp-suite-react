// ============================================================================
// _shared/contexteAgent.ts : le contexte avant d'écrire (demande de Marc, 11 décembre 2026 :
// « que sa mise en contexte sur n'importe quelle discussion soit irréprochable »).
// Règles PURES, testées par contexteAgent.test.ts ; la lecture de mcp_log est dans ttp-mcp/tools.ts.
// ----------------------------------------------------------------------------
// Un agent (Alfred) ne fait avancer une collab, ne la crée ni ne la modifie, ne remplit un brief
// et ne prévient un créateur qu'après avoir ouvert, dans les 3 dernières heures, le dossier du
// créateur (dossier_createur) ou de la marque (dossier). Sur 14 jours, Alfred avait 31 dossiers
// de créateur pour plus de 300 propositions : le reste se faisait de mémoire.
// Le refus arrive AVANT le verrou des agents : aucune validation n'est consommée.
// ============================================================================

import { str } from "./texteSur.ts";

type Args = Record<string, unknown>;

/** Fenêtre pendant laquelle un dossier ouvert compte. */
export const CONTEXTE_HEURES = 3;

/** Outils de dossier qui comptent comme mise en contexte. */
export const OUTILS_DOSSIER = ["dossier_createur", "dossier"] as const;

/** Ce qu'il faut avoir lu : le créateur ou la marque (l'un des deux suffit), ou la collab à relire. */
export type Cible = { createur?: string; marque?: string; collab?: string };

const objet = (v: unknown): Args => (v && typeof v === "object" && !Array.isArray(v) ? (v as Args) : {});

/** L'appel demande-t-il un dossier ouvert avant ? Et sur qui. null : pas de contrôle. */
export function cibleContexte(nom: string, a: Args): Cible | null {
  switch (nom) {
    case "avancer_collab":
      return { createur: str(a.createur, 80) || undefined, collab: str(a.collab, 40) || undefined };
    case "prevenir_createur":
      return { createur: str(a.createur, 80) || undefined };
    case "remplir_brief":
      return { createur: str(a.createur, 80) || undefined, marque: str(a.marque, 80) || undefined, collab: str(a.collab, 40) || undefined };
    case "creer_element":
    case "modifier_element": {
      if (str(a.table, 40) !== "collabs") return null;
      const c = objet(a.champs);
      return { createur: str(c.creator, 80) || undefined, marque: str(c.brand, 80) || undefined, collab: nom === "modifier_element" ? str(a.id, 40) || undefined : undefined };
    }
    default:
      return null;
  }
}

/** Sans accents, minuscules : la même lecture pour le dossier et l'appel. */
export const plier = (s: string) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Les mots qui désignent le créateur ou la marque dans le résumé d'un appel de dossier. */
export function motsCible(c: { createur?: string; marque?: string }): string[] {
  const mots: string[] = [];
  const createur = plier(c.createur ?? "").replace(/^@/, "");
  // Le prénom suffit (« Léna » pour « Léna Pasquale ») : dossier_createur accepte le prénom seul.
  const prenom = createur.split(/\s+/)[0] ?? "";
  if (prenom.length >= 3) mots.push(prenom);
  const marque = plier(c.marque ?? "");
  if (marque.length >= 2) mots.push(marque);
  return [...new Set(mots)];
}

/** Un dossier ouvert (résumé de l'appel, tel que noté dans mcp_log) couvre-t-il cette cible ? */
export function dossierCouvre(resume: string | null | undefined, mots: string[]): boolean {
  const r = plier(resume ?? "");
  return mots.some((m) => r.includes(m));
}

/** Le refus, avec la marche à suivre. */
export function refusContexte(nom: string, c: { createur?: string; marque?: string }): string {
  const qui = [c.createur ? `dossier_createur « ${c.createur} »` : "", c.marque ? `dossier « ${c.marque} »` : ""].filter(Boolean).join(" ou ");
  return `Contexte d'abord : rien n'a été fait. Avant ${nom}, ouvre le dossier (${qui || "dossier_createur du créateur, ou dossier de la marque"}) et lis-le : collabs et étapes, tâches, planning, derniers mails. Puis refais cet appel tel quel. Un dossier ouvert vaut ${CONTEXTE_HEURES} heures.`;
}
