/**
 * Travailler sans réseau : ce qu'on fait est gardé sur l'appareil, puis envoyé au retour du réseau
 * (Marc, 30/12/2026). Règles PURES, testées par `attente.test.ts` ; le rangement et l'envoi sont
 * dans `attenteDb.ts`, le branchement dans `supabase.ts`.
 *
 * Une écriture arrivée jusqu'ici est une requête de la base (« POST /rest/v1/todos », etc.). On la
 * garde telle quelle, avec ce que la base disait avant : au renvoi, si quelqu'un d'autre a changé
 * la même chose entre-temps, on ne l'écrase pas, on demande.
 *
 * Jamais gardés : l'argent (factures, versements), les signatures, les accès, les réglages de
 * l'agence et tout ce qui part vers quelqu'un (mail, message Instagram). Ceux-là échouent comme avant.
 */

export type Ligne = Record<string, unknown>;

/** Les tables où l'on peut travailler sans réseau : leur nom à l'écran et la colonne qui les nomme. */
export const TABLES_ATTENTE: Readonly<Record<string, { nom: string; titre: readonly string[] }>> = {
  todos: { nom: "Tâche", titre: ["text"] },
  ideas: { nom: "Idée", titre: ["text"] },
  events: { nom: "Rendez-vous", titre: ["title"] },
  contacts: { nom: "Contact", titre: ["person", "brand"] },
  prospects: { nom: "Piste", titre: ["brand"] },
  collabs: { nom: "Collab", titre: ["brand", "title"] },
  briefs: { nom: "Brief", titre: ["brand"] },
  gifting: { nom: "Gifting", titre: ["brand", "product"] },
  creators: { nom: "Fiche créateur", titre: ["name"] },
  messages: { nom: "Message", titre: ["body"] },
  creator_mail_notes: { nom: "Note", titre: ["body"] },
};

/** Colonnes qui touchent à l'argent, à l'identité ou aux accès : une écriture qui en contient une n'est jamais gardée. */
const COLONNE_INTERDITE = /^(commission|siren|siret|iban|bic|vat|tva|legal|bank|address|birth|email_login|user_id|role|agency_role|media_kit|ig_token|yt_token|tt_token)/;

/** Colonnes de rangement, posées par l'app ou la base : elles ne comptent pas comme un changement. */
const COLONNES_NEUTRES = new Set(["sort_order", "updated_at", "done_at", "done_by", "sync_source", "deleted_at", "assigned_at", "assigned_by", "created_at", "read_at", "last_contacted", "origine", "origine_detail"]);

/** Lignes ajoutées d'un coup : au-delà, c'est un import, il attend le réseau. */
const MAX_LIGNES = 50;

export type Genre = "ajout" | "modif" | "retrait";
/** Pourquoi une écriture gardée attend une réponse de la personne. */
export type Souci = "conflit" | "disparu" | "refus";

export type Operation = {
  /** Rang dans la file (horodatage puis compteur) : l'ordre du renvoi. */
  id: string;
  uid: string;
  table: string;
  genre: Genre;
  /** Chemin et filtres de la requête, sans l'adresse du serveur. */
  chemin: string;
  corps: Ligne | Ligne[] | null;
  /** Les lignes touchées. */
  cibles: string[];
  /** Ce que la base disait avant, ligne par ligne (seulement les colonnes changées, si on les connaît). */
  avant: Record<string, Ligne>;
  /** Le nom de la chose, pour la liste de ce qui attend. */
  titre: string;
  at: number;
  souci?: Souci;
  /** `conflit` : ce qu'il y a maintenant. */
  maintenant?: Ligne;
  /** `refus` : ce que la base a répondu, en clair pour le journal. */
  detail?: string;
};

