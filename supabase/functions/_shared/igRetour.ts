// ============================================================================
// _shared/igRetour.ts : règles PURES du retour d'Instagram (fonction ig-callback).
// ----------------------------------------------------------------------------
// • dureeState(via) : temps accepté entre le départ vers Instagram et le retour du
//   STATE OAuth : 30 min, quel que soit le départ (avant le 01/12/2026 : 10 min depuis
//   l'app). Le créateur se connecte à Instagram ou à Facebook, parfois avec un code reçu
//   par SMS ou un mot de passe oublié : 10 min ne suffisaient pas (27/11/2026).
//   Sans risque nouveau : le state est signé (créatrice, départ, retour) et ne sert qu'avec
//   un code de Meta, qui ne s'utilise qu'une fois et vit quelques minutes. Le nonce n'est
//   pas gardé côté serveur : ce n'est pas lui qui empêche de rejouer, c'est le code.
//   À ne pas confondre avec la validité du LIEN envoyé par l'agence (LIEN_IG_TTL_MS,
//   7 jours, _shared/igConnexion.ts), vérifiée au départ.
// • Retour reçu DEUX FOIS avec le même code (issueDoublon, voir plus bas).
// • Tâche interne « Aider <prénom> à connecter Instagram » : créée après 2 essais ratés
//   en 24 h, EN PLUS du push aux fondateurs ; une seule ouverte par créateur ; jamais
//   visible par lui (visible_createur false, sans étiquette « Claude ») ; cochée toute
//   seule quand la connexion réussit. Sans pièce jointe : la To-do n'ouvre pas encore un
//   lien vers une fiche du Roster (elle le prendrait pour un fichier). La description dit
//   où regarder : Roster › fiche du créateur › carte Instagram.
// Testé par igRetour.test.ts.
// ============================================================================

import { actionAgence, codeDejaUtilise, type EssaiIg, essaisRates, lireRaison, RAISON_AGENCE, type Raison } from "./igConnexion.ts";

/** Temps accepté pour le state OAuth d'Instagram (tous les départs). */
export const DUREE_STATE_IG_MS = 30 * 60_000;
/** Ancien nom (départ par lien) : même valeur. */
export const DUREE_STATE_LIEN_MS = DUREE_STATE_IG_MS;

/** Départ par lien : « lien » (anciens jetons) ou « lien:<date du lien> ». */
export const departParLien = (via?: string | null): boolean => via === "lien" || String(via ?? "").startsWith("lien:");

/** Temps accepté entre le départ vers Instagram et le retour (30 min pour tous les départs). */
export const dureeState = (_via?: string | null): number => DUREE_STATE_IG_MS;

/** Le state (signature déjà vérifiée) a-t-il dépassé son temps ? */
export const stateExpire = (p: { iat: number; via?: string | null }, now = Date.now()): boolean => now - p.iat > dureeState(p.via);

/** Message noté dans ig_connexions quand le retour arrive trop tard. */
export const messageExpire = (via?: string | null): string =>
  `state_expired (plus de ${Math.round(dureeState(via) / 60_000)} minutes entre le départ et le retour)`;

// ── Retour reçu deux fois avec le même code ─────────────────────────────────
// Relevé le 30/11/2026 : ig-callback appelé DEUX FOIS avec le même code, à 300 ms d'écart.
// Causes probables : le navigateur intégré (Instagram, WhatsApp, Facebook) ou Safari qui
// précharge l'adresse de retour pendant que la vraie navigation part, ou la page de Meta
// qui redirige deux fois (script + redirection). Meta n'accepte le code qu'une fois : l'un
// des deux appels échange, l'autre reçoit « This authorization code has been used ».
// Ce second appel ne note RIEN (ni échec, ni push, ni tâche d'aide) et attend le résultat
// du premier (ig_connexions, ou ig_accounts s'il a réussi) pour mener à la même page de fin.
// Meta sert de verrou : pas de table en plus.
/** Attente maximale du résultat de l'autre appel. */
export const DOUBLON_ATTENTE_MS = 10_000;
/** Intervalle entre deux lectures. */
export const DOUBLON_PAS_MS = 500;
/** Un résultat plus ancien que le début de cet appel n'est pris qu'après ce délai (l'appel en cours a la priorité). */
export const DOUBLON_DELAI_ANCIEN_MS = 3_000;
/** Plus loin dans le passé, ce n'est plus le même code (une page de retour rechargée reste couverte). */
export const DOUBLON_FENETRE_MS = 15 * 60_000;
/** Étapes notées AVANT l'arrivée d'un code : jamais le résultat de l'autre appel. */
const AVANT_CODE = new Set(["lien", "etat", "autorisation", "annulation", "suppression"]);

export type EssaiDoublon = EssaiIg & { ig_username?: string | null };
export type IssueDoublon = { ok: true; username: string } | { ok: false; raison: Raison } | null;

/**
 * Résultat de l'autre appel qui a reçu le même code, lu dans les essais du créateur (du
 * plus récent au plus ancien, connexion réussie de ig_accounts comprise). null : rien de
 * sûr pour l'instant (continuer d'attendre, puis noter « expire » comme avant).
 */
