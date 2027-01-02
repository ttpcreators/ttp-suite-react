// Les alarmes d'Alfred (demande de Marc, 23 décembre 2026 : une marque est restée seule en visio, la
// fiche était partie une heure avant et rien n'avait sonné au moment d'y aller).
// L'écoute (telegram.mjs ecoute) regarde chaque minute, sans lancer Claude :
//   1. un rendez-vous commence dans 10 minutes ou moins : Telegram sonne, avec le lien de la visio ;
//   2. il a commencé depuis une minute et Marc n'a pas touché « J'y suis » : ça sonne une 2e fois.
//   3. un appel fini : une question dès que Marc est libre (1er janvier 2027 : avant, alfred.sh la posait
//      à l'heure pile, une par appel), puis à 19 h s'il ne l'a pas raconté, une fois par soir, trois
//      soirs au plus (27 décembre 2026 ; l'app fait la liste, _shared/apresVisio.ts).
//   4. une date de visio ou de rendez-vous proposée par mail, absente de l'agenda : rappelée deux heures
//      après, puis une fois par jour jusqu'à ce qu'elle y soit, réglée d'un toucher ou passée (30 décembre
//      2026 ; l'app compare au Planning, _shared/dateProposee.ts).
// Les rendez-vous viennent de l'app (alfred-pont, action « rdv », toutes les 5 minutes), et de
// etat/rdv-du-jour.txt quand l'app ne répond pas ou ne connaît pas ce rendez-vous. Ce qui a sonné est
// gardé dans etat/alarmes.json. Logique pure ici, testée par tests/alarmes.test.ts.

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MINUTE = 60_000;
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
  for (const r of fichier ?? []) if (!out.some((x) => x.heure === r.heure || plat(x.titre) === plat(r.titre))) out.push({ ...r, horsApp: true });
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

/** L'heure de la question du soir. Après 20 h, elle attend le lendemain. */
export const SOIR = ["19:00", "20:00"];
const cleSoir = (jour) => `${jour} visios`;

const IDENTIFIE = (v) => /^[0-9a-f-]{36}$/i.test(v?.id ?? "") && !!v.titre;
const cleDebrief = (v) => `${v.jour} debrief:${v.id || v.heure}`;

/**
 * Les visios à redemander maintenant ([] : trop tôt, déjà demandé ce soir, ou tout est noté). Un appel
 * demandé depuis moins de deux heures attend le soir suivant, sauf si Marc a touché « Plus tard ».
 */
export function visiosDuSoir(aDebriefer, faits, { jour, heure }, maintenant = Date.now()) {
  if (heure < SOIR[0] || heure >= SOIR[1] || faits[cleSoir(jour)]) return [];
  const frais = (v) => { const f = faits[cleDebrief(v)]; return !!f?.demande && !f.tard && maintenant - f.demande < 120 * MINUTE; };
  return (Array.isArray(aDebriefer) ? aDebriefer : []).filter((v) => IDENTIFIE(v) && !frais(v)).slice(0, 5);
}

/** Minutes après le début où un appel est compté comme fini (la même règle que l'app). */
export const FINI_MIN = 45;
/** La fin prévue à l'agenda n'est pas passée (5 minutes de marge) : un appel d'une heure n'est pas fini après 45 minutes. */
export const pasFini = (r, heure) => /^\d{2}:\d{2}$/.test(r?.fin ?? "") && minutes(heure) < minutes(r.fin) + 5;
/** Duo Calls App est relié : sa fiche arrive par iCloud après la fin de l'appel. La question l'attend un peu. */
export const FINI_DUO_MIN = 60;
/**
 * Les appels d'aujourd'hui à faire raconter maintenant, de 8 h à 21 h 30 : finis, jamais demandés, et aucun autre
 * rendez-vous en cours ou dans les 10 minutes. Des appels qui s'enchaînent : une seule question, à la fin.
 * `finies` : la liste de l'app. Un rendez-vous que l'app ne connaît pas (`horsApp`) compte aussi, pendant 3 heures.
 */
