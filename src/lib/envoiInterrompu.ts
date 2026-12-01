/**
 * « Envoi interrompu » : reprendre l'envoi d'une vidéo après la FERMETURE de l'app (logique
 * PURE, testée par envoiInterrompu.test.ts ; l'appareil est passé en paramètre).
 *
 * L'envoi par morceaux (envoiResumable.ts) reprend après une coupure de réseau tant que l'app
 * reste ouverte. Si le créateur la ferme, le navigateur oublie le fichier. On garde donc sur
 * l'appareil le strict nécessaire pour reprendre : l'adresse de l'envoi sur le serveur (TUS),
 * le chemin choisi au départ, l'identité du fichier (nom, taille, date de modification) et la
 * mission (marque, collab). Jamais de jeton ni de contenu. En rouvrant l'app, il voit
 * « Envoi interrompu : <fichier> » ; il choisit le fichier à nouveau : si c'est le même,
 * l'envoi repart de là où il s'était arrêté, sinon il recommence au début.
 *
 * Effacé après la réussite, l'annulation, un échec définitif, la déconnexion (App.tsx), ou au
 * bout de 24 h : Supabase garde un envoi inachevé environ 24 h (au-delà, l'adresse ne sert plus).
 */

export const CLE_ENVOI_INTERROMPU = "ttp:envoi-interrompu";
/** Durée de vie d'un envoi inachevé chez Supabase. */
export const GARDE_REPRISE_MS = 24 * 60 * 60 * 1000;
/** L'onglet qui envoie redit qu'il est vivant toutes les 5 s… */
export const BATTEMENT_MS = 5_000;
/** … et un envoi sans signe de vie depuis 20 s est interrompu (un autre onglet ouvert ne le montre pas avant). */
export const SILENCE_MS = 20_000;

export type EnvoiInterrompu = {
  v: 1;
  /** Compte qui a lancé l'envoi (le chemin est dans SON dossier). */
  uid: string;
  /** Mission : marque affichée et collab du dépôt. */
  marque: string;
  collab: string | null;
  /** Identité du fichier. */
  nom: string;
  taille: number;
  modifie: number;
  /** Chemin de stockage fixé au départ (la reprise vise le même). */
  chemin: string;
  /** Adresse de l'envoi TUS sur le serveur. */
  url: string;
  /** Création de l'envoi sur le serveur (ms), pour la limite de 24 h. */
  debut: number;
  /** Dernier signe de vie de l'onglet qui envoie (ms). */
  vu: number;
  /** Onglet qui envoie (un autre onglet encore ouvert ne propose pas de reprendre). */
  onglet: string;
};