export function issueDoublon(essais: readonly EssaiDoublon[], debut: number, now = Date.now()): IssueDoublon {
  const e = essais.find((x) => {
    const t = Date.parse(x.at);
    if (!Number.isFinite(t) || t < debut - DOUBLON_FENETRE_MS) return false;
    if (AVANT_CODE.has(String(x.etape ?? ""))) return false;
    // Un autre doublon (même code, déjà utilisé) ne dit rien du résultat.
    return x.ok || !codeDejaUtilise(x.message);
  });
  if (!e) return null;
  if (Date.parse(e.at) < debut - 1_000 && now - debut < DOUBLON_DELAI_ANCIEN_MS) return null;
  return e.ok ? { ok: true, username: String(e.ig_username ?? "") } : { ok: false, raison: lireRaison(e.raison) };
}

// ── Tâche « Aider … à connecter Instagram » ─────────────────────────────────
/** Essais ratés (depuis la dernière réussite) qui déclenchent la tâche. */
export const ECHECS_AVANT_AIDE = 2;
/** Fenêtre où l'on compte ces essais. */
export const FENETRE_AIDE_MS = 24 * 3600_000;
/** « Fait par » de la tâche cochée toute seule. */
export const FAIT_PAR_AIDE = "Automatique (Instagram connecté)";

/** Prénom affiché : premier mot du nom, première lettre en majuscule (« le créateur » si vide). */
export function prenomAide(nom: string | null | undefined): string {
  const w = String(nom ?? "").trim().split(/\s+/)[0] ?? "";
  return w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : "le créateur";
}

/** Titre de la tâche (sert aussi à retrouver la tâche ouverte). */
export const titreAide = (nom: string): string => `Aider ${prenomAide(nom)} à connecter Instagram`;

/** Essais ratés depuis la dernière réussite, sur les dernières 24 h (liste du plus récent au plus ancien). */
export function ratesRecents(essais: readonly EssaiIg[], now = Date.now()): number {
  return essaisRates(essais.filter((e) => now - Date.parse(e.at) <= FENETRE_AIDE_MS));
}

/** La tâche est-elle due ? */
export const fautAide = (essais: readonly EssaiIg[], now = Date.now()): boolean => ratesRecents(essais, now) >= ECHECS_AVANT_AIDE;

/** Jour à Paris (AAAA-MM-JJ), pour l'échéance. */
export const jourParis = (d: Date): string =>
  new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/** Ce que l'agence lit dans la tâche : où voir le détail, et quoi vérifier ensemble. */
export function texteAide(rates: number, nom: string, derniere?: { raison?: string | null; handle?: string | null }): string {
  const fiche = String(nom ?? "").trim() ? `Roster › fiche de ${prenomAide(nom)} › carte Instagram` : "sa fiche du Roster, carte Instagram";
  const r = derniere?.raison ? lireRaison(derniere.raison) : null;
  return [
    `${rates} essais ratés en 24 h. Le détail (raison, message de Meta) : ${fiche}.`,
    ...(r ? [`Dernier essai : ${RAISON_AGENCE[r]}. À faire : ${actionAgence(r, derniere?.handle)}.`] : []),
    "À vérifier ensemble :",
    "1. compte Instagram Professionnel ou Créateur, relié à une page Facebook (Instagram › Modifier le profil › Page, ou page Facebook › Paramètres › Comptes liés) ;",
    "2. pendant la connexion : se connecter avec Facebook, choisir CETTE page, garder son compte Instagram coché et tout accepter ;",
    "3. tant que Meta n'a pas validé l'accès avancé : son compte Facebook ajouté comme testeur (Meta › Rôles de l'application › Testeurs), invitation acceptée ;",
    "4. lien neuf (carte Instagram › Copier le lien de connexion), en restant en ligne pendant la connexion.",
    "La tâche se coche toute seule quand la connexion réussit.",
  ].join("\n");
}

/**
 * Ligne à insérer dans todos. Interne : visible_createur false, pour_createur laissé à sa
 * valeur par défaut (false). Pas de pièce jointe (voir l'en-tête).
 */
export function ligneAide(o: { nom: string; rates: number; now: Date; raison?: string | null; handle?: string | null }): Record<string, unknown> {
  return {
    text: titreAide(o.nom),
    descr: texteAide(o.rates, o.nom, { raison: o.raison, handle: o.handle }),
    due: jourParis(o.now),
    creator: o.nom,
    creators: [o.nom],
    tag: "CRÉATEUR",
    priority: "moyenne",
    source: "agency",
    status: "À faire",
    done: false,
    visible_createur: false,
    sort_order: Math.floor(o.now.getTime() / 1000),
  };
}

/** Champs de la tâche cochée toute seule (connexion réussie). */
export function aideFaite(descr: string | null | undefined, now: Date): Record<string, unknown> {
  const jour = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" }).format(now);
  return {
    done: true,
    status: "Fait",
    done_at: now.toISOString(),
    done_by: FAIT_PAR_AIDE,
    descr: [descr ?? "", `Cochée toute seule le ${jour} : Instagram connecté.`].filter(Boolean).join("\n\n"),
  };
}