export function visiosFinies(finies, rdvs, faits, { jour, heure }, fini = FINI_MIN) {
  if (heure < "08:00" || heure >= "21:30") return [];
  const depuis = (r) => minutes(heure) - minutes(r.heure);
  const dure = (r) => depuis(r) < fini || pasFini(rdvs.find((x) => x.heure === r.heure && x.fin), heure);
  if (rdvs.some((r) => dure(r) && depuis(r) >= -AVANT_MIN)) return [];
  const sansFiche = rdvs.filter((r) => r.horsApp && depuis(r) >= fini && depuis(r) < 180).map((r) => ({ id: "", jour, heure: r.heure, titre: r.titre }));
  return [...(Array.isArray(finies) ? finies : []).filter((v) => IDENTIFIE(v) && v.jour === jour && !(v.heure && dure(v))), ...sansFiche].filter((v) => !faits[cleDebrief(v)]).slice(0, 8);
}

/** Le copilote d'appel a écrit un compte rendu depuis le début de ce rendez-vous : rien à demander. */
function dejaRaconte(here, v, { heure }, maintenant) {
  const debut = maintenant - (minutes(heure) - minutes(v.heure)) * MINUTE;
  try {
    return readdirSync(join(here, "etat/appels")).some((f) => statSync(join(here, "etat/appels", f)).mtimeMs >= debut);
  } catch {
    return false; // pas de dossier : aucun compte rendu
  }
}

/** Quand la question reviendra : « Ce soir, 19 h », « Demain, 19 h », « Lundi, 19 h ». */
export function prochainSoir({ jour, heure }) {
  let j = heure >= "18:30" ? demainDe(jour) : jour;
  while ([0, 6].includes(new Date(`${j}T12:00:00Z`).getUTCDay())) j = demainDe(j);
  const nom = j === jour ? "ce soir" : j === demainDe(jour) ? "demain" : JOURS_FR[new Date(`${j}T12:00:00Z`).getUTCDay()];
  return `${nom[0].toUpperCase()}${nom.slice(1)}, 19 h`;
}

// Le titre vient d'une invitation : il s'échappe avant la mise en forme HTML de Telegram.
const html = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const frJour = (j, jour) => (j === jour ? "aujourd'hui" : `le ${j.slice(8, 10)}/${j.slice(5, 7)}`);

/** La question : courte, à répondre en vocal, un bouton quand il n'y a rien à raconter. `soir` : elle revient à 19 h. */
export function messageVisios(visios, jour, soir = true) {
  const une = visios.length === 1;
  const quand = (v) => `${frJour(v.jour, jour)}${v.heure ? ` à ${v.heure}` : ""}`;
  const court = (t) => (t.length > 22 ? `${t.slice(0, 21).trimEnd()}…` : t);
  const titre = une ? "TON APPEL, IL A DONNÉ QUOI ?" : `TES ${visios.length} APPELS, ILS ONT DONNÉ QUOI ?`;
  const quoi = une
    ? soir ? "Un vocal, même 10 secondes : je prépare la suite ce soir." : "Un vocal de 30 secondes ou deux lignes : ce qui s'est dit, ce qui est promis. Je fais le compte rendu et la suite."
    : "Un seul vocal suffit, une phrase pour chacun.";
  const corps = `${une ? `${visios[0].titre} (${quand(visios[0])})` : visios.map((v) => `• ${v.titre} (${quand(v)})`).join("\n")}\n\n${quoi}${soir ? "" : "\nTu as le compte rendu ou l'audio de ton appli ? Partage-le ici."}`;
  return {
    text: `<b>${titre}</b>\n${html(corps)}`,
    plain: `${titre}\n${corps}`,
    html: true,
    boutons: [
      ...visios.map((v) => [
        { text: une ? "Pas eu lieu" : `Pas eu lieu : ${court(v.titre)}`, callback_data: v.id ? `visio-non:${v.id}` : `debrief ${v.heure} : pas eu lieu` },
        { text: "Rien à suivre", callback_data: v.id ? `visio-rien:${v.id}` : `debrief ${v.heure} : rien à suivre` },
      ]),
      ...(soir ? [] : [[{ text: "Plus tard", callback_data: "visio-tard" }]]),
    ],
  };
}

/** Un bouton de la question touché : { geste: « non » | « rien », id }, { geste: « tard » }, sinon null. */
export function boutonVisio(data) {
  const m = /^visio-(?:(non|rien):([0-9a-f-]{36})|(tard))$/i.exec(String(data ?? ""));
  return !m ? null : m[3] ? { geste: "tard" } : { geste: m[1], id: m[2] };
}

/** « Plus tard » : les appels du message, pour que la question revienne ce soir même s'il est bientôt 19 h. */
export const clesDuClavier = (clavier, jour) => (clavier ?? []).flat().flatMap((b) => {
  const id = /^visio-non:([0-9a-f-]{36})$/i.exec(b.callback_data ?? "")?.[1];
  return id ? [cleDebrief({ jour, id })] : [];
});

