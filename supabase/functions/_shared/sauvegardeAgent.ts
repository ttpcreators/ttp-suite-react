// ============================================================================
// _shared/sauvegardeAgent.ts : la mémoire d'Alfred hors de l'iMac (demande de Marc, 1er décembre
// 2026). Ses fichiers de travail (sa mémoire, la voix LinkedIn de Marc, ses rappels, ses
// délégations…) n'existaient que sur le disque de l'iMac. Chaque soir il les dépose dans le
// stockage privé `backups` (chemin alfred/…), avec une copie datée, gardée 30 jours. Logique PURE
// (noms permis, chemins, tri des copies à effacer), testée par sauvegardeAgent.test.ts.
// ============================================================================

/** Les seuls fichiers qu'Alfred sauvegarde : rien d'autre ne peut être écrit par cet outil. */
export const FICHIERS_SAUVES = [
  "REDACTION.md",
  "etat/memoire.md",
  "etat/linkedin.md",
  "etat/rappels.md",
  "etat/delegations.md",
  "etat/raccourcis.txt",
  "etat/a-valider.md",
  "etat/engagements.md",
  "etat/instagram-plan.md",
  "etat/codes-promo.md",
  "etat/candidatures.md",
  "etat/examen/pieges.md",
  "etat/examen/pieges-attendu.md",
] as const;

export const TAILLE_MAX = 200_000;
export const JOURS_GARDES = 30;

/** Le chemin du fichier dans le stockage, ou null si ce nom n'est pas permis. */
export function cheminSauvegarde(nom: string, jour?: string): string | null {
  const n = String(nom ?? "").trim().replace(/^\.?\//, "");
  if (!(FICHIERS_SAUVES as readonly string[]).includes(n)) return null;
  const plat = n.replace(/\//g, "__");
  return jour ? `alfred/historique/${jour}/${plat}` : `alfred/dernier/${plat}`;
}

/** Le nom d'origine à partir du chemin plat du stockage. */
export function nomDepuisChemin(fichier: string): string {
  return fichier.replace(/__/g, "/");
}

/** Les dossiers datés de plus de JOURS_GARDES jours, à effacer. */
export function joursAEffacer(jours: string[], aujourdhui: string): string[] {
  const limite = Date.parse(`${aujourdhui}T00:00:00Z`) - JOURS_GARDES * 86400000;
  return jours.filter((j) => /^\d{4}-\d{2}-\d{2}$/.test(j) && Date.parse(`${j}T00:00:00Z`) < limite);
}
