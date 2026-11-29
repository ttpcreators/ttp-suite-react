/**
 * Faire connecter leur Instagram aux créateurs (règles PURES, testées par igIncitation.test.ts).
 *
 * • montrerIncitationIg : la carte « Connecte ton Instagram » en haut de l'Accueil de l'espace
 *   créateur. Seulement pour un créateur qui n'a JAMAIS connecté son compte (ni connexion
 *   active, ni réussite passée), quand le bouton est ouvert (FEATURES.connect.instagram), hors
 *   aperçu de l'agence, et jamais en même temps que le bandeau des échecs
 *   (ig-connexion-banner.tsx), qui reste prioritaire. « Plus tard » la masque 7 jours.
 * • etatIgRoster : connecté, à connecter ou à reconnecter (pastille et filtre du Roster).
 * • messageRelanceIg : le court message WhatsApp copié par « Copier la relance » (Roster),
 *   avec le lien de connexion signé de ig-connect (action « lien », fondateurs).
 *
 * Sans React ni Supabase : les règles de la connexion viennent de _shared/igConnexion.ts.
 */
import { etatConnexion, JOUR_MS, LIEN_IG_TTL_MS, type EssaiIg } from "../../supabase/functions/_shared/igConnexion.ts";
import { titleCase } from "./utils";

// ── Carte de l'espace créateur ───────────────────────────────────────────────
/** « Plus tard » masque la carte pendant 7 jours. */
export const PLUS_TARD_MS = 7 * JOUR_MS;
/** Clé localStorage de « Plus tard » (date de fin du masquage, en millisecondes). */
export const CLE_PLUS_TARD_IG = "ttp:ig-incitation:plus-tard";

/** Date de fin du masquage à enregistrer quand le créateur touche « Plus tard ». */
export const finPlusTard = (now = Date.now()): number => now + PLUS_TARD_MS;

/**
 * Lit la valeur gardée par « Plus tard ». null si absente, illisible, déjà passée, ou plus
 * loin que 7 jours (valeur abîmée ou horloge changée : on ne cache jamais la carte pour
 * toujours).
 */
export function lirePlusTard(raw: string | null | undefined, now = Date.now()): number | null {
  const n = Number(String(raw ?? "").trim());
  if (!raw || !Number.isFinite(n)) return null;
  if (n <= now || n - now > PLUS_TARD_MS) return null;
  return n;
}

/** Raisons d'échec que l'agence doit régler avant un nouvel essai (réessayer ne sert à rien). */
const ATTENTE_AGENCE = new Set(["pas_autorise", "agence"]);

export function montrerIncitationIg(x: {
  /** Bouton « Connecter mon Instagram » ouvert côté créateur (FEATURES.connect.instagram). */
  active: boolean;
  /** Aperçu de l'espace par l'agence. */
  apercu: boolean;
  /** Première lecture de la fiche terminée (sinon on ne sait pas encore s'il est connecté). */
  ficheChargee: boolean;
  /** creators.ig.link : présent = connecté (ou à reconnecter : le bandeau s'en charge). */
  link: unknown;
  /** Essais de connexion (ig_connexions, du plus récent au plus ancien) ; null = en lecture. */
  essais: readonly EssaiIg[] | null;
  /** Échec récent montré (ou fermé) par le bandeau : il reste prioritaire. */
  echecRecent: boolean;
  /** Fin du masquage « Plus tard » (lirePlusTard), null si aucun. */
  plusTardJusqua: number | null;
}, now = Date.now()): boolean {
  if (!x.active || x.apercu || !x.ficheChargee || x.essais === null) return false;
  if (x.link) return false;
  // Déjà connecté une fois (puis déconnecté) : il a fait son choix, on ne relance pas.
  if (x.essais.some((e) => e.ok)) return false;
  // Dernier essai bloqué côté agence ou Meta : l'agence le relancera elle-même.
  const dernier = x.essais[0];
  if (dernier && !dernier.ok && ATTENTE_AGENCE.has(String(dernier.raison ?? ""))) return false;
  if (x.echecRecent) return false;
  if (x.plusTardJusqua != null && now < x.plusTardJusqua) return false;
  return true;
}

/** Les 3 étapes de la carte (clés de traduction, dans l'ordre). */
export const ETAPES_IG = [
  "Ton compte Instagram est professionnel (Créateur)",
  "Touche « Connecter mon Instagram »",
  "Choisis « Instagram », puis le bon compte, et accepte",
] as const;

// ── Roster (agence) ──────────────────────────────────────────────────────────
export type EtatIgRoster = "connecte" | "a_connecter" | "a_reconnecter";

/** État de la connexion d'un créateur d'après sa colonne `ig` (sans lire ig_connexions). */
export function etatIgRoster(
  ig: { link?: { expires?: string | null } | null; insightsWhy?: string | null } | null | undefined,
  now = Date.now(),
): EtatIgRoster {
  const { etat } = etatConnexion({ link: ig?.link ?? null, jetonInvalide: ig?.insightsWhy === "jeton" }, now);
  if (etat === "expire") return "a_reconnecter";
  // Bientôt expiré : encore actif (le créateur voit déjà « Reconnecte ton Instagram »).
  return etat === "connecte" || etat === "bientot_expire" ? "connecte" : "a_connecter";
}

/**
 * Prénom pour le message (« LÉA MARTIN » → « Léa », « MARIE-LOU » → « Marie-Lou ») ; vide si
 * aucun nom. Même règle que l'espace créateur (titleCase : majuscule après tiret et apostrophe).
 */
export function prenomRelance(nom: string | null | undefined): string {
  return titleCase(String(nom ?? "").trim().split(/\s+/)[0] ?? "");
}

/** Durée du lien en jours (même valeur que le serveur). */
const JOURS_LIEN = Math.round(LIEN_IG_TTL_MS / JOUR_MS);

/**
 * Message WhatsApp de relance : ce qu'il y gagne, les 3 étapes, le lien. En anglais si
 * l'espace du créateur est en anglais (creators.lang).
 */
export function messageRelanceIg(x: { nom: string | null | undefined; url: string; lang?: string | null }): string {
  const p = prenomRelance(x.nom);
  if (x.lang === "en") {
    return [
      `Hi${p ? ` ${p}` : ""}! Connect your Instagram to TTP, it takes a minute: your stats come in on their own, your media kit stays up to date and your monthly report fills itself, no screenshots.`,
      "",
      "1. Your Instagram account must be professional (Creator)",
      "2. Open the link below",
      "3. Choose \"Instagram\", then the right account, and accept",
      "",
      x.url,
      `(link valid for ${JOURS_LIEN} days)`,
    ].join("\n");
  }
  return [
    `Hello${p ? ` ${p}` : ""} ! Connecte ton Instagram à TTP, ça prend une minute : tes stats arrivent toutes seules, ton media kit reste à jour et ton rapport du mois se remplit sans capture.`,
    "",
    "1. Ton compte Instagram doit être professionnel (Créateur)",
    "2. Ouvre le lien ci-dessous",
    "3. Choisis « Instagram », puis le bon compte, et accepte",
    "",
    x.url,
    `(lien valable ${JOURS_LIEN} jours)`,
  ].join("\n");
}