/** Ce qu'Alfred reçoit après le toucher, null s'il n'y a rien à faire. `note` : l'app l'a déjà noté. */
export function suiteVisio({ id, geste }, note) {
  if (geste === "non") return `(visio) [rdv ${id}] n'a pas eu lieu. ${note ? "C'est déjà noté." : "Note-le (noter_visio, pas_eu_lieu)."} Si c'était une marque ou un créateur, prépare le message pour recaler. Sinon, rien.`;
  return note ? null : `(visio) [rdv ${id}] : rien à suivre. Note-le (noter_visio, interne), sans me répondre.`;
}

// ── Les dates proposées qui ne sont pas à l'agenda ──────────────────────────
const demainDe = (jour) => new Date(Date.parse(`${jour}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
/** Gardé dans etat/alarmes.json jusqu'au dernier créneau proposé. */
export const cleDate = (d) => `${d.options.at(-1).jour} agenda:${d.cle}`;
const lisible = (d) => /^[A-Za-z0-9-]{4,40}$/.test(d?.cle ?? "") && Array.isArray(d.options) && d.options.length > 0 && d.options.every((o) => /^\d{4}-\d{2}-\d{2}$/.test(o?.jour ?? "") && /^(\d{2}:\d{2})?$/.test(o.heure ?? ""));

/**
 * Les dates à rappeler maintenant, de 9 h à 20 h 30. La première fois : 2 h après le mail (Alfred l'a
 * souvent déjà proposée), 30 minutes si c'est pour aujourd'hui ou demain. Ensuite une fois par jour : à
 * 18 h, ou dès 9 h quand c'est pour aujourd'hui ou demain. En vacances : seulement celles là.
 */
export function datesARappeler(dates, faits, { jour, heure }, maintenant = Date.now(), absent = false) {
  if (heure < "09:00" || heure >= "20:30") return [];
  return (Array.isArray(dates) ? dates : []).filter(lisible).filter((d) => {
    const f = faits[cleDate(d)] ?? {};
    const proche = d.options[0].jour <= demainDe(jour);
    if (f.regle || (absent && !proche)) return false;
    if (f.demande) return parisMaintenant(new Date(f.demande)).jour < jour && (proche || heure >= "18:00");
    const vu = Date.parse(d.vuLe) || f.vu;
    return !!vu && maintenant - vu >= (proche ? 30 : 120) * MINUTE;
  }).slice(0, 3);
}

const JOURS_FR = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const heureFr = (h) => (h ? ` à ${Number(h.slice(0, 2))} h${h.endsWith("00") ? "" : ` ${h.slice(3)}`}` : "");
/** « mardi 5 janvier à 14 h » ; court : « mar. 5 janv. 14 h » (un bouton). */
export function quandFr(o, court = false) {
  const d = new Date(`${o.jour}T12:00:00Z`);
  const [j, m] = [JOURS_FR[d.getUTCDay()], MOIS_FR[d.getUTCMonth()]];
  if (!court) return `${j} ${d.getUTCDate()} ${m}${heureFr(o.heure)}`;
  return `${j.slice(0, 3)}. ${d.getUTCDate()} ${m.length > 4 ? `${m.slice(0, m === "juillet" ? 5 : 4)}.` : m}${heureFr(o.heure).replace(" à", "")}`;
}

/** Le rappel : qui, quand, la phrase du mail, un bouton par créneau. */
export function messageDate(d) {
  const lignes = d.options.map((o) => `📅 ${quandFr(o)}${o.heure ? "" : " (heure pas dite)"}${o.pris ? `\n🔴 tu as déjà « ${o.pris} » à cette heure` : ""}`);
  const titre = "PAS DANS TON AGENDA";
  const corps = [`${d.qui} propose :`, ...lignes, ...(d.phrase ? ["", `« ${d.phrase} »`] : [])].join("\n");
  return {
    text: `<b>${titre}</b>\n${html(corps)}`,
    plain: `${titre}\n${corps}`,
    html: true,
    boutons: [
      ...d.options.map((o, i) => [{ text: `Ajouter ${quandFr(o, true)}`, callback_data: `agenda-oui:${d.cle}:${i}` }]),
      [
        ...(d.fil ? [{ text: "Voir le mail", url: `https://app.ttpcreators.pro/?open=mails&thread=${encodeURIComponent(d.fil)}&box=${encodeURIComponent(d.boite)}` }] : []),
        { text: "C'est réglé", callback_data: `agenda-ok:${d.cle}` },
      ],
    ],
  };
}

