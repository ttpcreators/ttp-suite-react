// Les alarmes d'Alfred (demande de Marc, 23 décembre 2026 : une marque est restée seule en visio, la
// fiche était partie une heure avant et rien n'avait sonné au moment d'y aller).
// L'écoute (telegram.mjs ecoute) regarde chaque minute, sans lancer Claude :
//   1. un rendez-vous commence dans 10 minutes ou moins : Telegram sonne, avec le lien de la visio ;
//   2. il a commencé depuis une minute et Marc n'a pas touché « J'y suis » : ça sonne une 2e fois.
// Les rendez-vous viennent de l'app (alfred-pont, action « rdv », toutes les 5 minutes), et de
// etat/rdv-du-jour.txt quand l'app ne répond pas ou ne connaît pas ce rendez-vous. Ce qui a sonné est
// gardé dans etat/alarmes.json. Logique pure ici, testée par tests/alarmes.test.ts.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const AVANT_MIN = 10;
/** Le 2e rappel : entre 1 et 6 minutes après l'heure, plus après (l'écoute revient d'une coupure). */
export const RETARD_MIN = [1, 6];

const plat = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const minutes = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

/** Le jour et l'heure de Paris : { jour: « 2026-12-29 », heure: « 14:20 » }. */
export function parisMaintenant(now = new Date()) {
  const [jour, heure] = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(now).split(" ");
  return { jour, heure };
}

/** Les lignes d'aujourd'hui de etat/rdv-du-jour.txt (« AAAA-MM-JJ HH:MM · titre »). */
export function rdvDuFichier(texte, jour) {
  return String(texte ?? "").split("\n").flatMap((l) => {
    const m = /^(\d{4}-\d{2}-\d{2}) (\d{1,2}):(\d{2})\s*[·:-]?\s*(.+)$/.exec(l.trim());
    return m && m[1] === jour ? [{ heure: `${m[2].padStart(2, "0")}:${m[3]}`, titre: m[4].trim() }] : [];
  });
}

/**
 * Une seule liste : l'agenda de l'app d'abord (il connaît les changements d'heure), puis ce que le
 * fichier a en plus. Même heure ou même titre : le même rendez-vous (décalé, l'app a raison).
 */
export function fusionRdv(app, fichier) {
  const out = [...(app ?? [])];
  for (const r of fichier ?? []) if (!out.some((x) => x.heure === r.heure || plat(x.titre) === plat(r.titre))) out.push(r);
  return out;
}

export const cleRdv = (jour, r) => `${jour} ${r.heure}`;

/** Ce qui doit sonner maintenant : [{ cle, etape: "avant" | "retard", dans, rdv: [...] }]. */
export function alarmesDues(rdvs, faits, { jour, heure }) {
  const parCle = new Map();
  for (const r of rdvs) parCle.set(cleRdv(jour, r), [...(parCle.get(cleRdv(jour, r)) ?? []), r]);
  const out = [];
  for (const [cle, rdv] of parCle) {
    const dans = minutes(rdv[0].heure) - minutes(heure);
    const f = faits[cle] ?? {};
    if (f.la) continue;
    if (dans <= AVANT_MIN && dans > -RETARD_MIN[0] && !f.avant) out.push({ cle, etape: "avant", dans, rdv });
    else if (-dans >= RETARD_MIN[0] && -dans <= RETARD_MIN[1] && !f.retard) out.push({ cle, etape: "retard", dans, rdv });
  }
  return out;
}