export type Demande = { url: string; methode: string; corps: unknown; prefer: string; accept: string };
export type Ecriture = { table: string; genre: Genre; chemin: string; corps: Ligne | Ligne[] | null; cibles: string[]; accept: string; rend: boolean; colonnes: string[] | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const estLigne = (v: unknown): v is Ligne => !!v && typeof v === "object" && !Array.isArray(v);

/** La table d'une adresse de la base (« /rest/v1/todos »), ou null (fonction, autre service). */
export function tableDe(url: string): string | null {
  const m = /\/rest\/v1\/([a-z_]+)(?:\?|$)/.exec(url);
  return m ? m[1] : null;
}

/** Les lignes visées par « id=eq.… » ou « id=in.(…) » ; vide si la requête vise autrement. */
export function ciblesDe(params: URLSearchParams): string[] {
  const f = params.getAll("id");
  if (f.length !== 1) return [];
  const eq = /^eq\.(.+)$/.exec(f[0]);
  const lot = /^in\.\((.+)\)$/.exec(f[0]);
  const ids = eq ? [eq[1]] : lot ? lot[1].split(",").map((s) => s.replace(/^"|"$/g, "").trim()) : [];
  return ids.length && ids.length <= MAX_LIGNES && ids.every((i) => UUID.test(i)) ? ids : [];
}

/** Colonnes demandées en retour ; null : toutes (« * », ou une jointure qu'on ne découpe pas). */
export function colonnesDe(params: URLSearchParams): string[] | null {
  const s = params.get("select");
  if (!s || s.includes("*") || s.includes("(") || s.includes(":")) return null;
  return s.split(",").map((c) => c.trim()).filter(Boolean);
}

/**
 * Une écriture qu'on sait garder, ou null. Un ajout reçoit son identifiant ici, dès le premier essai :
 * renvoyé deux fois, il n'est créé qu'une.
 */
export function lireEcriture(d: Demande, nouvelId: () => string): Ecriture | null {
  const table = tableDe(d.url);
  if (!table || !(table in TABLES_ATTENTE)) return null;
  const u = new URL(d.url);
  const params = u.searchParams;
  const rend = /return=representation/.test(d.prefer);
  const base = { table, accept: d.accept, rend, colonnes: colonnesDe(params) };
  const permis = (l: Ligne) => !Object.keys(l).some((k) => COLONNE_INTERDITE.test(k));

  if (d.methode === "POST") {
    if (/resolution=/.test(d.prefer)) return null; // upsert : ses règles de fusion sont celles de la base
    const lignes = Array.isArray(d.corps) ? d.corps : [d.corps];
    if (!lignes.length || lignes.length > MAX_LIGNES || !lignes.every((l) => estLigne(l) && permis(l))) return null;
    // Créer un créateur ouvre des droits et des dossiers : jamais sans réseau.
    if (table === "creators") return null;
    const avecId = (lignes as Ligne[]).map((l) => (typeof l.id === "string" ? l : { ...l, id: nouvelId() }));
    const cols = params.get("columns");
    if (cols && !/(^|,)"?id"?(,|$)/.test(cols)) params.set("columns", `${cols},"id"`);
    return { ...base, genre: "ajout", chemin: u.pathname + u.search, corps: Array.isArray(d.corps) ? avecId : avecId[0], cibles: avecId.map((l) => String(l.id)) };
  }
  const cibles = ciblesDe(params);
  if (!cibles.length) return null;
  if (d.methode === "PATCH") {
    if (!estLigne(d.corps) || !permis(d.corps)) return null;
    return { ...base, genre: "modif", chemin: u.pathname + u.search, corps: d.corps, cibles };
  }
  if (d.methode === "DELETE") {
    if (table === "creators") return null;
    return { ...base, genre: "retrait", chemin: u.pathname + u.search, corps: null, cibles };
  }
  return null;
}

/** Les lignes écrites par une opération, telles qu'on les connaît après elle. */
export function lignesApres(e: { genre: Genre; corps: Ligne | Ligne[] | null; cibles: string[] }, connu: (id: string) => Ligne | null, maintenant: string): Ligne[] {
  if (e.genre === "ajout") return (Array.isArray(e.corps) ? e.corps : [e.corps ?? {}]).map((l) => ({ created_at: maintenant, ...l }));
  return e.cibles.map((id) => ({ ...(connu(id) ?? {}), ...(e.genre === "modif" ? (e.corps as Ligne) : {}), id }));
}

const choisir = (l: Ligne, cols: string[] | null): Ligne => (cols ? Object.fromEntries(cols.map((c) => [c, l[c] ?? null])) : l);

/** Ce que la base aurait répondu : la page continue comme si c'était écrit. */
export function corpsReponse(e: Pick<Ecriture, "genre" | "accept" | "rend" | "colonnes">, lignes: Ligne[]): { status: number; texte: string | null } {
  if (!e.rend) return { status: e.genre === "ajout" ? 201 : 204, texte: null };
  const rendues = lignes.map((l) => choisir(l, e.colonnes));
  const un = e.accept.includes("vnd.pgrst.object");
  return { status: e.genre === "ajout" ? 201 : 200, texte: JSON.stringify(un ? (rendues[0] ?? null) : rendues) };
}

const texte = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** « Envoyer le brief » : le nom de la chose, pris dans ce qu'on écrit, sinon dans ce qu'on en savait. */
export function titreDe(table: string, lignes: readonly Ligne[]): string {
  const cols = TABLES_ATTENTE[table]?.titre ?? [];
  for (const l of lignes) for (const c of cols) if (texte(l[c])) return texte(l[c]).slice(0, 80);
  return "";
}

/** Deux valeurs de la base sont-elles les mêmes ? Une date écrite autrement, un vide et un rien se valent. */
export function memeValeur(a: unknown, b: unknown): boolean {
  const vide = (v: unknown) => v === null || v === undefined || v === "";
  if (vide(a) || vide(b)) return vide(a) && vide(b);
  if (a === b) return true;
  if (typeof a === "object" || typeof b === "object") return JSON.stringify(trier(a)) === JSON.stringify(trier(b));
  if (String(a) === String(b)) return true;
  const date = /^\d{4}-\d{2}-\d{2}T/;
  return date.test(String(a)) && date.test(String(b)) && Date.parse(String(a)) === Date.parse(String(b));
}
function trier(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(trier);
  if (estLigne(v)) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, trier(v[k])]));
  return v;
}

