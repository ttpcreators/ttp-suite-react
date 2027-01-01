// ============================================================================
// _shared/demandesPublic.ts : quand redemander à un créateur l'âge et les villes de son public.
// ----------------------------------------------------------------------------
// Demande de Gianni (1er janvier 2027) : Instagram ne donne ces chiffres qu'au créateur lui même, et Marc
// ne doit pas réclamer des captures sans arrêt. Une capture sert 90 jours. Dix jours avant, UNE seule
// tâche apparaît pour Marc, avec tous les créateurs à relancer et le message prêt. Ceux dont la capture a
// déjà plus de 45 jours y sont ajoutés : tout le monde retombe à la même date, quatre ou cinq fois par an.
// Un créateur qui ne répond jamais reste dans la liste, sans faire redemander les autres.
// Elle se met à jour et se coche toute seule quand les captures sont lues. Logique pure, testée.
// ============================================================================

import { VALABLE } from "./pointsForts.ts";
import { titleCase } from "./controle.ts";

export const TITRE_DEMANDE = "Demander une capture de leur public Instagram";
const AVANCE = 10, GROUPE = 45, REPOS = 21;

export type CreateurPublic = { nom: string; /** Jour de son dernier public connu (AAAA-MM-JJ), ou null. */ public: string | null };
type Tache = { id: string; descr: string | null; done: boolean | null; done_at: string | null };
export type Plan = { action: "rien" } | { action: "creer"; descr: string; due: string } | { action: "modifier"; id: string; descr: string } | { action: "cocher"; id: string };

const ecart = (de: string, a: string) => Math.round((Date.parse(`${a.slice(0, 10)}T12:00:00Z`) - Date.parse(`${de.slice(0, 10)}T12:00:00Z`)) / 864e5);

export function aDemander(l: readonly CreateurPublic[], jour: string): CreateurPublic[] {
  const age = (c: CreateurPublic) => (c.public ? ecart(c.public, jour) : Infinity);
  const limite = VALABLE.public - AVANCE;
  const entraine = l.some((c) => age(c) >= limite && age(c) <= limite + REPOS);
  return l.filter((c) => age(c) >= (entraine ? GROUPE : limite));
}

const jourFr = (j: string) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }).replace(/^1 /, "1er ");
export const texteDemande = (l: readonly CreateurPublic[]): string => [
  "Pour montrer l'âge et les villes de leur public sur les pages de vente. Une capture sert trois mois.",
  `À demander à :\n${l.map((c) => `- ${titleCase(c.nom)}${c.public ? ` (dernière : ${jourFr(c.public)})` : ""}`).join("\n")}`,
  "Message à copier :\n« Hello ! Tu peux m'envoyer une capture de ton public sur Instagram ? Sur ton profil, ouvre le tableau de bord professionnel, puis Followers : il me faut l'âge, les villes, et la part de femmes et d'hommes. Tu peux la déposer dans ton espace, dans Mes stats. Merci ! »",
  "Cette liste se met à jour toute seule quand une capture est lue.",
].join("\n\n");

export function planDemandes(l: readonly CreateurPublic[], taches: readonly Tache[], jour: string): Plan {
  const qui = aDemander(l, jour), ouverte = taches.find((t) => !t.done);
  if (ouverte) {
    // Une tâche ouverte ne s'allonge que des créateurs à demander, et se vide au fil des captures.
    if (!qui.length) return { action: "cocher", id: ouverte.id };
    const descr = texteDemande(qui);
    return descr === ouverte.descr ? { action: "rien" } : { action: "modifier", id: ouverte.id, descr };
  }
  if (!qui.length) return { action: "rien" };
  // Cochée par Marc : il a demandé, on laisse trois semaines aux créateurs pour répondre.
  if (taches.some((t) => t.done && t.done_at && ecart(t.done_at, jour) < REPOS)) return { action: "rien" };
  return { action: "creer", descr: texteDemande(qui), due: new Date(Date.parse(`${jour}T12:00:00Z`) + 7 * 864e5).toISOString().slice(0, 10) };
}
