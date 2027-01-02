/**
 * « Envoyer mes stats » (espace créateur) : les écrans à capturer, et où va chaque image choisie.
 * Logique pure (test à côté) ; la fenêtre est dans components/envoi-stats.tsx.
 */

/** Six images au plus par envoi. */
export const MAX_CAPTURES = 6;

export type ReseauStats = "instagram" | "tiktok" | "autre";
export type EcranStats = "vues" | "interactions" | "followers" | "ensemble" | "public" | "libre";
export type CaseStats = { id: string; reseau: ReseauStats; ecran: EcranStats; nom: string };

const INSTAGRAM: CaseStats[] = [
  { id: "ig-vues", reseau: "instagram", ecran: "vues", nom: "Vues" },
  { id: "ig-interactions", reseau: "instagram", ecran: "interactions", nom: "Interactions" },
  { id: "ig-followers", reseau: "instagram", ecran: "followers", nom: "Followers" },
];
const TIKTOK: CaseStats[] = [
  { id: "tt-ensemble", reseau: "tiktok", ecran: "ensemble", nom: "Vue d'ensemble" },
  { id: "tt-public", reseau: "tiktok", ecran: "public", nom: "Followers" },
];

/** Les écrans demandés. TikTok connecté : ses chiffres arrivent tout seuls, rien à capturer. */
export function casesStats(tiktokConnecte: boolean): CaseStats[] {
  const base = tiktokConnecte ? INSTAGRAM : [...INSTAGRAM, ...TIKTOK];
  const libres = Array.from({ length: MAX_CAPTURES - base.length }, (_, i): CaseStats => ({ id: `autre-${i + 1}`, reseau: "autre", ecran: "libre", nom: "Autre réseau" }));
  return [...base, ...libres];
}

/**
 * Range les images choisies : la première dans la case touchée (elle remplace celle qui y était), les
 * suivantes dans les cases vides, celles du même réseau d'abord. `refusees` : plus de place.
 */
export function rangerCaptures<F>(cases: readonly CaseStats[], prises: ReadonlySet<string>, depart: string | null, fichiers: readonly F[]): { rangees: { id: string; fichier: F }[]; refusees: number } {
  const touchee = cases.find((c) => c.id === depart);
  const vides = cases.filter((c) => c.id !== depart && !prises.has(c.id));
  const suite = touchee ? [touchee, ...vides.filter((c) => c.reseau === touchee.reseau), ...vides.filter((c) => c.reseau !== touchee.reseau)] : vides;
  const rangees = fichiers.slice(0, suite.length).map((fichier, i) => ({ id: suite[i].id, fichier }));
  return { rangees, refusees: fichiers.length - rangees.length };
}

/** « @ana.b », « instagram.com/ana.b/ » ou « ana.b » : l'adresse de son profil. Champ vide ou illisible : l'accueil du réseau. */
export function adresseProfil(reseau: ReseauStats, compte: string | null | undefined): string | null {
  const nom = (compte ?? "").trim().replace(/^(https?:\/\/)?(www\.)?(instagram|tiktok)\.com\//i, "").replace(/^@/, "").replace(/[/?#].*$/, "");
  if (reseau === "autre") return null;
  if (!/^[\w.]{1,40}$/.test(nom)) return reseau === "instagram" ? "https://www.instagram.com/" : "https://www.tiktok.com/";
  return reseau === "instagram" ? `https://www.instagram.com/${nom}/` : `https://www.tiktok.com/@${nom}`;
}
