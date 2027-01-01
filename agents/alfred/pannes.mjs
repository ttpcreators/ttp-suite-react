// Les pannes d'Alfred, tant qu'elles durent (1er janvier 2027 : WhatsApp et la recherche de marques en
// panne depuis deux jours, dits une seule fois ou jamais). Chaque panne est notée dans etat/pannes.json ;
// Marc est prévenu quand elle arrive, puis une fois par jour à partir de 9 h, en un seul message, puis
// quand elle est réparée. Le programme s'en charge : Claude n'est pas réveillé.
//   { <clé>: { nom, geste, depuis, dit } }   depuis : ISO ; dit : le dernier jour où Marc l'a su (AAAA-MM-JJ)
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const HEURE_RAPPEL = 9;
const FICHIER = "etat/pannes.json";

const aParis = (d) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(d);

export function lirePannes(here) {
  try {
    const p = JSON.parse(readFileSync(join(here, FICHIER), "utf8"));
    return p && typeof p === "object" && !Array.isArray(p) ? p : {};
  } catch {
    return {};
  }
}

export function ecrirePannes(here, pannes) {
  const f = join(here, FICHIER);
  writeFileSync(`${f}.tmp`, JSON.stringify(pannes, null, 2));
  renameSync(`${f}.tmp`, f);
}

/** « depuis aujourd'hui 9 h », « depuis hier », « depuis 3 jours ». */
export function depuisQuand(depuis, maintenant = new Date()) {
  const jour = (d) => Date.parse(`${aParis(d).slice(0, 10)}T12:00:00Z`);
  const n = Math.round((jour(maintenant) - jour(new Date(depuis))) / 86_400_000);
  if (n <= 0) return "depuis aujourd'hui";
  return n === 1 ? "depuis hier" : `depuis ${n} jours`;
}

/**
 * Le tour de chaque heure. `etats` : { <clé>: { nom, geste, depuis? } } en panne, { <clé>: null } qui
 * marche ; une clé absente n'a pas pu être vérifiée, elle ne bouge pas. `dejaDites` : les clés que Marc
 * vient d'apprendre autrement. Renvoie { pannes, message } (message : null s'il n'y a rien à dire).
 */
export function tourDesPannes(pannes, etats, { maintenant = new Date(), dejaDites = [] } = {}) {
  const [aujourdhui, heure] = [aParis(maintenant).slice(0, 10), Number(aParis(maintenant).slice(11, 13))];
  const suite = { ...pannes };
  const reparees = [];
  for (const [cle, e] of Object.entries(etats)) {
    if (!e) {
      if (suite[cle] && !dejaDites.includes(cle)) reparees.push(suite[cle].nom);
      delete suite[cle];
    } else {
      suite[cle] = { nom: e.nom, geste: e.geste, depuis: suite[cle]?.depuis ?? e.depuis ?? maintenant.toISOString(), dit: dejaDites.includes(cle) ? aujourdhui : (suite[cle]?.dit ?? null) };
    }
  }
  // Une nouvelle panne se dit tout de suite en journée ; les autres, une fois par jour à partir de 9 h.
  const aDire = heure >= HEURE_RAPPEL && heure < 22 ? Object.entries(suite).filter(([, p]) => p.dit !== aujourdhui) : [];
  for (const [cle] of aDire) suite[cle] = { ...suite[cle], dit: aujourdhui };
  const lignes = [
    ...(aDire.length ? [`TECHNIQUE : ${aDire.length > 1 ? `${aDire.length} choses ne marchent pas.` : "une chose ne marche pas."}`] : []),
    ...aDire.map(([, p]) => `• **${p.nom}**, ${depuisQuand(p.depuis, maintenant)}. ${p.geste}`),
    ...(reparees.length ? [`Réparé : ${reparees.join(", ")}.`] : []),
  ];
  return { pannes: suite, message: lignes.length ? lignes.join("\n") : null };
}