/**
 * Un bouton du rappel touché : { regle: true, cle }, { demande, cle } (ce qu'Alfred reçoit), { perdu: true }
 * si le rappel est trop vieux, sinon null. Le nom et la phrase viennent d'un mail : jamais recopiés dans
 * un message de Marc, Alfred relit le fil.
 */
export function boutonDate(data, faits) {
  const m = /^agenda-(?:(ok):([A-Za-z0-9-]{4,40})|oui:([A-Za-z0-9-]{4,40}):(\d))$/.exec(String(data ?? ""));
  if (!m) return null;
  const cle = Object.keys(faits).find((k) => k.endsWith(` agenda:${m[2] ?? m[3]}`));
  if (m[1]) return cle ? { regle: true, cle } : { perdu: true };
  const f = cle ? faits[cle].date : null;
  const o = f?.options?.[Number(m[4])];
  if (!o) return { perdu: true };
  const source = f.fil ? `proposé dans le mail [fil ${f.fil}, boîte ${f.boite}]` : "noté dans etat/dates-a-caler.txt";
  return { cle, demande: `(agenda) Oui, ajoute à mon agenda le rendez-vous ${source}, ${quandFr(o)} (${o.jour}${o.heure ? ` ${o.heure}` : ", heure à trouver dans le fil, sinon demande-la-moi"}). Une visio : avec Meet. Puis prépare la réponse qui confirme ce créneau si elle n'est pas déjà partie, à valider.` };
}

/** Les lignes d'Alfred, telles quelles : l'app les lit et les compare au Planning. */
export function lireReperees(here) {
  const f = join(here, "etat/dates-a-caler.txt");
  return existsSync(f) ? readFileSync(f, "utf8").split("\n").map((l) => l.trim()).filter((l) => /^\d{4}-/.test(l)).slice(-40) : [];
}

const fichierFaits = (here) => join(here, "etat/alarmes.json");
export function lireFaits(here) {
  try {
    const d = JSON.parse(readFileSync(fichierFaits(here), "utf8"));
    return d && typeof d === "object" && !Array.isArray(d) ? d : {};
  } catch {
    return {}; // absent ou illisible : rien n'a encore sonné
  }
}
/** Note une étape, et oublie les jours passés. Une clé datée de plus tard (un créneau du 20) n'efface pas ceux d'ici là. */
export function noterFait(here, cle, etape, valeur = Date.now(), aujourdhui = parisMaintenant().jour) {
  const faits = lireFaits(here);
  const depuis = cle.slice(0, 10) < aujourdhui ? cle.slice(0, 10) : aujourdhui;
  const garde = Object.fromEntries(Object.entries(faits).filter(([k]) => k.slice(0, 10) >= depuis));
  garde[cle] = { ...garde[cle], [etape]: valeur };
  writeFileSync(fichierFaits(here), JSON.stringify(garde));
}

/**
 * Un tour d'alarme (chaque minute). `lireApp` : les rendez-vous de l'app ({ jour, rdv }) ou null ;
 * `absent(jour)` : Marc est en vacances, les questions attendent. `occupe()` : Alfred lui répond.
 * `couvert(visio)` : Duo Calls App l'a enregistrée, son compte rendu se fait seul (duo.mjs). `branche()` : Duo Calls App est
 * relié, la question attend un peu plus, le temps que sa fiche arrive. `envoyer` : envoie un message qui sonne. L'étape est
 * notée AVANT l'envoi, et reprise s'il rate : jamais deux fois la même alarme. Renvoie les alarmes parties.
 */
