// ============================================================================
// _shared/dateProposee.ts : une date de rendez-vous proposée par mail, et absente de l'agenda
// (demande de Marc, 30 décembre 2026 : « qu'il n'oublie pas de me rappeler de la mettre »).
// ----------------------------------------------------------------------------
// Avant : Alfred la proposait, la redisait une fois, puis la laissait. Désormais :
//   • gmail-poll lit chaque mail reçu ; une visio, un appel ou un rendez-vous avec une date écrite
//     est noté au journal d'Alfred (ACTION_DATE, une ligne par mail) ;
//   • Alfred ajoute ce qu'il voit ailleurs (WhatsApp, « c'est parfait pour moi ») dans
//     etat/dates-a-caler.txt ;
//   • alfred-pont compare les deux au Planning, et l'iMac (agents/alfred/alarmes.mjs) le redit à
//     Marc chaque jour tant que la date n'est ni à l'agenda, ni réglée, ni passée.
// Règles PURES, sans IA, testées par dateProposee.test.ts.
// ============================================================================

import { addDays, DAYS, dayMonth, fold, iso, MONTHS, parisDay, sentences, stripQuoted } from "./mailTasks.ts";
import { minutesEntre } from "./alfredPont.ts";
import { motsCles } from "./planningDoublon.ts";
import { couper, texteSur } from "./texteSur.ts";

type Json = Record<string, unknown>;
export type Creneau = { jour: string; heure: string };
export const ACTION_DATE = "date_proposee";
const OPTIONS_MAX = 3;
/** Au delà, une date est plus souvent une saison ou un salon qu'un rendez-vous. */
const HORIZON_JOURS = 120;

