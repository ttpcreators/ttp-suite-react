/**
 * Ne relire que ce qui a changé (Marc, 30 déc. 2026 : « l'app est lente »).
 *
 * L'app se remet à jour toutes les 10 secondes et à chaque retour. Avant, elle relisait alors une
 * soixantaine de listes d'un coup : le serveur s'engorgeait, et une lecture de 0,1 s en prenait 2 ou
 * 3. Maintenant, elle demande d'abord les compteurs de la base (`compteurs_tables` : un nombre par
 * table, qui bouge à chaque écriture). Une liste dont la table n'a pas bougé est resservie telle
 * quelle, sans réseau. Le reste part par petits groupes, jamais tout à la fois.
 *
 * Rien n'est supposé : sans compteur (fonction SQL absente, vue, liste jointe), on relit comme avant.
 * Une écriture de l'app oublie tout ce qui était gardé. Le jeton de connexion fait partie de la clé :
 * une réponse ne sert jamais à un autre compte. Rien n'est écrit sur l'appareil.
 *
 * Aucune dépendance à l'app : l'envoi, l'heure et les compteurs sont donnés (tests).
 */

/** Une valeur par table (« public.todos »), différente dès que la table a été écrite. */
export type Compteurs = Readonly<Record<string, string>>;

type Reponse = { status: number; statusText: string; entetes: [string, string][]; texte: string | null };
type Gardee = { r: Reponse; compteurs: Compteurs; tables: string[]; poids: number; lueA: number };

/** Lectures envoyées en même temps, au plus. */
export const EN_MEME_TEMPS = 8;
/** Des compteurs plus vieux que cela sont redemandés avant de resservir une liste. */
const COMPTEURS_FRAIS_MS = 4000;
/** Compteurs refusés (fonction absente, erreur) : on ne les redemande pas avant. */
const PAUSE_MS = 5 * 60_000;
/** Place prise en mémoire, au plus (caractères). */
const PLAFOND = 16_000_000;
/** Une date « depuis… » plus vieille que cela s'arrondit à l'heure : la même liste se redemande à l'identique. */
const RECENT_MS = 20 * 3_600_000;

/**
 * Ce qu'un compte a le droit de voir dans une table dépend parfois d'une autre : les étapes d'une collab
 * suivent le créateur de la collab. Si l'autre bouge, la liste est relue. Recopié des règles d'accès de
 * SETUP.sql ; `lecturesRegles.test.ts` refuse un oubli.
 */
export const DEPEND_DE: Readonly<Record<string, readonly string[]>> = {
  "public.activity_events": ["public.todos", "public.ideas", "public.briefs", "public.documents", "public.creators"],
  "public.collab_steps": ["public.collabs"],
  "public.ig_connexions": ["public.creators"],
};
/** Le rôle et le nom du compte décident de tout ce qu'il voit (`is_agency()`, `my_creator()`). */
const COMPTE = "public.profiles";
/** Une liste n'est jamais resservie plus longtemps : une règle peut suivre l'heure (une tâche faite s'efface après 7 jours). */
const GARDE_MS = 10 * 60_000;

/** Des tables qui ne servent qu'à elles-mêmes : y écrire ne change aucune autre liste. */
const A_PART = new Set(["nav_seen", "today_marks", "error_log", "push_subscriptions"]);
/** Écrites sans arrêt sans rien changer à l'écran (l'heure de passage d'Alfred, les pages vues) : pas « du nouveau ». */
const BRUIT = new Set(["agent.agents", "public.nav_seen", "public.mcp_log"]);
/** Des fonctions de la base qui ne font que lire. */
const FONCTIONS_LECTURE = new Set(["compteurs_tables", "taches_personnes", "liens_drive", "is_founder", "creator_echeances", "creator_discussions", "creator_mails_envoyes", "connexions_claude", "agency_accounts", "freelances_liste", "suivi_bilan", "lit_appels", "chercher_appels"]);

/** Des fonctions du serveur (Edge Functions) qui n'écrivent dans aucune liste de l'app. */
const SERVEUR_LECTURE = new Set(["gmail-thread", "gmail-history", "mail-photos", "creator-history", "creator-report", "debrief-history", "carte-vendredi", "report-error", "google-status", "envoi"]);

const REST = "/rest/v1/";

