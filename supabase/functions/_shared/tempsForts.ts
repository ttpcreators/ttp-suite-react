// ============================================================================
// _shared/tempsForts.ts : les temps forts de l'année, LA seule liste (logique PURE).
// ----------------------------------------------------------------------------
// Liste validée par Marc le 16/12/2026. On propose les créateurs six à huit semaines avant :
// la fenêtre s'ouvre 56 jours avant la date et se ferme 42 jours avant. Lue par la page
// Aujourd'hui (« À anticiper », src/lib/anticipation.ts) et par Alfred (outil `strategie`).
//
// Dates : fixes, calculées (fêtes des mères et des pères, Black Friday), ou relevées chaque
// année (DATES_RELEVEES). Une course sans date relevée ressort « date à vérifier », avec une
// fenêtre large : jamais de date inventée. Testé par tempsForts.test.ts.
// ============================================================================

export const JOURS_AVANT_DEBUT = 56;
export const JOURS_AVANT_FIN = 42;

type Releve = { date: string; fin?: string };
/**
 * Dates à relever chaque année. Été et rentrée : calendrier scolaire (service-public.gouv.fr).
 * Courses : marathon de Paris le 4 avril 2027, HYROX Paris (Grand Palais) du 8 au 12.
 * `fin` : début du dernier événement du groupe, d'où se compte la fermeture.
 */
const DATES_RELEVEES: Record<string, Record<number, Releve>> = {
  courses: { 2027: { date: "2027-04-04", fin: "2027-04-08" } },
  ete: { 2027: { date: "2027-07-03" } },
  rentree: { 2027: { date: "2027-09-02" } },
};

