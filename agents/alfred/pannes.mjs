// Les pannes d'Alfred, tant qu'elles durent (1er janvier 2027 : WhatsApp et la recherche de marques en
// panne depuis deux jours, dits une seule fois ou jamais). Chaque panne est notée dans etat/pannes.json ;
// Marc est prévenu quand elle arrive, puis une fois par jour à partir de 9 h, en un seul message, puis
// quand elle est réparée. Le programme s'en charge : Claude n'est pas réveillé.
//   { <clé>: { nom, geste, depuis, dit } }   depuis : ISO ; dit : le dernier jour où Marc l'a su (AAAA-MM-JJ)
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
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
    ...(reparees.length ? [`**Réparé** : ${reparees.join(", ")}.`] : []),
  ];
  return { pannes: suite, message: lignes.length ? lignes.join("\n") : null };
}


// ── La sauvegarde de sa mémoire (sauvegarde.mjs, chaque heure ; 1er janvier 2027) ──
const SAUVEGARDE_VIEILLE_MS = 26 * 3_600_000;
/** En panne quand la dernière réussie a plus de 26 heures ; undefined tant qu'aucune n'a été tentée. */
export function etatSauvegarde(here, maintenant = Date.now()) {
  try {
    const s = JSON.parse(readFileSync(join(here, "etat/sauvegarde.json"), "utf8"));
    const depuis = Number(s.le ?? s.erreur_depuis);
    if (!(depuis > 0)) return undefined;
    return maintenant - depuis < SAUVEGARDE_VIEILLE_MS ? null : { nom: "La sauvegarde de ma mémoire", depuis: new Date(depuis).toISOString(), geste: "Je réessaie chaque heure ; si ça dure, dis-le à Claude, dans la session Alfred." };
  } catch {
    return undefined;
  }
}

// ── L'écoute qui redémarre en boucle (30 décembre 2026 : vue par Alfred, sans raison notée) ──
// Chaque arrêt laisse sa raison dans etat/ecoute-arret.txt ; chaque départ la range avec l'heure dans
// etat/ecoute-departs.json. Une mise à jour est un arrêt voulu : elle ne compte pas.
const ARRET = "etat/ecoute-arret.txt";
const DEPARTS = "etat/ecoute-departs.json";
export const MISE_A_JOUR = "mise à jour";
const DEPARTS_H = 3;
const DEPARTS_MAX = 3;

/** La raison, gardée pour le prochain départ. La première écrite gagne : la mise à jour passe avant le signal qu'elle envoie. */
export function noterArret(here, raison) {
  try {
    writeFileSync(join(here, ARRET), raison, { flag: "wx" });
  } catch {
    // déjà notée, ou disque plein : jamais une raison de bloquer
  }
}
export function lireDeparts(here) {
  try {
    const l = JSON.parse(readFileSync(join(here, DEPARTS), "utf8"));
    return Array.isArray(l) ? l.filter((d) => d && !Number.isNaN(Date.parse(d.at))) : [];
  } catch {
    return [];
  }
}
/** Un départ de plus (50 gardés). Renvoie pourquoi l'écoute précédente s'était arrêtée. */
export function noterDepart(here, maintenant = new Date()) {
  let raison = "inconnue, arrêt brutal";
  try {
    raison = readFileSync(join(here, ARRET), "utf8").trim() || raison;
    rmSync(join(here, ARRET), { force: true });
  } catch {
    // pas de raison : coupure de courant, arrêt forcé
  }
  try {
    writeFileSync(join(here, DEPARTS), JSON.stringify([...lireDeparts(here), { at: maintenant.toISOString(), raison }].slice(-50)));
  } catch {
    // sans la liste, l'écoute marche quand même
  }
  return raison;
}
/** L'état pour tourDesPannes : en panne à partir de 3 départs non voulus en 3 heures, sinon null. */
export function etatEcoute(departs, maintenant = new Date()) {
  const d = departs.filter((x) => x.raison !== MISE_A_JOUR && maintenant - Date.parse(x.at) <= DEPARTS_H * 3_600_000);
  if (d.length < DEPARTS_MAX) return null;
  return { nom: "Mon écoute Telegram", depuis: d[0].at, geste: `Elle redémarre en boucle : ${d.length} fois en ${DEPARTS_H} heures, dernière raison : ${d.at(-1).raison}. Dis-le à Claude, dans la session Alfred.` };
}
