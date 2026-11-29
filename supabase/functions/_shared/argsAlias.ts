// ============================================================================
// _shared/argsAlias.ts : les arguments d'un outil du connecteur sous un autre nom
// (relevé du journal mcp_log, 29 novembre 2026). Alfred écrit parfois `query` pour
// `requete`, `id` pour `fil` ou `tache`, `createur` pour `nom` : l'outil recevait un champ
// vide et échouait. On recopie la valeur sous le nom attendu, seulement si ce nom manque et
// que l'autre nom n'est pas lui même un argument de l'outil. Règles PURES, testées par
// argsAlias.test.ts.
// ============================================================================

/** Nom attendu → autres noms acceptés, dans l'ordre de préférence. */
export const ALIAS_ARGS: Record<string, string[]> = {
  requete: ["query", "q", "texte", "recherche", "search"],
  nom: ["createur", "creator", "name"],
  createur: ["nom", "creator", "name"],
  marque: ["brand"],
  tache: ["id", "titre", "title", "task"],
  fil: ["id", "thread", "thread_id", "threadId", "id_fil"],
  boite: ["box", "boîte", "mailbox"],
  brief: ["id", "brief_id"],
  collab_id: ["collab", "id_collab"],
};

/** Valeur « donnée » : ni absente ni texte vide. */
const donne = (v: unknown) => v !== undefined && v !== null && !(typeof v === "string" && !v.trim());

export function normaliserArgs(proprietes: string[], args: Record<string, unknown>): { args: Record<string, unknown>; renommes: string[] } {
  const declares = new Set(proprietes);
  const out = { ...(args ?? {}) };
  const pris = new Set<string>();
  const renommes: string[] = [];
  for (const cible of proprietes) {
    if (donne(out[cible])) continue;
    for (const autre of ALIAS_ARGS[cible] ?? []) {
      if (declares.has(autre) || pris.has(autre) || !donne(out[autre])) continue;
      out[cible] = out[autre];
      delete out[autre];
      pris.add(autre);
      renommes.push(`${autre} → ${cible}`);
      break;
    }
  }
  return { args: out, renommes };
}

/** Champs d'une ligne sous un autre nom (modifier_element, creer_element), par table. */
export const ALIAS_CHAMPS: Record<string, Record<string, string>> = {
  todos: {
    title: "text", titre: "text", tache: "text", texte: "text",
    details: "descr", detail: "descr", description: "descr", note: "descr", notes: "descr",
    echeance: "due", date: "due", due_date: "due",
    createur: "creator", priorite: "priority", statut: "status",
  },
};

export function normaliserChamps(table: string, champs: Record<string, unknown>): { champs: Record<string, unknown>; renommes: string[] } {
  const alias = ALIAS_CHAMPS[table];
  if (!alias) return { champs: champs ?? {}, renommes: [] };
  const out: Record<string, unknown> = {};
  const renommes: string[] = [];
  for (const [k, v] of Object.entries(champs ?? {})) {
    const cible = alias[k];
    // Le vrai nom est aussi donné : il l'emporte, l'alias est ignoré.
    if (cible && !(cible in (champs ?? {}))) {
      out[cible] = v;
      renommes.push(`${k} → ${cible}`);
    } else if (!cible) out[k] = v;
  }
  return { champs: out, renommes };
}
