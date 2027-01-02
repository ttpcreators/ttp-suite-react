// ============================================================================
// _shared/sauvegardeAgent.ts : la mémoire d'Alfred hors de son Mac (demandes de Marc, 1er décembre 2026
// et 1er janvier 2027 : « même s'il y a un plantage, si je casse mon ordi, je veux quand même un backup
// derrière »). Logique PURE, testée par sauvegardeAgent.test.ts.
// ----------------------------------------------------------------------------
// Le programme d'Alfred (agents/alfred/sauvegarde.mjs) envoie TOUTE sa mémoire, compressée en un seul
// paquet, dès qu'elle change. Avant, le modèle recopiait treize fichiers chaque soir : cher, et le
// reste (fiches WhatsApp, marques, conversation…) n'existait que sur l'iMac.
// Dans le stockage privé `backups`, dossier alfred/memoire :
//   derniere.json.gz        la dernière mémoire, celle qui revient sur un nouveau Mac
//   jours/<jour>.json.gz    une par jour : 30 jours, puis la première de chaque mois pendant un an
//   archives/<nom>.gz       les vieilles conversations, un fichier par mois
//   etat.json               quand, depuis quel Mac, combien de fichiers
// La version lisible sur un téléphone est un fichier Telegram, remis à jour chaque jour par le Mac : la
// mémoire contient les échanges de Marc avec Alfred, elle ne va pas dans le Google Drive de l'agence.
// Aucun secret n'y entre : config.env n'est jamais envoyé, et le Mac masque ce qui y ressemble.
// ============================================================================

export const BUCKET = "backups";
const RACINE = "alfred/memoire";
export const CHEMIN_DERNIERE = `${RACINE}/derniere.json.gz`;
export const CHEMIN_ETAT = `${RACINE}/etat.json`;
export const DOSSIER_JOURS = `${RACINE}/jours`;
export const DOSSIER_ARCHIVES = `${RACINE}/archives`;
export const cheminJour = (jour: string) => `${DOSSIER_JOURS}/${jour}.json.gz`;
export const cheminArchive = (nom: string) => `${DOSSIER_ARCHIVES}/${nom}.gz`;

export const JOURS_GARDES = 30;
const JOURS_MENSUELLES = 366;
/** Le paquet compressé, et la mémoire une fois ouverte. */
export const PAQUET_MAX = 12 * 1024 * 1024;
export const MEMOIRE_MAX = 40 * 1024 * 1024;
const FICHIERS_MAX = 8000;

export type FichierMemoire = { nom: string; modifie: number; contenu: string };
export type Memoire = { v: 1; le: string; machine: string; mac: string; reglages: string[]; fichiers: FichierMemoire[] };
/** `reglages` : les noms des réglages de config.env sur ce Mac là, jamais leurs valeurs. */
export type EtatSauvegarde = { le: string; machine: string; mac: string; fichiers: number; octets: number; reglages?: string[] };

/** Ses fiches : sans le suivi de ses appels (un petit fichier par appel), qui noierait le compte. */
export const fiches = <T extends { nom: string }>(l: readonly T[]): T[] => l.filter((f) => !f.nom.startsWith("etat/duo/"));

const MACHINE = /^[a-f0-9-]{8,40}$/;
export const machineSure = (m: unknown): m is string => typeof m === "string" && MACHINE.test(m);
export const jourSur = (j: unknown): j is string => typeof j === "string" && /^\d{4}-\d{2}-\d{2}$/.test(j);
/** « conversation-2027-01.md » : rien d'autre n'entre dans les archives. */
export const archiveSure = (n: unknown): n is string => typeof n === "string" && /^(conversation|suivi)-\d{4}-\d{2}\.md$/.test(n);

/** Un fichier de sa mémoire : REDACTION.md, ou dans etat/, en texte ; jamais un chemin qui remonte ni config.env. */
export function nomSur(nom: unknown): nom is string {
  if (typeof nom !== "string" || nom.length > 200) return false;
  if (nom === "REDACTION.md" || /^etat\/derni(er|ere)-[a-z-]{3,40}$/.test(nom)) return true;
  return /^etat\/[^/\\]+(\/[^/\\]+){0,2}\.(md|txt|json|log)$/u.test(nom) && !/(^|\/)\.|\p{Cc}/u.test(nom);
}