const texte = (v: unknown, max = 2000): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
const nombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** Relit ce qui est gardé ; null si absent ou abîmé (rien n'est deviné). */
export function lireEnvoiInterrompu(brut: string | null | undefined): EnvoiInterrompu | null {
  if (!brut) return null;
  let o: Record<string, unknown>;
  try {
    const p: unknown = JSON.parse(brut);
    if (!p || typeof p !== "object") return null;
    o = p as Record<string, unknown>;
  } catch {
    return null;
  }
  if (o.v !== 1) return null;
  if (!texte(o.uid, 100) || !texte(o.marque, 300) || !texte(o.nom, 500) || !texte(o.chemin, 500) || !texte(o.url) || !texte(o.onglet, 100)) return null;
  if (!(o.collab === null || texte(o.collab, 100))) return null;
  if (!nombre(o.taille) || !nombre(o.modifie) || !nombre(o.debut) || !nombre(o.vu)) return null;
  return {
    v: 1, uid: o.uid, marque: o.marque, collab: o.collab, nom: o.nom, taille: o.taille, modifie: o.modifie,
    chemin: o.chemin, url: o.url, debut: o.debut, vu: o.vu, onglet: o.onglet,
  };
}

/** Texte gardé : seulement les champs connus (rien d'autre ne passe sur l'appareil). */
export function ecrireEnvoiInterrompu(e: EnvoiInterrompu): string {
  const { v, uid, marque, collab, nom, taille, modifie, chemin, url, debut, vu, onglet } = e;
  return JSON.stringify({ v, uid, marque, collab, nom, taille, modifie, chemin, url, debut, vu, onglet });
}

/**
 * L'adresse gardée part avec le jeton de la session (en-tête authorization) : seulement en
 * https, vers le serveur de stockage du projet (même hôte que le point d'entrée, ou un de ses
 * voisins du même domaine, ex. `<projet>.storage.supabase.co`).
 */
export function adresseSure(url: string, endpoint: string): boolean {
  try {
    const u = new URL(url);
    const base = new URL(endpoint);
    if (u.protocol !== "https:" || u.username || u.password) return false;
    if (u.host === base.host) return true;
    const domaine = base.hostname.split(".").slice(1).join(".");
    return domaine.includes(".") && u.hostname.endsWith(`.${domaine}`);
  } catch {
    return false;
  }
}

export type DecisionReprise = { action: "rien" } | { action: "effacer" } | { action: "montrer" } | { action: "attendre"; ms: number };

/** Que faire de ce qui est gardé, à l'ouverture de l'app (ou au retour dans l'app). */
export function decisionReprise(
  rec: EnvoiInterrompu | null,
  ctx: { uid: string | null | undefined; maintenant: number; onglet: string; endpoint: string },
): DecisionReprise {
  if (!rec || !ctx.uid) return { action: "rien" };
  if (rec.uid !== ctx.uid) return { action: "effacer" }; // un autre compte sur cet appareil
  if (!rec.chemin.startsWith(`creator-uploads/${ctx.uid}/`)) return { action: "effacer" };
  if (!adresseSure(rec.url, ctx.endpoint)) return { action: "effacer" };
  // Plus de 24 h (ou horloge de l'appareil incohérente) : l'envoi n'existe plus sur le serveur.
  if (ctx.maintenant - rec.debut >= GARDE_REPRISE_MS || rec.debut - ctx.maintenant > GARDE_REPRISE_MS) return { action: "effacer" };
  if (rec.onglet === ctx.onglet) return { action: "rien" }; // c'est l'envoi en cours ici
  const silence = ctx.maintenant - rec.vu;
  if (silence >= 0 && silence < SILENCE_MS) return { action: "attendre", ms: SILENCE_MS - silence };
  return { action: "montrer" };
}

export type FichierId = { name: string; size: number; lastModified: number };

/** Même fichier : même nom, même taille, même date de modification. */
export function memeFichier(rec: Pick<EnvoiInterrompu, "nom" | "taille" | "modifie">, f: FichierId): boolean {
  return f.name === rec.nom && f.size === rec.taille && f.lastModified === rec.modifie;
}

/**
 * Fichiers choisis pour reprendre : le fichier interrompu passe en tête (il reprend à son
 * adresse et à son chemin), les autres partent ensuite comme un envoi neuf. `repris` faux :
 * le fichier n'est pas parmi eux, tout part du début.
 */
export function placerReprise<F extends FichierId>(files: readonly F[], rec: Pick<EnvoiInterrompu, "nom" | "taille" | "modifie">): { files: F[]; repris: boolean } {
  const i = files.findIndex((f) => memeFichier(rec, f));
  if (i < 0) return { files: [...files], repris: false };
  return { files: [files[i], ...files.slice(0, i), ...files.slice(i + 1)], repris: true };
}

// ── Appareil (localStorage), toujours dans un try : stockage plein, bloqué, navigation privée.
export type Appareil = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const appareil = (): Appareil | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

export function lireGarde(st: Appareil | null = appareil()): EnvoiInterrompu | null {
  try {
    return lireEnvoiInterrompu(st?.getItem(CLE_ENVOI_INTERROMPU));
  } catch {
    return null;
  }
}

export function garderEnvoi(e: EnvoiInterrompu, st: Appareil | null = appareil()): void {
  try {
    st?.setItem(CLE_ENVOI_INTERROMPU, ecrireEnvoiInterrompu(e));
  } catch {
    /* stockage indisponible : pas de reprise après fermeture, l'envoi continue */
  }
}

export function oublierEnvoi(st: Appareil | null = appareil()): void {
  try {
    st?.removeItem(CLE_ENVOI_INTERROMPU);
  } catch {
    /* rien à faire */
  }
}