/** Les colonnes qu'un autre a changées depuis, sur ce que cette modification écrit. Vide : on peut l'envoyer. */
export function colonnesEnConflit(op: Pick<Operation, "corps" | "avant">, id: string, actuel: Ligne): string[] {
  const avant = op.avant[id];
  if (!avant || !estLigne(op.corps)) return [];
  return Object.entries(op.corps)
    .filter(([k, voulu]) => !COLONNES_NEUTRES.has(k) && k in avant && k in actuel && !memeValeur(actuel[k], avant[k]) && !memeValeur(actuel[k], voulu))
    .map(([k]) => k);
}

/** Les colonnes à relire avant d'envoyer une modification. */
export function colonnesARelire(op: Pick<Operation, "corps">): string[] {
  return estLigne(op.corps) ? ["id", ...Object.keys(op.corps).filter((k) => k !== "id" && !COLONNES_NEUTRES.has(k))] : ["id"];
}

/**
 * Range une nouvelle opération dans la file, au plus court :
 * - deux modifications de suite de la même ligne n'en font qu'une (cocher puis décocher) ;
 * - effacer ce qu'on vient d'ajouter sans réseau : il n'y a plus rien à envoyer.
 */
export function empiler(file: readonly Operation[], op: Operation): { ajouter: Operation | null; retirer: string[] } {
  const memes = file.filter((o) => o.table === op.table && o.cibles.some((c) => op.cibles.includes(c)));
  const dernier = memes[memes.length - 1];
  if (op.genre === "retrait") {
    const ajout = memes.find((o) => o.genre === "ajout" && o.cibles.length === 1 && op.cibles.length === 1);
    if (ajout) return { ajouter: null, retirer: memes.filter((o) => o.cibles.length === 1).map((o) => o.id) };
  }
  if (op.genre === "modif" && dernier?.genre === "modif" && !dernier.souci && dernier.chemin === op.chemin && file[file.length - 1]?.id === dernier.id) {
    const avant = Object.fromEntries(op.cibles.map((c) => [c, { ...(op.avant[c] ?? {}), ...(dernier.avant[c] ?? {}) }]));
    return { ajouter: { ...op, id: dernier.id, corps: { ...(dernier.corps as Ligne), ...(op.corps as Ligne) }, avant, titre: op.titre || dernier.titre }, retirer: [] };
  }
  return { ajouter: op, retirer: [] };
}

