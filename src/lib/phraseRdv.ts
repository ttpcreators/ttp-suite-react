/*
 * Rendez-vous ou tâche écrits comme on parle (règles pures, testées) :
 * « Appel Maison Alba mardi 15h avec Léna » → mardi prochain, 15:00, Léna, type Call,
 * titre « Appel Maison Alba avec Léna ». Français et anglais (espace créateur).
 * Seuls la date et l'heure sortent du titre ; ce qui n'est pas reconnu reste tel quel.
 */

export type RdvLu = {
  title: string;
  /** "YYYY-MM-DD" (date locale), ou null si aucune date dans la phrase. */
  date: string | null;
  /** "HH:MM", ou null. */
  time: string | null;
  /** Créateur cité, tel qu'enregistré, ou null (personne, ou plusieurs du même prénom). */
  who: string | null;
  /** Type de rendez-vous de l'agenda, ou null. */
  type: string | null;
};

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MOIS: Record<string, number> = {
  janvier: 1, janv: 1, jan: 1, january: 1, fevrier: 2, fevr: 2, fev: 2, february: 2, feb: 2, mars: 3, march: 3,
  avril: 4, avr: 4, april: 4, apr: 4, mai: 5, may: 5, juin: 6, june: 6, juillet: 7, juil: 7, july: 7,
  aout: 8, august: 8, aug: 8, septembre: 9, sept: 9, september: 9, octobre: 10, oct: 10, october: 10,
  novembre: 11, nov: 11, november: 11, decembre: 12, dec: 12, december: 12,
};
const TYPES: [RegExp, string][] = [
  [/\b(tournage|shooting|shoot)\b/, "shoot"],
  [/\b(reunion|rdv|rendez-vous|meeting|point)\b/, "reunion"],
  [/\b(appel|appeler|call|visio)\b/, "call"],
  [/\b(vol|train|voyage|flight|trip)\b/, "voyage"],
  [/\b(deadline|livraison|rendu)\b/, "deadline"],
];

/** Même longueur que le texte d'origine : les positions trouvées servent à le couper. */
const plat = (s: string) =>
  Array.from(s, (c) => {
    const n = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[’‘`]/g, "'");
    return n.length === c.length ? n : c;
  }).join("");
const deux = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
const dans = (now: Date, n: number) => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));

/** Jour et mois : la prochaine fois qu'il arrive, sauf si l'année est écrite. */
function jourMois(now: Date, j: number, m: number, a?: string): string | null {
  const annee = a ? Number(a.length === 2 ? `20${a}` : a) : now.getFullYear();
  const le = (y: number) => {
    const d = new Date(y, m - 1, j);
    return d.getMonth() === m - 1 && d.getDate() === j ? d : null;
  };
  const d = le(annee);
  if (!d) return null;
  const passe = !a && d < new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const bon = passe ? le(annee + 1) : d;
  return bon ? iso(bon) : null;
}

const AVANT = "(^|[\\s,(])"; // début de mot, accents compris
const APRES = "(?=$|[\\s,.;:!?)])";
type Regle = [RegExp, (m: RegExpExecArray, now: Date) => string | null];
const r = (corps: string) => new RegExp(`${AVANT}(?:${corps})${APRES}`);

const DATES: Regle[] = [
  [r("apres[- ]demain"), (_, now) => dans(now, 2)],
  [r("aujourd'?hui|today|ce soir|tonight"), (_, now) => dans(now, 0)],
  [r("demain|tomorrow"), (_, now) => dans(now, 1)],
  [r("(?:dans|in) (\\d{1,2}) (jours?|days?|semaines?|weeks?)"), (m, now) => dans(now, Number(m[2]) * (/^(s|w)/.test(m[3]) ? 7 : 1))],
  [r("(?:le )?(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{4}|\\d{2}))?"), (m, now) => jourMois(now, Number(m[2]), Number(m[3]), m[4])],
  [r(`(?:(?:${[...JOURS, ...DAYS].join("|")}) )?(?:le |on )?(\\d{1,2})(?:er|st|nd|rd|th)? (${Object.keys(MOIS).join("|")})\\.?(?: (\\d{4}))?`), (m, now) => jourMois(now, Number(m[2]), MOIS[m[3]], m[4])],
  [r(`(?:on )?(${[...JOURS, ...DAYS].join("|")})(?: (prochain|next))?`), (m, now) => {
    const j = Math.max(JOURS.indexOf(m[2]), DAYS.indexOf(m[2]));
    return dans(now, (j - now.getDay() + 7) % 7 || 7);
  }],
];
const heure = (h: number, m: number) => (h < 24 && m < 60 ? `${deux(h)}:${deux(m)}` : null);
const HEURES: Regle[] = [
  [r("(?:a |at )?(\\d{1,2})(?::(\\d{2}))? ?(am|pm)"), (m) => (Number(m[2]) > 12 ? null : heure((Number(m[2]) % 12) + (m[4] === "pm" ? 12 : 0), Number(m[3] ?? 0)))],
  [r("(?:a |at )?(\\d{1,2}) ?h ?(\\d{2})?"), (m) => heure(Number(m[2]), Number(m[3] ?? 0))],
  [r("(?:a |at )?(\\d{1,2}):(\\d{2})"), (m) => heure(Number(m[2]), Number(m[3]))],
  [r("(?:a )?midi|(?:at )?noon"), () => "12:00"],
];

function prendre(texte: string, regles: Regle[], now: Date): { texte: string; valeur: string | null } {
  for (const [re, lire] of regles) {
    const m = re.exec(plat(texte));
    const valeur = m && lire(m, now);
    if (!m || !valeur) continue;
    const debut = m.index + m[1].length;
    return { texte: `${texte.slice(0, debut)} ${texte.slice(m.index + m[0].length)}`, valeur };
  }
  return { texte, valeur: null };
}

function quiEstCite(texte: string, roster: readonly { name: string }[]): string | null {
  const t = ` ${plat(texte).replace(/[^\p{L}\p{N}'-]+/gu, " ")} `;
  const noms = roster.map((c) => ({ name: c.name, n: plat(c.name).trim().replace(/\s+/g, " ") }));
  const entiers = noms.filter((c) => c.n && t.includes(` ${c.n} `));
  if (entiers.length) return entiers.length === 1 ? entiers[0].name : null;
  const prenoms = noms.filter((c) => c.n.split(" ")[0].length > 2 && t.includes(` ${c.n.split(" ")[0]} `));
  return prenoms.length === 1 ? prenoms[0].name : null;
}

export function lireRdv(phrase: string, roster: readonly { name: string }[] = [], now: Date = new Date()): RdvLu {
  const h = prendre(phrase, HEURES, now);
  const d = prendre(h.texte, DATES, now);
  const propre = d.texte.replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").replace(/([,;:])[,;:]+/g, "$1").replace(/^[\s,;:]+|[\s,;:]+$/g, "");
  const p = plat(phrase);
  return {
    // Une phrase qui n'est qu'une date garde ses mots : un titre vide ne s'enregistre pas.
    title: propre || phrase.trim(),
    date: d.valeur,
    time: h.valeur,
    who: quiEstCite(phrase, roster),
    type: TYPES.find(([re]) => re.test(p))?.[1] ?? null,
  };
}