/** Le message : le titre d'abord, le lien en bouton, « J'y suis » qui arrête la 2e sonnerie. */
export function messageAlarme(a) {
  const titres = a.rdv.map((r) => r.titre).join(" et ");
  const heure = a.rdv[0].heure;
  const quand = a.etape === "retard" ? `C'est commencé (${heure})` : a.dans > 0 ? `Dans ${a.dans} min (${heure})` : `C'est maintenant (${heure})`;
  const liens = a.rdv.filter((r) => /^https:\/\//.test(r.lien ?? "")).slice(0, 2);
  return {
    text: `⏰ ${quand} : ${titres}${a.etape === "retard" ? "\nOn t'attend peut-être." : ""}`,
    md: false,
    boutons: [
      ...liens.map((r) => [{ text: "Ouvrir la visio", url: r.lien }]),
      [{ text: "J'y suis", callback_data: `rdv-la:${a.cle}` }, { text: "En retard", callback_data: `rdv-tard:${a.cle}` }],
    ],
  };
}

/** Un bouton d'alarme touché : { cle, tard }, sinon null. « En retard » arrête aussi la 2e sonnerie. */
export function boutonAlarme(data) {
  const m = /^rdv-(la|tard):(\d{4}-\d{2}-\d{2} \d{2}:\d{2})$/.exec(String(data ?? ""));
  return m ? { cle: m[2], tard: m[1] === "tard" } : null;
}

/** Ce qu'Alfred reçoit quand Marc touche « En retard » : il prépare, rien ne part sans validation. */
export const demandeRetard = (cle) => `(rendez-vous) Je suis en retard à mon rendez-vous de ${cle.slice(11)}. Prépare tout de suite le mot pour les prévenir (10 minutes de retard), à valider d'un toucher.`;

const fichierFaits = (here) => join(here, "etat/alarmes.json");
export function lireFaits(here) {
  try {
    const d = JSON.parse(readFileSync(fichierFaits(here), "utf8"));
    return d && typeof d === "object" && !Array.isArray(d) ? d : {};
  } catch {
    return {}; // absent ou illisible : rien n'a encore sonné
  }
}
/** Note une étape, et oublie les jours d'avant. */
export function noterFait(here, cle, etape) {
  const faits = lireFaits(here);
  const jour = cle.slice(0, 10);
  const garde = Object.fromEntries(Object.entries(faits).filter(([k]) => k.slice(0, 10) >= jour));
  garde[cle] = { ...garde[cle], [etape]: Date.now() };
  writeFileSync(fichierFaits(here), JSON.stringify(garde));
}

/**
 * Un tour d'alarme (chaque minute). `lireApp` : les rendez-vous de l'app ({ jour, rdv }) ou null ;
 * `envoyer` : envoie un message qui sonne. L'étape est notée AVANT l'envoi, et reprise s'il rate :
 * jamais deux fois la même alarme. Renvoie les alarmes parties.
 */
export function creerAlarmes({ here, lireApp, envoyer, toutesLesMs = 5 * 60_000 }) {
  let app = null;
  let luLe = 0;
  let enCours = false;
  return async (now = new Date()) => {
    if (enCours) return [];
    enCours = true;
    try {
      const ici = parisMaintenant(now);
      if (app && app.jour !== ici.jour) app = null;
      if (now.getTime() - luLe >= toutesLesMs) {
        luLe = now.getTime();
        const r = await lireApp().catch(() => null);
        // L'app ne répond pas : la dernière liste du jour sert encore.
        if (r && r.jour === ici.jour && Array.isArray(r.rdv)) app = r;
      }
      const f = join(here, "etat/rdv-du-jour.txt");
      const rdvs = fusionRdv(app?.rdv, existsSync(f) ? rdvDuFichier(readFileSync(f, "utf8"), ici.jour) : []);
      const parties = [];
      for (const a of alarmesDues(rdvs, lireFaits(here), ici)) {
        noterFait(here, a.cle, a.etape);
        try {
          await envoyer(messageAlarme(a));
          parties.push(a);
        } catch (e) {
          const faits = lireFaits(here);
          delete faits[a.cle]?.[a.etape];
          writeFileSync(fichierFaits(here), JSON.stringify(faits));
          console.error(`${new Date().toISOString()} alarme ${a.cle} : ${e.message}`);
        }
      }
      return parties;
    } finally {
      enCours = false;
    }
  };
}