/** Une liste lue avant la coupure, avec ce qui attend par-dessus : rien de ce qu'on a fait ne disparaît de l'écran. */
export function superposer(table: string, liste: readonly Ligne[], file: readonly Operation[], params?: URLSearchParams): Ligne[] {
  const ops = file.filter((o) => o.table === table && !o.souci);
  if (!ops.length) return liste as Ligne[];
  let out = [...liste];
  for (const o of ops) {
    if (o.genre === "retrait") out = out.filter((l) => !o.cibles.includes(String(l.id)));
    else if (o.genre === "modif") out = out.map((l) => (o.cibles.includes(String(l.id)) ? { ...l, ...(o.corps as Ligne) } : l));
    else {
      const la = new Set(out.map((l) => String(l.id)));
      const neuves = (Array.isArray(o.corps) ? o.corps : [o.corps ?? {}]).filter((l) => !la.has(String(l.id)) && passeFiltres(l, params));
      // Les mêmes colonnes que les autres lignes : une page peut compter sur leur présence.
      const vide = Object.fromEntries(Object.keys(liste[0] ?? {}).map((k) => [k, null]));
      out.push(...neuves.map((l) => ({ ...vide, created_at: new Date(o.at).toISOString(), ...l })));
    }
  }
  // Un rendez-vous supprimé garde sa ligne dans la base (`deleted`) : il ne s'affiche plus.
  return table === "events" ? out.filter((l) => l.deleted !== true) : out;
}

/** Une ligne ajoutée passe-t-elle les filtres simples de la liste (« creator=eq.Nina ») ? Les autres filtres ne l'écartent pas. */
export function passeFiltres(l: Ligne, params?: URLSearchParams): boolean {
  if (!params) return true;
  for (const [k, v] of params) {
    const eq = /^eq\.(.*)$/.exec(v);
    if (eq && k in l && String(l[k]) !== eq[1]) return false;
  }
  return true;
}

/** Ce que répond la base à un renvoi. `coupure` : on garde tout et on réessaie plus tard. */
export type Verdict = "fait" | "coupure" | "refus" | { sansColonne: string };

export function verdict(status: number, corps: { code?: unknown; message?: unknown } | null, genre: Genre): Verdict {
  if (status >= 200 && status < 300) return "fait";
  const code = String(corps?.code ?? "");
  const message = String(corps?.message ?? "");
  // Déjà créé par un premier envoi dont la réponse s'était perdue.
  if (genre === "ajout" && (status === 409 || code === "23505") && /_pkey/.test(message)) return "fait";
  if (status === 401 || status === 408 || status === 425 || status === 429 || status >= 500) return "coupure";
  // Colonne pas encore en ligne : l'app sait s'en passer, ici aussi.
  const col = /Could not find the '(\w+)' column/.exec(message)?.[1] ?? /column "?(?:\w+\.)?(\w+)"? .*does not exist/.exec(message)?.[1];
  if (col && (code === "PGRST204" || code === "42703")) return { sansColonne: col };
  return "refus";
}

/** Une réponse du serveur qui veut dire « injoignable » (panne, passerelle) : on garde l'écriture. */
export const serveurInjoignable = (status: number): boolean => (status >= 502 && status <= 504) || (status >= 520 && status <= 524);

/** Combien de choses attendent (une ligne modifiée trois fois compte une fois). */
export function compter(file: readonly Operation[]): { attente: number; soucis: number } {
  const cle = (o: Operation) => o.cibles.map((c) => `${o.table}:${c}`);
  return {
    attente: new Set(file.filter((o) => !o.souci).flatMap(cle)).size,
    soucis: file.filter((o) => o.souci).length,
  };
}

/** Une valeur en mots, pour montrer « le tien » et « l'autre » côte à côte. */
export function enMots(v: unknown): string {
  if (v === null || v === undefined || v === "") return "Rien";
  if (typeof v === "boolean") return v ? "Oui" : "Non";
  if (typeof v === "object") return "Contenu modifié";
  return texte(String(v)).slice(0, 120);
}