/** « public.todos » pour une lecture d'une seule table ; null : une vue jointe, une fonction, autre chose. */
export function tableLue(url: string, profil: string | null): string | null {
  const m = /\/rest\/v1\/([a-z_0-9]+)(?:\?(.*))?$/.exec(url);
  if (!m) return null;
  // « select=id,creator(name) » lit aussi une autre table : on ne la suit pas.
  const select = new URLSearchParams(m[2] ?? "").get("select") ?? "";
  return select.includes("(") ? null : `${profil || "public"}.${m[1]}`;
}

/** « créé depuis 7 jours », à la milliseconde, donnait une adresse différente à chaque fois. */
export function arrondirDepuis(url: string, maintenant: number): string {
  return url.replace(/(gte\.)(\d{4}-\d\d-\d\dT\d\d)(:|%3A)(\d\d)(?::|%3A)(\d\d(?:\.\d+)?)Z/gi, (tout, avant: string, heure: string, sep: string, min: string, sec: string) => {
    const t = Date.parse(`${heure}:${min}:${sec}Z`);
    return Number.isFinite(t) && t < maintenant - RECENT_MS ? `${avant}${heure}${sep}00${sep}00Z` : tout;
  });
}

/** Ce qu'une écriture oblige à oublier : rien, une table, ou tout (un déclencheur peut écrire ailleurs). */
export function aOublier(url: string): "rien" | "tout" | { table: string } {
  const f = /\/functions\/v1\/([a-z-]+)/.exec(url);
  if (f) return SERVEUR_LECTURE.has(f[1]) ? "rien" : "tout";
  const m = /\/rest\/v1\/(rpc\/)?([a-z_0-9]+)/.exec(url);
  if (!m) return "rien";
  if (m[1]) return FONCTIONS_LECTURE.has(m[2]) ? "rien" : "tout";
  return A_PART.has(m[2]) ? { table: `public.${m[2]}` } : "tout";
}

const adresse = (i: RequestInfo | URL): string => (typeof i === "string" ? i : i instanceof URL ? i.href : i.url);
const copie = (r: Reponse): Response => new Response(r.texte, { status: r.status, statusText: r.statusText, headers: r.entetes });
const SANS_CORPS = new Set([101, 204, 205, 304]);

export type Lectures = {
  fetch: typeof fetch;
  /** Quelque chose a-t-il été écrit dans une table que l'app lit, depuis la dernière fois ? null : on ne sait pas (sans compteurs). */
  duNouveau: () => Promise<boolean | null>;
  /** Tout oublier : « tirer pour actualiser ». */
  oublier: () => void;
  /** Un autre compte, ou une connexion : on repart de zéro, compteurs compris. */
  repartir: () => void;
};

