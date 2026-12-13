// ============================================================================
// _shared/envoisAValider.ts : les envois d'un agent qui attendent leur valideur (idée 18 du
// 13 décembre 2026 : « les envois de Gianni en attente, groupés une fois par jour, avec Tout
// valider et Modifier »).
// ----------------------------------------------------------------------------
// La règle réelle, depuis le 27/11 (SQL 2026-11-27-verrou-connexions) : une connexion cochée
// « agent autonome » n'envoie rien sans une validation faite dans la page Agents ; si elle a un
// valideur (Paramètres › Connexions Claude), seule sa validation compte. Le Claude de Gianni est
// une telle connexion, et c'est Gianni qui valide. Ici :
//   - qui valide une connexion d'agent : son valideur, sinon le compte qui l'a branchée ;
//   - mes envois à valider : la carte « Tes envois à valider » de la page Agents (Tout valider) ;
//   - le résumé du matin (daily-digest) : une seule notification par jour et par valideur, avec
//     le nombre d'envois qui l'attendent. Jamais pour le compte du groupe Telegram de validation :
//     ses propositions y sont déjà postées une à une.
// Règles PURES, testées par envoisAValider.test.ts.
// ============================================================================

export type ConnexionAgent = { id: string; compte: string; agent: boolean; valideur: string | null; coupeeLe?: string | null };
export type EnvoiEnAttente = { id: string; statut: string; grant_id?: string | null; contexte?: string | null; cree_le: string };

/** Proposition remplacée par l'agent (contexte « Périmée … ») : plus à valider (comme la page Agents). */
export const estPerimee = (contexte: string | null | undefined) => /^\s*p[ée]rim[ée]/i.test(contexte ?? "");

/** Qui valide les propositions d'une connexion d'agent : son valideur, sinon son compte. Null : pas un agent. */
export function valideurDe(c: ConnexionAgent | null | undefined): string | null {
  if (!c || !c.agent) return null;
  return c.valideur ?? c.compte;
}

/** Le compte qui doit valider cette proposition, ou null (pas d'un agent, coupée, déjà traitée, périmée). */
function attend(p: EnvoiEnAttente, connexions: ReadonlyMap<string, ConnexionAgent>): string | null {
  if (p.statut !== "a_valider" || estPerimee(p.contexte) || !p.grant_id) return null;
  const c = connexions.get(p.grant_id);
  // Connexion coupée : son agent ne peut plus rien envoyer, la valider ne servirait à rien.
  if (!c || c.coupeeLe) return null;
  return valideurDe(c);
}

/** Les envois qui attendent ce compte, dans l'ordre reçu. */
export function envoisDe<T extends EnvoiEnAttente>(props: readonly T[], connexions: ReadonlyMap<string, ConnexionAgent>, compte: string | null): T[] {
  if (!compte) return [];
  return props.filter((p) => attend(p, connexions) === compte);
}

/** Pour le résumé du matin : combien d'envois attendent chaque valideur (sauf les comptes `sauf`). */
export function envoisParValideur(
  props: readonly EnvoiEnAttente[],
  connexions: ReadonlyMap<string, ConnexionAgent>,
  sauf: ReadonlySet<string> = new Set(),
): { compte: string; n: number }[] {
  const par = new Map<string, number>();
  for (const p of props) {
    const v = attend(p, connexions);
    if (v && !sauf.has(v)) par.set(v, (par.get(v) ?? 0) + 1);
  }
  return [...par.entries()].map(([compte, n]) => ({ compte, n })).sort((a, b) => b.n - a.n || a.compte.localeCompare(b.compte));
}

/** La notification du matin d'un valideur. */
export function texteEnvois(n: number): { title: string; body: string } {
  return {
    title: "Envois à valider",
    body: n > 1 ? `${n} envois préparés par ton agent t'attendent dans la page Agents.` : "1 envoi préparé par ton agent t'attend dans la page Agents.",
  };
}

const jourParis = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(ms));

/** « 3 aujourd'hui, 2 hier, 1 avant » : les envois groupés par jour de préparation (heure de Paris). */
export function resumeJours(xs: readonly { cree_le: string }[], nowMs: number): string {
  const auj = jourParis(nowMs);
  const hier = jourParis(Date.parse(`${auj}T12:00:00Z`) - 86_400_000);
  let a = 0, h = 0, avant = 0;
  for (const x of xs) {
    const t = Date.parse(x.cree_le);
    if (!Number.isFinite(t)) continue;
    const j = jourParis(t);
    if (j >= auj) a++;
    else if (j === hier) h++;
    else avant++;
  }
  return [a && `${a} aujourd'hui`, h && `${h} hier`, avant && `${avant} avant`].filter(Boolean).join(", ");
}
