/**
 * Chaque fondateur a son assistant (Marc, 30 déc. 2026) : Alfred parle à Marc, Gianni a son propre
 * bot. L'app s'adresse donc à chacun avec le prénom du sien. Logique pure, testée par assistant.test.ts.
 *
 * Rangement, dans `agent.agents.reglages` (réservé aux fondateurs, jamais dans le code : dépôt public) :
 * - `telegram` : l'ancien réglage, un seul bot et le choix de chaque compte (alfredTelegram.ts) ;
 * - `assistants` : { [compte]: { nom, bot } }, un champ à part pour qu'une ancienne version de l'app
 *   n'efface rien quand elle réécrit `telegram`.
 */
import { secondAgent } from "../../supabase/functions/_shared/connexionsClaude.ts";
import { choixDe, lireTelegram, nomDuBot, type ChoixAlfred } from "./alfredTelegram";

export type Assistant = {
  compte: string;
  /** Au milieu d'une phrase : « Alfred », ou « ton assistant » tant que son prénom manque. */
  nom: string;
  /** Le même en début de phrase. */
  Nom: string;
  /** Son prénom est écrit (sinon l'app le demande une fois). */
  nomme: boolean;
  /** Son nom sur Telegram, sans @. "" : pas encore donné. */
  bot: string;
  /** Où mène « Demander à … ». null : pas encore choisi. */
  choix: ChoixAlfred | null;
  /** C'est Alfred, relié à l'app : elle connaît son état et lui transmet les demandes. null : pas encore lu. */
  alfred: boolean | null;
  /** Les connexions de ce compte : ses propositions viennent de là. */
  connexions: string[];
  /** La fiche d'Alfred : ses propositions la portent. */
  alfredId: string | null;
};

export const SANS_ASSISTANT: Assistant = { compte: "", nom: "ton assistant", Nom: "Ton assistant", nomme: false, bot: "", choix: null, alfred: null, connexions: [], alfredId: null };

export type ConnexionMienne = { id: string; client_name: string | null; agent: boolean | null };

/** Un prénom court, sans signe étrange. "" si ce n'en est pas un. */
export function prenomAssistant(v: unknown): string {
  const nom = String(v ?? "").replace(/\s+/g, " ").trim();
  return nom.length <= 24 && /^\p{L}[\p{L}\p{N} '’.-]*$/u.test(nom) ? nom : "";
}

const objet = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Alfred est l'assistant du compte dont une connexion ouverte porte son nom, cochée « agent autonome ». */
export function alfredEstAMoi(connexions: readonly ConnexionMienne[]): boolean {
  return connexions.some((c) => c.agent === true && /alfred/i.test(c.client_name ?? ""));
}

export function assistantDe(compte: string, ligne: { id?: string; nom?: string | null; reglages?: unknown } | null, connexions: readonly ConnexionMienne[]): Assistant {
  const alfred = alfredEstAMoi(connexions);
  const telegram = lireTelegram(ligne?.reglages);
  const mien = objet(objet(objet(ligne?.reglages).assistants)[compte]);
  const nom = prenomAssistant(mien.nom) || (alfred ? prenomAssistant(ligne?.nom) : "");
  // L'ancien réglage n'avait qu'un bot : il est à celui qui a choisi Telegram avec.
  const bot = nomDuBot(mien.bot) || (telegram.comptes[compte] === "telegram" ? telegram.bot : "");
  return {
    compte,
    nom: nom || SANS_ASSISTANT.nom,
    Nom: nom || SANS_ASSISTANT.Nom,
    nomme: !!nom,
    bot,
    choix: choixDe({ bot, comptes: telegram.comptes }, compte),
    alfred,
    // Un second agent (Muse) dépose les siennes sous son nom : ce n'est pas « Alfred attend ».
    connexions: connexions.filter((c) => c.client_name === nom || !secondAgent({ nom: c.client_name, agent: c.agent })).map((c) => c.id),
    alfredId: ligne?.id ?? null,
  };
}

/** Les réglages à écrire quand un compte donne le prénom et le bot du sien : tout le reste est gardé. */
export function reglagesAvecAssistant(reglages: unknown, compte: string, x: { nom: string; bot: string; choix: ChoixAlfred }): Record<string, unknown> {
  const r = objet(reglages);
  const telegram = objet(r.telegram);
  const assistants = objet(r.assistants);
  const avant = objet(assistants[compte]);
  const nom = prenomAssistant(x.nom) || prenomAssistant(avant.nom);
  const bot = nomDuBot(x.bot) || nomDuBot(avant.bot);
  return {
    ...r,
    telegram: { ...telegram, comptes: { ...objet(telegram.comptes), [compte]: x.choix } },
    assistants: { ...assistants, [compte]: { ...(nom ? { nom } : {}), ...(bot ? { bot } : {}) } },
  };
}

type Proposition = { agent_id?: string | null; grant_id?: string | null };

/** Cette proposition vient-elle de son assistant à lui ? */
export function vientDeLui(p: Proposition, a: Assistant): boolean {
  if (p.grant_id && a.connexions.includes(p.grant_id)) return true;
  return a.alfred === true && !!a.alfredId && p.agent_id === a.alfredId;
}

/** La carte « À valider » de l'accueil : son assistant est cité seulement s'il attend vraiment. */
export function texteAccords(n: number, deLui: boolean, a: Assistant): string {
  if (!n) return "Rien n'attend";
  return deLui ? `${a.Nom} attend ton accord` : n > 1 ? "Attendent un accord" : "Attend un accord";
}
