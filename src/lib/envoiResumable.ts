/**
 * Envoi « résumable » d'un gros fichier vers Supabase Storage (protocole TUS 1.0.0), logique
 * PURE testée par envoiResumable.test.ts. Le réseau passe par un transport injecté
 * (`envoiResumableXhr.ts` dans l'app, un faux serveur dans les tests).
 *
 * Pourquoi : une vidéo filmée au téléphone partait en un seul envoi ; au moindre trou de réseau
 * (4G, métro), tout était perdu. Ici le fichier part par morceaux de 6 Mo exactement (taille
 * imposée par Supabase). Quand un morceau échoue, on attend un peu, on demande au serveur où il
 * en est (HEAD), puis on repart de là. Le compteur d'essais repart à zéro dès qu'un morceau
 * passe. Hors ligne, on s'arrête tout de suite : l'appelant met l'envoi en pause et le reprend
 * plus tard avec l'adresse rendue (`url`), sans renvoyer ce qui est déjà arrivé.
 *
 * Contrat Supabase (docs « Resumable uploads ») : point d'entrée
 * `<projet>/storage/v1/upload/resumable`, en-têtes `authorization: Bearer <jeton>` et
 * `x-upsert`, métadonnées `bucketName`, `objectName`, `contentType`, `cacheControl`. Les règles
 * RLS et la limite de taille du bucket s'appliquent comme pour un envoi normal (refus dès la
 * création si le fichier est trop gros).
 */

/** Taille d'un morceau : 6 Mo exactement (Supabase refuse une autre taille, sauf le dernier). */
export const TUS_MORCEAU = 6 * 1024 * 1024;

/** Attentes avant chaque nouvel essai (5 essais, environ 40 s au total). */
export const DELAIS_REESSAI: readonly number[] = [1000, 3000, 5000, 10000, 20000];

/**
 * Envoi en pause : nouvel essai automatique toutes les 25 s. Sur iPhone, `navigator.onLine`
 * reste presque toujours vrai (métro, 4G sans données, réseau très faible) : l'événement
 * « online » ne vient alors jamais, et l'envoi ne repartirait pas tout seul sans ce minuteur.
 */
export const RELANCE_PAUSE_MS = 25_000;

/** Relancer seul un envoi en pause : il ne tourne pas déjà, et le téléphone ne se dit pas hors ligne. */
export function peutRelancerSeul(o: { enCours: boolean; enLigne?: boolean | null }): boolean {
  return !o.enCours && o.enLigne !== false;
}

/** Au-delà d'un morceau, l'envoi passe par morceaux ; en dessous, l'envoi signé en une fois suffit. */
export function utiliserResumable(taille: number): boolean {
  return taille > TUS_MORCEAU;
}

/** Point d'entrée de l'envoi résumable du projet Supabase. */
export function endpointResumable(supabaseUrl: string): string {
  return `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/upload/resumable`;
}

/** Base64 d'un texte en UTF-8 (les métadonnées TUS sont en base64). */
export function base64Utf8(s: string): string {
  const octets = new TextEncoder().encode(s);
  let bin = "";
  for (const o of octets) bin += String.fromCharCode(o);
  return btoa(bin);
}

/** En-tête `Upload-Metadata` : « clé base64(valeur) » séparés par des virgules. */
export function metadonneesTus(meta: Record<string, string>): string {
  return Object.entries(meta)
    .map(([k, v]) => `${k} ${base64Utf8(v)}`)
    .join(",");
}

/**
 * Adresse de l'envoi créé, lue dans l'en-tête `Location` (absolue ou relative au point
 * d'entrée). Une page en https ne peut pas parler en http : même hôte en http → https.
 */