// ── 1. Lire les dates d'un mail ─────────────────────────────────────────────
// Un vrai rendez-vous : assez clair pour compter même sans heure.
const FORT = /\b(visio(conference|s)?|calls?(?! (to action|for))|appels?(?! (a projets?|d'offres?|a candidatures?))|s'appeler|vous appeler|t'appeler|(qu')?on s'appelle|je (t'|vous )appelle|meetings?|reunion|rendez-?vous|rdv|entretien|zoom|google meet|meet)\b/;
// Moins clair : il faut une heure.
const FAIBLE = /\b(creneaux?|slots?|echanger|se parler|se voir|se rencontrer|dejeuner|cafe|lunch|coffee|(sur|via|microsoft|invitation|on) teams|disponibles?|dispos?|available|to chat|to talk)\b/;
// Une date qui n'est pas un rendez-vous, sauf si la phrase en parle clairement.
const AUTRE_DATE = /\b(publi\w*|post(er|e|ed|ing|s)?|mise en ligne|go[- ]live|tournage|shooting|deadline|date limite|livraison|livrer|colis|facture|paiement|virement|soldes|promo\w*)\b/;
// « Je suis disponible mardi ou mercredi » : une personne qui donne ses jours (pas « notre équipe est disponible »).
const PERSO = /\b(je suis|je serai|je serais|i am|i'm|i'll be) (\w+ )?(disponible|dispo|available|free)\b/;
// « à partir du 11 janvier », « avant le 8 » : une limite, pas un rendez-vous.
const LIMITE = /\b(a partir d[eu]|des|depuis|avant|jusqu'(au?|a)|from|starting|before|until|by|since)\s+(le |the )?$/;
const JOURS = Object.keys(DAYS).join("|");
// Des horaires d'ouverture, une absence, un « pas disponible » : jamais une proposition.
const FERMETURE = `du (${JOURS}) au|from (${JOURS}) to|(${JOURS}) (to|through|-) (${JOURS})|opening hours|business hours|service client|customer (service|care)|ferme[es]*|closed|absente?|conges?|out of office|de retour|back on`;
const LIGNES_FERMETURE = new RegExp(`\\b(${FERMETURE})\\b`);
const JAMAIS = new RegExp(`\\b(${FERMETURE}|horaires|indisponible|unavailable|(pas|plus|not|n't) (etre |be )?(disponible|dispo|available))\\b`);
const REPONSE_AGENDA = /^\s*((re|tr|fwd?)\s*:\s*)*(invitation( mise a jour)?|updated invitation|accepte\w*|accepted|refuse\w*|declined|annule\w*|cancell?ed|peut-etre|tentative|proposition de nouvel horaire|new time proposed)\b.*[:@]/;

const MOIS = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");

type Place = { a: number; b: number };
function datesDe(t: string, jour: Date): (Place & { jour: string })[] {
  const out: (Place & { jour: string })[] = [];
  let reste = t;
  const prendre = (re: RegExp, lire: (m: RegExpExecArray) => Date | null) => {
    for (const m of [...reste.matchAll(re)] as RegExpExecArray[]) {
      const d = lire(m);
      if (!d) continue;
      out.push({ a: m.index, b: m.index + m[0].length, jour: iso(d) });
      reste = reste.slice(0, m.index) + " ".repeat(m[0].length) + reste.slice(m.index + m[0].length);
    }
  };
  // Le nom du jour fait partie de la date (« vendredi 8 janvier ») : il ne compte pas deux fois.
  const j = `(?:(?:${JOURS}),?\\s+(?:le\\s+|the\\s+)?)?`;
  prendre(new RegExp(`\\b${j}(\\d{1,2})(?:er|st|nd|rd|th)?\\s+(?:of\\s+)?(${MOIS})\\b\\.?(?:,?\\s+(20\\d{2}))?`, "g"), (m) => dayMonth(jour, Number(m[1]), MONTHS[m[2]], m[3] ? Number(m[3]) : undefined));
  prendre(new RegExp(`\\b${j}(${MOIS})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*(?:h\\b|:\\d|am\\b|pm\\b))(?:,?\\s+(20\\d{2}))?`, "g"), (m) => dayMonth(jour, Number(m[2]), MONTHS[m[1]], m[3] ? Number(m[3]) : undefined));
  prendre(new RegExp(`\\b${j}(?<![\\d/.])(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?(?![\\d/])`, "g"), (m) => (m[0].endsWith("24/7") ? null : dayMonth(jour, Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : undefined)));
  // « mardi 5 » sans le mois : le prochain mardi qui tombe un 5.
  prendre(new RegExp(`\\b(${JOURS})\\s+(?:le\\s+)?(\\d{1,2})\\b(?!\\s*(?:h\\b|h\\d|:\\d|am\\b|pm\\b|a\\.m|p\\.m))`, "g"), (m) => {
    for (let n = 0; n <= 62; n++) {
      const d = addDays(jour, n);
      if (d.getUTCDate() === Number(m[2]) && d.getUTCDay() === DAYS[m[1]]) return d;
    }
    return null;
  });
  prendre(/\b(apres[- ]demain|demain|tomorrow|aujourd'hui|today)\b/g, (m) => addDays(jour, m[1].startsWith("apres") ? 2 : /demain|tomorrow/.test(m[1]) ? 1 : 0));
  prendre(new RegExp(`\\b(${JOURS})\\b(\\s+(prochain|en huit))?`, "g"), (m) => addDays(jour, ((DAYS[m[1]] - jour.getUTCDay() + 7) % 7 || 7) + (m[3] === "en huit" ? 7 : 0)));
  return out.sort((x, y) => x.a - y.a);
}

/** « Décaler l'appel de 15 h à 18 h » : l'ancienne heure, puis la nouvelle. Pas une fourchette. */
const DEPLACE = /\b(decal\w*|deplac\w*|report(er|e|ons|ez)|repouss\w*|avanc(er|ons|ez)|recul(er|e|ons|ez)|pass(er|e|ons)|recal\w*|chang\w*|move|moving|push|reschedul\w*|shift)\b/;
const hhmm = (h: number, m: number) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
const heureParis = (ts: number) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }).format(new Date(ts));
function heuresDe(t: string): (Place & { heure: string })[] {
  const out: (Place & { heure: string })[] = [];
  // Une durée (« un appel de 2 h », « sous 24 h ») n'est pas une heure de rendez-vous ; « de 14 h à 16 h » commence à 14 h.
  const duree = (i: number, fin: number) => (DEPLACE.test(t.slice(0, i)) || !/^\s*(a|-|–|—|jusqu'a)\s*\d{1,2}\s*[h:]/.test(t.slice(fin, fin + 14))) && /\b(sous|dans|pendant|durant|within|for|duree|de|d')\s*$/.test(t.slice(Math.max(0, i - 12), i)) && !/\bpartir de\s*$/.test(t.slice(Math.max(0, i - 14), i));
  for (const m of t.matchAll(/\b(1[0-2]|[1-9])(?:[:.]([0-5]\d))?\s*(a\.?m|p\.?m)\b/g)) {
    const h = (Number(m[1]) % 12) + (m[3].startsWith("p") ? 12 : 0);
    out.push({ a: m.index, b: m.index + m[0].length, heure: hhmm(h, Number(m[2] ?? 0)) });
  }
  for (const m of t.matchAll(/\b([01]?\d|2[0-3])(?:\s*h(?:eures?)?\s*([0-5]\d)?|:([0-5]\d))(?![\d\p{L}])/gu)) {
    const h = Number(m[1]);
    if (h < 7 || h > 21 || duree(m.index, m.index + m[0].length) || out.some((x) => m.index < x.b && m.index + m[0].length > x.a)) continue;
    out.push({ a: m.index, b: m.index + m[0].length, heure: hhmm(h, Number(m[2] ?? m[3] ?? 0)) });
  }
  for (const m of t.matchAll(/\b(midi|noon)\b/g)) if (!/apres[- ]$/.test(t.slice(0, m.index))) out.push({ a: m.index, b: m.index + 4, heure: "12:00" });
  return out.sort((x, y) => x.a - y.a);
}

/** Les dates de rendez-vous écrites dans un mail reçu (trois au plus), et la phrase. null : aucune. */
export function rdvProposes(o: { subject: string; body: string; receivedAt: number }): { options: Creneau[]; phrase: string } | null {
  if (REPONSE_AGENDA.test(fold(o.subject))) return null;
  const jour = parisDay(o.receivedAt);
  const recu = { jour: iso(jour), heure: heureParis(o.receivedAt) };
  const limite = iso(addDays(jour, HORIZON_JOURS));
  // L'objet d'une réponse est souvent le nôtre : il dit le sujet, jamais la date.
  const objet = fold(o.subject);
  const phrases = sentences("", stripQuoted(o.body));
  const plates = phrases.map(fold);
  const options: Creneau[] = [];
  let phrase = "";
  plates.forEach((t, i) => {
    if (JAMAIS.test(t)) return;
    let dates = datesDe(t, jour);
    const fort = FORT.test(t) || (PERSO.test(t) && !AUTRE_DATE.test(t));
    // « Rendez-vous à 12 h, ça me va. À demain » : le jour est dans la formule de fin.
    if (!dates.length && fort && new RegExp(`^\\W*a (demain|${JOURS})\\b.{0,12}$`).test(plates[i + 1] ?? "")) dates = datesDe(plates[i + 1], jour).slice(0, 1).map((d) => ({ ...d, a: 0, b: 0 }));
    if (!dates.length || (!fort && AUTRE_DATE.test(t))) return;
    const autour = [plates[i - 1] ?? "", t, plates[i + 1] ?? "", objet].join(" ");
    const heures = heuresDe(t);
    dates.forEach((d, n) => {
      const suivante = dates[n + 1]?.a ?? Infinity;
      // L'heure écrite après la date (« mardi 5 à 14 h »), sinon juste avant la première (« 14 h mardi »).
      const h = heures.find((x) => x.a >= d.b && x.a < suivante) ?? (n === 0 ? heures.filter((x) => x.b <= d.a).at(-1) : undefined);
      if (h ? !(fort || FORT.test(autour) || FAIBLE.test(autour)) : !fort) return;
      if (!h && LIMITE.test(t.slice(0, d.a))) return;
      const c = { jour: d.jour, heure: h?.heure ?? "" };
      if (c.jour < recu.jour || c.jour > limite || (c.jour === recu.jour && c.heure && c.heure <= recu.heure)) return;
      if (options.some((x) => x.jour === c.jour && (x.heure === c.heure || !c.heure))) return;
      const sansHeure = c.heure ? options.findIndex((x) => x.jour === c.jour && !x.heure) : -1;
      if (sansHeure >= 0) options[sansHeure] = c;
      else if (options.length < OPTIONS_MAX) options.push(c);
      phrase ||= phrases[i];
    });
  });
  if (!options.length) return null;
  options.sort((a, b) => `${a.jour} ${a.heure}`.localeCompare(`${b.jour} ${b.heure}`));
  return { options, phrase: phrase.length > 160 ? `${couper(phrase, 159).trimEnd()}…` : texteSur(phrase) };
}

// ── 1 bis. Les heures d'un mail à envoyer ───────────────────────────────────
// Une heure refusée n'est pas proposée : « je ne suis plus libre à 11 h », « mardi 18 h, c'est trop tard ».
const REFUS = /\b((pas|plus|not) (etre |be )?(libre|disponible|dispo|possible|available|free)|(peux|peut|pouvons|pourrai|pourrais|pourra|pourrons|convient|conviendra|va|ira|marche|fonctionne|fonctionnera|colle|arrange|passe) (pas|plus)\b|impossible|indisponible|unavailable|empechement|deja pris|(suis|serai) prise?\b|occupee?|entrain\w+|(?<!pas )trop (tard|tot)\b|annul\w+|cancel\w*|can't|cannot|can not|couldn't|won't be|unable to|isn't (available|free|possible)|doesn't work|does not work|(already|fully) booked)/;
// Là où la phrase change d'avis : « pas mardi à 18 h, je vous propose mercredi ».
const TOURNANT = /\b(mais|en revanche|par contre|plutot(?! que)|sinon|donc|alors|du coup|si|propos\w+|on (peut|pourrait|se|fait|dit|cale|decale|recale|deplace|part|passe)|peut-on|pouvez|pourriez|je (peux|prefere|(suis|serai) (libre|dispo\w*))|est-ce qu\w*|but|however|how about|what about|would|could|instead(?! of)|otherwise|if|so|shall we|let's|can we)\b/g;
// Ce qui a une heure sans être un rendez-vous de Marc, sauf si le mail parle d'un appel juste à côté.
const AUTRE_HEURE = /\b(story|stories|reels?|videos?|live|soiree|evenement|event|match|cours|seance|competition|course|diffus\w+|inauguration|vernissage|lancement|launch|au plus tard|dernier delai)\b/;
// « Je suis dispo mardi à 18 h pour parler du tournage » propose un échange, pas un tournage.
const ECHANGE = /\b(echanger|se parler|se voir|se rencontrer|(en|pour|de) parler|faire (le|un) point|creneaux?|slots?|to chat|to talk|catch up)\b/;
const SAUF = /\b((avant|jusqu'a|before|until|by)\s+(les\s+)?|(sauf|hors|hormis|except)\s+(entre |de |a |between |from )?)$/;
// « 18 h au lieu de 16 h », « plutôt 15 h que mardi 18 h » : seule l'heure qui suit ces mots est l'ancienne.
const REMPLACEE = new RegExp(`(\\b(au lieu|a la place|plutot que|instead of|rather than)|^\\s*que)(\\s+(de|du|la|le|l'appel|a|at|on|the|rendez-vous|rdv|visio|appel|call|creneau|demain|tomorrow|\\d{1,2}|${JOURS}|${MOIS}))*\\s*$`);
// « l'appel de mardi 15 h est décalé à mercredi 14 h » : le report est écrit entre les deux heures.
const DEPLACEE = /\b(decal\w*|deplac\w*|report\w*|repouss\w*|avanc\w*|recul\w*|recal\w*|passe|moved|pushed|rescheduled)\s+(a|au|pour|to)\b[^,;]*$/;
/** « entre 14 et 18h », « 17-18h », « from 5 to 8pm » : la première heure retrouve son « h ». Jamais « mardi 5 à 18h ». */
const completer = (t: string) => t
  .replace(/\b(entre|de|between|from)\s+(\d{1,2})\s*(et|a|and|to|-|–|—)\s*(\d{1,2})\s*(h|[ap]\.?m\b)/g, (_m, p, a, l, b, x) => `${p} ${a}${x} ${l} ${b}${x}`)
  .replace(new RegExp(`(?<!(?:${JOURS})\\s{0,2})(?<![\\d/.:h-])\\b(\\d{1,2})\\s*([-–—])\\s*(\\d{1,2})\\s*(h|[ap]\\.?m\\b)`, "g"), (_m, a, l, b, x) => `${a}${x} ${l} ${b}${x}`);
const LISTE = new RegExp(`^\\s*([-•*·–]|\\d{1,2}[.)]|(le )?(${JOURS})\\b)`);
const enMinutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

/** « ce soir » : aujourd'hui. « le 6 à 18 h », sans jour ni mois : le prochain 6. */
function autreJour(t: string, jour: Date): (Place & { jour: string })[] {
  const soir = /\b(ce (soir|matin|midi)|cet apres-midi|tonight|this (morning|afternoon|evening))\b/.exec(t);
  if (soir) return [{ a: soir.index, b: soir.index + soir[0].length, jour: iso(jour) }];
  const m = /\b(?:le|the)\s+(\d{1,2})(?:er|st|nd|rd|th)?\b(?!\s*(?:h\b|h\d|:\d|%|€|eur|k\b|am\b|pm\b))/.exec(t);
  for (let n = 0; m && n <= 62; n++) {
    const d = addDays(jour, n);
    if (d.getUTCDate() === Number(m[1])) return [{ a: m.index, b: m.index + m[0].length, jour: iso(d) }];
  }
  return [];
}

/**
 * Toutes les heures de rendez-vous qu'un mail À ENVOYER propose. rdvProposes, pour un mail reçu, garde une heure par
 * jour et veut un mot comme « visio » ; ici on veut n'en oublier aucune : « mardi à 11 h, 15 h ou 18 h », « on décale
 * à 17 h 15 le même jour », une liste de dates, chaque heure d'une fourchette. Une heure refusée n'en est pas une.
 */
export function heuresDuBrouillon(o: { subject: string; body: string; at: number }): Creneau[] {
  const jour = parisDay(o.at), auj = iso(jour), limite = iso(addDays(jour, HORIZON_JOURS)), maintenant = heureParis(o.at);
  const plates = sentences("", stripQuoted(o.body)).map((x) => completer(fold(x)));
  const dates = plates.map((t) => { const d = datesDe(t, jour); return d.length ? d : autreJour(t, jour); });
  const out = new Map<string, Creneau>();
  /** Le titre d'une liste (« Les dates de publication : ») dit de quoi parlent ses lignes. */
  const titreDe = (i: number) => {
    let n = i - 1;
    while (n > 0 && LISTE.test(plates[n]) && !/:\s*$/.test(plates[n])) n--;
    return LISTE.test(plates[i]) && /:\s*$/.test(plates[n] ?? "") ? plates[n] : "";
  };
  const autreChose = (i: number) => {
    const dit = `${titreDe(i)} ${plates[i]}`, echange = FORT.test(dit) || ECHANGE.test(dit) || PERSO.test(dit);
    return (!echange && (LIGNES_FERMETURE.test(plates[i]) || AUTRE_DATE.test(dit))) ||
      (AUTRE_HEURE.test(dit) && !echange && !FORT.test([dit, plates[i - 1], plates[i + 1], fold(o.subject)].join(" ")));
  };
  plates.forEach((t, i) => {
    const heures = heuresDe(t);
    if (!heures.length || autreChose(i)) return;
    // « Lundi 4, je ne suis plus libre. On décale à 17 h 15 ? » : le jour est dans une des deux phrases d'avant.
    const avant = [i - 1, i - 2].find((n) => dates[n]?.length);
    const jours = dates[i].length ? dates[i] : avant !== undefined && !autreChose(avant) ? [{ a: -1, b: 0, jour: dates[avant].at(-1)!.jour }] : [];
    const tournants = [...t.matchAll(TOURNANT)].map((m) => m.index);
    const refusee = (a: number) => {
      const bout = t.slice(tournants.filter((x) => x <= a).at(-1) ?? 0, tournants.find((x) => x > a) ?? t.length);
      return REFUS.test(bout) && !/^(si|if)\b/.test(bout);
    };
    /** « 14 h à 18 h », « entre 14 h et 18 h » : la deuxième heure finit la première. « 14 h et 18 h » en fait deux. */
    const fourchette = (n: number) => {
      const mot = heures[n + 1] ? t.slice(heures[n].b, heures[n + 1].a).trim() : "";
      return (/^([-–—]|a|to)$/.test(mot) && !DEPLACE.test(t.slice(0, heures[n].a))) || (/^(et|and)$/.test(mot) && /\b(entre|between)\s*$/.test(t.slice(0, heures[n].a)));
    };
    // « à 18 h mardi, à 15 h mercredi » : l'heure vient avant son jour. Sinon, elle suit le sien.
    const heureDevant = !!jours.length && heures[0].a < jours[0].a;
    heures.forEach((h, n) => {
      // « décaler de mardi 15 h à mercredi 18 h » : 15 h est l'ancienne.
      const suite = heures[n + 1] ? t.slice(h.b, heures[n + 1].a) : "";
      const ancienne = (DEPLACE.test(t.slice(0, h.a)) && /^\s*(a|au|vers|to)\b(?! (la place|lieu)\b)/.test(suite)) || (DEPLACEE.test(suite) && !/\b(ou|sinon|or|otherwise)\b/.test(suite));
      if (ancienne || REMPLACEE.test(t.slice(n ? heures[n - 1].b : 0, h.a)) || refusee(h.a) || SAUF.test(t.slice(0, h.a)) || (n > 0 && fourchette(n - 1))) return;
      let k = heureDevant ? jours.findIndex((x) => x.a >= h.b) : jours.findLastIndex((x) => x.b <= h.a);
      if (k < 0) k = heureDevant ? jours.length - 1 : 0;
      if (!jours[k] || /\b(avant|d'ici|jusqu'a|before|until|by)\s+(le |the |a )?$/.test(t.slice(0, jours[k].a))) return;
      // « lundi 11 ou mardi 12 à 14 h » : la même heure, les deux jours.
      const memes = [jours[k].jour];
      for (let p = k; !heureDevant && p > 0 && /^\s*(,|ou|et|or|and)(\s+le)?\s*$/.test(t.slice(jours[p - 1].b, jours[p].a)); p--) memes.push(jours[p - 1].jour);
      const debut = enMinutes(h.heure), fin = fourchette(n) ? enMinutes(heures[n + 1].heure) : debut;
      for (let m = debut; m === debut || m + 60 <= fin; m += 60) {
        for (const j of memes) {
          const c = { jour: j, heure: hhmm(Math.floor(m / 60), m % 60) };
          if (j >= auj && j <= limite && (j > auj || c.heure > maintenant)) out.set(`${j} ${c.heure}`, c);
        }
      }
    });
  });
  return [...out.keys()].sort().map((k) => out.get(k)!);
}

// ── 2. La ligne du journal ──────────────────────────────────────────────────
// Le nom vient de l'expéditeur : lettres, chiffres et ponctuation simple, jamais un texte long.
const nomPropre = (s: string) => couper(texteSur(s).replace(/[^\p{L}\p{M}\p{N}'’&.()@ -]/gu, " ").replace(/\s+/g, " ").trim(), 60);

export function detailDate(o: { options: Creneau[]; phrase: string; qui: string; email: string; fil: string; boite: string }): string {
  const quand = o.options.map((c) => [c.jour, c.heure].filter(Boolean).join(" ")).join(", ");
  return `${quand} · ${nomPropre(o.qui) || "?"} · « ${o.phrase.replace(/[«»]/g, "").replace(/\s+/g, " ").trim()} » · ${o.email} · fil ${o.fil} · boîte ${o.boite}`;
}

const JOUR = "\\d{4}-\\d{2}-\\d{2}";
const LIGNE = new RegExp(`^(${JOUR}(?: \\d{2}:\\d{2})?(?:, ${JOUR}(?: \\d{2}:\\d{2})?)*) · (.*?) · « (.*) » · (\\S+) · fil ([A-Za-z0-9]{6,32}) · boîte (partnerships|talent)$`);
const lireCreneau = (s: string): Creneau => ({ jour: s.slice(0, 10), heure: s.slice(11, 16) });

export type DateACaler = {
  cle: string; qui: string; phrase: string; fil: string; boite: string;
  /** Quand on l'a vue (ISO) ; "" pour une ligne d'Alfred : l'iMac compte depuis sa première lecture. */
  vuLe: string;
  /** `pris` : ce qui est déjà à l'agenda à cette heure-là. */
  options: (Creneau & { pris?: string })[];
};
type Repere = DateACaler & { email: string };

/** Le dernier mail daté de chaque fil : une nouvelle proposition remplace l'ancienne. */
export function datesDuJournal(lignes: readonly Json[]): Repere[] {
  const out = new Map<string, Repere>();
  for (const l of lignes) {
    const m = l.action === ACTION_DATE ? LIGNE.exec(String(l.detail ?? "")) : null;
    const vuLe = String(l.cree_le ?? "");
    if (!m || (out.get(m[5])?.vuLe ?? "") > vuLe) continue;
    out.set(m[5], { cle: m[5], qui: m[2], phrase: m[3], email: m[4].toLowerCase(), fil: m[5], boite: m[6], vuLe, options: m[1].split(", ").map(lireCreneau) });
  }
  return [...out.values()];
}

/** Les lignes d'Alfred (etat/dates-a-caler.txt) : « AAAA-MM-JJ HH:MM · qui · d'où ça vient ». */
export function datesReperees(lignes: unknown): Repere[] {
  return (Array.isArray(lignes) ? lignes : []).slice(0, 40).flatMap((l) => {
    const m = /^(\d{4}-\d{2}-\d{2})(?: (\d{1,2}):(\d{2}))?\s*·\s*([^·]+?)(?:\s*·\s*(.+))?$/.exec(couper(texteSur(String(l ?? "")).trim(), 300));
    const qui = m ? nomPropre(m[4]) : "";
    if (!m || !qui) return [];
    const heure = m[2] ? `${m[2].padStart(2, "0")}:${m[3]}` : "";
    const cle = `m${m[1].replace(/-/g, "")}${heure.replace(":", "")}${fold(qui).replace(/[^a-z0-9]/g, "").slice(0, 14)}`;
    return [{ cle, qui, phrase: (m[5] ?? "").trim(), email: "", fil: "", boite: "", vuLe: "", options: [{ jour: m[1], heure }] }];
  });
}

// ── 3. Ce qui n'est pas à l'agenda ──────────────────────────────────────────
// Des mots trop courants pour dire que deux rendez-vous parlent de la même personne.
const COURANTS = new Set(["agency", "group", "groupe", "france", "paris", "studio", "media", "marketing", "team", "equipe", "the", "and", "les", "des", "contact", "influence", "ttp"]);
const mots = (s: string) => [...motsCles(s)].filter((m) => !COURANTS.has(m));

/**
 * Les dates encore à noter. Une date est réglée quand le Planning a, ce jour-là, un rendez-vous avec la
 * même personne ou la même marque ; ou une réservation de la page /rdv (sans nom) à la même heure ; ou
 * un appel avec elle, un autre jour, créé depuis le mail (le créneau a bougé dans la discussion).
 */
export function datesACaler(reperes: readonly Repere[], events: readonly Json[], ici: { jour: string; heure: string }): DateACaler[] {
  const agenda = events.filter((e) => e.deleted !== true && !/^\s*(t[âa]che|fait|id[ée]e)\s*:/i.test(String(e.title ?? ""))).map((e) => {
    const texte = `${e.title ?? ""} ${e.who ?? ""} ${e.description ?? ""}`;
    return {
      jour: String(e.date ?? "").slice(0, 10), heure: String(e.time ?? "").slice(0, 5), titre: couper(texteSur(String(e.title ?? "")).trim(), 60),
      appel: ["call", "reunion"].includes(String(e.type ?? "")), cree: Date.parse(String(e.created_at ?? "")) || 0,
      texte: texte.toLowerCase(), mots: new Set(mots(texte)), sansNom: mots(String(e.title ?? "")).length === 0,
    };
  });
  const gardes: DateACaler[] = [];
  const vus: { mots: string[]; options: Creneau[] }[] = [];
  for (const r of reperes) {
    const options = r.options.filter((o) => o.jour > ici.jour || (o.jour === ici.jour && (!o.heure || o.heure > ici.heure)));
    if (!options.length) continue;
    const siens = mots(r.qui);
    const memeQui = (e: (typeof agenda)[number]) => (!!r.email && e.texte.includes(r.email)) || siens.some((m) => e.mots.has(m));
    const vuLe = Date.parse(r.vuLe) || Infinity;
    const regle = agenda.some((e) =>
      options.some((o) => e.jour === o.jour && (memeQui(e) || (e.appel && e.sansNom && !!o.heure && e.heure === o.heure)))
      || (e.appel && e.jour >= ici.jour && e.cree >= vuLe && memeQui(e)));
    if (regle) continue;
    // Alfred a noté la même chose que le mail : une seule fois.
    if (vus.some((v) => v.mots.some((m) => siens.includes(m)) && v.options.some((a) => options.some((b) => a.jour === b.jour)))) continue;
    vus.push({ mots: siens, options });
    const { email: _email, ...reste } = r;
    gardes.push({
      ...reste,
      options: options.map((o) => {
        const pris = o.heure ? agenda.find((e) => e.jour === o.jour && /^\d{2}:\d{2}$/.test(e.heure) && Math.abs(minutesEntre(e.heure, o.heure)) < 60) : undefined;
        return pris ? { ...o, pris: pris.titre } : { ...o };
      }),
    });
  }
  return gardes.sort((a, b) => a.options[0].jour.localeCompare(b.options[0].jour)).slice(0, 10);
}