const iso = (d: Date) => d.toISOString().slice(0, 10);
const jourDe = (a: number, m: number, j: number) => new Date(Date.UTC(a, m - 1, j));
export function decale(jour: string, n: number): string {
  const [a, m, j] = jour.split("-").map(Number);
  return iso(jourDe(a, m, j + n));
}
/** Le n-ième jour de semaine du mois (0 dimanche … 6 samedi). */
function nieme(a: number, m: number, semaine: number, n: number): string {
  const decalage = (semaine - jourDe(a, m, 1).getUTCDay() + 7) % 7;
  return iso(jourDe(a, m, 1 + decalage + 7 * (n - 1)));
}
/** Dimanche de Pâques (calendrier grégorien). */
export function paques(a: number): string {
  const g = a % 19, s = Math.floor(a / 100), r = a % 100;
  const h = (19 * g + s - Math.floor(s / 4) - Math.floor((s - Math.floor((s + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (s % 4) + 2 * Math.floor(r / 4) - h - (r % 4)) % 7;
  const m = Math.floor((g + 11 * h + 22 * l) / 451);
  const x = h + l - 7 * m + 114;
  return iso(jourDe(a, Math.floor(x / 31), (x % 31) + 1));
}
/** Dernier dimanche de mai, ou premier de juin si c'est la Pentecôte. */
export function feteDesMeres(a: number): string {
  const dernier = decale(nieme(a, 6, 0, 1), -7);
  return dernier === decale(paques(a), 49) ? nieme(a, 6, 0, 1) : dernier;
}
/** Lendemain du quatrième jeudi de novembre. */
export const blackFriday = (a: number): string => decale(nieme(a, 11, 4, 4), 1);

type Regle = {
  cle: string;
  nom: string;
  /** Types de marques à démarcher. */
  marques: string;
  /** Date fixe ou calculée ; sert aussi de secours quand l'année n'est pas relevée. */
  date?: (a: number) => string;
  /** Sans date : période habituelle, pour une fenêtre large « date à vérifier ». */
  habituel?: (a: number) => [string, string];
};

const REGLES: Regle[] = [
  { cle: "resolutions", nom: "Résolutions de janvier", marques: "sport, nutrition, bien-être", date: (a) => `${a}-01-01` },
  { cle: "saint-valentin", nom: "Saint-Valentin", marques: "beauté, bijoux, lingerie, couple", date: (a) => `${a}-02-14` },
  { cle: "printemps", nom: "Printemps beauté", marques: "beauté, soin", date: (a) => `${a}-03-20` },
  { cle: "courses", nom: "Marathon de Paris et HYROX Paris", marques: "sport, nutrition, récupération", habituel: (a) => [`${a}-04-01`, `${a}-04-15`] },
  { cle: "fete-des-meres", nom: "Fête des mères", marques: "beauté, bijoux, cadeaux", date: feteDesMeres },
  { cle: "fete-des-peres", nom: "Fête des pères", marques: "sport, soin homme, cadeaux", date: (a) => nieme(a, 6, 0, 3) },
  { cle: "ete", nom: "Été", marques: "solaire, voyage, mode, sport", date: (a) => `${a}-07-01` },
  { cle: "rentree", nom: "Rentrée", marques: "sport, organisation, mode, nutrition", date: (a) => `${a}-09-01` },
  { cle: "black-friday", nom: "Black Friday", marques: "marques qui vendent en ligne", date: blackFriday },
  { cle: "noel", nom: "Noël (campagnes dès le 1er décembre)", marques: "cadeaux, beauté, jouets, calendriers de l'Avent", date: (a) => `${a}-12-01` },
];

export type TempsFort = {
  /** Stable d'une lecture à l'autre : « saint-valentin:2027 ». */
  id: string;
  nom: string;
  marques: string;
  /** Date de l'événement ; null : pas encore relevée pour cette année. */
  date: string | null;
  /** Fenêtre où l'on envoie les propositions (inclus). */
  du: string;
  au: string;
};

/** Les temps forts d'une année, dans l'ordre. */
export function tempsFortsDe(annee: number): TempsFort[] {
  return REGLES.map((r) => {
    const releve = DATES_RELEVEES[r.cle]?.[annee];
    const date = releve?.date ?? r.date?.(annee) ?? null;
    const [debut, fin] = date ? [date, releve?.fin ?? date] : r.habituel!(annee);
    return { id: `${r.cle}:${annee}`, nom: r.nom, marques: r.marques, date, du: decale(debut, -JOURS_AVANT_DEBUT), au: decale(fin, -JOURS_AVANT_FIN) };
  }).sort((a, b) => a.du.localeCompare(b.du));
}

/**
 * Temps forts dont la fenêtre est ouverte le jour donné, ou s'ouvre dans `avance` jours au
 * plus ; celui qui se ferme le plus tôt d'abord.
 */
export function tempsFortsOuverts(jour: string, avance = 0): TempsFort[] {
  const a = Number(jour.slice(0, 4));
  const limite = decale(jour, avance);
  return [...tempsFortsDe(a), ...tempsFortsDe(a + 1)].filter((t) => t.du <= limite && t.au >= jour).sort((x, y) => x.au.localeCompare(y.au));
}

/** Le prochain temps fort dont la fenêtre n'est pas encore ouverte. */
export function prochainTempsFort(jour: string): TempsFort {
  const a = Number(jour.slice(0, 4));
  return [...tempsFortsDe(a), ...tempsFortsDe(a + 1)].filter((t) => t.du > jour).sort((x, y) => x.du.localeCompare(y.du))[0];
}

const fr = (jour: string) => {
  const [a, m, j] = jour.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "long" }).format(jourDe(a, m, j)).replace(/^1 /, "1er ");
};
/** « Saint-Valentin, 14 février (beauté, bijoux…) : à proposer du 20 décembre au 3 janvier ». */
export const texteTempsFort = (t: TempsFort): string =>
  `${t.nom}, ${t.date ? fr(t.date) : "date à vérifier"} (${t.marques}) : à proposer du ${fr(t.du)} au ${fr(t.au)}`;
