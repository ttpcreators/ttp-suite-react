// ============================================================================
// _shared/nomRoster.ts : un nom de créateur écrit à la main → le nom du roster (logique PURE,
// testée par nomRoster.test.ts). Lot 1 de docs/DONNEES-ET-ALFRED.md (6 déc. 2026).
// ----------------------------------------------------------------------------
// Pourquoi : la collab « Drouault × À » avait pour créateur un texte provisoire
// (« À choisir… »). Une collab, un brief ou un gifting dont le créateur n'est pas un nom
// du roster est invisible pour le créateur, et ses chiffres ne se rattachent à personne.
// Servi par l'app (« Créer la collab » d'un devis), le connecteur (creer_element,
// modifier_element, avancer_collab) et le contrôle quotidien.
// ============================================================================

import { foldName } from "./exclusivites.ts";

/** Mots d'un nom plié, sans les très courts (« à », « de ») qui ne désignent personne. */
const mots = (s: string) => foldName(s).split(" ").filter((m) => m.length >= 2);

/**
 * Un nom qui attend d'être choisi : « À choisir (sélection de Marc) », « à définir », « TBD »,
 * « ? », « - », « inconnu », « à confirmer ». Vide ne compte pas (c'est « pas de créateur »).
 */
export function nomProvisoire(nom: string | null | undefined): boolean {
  const brut = String(nom ?? "").trim();
  if (!brut) return false;
  if (/^[\s?—–\-_.…]+$/.test(brut)) return true;
  const k = foldName(brut);
  return /^(a|au) (choisir|definir|confirmer|trouver|determiner)\b/.test(k) || /^(tbd|tbc|n ?a|inconnu|personne|aucun|createur|createurs|x+)$/.test(k);
}

export type NomRoster = { nom: string } | { erreur: string };

/**
 * Le nom du roster qui correspond à `saisi` : même nom sans casse ni accents, sinon le seul
 * créateur dont le nom contient tous les mots tapés (« lena » → « Léna Exemple »). Sinon
 * une erreur qui dit pourquoi (provisoire, inconnu, plusieurs). Vide : null (pas de créateur).
 */
export function nomDuRoster(saisi: string | null | undefined, roster: string[]): NomRoster | null {
  const brut = String(saisi ?? "").trim();
  if (!brut) return null;
  if (nomProvisoire(brut)) return { erreur: `« ${brut} » n'est pas un créateur : laisse le créateur vide tant qu'il n'est pas choisi.` };
  const k = foldName(brut);
  const exacts = [...new Set(roster.filter((n) => foldName(n) === k))];
  if (exacts.length === 1) return { nom: exacts[0] };
  if (exacts.length > 1) return { erreur: `Plusieurs créateurs s'écrivent « ${brut} » : ${exacts.join(", ")}.` };
  const tapes = mots(brut);
  if (!tapes.length) return { erreur: `Aucun créateur du roster ne correspond à « ${brut} ».` };
  const proches = [...new Set(roster.filter((n) => { const m = mots(n); return tapes.every((t) => m.includes(t)); }))];
  if (proches.length === 1) return { nom: proches[0] };
  if (proches.length > 1) return { erreur: `Plusieurs créateurs correspondent à « ${brut} » : ${proches.join(", ")}. Précise le nom.` };
  return { erreur: `Aucun créateur du roster ne correspond à « ${brut} ».` };
}

/**
 * `pense` désigne-t-il le créateur `fiche` d'une collab ? Même nom, ou tous les mots de
 * `pense` (deux lettres au moins) dans le nom de la fiche (« Léna » pour « Léna Exemple »).
 * Jamais pour une fiche au nom provisoire ou vide, ni pour un « à » isolé.
 */
export function designeCreateur(pense: string, fiche: string | null | undefined): boolean {
  const f = String(fiche ?? "");
  if (!f.trim() || nomProvisoire(f)) return false;
  if (foldName(pense) === foldName(f)) return true;
  const tapes = mots(pense);
  const m = mots(f);
  return tapes.length > 0 && tapes.every((t) => m.includes(t));
}
