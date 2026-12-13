/**
 * L'onglet « Alfred » de la page Agents (idée 8 du 13 décembre 2026) : ce qu'il a fait
 * aujourd'hui, ce qui attend une validation, ce qu'il a écarté et pourquoi. Logique pure,
 * testée par pageAlfred.test.ts.
 *
 * - « Fait aujourd'hui » : les appels réussis de SA connexion depuis minuit (heure de Paris), lus
 *   dans mcp_log et jamais dans ce qu'il note lui même. Mêmes libellés que l'outil fait_seul du
 *   connecteur (_shared/faitSeul.ts).
 * - « Écarté » : ses propositions passées à « ecarte », avec la raison qu'il a donnée à
 *   ecarter_proposition (obligatoire pour un agent depuis le 13/12, gardée dans les arguments
 *   journalisés). Sans appel de sa part, c'est l'équipe qui l'a écartée (app ou Telegram).
 */
import { OUTILS_FAIT_SEUL, champ, detail, type LigneLog } from "../../supabase/functions/_shared/faitSeul.ts";
import { stepDef } from "./collabs";

export type { LigneLog };

const UUID_G = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Décalage de Paris sur UTC à cet instant, en minutes (60 l'hiver, 120 l'été). */
function decalageParis(t: number): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(t))
      .map((x) => [x.type, x.value]),
  );
  return (Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute)) - Math.floor(t / 60_000) * 60_000) / 60_000;
}

/** Minuit à Paris (ISO) : le début d'« aujourd'hui » pour la page. */
export function minuitParis(maintenant: Date): string {
  const jour = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(maintenant);
  const [a, m, j] = jour.split("-").map(Number);
  const minuitUtc = Date.UTC(a, m - 1, j);
  return new Date(minuitUtc - decalageParis(minuitUtc) * 60_000).toISOString();
}

type PropositionAlfred = { agent_id?: string | null; grant_id?: string | null };
type ConnexionLite = { id: string; agent: boolean; coupeeLe: string | null };

/**
 * Les connexions d'Alfred : les connexions « agent autonome » encore ouvertes d'où viennent ses
 * propositions (agent.actions.agent_id = Alfred). Le Claude de Gianni est aussi un agent depuis le
 * 27/11 : sans cette distinction, son travail se mélangerait à celui d'Alfred. Aucune proposition
 * d'Alfred reliée à une connexion : toutes les connexions « agent » ouvertes, faute de mieux.
 */
export function connexionsAlfred(propositions: readonly PropositionAlfred[], connexions: readonly ConnexionLite[], alfredId: string | null): string[] {
  const ouvertes = connexions.filter((c) => c.agent && !c.coupeeLe).map((c) => c.id);
  if (!alfredId) return ouvertes;
  const siennes = new Set(propositions.filter((p) => p.agent_id === alfredId && p.grant_id).map((p) => String(p.grant_id)));
  const trouvees = ouvertes.filter((id) => siennes.has(id));
  return trouvees.length ? trouvees : ouvertes;
}

export type Fait = { at: string; libelle: string; detail: string };

/** Le détail d'un changement, avec « Marque × Créateur » à la place de l'id d'une collab connue. */
function detailLisible(l: LigneLog, collabs: ReadonlyMap<string, string>): string {
  const c = (k: string) => champ(l.summary, k);
  const nom = (id: string) => collabs.get(id.toLowerCase()) ?? "une collab";
  if (l.tool === "avancer_collab") {
    const etape = Number(c("etape"));
    const def = Number.isInteger(etape) ? stepDef(etape) : undefined;
    return `${nom(c("collab"))} → ${def ? def.label : `étape ${c("etape")}`}${c("revenir") === "true" ? " (retour)" : ""}`;
  }
  if (l.tool === "relier_mail") return `un mail relié à ${nom(c("collab"))}`;
  return detail(l)
    .replace(UUID_G, (id) => collabs.get(id.toLowerCase()) ?? "")
    .replace(/\s+/g, " ")
    .replace(/\s+([:,)])/g, "$1")
    .trim();
}

