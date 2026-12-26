// ============================================================================
// _shared/espaceCreateur.ts : l'arrivée d'un créateur (demande de Marc, 26 décembre 2026 : « qu'il
// soit capable de créer des espaces créateurs et même des alias Gmail en autonomie »).
// Règles PURES, testées par espaceCreateur.test.ts ; la base est dans ttp-mcp/espace.ts, Google
// dans _shared/aliasGoogle.ts.
//   • adresseAcces : l'adresse de connexion vient de SA FICHE, jamais d'un paramètre ni d'un mail
//     (changer une fiche se valide : TABLES_A_VALIDER de verrouAgent.ts) ;
//   • aliasPossibles : l'alias se tire de son nom ou de son @, jamais d'un mot libre (pas de
//     « compta@ » ni de « support@ » créés par un agent).
// ============================================================================

import { foldName } from "./exclusivites.ts";

/** Boîtes communes de l'agence : jamais l'alias d'un créateur (mêmes noms que src/lib/mailAvatar.ts et le déclencheur creator_mail_settings_addresses). */
const COMMUNES = new Set(["talent", "partnerships", "contact", "marc", "hello", "info", "bonjour", "team", "admin", "booking", "noreply", "no-reply", "postmaster", "abuse", "support", "compta", "facture", "factures"]);

const EMAIL = /^[^@\s<>,;"'()]+@[^@\s<>,;"'()]+\.[a-z]{2,}$/;
const propre = (v: unknown) => String(v ?? "").trim().toLowerCase();

export type FicheAcces = { name?: unknown; status?: unknown; email?: unknown; email_pro?: unknown; handle?: unknown };

/**
 * L'adresse avec laquelle le créateur se connecte : son email, sinon son email pro. Une adresse de
 * l'agence ne va pas : le mail « Mot de passe oublié » arriverait chez l'agence, pas chez lui.
 */
export function adresseAcces(fiche: FicheAcces, domaine: string): { email: string } | { manque: "vide" | "agence" | "invalide" } {
  const lues = [propre(fiche.email), propre(fiche.email_pro)].filter(Boolean);
  if (!lues.length) return { manque: "vide" };
  const valides = lues.filter((e) => EMAIL.test(e));
  if (!valides.length) return { manque: "invalide" };
  const perso = valides.find((e) => !e.endsWith(`@${domaine.toLowerCase()}`));
  return perso ? { email: perso } : { manque: "agence" };
}

/** Début d'adresse permis : lettres, chiffres, point, tiret ; 2 à 40 caractères. */
const debut = (s: string) => s.replace(/[^a-z0-9.-]/g, "").replace(/\.{2,}/g, ".").replace(/^[.-]+|[.-]+$/g, "").slice(0, 40);

/** Les alias qu'un créateur peut porter, dans l'ordre : prenomnom, prenom.nom, puis (sur demande) prenom et son @. */
export function aliasPossibles(fiche: FicheAcces, domaine: string): { auto: string[]; permis: string[] } {
  const mots = foldName(String(fiche.name ?? "")).split(/[^a-z0-9]+/).filter(Boolean);
  const pseudo = debut(foldName(String(fiche.handle ?? "").replace(/^@+/, "").replace(/_/g, "")));
  const adresses = (l: string[]) => [...new Set(l.map(debut).filter((x) => x.length >= 2 && !COMMUNES.has(x)))].map((x) => `${x}@${domaine.toLowerCase()}`);
  const auto = mots.length > 1 ? [mots.join(""), mots.join(".")] : [mots.join(""), pseudo];
  return { auto: adresses(auto), permis: adresses([...auto, mots[0] ?? "", pseudo]) };
}

/**
 * L'alias à créer : celui qui est demandé s'il est permis et libre, sinon le premier libre.
 * `pris` : les adresses déjà données à un autre créateur (creator_mail_settings).
 */
export function choisirAlias(fiche: FicheAcces, domaine: string, pris: readonly string[], demande?: unknown): { alias: string } | { refus: string } {
  const { auto, permis } = aliasPossibles(fiche, domaine);
  const occupes = new Set(pris.map(propre));
  const veut = propre(demande);
  if (veut) {
    const complet = veut.includes("@") ? veut : `${veut}@${domaine.toLowerCase()}`;
    if (!permis.includes(complet)) return { refus: `« ${complet} » ne vient ni de son nom ni de son @. Possibles : ${permis.join(", ") || "aucun"}. Pour une autre adresse, Marc la crée dans Google.` };
    if (occupes.has(complet)) return { refus: `${complet} est déjà l'adresse d'un autre créateur.` };
    return { alias: complet };
  }
  const libre = auto.find((x) => !occupes.has(x));
  return libre ? { alias: libre } : { refus: auto.length ? `Déjà pris : ${auto.join(", ")}. Choisis avec Marc parmi : ${permis.filter((x) => !occupes.has(x)).join(", ") || "aucun de libre"}.` : "Son nom ne donne aucune adresse possible : demande à Marc." };
}

/** Mot de passe de départ : tiré au hasard, jamais rendu ni noté. Le créateur choisit le sien. */
export function motDePasseInconnu(): string {
  const b = crypto.getRandomValues(new Uint8Array(36));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_");
}

/** Ce que le créateur fait pour entrer la première fois (à reprendre dans le message de bienvenue). */
export function premierePorte(email: string, app: string): string {
  return `Pour entrer la première fois : ouvrir ${app}, écrire ${email}, toucher « Mot de passe oublié ? », ouvrir le mail reçu (regarder aussi les indésirables) et choisir son mot de passe. Aucun mot de passe ne s'envoie.`;
}
