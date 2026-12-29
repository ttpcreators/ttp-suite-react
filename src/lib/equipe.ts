/*
 * Piloter l'agence depuis le téléphone (Marc, 29/12/2026) : « piloter avec Gianni, nos agents,
 * Alfred, et manager beaucoup de créateurs ». Deux règles, sans React ni Supabase :
 *   • l'équipe : ce que chacun a en cours, le retard d'abord (bloc « Équipe » de l'accueil) ;
 *   • le roster : un créateur qui a besoin de l'agence passe devant, avec la raison écrite.
 */
import type { Alert } from "./creatorTracking";
import { norm } from "./creatorTracking";
import { fmtDay } from "./dates";
import type { AvecResponsable, Personne } from "./todoResponsable";

const s = (n: number) => (n > 1 ? "s" : "");

export type LigneEquipe = { id: string; nom: string; freelance: boolean; enCours: number; retard: number; texte: string };

type Tache = AvecResponsable & { done?: boolean | null; due?: string | null };

/** Chaque personne de l'équipe, sauf moi : l'agence d'abord, puis les freelances qui ont une tâche. */
export function lignesEquipe(taches: readonly Tache[], personnes: readonly Personne[], moi: string | null, today: string): LigneEquipe[] {
  return personnes
    .filter((p) => p.user_id !== moi)
    .map((p) => {
      const siennes = taches.filter((t) => !t.done && t.assignee === p.user_id);
      const retard = siennes.filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.due ?? "") && t.due! < today).length;
      return { id: p.user_id, nom: p.nom, freelance: p.genre === "freelance", enCours: siennes.length, retard, texte: siennes.length ? `${siennes.length} tâche${s(siennes.length)} en cours` : "Rien en cours" };
    })
    .filter((l) => !l.freelance || l.enCours > 0)
    .sort((a, b) => Number(a.freelance) - Number(b.freelance) || b.retard - a.retard || b.enCours - a.enCours || a.nom.localeCompare(b.nom, "fr"));
}

/** Alfred : ce qu'il attend de toi, sinon son dernier passage, sinon qu'il ne répond plus. */
export function texteAlfred(a: { enLigne: boolean; jamais: boolean; passage: string | null; passageLe: string | null }): string {
  if (a.jamais) return "Pas encore relié à l'app";
  if (!a.enLigne) return "Hors ligne : l'iMac est peut-être éteint";
  return a.passage && a.passageLe ? `${a.passage.charAt(0).toUpperCase()}${a.passage.slice(1)} à ${a.passageLe}` : "En ligne";
}

export type GroupeRoster = "suivre" | "bien" | "inactif";
export type EtatRoster = { groupe: GroupeRoster; texte: string; /** Combien d'autres raisons, à droite de la ligne. */ plus: number; alerte: boolean; rang: number };

/** La même alerte, dite plus court : une ligne de téléphone. */
const courte = (a: Alert) => a.label.replace("Reversement en attente depuis", "À reverser depuis").replace("Mentions « Publicité » à vérifier", "Mentions à vérifier");

/**
 * Où ranger un créateur et quoi écrire sous son nom : la première raison de s'en occuper, sinon ce
 * qui est en cours. `attend` : il attend une réponse à une nouvelle qu'il a donnée.
 */
export function etatRoster(x: {
  inactif: boolean;
  attend: boolean;
  alertes: readonly Alert[];
  /** null : collabs pas encore lues, on n'écrit rien plutôt qu'un faux « aucune ». */
  enCours: number | null;
  prochainPoint: string | null;
}): EtatRoster {
  if (x.inactif) return { groupe: "inactif", texte: "Inactif", plus: 0, alerte: false, rang: 9 };
  const grave = x.alertes.find((a) => a.level === "danger");
  const premiere = grave ?? x.alertes[0];
  if (x.attend) return { groupe: "suivre", texte: "Attend ta réponse", plus: x.alertes.length, alerte: true, rang: 0 };
  if (premiere) return { groupe: "suivre", texte: courte(premiere), plus: x.alertes.length - 1, alerte: true, rang: grave ? 1 : 2 };
  const encours = x.enCours == null ? "" : x.enCours ? `${x.enCours} collab${s(x.enCours)}${x.prochainPoint ? "" : " en cours"}` : "Pas de collab en cours";
  return { groupe: "bien", texte: [encours, x.prochainPoint ? `point le ${fmtDay(x.prochainPoint)}` : ""].filter(Boolean).join(" · "), plus: 0, alerte: false, rang: 5 };
}

export const TITRE_GROUPE: Record<GroupeRoster, string> = { suivre: "À suivre", bien: "Rien à signaler", inactif: "Inactifs" };

/** Les créateurs rangés par groupe ; dans « À suivre », le plus pressé d'abord, sinon l'ordre du roster. */
export function rangerRoster<T extends { name: string }>(liste: readonly T[], etats: ReadonlyMap<string, EtatRoster>): { groupe: GroupeRoster; lignes: T[] }[] {
  const de = (c: T) => etats.get(norm(c.name));
  return (["suivre", "bien", "inactif"] as const)
    .map((groupe) => ({ groupe, lignes: liste.filter((c) => (de(c)?.groupe ?? "bien") === groupe).sort((a, b) => (de(a)?.rang ?? 5) - (de(b)?.rang ?? 5)) }))
    .filter((g) => g.lignes.length > 0);
}
