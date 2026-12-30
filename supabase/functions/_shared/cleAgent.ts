// ============================================================================
// _shared/cleAgent.ts : la clé d'un second agent (Muse, demande de Marc du 30 décembre 2026 :
// « connecter mon Muse en plus d'Alfred, donc que ça puisse bosser en symbiose »).
// Règles PURES, testées par cleAgent.test.ts ; la base est dans ttp-mcp/oauth.ts et tools.ts.
// ----------------------------------------------------------------------------
//   • Un assistant qui ne sait pas ouvrir la page d'accord (OAuth) se connecte avec une clé, dans
//     l'en-tête Authorization. Un fondateur la crée dans Paramètres › Assistants IA ; elle est
//     montrée une fois, gardée hachée, et coupée comme n'importe quelle connexion.
//   • Une clé est toujours une connexion « agent autonome » : ses envois attendent un accord dans
//     la page Agents, comme ceux d'Alfred (_shared/verrouAgent.ts).
//   • Elle vit 60 jours sans servir, comme un jeton de renouvellement : chaque jour d'usage la
//     prolonge, une clé oubliée s'éteint seule.
//   • Le client enregistré d'une clé commence par « cle_ » : c'est ce qui distingue ce second
//     agent d'Alfred partout où l'on cherchait « la connexion agent ».
// ============================================================================

export const PREFIXE_CLE = "ttp_cle_";
export const CLE_JOURS = 60;
const JOUR = 86400_000;
const PREFIXE_CLIENT = "cle_";

/** Filtre PostgREST (`.or`) : les connexions qui ne viennent pas d'une clé, donc celle d'Alfred. */
export const SANS_CLE = `client_id.is.null,client_id.not.like.${PREFIXE_CLIENT}*`;

export const idClientDeCle = (hasard: string) => `${PREFIXE_CLIENT}${hasard}`;
export const clientDeCle = (id: unknown): boolean => typeof id === "string" && id.startsWith(PREFIXE_CLIENT);

/** Des noms déjà pris par quelqu'un : une clé ne se fait jamais passer pour Alfred ou pour un humain. */
const RESERVES = /^(alfred|claude|chatgpt|marc|gianni|ttp|automatique|agence)\b/i;

/** Le nom de l'agent, en lettres simples (il voyage dans un en-tête HTTP). "" : refusé. */
export function nomDeCle(v: unknown): string {
  const nom = String(v ?? "").replace(/\s+/g, " ").trim();
  return /^[A-Za-z][A-Za-z0-9 .-]{1,23}$/.test(nom) && !RESERVES.test(nom) ? nom : "";
}

/**
 * Le jeton d'un en-tête Authorization. Une clé collée seule, ou précédée de « Bearer » deux fois
 * (l'assistant l'ajoute aussi), est acceptée : c'est la même clé.
 */
export function lireJeton(entete: string | null | undefined): string {
  const v = String(entete ?? "").trim();
  const sans = v.replace(/^(bearer\s+)+/i, "").trim();
  return sans !== v || v.startsWith(PREFIXE_CLE) ? sans : "";
}

/** Nouvelle date de fin d'une clé qui sert, une fois par jour au plus. null : rien à écrire. */
export function prolongation(expire: string, maintenant = Date.now()): string | null {
  const fin = maintenant + CLE_JOURS * JOUR;
  return fin - Date.parse(expire) > JOUR ? new Date(fin).toISOString() : null;
}

type QuiEcrit = { agent: boolean; nomAgent?: string | null };
/** Le nom sous lequel une connexion signe : celui de sa clé, « Alfred » pour l'agent de l'iMac, sinon « Claude ». */
export const nomSigne = (c: QuiEcrit): string => c.nomAgent || (c.agent ? "Alfred" : "Claude");

export type ConnexionAgent = { id: string; client_id: string | null; client_name: string | null };

/**
 * Les autres agents du même compte que cette connexion ne doit pas doubler (id → nom) : Alfred
 * voit ceux qui ont une clé, et chacun d'eux voit Alfred. Le Claude d'une personne ne voit que les
 * clés : ce que fait Alfred, il l'a déjà par son journal.
 */
export function autresAgents(c: QuiEcrit & { grantId: string }, connexions: readonly ConnexionAgent[]): Map<string, string> {
  const agent = c.agent || !!c.nomAgent;
  return new Map(connexions
    .filter((x) => x.id !== c.grantId && (agent || clientDeCle(x.client_id)))
    .map((x) => [x.id, clientDeCle(x.client_id) ? x.client_name || "L'autre agent" : "Alfred"]));
}

/** Ajouté aux consignes du connecteur pour une connexion par clé : comment travailler à côté d'Alfred. */
export function consignesACote(nom: string): string {
  return ` TU ES ${nom.toUpperCase()}, un second agent de TTP, à côté d'Alfred (l'agent de Marc, sur son iMac). Vous partagez les mêmes données, jamais le même travail. ` +
    "Avant de commencer : journal_agents (ce qu'Alfred et l'équipe ont fait), taches et a_valider (ce qui est déjà pris). Ce qu'Alfred a commencé reste à lui : ne le refais pas, ne le corrige pas, dis le à Marc. " +
    "Alfred tient les mails du jour, WhatsApp, les relances et les points de Marc : n'y touche que si Marc te le demande. " +
    `Pour prendre un travail : creer_tache avec « ${nom} : … » en titre ; pour le passer à Alfred : une tâche dont le titre commence par « Alfred : ». ` +
    `Quand tu as fini, noter_journal en une ligne (quoi, où, preuve) : Alfred la lit et ne le refait pas. Tes entrées et tes propositions sont signées ${nom} d'office. ` +
    "Une proposition validée ne t'est pas annoncée : relis a_valider au début de chaque passage, puis lance celles qui sont à toi. ";
}