/**
 * Ce qu'Alfred a changé seul dans l'app (les lignes de mcp_log de ses connexions, déjà filtrées
 * sur la journée) : une ligne par changement, la plus récente d'abord ; ses brouillons et ses
 * propositions sont seulement comptés (rien ne part sans validation).
 */
export function faitsDuJour(lignes: readonly LigneLog[], collabs: ReadonlyMap<string, string> = new Map()): { faits: Fait[]; brouillons: number; propositions: number } {
  const faits = lignes
    .filter((l) => OUTILS_FAIT_SEUL[l.tool])
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((l) => ({ at: l.at, libelle: OUTILS_FAIT_SEUL[l.tool], detail: detailLisible(l, collabs) }));
  return {
    faits,
    brouillons: lignes.filter((l) => l.tool === "creer_brouillon_mail").length,
    propositions: lignes.filter((l) => l.tool === "proposer_action").length,
  };
}

/** Les ids de collab cités dans ces lignes (pour lire leur nom en une fois). */
export function collabsCitees(lignes: readonly LigneLog[]): string[] {
  const ids = new Set<string>();
  for (const l of lignes) {
    if (!OUTILS_FAIT_SEUL[l.tool]) continue;
    for (const m of String(l.summary ?? "").match(UUID_G) ?? []) ids.add(m.toLowerCase());
  }
  return [...ids].slice(0, 100);
}

/** Les raisons d'ecarter_proposition (liste RAISONS_ECART du connecteur), en mots simples. */
export const RAISONS_ECART: Record<string, string> = {
  remplacee: "Remplacée par une nouvelle version",
  corrigee_par_marc: "Marc a demandé un autre texte",
  refusee_par_marc: "Marc n'en voulait pas",
  deja_fait: "Déjà fait ailleurs",
  perimee: "Plus d'actualité",
  doublon: "Déjà proposée",
  erreur: "Erreur de marque, d'adresse ou d'info",
};

type ActionEcartee = { id: string; type: string; cible: string | null; statut: string; cree_le: string; traite_le: string | null };
export type Ecartee = { id: string; at: string; type: string; cible: string; raison: string; parAlfred: boolean };

/**
 * Ses propositions écartées depuis `depuis`, chacune avec sa raison : celle de son appel à
 * ecarter_proposition (lignes de mcp_log de ses connexions, id complet ou début d'id), sinon
 * « Écartée par Marc ou Gianni ». La plus récente d'abord.
 */
export function ecarteesAvecRaison(actions: readonly ActionEcartee[], appels: readonly LigneLog[], depuis: string): Ecartee[] {
  const raisons: { prefixe: string; raison: string }[] = [];
  for (const l of appels) {
    if (l.tool !== "ecarter_proposition") continue;
    const statut = champ(l.summary, "statut") || "ecarte";
    if (statut !== "ecarte") continue;
    const prefixe = (champ(l.summary, "proposition") || champ(l.summary, "id")).trim().toLowerCase().replace(/^proposition\s+/, "");
    if (prefixe.length < 8) continue;
    raisons.push({ prefixe, raison: champ(l.summary, "raison") });
  }
  return actions
    .filter((a) => a.statut === "ecarte" && (a.traite_le ?? a.cree_le) >= depuis)
    .map((a) => {
      const r = raisons.find((x) => a.id.toLowerCase().startsWith(x.prefixe));
      const raison = r ? (RAISONS_ECART[r.raison] ?? "Sans raison donnée") : "Écartée par Marc ou Gianni";
      return { id: a.id, at: a.traite_le ?? a.cree_le, type: a.type, cible: (a.cible ?? "").trim(), raison, parAlfred: !!r };
    })
    .sort((x, y) => y.at.localeCompare(x.at));
}