export function creerAlarmes({ here, lireApp, envoyer, absent = () => false, occupe = () => false, couvert = () => false, branche = () => false, toutesLesMs = 5 * 60_000 }) {
  let app = null;
  let luLe = 0;
  let enCours = false;
  let duJour = [];
  // Ce que l'ancien alfred.sh avait déjà demandé le jour de la mise à jour (2 janvier 2027) : pas deux fois.
  const avant = existsSync(join(here, "etat/rdv-debriefs.txt")) ? readFileSync(join(here, "etat/rdv-debriefs.txt"), "utf8").split("\n") : [];
  const demandeAvant = (v) => !!v.heure && avant.some((l) => l.startsWith(`${v.jour} ${v.heure}`));
  const lire = async (now, jour) => {
    luLe = now.getTime();
    const r = await lireApp().catch(() => null);
    const bon = !!r && r.jour === jour && Array.isArray(r.rdv);
    // L'app ne répond pas : la dernière liste du jour sert encore.
    if (bon) app = r;
    return bon;
  };
  const tour = async (now = new Date()) => {
    if (enCours) return [];
    enCours = true;
    try {
      const ici = parisMaintenant(now);
      if (app && app.jour !== ici.jour) app = null;
      if (now.getTime() - luLe >= toutesLesMs) await lire(now, ici.jour);
      const f = join(here, "etat/rdv-du-jour.txt");
      const fusion = () => (duJour = fusionRdv(app?.rdv, existsSync(f) ? rdvDuFichier(readFileSync(f, "utf8"), ici.jour) : []));
      const rdvs = fusion();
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
      const aRaconter = () => (absent(ici.jour) || occupe() ? [] : visiosFinies(app?.finies, fusion(), lireFaits(here), ici, branche() ? FINI_DUO_MIN : FINI_MIN).filter((v) => !demandeAvant(v) && !dejaRaconte(here, v, ici, now.getTime()) && !couvert(v)));
      // La liste a jusqu'à 5 minutes : relue juste avant de demander, Marc vient peut-être de raconter.
      if (aRaconter().length && (luLe === now.getTime() || (await lire(now, ici.jour)))) {
        const visios = aRaconter();
        if (visios.length) {
          for (const v of visios) {
            noterFait(here, cleDebrief(v), "demande", now.getTime());
            noterFait(here, cleDebrief(v), "heure", v.heure);
          }
          try {
            await envoyer(messageVisios(visios, ici.jour, false));
            parties.push({ cle: cleDebrief(visios[0]), etape: "debrief", rdv: visios });
          } catch (e) {
            const faits = lireFaits(here);
            for (const v of visios) delete faits[cleDebrief(v)];
            writeFileSync(fichierFaits(here), JSON.stringify(faits));
            console.error(`${new Date().toISOString()} débrief : ${e.message}`);
          }
        }
      }
      const soir = absent(ici.jour) ? [] : visiosDuSoir(app?.aDebriefer, lireFaits(here), ici, now.getTime()).filter((v) => !couvert(v));
      if (soir.length) {
        noterFait(here, cleSoir(ici.jour), "demande");
        try {
          await envoyer(messageVisios(soir, ici.jour));
          parties.push({ cle: cleSoir(ici.jour), etape: "soir", rdv: soir });
        } catch (e) {
          const faits = lireFaits(here);
          delete faits[cleSoir(ici.jour)];
          writeFileSync(fichierFaits(here), JSON.stringify(faits));
          console.error(`${new Date().toISOString()} visios du soir : ${e.message}`);
        }
      }
      // Une date proposée, pas à l'agenda : vue (Alfred l'a notée sans heure de mail), puis rappelée.
      for (const d of (Array.isArray(app?.aCaler) ? app.aCaler : []).filter(lisible)) if (!d.vuLe && !lireFaits(here)[cleDate(d)]?.vu) noterFait(here, cleDate(d), "vu", now.getTime(), ici.jour);
      for (const d of datesARappeler(app?.aCaler, lireFaits(here), ici, now.getTime(), absent(ici.jour))) {
        const dejaNote = lireFaits(here)[cleDate(d)];
        noterFait(here, cleDate(d), "demande", now.getTime(), ici.jour);
        noterFait(here, cleDate(d), "date", { options: d.options.map(({ jour, heure }) => ({ jour, heure })), fil: d.fil, boite: d.boite }, ici.jour);
        try {
          await envoyer(messageDate(d));
          parties.push({ cle: cleDate(d), etape: "agenda", rdv: d });
        } catch (e) {
          const faits = lireFaits(here);
          if (dejaNote) faits[cleDate(d)] = dejaNote;
          else delete faits[cleDate(d)];
          writeFileSync(fichierFaits(here), JSON.stringify(faits));
          console.error(`${new Date().toISOString()} date à caler : ${e.message}`);
        }
      }
      return parties;
    } finally {
      enCours = false;
    }
  };
  /** Les rendez-vous d'aujourd'hui, lus au dernier tour (moments.mjs : jamais pendant un appel). */
  tour.rdvs = () => duJour;
  return tour;
}