/** Le paquet ouvert et contrôlé, ou la raison de son refus. */
export function lireMemoire(texte: string): { memoire: Memoire } | { erreur: string } {
  let m: Partial<Memoire>;
  try {
    m = JSON.parse(texte) as Partial<Memoire>;
  } catch {
    return { erreur: "paquet illisible" };
  }
  if (!m || m.v !== 1 || !machineSure(m.machine) || Number.isNaN(Date.parse(String(m.le)))) return { erreur: "paquet sans date ou sans machine" };
  const fichiers = Array.isArray(m.fichiers) ? m.fichiers : [];
  if (!fichiers.length || fichiers.length > FICHIERS_MAX) return { erreur: "paquet vide ou trop grand" };
  const vus = new Set<string>();
  for (const f of fichiers) {
    if (!f || !nomSur(f.nom) || vus.has(f.nom)) return { erreur: `fichier refusé : ${String(f?.nom).slice(0, 80)}` };
    if (typeof f.contenu !== "string" || !(Number(f.modifie) > 0)) return { erreur: `fichier abîmé : ${f.nom}` };
    vus.add(f.nom);
  }
  return {
    memoire: {
      v: 1, le: String(m.le), machine: m.machine, mac: String(m.mac ?? "").slice(0, 60) || "un Mac",
      reglages: (Array.isArray(m.reglages) ? m.reglages : []).filter((r): r is string => /^[A-Z][A-Z0-9_]{2,60}$/.test(String(r))).slice(0, 60),
      fichiers,
    },
  };
}

/**
 * Un autre Mac a pris le relais depuis la dernière sauvegarde de celui ci : il doit d'abord reprendre la
 * mémoire de l'autre (`vu` : la dernière sauvegarde qu'il connaît), sinon il effacerait ce qui s'est passé.
 */
export function autreMac(etat: EtatSauvegarde | null, machine: string, vu: unknown): boolean {
  if (!etat || etat.machine === machine) return false;
  const connu = Date.parse(String(vu ?? ""));
  return Number.isNaN(connu) || Date.parse(etat.le) > connu;
}

/** Un dossier effacé par accident ne remplace pas une vraie mémoire : le Mac reprend d'abord ce qui manque. */
export const memoireMaigre = (etat: EtatSauvegarde | null, fichiers: number): boolean => !!etat && etat.fichiers >= 8 && fichiers < etat.fichiers / 2;

/** Les archives d'il y a plus d'un an. */
export const archivesAEffacer = (noms: readonly string[], aujourdhui: string): string[] =>
  noms.filter((n) => archiveSure(n.replace(/\.gz$/, "")) && (/-(\d{4}-\d{2})\.md/.exec(n)?.[1] ?? "9999") < `${Number(aujourdhui.slice(0, 4)) - 1}${aujourdhui.slice(4, 7)}`);

/** Les copies datées à effacer : on garde 30 jours, puis la première de chaque mois pendant un an. */
export function joursAEffacer(jours: readonly string[], aujourdhui: string): string[] {
  const dates = jours.filter(jourSur).sort();
  const premieres = new Set<string>();
  const mois = new Set<string>();
  for (const j of dates) {
    if (mois.has(j.slice(0, 7))) continue;
    mois.add(j.slice(0, 7));
    premieres.add(j);
  }
  return vieuxJours(dates, aujourdhui).filter((j) => !premieres.has(j) || age(j, aujourdhui) > JOURS_MENSUELLES);
}
const age = (j: string, aujourdhui: string) => Math.round((Date.parse(`${aujourdhui}T00:00:00Z`) - Date.parse(`${j}T00:00:00Z`)) / 86_400_000);
/** Les jours de plus de 30 jours. */
export const vieuxJours = (jours: readonly string[], aujourdhui: string): string[] => jours.filter((j) => jourSur(j) && age(j, aujourdhui) > JOURS_GARDES);