export function creerLectures(b: { envoyer: typeof fetch; compteurs: () => Promise<Compteurs | null>; maintenant?: () => number }): Lectures {
  const heure = b.maintenant ?? Date.now;
  const gardees = new Map<string, Gardee>();
  const enCours = new Map<string, Promise<Reponse>>();
  const suivies = new Set<string>();
  let poids = 0;
  /** Change à chaque écriture : une lecture partie avant ne se garde pas. */
  let tour = 0;

  // ── Les compteurs ──
  let derniers: Compteurs | null = null;
  let vusA = -Infinity;
  let demande: Promise<Compteurs | null> | null = null;
  let pause = 0;
  let annonces: Compteurs | null = null;
  /** Change avec le compte : une réponse partie avant ne compte plus. */
  let serie = 0;

  const compteurs = (): Promise<Compteurs | null> => {
    const t = heure();
    if (derniers && t - vusA < COMPTEURS_FRAIS_MS) return Promise.resolve(derniers);
    if (t < pause) return Promise.resolve(null);
    const maSerie = serie;
    demande ??= b
      .compteurs()
      .catch(() => null)
      .then((c) => {
        if (maSerie !== serie) return null;
        demande = null;
        derniers = c;
        annonces ??= c; // l'ouverture vient de tout lire : « du nouveau » se compte à partir d'ici
        vusA = heure();
        if (!c) pause = heure() + PAUSE_MS;
        return c;
      });
    return demande;
  };

  // ── La file ──
  let partis = 0;
  const file: (() => void)[] = [];
  const place = (): Promise<void> => {
    if (partis < EN_MEME_TEMPS) {
      partis++;
      return Promise.resolve();
    }
    return new Promise((r) => file.push(r));
  };
  const liberer = () => {
    const suivant = file.shift();
    if (suivant) suivant();
    else partis--;
  };

  const retirer = (cle: string) => {
    const g = gardees.get(cle);
    if (!g) return;
    gardees.delete(cle);
    poids -= g.poids;
  };
  const garder = (cle: string, g: Gardee) => {
    retirer(cle);
    if (g.poids > PLAFOND / 4) return;
    gardees.set(cle, g);
    poids += g.poids;
    for (const k of gardees.keys()) {
      if (poids <= PLAFOND) break;
      retirer(k);
    }
  };
  const oublier = () => {
    tour++;
    gardees.clear();
    enCours.clear();
    poids = 0;
  };

  async function envoyer(cle: string, tables: string[] | null, url: string, init?: RequestInit): Promise<Reponse> {
    await place();
    try {
      // Les compteurs d'AVANT l'envoi : si la table bouge pendant la lecture, elle sera relue.
      const avant = derniers;
      const monTour = tour;
      const res = await b.envoyer(url, init);
      const texte = init?.method === "HEAD" || SANS_CORPS.has(res.status) ? null : await res.text();
      const r: Reponse = { status: res.status, statusText: res.statusText, entetes: [...res.headers.entries()], texte };
      if (res.ok && avant && tables?.every((t) => avant[t] !== undefined) && monTour === tour) garder(cle, { r, compteurs: avant, tables, poids: texte?.length ?? 0, lueA: heure() });
      return r;
    } finally {
      liberer();
    }
  }

  const lire = async (urlBrute: string, methode: string, init?: RequestInit): Promise<Response> => {
    const url = arrondirDepuis(urlBrute, heure());
    const h = new Headers(init?.headers);
    const cle = [methode, url, ...["authorization", "accept", "accept-profile", "prefer", "range"].map((n) => h.get(n) ?? "")].join("\n");
    const table = tableLue(url, h.get("accept-profile"));
    const tables = table ? [table, ...(DEPEND_DE[table] ?? []), COMPTE] : null;
    tables?.forEach((t) => suivies.add(t));

    const g = gardees.get(cle);
    if (g) {
      const c = await compteurs();
      // Relu après l'attente : une écriture a pu tout oublier entre-temps.
      if (gardees.get(cle) === g) {
        if (c && heure() - g.lueA < GARDE_MS && g.tables.every((t) => c[t] !== undefined && c[t] === g.compteurs[t])) {
          gardees.delete(cle);
          gardees.set(cle, g); // la dernière servie part la dernière
          return copie(g.r);
        }
        retirer(cle);
      }
    } else if (!derniers) void compteurs();

    let p = enCours.get(cle);
    if (!p) {
      p = envoyer(cle, tables, url, init).finally(() => {
        if (enCours.get(cle) === p) enCours.delete(cle);
      });
      enCours.set(cle, p);
    }
    return copie(await p);
  };

  return {
    fetch: async (input, init) => {
      const url = adresse(input);
      const methode = (init?.method ?? "GET").toUpperCase();
      if (methode === "GET" || methode === "HEAD" || methode === "OPTIONS") {
        // Une requête toute faite, ou qu'on peut couper en route : elle n'est pas partagée.
        const simple = url.includes(REST) && methode !== "OPTIONS" && !(typeof input === "object" && "method" in input) && !init?.signal;
        return simple ? lire(url, methode, init) : b.envoyer(input, init);
      }
      const quoi = aOublier(url);
      const faire = () => {
        if (quoi === "tout") oublier();
        else if (quoi !== "rien") for (const [k, g] of gardees) if (g.tables.includes(quoi.table)) retirer(k);
      };
      faire();
      try {
        return await b.envoyer(input, init);
      } finally {
        faire(); // ce qui a été lu pendant l'écriture a pu voir l'ancien état
      }
    },
    duNouveau: async () => {
      const c = await compteurs();
      if (!c) return null;
      const avant = annonces;
      annonces = c;
      return !avant || [...suivies].some((t) => !BRUIT.has(t) && avant[t] !== c[t]);
    },
    oublier,
    repartir: () => {
      oublier();
      serie++;
      demande = null;
      derniers = annonces = null;
      vusA = -Infinity;
      pause = 0;
    },
  };
}
