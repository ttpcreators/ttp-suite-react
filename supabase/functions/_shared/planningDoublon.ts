// ============================================================================
// _shared/planningDoublon.ts : avant d'ajouter un rendez-vous au Planning (et donc au
// Google Agenda de partnerships@), repérer celui qui existe déjà (doublon) ou celui qui
// tombe en même temps (chevauchement). Logique pure, testée (planningDoublon.test.ts).
// Utilisé par les outils creer_evenement et creer_meet du connecteur (ttp-mcp).
// ============================================================================

import { tacheEnDouble } from "./todoDoublon.ts";

export type PlanEvent = { id: string; date: string; time?: string | null; title?: string | null; who?: string | null; description?: string | null };
export type Candidat = { date: string; time?: string | null; title: string; who?: string | null; emails?: string[] };

// Mots qui ne disent rien du sujet d'un rendez-vous.
const VIDES = new Set([
  "call", "appel", "rendez", "vous", "rdv", "meet", "google", "visio", "reunion", "point", "avec", "pour", "dans", "chez",
  "entre", "suite", "sujet", "premier", "premiere", "rapide", "telephone", "teams", "zoom", "collab", "collaboration",
  "marc", "gianni", "agence", "creators", "talent", "partnerships", "tache",
]);

// Le genre d'un rendez-vous : une publication et un appel pour la même marque, le même jour, sont
// deux choses (relevé du 26 décembre 2026 : 31 refus en 14 jours, 23 recréés avec « forcer »).
const GENRES: Record<string, string> = {
  call: "appel", appel: "appel", visio: "appel", meet: "appel", rdv: "appel", reunion: "appel", telephone: "appel", zoom: "appel", teams: "appel",
  tournage: "tournage", shoot: "tournage", shooting: "tournage",
  publication: "publication", publier: "publication", post: "publication", reel: "publication", story: "publication", stories: "publication",
  deadline: "deadline", echeance: "deadline", rendu: "deadline", livraison: "deadline",
};
const TACHE = /^\s*t[âa]che\s*:\s*/i;

const sansAccent = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Mots qui portent le sujet (marque, personne, projet). */
export function motsCles(s: string | null | undefined): Set<string> {
  return new Set(sansAccent(String(s ?? "")).split(/[^a-z0-9]+/).filter((m) => m.length >= 3 && !VIDES.has(m)));
}

const minutes = (t: string | null | undefined) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t ?? ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Le genre d'un titre (« appel », « tournage »…), ou null. */
export const genreDe = (titre: string | null | undefined): string | null =>
  sansAccent(String(titre ?? "")).split(/[^a-z0-9]+/).map((m) => GENRES[m]).find(Boolean) ?? null;

/**
 * Doublon : même jour, heure proche (une heure d'écart au plus, ou l'un des deux sans heure) ET
 * quelque chose en commun (un mot du sujet, le créateur, ou l'adresse d'un invité dans
 * l'évènement). Sans heure d'un côté, le créateur seul ne suffit pas (sa publication du jour n'est
 * pas son appel). Un rappel « Tâche : … » ne se compare qu'aux autres rappels, avec la règle de la
 * to-do (todoDoublon.ts). Chevauchement : même jour, moins d'une heure d'écart, rien en commun.
 */
export function doublonPlanning(existants: PlanEvent[], c: Candidat): { doublon: PlanEvent | null; chevauche: PlanEvent | null } {
  const duJour = existants.filter((e) => e.date === c.date);
  if (TACHE.test(c.title)) {
    const rappels = duJour.filter((e) => TACHE.test(String(e.title ?? "")));
    const sujet = (t: string) => t.replace(TACHE, "");
    // Le créateur du rappel n'est pas toujours rempli : comparé seulement si les deux l'ont.
    const double = tacheEnDouble(sujet(c.title), c.who ? [c.who] : [], rappels.map((e) => ({ id: e.id, text: sujet(String(e.title)), creator: c.who && e.who ? e.who : c.who ?? null })));
    return { doublon: double ? rappels.find((e) => e.id === double.id) ?? null : null, chevauche: null };
  }
  const motsC = motsCles(c.title);
  const tc = minutes(c.time);
  const gc = genreDe(c.title);
  const mails = (c.emails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean);
  let chevauche: PlanEvent | null = null;
  for (const e of duJour) {
    if (TACHE.test(String(e.title ?? ""))) continue;
    const te = minutes(e.time);
    const sansHeure = tc == null || te == null;
    if (!sansHeure && Math.abs(tc - te) > 60) continue;
    const ge = genreDe(e.title);
    const memeQui = !!c.who && !!e.who && sansAccent(c.who) === sansAccent(e.who);
    const motsE = motsCles(`${e.title ?? ""} ${e.who ?? ""}`);
    // Sans heure, le prénom du créateur commun aux deux ne prouve rien.
    const prenoms = sansHeure ? motsCles(`${c.who ?? ""} ${e.who ?? ""}`) : new Set<string>();
    const commun = !(gc && ge && gc !== ge) && ([...motsC].some((m) => motsE.has(m) && !prenoms.has(m))
      || (memeQui && !sansHeure)
      || mails.some((m) => `${e.title ?? ""} ${e.description ?? ""}`.toLowerCase().includes(m)));
    if (commun) return { doublon: e, chevauche: null };
    if (!sansHeure && !chevauche) chevauche = e;
  }
  return { doublon: null, chevauche };
}
