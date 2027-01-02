// Le bon moment (demande de Marc, 1er janvier 2027 : « laisse-moi le temps », « pas du spam tous les
// jours », « que tu choisisses les bons moments »). Ce qui peut attendre lui arrive quand il a son
// téléphone en main, jamais pendant un rendez-vous ni au milieu d'une réponse ; sans nouvelles de lui,
// en fin de journée. L'écoute note sa dernière activité dans etat/marc-vu.json, et l'heure du dernier
// point (matin, soir) dans etat/dernier-point : après plusieurs heures sans lui, retour.mjs le remet
// dans le bain. Logique pure, testée par tests/candidatures.test.ts et tests/retour.test.ts.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { parisMaintenant, pasFini } from "./alarmes.mjs";

const MINUTE = 60_000;
const fichier = (here) => join(here, "etat/marc-vu.json");

/** Sa dernière activité (message, vocal ou bouton), en ms ; 0 : jamais vue. */
export function marcVu(here) {
  try {
    return Number(JSON.parse(readFileSync(fichier(here), "utf8")).dernier) || 0;
  } catch {
    return 0; // absent ou illisible : on attend la fin de journée
  }
}

/** Il vient d'écrire ou de toucher un bouton. `le` : l'heure du message, pas celle de la lecture. */
export function noterMarcVu(here, le = Date.now()) {
  const t = Math.min(Number(le) || 0, Date.now());
  if (t > marcVu(here)) writeFileSync(fichier(here), JSON.stringify({ dernier: t }));
}

const minutes = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
/** Un rendez-vous dans le quart d'heure, commencé depuis moins d'une heure, ou pas encore fini d'après l'agenda. */
export const enRendezVous = (rdvs, heure) => (Array.isArray(rdvs) ? rdvs : []).some((r) => {
  const dans = /^\d{2}:\d{2}$/.test(r?.heure ?? "") ? minutes(r.heure) - minutes(heure) : NaN;
  return dans <= 15 && (dans > -60 || pasFini(r, heure));
});

/**
 * Est-ce le moment de lui remettre quelque chose qui peut attendre ? Du lundi au vendredi, de 10 h à
 * 19 h 30 : 3 à 20 minutes après son dernier geste (la conversation est retombée, il est encore là) ;
 * sinon à partir de 17 h 30. Jamais pendant qu'Alfred lui répond, ni pendant un rendez-vous.
 */
export function bonMoment({ jour, heure }, { vu = 0, maintenant = Date.now(), rdvs = [], occupe = false } = {}, { de = "10:00", auPlusTard = "17:30", a = "19:30" } = {}) {
  if ([0, 6].includes(new Date(`${jour}T12:00:00Z`).getUTCDay()) || heure < de || heure >= a || occupe || enRendezVous(rdvs, heure)) return false;
  const depuis = maintenant - vu;
  if (depuis < 3 * MINUTE) return false;
  return depuis <= 20 * MINUTE || heure >= auPlusTard;
}

/** Le point du matin ou du soir vient de partir : ce qu'il dit, le retour ne le redit pas. */
export const noterPoint = (here, le = Date.now()) => writeFileSync(join(here, "etat/dernier-point"), String(le));
export function dernierPoint(here) {
  try {
    return Number(readFileSync(join(here, "etat/dernier-point"), "utf8")) || 0;
  } catch {
    return 0;
  }
}

/** Une absence : cinq heures de journée (8 h à 22 h) sans un mot ni un bouton. La nuit ne compte pas. */
export const ABSENCE_H = 5;
const PAS = 10 * MINUTE;
const deJour = (t) => {
  const { heure } = parisMaintenant(new Date(t));
  return heure >= "08:00" && heure < "22:00";
};

/**
 * Marc revient à `maintenant` : depuis quand n'était il plus là (ms) ? 0 : pas une absence, jamais vu, la
 * nuit, ou un point reçu entre temps qui l'a déjà mis au courant.
 */
export function retourDAbsence({ vu, point = 0, maintenant = Date.now() }) {
  if (!vu || !deJour(maintenant)) return 0;
  const depuis = Math.max(vu, point);
  let pas = 0;
  for (let t = depuis; t < maintenant; t += PAS) if (deJour(t) && ++pas * PAS >= ABSENCE_H * 60 * MINUTE) return depuis;
  return 0;
}