export function urlResumable(location: string | null | undefined, endpoint: string): string | null {
  const brut = String(location ?? "").trim();
  if (!brut) return null;
  try {
    const u = new URL(brut, endpoint);
    const base = new URL(endpoint);
    if (base.protocol === "https:" && u.protocol === "http:" && u.host === base.host) u.protocol = "https:";
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** En-tête `Upload-Offset` : un entier positif, sinon null. */
export function lireOffset(v: string | null | undefined): number | null {
  const s = String(v ?? "").trim();
  return /^\d+$/.test(s) ? Number(s) : null;
}

/**
 * Faut-il réessayer après cette réponse ? Oui sans réponse (0 : réseau coupé, délai dépassé),
 * pour une erreur du serveur (5xx), un décalage (409), un envoi verrouillé (423) ou trop de
 * demandes (429). Non pour les autres refus (413 trop gros, 415 type, 401/403 droits…).
 */
export function doitReessayer(status: number): boolean {
  return status === 0 || status >= 500 || status === 409 || status === 423 || status === 429;
}

/**
 * Le fichier existe déjà à ce chemin (« Duplicate », « The resource already exists ») : après
 * une réponse perdue sur le dernier morceau, c'est NOTRE envoi qui a fini (chemin unique, dans
 * le dossier du compte). Supabase le dit en 409, ou en 400 avec `statusCode` « 409 ».
 */
export function estDoublon(status: number, corps: string): boolean {
  if (status === 409) return true;
  const c = String(corps ?? "");
  return /"statusCode"\s*:\s*"?409"?/.test(c) || /duplicate|already exists/i.test(c);
}

/** Même chose pour une erreur de la librairie Supabase (StorageApiError : status, statusCode, error, message). */
export function estDoublonErreur(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: unknown; statusCode?: unknown; error?: unknown; message?: unknown };
  if (String(e.statusCode ?? "") === "409" || Number(e.status) === 409) return true;
  return /duplicate|already exists/i.test(`${String(e.error ?? "")} ${String(e.message ?? "")}`);
}

/** Type d'un fichier pour le stockage : le sien, sinon d'après l'extension (vidéo de l'iPhone sans type). */
const TYPE_DE_EXT: Record<string, string> = {
  mp4: "video/mp4", mov: "video/quicktime", m4v: "video/x-m4v", webm: "video/webm",
  jpg: "image/jpeg", jpeg: "image/jpeg", jfif: "image/jpeg", png: "image/png", webp: "image/webp",
  gif: "image/gif", avif: "image/avif", heic: "image/heic", heif: "image/heif",
  pdf: "application/pdf", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", aac: "audio/aac",
};
export function typeFichier(f: { name?: string | null; type?: string | null }): string {
  const t = String(f.type ?? "").trim();
  if (t) return t;
  const nom = String(f.name ?? "");
  const ext = nom.includes(".") ? (nom.split(".").pop() ?? "").toLowerCase() : "";
  return TYPE_DE_EXT[ext] ?? "application/octet-stream";
}

/** Réponse du serveur, telle que le transport la rend (statut 0 : pas de réponse). */
export type ReponseTus = { status: number; offset: number | null; location: string | null; corps: string };

/** Les trois demandes du protocole. Le transport ajoute lui-même les en-têtes (jeton, version). */
export interface TransportTus {
  /** POST : crée l'envoi (taille + métadonnées), rend `Location`. */
  creer(taille: number, metadonnees: string): Promise<ReponseTus>;
  /** PATCH : envoie les octets [debut, fin[ à partir de `debut`, rend le nouvel `Upload-Offset`. */
  envoyer(url: string, debut: number, fin: number, onOctets: (n: number) => void): Promise<ReponseTus>;
  /** HEAD : où en est le serveur (`Upload-Offset`). */
  position(url: string): Promise<ReponseTus>;
}

export type OptionsTus = {
  taille: number;
  metadonnees: string;
  /** Point d'entrée, pour lire un `Location` relatif. */
  endpoint: string;
  transport: TransportTus;
  /** Reprise d'un envoi déjà créé (rendu par un échec précédent) : on part de là où il en est. */
  url?: string | null;
  morceau?: number;
  delais?: readonly number[];
  attendre?: (ms: number) => Promise<void>;
  enLigne?: () => boolean;
  /** Octets arrivés (pour la barre de progression). */
  onAvance?: (octets: number) => void;
  /** Un essai va être refait après `delai` ms (pour afficher « nouvel essai… »). */
  onReessai?: (essai: number, delai: number) => void;
  /** Un envoi vient d'être créé sur le serveur (au départ, ou recréé après sa perte) : son
   *  adresse, gardée sur l'appareil pour reprendre après une fermeture de l'app (envoiInterrompu.ts). */
  onUrl?: (url: string) => void;
};

export type ResultatTus =
  | { ok: true; url: string | null }
  | {
      ok: false;
      /** Dernière réponse : statut (0 = réseau) et corps, pour `raisonEchecEnvoi`. */
      status: number;
      corps: string;
      /** Adresse de l'envoi à reprendre plus tard (null : rien n'a été créé). */
      url: string | null;
      /** Octets confirmés par le serveur. */
      envoye: number;
      /** Échec avant toute création d'envoi (l'appelant peut tenter l'envoi classique). */
      creation: boolean;
    };

const attendreParDefaut = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const enLigneParDefaut = () => (typeof navigator === "undefined" ? true : navigator.onLine !== false);
const ok2xx = (s: number) => s >= 200 && s < 300;
/** Au plus 2 nouvelles créations quand le serveur a perdu l'envoi (404, 410, 403 sur HEAD). */
const RECREATIONS_MAX = 2;

/** Envoie un fichier par morceaux, en reprenant après une coupure. */
export async function envoyerParMorceaux(o: OptionsTus): Promise<ResultatTus> {
  const morceau = o.morceau ?? TUS_MORCEAU;
  const delais = o.delais ?? DELAIS_REESSAI;
  const attendre = o.attendre ?? attendreParDefaut;
  const enLigne = o.enLigne ?? enLigneParDefaut;
  const { taille, transport } = o;

  let url: string | null = o.url ?? null;
  let offset = 0;
  let besoinPosition = !!url;
  // Une création a déjà été demandée pour ce chemin (ici ou avant la reprise) : un « doublon »
  // veut alors dire que notre envoi a fini.
  let dejaCree = !!url;
  let essais = 0;
  let recreations = 0;

  const echec = (rep: ReponseTus, creation: boolean): ResultatTus => ({
    ok: false,
    status: rep.status,
    corps: rep.corps,
    url,
    envoye: offset,
    creation: creation && !dejaCree,
  });

  for (;;) {
    let rep: ReponseTus;
    let creation = false;
    if (!url) {
      creation = true;
      rep = await transport.creer(taille, o.metadonnees);
      if (ok2xx(rep.status)) {
        const lu = urlResumable(rep.location, o.endpoint);
        if (!lu) return echec({ ...rep, status: 0 }, true);
        url = lu;
        dejaCree = true;
        offset = 0;
        besoinPosition = false;
        o.onUrl?.(lu);
        o.onAvance?.(0);
        continue;
      }
      if (dejaCree && estDoublon(rep.status, rep.corps)) {
        o.onAvance?.(taille);
        return { ok: true, url: null };
      }
    } else if (besoinPosition) {
      rep = await transport.position(url);
      if (ok2xx(rep.status) && rep.offset !== null && rep.offset <= taille) {
        offset = rep.offset;
        besoinPosition = false;
        o.onAvance?.(offset);
        continue;
      }
      if ((rep.status === 404 || rep.status === 410 || rep.status === 403) && recreations < RECREATIONS_MAX) {
        // Envoi perdu ou expiré côté serveur : on le recrée au même chemin, depuis le début.
        recreations += 1;
        url = null;
        offset = 0;
        besoinPosition = false;
        continue;
      }
    } else {
      if (offset >= taille) return { ok: true, url };
      const debut = offset;
      const fin = Math.min(debut + morceau, taille);
      rep = await transport.envoyer(url, debut, fin, (n) => o.onAvance?.(debut + Math.min(n, fin - debut)));
      if (ok2xx(rep.status)) {
        const nouvel = rep.offset ?? fin;
        if (nouvel > debut && nouvel <= taille) {
          offset = nouvel;
          essais = 0; // ça avance : les essais repartent à zéro
          o.onAvance?.(offset);
          continue;
        }
        // Réponse incohérente : on redemande la position, comme après une coupure.
        rep = { ...rep, status: 0 };
      }
    }
    // Échec : réessayer (après une attente, en redemandant la position) ou s'arrêter.
    if (!doitReessayer(rep.status) || !enLigne() || essais >= delais.length) return echec(rep, creation);
    const delai = delais[essais];
    essais += 1;
    o.onReessai?.(essais, delai);
    await attendre(delai);
    besoinPosition = !!url;
  }
}
